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

func (s *Store) GetEmployer(ctx context.Context, id int64) (model.Employer, error) {
	var e model.Employer
	err := s.db.QueryRow(ctx, `SELECT id, name, bio FROM users
		WHERE id = $1 AND role = 'employer' AND NOT disabled`, id).Scan(&e.ID, &e.Name, &e.Bio)
	return e, mapErr(err)
}

func (s *Store) ListOwnedJobs(ctx context.Context, employerID int64, modelVersion string) ([]model.ManagedJob, error) {
	rows, err := s.db.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at, j.status, e.job_id IS NOT NULL
		FROM jobs j LEFT JOIN job_embeddings e ON e.job_id = j.id AND e.model_version = $2
		WHERE j.employer_id = $1 ORDER BY j.id DESC`, employerID, modelVersion)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.ManagedJob, 0)
	for rows.Next() {
		var j model.ManagedJob
		if err := rows.Scan(&j.ID, &j.EmployerID, &j.Title, &j.Company, &j.City, &j.Description, &j.CreatedAt, &j.Status, &j.Indexed); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, j)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) UpdateJob(ctx context.Context, job model.Job, modelVersion string) (model.ManagedJob, error) {
	j := model.ManagedJob{Job: job}
	err := pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		var changed bool
		err := tx.QueryRow(ctx, `
			SELECT (title, company, city, description) IS DISTINCT FROM ($3, $4, $5, $6), status, created_at
			FROM jobs WHERE id = $1 AND employer_id = $2 FOR UPDATE`,
			j.ID, j.EmployerID, j.Title, j.Company, j.City, j.Description).Scan(&changed, &j.Status, &j.CreatedAt)
		if err != nil {
			return err
		}
		if !changed {
			return tx.QueryRow(ctx, `SELECT EXISTS (SELECT FROM job_embeddings WHERE job_id = $1 AND model_version = $2)`,
				j.ID, modelVersion).Scan(&j.Indexed)
		}
		if _, err := tx.Exec(ctx, `UPDATE jobs SET title = $3, company = $4, city = $5, description = $6
			WHERE id = $1 AND employer_id = $2`, j.ID, j.EmployerID, j.Title, j.Company, j.City, j.Description); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `DELETE FROM job_embeddings WHERE job_id = $1`, j.ID)
		return err
	})
	return j, mapErr(err)
}

func (s *Store) SetJobStatus(ctx context.Context, id, employerID int64, status string) error {
	return mapErr(s.db.QueryRow(ctx, `UPDATE jobs SET status = $3 WHERE id = $1 AND employer_id = $2
		RETURNING id`, id, employerID, status).Scan(&id))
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

func (s *Store) UpsertJobEmbedding(ctx context.Context, job model.Job, vec []float32, modelVersion string) error {
	// A slow publish or reindex must not restore an embedding invalidated by an edit.
	tag, err := s.db.Exec(ctx, `
		INSERT INTO job_embeddings (job_id, embedding, model_version, updated_at)
		SELECT id, $2, $3, now() FROM jobs
		WHERE id = $1 AND (title, company, city, description) = ($4, $5, $6, $7) FOR UPDATE
		ON CONFLICT (job_id) DO UPDATE
		SET embedding = EXCLUDED.embedding, model_version = EXCLUDED.model_version, updated_at = now()`,
		job.ID, pgvector.NewVector(vec), modelVersion, job.Title, job.Company, job.City, job.Description)
	if err == nil && tag.RowsAffected() == 0 {
		return repository.ErrConflict
	}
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
	return scanIntent(s.db.QueryRow(ctx, `WITH i AS (
		INSERT INTO job_intents (job_id, seeker_id, message)
		SELECT id, $2, $3 FROM available_jobs WHERE id = $1
		RETURNING *
	) `+intentDetails, jobID, seekerID, message))
}

func (s *Store) CreateInvitation(ctx context.Context, jobID, employerID, seekerID int64, message string) (model.Intent, error) {
	return scanIntent(s.db.QueryRow(ctx, `WITH i AS (
		INSERT INTO recruitment_invitations (job_id, seeker_id, message)
		SELECT j.id, u.id, $4 FROM available_jobs j JOIN users u ON u.id = $3
		WHERE j.id = $1 AND j.employer_id = $2 AND u.role = 'seeker' AND NOT u.disabled
		RETURNING *
	) `+intentDetails, jobID, employerID, seekerID, message))
}

const intentDetails = `
	SELECT i.id, i.job_id, j.title, j.company, i.seeker_id, u.name, i.message, i.status, i.created_at
	FROM i JOIN jobs j ON j.id = i.job_id JOIN users u ON u.id = i.seeker_id`

func scanIntent(row pgx.Row) (model.Intent, error) {
	var it model.Intent
	err := row.Scan(&it.ID, &it.JobID, &it.JobTitle, &it.Company, &it.SeekerID, &it.Seeker, &it.Message, &it.Status, &it.CreatedAt)
	return it, mapErr(err)
}

func intentTable(invitation bool) string {
	if invitation {
		return "recruitment_invitations"
	}
	return "job_intents"
}

func (s *Store) ListIntents(ctx context.Context, userID int64, role string, invitation bool) ([]model.Intent, error) {
	var (
		rows pgx.Rows
		err  error
	)
	base := `WITH i AS (SELECT * FROM ` + intentTable(invitation) + `) ` + intentDetails
	switch role {
	case "seeker":
		rows, err = s.db.Query(ctx, base+` WHERE i.seeker_id = $1 ORDER BY i.id DESC`, userID)
	case "employer":
		rows, err = s.db.Query(ctx, base+` WHERE j.employer_id = $1 ORDER BY i.id DESC`, userID)
	case "admin":
		if invitation {
			return nil, repository.ErrNotFound
		}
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
		it, err := scanIntent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) SetIntentStatus(ctx context.Context, id, userID int64, role, status string, invitation bool) error {
	table := intentTable(invitation)
	var owned, changed bool
	err := s.db.QueryRow(ctx, `
		WITH owned AS (
			SELECT i.id FROM `+table+` i JOIN jobs j ON j.id = i.job_id
			WHERE i.id = $1 AND (($3 = 'seeker' AND i.seeker_id = $2) OR ($3 = 'employer' AND j.employer_id = $2))
		), changed AS (
			UPDATE `+table+` SET status = $4 WHERE id IN (SELECT id FROM owned) AND status = 'pending'
			RETURNING id
		)
		SELECT EXISTS (SELECT FROM owned), EXISTS (SELECT FROM changed)`, id, userID, role, status).Scan(&owned, &changed)
	if err != nil {
		return mapErr(err)
	}
	if !owned {
		return repository.ErrNotFound
	}
	if !changed {
		return repository.ErrConflict
	}
	return nil
}
