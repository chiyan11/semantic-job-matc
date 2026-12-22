// Package postgres implements the repository interfaces with pgx and pgvector.
package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// Store is the PostgreSQL-backed implementation of all repositories.
type Store struct {
	Pool *pgxpool.Pool
}

var (
	_ repository.UserRepository     = (*Store)(nil)
	_ repository.JobRepository      = (*Store)(nil)
	_ repository.IntentRepository   = (*Store)(nil)
	_ repository.ContentRepository  = (*Store)(nil)
	_ repository.FavoriteRepository = (*Store)(nil)
	_ repository.AuditRepository    = (*Store)(nil)
	_ repository.StatsRepository    = (*Store)(nil)
)

func New(ctx context.Context, databaseURL string) (*Store, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return &Store{Pool: pool}, nil
}

func (s *Store) Close() { s.Pool.Close() }

func (s *Store) Ping(ctx context.Context) error { return s.Pool.Ping(ctx) }

// Repositories exposes the store through repository interfaces.
func (s *Store) Repositories() repository.Repositories {
	return repository.Repositories{
		Users:     s,
		Jobs:      s,
		Intents:   s,
		Content:   s,
		Favorites: s,
		Audit:     s,
		Stats:     s,
	}
}

// mapErr converts driver errors into storage-agnostic repository errors.
func mapErr(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return repository.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return repository.ErrConflict
	}
	return err
}

// ---------- users ----------

func (s *Store) CreateUser(ctx context.Context, email, passwordHash, name, role string) (model.User, error) {
	var u model.User
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, name, role)
		VALUES ($1, $2, $3, $4)
		RETURNING id, email, password_hash, name, role, created_at`,
		email, passwordHash, name, role,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (model.User, error) {
	var u model.User
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users WHERE email = $1`, email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) GetUserByID(ctx context.Context, id int64) (model.User, error) {
	var u model.User
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users WHERE id = $1`, id,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) GetProfile(ctx context.Context, id int64) (model.Profile, error) {
	var p model.Profile
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, phone, bio, resume_text, created_at
		FROM users WHERE id = $1`, id,
	).Scan(&p.ID, &p.Email, &p.PasswordHash, &p.Name, &p.Role, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt)
	return p, mapErr(err)
}

func (s *Store) UpdateUserProfile(ctx context.Context, id int64, name, phone, bio, resumeText string) (model.User, error) {
	var u model.User
	err := s.Pool.QueryRow(ctx, `
		UPDATE users
		SET name = $2, phone = $3, bio = $4, resume_text = $5
		WHERE id = $1
		RETURNING id, email, password_hash, name, role, created_at`,
		id, name, phone, bio, resumeText,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) ListUsers(ctx context.Context) ([]model.User, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users ORDER BY id`)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	users := make([]model.User, 0)
	for rows.Next() {
		var u model.User
		if err := rows.Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		users = append(users, u)
	}
	return users, mapErr(rows.Err())
}

func (s *Store) SetUserDisabled(ctx context.Context, id int64, disabled bool) error {
	tag, err := s.Pool.Exec(ctx, `UPDATE users SET disabled = $2 WHERE id = $1`, id, disabled)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

func (s *Store) IsUserDisabled(ctx context.Context, id int64) (bool, error) {
	var disabled bool
	err := s.Pool.QueryRow(ctx, `SELECT disabled FROM users WHERE id = $1`, id).Scan(&disabled)
	return disabled, mapErr(err)
}

func (s *Store) ListSeekers(ctx context.Context, q string) ([]model.SeekerProfile, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, email, name, phone, bio, resume_text, created_at
		FROM users
		WHERE role = 'seeker' AND disabled = false
		  AND ($1 = '' OR name ILIKE '%' || $1 || '%' OR bio ILIKE '%' || $1 || '%' OR resume_text ILIKE '%' || $1 || '%')
		ORDER BY id DESC
		LIMIT 100`, q)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.SeekerProfile, 0)
	for rows.Next() {
		var p model.SeekerProfile
		if err := rows.Scan(&p.ID, &p.Email, &p.Name, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, p)
	}
	return out, mapErr(rows.Err())
}
