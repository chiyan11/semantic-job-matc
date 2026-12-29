package service

import (
	"context"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

type FavoriteService struct {
	users     repository.UserRepository
	favorites repository.FavoriteRepository
}

func NewFavoriteService(users repository.UserRepository, favorites repository.FavoriteRepository) *FavoriteService {
	return &FavoriteService{users: users, favorites: favorites}
}

func (s *FavoriteService) ListTalents(ctx context.Context, viewerID int64, q string) ([]model.SeekerProfile, error) {
	return s.users.ListSeekers(ctx, viewerID, q)
}

func (s *FavoriteService) AddFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	return mapRepoErr(s.favorites.AddFavorite(ctx, userID, targetType, targetID))
}

func (s *FavoriteService) RemoveFavorite(ctx context.Context, userID int64, targetType string, targetID int64) error {
	return mapRepoErr(s.favorites.RemoveFavorite(ctx, userID, targetType, targetID))
}

func (s *FavoriteService) ListFavoriteJobs(ctx context.Context, userID int64) ([]model.FavoriteJob, error) {
	return s.favorites.ListFavoriteJobs(ctx, userID)
}

func (s *FavoriteService) ListFavoriteTalents(ctx context.Context, userID int64) ([]model.SeekerProfile, error) {
	return s.favorites.ListFavoriteTalents(ctx, userID)
}
