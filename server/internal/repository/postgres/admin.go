package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	"semantic-job-matc/server/internal/model"
)

func scanManagedProfile(row pgx.Row) (model.ManagedProfile, error) {
	var p model.ManagedProfile
	err := row.Scan(&p.ID, &p.Email, &p.Name, &p.Role, &p.Disabled, &p.Phone, &p.Bio, &p.CreatedAt)
	return p, mapErr(err)
}

func (s *Store) GetManagedProfile(ctx context.Context, id int64) (model.ManagedProfile, error) {
	return scanManagedProfile(s.db.QueryRow(ctx, `
		SELECT id, email, name, role, disabled, phone, bio, created_at
		FROM users WHERE id = $1 AND role IN ('seeker', 'employer')`, id))
}

func (s *Store) UpdateManagedProfile(ctx context.Context, id int64, name, phone, bio string) (model.ManagedProfile, error) {
	// Keep eligibility and writes in one statement. An admin edit must never
	// overwrite credentials, role, account status or a concurrent resume edit.
	return scanManagedProfile(s.db.QueryRow(ctx, `
		UPDATE users SET name = $2, phone = $3, bio = $4
		WHERE id = $1 AND role IN ('seeker', 'employer')
		RETURNING id, email, name, role, disabled, phone, bio, created_at`, id, name, phone, bio))
}
