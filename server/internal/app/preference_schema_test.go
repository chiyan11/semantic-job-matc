package app_test

import (
	"bytes"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestPreferenceMigrationRollback(t *testing.T) {
	ctx := t.Context()
	u, schema := newTestSchema(t)
	migrate := func(action string, version string) {
		t.Helper()
		if _, err := migrateTestSchema(t, u, schema, action, version); err != nil {
			t.Fatalf("goose %s %s failed: %v", action, version, err)
		}
	}
	migrate("up-to", "3")
	db, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatalf("connect to test schema: %T", err)
	}
	defer func() {
		if err := db.Close(ctx); err != nil {
			t.Errorf("close migration test database: %v", err)
		}
	}()
	var id int64
	err = db.QueryRow(ctx, `INSERT INTO users(email,password_hash,name,role,resume_text)
		VALUES ('test@example.invalid','','合成用户','seeker','已有简历') RETURNING id`).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	migrate("up-to", "4")
	var n int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM "+schema+".seeker_preferences").Scan(&n); err != nil || n != 0 {
		t.Fatalf("expected no automatic preference, count=%d err=%v", n, err)
	}
	migrate("down-to", "3")
	var removed bool
	if err := db.QueryRow(ctx, "SELECT to_regclass($1) IS NULL", schema+".seeker_preferences").Scan(&removed); err != nil || !removed {
		t.Fatalf("empty preference table not removed: %v", err)
	}
	migrate("up-to", "4")
	if _, err := db.Exec(ctx, "INSERT INTO "+schema+".seeker_preferences(seeker_id,target_title) VALUES ($1,'数据分析')", id); err != nil {
		t.Fatal(err)
	}
	out, err := migrateTestSchema(t, u, schema, "down-to", "3")
	if err == nil || !bytes.Contains(out, []byte("rollback blocked")) {
		t.Fatal("expected a non-empty table to block downgrade")
	}
	var intact bool
	err = db.QueryRow(ctx, `SELECT p.target_title='数据分析' AND u.resume_text='已有简历'
	    AND (SELECT max(version_id) FROM goose_db_version)=4
	    FROM seeker_preferences p JOIN users u ON u.id=p.seeker_id WHERE u.id=$1`, id).Scan(&intact)
	if err != nil || !intact {
		t.Fatalf("failed downgrade changed data or version: %v", err)
	}
}

// Exercise the migration in the same isolated schema as the API tests.
// No HTTP preference routes are assumed here.
func TestPreferenceSchemaAndPrivacy(t *testing.T) {
	a := testApplication(t)
	db, ctx := a.Store().Pool, t.Context()
	if err := a.SeedDemo(ctx); err != nil {
		t.Fatal(err)
	}
	userID := func(role string) int64 {
		t.Helper()
		var id int64
		if err := db.QueryRow(ctx, "SELECT id FROM users WHERE role=$1", role).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, employer, admin := userID("seeker"), userID("employer"), userID("admin")
	exec := func(sql string, args ...any) {
		t.Helper()
		tag, err := db.Exec(ctx, sql, args...)
		if err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("expected one row, got %s, err=%v", tag, err)
		}
	}
	reject := func(code, sql string, args ...any) {
		t.Helper()
		_, err := db.Exec(ctx, sql, args...)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != code {
			t.Fatalf("expected SQLSTATE %s, got %v", code, err)
		}
	}
	assertVisible := func(viewer int64, want bool) {
		t.Helper()
		var got bool
		err := db.QueryRow(ctx, `SELECT EXISTS (
		    SELECT 1 FROM employer_visible_preferences($1) WHERE seeker_id=$2
		)`, viewer, owner).Scan(&got)
		if err != nil || got != want {
			t.Fatalf("viewer=%d visible=%t, want %t, error=%v", viewer, got, want, err)
		}
	}

	var city, visibility string
	err := db.QueryRow(ctx, `INSERT INTO seeker_preferences(seeker_id,target_title)
	    VALUES ($1,'后端开发') RETURNING city,visibility`, owner).Scan(&city, &visibility)
	if err != nil || city != "" || visibility != "private" {
		t.Fatalf("expected unrestricted city and private visibility, err=%v", err)
	}
	assertVisible(employer, false)
	const insert = "INSERT INTO seeker_preferences(seeker_id,target_title) VALUES ($1,'数据分析')"
	reject("23505", insert, owner)
	reject("23514", insert, employer)
	reject("23514", insert, admin)
	reject("23514", "UPDATE seeker_preferences SET seeker_id=$1", employer)
	for _, title := range []string{"", "工", " 前端", "前端\t", strings.Repeat("工", 101)} {
		reject("23514", "UPDATE seeker_preferences SET target_title=$1", title)
	}
	reject("23514", "UPDATE seeker_preferences SET city=$1", strings.Repeat("城", 51))
	reject("23514", "UPDATE seeker_preferences SET visibility='public'")

	exec(`UPDATE seeker_preferences SET visibility='employers', city='杭州' WHERE seeker_id=$1`, owner)
	assertVisible(employer, true)
	assertVisible(admin, false)
	assertVisible(owner, false)
	assertVisible(0, false)
	for _, id := range []int64{employer, owner} {
		exec("UPDATE users SET disabled=true WHERE id=$1", id)
		assertVisible(employer, false)
		if id == owner {
			reject("23514", "UPDATE seeker_preferences SET city='北京'")
		}
		exec("UPDATE users SET disabled=false WHERE id=$1", id)
		assertVisible(employer, true)
	}
	exec("UPDATE seeker_preferences SET visibility='private' WHERE seeker_id=$1", owner)
	assertVisible(employer, false)
	exec("DELETE FROM seeker_preferences WHERE seeker_id=$1", owner)
	assertVisible(employer, false)
}
