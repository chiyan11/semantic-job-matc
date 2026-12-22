package service

import (
	"context"
	"errors"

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
	u, err := s.users.GetUserByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return model.User{}, "", ErrInvalidCredentials
		}
		return model.User{}, "", err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(password)); err != nil {
		return model.User{}, "", ErrInvalidCredentials
	}
	disabled, err := s.users.IsUserDisabled(ctx, u.ID)
	if err == nil && disabled {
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
	if _, err := s.users.UpdateUserProfile(ctx, id, name, phone, bio, resumeText); err != nil {
		return model.Profile{}, mapRepoErr(err)
	}
	return s.GetProfile(ctx, id)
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
	p, err := s.users.GetProfile(ctx, userID)
	if err != nil {
		return ResumeUploadResult{}, mapRepoErr(err)
	}
	if _, err := s.users.UpdateUserProfile(ctx, userID, p.Name, p.Phone, p.Bio, text); err != nil {
		return ResumeUploadResult{}, mapRepoErr(err)
	}
	return ResumeUploadResult{Filename: filename, ResumeText: text, Chars: len([]rune(text))}, nil
}

// ValidateToken verifies a JWT and checks whether the account is still active.
func (s *AuthService) ValidateToken(ctx context.Context, tokenStr string) (*security.Claims, error) {
	claims, err := s.tokens.Parse(tokenStr)
	if err != nil {
		return nil, ErrInvalidToken
	}
	disabled, err := s.users.IsUserDisabled(ctx, claims.UserID)
	if err == nil && disabled {
		return nil, ErrUserDisabled
	}
	return claims, nil
}
