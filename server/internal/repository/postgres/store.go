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

// Both a connection pool and a transaction implement these operations.
type queryer interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

type Store struct {
	Pool *pgxpool.Pool
	db   queryer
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
	return &Store{Pool: pool, db: pool}, nil
}

// SeedIfEmpty serializes concurrent initializations and rolls back partial seed data.
func (s *Store) SeedIfEmpty(ctx context.Context, seed func(context.Context, repository.Repositories) error) error {
	return pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE"); err != nil {
			return err
		}
		var populated bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT FROM users)
			OR EXISTS (SELECT FROM news) OR EXISTS (SELECT FROM job_fairs)
			OR EXISTS (SELECT FROM part_time_jobs)`).Scan(&populated); err != nil || populated {
			return err
		}
		return seed(ctx, (&Store{db: tx}).Repositories())
	})
}

func (s *Store) Close() { s.Pool.Close() }

func (s *Store) Ping(ctx context.Context) error { return s.Pool.Ping(ctx) }

// Fail at startup instead of accepting requests on an unmigrated database.
func (s *Store) CheckSchema(ctx context.Context, dim int) error {
	var ready bool
	err := s.db.QueryRow(ctx, `
		SELECT to_regclass('available_jobs') IS NOT NULL
		  AND to_regclass('seeker_preferences') IS NOT NULL
		  AND to_regprocedure('employer_visible_preferences(bigint)') IS NOT NULL
		  AND EXISTS (SELECT FROM pg_attribute WHERE attrelid = to_regclass('users')
		              AND attname = 'token_version' AND NOT attisdropped)
		  AND EXISTS (SELECT FROM pg_attribute WHERE attrelid = to_regclass('job_embeddings')
		              AND attname = 'embedding' AND NOT attisdropped
		              AND format_type(atttypid, atttypmod) = $1)`, fmt.Sprintf("vector(%d)", dim)).Scan(&ready)
	if err != nil {
		return fmt.Errorf("check database schema: %w", err)
	}
	if !ready {
		return fmt.Errorf("apply goose migrations through 00004 and check EMBEDDING_DIM against vector(%d)", dim)
	}
	return nil
}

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
	err := s.db.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, name, role)
		VALUES ($1, $2, $3, $4)
		RETURNING id, email, password_hash, name, role, created_at`,
		email, passwordHash, name, role,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (model.User, error) {
	var u model.User
	err := s.db.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, created_at, disabled, token_version FROM users WHERE email = $1`, email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt, &u.Disabled, &u.TokenVersion)
	return u, mapErr(err)
}

func (s *Store) GetUserByID(ctx context.Context, id int64) (model.User, error) {
	var u model.User
	err := s.db.QueryRow(ctx, `
		SELECT id, email, name, role, created_at, disabled, token_version FROM users WHERE id = $1`, id,
	).Scan(&u.ID, &u.Email, &u.Name, &u.Role, &u.CreatedAt, &u.Disabled, &u.TokenVersion)
	return u, mapErr(err)
}

func (s *Store) GetProfile(ctx context.Context, id int64) (model.Profile, error) {
	var p model.Profile
	err := s.db.QueryRow(ctx, `
		SELECT id, email, name, role, phone, bio, resume_text, created_at, disabled
		FROM users WHERE id = $1`, id,
	).Scan(&p.ID, &p.Email, &p.Name, &p.Role, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt, &p.Disabled)
	return p, mapErr(err)
}

func (s *Store) UpdateUserProfile(ctx context.Context, id int64, name, phone, bio, resumeText string) (model.User, error) {
	var u model.User
	err := s.db.QueryRow(ctx, `
		UPDATE users
		SET name = $2, phone = $3, bio = $4, resume_text = CASE WHEN role = 'seeker' THEN $5 ELSE resume_text END
		WHERE id = $1 AND NOT disabled
		RETURNING id, email, name, role, created_at`,
		id, name, phone, bio, resumeText,
	).Scan(&u.ID, &u.Email, &u.Name, &u.Role, &u.CreatedAt)
	return u, mapErr(err)
}

func (s *Store) ListUsers(ctx context.Context) ([]model.User, error) {
	rows, err := s.db.Query(ctx, `
		SELECT id, email, name, role, created_at, disabled FROM users ORDER BY id`)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	users := make([]model.User, 0)
	for rows.Next() {
		var u model.User
		if err := rows.Scan(&u.ID, &u.Email, &u.Name, &u.Role, &u.CreatedAt, &u.Disabled); err != nil {
			return nil, mapErr(err)
		}
		users = append(users, u)
	}
	return users, mapErr(rows.Err())
}

func (s *Store) SetUserDisabled(ctx context.Context, id int64, disabled bool) error {
	tag, err := s.db.Exec(ctx, `
		UPDATE users SET disabled = $2,
			token_version = token_version + CASE WHEN disabled <> $2 THEN 1 ELSE 0 END
		WHERE id = $1 AND role <> 'admin'`, id, disabled)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

func (s *Store) UpdateResume(ctx context.Context, id int64, text string) error {
	tag, err := s.db.Exec(ctx, `
		UPDATE users SET resume_text = $2 WHERE id = $1 AND role = 'seeker' AND NOT disabled`, id, text)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

func (s *Store) GetPreference(ctx context.Context, id int64) (model.SeekerPreference, error) {
	var p model.SeekerPreference
	err := s.db.QueryRow(ctx, `
		SELECT target_title, city, visibility FROM seeker_preferences WHERE seeker_id = $1`, id).
		Scan(&p.TargetTitle, &p.City, &p.Visibility)
	return p, mapErr(err)
}

func (s *Store) SavePreference(ctx context.Context, id int64, p model.SeekerPreference) error {
	_, err := s.db.Exec(ctx, `
		INSERT INTO seeker_preferences (seeker_id, target_title, city, visibility)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (seeker_id) DO UPDATE SET
			target_title = EXCLUDED.target_title, city = EXCLUDED.city, visibility = EXCLUDED.visibility`,
		id, p.TargetTitle, p.City, p.Visibility)
	return mapErr(err)
}

func (s *Store) DeletePreference(ctx context.Context, id int64) error {
	_, err := s.db.Exec(ctx, "DELETE FROM seeker_preferences WHERE seeker_id = $1", id)
	return mapErr(err)
}

func (s *Store) ListSeekers(ctx context.Context, viewerID int64, q string) ([]model.SeekerProfile, error) {
	rows, err := s.db.Query(ctx, `
		SELECT u.id, u.email, u.name, u.phone, u.bio, u.resume_text, u.created_at,
		       p.target_title, p.city, p.visibility
		FROM users u LEFT JOIN employer_visible_preferences($1::bigint) p ON p.seeker_id = u.id
		WHERE u.role = 'seeker' AND NOT u.disabled
		  AND ($2 = '' OR u.name ILIKE '%' || $2 || '%' OR u.bio ILIKE '%' || $2 || '%' OR u.resume_text ILIKE '%' || $2 || '%')
		ORDER BY u.id DESC
		LIMIT 100`, viewerID, q)
	if err != nil {
		return nil, mapErr(err)
	}
	return scanSeekers(rows)
}

func scanSeekers(rows pgx.Rows) ([]model.SeekerProfile, error) {
	defer rows.Close()
	out := make([]model.SeekerProfile, 0)
	for rows.Next() {
		var p model.SeekerProfile
		var title, city, visibility *string
		if err := rows.Scan(&p.ID, &p.Email, &p.Name, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt,
			&title, &city, &visibility); err != nil {
			return nil, mapErr(err)
		}
		if title != nil {
			p.Preference = &model.SeekerPreference{TargetTitle: *title, City: *city, Visibility: *visibility}
		}
		out = append(out, p)
	}
	return out, mapErr(rows.Err())
}
