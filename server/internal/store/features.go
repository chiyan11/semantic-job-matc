package store

import (
	"context"
	"time"
)

type News struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	Category  string    `json:"category"`
	Content   string    `json:"content"`
	AuthorID  *int64    `json:"authorId,omitempty"`
	Author    string    `json:"author"`
	CreatedAt time.Time `json:"createdAt"`
}

type JobFair struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	City        string    `json:"city"`
	Venue       string    `json:"venue"`
	EventDate   string    `json:"eventDate"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type PartTimeJob struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Company     string    `json:"company"`
	City        string    `json:"city"`
	Salary      string    `json:"salary"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"createdAt"`
}

type AuditLog struct {
	ID        int64     `json:"id"`
	UserID    *int64    `json:"userId,omitempty"`
	UserName  string    `json:"userName"`
	Action    string    `json:"action"`
	Detail    string    `json:"detail"`
	CreatedAt time.Time `json:"createdAt"`
}

type SeekerProfile struct {
	ID         int64     `json:"id"`
	Email      string    `json:"email"`
	Name       string    `json:"name"`
	Phone      string    `json:"phone"`
	Bio        string    `json:"bio"`
	ResumeText string    `json:"resumeText"`
	CreatedAt  time.Time `json:"createdAt"`
}

type FavoriteJob struct {
	Job
	FavoritedAt time.Time `json:"favoritedAt"`
}

type Stats struct {
	Users      int `json:"users"`
	Seekers    int `json:"seekers"`
	Employers  int `json:"employers"`
	Jobs       int `json:"jobs"`
	Embeddings int `json:"embeddings"`
	Intents    int `json:"intents"`
	News       int `json:"news"`
	JobFairs   int `json:"jobFairs"`
	PartTime   int `json:"partTimeJobs"`
	Favorites  int `json:"favorites"`
}

type MyStats struct {
	IntentsSent     int `json:"intentsSent,omitempty"`
	Favorites       int `json:"favorites,omitempty"`
	JobsPublished   int `json:"jobsPublished,omitempty"`
	IntentsReceived int `json:"intentsReceived,omitempty"`
	ResumeChars     int `json:"resumeChars,omitempty"`
}

func (s *Store) UpdateUserProfile(ctx context.Context, id int64, name, phone, bio, resumeText string) (User, error) {
	var u User
	err := s.Pool.QueryRow(ctx, `
		UPDATE users
		SET name = $2, phone = $3, bio = $4, resume_text = $5
		WHERE id = $1
		RETURNING id, email, password_hash, name, role, created_at`,
		id, name, phone, bio, resumeText,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt)
	if err != nil {
		return User{}, err
	}
	return u, nil
}

type Profile struct {
	User
	Phone      string `json:"phone"`
	Bio        string `json:"bio"`
	ResumeText string `json:"resumeText"`
}

func (s *Store) GetProfile(ctx context.Context, id int64) (Profile, error) {
	var p Profile
	err := s.Pool.QueryRow(ctx, `
		SELECT id, email, password_hash, name, role, phone, bio, resume_text, created_at
		FROM users WHERE id = $1`, id,
	).Scan(&p.ID, &p.Email, &p.PasswordHash, &p.Name, &p.Role, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt)
	if err != nil {
		return Profile{}, err
	}
	return p, nil
}

func (s *Store) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, email, password_hash, name, role, created_at FROM users ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]User, 0)
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Name, &u.Role, &u.CreatedAt); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *Store) SetUserDisabled(ctx context.Context, id int64, disabled bool) error {
	tag, err := s.Pool.Exec(ctx, `UPDATE users SET disabled = $2 WHERE id = $1`, id, disabled)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgxNoRows()
	}
	return nil
}

func (s *Store) IsUserDisabled(ctx context.Context, id int64) (bool, error) {
	var disabled bool
	err := s.Pool.QueryRow(ctx, `SELECT disabled FROM users WHERE id = $1`, id).Scan(&disabled)
	return disabled, err
}

func (s *Store) ListSeekers(ctx context.Context, q string) ([]SeekerProfile, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, email, name, phone, bio, resume_text, created_at
		FROM users
		WHERE role = 'seeker' AND disabled = false
		  AND ($1 = '' OR name ILIKE '%' || $1 || '%' OR bio ILIKE '%' || $1 || '%' OR resume_text ILIKE '%' || $1 || '%')
		ORDER BY id DESC
		LIMIT 100`, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SeekerProfile, 0)
	for rows.Next() {
		var p SeekerProfile
		if err := rows.Scan(&p.ID, &p.Email, &p.Name, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ---------- news ----------

func (s *Store) ListNews(ctx context.Context, category string, limit int) ([]News, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT n.id, n.title, n.category, n.content, n.author_id, COALESCE(u.name, '平台'), n.created_at
		FROM news n LEFT JOIN users u ON u.id = n.author_id
		WHERE $1 = '' OR n.category = $1
		ORDER BY n.id DESC LIMIT $2`, category, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]News, 0)
	for rows.Next() {
		var n News
		if err := rows.Scan(&n.ID, &n.Title, &n.Category, &n.Content, &n.AuthorID, &n.Author, &n.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) CreateNews(ctx context.Context, title, category, content string, authorID int64) (News, error) {
	var n News
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO news (title, category, content, author_id) VALUES ($1, $2, $3, $4)
		RETURNING id, title, category, content, author_id, created_at`,
		title, category, content, authorID,
	).Scan(&n.ID, &n.Title, &n.Category, &n.Content, &n.AuthorID, &n.CreatedAt)
	return n, err
}

func (s *Store) DeleteNews(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM news WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgxNoRows()
	}
	return nil
}

// ---------- job fairs ----------

func (s *Store) ListJobFairs(ctx context.Context) ([]JobFair, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, title, city, venue, to_char(event_date, 'YYYY-MM-DD'), description, created_at
		FROM job_fairs ORDER BY event_date DESC, id DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]JobFair, 0)
	for rows.Next() {
		var f JobFair
		if err := rows.Scan(&f.ID, &f.Title, &f.City, &f.Venue, &f.EventDate, &f.Description, &f.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func (s *Store) CreateJobFair(ctx context.Context, title, city, venue, eventDate, description string) (JobFair, error) {
	var f JobFair
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO job_fairs (title, city, venue, event_date, description)
		VALUES ($1, $2, $3, $4::date, $5)
		RETURNING id, title, city, venue, to_char(event_date, 'YYYY-MM-DD'), description, created_at`,
		title, city, venue, eventDate, description,
	).Scan(&f.ID, &f.Title, &f.City, &f.Venue, &f.EventDate, &f.Description, &f.CreatedAt)
	return f, err
}

func (s *Store) DeleteJobFair(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM job_fairs WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgxNoRows()
	}
	return nil
}

// ---------- part-time jobs ----------

func (s *Store) ListPartTimeJobs(ctx context.Context) ([]PartTimeJob, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT id, title, company, city, salary, description, created_at
		FROM part_time_jobs ORDER BY id DESC LIMIT 100`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]PartTimeJob, 0)
	for rows.Next() {
		var p PartTimeJob
		if err := rows.Scan(&p.ID, &p.Title, &p.Company, &p.City, &p.Salary, &p.Description, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) CreatePartTimeJob(ctx context.Context, title, company, city, salary, description string) (PartTimeJob, error) {
	var p PartTimeJob
	err := s.Pool.QueryRow(ctx, `
		INSERT INTO part_time_jobs (title, company, city, salary, description)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, title, company, city, salary, description, created_at`,
		title, company, city, salary, description,
	).Scan(&p.ID, &p.Title, &p.Company, &p.City, &p.Salary, &p.Description, &p.CreatedAt)
	return p, err
}

func (s *Store) DeletePartTimeJob(ctx context.Context, id int64) error {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM part_time_jobs WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgxNoRows()
	}
	return nil
}

// ---------- favorites ----------

func (s *Store) AddFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO favorites (user_id, target_type, target_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, target_type, target_id) DO NOTHING`, userID, targetType, targetID)
	return err
}

func (s *Store) RemoveFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	_, err := s.Pool.Exec(ctx, `
		DELETE FROM favorites WHERE user_id = $1 AND target_type = $2 AND target_id = $3`,
		userID, targetType, targetID)
	return err
}

func (s *Store) ListFavoriteJobs(ctx context.Context, userID int64) ([]FavoriteJob, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at, f.created_at
		FROM favorites f JOIN jobs j ON j.id = f.target_id
		WHERE f.user_id = $1 AND f.target_type = 'job'
		ORDER BY f.created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]FavoriteJob, 0)
	for rows.Next() {
		var f FavoriteJob
		if err := rows.Scan(&f.ID, &f.EmployerID, &f.Title, &f.Company, &f.City, &f.Description, &f.CreatedAt, &f.FavoritedAt); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func (s *Store) ListFavoriteTalents(ctx context.Context, userID int64) ([]SeekerProfile, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT u.id, u.email, u.name, u.phone, u.bio, u.resume_text, u.created_at
		FROM favorites f JOIN users u ON u.id = f.target_id
		WHERE f.user_id = $1 AND f.target_type = 'talent'
		ORDER BY f.created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SeekerProfile, 0)
	for rows.Next() {
		var p SeekerProfile
		if err := rows.Scan(&p.ID, &p.Email, &p.Name, &p.Phone, &p.Bio, &p.ResumeText, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ---------- audit ----------

func (s *Store) AddAuditLog(ctx context.Context, userID int64, action, detail string) {
	var uid *int64
	if userID > 0 {
		uid = &userID
	}
	_, _ = s.Pool.Exec(ctx, `INSERT INTO audit_logs (user_id, action, detail) VALUES ($1, $2, $3)`, uid, action, detail)
}

func (s *Store) ListAuditLogs(ctx context.Context, limit int) ([]AuditLog, error) {
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	rows, err := s.Pool.Query(ctx, `
		SELECT a.id, a.user_id, COALESCE(u.name, '匿名'), a.action, a.detail, a.created_at
		FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
		ORDER BY a.id DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]AuditLog, 0)
	for rows.Next() {
		var a AuditLog
		if err := rows.Scan(&a.ID, &a.UserID, &a.UserName, &a.Action, &a.Detail, &a.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// ---------- stats ----------

func (s *Store) GetStats(ctx context.Context) (Stats, error) {
	var st Stats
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
	return st, err
}

func (s *Store) GetMyStats(ctx context.Context, userID int64, role string) (MyStats, error) {
	var st MyStats
	switch role {
	case "seeker":
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM job_intents WHERE seeker_id = $1),
				(SELECT count(*) FROM favorites WHERE user_id = $1),
				(SELECT length(resume_text) FROM users WHERE id = $1)`,
			userID).Scan(&st.IntentsSent, &st.Favorites, &st.ResumeChars)
		return st, err
	case "employer":
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM jobs WHERE employer_id = $1),
				(SELECT count(*) FROM job_intents i JOIN jobs j ON j.id = i.job_id WHERE j.employer_id = $1),
				(SELECT count(*) FROM favorites WHERE user_id = $1)`,
			userID).Scan(&st.JobsPublished, &st.IntentsReceived, &st.Favorites)
		return st, err
	default:
		err := s.Pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM job_intents),
				(SELECT count(*) FROM favorites)`,
			).Scan(&st.IntentsSent, &st.Favorites)
		return st, err
	}
}
