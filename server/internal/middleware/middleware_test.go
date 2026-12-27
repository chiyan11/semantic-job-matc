package middleware

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
	"semantic-job-matc/server/internal/security"
	"semantic-job-matc/server/internal/service"
)

type authStore struct {
	repository.UserRepository
	repository.AuditRepository
	user model.User
	err  error
	logs []model.AuditLog
}

func (s *authStore) GetUserByID(context.Context, int64) (model.User, error) {
	return s.user, s.err
}

func (s *authStore) AddAuditLog(_ context.Context, id int64, action, detail string) {
	s.logs = append(s.logs, model.AuditLog{UserID: &id, Action: action, Detail: detail})
}

func TestAuthRolesAndDenialAudit(t *testing.T) {
	users := &authStore{user: model.User{ID: 7, Role: "seeker"}}
	tokens := security.NewTokenManager("test-key", 1)
	m := NewManager(service.NewAuthService(users, tokens), nil, service.NewAuditService(users))
	router := gin.New()
	router.GET("/api/users/:id", m.AuthRequired(), m.RequireRole("admin"), func(c *gin.Context) {
		if UserID(c) != users.user.ID || Role(c) != users.user.Role {
			t.Error("incorrect identity")
		}
		c.Status(http.StatusOK)
	})
	check := func(auth string, status int) {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/users/private-id?q=personal", nil)
		req.Header.Set("Authorization", auth)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("got %d, want %d", w.Code, status)
		}
	}
	token, err := tokens.Sign(users.user)
	if err != nil {
		t.Fatal(err)
	}
	check("", 401)
	check("Bearer invalid", 401)
	check("Bearer "+token, 403)
	if len(users.logs) != 3 || *users.logs[2].UserID != 7 || users.logs[2].Action != "auth.denied" ||
		users.logs[2].Detail != "GET /api/users/:id code=40300" {
		t.Fatal("invalid or unredacted audit entry")
	}
	users.user.Disabled = true
	check("Bearer "+token, 403)
	users.err = context.DeadlineExceeded
	check("Bearer "+token, 503)
	users.user.Disabled = false
	users.err = nil
	users.user.Role = "admin"
	check("Bearer "+token, 401)
	adminToken, err := tokens.Sign(users.user)
	if err != nil {
		t.Fatal(err)
	}
	check("bearer "+adminToken, 200)
}

func TestCORSAndAPICaps(t *testing.T) {
	const web = "http://localhost:5173"
	m := NewManager(nil, []string{"*", web}, nil)
	router := gin.New()
	router.Use(m.SecurityHeaders(), m.CORS(), m.BodyLimit())
	router.POST("/api/test", func(c *gin.Context) { c.Status(http.StatusOK) })
	for _, tc := range []struct {
		origin string
		status int
		allow  string
	}{
		{web, 204, web}, {"http://localhost:51730", 403, ""}, {"null", 403, ""},
	} {
		req := httptest.NewRequest(http.MethodOptions, "/api/test", nil)
		req.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != tc.status || w.Header().Get("Access-Control-Allow-Origin") != tc.allow ||
			w.Header().Get("Access-Control-Allow-Credentials") != "" || w.Header().Get("Vary") != "Origin" {
			t.Fatalf("unexpected preflight: %d %v", w.Code, w.Header())
		}
	}
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/test", bytes.NewReader(make([]byte, (1<<20)+1))))
	if w.Code != 413 || w.Header().Get("X-Frame-Options") != "DENY" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("expected body cap and security headers, got %d %v", w.Code, w.Header())
	}
}

func TestRateLimitAndCleanup(t *testing.T) {
	now := time.Now()
	l := ipLimiter{rps: 1, burst: 1, limiters: make(map[string]*ipBucket)}
	if !l.allow("a", now) || l.allow("a", now) || !l.allow("b", now) || !l.allow("a", now.Add(time.Second)) {
		t.Fatal("per-IP buckets did not throttle or refill correctly")
	}
	if !l.allow("c", now.Add(6*time.Minute)) || len(l.limiters) != 1 {
		t.Fatal("idle IP buckets retained")
	}
	m := NewManager(nil, nil, nil)
	router := gin.New()
	if err := router.SetTrustedProxies(nil); err != nil {
		t.Fatal(err)
	}
	router.GET("/", m.RateLimit(0.01, 1), func(c *gin.Context) { c.Status(http.StatusOK) })
	for i, ip := range []string{"192.0.2.1", "192.0.2.2"} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("X-Forwarded-For", ip)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if i == 0 && w.Code != 200 {
			t.Fatalf("first request rejected: %d", w.Code)
		}
		if i == 1 && (w.Code != 429 || w.Header().Get("Retry-After") == "") {
			t.Fatal("forwarded IP changed the bucket")
		}
	}
}

func TestPanicRecoveryAndLogging(t *testing.T) {
	var log bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&log, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	m := NewManager(nil, nil, nil)
	router := gin.New()
	router.Use(m.RequestLogger(), m.Recovery())
	router.GET("/api/:name", func(*gin.Context) { panic("secret payload") })
	req := httptest.NewRequest(http.MethodGet, "/api/secret-name?password=secret", nil)
	req.Header.Set("Authorization", "Bearer secret-token")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	if w.Code != 500 || w.Header().Get("X-Request-ID") == "" || !strings.Contains(log.String(), "/api/:name") ||
		strings.Contains(log.String()+w.Body.String(), "secret") {
		t.Fatal("panic response or logs leaked sensitive data or omitted the request ID")
	}
}
