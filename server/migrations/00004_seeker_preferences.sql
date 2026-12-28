-- +goose Up
-- Existing accounts have no preference. Never infer one from a resume.
-- The primary key also serves both the owner lookup and the talent-list join.
CREATE TABLE seeker_preferences (
    seeker_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
    target_title TEXT NOT NULL CHECK (
        char_length(target_title) BETWEEN 2 AND 100
        AND target_title !~ '^[[:space:]]|[[:space:]]$'
    ),
    city TEXT NOT NULL DEFAULT '' CHECK (
        char_length(city) <= 50 AND city !~ '^[[:space:]]|[[:space:]]$'
    ),
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'employers'))
);

-- Reject writes to a disabled or non-seeker account even on an upsert.
-- +goose StatementBegin
CREATE FUNCTION check_preference_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.seeker_id <> OLD.seeker_id THEN
        RAISE EXCEPTION 'cannot transfer a preference' USING ERRCODE = '23514';
    END IF;
    PERFORM 1 FROM users
        WHERE id = NEW.seeker_id AND role = 'seeker' AND NOT disabled FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'an active seeker is required' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER preference_owner_guard BEFORE INSERT OR UPDATE ON seeker_preferences
    FOR EACH ROW EXECUTE FUNCTION check_preference_owner();

-- The caller binds the authenticated viewer, never an ID from the HTTP request.
-- Bind table names at migration time, including in per-test schemas.
-- +goose StatementBegin
CREATE FUNCTION employer_visible_preferences(viewer_id BIGINT)
RETURNS TABLE (seeker_id BIGINT, target_title TEXT, city TEXT, visibility TEXT)
LANGUAGE SQL STABLE SECURITY INVOKER
BEGIN ATOMIC
    SELECT p.seeker_id, p.target_title, p.city, p.visibility
    FROM seeker_preferences p
    JOIN users owner ON owner.id = p.seeker_id
    WHERE owner.role = 'seeker' AND NOT owner.disabled
      AND p.visibility = 'employers'
      AND EXISTS (SELECT 1 FROM users viewer
                  WHERE viewer.id = viewer_id AND viewer.role = 'employer' AND NOT viewer.disabled);
END;
-- +goose StatementEnd

-- +goose Down
-- The guard and DROP run in the same Goose transaction. Block concurrent writes.
LOCK TABLE seeker_preferences IN ACCESS EXCLUSIVE MODE;
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM seeker_preferences) THEN
        RAISE EXCEPTION 'rollback blocked: preserve and reconcile seeker preferences before downgrading';
    END IF;
END $$;
-- +goose StatementEnd
DROP FUNCTION employer_visible_preferences(BIGINT);
DROP TABLE seeker_preferences;
DROP FUNCTION check_preference_owner();
