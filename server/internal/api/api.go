package api

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/internal/config"
	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/store"
)

type Server struct {
	cfg   config.Config
	store *store.Store
	emb   embed.Embedder
}

type Claims struct {
	UserID int64  `json:"uid"`
	Role   string `json:"role"`
	Email  string `json:"email"`
	jwt.RegisteredClaims
}

type apiResponse struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

func NewRouter(cfg config.Config, st *store.Store, emb embed.Embedder) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	s := &Server{cfg: cfg, store: st, emb: emb}

	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(securityHeaders())
	r.Use(requestLogger())
	r.Use(corsMiddleware(cfg.CORSAllowOrigins))

	r.GET("/healthz", s.health)

	api := r.Group("/api")
	{
		auth := api.Group("/auth")
		auth.POST("/register", rateLimit(5, 10), s.register)
		auth.POST("/login", rateLimit(5, 10), s.login)
		auth.GET("/me", s.authRequired(), s.me)
		auth.PUT("/me", s.authRequired(), s.updateProfile)
		auth.POST("/resume/upload", s.authRequired(), s.requireRole("seeker"), s.uploadResume)

		api.GET("/jobs", s.listJobs)
		api.GET("/jobs/:id", s.getJob)
		api.POST("/jobs", s.authRequired(), s.requireRole("employer", "admin"), s.createJob)

		api.POST("/jobs/:id/intents", s.authRequired(), s.requireRole("seeker"), s.createIntent)
		api.GET("/intents", s.authRequired(), s.listIntents)

		api.POST("/recommend", s.authRequired(), rateLimit(10, 20), s.recommend)
		api.POST("/admin/reindex", s.authRequired(), s.requireRole("admin"), s.reindex)

		// 就业指南 / 招聘会 / 兼职信息
		api.GET("/news", s.listNews)
		api.GET("/news/:id", s.getNews)
		api.POST("/news", s.authRequired(), s.requireRole("admin"), s.createNews)
		api.DELETE("/news/:id", s.authRequired(), s.requireRole("admin"), s.deleteNews)
		api.GET("/job-fairs", s.listJobFairs)
		api.POST("/job-fairs", s.authRequired(), s.requireRole("admin"), s.createJobFair)
		api.DELETE("/job-fairs/:id", s.authRequired(), s.requireRole("admin"), s.deleteJobFair)
		api.GET("/part-time-jobs", s.listPartTimeJobs)
		api.POST("/part-time-jobs", s.authRequired(), s.requireRole("admin"), s.createPartTimeJob)
		api.DELETE("/part-time-jobs/:id", s.authRequired(), s.requireRole("admin"), s.deletePartTimeJob)

		// 人才查询 / 收藏
		api.GET("/talents", s.authRequired(), s.requireRole("employer", "admin"), s.listTalents)
		api.GET("/favorites", s.authRequired(), s.listFavorites)
		api.POST("/favorites", s.authRequired(), s.addFavorite)
		api.DELETE("/favorites/:type/:id", s.authRequired(), s.removeFavorite)

		// 统计与后台管理
		api.GET("/stats/me", s.authRequired(), s.myStats)
		api.GET("/admin/stats", s.authRequired(), s.requireRole("admin"), s.adminStats)
		api.GET("/admin/users", s.authRequired(), s.requireRole("admin"), s.adminListUsers)
		api.PUT("/admin/users/:id/disabled", s.authRequired(), s.requireRole("admin"), s.adminSetUserDisabled)
		api.GET("/admin/audit-logs", s.authRequired(), s.requireRole("admin"), s.adminAuditLogs)
	}
	return r
}

func requestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		reqID := newRequestID()
		c.Header("X-Request-ID", reqID)
		c.Next()
		slog.Info("http_request",
			"request_id", reqID,
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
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

func corsMiddleware(origins []string) gin.HandlerFunc {
	allowed := make(map[string]bool, len(origins))
	for _, o := range origins {
		allowed[o] = true
	}
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin != "" && (allowed[origin] || allowed["*"]) {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

func ok(c *gin.Context, data any) {
	c.JSON(http.StatusOK, apiResponse{Code: 0, Message: "ok", Data: data})
}

func created(c *gin.Context, data any) {
	c.JSON(http.StatusCreated, apiResponse{Code: 0, Message: "created", Data: data})
}

func fail(c *gin.Context, status, code int, message string) {
	c.AbortWithStatusJSON(status, apiResponse{Code: code, Message: message})
}

// ---------- auth ----------

type registerRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required,min=6,max=72"`
	Name     string `json:"name" binding:"required,min=1,max=50"`
	Role     string `json:"role" binding:"required,oneof=seeker employer"`
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

// register
// @Summary      注册求职者或企业账号
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body registerRequest true "注册信息"
// @Success      201 {object} apiResponse
// @Router       /api/auth/register [post]
func (s *Server) register(c *gin.Context) {
	var req registerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40001, "参数校验失败: "+err.Error())
		return
	}
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50001, "密码加密失败")
		return
	}
	u, err := s.store.CreateUser(c.Request.Context(), req.Email, string(hash), strings.TrimSpace(req.Name), req.Role)
	if err != nil {
		if store.IsUniqueViolation(err) {
			fail(c, http.StatusConflict, 40901, "该邮箱已注册")
			return
		}
		slog.Error("register failed", "error", err)
		fail(c, http.StatusInternalServerError, 50002, "注册失败")
		return
	}
	token, err := s.signToken(u)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50003, "签发令牌失败")
		return
	}
	created(c, gin.H{"token": token, "user": u})
}

// login
// @Summary      登录
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body loginRequest true "登录信息"
// @Success      200 {object} apiResponse
// @Router       /api/auth/login [post]
func (s *Server) login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40002, "参数校验失败: "+err.Error())
		return
	}
	u, err := s.store.GetUserByEmail(c.Request.Context(), strings.ToLower(strings.TrimSpace(req.Email)))
	if err != nil {
		fail(c, http.StatusUnauthorized, 40101, "邮箱或密码错误")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(req.Password)); err != nil {
		fail(c, http.StatusUnauthorized, 40101, "邮箱或密码错误")
		return
	}
	if disabled, err := s.store.IsUserDisabled(c.Request.Context(), u.ID); err == nil && disabled {
		fail(c, http.StatusForbidden, 40301, "账号已被停用，请联系管理员")
		return
	}
	token, err := s.signToken(u)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50003, "签发令牌失败")
		return
	}
	ok(c, gin.H{"token": token, "user": u})
}

func (s *Server) signToken(u store.User) (string, error) {
	claims := Claims{
		UserID: u.ID,
		Role:   u.Role,
		Email:  u.Email,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   strconv.FormatInt(u.ID, 10),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Duration(s.cfg.JWTExpireHours) * time.Hour)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(s.cfg.JWTSecret))
}

func (s *Server) authRequired() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			fail(c, http.StatusUnauthorized, 40100, "未登录或令牌缺失")
			return
		}
		tokenStr := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
		claims := &Claims{}
		token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, errors.New("unexpected signing method")
			}
			return []byte(s.cfg.JWTSecret), nil
		})
		if err != nil || !token.Valid {
			fail(c, http.StatusUnauthorized, 40102, "令牌无效或已过期")
			return
		}
		if disabled, err := s.store.IsUserDisabled(c.Request.Context(), claims.UserID); err == nil && disabled {
			fail(c, http.StatusForbidden, 40301, "账号已被停用，请联系管理员")
			return
		}
		c.Set("userID", claims.UserID)
		c.Set("role", claims.Role)
		c.Set("email", claims.Email)
		c.Next()
	}
}

func (s *Server) requireRole(roles ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		role := c.GetString("role")
		for _, r := range roles {
			if role == r {
				c.Next()
				return
			}
		}
		fail(c, http.StatusForbidden, 40300, "当前角色无权访问该接口")
	}
}

func currentUserID(c *gin.Context) int64 {
	v, _ := c.Get("userID")
	id, _ := v.(int64)
	return id
}

// me
// @Summary      获取当前用户资料
// @Tags         认证
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/auth/me [get]
func (s *Server) me(c *gin.Context) {
	u, err := s.store.GetProfile(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusNotFound, 40401, "用户不存在")
		return
	}
	ok(c, u)
}

// ---------- jobs ----------

type createJobRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=100"`
	Company     string `json:"company" binding:"required,min=2,max=100"`
	City        string `json:"city" binding:"max=50"`
	Description string `json:"description" binding:"required,min=10,max=5000"`
}

// listJobs
// @Summary      职位列表 / 关键词查询
// @Tags         职位
// @Produce      json
// @Param        q query string false "关键词"
// @Param        limit query int false "返回条数"
// @Success      200 {object} apiResponse
// @Router       /api/jobs [get]
func (s *Server) listJobs(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	jobs, err := s.store.ListJobs(c.Request.Context(), q, limit)
	if err != nil {
		slog.Error("list jobs failed", "error", err)
		fail(c, http.StatusInternalServerError, 50010, "查询职位失败")
		return
	}
	ok(c, gin.H{"items": jobs, "total": len(jobs)})
}

func (s *Server) getJob(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40010, "职位 ID 无效")
		return
	}
	j, err := s.store.GetJob(c.Request.Context(), id)
	if err != nil {
		if store.IsNotFound(err) {
			fail(c, http.StatusNotFound, 40410, "职位不存在")
			return
		}
		fail(c, http.StatusInternalServerError, 50011, "查询职位失败")
		return
	}
	ok(c, j)
}

// createJob
// @Summary      发布职位（企业/管理员）
// @Tags         职位
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body createJobRequest true "职位信息"
// @Success      201 {object} apiResponse
// @Router       /api/jobs [post]
func (s *Server) createJob(c *gin.Context) {
	var req createJobRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40011, "参数校验失败: "+err.Error())
		return
	}
	j, err := s.store.CreateJob(c.Request.Context(), currentUserID(c),
		strings.TrimSpace(req.Title), strings.TrimSpace(req.Company), strings.TrimSpace(req.City), strings.TrimSpace(req.Description))
	if err != nil {
		slog.Error("create job failed", "error", err)
		fail(c, http.StatusInternalServerError, 50012, "创建职位失败")
		return
	}
	if err := s.embedJob(c.Request.Context(), j); err != nil {
		slog.Error("embed new job failed", "job_id", j.ID, "error", err)
	}
	s.audit(c, "job.create", "job_id="+strconv.FormatInt(j.ID, 10)+" title="+j.Title)
	created(c, j)
}

func (s *Server) embedJob(ctx context.Context, j store.Job) error {
	texts := []string{jobText(j)}
	vecs, err := s.emb.Embed(ctx, texts)
	if err != nil {
		return err
	}
	return s.store.UpsertJobEmbedding(ctx, j.ID, vecs[0], s.emb.ModelVersion())
}

func jobText(j store.Job) string {
	return strings.Join([]string{j.Title, j.Company, j.City, j.Description}, " ")
}

// ---------- recommend ----------

type recommendRequest struct {
	ResumeText string `json:"resumeText" binding:"required,min=2,max=5000"`
	TopK       int    `json:"topK"`
}

// recommend
// @Summary      实时语义职位推荐（功能 6）
// @Description  将简历文本向量化，并通过 pgvector 余弦距离召回 Top-K 职位
// @Tags         语义推荐
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body recommendRequest true "简历文本与返回条数"
// @Success      200 {object} apiResponse
// @Router       /api/recommend [post]
func (s *Server) recommend(c *gin.Context) {
	var req recommendRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40020, "参数校验失败: "+err.Error())
		return
	}
	if req.TopK <= 0 {
		req.TopK = 10
	}
	if req.TopK > 50 {
		req.TopK = 50
	}
	vecs, err := s.emb.Embed(c.Request.Context(), []string{strings.TrimSpace(req.ResumeText)})
	if err != nil {
		slog.Error("embed resume failed", "error", err)
		fail(c, http.StatusBadGateway, 50220, "向量化失败，请检查 Embedding 配置")
		return
	}
	recs, err := s.store.RecommendJobs(c.Request.Context(), vecs[0], s.emb.ModelVersion(), req.TopK)
	if err != nil {
		slog.Error("recommend query failed", "error", err)
		fail(c, http.StatusInternalServerError, 50020, "推荐查询失败")
		return
	}
	ok(c, gin.H{
		"items":        recs,
		"total":        len(recs),
		"modelVersion": s.emb.ModelVersion(),
		"topK":         req.TopK,
	})
}

// reindex
// @Summary      重建全部职位向量索引（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/admin/reindex [post]
func (s *Server) reindex(c *gin.Context) {
	jobs, err := s.store.ListAllJobs(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, 50030, "读取职位失败")
		return
	}
	count := 0
	for _, j := range jobs {
		if err := s.embedJob(c.Request.Context(), j); err != nil {
			slog.Error("reindex job failed", "job_id", j.ID, "error", err)
			continue
		}
		count++
	}
	s.audit(c, "admin.reindex", "reindexed="+strconv.Itoa(count)+"/"+strconv.Itoa(len(jobs)))
	ok(c, gin.H{"reindexed": count, "total": len(jobs), "modelVersion": s.emb.ModelVersion()})
}

// ---------- intents ----------

type createIntentRequest struct {
	Message string `json:"message" binding:"max=500"`
}

// createIntent
// @Summary      发送求职意向（求职者）
// @Tags         求职意向
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "职位 ID"
// @Param        body body createIntentRequest true "附言"
// @Success      201 {object} apiResponse
// @Router       /api/jobs/{id}/intents [post]
func (s *Server) createIntent(c *gin.Context) {
	jobID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40030, "职位 ID 无效")
		return
	}
	var req createIntentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40031, "参数校验失败: "+err.Error())
		return
	}
	if _, err := s.store.GetJob(c.Request.Context(), jobID); err != nil {
		fail(c, http.StatusNotFound, 40430, "职位不存在")
		return
	}
	it, err := s.store.CreateIntent(c.Request.Context(), jobID, currentUserID(c), strings.TrimSpace(req.Message))
	if err != nil {
		if store.IsUniqueViolation(err) {
			fail(c, http.StatusConflict, 40930, "已向该职位发送过求职意向")
			return
		}
		slog.Error("create intent failed", "error", err)
		fail(c, http.StatusInternalServerError, 50031, "发送求职意向失败")
		return
	}
	s.audit(c, "intent.create", "job_id="+strconv.FormatInt(jobID, 10))
	created(c, it)
}

// listIntents
// @Summary      查看求职 / 招聘意向
// @Tags         求职意向
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/intents [get]
func (s *Server) listIntents(c *gin.Context) {
	items, err := s.store.ListIntents(c.Request.Context(), currentUserID(c), c.GetString("role"))
	if err != nil {
		slog.Error("list intents failed", "error", err)
		fail(c, http.StatusInternalServerError, 50032, "查询意向失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

// health
// @Summary      健康检查
// @Tags         系统
// @Produce      json
// @Success      200 {object} map[string]interface{}
// @Router       /healthz [get]
func (s *Server) health(c *gin.Context) {
	if err := s.store.Ping(c.Request.Context()); err != nil {
		c.JSON(http.StatusServiceUnavailable, apiResponse{Code: 50300, Message: "database unavailable"})
		return
	}
	ok(c, gin.H{
		"status":       "ok",
		"db":           "up",
		"embedding":    s.emb.ModelVersion(),
		"embeddingDim": s.emb.Dim(),
		"time":         time.Now().Format(time.RFC3339),
	})
}
