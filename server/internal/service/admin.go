package service

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

type AdminService struct {
	users repository.UserRepository
	stats repository.StatsRepository
	audit repository.AuditRepository
}

func NewAdminService(users repository.UserRepository, stats repository.StatsRepository, audit repository.AuditRepository) *AdminService {
	return &AdminService{users: users, stats: stats, audit: audit}
}

func (s *AdminService) Stats(ctx context.Context) (model.Stats, error) {
	return s.stats.GetStats(ctx)
}

func (s *AdminService) MyStats(ctx context.Context, userID int64, role string) (model.MyStats, error) {
	return s.stats.GetMyStats(ctx, userID, role)
}

func (s *AdminService) ListUsers(ctx context.Context) ([]model.User, error) {
	return s.users.ListUsers(ctx)
}

func (s *AdminService) GetManagedProfile(ctx context.Context, id int64) (model.ManagedProfile, error) {
	p, err := s.users.GetManagedProfile(ctx, id)
	return p, mapRepoErr(err)
}

func (s *AdminService) UpdateManagedProfile(ctx context.Context, id int64, name, phone, bio string) (model.ManagedProfile, error) {
	p, err := s.users.UpdateManagedProfile(ctx, id, name, phone, bio)
	return p, mapRepoErr(err)
}

func (s *AdminService) SetUserDisabled(ctx context.Context, id int64, disabled bool) error {
	return mapRepoErr(s.users.SetUserDisabled(ctx, id, disabled))
}

func (s *AdminService) ListAuditLogs(ctx context.Context, limit int) ([]model.AuditLog, error) {
	return s.audit.ListAuditLogs(ctx, limit)
}

// AuditService records key operations. Swap the repository or make it async later
// without touching handlers.
type AuditService struct {
	audit repository.AuditRepository
}

func NewAuditService(audit repository.AuditRepository) *AuditService {
	return &AuditService{audit: audit}
}

func (s *AuditService) Record(ctx context.Context, userID int64, action, detail string) {
	if s == nil || s.audit == nil {
		return
	}
	s.audit.AddAuditLog(ctx, userID, action, detail)
}
