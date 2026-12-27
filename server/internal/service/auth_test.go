package service

import (
	"context"
	"errors"
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
	"semantic-job-matc/server/internal/security"
)

type authUsers struct {
	repository.UserRepository
	user   model.User
	err    error
	resume string
}

func (s *authUsers) CreateUser(_ context.Context, email, hash, name, role string) (model.User, error) {
	s.user = model.User{ID: 5, Email: email, PasswordHash: hash, Name: name, Role: role}
	return s.user, s.err
}

func (s *authUsers) GetUserByEmail(_ context.Context, email string) (model.User, error) {
	if email != s.user.Email {
		return model.User{}, repository.ErrNotFound
	}
	return s.user, s.err
}

func (s *authUsers) GetUserByID(_ context.Context, id int64) (model.User, error) {
	if id != s.user.ID {
		return model.User{}, repository.ErrNotFound
	}
	return s.user, s.err
}

func (s *authUsers) UpdateResume(_ context.Context, id int64, text string) error {
	if id != s.user.ID {
		return repository.ErrNotFound
	}
	s.resume = text
	return s.err
}

func TestRegisterInput(t *testing.T) {
	ctx := context.Background()
	users := &authUsers{}
	auth := NewAuthService(users, security.NewTokenManager("test-key", 1))
	for _, tc := range []struct{ role, name, password string }{
		{"admin", "平台管理员", "password"},
		{"seeker", "  ", "password"},
		{"employer", "企业", "      "},
		{"seeker", "求职者", "五五五五五"},
		{"seeker", "求职者", strings.Repeat("密", 25)},
	} {
		_, _, err := auth.Register(ctx, "user@test.local", tc.password, tc.name, tc.role)
		var validation *ValidationError
		if !errors.As(err, &validation) || users.user.ID != 0 {
			t.Fatalf("expected rejection before insert, got %v", err)
		}
	}
	_, err := auth.UpdateProfile(ctx, 1, " ", "", "", "")
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("blank profile name accepted: %v", err)
	}
}

func TestLoginAndAccountState(t *testing.T) {
	ctx := context.Background()
	users := &authUsers{}
	auth := NewAuthService(users, security.NewTokenManager("test-key", 1))
	const email = "Example@Test.local"
	password := strings.Repeat("密", 24)
	user, token, err := auth.Register(ctx, email, password, "  小林  ", "seeker")
	if err != nil || user.Name != "小林" || user.Email != "example@test.local" {
		t.Fatalf("registration failed: %v", err)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(users.user.PasswordHash), []byte(password)); err != nil {
		t.Fatalf("missing password hash: %v", err)
	}
	for _, wrong := range []string{"wrong", password + "more"} {
		if _, _, err := auth.Login(ctx, email, wrong); !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("unexpected login result: %v", err)
		}
	}
	check := func(want error) {
		t.Helper()
		claims, err := auth.ValidateToken(ctx, token)
		if !errors.Is(err, want) || (err == nil) != (claims != nil) {
			t.Fatalf("validate token: got %v, want %v", err, want)
		}
	}
	check(nil)
	users.user.Role = "employer"
	check(ErrInvalidToken)
	users.user.Role = "seeker"
	users.user.Disabled = true
	users.user.TokenVersion++
	check(ErrUserDisabled)
	if _, _, err := auth.Login(ctx, email, password); !errors.Is(err, ErrUserDisabled) {
		t.Fatalf("disabled login: %v", err)
	}
	users.user.Disabled = false
	users.user.TokenVersion++
	check(ErrInvalidToken)
	_, token, err = auth.Login(ctx, email, password)
	if err != nil {
		t.Fatal(err)
	}
	check(nil)
	users.err = context.DeadlineExceeded
	check(context.DeadlineExceeded)
	users.err = repository.ErrNotFound
	check(ErrInvalidToken)
}

func TestUploadResumeOnlyWritesValidText(t *testing.T) {
	ctx := context.Background()
	users := &authUsers{user: model.User{ID: 1}}
	auth := NewAuthService(users, nil)
	for _, text := range []string{"无效\x00文本", strings.Repeat("字", 20001)} {
		if _, err := auth.UploadResume(ctx, 1, "resume.txt", []byte(text)); err == nil || users.resume != "" {
			t.Fatal("invalid resume stored")
		}
	}
	result, err := auth.UploadResume(ctx, 1, "resume.txt", []byte(" 我的简历 "))
	if err != nil || result.Chars != 4 || users.resume != "我的简历" {
		t.Fatalf("unexpected resume result: %+v, %v", result, err)
	}
}
