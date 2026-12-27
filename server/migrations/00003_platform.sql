-- +goose Up
-- Version changes revoke all earlier JWTs, even after a user is re-enabled.
ALTER TABLE users ADD COLUMN token_version BIGINT NOT NULL DEFAULT 0 CHECK (token_version >= 0);

ALTER TABLE jobs ADD COLUMN status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed'));
CREATE INDEX jobs_employer_idx ON jobs (employer_id, id DESC);
CREATE INDEX job_intents_seeker_idx ON job_intents (seeker_id, id DESC);
CREATE INDEX job_fairs_date_idx ON job_fairs (event_date DESC, id DESC);

-- Use the same eligibility rule for public details, favorites, intents and recall.
CREATE VIEW available_jobs AS
    SELECT j.id, j.employer_id, j.title, j.company, j.city, j.description, j.created_at
    FROM jobs j JOIN users u ON u.id = j.employer_id
    WHERE j.status = 'open' AND NOT u.disabled AND u.role IN ('employer', 'admin');

-- An invitation and a job application can coexist for the same pair.
-- The employer is always the owner of job_id, so no client-supplied sender column.
CREATE TABLE recruitment_invitations (
    id BIGSERIAL PRIMARY KEY,
    job_id BIGINT NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
    seeker_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    message TEXT NOT NULL DEFAULT '' CHECK (char_length(message) <= 500),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (job_id, seeker_id)
);
CREATE INDEX recruitment_invitations_seeker_idx ON recruitment_invitations (seeker_id, id DESC);
ALTER TABLE job_intents ADD CONSTRAINT job_intents_status_check
    CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn'));

-- +goose Down
-- A rollback cannot represent invitations or retain closed positions in v2.
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT FROM recruitment_invitations) OR EXISTS (SELECT FROM jobs WHERE status = 'closed') THEN
        RAISE EXCEPTION 'Rollback blocked: back up and reconcile invitations and closed jobs first';
    END IF;
END $$;
-- +goose StatementEnd
ALTER TABLE job_intents DROP CONSTRAINT job_intents_status_check;
DROP TABLE recruitment_invitations;
DROP VIEW available_jobs;
DROP INDEX job_fairs_date_idx;
DROP INDEX job_intents_seeker_idx;
DROP INDEX jobs_employer_idx;
ALTER TABLE jobs DROP COLUMN status;
ALTER TABLE users DROP COLUMN token_version;
