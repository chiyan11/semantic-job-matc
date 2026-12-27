package service

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// ContentService covers news (就业指南), job fairs (招聘会) and part-time jobs (兼职信息).
type ContentService struct {
	content repository.ContentRepository
}

func NewContentService(content repository.ContentRepository) *ContentService {
	return &ContentService{content: content}
}

func (s *ContentService) ListNews(ctx context.Context, category string) ([]model.News, error) {
	return s.content.ListNews(ctx, category, 100)
}

func (s *ContentService) GetNews(ctx context.Context, id int64) (model.News, error) {
	n, err := s.content.GetNews(ctx, id)
	if err != nil {
		return model.News{}, mapRepoErr(err)
	}
	return n, nil
}

func (s *ContentService) CreateNews(ctx context.Context, title, category, content string, authorID int64) (model.News, error) {
	return s.content.CreateNews(ctx, title, category, content, authorID)
}

func (s *ContentService) UpdateNews(ctx context.Context, id int64, title, category, content string) (model.News, error) {
	n, err := s.content.UpdateNews(ctx, id, title, category, content)
	return n, mapRepoErr(err)
}

func (s *ContentService) DeleteNews(ctx context.Context, id int64) error {
	return mapRepoErr(s.content.DeleteNews(ctx, id))
}

func (s *ContentService) ListJobFairs(ctx context.Context) ([]model.JobFair, error) {
	return s.content.ListJobFairs(ctx)
}

func (s *ContentService) CreateJobFair(ctx context.Context, title, city, venue, eventDate, description string) (model.JobFair, error) {
	return s.content.CreateJobFair(ctx, title, city, venue, eventDate, description)
}

func (s *ContentService) UpdateJobFair(ctx context.Context, id int64, title, city, venue, eventDate, description string) (model.JobFair, error) {
	f, err := s.content.UpdateJobFair(ctx, id, title, city, venue, eventDate, description)
	return f, mapRepoErr(err)
}

func (s *ContentService) DeleteJobFair(ctx context.Context, id int64) error {
	return mapRepoErr(s.content.DeleteJobFair(ctx, id))
}

func (s *ContentService) ListPartTimeJobs(ctx context.Context) ([]model.PartTimeJob, error) {
	return s.content.ListPartTimeJobs(ctx)
}

func (s *ContentService) CreatePartTimeJob(ctx context.Context, title, company, city, salary, description string) (model.PartTimeJob, error) {
	return s.content.CreatePartTimeJob(ctx, title, company, city, salary, description)
}

func (s *ContentService) UpdatePartTimeJob(ctx context.Context, id int64, title, company, city, salary, description string) (model.PartTimeJob, error) {
	p, err := s.content.UpdatePartTimeJob(ctx, id, title, company, city, salary, description)
	return p, mapRepoErr(err)
}

func (s *ContentService) DeletePartTimeJob(ctx context.Context, id int64) error {
	return mapRepoErr(s.content.DeletePartTimeJob(ctx, id))
}
