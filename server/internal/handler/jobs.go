package handler

import (
	"net/http"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// JobHandler serves job queries, job publishing and semantic recommendations.
type JobHandler struct {
	svc   *service.JobService
	audit *service.AuditService
}

func NewJobHandler(svc *service.JobService, audit *service.AuditService) *JobHandler {
	return &JobHandler{svc: svc, audit: audit}
}

func (h *JobHandler) Name() string { return "jobs" }

func (h *JobHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.GET("/jobs", h.listJobs)
	api.GET("/jobs/:id", h.getJob)
	api.POST("/jobs", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.createJob)
	api.POST("/recommend", mw.AuthRequired(), mw.RequireRole("seeker"), mw.RateLimit(10, 20), h.recommend)
}

type createJobRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=100"`
	Company     string `json:"company" binding:"required,min=2,max=100"`
	City        string `json:"city" binding:"max=50"`
	Description string `json:"description" binding:"required,min=10,max=5000"`
}

type recommendRequest struct {
	ResumeText string `json:"resumeText" binding:"required,min=2,max=20000"`
	TopK       int    `json:"topK" binding:"omitempty,min=1,max=50"`
}

// listJobs
// @Summary      职位列表 / 关键词查询
// @Tags         职位
// @Produce      json
// @Param        q query string false "关键词"
// @Param        limit query int false "返回条数"
// @Success      200 {object} Envelope
// @Router       /api/jobs [get]
func (h *JobHandler) listJobs(c *gin.Context) {
	q := strings.TrimSpace(c.Query("q"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	jobs, err := h.svc.List(c.Request.Context(), q, limit)
	if err != nil {
		mapError(c, err, 50010, "查询职位失败")
		return
	}
	OK(c, gin.H{"items": jobs, "total": len(jobs)})
}

// getJob
// @Summary      职位详情
// @Tags         职位
// @Produce      json
// @Param        id path int true "职位 ID"
// @Success      200 {object} Envelope
// @Router       /api/jobs/{id} [get]
func (h *JobHandler) getJob(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		Fail(c, http.StatusBadRequest, 40010, "职位 ID 无效")
		return
	}
	j, err := h.svc.Get(c.Request.Context(), id)
	if err != nil {
		mapError(c, err, 50011, "查询职位失败")
		return
	}
	OK(c, j)
}

// createJob
// @Summary      发布职位（企业/管理员）
// @Tags         职位
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body createJobRequest true "职位信息"
// @Success      201 {object} Envelope
// @Router       /api/jobs [post]
func (h *JobHandler) createJob(c *gin.Context) {
	var req createJobRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	title, company, description := strings.TrimSpace(req.Title), strings.TrimSpace(req.Company), strings.TrimSpace(req.Description)
	if utf8.RuneCountInString(title) < 2 || utf8.RuneCountInString(company) < 2 || utf8.RuneCountInString(description) < 10 {
		Fail(c, http.StatusBadRequest, 40011, "职位名称和公司至少 2 字，职位描述至少 10 字")
		return
	}
	j, err := h.svc.Create(c.Request.Context(), middleware.UserID(c), title, company, strings.TrimSpace(req.City), description)
	if err != nil {
		mapError(c, err, 50012, "创建职位失败")
		return
	}
	recordAudit(c, h.audit, "job.create", "job_id="+strconv.FormatInt(j.ID, 10))
	Created(c, j)
}

// recommend
// @Summary      实时语义职位推荐（仅求职者，功能 6）
// @Description  将简历文本向量化，并通过 pgvector 余弦距离召回 Top-K 职位
// @Tags         语义推荐
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body recommendRequest true "简历文本与返回条数"
// @Success      200 {object} Envelope{data=service.RecommendResult}
// @Failure      400,401,403,429,502 {object} Envelope
// @Router       /api/recommend [post]
func (h *JobHandler) recommend(c *gin.Context) {
	var req recommendRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	req.ResumeText = strings.TrimSpace(req.ResumeText)
	if utf8.RuneCountInString(req.ResumeText) < 2 || strings.IndexFunc(req.ResumeText, func(r rune) bool {
		return unicode.IsLetter(r) || unicode.IsDigit(r)
	}) < 0 {
		Fail(c, http.StatusBadRequest, 40020, "请填写有效的简历文本或项目经历")
		return
	}
	res, err := h.svc.Recommend(c.Request.Context(), req.ResumeText, req.TopK)
	if err != nil {
		mapError(c, err, 50020, "推荐查询失败")
		return
	}
	OK(c, res)
}
