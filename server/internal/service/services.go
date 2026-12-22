package service

import (
	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/repository"
	"semantic-job-matc/server/internal/security"
)

// Services aggregates all application services; handlers depend on this bundle.
type Services struct {
	Auth      *AuthService
	Jobs      *JobService
	Intents   *IntentService
	Content   *ContentService
	Favorites *FavoriteService
	Admin     *AdminService
	Audit     *AuditService
}

func NewServices(repos repository.Repositories, emb embed.Embedder, tokens *security.TokenManager) *Services {
	return &Services{
		Auth:      NewAuthService(repos.Users, tokens),
		Jobs:      NewJobService(repos.Jobs, emb),
		Intents:   NewIntentService(repos.Jobs, repos.Intents),
		Content:   NewContentService(repos.Content),
		Favorites: NewFavoriteService(repos.Users, repos.Favorites),
		Admin:     NewAdminService(repos.Users, repos.Stats, repos.Audit),
		Audit:     NewAuditService(repos.Audit),
	}
}
