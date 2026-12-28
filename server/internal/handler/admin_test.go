package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
	"semantic-job-matc/server/internal/security"
	"semantic-job-matc/server/internal/service"
)

// Only the operations under test are implemented. Unexpected database calls fail the test.
type adminStore struct {
	repository.UserRepository
	repository.ContentRepository
	repository.AuditRepository
	repository.JobRepository
	disabled bool
	action   string
	detail   string
}

func (s *adminStore) GetUserByID(_ context.Context, id int64) (model.User, error) {
	if id == 1 {
		return model.User{ID: id, Role: "admin"}, nil
	}
	return model.User{ID: id, Role: "seeker"}, nil
}

func (s *adminStore) SetUserDisabled(_ context.Context, _ int64, disabled bool) error {
	s.disabled = disabled
	return nil
}

func (s *adminStore) UpdateManagedProfile(_ context.Context, id int64, name, phone, bio string) (model.ManagedProfile, error) {
	return model.ManagedProfile{User: model.User{ID: id, Name: name}, Phone: phone, Bio: bio}, nil
}

func (s *adminStore) AddAuditLog(_ context.Context, _ int64, action, detail string) {
	s.action, s.detail = action, detail
}

func (s *adminStore) ListAllJobs(context.Context) ([]model.Job, error) {
	return []model.Job{{ID: 1, Title: "正常写入"}, {ID: 2, Title: "写入失败"}}, nil
}

func (s *adminStore) UpsertJobEmbedding(_ context.Context, job model.Job, _ []float32, _ string) error {
	if job.ID == 2 {
		return errors.New("simulated write failure")
	}
	return nil
}

type adminFixture struct {
	store  *adminStore
	admin  *AdminHandler
	router *gin.Engine
	tokens *security.TokenManager
}

func newAdminFixture(t *testing.T) *adminFixture {
	t.Helper()
	gin.SetMode(gin.TestMode)
	st := &adminStore{}
	emb, err := embed.New("hash", "test", "", "", 256)
	if err != nil {
		t.Fatal(err)
	}
	tokens := security.NewTokenManager("admin-handler-unit-test", 1)
	services := service.NewServices(repository.Repositories{Users: st, Jobs: st, Content: st, Audit: st}, emb, tokens)
	mw := middleware.NewManager(services.Auth, nil, services.Audit)
	r := gin.New()
	api := r.Group("/api", mw.BodyLimit())
	admin := NewAdminHandler(services.Admin, services.Jobs, services.Audit)
	admin.RegisterRoutes(api, mw)
	NewContentHandler(services.Content, services.Audit).RegisterRoutes(api, mw)
	return &adminFixture{st, admin, r, tokens}
}

func (f *adminFixture) request(t *testing.T, uid int64, method, path, body string, want int) string {
	t.Helper()
	req := httptest.NewRequest(method, "/api"+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if uid != 0 {
		u, err := f.store.GetUserByID(req.Context(), uid)
		if err != nil {
			t.Fatal(err)
		}
		token, err := f.tokens.Sign(u)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	f.router.ServeHTTP(rec, req)
	if rec.Code != want {
		t.Fatalf("%s %s: got %d, want %d: %s", method, path, rec.Code, want, rec.Body.String())
	}
	return rec.Body.String()
}

func TestAdminWritePermissions(t *testing.T) {
	f := newAdminFixture(t)
	for _, path := range []string{"/news/3", "/job-fairs/3", "/part-time-jobs/3", "/admin/users/3/profile", "/admin/users/3/disabled"} {
		f.request(t, 0, http.MethodPut, path, "{}", http.StatusUnauthorized)
		f.request(t, 2, http.MethodPut, path, "{}", http.StatusForbidden)
	}
	f.request(t, 2, http.MethodGet, "/admin/audit-logs", "", http.StatusForbidden)
	f.request(t, 2, http.MethodPost, "/admin/reindex", "", http.StatusForbidden)
}

func TestManagedUserUpdates(t *testing.T) {
	f := newAdminFixture(t)
	f.store.disabled = true
	const status = "/admin/users/2/disabled"
	for _, body := range []string{`{}`, `{"disabled":null}`, `{"disabled":"false"}`, `{"disabled":false} {}`} {
		f.request(t, 1, http.MethodPut, status, body, http.StatusBadRequest)
	}
	f.request(t, 1, http.MethodPut, "/admin/users/1/disabled", `{"disabled":false}`, http.StatusBadRequest)
	if !f.store.disabled || f.store.action != "" {
		t.Fatal("invalid status request mutated user or emitted success audit")
	}
	f.request(t, 1, http.MethodPut, status, `{"disabled":false}`, http.StatusOK)
	if f.store.disabled || f.store.action != "admin.user.disabled" {
		t.Fatal("explicit false must enable the account and emit an audit")
	}
	const profile = "/admin/users/2/profile"
	for _, body := range []string{`{"name":"   "}`, `{"name":"X","role":"admin"}`, `{"name":"X","resumeText":"secret"}`} {
		f.request(t, 1, http.MethodPut, profile, body, http.StatusBadRequest)
	}
	out := f.request(t, 1, http.MethodPut, profile, `{"name":"  求职者  ","phone":"123","bio":"测试"}`, http.StatusOK)
	if !strings.Contains(out, `"name":"求职者"`) || strings.Contains(out, "resumeText") ||
		f.store.action != "admin.user.profile.update" || f.store.detail != "user_id=2" {
		t.Fatalf("unexpected profile or audit: %s, %s %s", out, f.store.action, f.store.detail)
	}
	for _, limit := range []string{"0", "-1", "201", "invalid"} {
		f.request(t, 1, http.MethodGet, "/admin/audit-logs?limit="+limit, "", http.StatusBadRequest)
	}
}

func TestAdminContentValidation(t *testing.T) {
	f := newAdminFixture(t)
	for _, tc := range []struct{ path, body string }{
		{"/news", `{"title":"   ","category":"职场资讯","content":"1234567890"}`},
		{"/news", `{"title":"测试","category":"职场资讯","content":"12345     "}`},
		{"/news", `{"title":"测试","category":"无效分类","content":"1234567890"}`},
		{"/job-fairs", `{"title":"校招","eventDate":"2027-02-29"}`},
		{"/job-fairs", `{"title":"校招","eventDate":"0000-01-01"}`},
		{"/part-time-jobs", `{"title":"兼职","description":"     "}`},
		{"/part-time-jobs", `{"title":"兼职","description":"12345\u0000"}`},
	} {
		f.request(t, 1, http.MethodPost, tc.path, tc.body, http.StatusBadRequest)
		f.request(t, 1, http.MethodPut, tc.path+"/7", tc.body, http.StatusBadRequest)
		f.request(t, 1, http.MethodDelete, tc.path+"/0", "", http.StatusBadRequest)
	}
}

func TestReindexDoesNotHideFailures(t *testing.T) {
	f := newAdminFixture(t)
	f.admin.reindexing.Store(true)
	f.request(t, 1, http.MethodPost, "/admin/reindex", "", http.StatusConflict)
	f.admin.reindexing.Store(false)
	out := f.request(t, 1, http.MethodPost, "/admin/reindex", "", http.StatusBadGateway)
	if f.admin.reindexing.Load() || !strings.Contains(out, `"code":50220`) ||
		f.store.action != "admin.reindex.failed" || f.store.detail != "reindexed=1/2" {
		t.Fatalf("unexpected result: %s, %s %s", out, f.store.action, f.store.detail)
	}
}
