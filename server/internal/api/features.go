package api

import (
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"

	"semantic-job-matc/server/internal/resume"
	"semantic-job-matc/server/internal/store"
)

// ---------- middleware ----------

func securityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("X-XSS-Protection", "0")
		c.Next()
	}
}

type ipLimiter struct {
	mu       sync.Mutex
	limiters map[string]*rate.Limiter
	rps      rate.Limit
	burst    int
}

func (l *ipLimiter) allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	lim, ok := l.limiters[ip]
	if !ok {
		lim = rate.NewLimiter(l.rps, l.burst)
		l.limiters[ip] = lim
	}
	return lim.Allow()
}

// rateLimit limits requests per client IP using a token bucket.
func rateLimit(rps float64, burst int) gin.HandlerFunc {
	limiter := &ipLimiter{limiters: make(map[string]*rate.Limiter), rps: rate.Limit(rps), burst: burst}
	return func(c *gin.Context) {
		if !limiter.allow(c.ClientIP()) {
			fail(c, http.StatusTooManyRequests, 42900, "请求过于频繁，请稍后再试")
			return
		}
		c.Next()
	}
}

func (s *Server) audit(c *gin.Context, action, detail string) {
	uid := int64(0)
	if v, ok := c.Get("userID"); ok {
		if id, ok := v.(int64); ok {
			uid = id
		}
	}
	s.store.AddAuditLog(c.Request.Context(), uid, action, detail)
}

// ---------- profile & resume ----------

type updateProfileRequest struct {
	Name       string `json:"name" binding:"required,min=1,max=50"`
	Phone      string `json:"phone" binding:"max=30"`
	Bio        string `json:"bio" binding:"max=2000"`
	ResumeText string `json:"resumeText" binding:"max=20000"`
}

// updateProfile
// @Summary      更新个人 / 企业资料
// @Tags         认证
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body updateProfileRequest true "资料"
// @Success      200 {object} apiResponse
// @Router       /api/auth/me [put]
func (s *Server) updateProfile(c *gin.Context) {
	var req updateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40040, "参数校验失败: "+err.Error())
		return
	}
	_, err := s.store.UpdateUserProfile(c.Request.Context(), currentUserID(c),
		strings.TrimSpace(req.Name), strings.TrimSpace(req.Phone), strings.TrimSpace(req.Bio), strings.TrimSpace(req.ResumeText))
	if err != nil {
		slog.Error("update profile failed", "error", err)
		fail(c, http.StatusInternalServerError, 50040, "保存资料失败")
		return
	}
	p, err := s.store.GetProfile(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50041, "读取资料失败")
		return
	}
	s.audit(c, "profile.update", "user_id="+strconv.FormatInt(currentUserID(c), 10))
	ok(c, p)
}

// uploadResume
// @Summary      上传并解析简历附件（.txt/.md/.pdf，最大 5MB）
// @Tags         认证
// @Accept       multipart/form-data
// @Produce      json
// @Security     BearerAuth
// @Param        file formData file true "简历文件"
// @Success      200 {object} apiResponse
// @Router       /api/auth/resume/upload [post]
func (s *Server) uploadResume(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, resume.MaxFileSize+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		fail(c, http.StatusBadRequest, 40041, "请上传简历文件（表单字段名 file）")
		return
	}
	defer func() { _ = file.Close() }()
	if header.Size > resume.MaxFileSize {
		fail(c, http.StatusRequestEntityTooLarge, 41341, "文件大小超过 5MB 限制")
		return
	}
	data := make([]byte, header.Size)
	if _, err := file.Read(data); err != nil {
		fail(c, http.StatusBadRequest, 40042, "读取上传文件失败")
		return
	}
	text, err := resume.ExtractText(header.Filename, data)
	if err != nil {
		fail(c, http.StatusBadRequest, 40043, err.Error())
		return
	}
	profile, err := s.store.GetProfile(c.Request.Context(), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50042, "读取用户资料失败")
		return
	}
	if _, err := s.store.UpdateUserProfile(c.Request.Context(), profile.ID, profile.Name, profile.Phone, profile.Bio, text); err != nil {
		fail(c, http.StatusInternalServerError, 50043, "保存简历文本失败")
		return
	}
	s.audit(c, "resume.upload", "file="+header.Filename+" chars="+strconv.Itoa(len([]rune(text))))
	ok(c, gin.H{"filename": header.Filename, "resumeText": text, "chars": len([]rune(text))})
}

// ---------- news ----------

// listNews
// @Summary      就业指南资讯列表
// @Tags         就业指南
// @Produce      json
// @Param        category query string false "职场资讯 / 热点资讯"
// @Success      200 {object} apiResponse
// @Router       /api/news [get]
func (s *Server) listNews(c *gin.Context) {
	category := strings.TrimSpace(c.Query("category"))
	items, err := s.store.ListNews(c.Request.Context(), category, 100)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50050, "查询资讯失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

func (s *Server) getNews(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40050, "资讯 ID 无效")
		return
	}
	items, err := s.store.ListNews(c.Request.Context(), "", 100)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50051, "查询资讯失败")
		return
	}
	for _, n := range items {
		if n.ID == id {
			ok(c, n)
			return
		}
	}
	fail(c, http.StatusNotFound, 40450, "资讯不存在")
}

type newsRequest struct {
	Title    string `json:"title" binding:"required,min=2,max=120"`
	Category string `json:"category" binding:"required,oneof=职场资讯 热点资讯"`
	Content  string `json:"content" binding:"required,min=10,max=10000"`
}

// createNews
// @Summary      发布资讯（管理员）
// @Tags         就业指南
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body newsRequest true "资讯内容"
// @Success      201 {object} apiResponse
// @Router       /api/news [post]
func (s *Server) createNews(c *gin.Context) {
	var req newsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40051, "参数校验失败: "+err.Error())
		return
	}
	n, err := s.store.CreateNews(c.Request.Context(), strings.TrimSpace(req.Title), req.Category, strings.TrimSpace(req.Content), currentUserID(c))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50052, "发布资讯失败")
		return
	}
	s.audit(c, "news.create", "news_id="+strconv.FormatInt(n.ID, 10)+" title="+n.Title)
	created(c, n)
}

// deleteNews
// @Summary      删除资讯（管理员）
// @Tags         就业指南
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "资讯 ID"
// @Success      200 {object} apiResponse
// @Router       /api/news/{id} [delete]
func (s *Server) deleteNews(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40052, "资讯 ID 无效")
		return
	}
	if err := s.store.DeleteNews(c.Request.Context(), id); err != nil {
		if store.IsNotFound(err) {
			fail(c, http.StatusNotFound, 40451, "资讯不存在")
			return
		}
		fail(c, http.StatusInternalServerError, 50053, "删除资讯失败")
		return
	}
	s.audit(c, "news.delete", "news_id="+strconv.FormatInt(id, 10))
	ok(c, gin.H{"deleted": id})
}

// ---------- job fairs ----------

// listJobFairs
// @Summary      招聘会列表
// @Tags         招聘会
// @Produce      json
// @Success      200 {object} apiResponse
// @Router       /api/job-fairs [get]
func (s *Server) listJobFairs(c *gin.Context) {
	items, err := s.store.ListJobFairs(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, 50060, "查询招聘会失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

type jobFairRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=120"`
	City        string `json:"city" binding:"max=50"`
	Venue       string `json:"venue" binding:"max=120"`
	EventDate   string `json:"eventDate" binding:"required"`
	Description string `json:"description" binding:"max=2000"`
}

// createJobFair
// @Summary      发布招聘会（管理员）
// @Tags         招聘会
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body jobFairRequest true "招聘会信息"
// @Success      201 {object} apiResponse
// @Router       /api/job-fairs [post]
func (s *Server) createJobFair(c *gin.Context) {
	var req jobFairRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40060, "参数校验失败: "+err.Error())
		return
	}
	if _, err := time.Parse("2006-01-02", req.EventDate); err != nil {
		fail(c, http.StatusBadRequest, 40061, "eventDate 格式应为 YYYY-MM-DD")
		return
	}
	f, err := s.store.CreateJobFair(c.Request.Context(), strings.TrimSpace(req.Title), strings.TrimSpace(req.City), strings.TrimSpace(req.Venue), req.EventDate, strings.TrimSpace(req.Description))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50061, "发布招聘会失败")
		return
	}
	s.audit(c, "jobfair.create", "job_fair_id="+strconv.FormatInt(f.ID, 10)+" title="+f.Title)
	created(c, f)
}

// deleteJobFair
// @Summary      删除招聘会（管理员）
// @Tags         招聘会
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "招聘会 ID"
// @Success      200 {object} apiResponse
// @Router       /api/job-fairs/{id} [delete]
func (s *Server) deleteJobFair(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40062, "招聘会 ID 无效")
		return
	}
	if err := s.store.DeleteJobFair(c.Request.Context(), id); err != nil {
		if store.IsNotFound(err) {
			fail(c, http.StatusNotFound, 40460, "招聘会不存在")
			return
		}
		fail(c, http.StatusInternalServerError, 50062, "删除招聘会失败")
		return
	}
	s.audit(c, "jobfair.delete", "job_fair_id="+strconv.FormatInt(id, 10))
	ok(c, gin.H{"deleted": id})
}

// ---------- part-time jobs ----------

// listPartTimeJobs
// @Summary      兼职信息列表
// @Tags         兼职信息
// @Produce      json
// @Success      200 {object} apiResponse
// @Router       /api/part-time-jobs [get]
func (s *Server) listPartTimeJobs(c *gin.Context) {
	items, err := s.store.ListPartTimeJobs(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, 50070, "查询兼职信息失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

type partTimeRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=120"`
	Company     string `json:"company" binding:"max=100"`
	City        string `json:"city" binding:"max=50"`
	Salary      string `json:"salary" binding:"max=50"`
	Description string `json:"description" binding:"required,min=5,max=2000"`
}

// createPartTimeJob
// @Summary      发布兼职信息（管理员）
// @Tags         兼职信息
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body partTimeRequest true "兼职信息"
// @Success      201 {object} apiResponse
// @Router       /api/part-time-jobs [post]
func (s *Server) createPartTimeJob(c *gin.Context) {
	var req partTimeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40070, "参数校验失败: "+err.Error())
		return
	}
	p, err := s.store.CreatePartTimeJob(c.Request.Context(), strings.TrimSpace(req.Title), strings.TrimSpace(req.Company), strings.TrimSpace(req.City), strings.TrimSpace(req.Salary), strings.TrimSpace(req.Description))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50071, "发布兼职信息失败")
		return
	}
	s.audit(c, "parttime.create", "part_time_id="+strconv.FormatInt(p.ID, 10)+" title="+p.Title)
	created(c, p)
}

// deletePartTimeJob
// @Summary      删除兼职信息（管理员）
// @Tags         兼职信息
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "兼职 ID"
// @Success      200 {object} apiResponse
// @Router       /api/part-time-jobs/{id} [delete]
func (s *Server) deletePartTimeJob(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40072, "兼职 ID 无效")
		return
	}
	if err := s.store.DeletePartTimeJob(c.Request.Context(), id); err != nil {
		if store.IsNotFound(err) {
			fail(c, http.StatusNotFound, 40470, "兼职信息不存在")
			return
		}
		fail(c, http.StatusInternalServerError, 50072, "删除兼职信息失败")
		return
	}
	s.audit(c, "parttime.delete", "part_time_id="+strconv.FormatInt(id, 10))
	ok(c, gin.H{"deleted": id})
}

// ---------- talents & favorites ----------

// listTalents
// @Summary      人才查询（企业/管理员）
// @Tags         人才
// @Produce      json
// @Security     BearerAuth
// @Param        q query string false "关键词"
// @Success      200 {object} apiResponse
// @Router       /api/talents [get]
func (s *Server) listTalents(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	items, err := s.store.ListSeekers(c.Request.Context(), q)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50080, "查询人才失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

type favoriteRequest struct {
	TargetType string `json:"targetType" binding:"required,oneof=job talent"`
	TargetID   int64  `json:"targetId" binding:"required,min=1"`
}

// addFavorite
// @Summary      添加收藏（职位 / 人才）
// @Tags         收藏
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body favoriteRequest true "收藏目标"
// @Success      200 {object} apiResponse
// @Router       /api/favorites [post]
func (s *Server) addFavorite(c *gin.Context) {
	var req favoriteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40080, "参数校验失败: "+err.Error())
		return
	}
	if err := s.store.AddFavorite(c.Request.Context(), currentUserID(c), req.TargetType, req.TargetID); err != nil {
		fail(c, http.StatusInternalServerError, 50081, "收藏失败")
		return
	}
	ok(c, gin.H{"targetType": req.TargetType, "targetId": req.TargetID})
}

// removeFavorite
// @Summary      取消收藏
// @Tags         收藏
// @Produce      json
// @Security     BearerAuth
// @Param        type path string true "job / talent"
// @Param        id path int true "目标 ID"
// @Success      200 {object} apiResponse
// @Router       /api/favorites/{type}/{id} [delete]
func (s *Server) removeFavorite(c *gin.Context) {
	targetType := c.Param("type")
	if targetType != "job" && targetType != "talent" {
		fail(c, http.StatusBadRequest, 40081, "收藏类型无效")
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40082, "目标 ID 无效")
		return
	}
	if err := s.store.RemoveFavorite(c.Request.Context(), currentUserID(c), targetType, id); err != nil {
		fail(c, http.StatusInternalServerError, 50082, "取消收藏失败")
		return
	}
	ok(c, gin.H{"removed": id})
}

// listFavorites
// @Summary      我的收藏列表
// @Tags         收藏
// @Produce      json
// @Security     BearerAuth
// @Param        type query string false "job / talent"
// @Success      200 {object} apiResponse
// @Router       /api/favorites [get]
func (s *Server) listFavorites(c *gin.Context) {
	targetType := c.DefaultQuery("type", "job")
	uid := currentUserID(c)
	if targetType == "talent" {
		items, err := s.store.ListFavoriteTalents(c.Request.Context(), uid)
		if err != nil {
			fail(c, http.StatusInternalServerError, 50083, "查询收藏人才失败")
			return
		}
		ok(c, gin.H{"items": items, "total": len(items)})
		return
	}
	items, err := s.store.ListFavoriteJobs(c.Request.Context(), uid)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50084, "查询收藏职位失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}

// ---------- stats & admin ----------

// myStats
// @Summary      我的统计信息
// @Tags         统计
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/stats/me [get]
func (s *Server) myStats(c *gin.Context) {
	st, err := s.store.GetMyStats(c.Request.Context(), currentUserID(c), c.GetString("role"))
	if err != nil {
		fail(c, http.StatusInternalServerError, 50090, "查询统计失败")
		return
	}
	ok(c, st)
}

// adminStats
// @Summary      平台统计（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/admin/stats [get]
func (s *Server) adminStats(c *gin.Context) {
	st, err := s.store.GetStats(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, 50091, "查询平台统计失败")
		return
	}
	ok(c, st)
}

// adminListUsers
// @Summary      用户列表（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/admin/users [get]
func (s *Server) adminListUsers(c *gin.Context) {
	users, err := s.store.ListUsers(c.Request.Context())
	if err != nil {
		fail(c, http.StatusInternalServerError, 50092, "查询用户失败")
		return
	}
	ok(c, gin.H{"items": users, "total": len(users)})
}

type disableUserRequest struct {
	Disabled bool `json:"disabled"`
}

// adminSetUserDisabled
// @Summary      启用 / 停用用户（管理员）
// @Tags         管理后台
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "用户 ID"
// @Param        body body disableUserRequest true "状态"
// @Success      200 {object} apiResponse
// @Router       /api/admin/users/{id}/disabled [put]
func (s *Server) adminSetUserDisabled(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		fail(c, http.StatusBadRequest, 40090, "用户 ID 无效")
		return
	}
	if id == currentUserID(c) {
		fail(c, http.StatusBadRequest, 40091, "不能停用当前登录的管理员账号")
		return
	}
	var req disableUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, 40092, "参数校验失败")
		return
	}
	if err := s.store.SetUserDisabled(c.Request.Context(), id, req.Disabled); err != nil {
		if store.IsNotFound(err) {
			fail(c, http.StatusNotFound, 40490, "用户不存在")
			return
		}
		fail(c, http.StatusInternalServerError, 50093, "更新用户状态失败")
		return
	}
	s.audit(c, "admin.user.disabled", "user_id="+strconv.FormatInt(id, 10)+" disabled="+strconv.FormatBool(req.Disabled))
	ok(c, gin.H{"id": id, "disabled": req.Disabled})
}

// adminAuditLogs
// @Summary      审计日志（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} apiResponse
// @Router       /api/admin/audit-logs [get]
func (s *Server) adminAuditLogs(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "100"))
	items, err := s.store.ListAuditLogs(c.Request.Context(), limit)
	if err != nil {
		fail(c, http.StatusInternalServerError, 50094, "查询审计日志失败")
		return
	}
	ok(c, gin.H{"items": items, "total": len(items)})
}
