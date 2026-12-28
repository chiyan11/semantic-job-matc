package app_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"semantic-job-matc/server/internal/app"
	"semantic-job-matc/server/internal/config"
)

// Every case owns an empty schema. Keep the test database's public tables intact,
// including on failures, and make sure the application pool closes before cleanup.
func testApplication(t *testing.T) *app.App {
	t.Helper()
	return testApplicationWithModel(t, "hash", "hash-test-v1", "")
}

func newTestSchema(t *testing.T) (*url.URL, string) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set; skipping PostgreSQL integration test")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Path != "/jobmatc_test" {
		t.Fatal("TEST_DATABASE_URL must be a PostgreSQL URL for jobmatc_test")
	}
	ctx := t.Context()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("connect to test database: %T", err)
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	var safe bool
	if err := conn.QueryRow(ctx, "SELECT current_database() = 'jobmatc_test' AND to_regclass('public.available_jobs') IS NOT NULL").Scan(&safe); err != nil || !safe {
		t.Fatal("tests require a migrated jobmatc_test database")
	}
	schema := fmt.Sprintf("test_%d", time.Now().UnixNano())
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("cleanup test schema: %v", err)
		}
	})
	q := u.Query()
	q.Set("search_path", schema+",public")
	u.RawQuery = q.Encode()
	return u, schema
}

func migrateTestSchema(t *testing.T, u *url.URL, schema string, action ...string) ([]byte, error) {
	t.Helper()
	args := []string{"-env", "none", "-dir", "../../migrations", "-table", schema + ".goose_db_version"}
	cmd := exec.CommandContext(t.Context(), "goose-db", append(args, action...)...)
	cmd.Env = append(os.Environ(), "GOOSE_DRIVER=postgres", "GOOSE_DBSTRING="+u.String())
	return cmd.CombinedOutput()
}

func testApplicationWithModel(t *testing.T, provider, model, base string) *app.App {
	t.Helper()
	ctx := t.Context()
	u, schema := newTestSchema(t)
	if _, err := migrateTestSchema(t, u, schema, "up"); err != nil {
		t.Fatalf("migrate test schema using goose-db: %v", err)
	}
	a, err := app.New(ctx, config.Config{
		AppEnv: "development", DatabaseURL: u.String(), JWTSecret: "integration-test-secret",
		JWTExpireHours: 1, EmbeddingProvider: provider, EmbeddingModel: model, EmbeddingAPIBase: base,
		EmbeddingDim: 256, CORSAllowOrigins: []string{"http://localhost:5173"},
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(a.Close)
	var local bool
	if err := a.Store().Pool.QueryRow(ctx, "SELECT to_regclass($1) = 'users'::regclass", schema+".users").Scan(&local); err != nil || !local {
		t.Fatal("test schema isolation failed")
	}
	return a
}

type platformClient struct {
	t      *testing.T
	router http.Handler
}

func (p platformClient) call(method, path, token string, body any, status int) map[string]any {
	p.t.Helper()
	b, err := json.Marshal(body)
	if err != nil {
		p.t.Fatal(err)
	}
	req := httptest.NewRequest(method, "/api"+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	p.router.ServeHTTP(rec, req)
	var result struct {
		Code int            `json:"code"`
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || rec.Code != status ||
		(result.Code == 0) != (status < 300) || rec.Header().Get("Cache-Control") != "no-store" {
		p.t.Fatalf("%s %s: HTTP %d code %d, want %d; decode=%v", method, path, rec.Code, result.Code, status, err)
	}
	return result.Data
}

func (p platformClient) login(role string) (string, string) {
	p.t.Helper()
	result := p.call("POST", "/auth/login", "", map[string]string{"email": role + "@demo.local", "password": "demo1234"}, 200)
	return result["token"].(string), fmt.Sprint(result["user"].(map[string]any)["id"])
}

func TestPlatformAccessAndVisibility(t *testing.T) {
	a := testApplication(t)
	ctx := t.Context()
	if err := a.SeedDemo(ctx); err != nil {
		t.Fatal(err)
	}
	if n, err := a.EnsureEmbeddings(ctx); err != nil || n != 6 {
		t.Fatalf("index %d: %v", n, err)
	}
	p := platformClient{t, a.Router()}
	p.call("GET", "/admin/users", "", nil, 401)
	p.call("POST", "/auth/register", "", map[string]string{"email": "x@test.local", "name": "x", "role": "admin", "password": "test1234"}, 400)
	admin, aid := p.login("admin")
	seeker, sid := p.login("seeker")
	employer, eid := p.login("employer")
	p.call("GET", "/admin/users", employer, nil, 403)
	p.call("GET", "/talents", seeker, nil, 403)
	p.call("GET", "/favorites?type=talent", seeker, nil, 403)
	p.call("POST", "/favorites", seeker, map[string]any{"targetType": "talent", "targetId": 1}, 403)
	p.call("POST", "/favorites", employer, map[string]any{"targetType": "talent", "targetId": 9999}, 404)
	p.call("GET", "/admin/users/"+aid+"/profile", admin, nil, 400)
	const private = "测试专用简历不可写入日志"
	p.call("PUT", "/auth/me", seeker, map[string]string{"name": "修改后", "resumeText": private}, 200)
	if err := a.SeedDemo(ctx); err != nil {
		t.Fatal(err)
	}
	if got := p.call("GET", "/auth/me", seeker, nil, 200); got["resumeText"] != private || got["name"] != "修改后" {
		t.Fatal("restarting seed overwrote the profile")
	}
	for _, id := range []string{sid, eid} {
		path := "/admin/users/" + id + "/profile"
		p.call("PUT", path, admin, map[string]string{"name": "新名称", "phone": "123", "bio": "简介"}, 200)
		profile := p.call("GET", path, admin, nil, 200)
		if profile["phone"] != "123" || profile["resumeText"] != nil || profile["passwordHash"] != nil || profile["tokenVersion"] != nil {
			t.Fatal("managed profile did not honor the field allowlist")
		}
	}
	if p.call("GET", "/auth/me", seeker, nil, 200)["resumeText"] != private {
		t.Fatal("admin overwrote resume")
	}
	query := map[string]any{"resumeText": "推荐系统", "topK": 3}
	p.call("POST", "/recommend", employer, query, 403)
	p.call("POST", "/recommend", admin, query, 403)
	p.call("POST", "/recommend", seeker, map[string]string{"resumeText": "   "}, 400)
	results := p.call("POST", "/recommend", seeker, query, 200)
	if results["total"] != float64(3) {
		t.Fatal("Top-K failed")
	}
	job := results["items"].([]any)[0].(map[string]any)["id"]
	path := fmt.Sprintf("/jobs/%v", job)
	for range 2 {
		p.call("POST", "/favorites", seeker, map[string]any{"targetType": "job", "targetId": job}, 200)
	}
	if p.call("GET", "/stats/me", seeker, nil, 200)["favorites"] != float64(1) {
		t.Fatal("duplicate favorite")
	}
	state := "/admin/users/" + eid + "/disabled"
	p.call("PUT", state, admin, map[string]bool{"disabled": true}, 200)
	p.call("GET", "/auth/me", employer, nil, 403)
	p.call("GET", path, "", nil, 404)
	p.call("POST", path+"/intents", seeker, map[string]string{}, 404)
	if p.call("POST", "/recommend", seeker, query, 200)["total"] != float64(0) ||
		p.call("GET", "/favorites?type=job", seeker, nil, 200)["total"] != float64(0) {
		t.Fatal("disabled employer remains visible")
	}
	p.call("PUT", state, admin, map[string]bool{"disabled": false}, 200)
	p.call("GET", "/auth/me", employer, nil, 401)
	fresh, _ := p.login("employer")
	p.call("PUT", state, admin, map[string]bool{"disabled": false}, 200)
	p.call("GET", "/auth/me", fresh, nil, 200)
	p.call("GET", path, "", nil, 200)
	if _, err := a.Store().Pool.Exec(ctx, "UPDATE jobs SET status='closed' WHERE id=$1", int64(job.(float64))); err != nil {
		t.Fatal(err)
	}
	p.call("GET", path, "", nil, 404)
	p.call("POST", path+"/intents", seeker, map[string]string{}, 404)
	p.call("POST", "/admin/reindex", admin, nil, 200)
	stats := p.call("GET", "/admin/stats", admin, nil, 200)
	if stats["users"] != float64(3) || stats["jobs"] != float64(6) || stats["embeddings"] != float64(6) {
		t.Fatal("unexpected platform totals")
	}
	logs, _ := json.Marshal(p.call("GET", "/admin/audit-logs?limit=200", admin, nil, 200))
	if !bytes.Contains(logs, []byte("admin.user.disabled")) || bytes.Contains(logs, []byte(private)) || bytes.Contains(logs, []byte(seeker)) {
		t.Fatal("missing or unsafe audit records")
	}
}

func TestAdminContentLifecycle(t *testing.T) {
	a := testApplication(t)
	if err := a.SeedDemo(t.Context()); err != nil {
		t.Fatal(err)
	}
	p := platformClient{t, a.Router()}
	admin, _ := p.login("admin")
	seeker, _ := p.login("seeker")
	for _, tc := range []struct {
		path   string
		fields map[string]string
	}{
		{"/news", map[string]string{"category": "职场资讯", "content": "一篇包含足够内容的就业指导文章"}},
		{"/news", map[string]string{"category": "热点资讯", "content": "一篇包含足够内容的就业热点文章"}},
		{"/job-fairs", map[string]string{"city": "天津", "venue": "展厅", "eventDate": "2027-03-01"}},
		{"/part-time-jobs", map[string]string{"company": "示例单位", "description": "负责资料整理和归档工作"}},
	} {
		tc.fields["title"] = "原始标题"
		p.call("POST", tc.path, seeker, tc.fields, 403)
		item := p.call("POST", tc.path, admin, tc.fields, 201)
		path := fmt.Sprintf("%s/%v", tc.path, item["id"])
		tc.fields["title"] = "更新后的标题"
		p.call("PUT", path, admin, tc.fields, 200)
		list, _ := json.Marshal(p.call("GET", tc.path, "", nil, 200))
		if !strings.Contains(string(list), tc.fields["title"]) {
			t.Fatalf("%s did not persist", path)
		}
		p.call("DELETE", path, seeker, nil, 403)
		p.call("DELETE", path, admin, nil, 200)
		p.call("PUT", path, admin, tc.fields, 404)
		p.call("DELETE", path, admin, nil, 404)
	}
}
