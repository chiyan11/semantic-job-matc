package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pgvector/pgvector-go"
)

type User struct {
	ID           int64     `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Name         string    `json:"name"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"createdAt"`
}

type Job struct {
	ID          int64     `json:"id"`
	EmployerID  int64     `json:"employerId"`
	Title       string    `json:"title"`
	Company     string    `json:"company"`
	City        string    `json:"city"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type Recommendation struct {
	Job
	Score float64 `json:"score"`
}

type Intent struct {
	ID        int64     `json:"id"`
	JobID     int64     `json:"jobId"`
	JobTitle  string    `json:"jobTitle"`
	Company   string    `json:"company"`
	SeekerID  int64     `json:"seekerId"`
	Seeker    string    `json:"seekerName"`
	Message   string    `json:"message"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

type Store struct {
	Pool *pgxpool.Pool
}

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

func (s *Store) CountJobs(ctx context.Context) (int, error) {
	var n int
	err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM jobs`).Scan(&n)
	return n, err
}

func (s *Store) CreateUser(ctx context.Context, email, passwordHash, name, role string) (User, error) {
	var u User
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, name, role)
		VALUES ($1, $2, $3, $4)
		RETURNING id, email, password_hash, name, role, created_at`,
		email, passwordHash, name, role,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	if err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (User, error) {
	var u User
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users WHERE email = $1`, email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	if err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *Store) GetUserByID(ctx context.Context, id int64) (User, error) {
	var u User
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users WHERE id = $1`, id,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	if err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *Store) CreateJob(ctx context.Context, employerID int64, title, company, city, description string) (Job, error) {
	var j Job
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO jobs (employer_id, title, company, city, description)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, employer_id, title, company, city, description, created_at`,
		employerID, title, company, city, description,
	).Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt)
	if err != nil {
		return Job{}, err
	}
	return j, nil
}

func (s *Store) GetJob(ctx context.Context, id int64) (Job, error) {
	var j Job
	err := s.Pool.QueryRow(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at FROM jobs WHERE id = $1`, id,
	).Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt)
	if err != nil {
		return Job{}, err
	}
	return j, nil
}

func (s *Store) ListJobs(ctx context.Context, q string, limit int) ([]Job, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at
		FROM jobs
		WHERE $1 = '' OR title ILIKE '%' || $1 || '%' OR company ILIKE '%' || $1 || '%'
			OR city ILIKE '%' || $1 || '%' OR description ILIKE '%' || $1 || '%'
		ORDER BY id DESC
		LIMIT $2`, q, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanJobs(rows)
}

func (s *Store) ListAllJobs(ctx context.Context) ([]Job, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at FROM jobs ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanJobs(rows)
}

func scanJobs(rows pgx.Rows) ([]Job, error) {
	jobs := make([]Job, 0)
	for rows.Next() {
		var j Job
		if err := rows.Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt); err != nil {
			return nil, err
		}
		jobs = append(jobs, j)
	}
	return jobs, rows.Err()
}

func (s *Store) UpsertJobEmbedding(ctx context.Context, jobID int64, vec []float32, modelVersion string) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO job_embeddings (job_id, embedding, model_version, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (job_id) DO UPDATE
		SET embedding = EXCLUDED.embedding, model_version = EXCLUDED.model_version, updated_at = now()`,
		jobID, pgvector.NewVector(vec), modelVersion)
	return err
}

// JobsMissingEmbedding returns jobs that have no embedding for the given model version.
func (s *Store) JobsMissingEmbedding(ctx context.Context, modelVersion string) ([]Job, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at
		FROM jobs j
		LEFT JOIN job_embeddings e ON e.job_id = j.id AND e.model_version = $1
		WHERE e.job_id IS NULL
		ORDER BY j.id`, modelVersion)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanJobs(rows)
}

func (s *Store) RecommendJobs(ctx context.Context, queryVec []float32, modelVersion string, topK int) ([]Recommendation, error) {
	if topK <= 0 || topK > 50 {
		topK = 10
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at,
		       1 - (e.embedding <=> $1::vector) AS score
		FROM job_embeddings e
		JOIN jobs j ON j.id = e.job_id
		WHERE e.model_version = $2
		ORDER BY e.embedding <=> $1::vector
		LIMIT $3`, pgvector.NewVector(queryVec), modelVersion, topK)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	recs := make([]Recommendation, 0)
	for rows.Next() {
		var r Recommendation
		if err := rows.Scan(&r.ID, &r.EmployerID, &r.Title, &r.Company, &r.City, &r.Description, &r.CreatedAt, &r.Score); err != nil {
			return nil, err
		}
		recs = append(recs, r)
	}
	return recs, rows.Err()
}

func (s *Store) CreateIntent(ctx context.Context, jobID, seekerID int64, message string) (Intent, error) {
	var it Intent
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO job_intents (job_id, seeker_id, message)
		VALUES ($1, $2, $3)
		RETURNING id, job_id, seeker_id, message, status, created_at`,
		jobID, seekerID, message,
	).Scan(&it.ID, &it.JobID, &it.SeekerID, &it.Message, &it.Status, &it.CreatedAt)
	if err != nil {
		return Intent{}, err
	}
	return it, nil
}

func (s *Store) ListIntents(ctx context.Context, userID int64, role string) ([]Intent, error) {
	var (
		rows pgx.Rows
		err  error
	)
	base := `
		SELECT i.id, i.job_id, j.title, j.company, i.seeker_id, u.name, i.message, i.status, i.created_at
		FROM job_intents i
		JOIN jobs j ON j.id = i.job_id
		JOIN users u ON u.id = i.seeker_id`
	switch role {
	case "seeker":
		rows, err = s.Pool.Query(ctx, base+` WHERE i.seeker_id = $1 ORDER BY i.id DESC`, userID)
	case "employer":
		rows, err = s.Pool.Query(ctx, base+` WHERE j.employer_id = $1 ORDER BY i.id DESC`, userID)
	default:
		rows, err = s.Pool.Query(ctx, base+` ORDER BY i.id DESC LIMIT 200`)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Intent, 0)
	for rows.Next() {
		var it Intent
		if err := rows.Scan(&it.ID, &it.JobID, &it.JobTitle, &it.Company, &it.SeekerID, &it.Seeker, &it.Message, &it.Status, &it.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func IsUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func IsNotFound(err error) bool {
	return errors.Is(err, pgx.ErrNoRows)
}

func pgxNoRows() error { return pgx.ErrNoRows }
