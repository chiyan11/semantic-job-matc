package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/pgvector/pgvector-go"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// ---------- jobs & embeddings ----------

func (s *Store) CountJobs(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRow(ctx, `SELECT count(*) FROM jobs`).Scan(&n)
	return n, mapErr(err)
}

func (s *Store) CreateJob(ctx context.Context, employerID int64, title, company, city, description string) (model.Job, error) {
	var j model.Job
	err := s.db.QueryRow(ctx, `
		INSERT INTO jobs (employer_id, title, company, city, description)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, employer_id, title, company, city, description, created_at`,
		employerID, title, company, city, description,
	).Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt)
	return j, mapErr(err)
}

func (s *Store) GetJob(ctx context.Context, id int64) (model.Job, error) {
	var j model.Job
	err := s.db.QueryRow(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at FROM available_jobs WHERE id = $1`, id,
	).Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt)
	return j, mapErr(err)
}

func (s *Store) ListJobs(ctx context.Context, q string, limit int) ([]model.Job, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := s.db.Query(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at
		FROM available_jobs
		WHERE $1 = '' OR title ILIKE '%' || $1 || '%' OR company ILIKE '%' || $1 || '%'
			OR city ILIKE '%' || $1 || '%' OR description ILIKE '%' || $1 || '%'
		ORDER BY id DESC
		LIMIT $2`, q, limit)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	return scanJobs(rows)
}

func (s *Store) ListAllJobs(ctx context.Context) ([]model.Job, error) {
	rows, err := s.db.Query(ctx, `
		SELECT id, employer_id, title, company, city, description, created_at FROM jobs ORDER BY id`)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	return scanJobs(rows)
}

func scanJobs(rows pgx.Rows) ([]model.Job, error) {
	jobs := make([]model.Job, 0)
	for rows.Next() {
		var j model.Job
		if err := rows.Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		jobs = append(jobs, j)
	}
	return jobs, mapErr(rows.Err())
}

func (s *Store) UpsertJobEmbedding(ctx context.Context, jobID int64, vec []float32, modelVersion string) error {
	_, err := s.db.Exec(ctx, `
		INSERT INTO job_embeddings (job_id, embedding, model_version, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (job_id) DO UPDATE
		SET embedding = EXCLUDED.embedding, model_version = EXCLUDED.model_version, updated_at = now()`,
		jobID, pgvector.NewVector(vec), modelVersion)
	return mapErr(err)
}

func (s *Store) JobsMissingEmbedding(ctx context.Context, modelVersion string) ([]model.Job, error) {
	rows, err := s.db.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at
		FROM jobs j
		LEFT JOIN job_embeddings e ON e.job_id = j.id AND e.model_version = $1
		WHERE e.job_id IS NULL
		ORDER BY j.id`, modelVersion)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	return scanJobs(rows)
}

func (s *Store) RecommendJobs(ctx context.Context, queryVec []float32, modelVersion string, topK int) ([]model.Recommendation, error) {
	if topK <= 0 || topK > 50 {
		topK = 10
	}
	rows, err := s.db.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at,
		       1 - (e.embedding <=> $1::vector) AS score
		FROM job_embeddings e
		JOIN available_jobs j ON j.id = e.job_id
		WHERE e.model_version = $2
		ORDER BY e.embedding <=> $1::vector
		LIMIT $3`, pgvector.NewVector(queryVec), modelVersion, topK)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	recs := make([]model.Recommendation, 0)
	for rows.Next() {
		var r model.Recommendation
		if err := rows.Scan(&r.ID, &r.EmployerID, &r.Title, &r.Company, &r.City, &r.Description, &r.CreatedAt, &r.Score); err != nil {
			return nil, mapErr(err)
		}
		recs = append(recs, r)
	}
	return recs, mapErr(rows.Err())
}

// ---------- intents ----------

func (s *Store) CreateIntent(ctx context.Context, jobID, seekerID int64, message string) (model.Intent, error) {
	var it model.Intent
	err := s.db.QueryRow(ctx, `
		INSERT INTO job_intents (job_id, seeker_id, message)
		SELECT id, $2, $3 FROM available_jobs WHERE id = $1
		RETURNING id, job_id, seeker_id, message, status, created_at`,
		jobID, seekerID, message,
	).Scan(&it.ID, &it.JobID, &it.SeekerID, &it.Message, &it.Status, &it.CreatedAt)
	return it, mapErr(err)
}

func (s *Store) ListIntents(ctx context.Context, userID int64, role string) ([]model.Intent, error) {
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
		rows, err = s.db.Query(ctx, base+` WHERE i.seeker_id = $1 ORDER BY i.id DESC`, userID)
	case "employer":
		rows, err = s.db.Query(ctx, base+` WHERE j.employer_id = $1 ORDER BY i.id DESC`, userID)
	case "admin":
		rows, err = s.db.Query(ctx, base+` ORDER BY i.id DESC LIMIT 200`)
	default:
		return nil, repository.ErrNotFound
	}
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.Intent, 0)
	for rows.Next() {
		var it model.Intent
		if err := rows.Scan(&it.ID, &it.JobID, &it.JobTitle, &it.Company, &it.SeekerID, &it.Seeker, &it.Message, &it.Status, &it.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, it)
	}
	return out, mapErr(rows.Err())
}
