package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

func mapRepoErr(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, repository.ErrNotFound):
		return ErrNotFound
	case errors.Is(err, repository.ErrConflict):
		return ErrConflict
	default:
		return err
	}
}

// JobService owns job CRUD, embedding generation and semantic recommendation.
type JobService struct {
	jobs repository.JobRepository
	emb  embed.Embedder
}

func NewJobService(jobs repository.JobRepository, emb embed.Embedder) *JobService {
	return &JobService{jobs: jobs, emb: emb}
}

func (s *JobService) List(ctx context.Context, q string, limit int) ([]model.Job, error) {
	return s.jobs.ListJobs(ctx, q, limit)
}

func (s *JobService) Get(ctx context.Context, id int64) (model.Job, error) {
	j, err := s.jobs.GetJob(ctx, id)
	if err != nil {
		return model.Job{}, mapRepoErr(err)
	}
	return j, nil
}

func (s *JobService) Employer(ctx context.Context, id int64) (model.Employer, error) {
	e, err := s.jobs.GetEmployer(ctx, id)
	return e, mapRepoErr(err)
}

func (s *JobService) Mine(ctx context.Context, employerID int64) ([]model.ManagedJob, error) {
	return s.jobs.ListOwnedJobs(ctx, employerID, s.emb.ModelVersion())
}

func (s *JobService) SetStatus(ctx context.Context, id, employerID int64, status string) error {
	return mapRepoErr(s.jobs.SetJobStatus(ctx, id, employerID, status))
}

func (s *JobService) Create(ctx context.Context, employerID int64, title, company, city, description string) (model.ManagedJob, error) {
	j, err := s.jobs.CreateJob(ctx, employerID, title, company, city, description)
	if err != nil {
		return model.ManagedJob{}, mapRepoErr(err)
	}
	return s.indexSaved(ctx, model.ManagedJob{Job: j, Status: "open"}), nil
}

func (s *JobService) Update(ctx context.Context, job model.Job) (model.ManagedJob, error) {
	j, err := s.jobs.UpdateJob(ctx, job, s.emb.ModelVersion())
	if err != nil {
		return model.ManagedJob{}, mapRepoErr(err)
	}
	return s.indexSaved(ctx, j), nil
}

func (s *JobService) indexSaved(ctx context.Context, j model.ManagedJob) model.ManagedJob {
	if !j.Indexed {
		err := s.embedJob(ctx, j.Job)
		j.Indexed = err == nil
		if err != nil {
			slog.Error("embed saved job failed", "job_id", j.ID, "type", fmt.Sprintf("%T", err))
		}
	}
	return j
}

type RecommendResult struct {
	Items        []model.Recommendation `json:"items"`
	Total        int                    `json:"total"`
	ModelVersion string                 `json:"modelVersion"`
	TopK         int                    `json:"topK"`
}

func (s *JobService) Recommend(ctx context.Context, resumeText string, topK int) (RecommendResult, error) {
	if topK <= 0 {
		topK = 10
	}
	if topK > 50 {
		topK = 50
	}
	vecs, err := s.emb.Embed(ctx, []string{strings.TrimSpace(resumeText)})
	if err != nil {
		slog.Error("embed resume failed", "type", fmt.Sprintf("%T", err))
		return RecommendResult{}, ErrEmbeddingFailed
	}
	recs, err := s.jobs.RecommendJobs(ctx, vecs[0], s.emb.ModelVersion(), topK)
	if err != nil {
		return RecommendResult{}, err
	}
	return RecommendResult{
		Items:        recs,
		Total:        len(recs),
		ModelVersion: s.emb.ModelVersion(),
		TopK:         topK,
	}, nil
}

type ReindexResult struct {
	Reindexed    int    `json:"reindexed"`
	Total        int    `json:"total"`
	ModelVersion string `json:"modelVersion"`
}

func (s *JobService) Reindex(ctx context.Context) (ReindexResult, error) {
	jobs, err := s.jobs.ListAllJobs(ctx)
	if err != nil {
		return ReindexResult{}, err
	}
	count := 0
	for _, j := range jobs {
		if err := s.embedJob(ctx, j); err != nil {
			slog.Error("reindex job failed", "job_id", j.ID, "type", fmt.Sprintf("%T", err))
			continue
		}
		count++
	}
	return ReindexResult{Reindexed: count, Total: len(jobs), ModelVersion: s.emb.ModelVersion()}, nil
}

// EnsureEmbeddings embeds jobs that do not yet have a vector for the active model.
func (s *JobService) EnsureEmbeddings(ctx context.Context) (int, error) {
	missing, err := s.jobs.JobsMissingEmbedding(ctx, s.emb.ModelVersion())
	if err != nil {
		return 0, err
	}
	for _, j := range missing {
		if err := s.embedJob(ctx, j); err != nil {
			return 0, err
		}
	}
	return len(missing), nil
}

func (s *JobService) embedJob(ctx context.Context, j model.Job) error {
	vecs, err := s.emb.Embed(ctx, []string{jobText(j)})
	if err != nil {
		return err
	}
	return s.jobs.UpsertJobEmbedding(ctx, j, vecs[0], s.emb.ModelVersion())
}

func jobText(j model.Job) string {
	return strings.Join([]string{j.Title, j.Company, j.City, j.Description}, " ")
}
