package repository

import (
	"context"
	"errors"

	"semantic-job-matc/server/internal/model"
)

// Storage-agnostic errors returned by repository implementations.
var (
	ErrNotFound = errors.New("repository: not found")
	ErrConflict = errors.New("repository: conflict")
)

// Repositories aggregates all repository interfaces so services can depend on
// abstractions instead of concrete database code.
type Repositories struct {
	Users     UserRepository
	Jobs      JobRepository
	Intents   IntentRepository
	Content   ContentRepository
	Favorites FavoriteRepository
	Audit     AuditRepository
	Stats     StatsRepository
}

type UserRepository interface {
	CreateUser(ctx context.Context, email, passwordHash, name, role string) (model.User, error)
	GetUserByEmail(ctx context.Context, email string) (model.User, error)
	GetUserByID(ctx context.Context, id int64) (model.User, error)
	GetProfile(ctx context.Context, id int64) (model.Profile, error)
	UpdateUserProfile(ctx context.Context, id int64, name, phone, bio, resumeText string) (model.User, error)
	ListUsers(ctx context.Context) ([]model.User, error)
	GetManagedProfile(ctx context.Context, id int64) (model.ManagedProfile, error)
	UpdateManagedProfile(ctx context.Context, id int64, name, phone, bio string) (model.ManagedProfile, error)
	SetUserDisabled(ctx context.Context, id int64, disabled bool) error
	UpdateResume(ctx context.Context, id int64, text string) error
	GetPreference(ctx context.Context, id int64) (model.SeekerPreference, error)
	SavePreference(ctx context.Context, id int64, p model.SeekerPreference) error
	DeletePreference(ctx context.Context, id int64) error
	ListSeekers(ctx context.Context, viewerID int64, q string) ([]model.SeekerProfile, error)
}

type JobRepository interface {
	CountJobs(ctx context.Context) (int, error)
	CreateJob(ctx context.Context, employerID int64, title, company, city, description string) (model.Job, error)
	GetJob(ctx context.Context, id int64) (model.Job, error)
	GetEmployer(ctx context.Context, id int64) (model.Employer, error)
	ListOwnedJobs(ctx context.Context, employerID int64, modelVersion string) ([]model.ManagedJob, error)
	UpdateJob(ctx context.Context, job model.Job, modelVersion string) (model.ManagedJob, error)
	SetJobStatus(ctx context.Context, id, employerID int64, status string) error
	ListJobs(ctx context.Context, q string, limit int) ([]model.Job, error)
	ListAllJobs(ctx context.Context) ([]model.Job, error)
	UpsertJobEmbedding(ctx context.Context, job model.Job, vec []float32, modelVersion string) error
	JobsMissingEmbedding(ctx context.Context, modelVersion string) ([]model.Job, error)
	RecommendJobs(ctx context.Context, queryVec []float32, modelVersion string, topK int) ([]model.Recommendation, error)
}

type IntentRepository interface {
	CreateIntent(ctx context.Context, jobID, seekerID int64, message string) (model.Intent, error)
	CreateInvitation(ctx context.Context, jobID, employerID, seekerID int64, message string) (model.Intent, error)
	ListIntents(ctx context.Context, userID int64, role string, invitation bool) ([]model.Intent, error)
	SetIntentStatus(ctx context.Context, id, userID int64, role, status string, invitation bool) error
}

type ContentRepository interface {
	ListNews(ctx context.Context, category string, limit int) ([]model.News, error)
	GetNews(ctx context.Context, id int64) (model.News, error)
	CreateNews(ctx context.Context, title, category, content string, authorID int64) (model.News, error)
	UpdateNews(ctx context.Context, id int64, title, category, content string) (model.News, error)
	DeleteNews(ctx context.Context, id int64) error
	ListJobFairs(ctx context.Context) ([]model.JobFair, error)
	CreateJobFair(ctx context.Context, title, city, venue, eventDate, description string) (model.JobFair, error)
	UpdateJobFair(ctx context.Context, id int64, title, city, venue, eventDate, description string) (model.JobFair, error)
	DeleteJobFair(ctx context.Context, id int64) error
	ListPartTimeJobs(ctx context.Context) ([]model.PartTimeJob, error)
	CreatePartTimeJob(ctx context.Context, title, company, city, salary, description string) (model.PartTimeJob, error)
	UpdatePartTimeJob(ctx context.Context, id int64, title, company, city, salary, description string) (model.PartTimeJob, error)
	DeletePartTimeJob(ctx context.Context, id int64) error
}

type FavoriteRepository interface {
	AddFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error
	RemoveFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error
	ListFavoriteJobs(ctx context.Context, userID int64) ([]model.FavoriteJob, error)
	ListFavoriteTalents(ctx context.Context, userID int64) ([]model.SeekerProfile, error)
}

type AuditRepository interface {
	AddAuditLog(ctx context.Context, userID int64, action, detail string)
	ListAuditLogs(ctx context.Context, limit int) ([]model.AuditLog, error)
}

type StatsRepository interface {
	GetStats(ctx context.Context) (model.Stats, error)
	GetMyStats(ctx context.Context, userID int64, role string) (model.MyStats, error)
}
