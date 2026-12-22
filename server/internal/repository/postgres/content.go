package postgres

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// ---------- news ----------

func (s *Store) ListNews(ctx context.Context, category string, limit int) ([]model.News, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT n.id, n.title, n.category, n.content, n.author_id, COALESCE(u.name, '平台'), n.created_at
		FROM news n LEFT JOIN users u ON u.id = n.author_id
		WHERE $1 = '' OR n.category = $1
		ORDER BY n.id DESC LIMIT $2`, category, limit)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.News, 0)
	for rows.Next() {
		var n model.News
		if err := rows.Scan(&n.ID, &n.Title, &n.Category, &n.Content, &n.AuthorID, &n.Author, &n.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, n)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) GetNews(ctx context.Context, id int64) (model.News, error) {
	var n model.News
	err := s.Pool.QueryRow(ctx, `
		SELECT n.id, n.title, n.category, n.content, n.author_id, COALESCE(u.name, '平台'), n.created_at
		FROM news n LEFT JOIN users u ON u.id = n.author_id
		WHERE n.id = $1`, id).
		Scan(&n.ID, &n.Title, &n.Category, &n.Content, &n.AuthorID, &n.Author, &n.CreatedAt)
	return n, mapErr(err)
}

func (s *Store) CreateNews(ctx context.Context, title, category, content string, authorID int64) (model.News, error) {
	var n model.News
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO news (title, category, content, author_id) VALUES ($1, $2, $3, $4)
		RETURNING id, title, category, content, author_id, created_at`,
		title, category, content, authorID,
	).Scan(&n.ID, &n.Title, &n.Category, &n.Content, &n.AuthorID, &n.CreatedAt)
	return n, mapErr(err)
}

func (s *Store) DeleteNews(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM news WHERE id = $1`, id)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

// ---------- job fairs ----------

func (s *Store) ListJobFairs(ctx context.Context) ([]model.JobFair, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, title, city, venue, to_char(event_date, 'YYYY-MM-DD'), description, created_at
		FROM job_fairs ORDER BY event_date DESC, id DESC LIMIT 100`)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.JobFair, 0)
	for rows.Next() {
		var f model.JobFair
		if err := rows.Scan(&f.ID, &f.Title, &f.City, &f.Venue, &f.EventDate, &f.Description, &f.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, f)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) CreateJobFair(ctx context.Context, title, city, venue, eventDate, description string) (model.JobFair, error) {
	var f model.JobFair
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO job_fairs (title, city, venue, event_date, description)
		VALUES ($1, $2, $3, $4::date, $5)
		RETURNING id, title, city, venue, to_char(event_date, 'YYYY-MM-DD'), description, created_at`,
		title, city, venue, eventDate, description,
	).Scan(&f.ID, &f.Title, &f.City, &f.Venue, &f.EventDate, &f.Description, &f.CreatedAt)
	return f, mapErr(err)
}

func (s *Store) DeleteJobFair(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM job_fairs WHERE id = $1`, id)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

// ---------- part-time jobs ----------

func (s *Store) ListPartTimeJobs(ctx context.Context) ([]model.PartTimeJob, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, title, company, city, salary, description, created_at
		FROM part_time_jobs ORDER BY id DESC LIMIT 100`)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.PartTimeJob, 0)
	for rows.Next() {
		var p model.PartTimeJob
		if err := rows.Scan(&p.ID, &p.Title, &p.Company, &p.City, &p.Salary, &p.Description, &p.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, p)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) CreatePartTimeJob(ctx context.Context, title, company, city, salary, description string) (model.PartTimeJob, error) {
	var p model.PartTimeJob
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO part_time_jobs (title, company, city, salary, description)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, title, company, city, salary, description, created_at`,
		title, company, city, salary, description,
	).Scan(&p.ID, &p.Title, &p.Company, &p.City, &p.Salary, &p.Description, &p.CreatedAt)
	return p, mapErr(err)
}

func (s *Store) DeletePartTimeJob(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM part_time_jobs WHERE id = $1`, id)
	if err != nil {
		return mapErr(err)
	}
	if tag.RowsAffected() == 0 {
		return repository.ErrNotFound
	}
	return nil
}

// ---------- favorites ----------

func (s *Store) AddFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO favorites (user_id, target_type, target_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, target_type, target_id) DO NOTHING`, userID, targetType, targetID)
	return mapErr(err)
}

func (s *Store) RemoveFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	_, err := s.Pool.Exec(ctx, `
		DELETE FROM favorites WHERE user_id = $1 AND target_type = $2 AND target_id = $3`,
		userID, targetType, targetID)
	return mapErr(err)
}

func (s *Store) ListFavoriteJobs(ctx context.Context, userID int64) ([]model.FavoriteJob, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at, f.created_at
		FROM favorites f JOIN jobs j ON j.id = f.target_id
		WHERE f.user_id = $1 AND f.target_type = 'job'
		ORDER BY f.created_at DESC`, userID)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.FavoriteJob, 0)
	for rows.Next() {
		var f model.FavoriteJob
		if err := rows.Scan(&f.ID, &f.EmployerID, &f.Title, &f.Company, &f.City, &f.Description, &f.CreatedAt, &f.FavoritedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, f)
	}
	return out, mapErr(rows.Err())
}

func (s *Store) ListFavoriteTalents(ctx context.Context, userID int64) ([]model.SeekerProfile, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id, u.email, u.name, u.phone, u.bio, u.resume_text, u.created_at
		FROM favorites f JOIN users u ON u.id = f.target_id
		WHERE f.user_id = $1 AND f.target_type = 'talent'
		ORDER BY f.created_at DESC`, userID)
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

// ---------- audit ----------

func (s *Store) AddAuditLog(ctx context.Context, userID int64, action, detail string) {
	var uid *int64
	if userID > 0 {
		uid = &userID
	}
	_, _ = s.Pool.Exec(ctx, `INSERT INTO audit_logs (user_id, action, detail) VALUES ($1, $2, $3)`, uid, action, detail)
}

func (s *Store) ListAuditLogs(ctx context.Context, limit int) ([]model.AuditLog, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT a.id, a.user_id, COALESCE(u.name, '匿名'), a.action, a.detail, a.created_at
		FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
		ORDER BY a.id DESC LIMIT $1`, limit)
	if err != nil {
		return nil, mapErr(err)
	}
	defer rows.Close()
	out := make([]model.AuditLog, 0)
	for rows.Next() {
		var a model.AuditLog
		if err := rows.Scan(&a.ID, &a.UserID, &a.UserName, &a.Action, &a.Detail, &a.CreatedAt); err != nil {
			return nil, mapErr(err)
		}
		out = append(out, a)
	}
	return out, mapErr(rows.Err())
}

// ---------- stats ----------

func (s *Store) GetStats(ctx context.Context) (model.Stats, error) {
	var st model.Stats
	err := s.Pool.QueryRow(ctx, `
		SELECT
			(SELECT count(*) FROM users),
			(SELECT count(*) FROM users WHERE role = 'seeker'),
			(SELECT count(*) FROM users WHERE role = 'employer'),
			(SELECT count(*) FROM jobs),
			(SELECT count(*) FROM job_embeddings),
			(SELECT count(*) FROM job_intents),
			(SELECT count(*) FROM news),
			(SELECT count(*) FROM job_fairs),
			(SELECT count(*) FROM part_time_jobs),
			(SELECT count(*) FROM favorites)`).
		Scan(&st.Users, &st.Seekers, &st.Employers, &st.Jobs, &st.Embeddings, &st.Intents, &st.News, &st.JobFairs, &st.PartTime, &st.Favorites)
	return st, mapErr(err)
}

func (s *Store) GetMyStats(ctx context.Context, userID int64, role string) (model.MyStats, error) {
	var st model.MyStats
	switch role {
	case "seeker":
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM job_intents WHERE seeker_id = $1),
				(SELECT count(*) FROM favorites WHERE user_id = $1),
				(SELECT length(resume_text) FROM users WHERE id = $1)`,
			userID).Scan(&st.IntentsSent, &st.Favorites, &st.ResumeChars)
		return st, mapErr(err)
	case "employer":
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM jobs WHERE employer_id = $1),
				(SELECT count(*) FROM job_intents i JOIN jobs j ON j.id = i.job_id WHERE j.employer_id = $1),
				(SELECT count(*) FROM favorites WHERE user_id = $1)`,
			userID).Scan(&st.JobsPublished, &st.IntentsReceived, &st.Favorites)
		return st, mapErr(err)
	default:
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM job_intents),
				(SELECT count(*) FROM favorites)`).
			Scan(&st.IntentsSent, &st.Favorites)
		return st, mapErr(err)
	}
}
