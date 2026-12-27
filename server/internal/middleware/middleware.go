// Package middleware contains cross-cutting HTTP middleware (auth, CORS, logging,
// security headers and rate limiting) shared by all route modules.
package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"

	"semantic-job-matc/server/internal/service"
)

const (
	ctxUserID = "userID"
	ctxRole   = "role"
)

// Manager builds middleware bound to the auth service and CORS settings.
type Manager struct {
	auth           *service.AuthService
	allowedOrigins map[string]bool
	audit          *service.AuditService
	denialLogLimit *rate.Limiter
}

func NewManager(auth *service.AuthService, allowedOrigins []string, audit *service.AuditService) *Manager {
	allowed := make(map[string]bool, len(allowedOrigins))
	for _, o := range allowedOrigins {
		if o != "*" && o != "null" && o != "" {
			allowed[o] = true
		}
	}
	return &Manager{auth: auth, allowedOrigins: allowed, audit: audit, denialLogLimit: rate.NewLimiter(5, 20)}
}

// UserID returns the authenticated user ID stored in the gin context.
func UserID(c *gin.Context) int64 {
	v, _ := c.Get(ctxUserID)
	id, _ := v.(int64)
	return id
}

// Role returns the authenticated user's role stored in the gin context.
func Role(c *gin.Context) string { return c.GetString(ctxRole) }

// Recovery keeps raw request headers, panic data and user input out of logs.
func (m *Manager) Recovery() gin.HandlerFunc {
	return gin.CustomRecoveryWithWriter(nil, func(c *gin.Context, _ any) {
		slog.Error("request panic", "request_id", c.Writer.Header().Get("X-Request-ID"), "path", c.FullPath())
		if c.Writer.Written() {
			c.Abort()
			return
		}
		abort(c, http.StatusInternalServerError, 50000, "服务器内部错误")
	})
}

// BodyLimit applies to /api. Multipart resume uploads have a separate file and body cap.
func (m *Manager) BodyLimit() gin.HandlerFunc {
	const maxJSONBytes = 1 << 20
	return func(c *gin.Context) {
		if c.FullPath() != "/api/auth/resume/upload" {
			if c.Request.ContentLength > maxJSONBytes {
				abort(c, http.StatusRequestEntityTooLarge, 41300, "请求体不能超过 1 MiB")
				return
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxJSONBytes)
		}
		c.Next()
	}
}

func (m *Manager) SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("X-XSS-Protection", "0")
		c.Header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
		if strings.HasPrefix(c.FullPath(), "/api/") {
			c.Header("Cache-Control", "no-store")
		}
		c.Next()
	}
}

func (m *Manager) RequestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		reqID := newRequestID()
		c.Header("X-Request-ID", reqID)
		c.Next()
		slog.Info("http_request",
			"request_id", reqID,
			"method", c.Request.Method,
			"path", c.FullPath(),
			"status", c.Writer.Status(),
			"latency_ms", time.Since(start).Milliseconds(),
			"client_ip", c.ClientIP(),
		)
	}
}

func newRequestID() string {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 16)
	}
	return hex.EncodeToString(b)
}

func (m *Manager) CORS() gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		c.Writer.Header().Add("Vary", "Origin")
		if m.allowedOrigins[origin] {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Expose-Headers", "X-Request-ID, Retry-After")
		}
		if c.Request.Method == http.MethodOptions {
			if origin != "" && !m.allowedOrigins[origin] {
				abort(c, http.StatusForbidden, 40302, "跨域来源未获允许")
				return
			}
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

// Cap denial audit writes independently of successful business operations.
func (m *Manager) deny(c *gin.Context, status, code int, message string) {
	if m.denialLogLimit.Allow() {
		detail := c.Request.Method + " " + c.FullPath() + " code=" + strconv.Itoa(code)
		m.audit.Record(c.Request.Context(), UserID(c), "auth.denied", detail)
	}
	abort(c, status, code, message)
}

// AuthRequired validates the Bearer token and loads user claims into the context.
func (m *Manager) AuthRequired() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := strings.Fields(c.GetHeader("Authorization"))
		if len(header) != 2 || !strings.EqualFold(header[0], "Bearer") || len(header[1]) > 4096 {
			m.deny(c, http.StatusUnauthorized, 40100, "未登录或令牌缺失")
			return
		}
		claims, err := m.auth.ValidateToken(c.Request.Context(), header[1])
		if err != nil {
			switch {
			case errors.Is(err, service.ErrUserDisabled):
				m.deny(c, http.StatusForbidden, 40301, "账号已被停用，请联系管理员")
			case errors.Is(err, service.ErrInvalidToken):
				m.deny(c, http.StatusUnauthorized, 40102, "令牌无效或已过期")
			default:
				abort(c, http.StatusServiceUnavailable, 50301, "暂时无法验证账号，请稍后重试")
			}
			return
		}
		c.Set(ctxUserID, claims.UserID)
		c.Set(ctxRole, claims.Role)
		c.Next()
	}
}

// RequireRole restricts access to the given roles.
func (m *Manager) RequireRole(roles ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		role := Role(c)
		for _, r := range roles {
			if role == r {
				c.Next()
				return
			}
		}
		m.deny(c, http.StatusForbidden, 40300, "当前角色无权访问该接口")
	}
}

const maxLimiterIPs = 10000

type ipBucket struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type ipLimiter struct {
	mu        sync.Mutex
	limiters  map[string]*ipBucket
	lastSweep time.Time
	rps       rate.Limit
	burst     int
}

func (l *ipLimiter) allow(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now.Sub(l.lastSweep) >= time.Minute {
		for key, b := range l.limiters {
			if now.Sub(b.lastSeen) >= 5*time.Minute {
				delete(l.limiters, key)
			}
		}
		l.lastSweep = now
	}
	b := l.limiters[ip]
	if b == nil {
		if len(l.limiters) >= maxLimiterIPs {
			return false
		}
		b = &ipBucket{limiter: rate.NewLimiter(l.rps, l.burst)}
		l.limiters[ip] = b
	}
	b.lastSeen = now
	return b.limiter.AllowN(now, 1)
}

// RateLimit limits requests per client IP using a token bucket.
func (m *Manager) RateLimit(rps float64, burst int) gin.HandlerFunc {
	limiter := &ipLimiter{limiters: make(map[string]*ipBucket), rps: rate.Limit(rps), burst: burst}
	return func(c *gin.Context) {
		if !limiter.allow(c.ClientIP(), time.Now()) {
			c.Header("Retry-After", "1")
			abort(c, http.StatusTooManyRequests, 42900, "请求过于频繁，请稍后再试")
			return
		}
		c.Next()
	}
}

func abort(c *gin.Context, status, code int, message string) {
	c.AbortWithStatusJSON(status, gin.H{"code": code, "message": message})
}
