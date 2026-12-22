package service

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

type IntentService struct {
	jobs    repository.JobRepository
	intents repository.IntentRepository
}

func NewIntentService(jobs repository.JobRepository, intents repository.IntentRepository) *IntentService {
	return &IntentService{jobs: jobs, intents: intents}
}

func (s *IntentService) Create(ctx context.Context, jobID, seekerID int64, message string) (model.Intent, error) {
	if _, err := s.jobs.GetJob(ctx, jobID); err != nil {
		return model.Intent{}, mapRepoErr(err)
	}
	it, err := s.intents.CreateIntent(ctx, jobID, seekerID, message)
	if err != nil {
		return model.Intent{}, mapRepoErr(err)
	}
	return it, nil
}

func (s *IntentService) List(ctx context.Context, userID int64, role string) ([]model.Intent, error) {
	return s.intents.ListIntents(ctx, userID, role)
}
