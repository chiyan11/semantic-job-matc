package service

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
	"semantic-job-matc/server/internal/resume"
	"semantic-job-matc/server/internal/security"
)

type AuthService struct {
	users  repository.UserRepository
	tokens *security.TokenManager
}

func NewAuthService(users repository.UserRepository, tokens *security.TokenManager) *AuthService {
	return &AuthService{users: users, tokens: tokens}
}

func (s *AuthService) Register(ctx context.Context, email, password, name, role string) (model.User, string, error) {
	if role != string(model.RoleSeeker) && role != string(model.RoleEmployer) {
		return model.User{}, "", NewValidationError("只能注册求职者或企业账号")
	}
	email = strings.ToLower(strings.TrimSpace(email))
	name = strings.TrimSpace(name)
	if email == "" || name == "" || strings.ContainsRune(name, 0) {
		return model.User{}, "", NewValidationError("请填写有效的邮箱和名称")
	}
	// Gin 的 min/max 按字符计数，bcrypt 的输入上限按 UTF-8 字节计数。
	if strings.TrimSpace(password) == "" || utf8.RuneCountInString(password) < 6 || len(password) > 72 {
		return model.User{}, "", NewValidationError("密码至少 6 个字符、最多 72 字节，不能全为空白")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return model.User{}, "", err
	}
	u, err := s.users.CreateUser(ctx, email, string(hash), name, role)
	if err != nil {
		if errors.Is(err, repository.ErrConflict) {
			return model.User{}, "", ErrEmailExists
		}
		return model.User{}, "", err
	}
	token, err := s.tokens.Sign(u)
	if err != nil {
		return model.User{}, "", err
	}
	return u, token, nil
}

func (s *AuthService) Login(ctx context.Context, email, password string) (model.User, string, error) {
	if len(password) > 72 {
		return model.User{}, "", ErrInvalidCredentials
	}
	u, err := s.users.GetUserByEmail(ctx, strings.ToLower(strings.TrimSpace(email)))
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return model.User{}, "", ErrInvalidCredentials
		}
		return model.User{}, "", err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(password)); err != nil {
		return model.User{}, "", ErrInvalidCredentials
	}
	if u.Disabled {
		return model.User{}, "", ErrUserDisabled
	}
	token, err := s.tokens.Sign(u)
	if err != nil {
		return model.User{}, "", err
	}
	return u, token, nil
}

func (s *AuthService) GetProfile(ctx context.Context, id int64) (model.Profile, error) {
	p, err := s.users.GetProfile(ctx, id)
	if err != nil {
		return model.Profile{}, mapRepoErr(err)
	}
	return p, nil
}

func (s *AuthService) UpdateProfile(ctx context.Context, id int64, name, phone, bio, resumeText string) (model.Profile, error) {
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsRune(name+phone+bio+resumeText, 0) {
		return model.Profile{}, NewValidationError("名称不能为空，资料不能包含空字符")
	}
	if _, err := s.users.UpdateUserProfile(ctx, id, name, phone, bio, resumeText); err != nil {
		return model.Profile{}, mapRepoErr(err)
	}
	return s.GetProfile(ctx, id)
}

func (s *AuthService) GetPreference(ctx context.Context, id int64) (*model.SeekerPreference, error) {
	p, err := s.users.GetPreference(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	return &p, mapRepoErr(err)
}

func (s *AuthService) SavePreference(ctx context.Context, id int64, p model.SeekerPreference) (model.SeekerPreference, error) {
	p.TargetTitle = strings.TrimSpace(p.TargetTitle)
	p.City = strings.TrimSpace(p.City)
	if n := utf8.RuneCountInString(p.TargetTitle); n < 2 || n > 100 || strings.ContainsRune(p.TargetTitle, 0) {
		return p, NewValidationError("目标职位须为 2–100 个字符，不能包含空字符")
	}
	if utf8.RuneCountInString(p.City) > 50 || strings.ContainsRune(p.City, 0) {
		return p, NewValidationError("期望城市最多 50 个字符，不能包含空字符")
	}
	if p.Visibility != "private" && p.Visibility != "employers" {
		return p, NewValidationError("可见范围仅支持 private 或 employers")
	}
	return p, mapRepoErr(s.users.SavePreference(ctx, id, p))
}

func (s *AuthService) DeletePreference(ctx context.Context, id int64) error {
	return mapRepoErr(s.users.DeletePreference(ctx, id))
}

// ResumeUploadResult is returned after a resume attachment is parsed and saved.
type ResumeUploadResult struct {
	Filename   string `json:"filename"`
	ResumeText string `json:"resumeText"`
	Chars      int    `json:"chars"`
}

func (s *AuthService) UploadResume(ctx context.Context, userID int64, filename string, data []byte) (ResumeUploadResult, error) {
	text, err := resume.ExtractText(filename, data)
	if err != nil {
		return ResumeUploadResult{}, NewValidationError(err.Error())
	}
	chars := utf8.RuneCountInString(text)
	if chars > 20000 || strings.ContainsRune(text, 0) {
		return ResumeUploadResult{}, NewValidationError("简历文本最多 20000 个字符，不能包含空字符")
	}
	if err := s.users.UpdateResume(ctx, userID, text); err != nil {
		return ResumeUploadResult{}, mapRepoErr(err)
	}
	return ResumeUploadResult{Filename: filename, ResumeText: text, Chars: chars}, nil
}

// ValidateToken verifies a JWT and checks whether the account is still active.
func (s *AuthService) ValidateToken(ctx context.Context, tokenStr string) (*security.Claims, error) {
	claims, err := s.tokens.Parse(tokenStr)
	if err != nil {
		return nil, ErrInvalidToken
	}
	u, err := s.users.GetUserByID(ctx, claims.UserID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrInvalidToken
	}
	if err != nil {
		return nil, err
	}
	if u.Disabled {
		return nil, ErrUserDisabled
	}
	if u.Role != claims.Role || u.TokenVersion != claims.TokenVersion {
		return nil, ErrInvalidToken
	}
	return claims, nil
}
