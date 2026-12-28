package service

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

type IntentService struct {
	intents repository.IntentRepository
}

func NewIntentService(intents repository.IntentRepository) *IntentService {
	return &IntentService{intents: intents}
}

func (s *IntentService) Create(ctx context.Context, jobID, seekerID int64, message string) (model.Intent, error) {
	it, err := s.intents.CreateIntent(ctx, jobID, seekerID, message)
	return it, mapRepoErr(err)
}

func (s *IntentService) Invite(ctx context.Context, jobID, employerID, seekerID int64, message string) (model.Intent, error) {
	it, err := s.intents.CreateInvitation(ctx, jobID, employerID, seekerID, message)
	return it, mapRepoErr(err)
}

func (s *IntentService) List(ctx context.Context, userID int64, role string, invitation bool) ([]model.Intent, error) {
	items, err := s.intents.ListIntents(ctx, userID, role, invitation)
	return items, mapRepoErr(err)
}

func (s *IntentService) SetStatus(ctx context.Context, id, userID int64, role, status string, invitation bool) error {
	sender, receiver := "seeker", "employer"
	if invitation {
		sender, receiver = receiver, sender
	}
	switch status {
	case "withdrawn":
		if role != sender {
			return ErrIntentForbidden
		}
	case "accepted", "rejected":
		if role != receiver {
			return ErrIntentForbidden
		}
	default:
		return NewValidationError("意向状态无效")
	}
	return mapRepoErr(s.intents.SetIntentStatus(ctx, id, userID, role, status, invitation))
}
