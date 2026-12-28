package handler

import (
	"net/http"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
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
	api.GET("/employers/:id", h.getEmployer)
	api.GET("/jobs/mine", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.myJobs)
	api.POST("/jobs", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.createJob)
	api.PUT("/jobs/:id", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.updateJob)
	api.PUT("/jobs/:id/status", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.setJobStatus)
	api.POST("/recommend", mw.AuthRequired(), mw.RequireRole("seeker"), mw.RateLimit(10, 20), h.recommend)
}

type createJobRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=100"`
	Company     string `json:"company" binding:"required,min=2,max=100"`
	City        string `json:"city" binding:"max=50"`
	Description string `json:"description" binding:"required,min=10,max=5000"`
}

func (req *createJobRequest) bind(c *gin.Context) bool {
	return bindAdminJSON(c, req, &req.Title, &req.Company, &req.City, &req.Description)
}

type jobStatusRequest struct {
	Status string `json:"status" binding:"required,oneof=open closed" enums:"open,closed"`
}

type managedJobList struct {
	Items []model.ManagedJob `json:"items"`
	Total int                `json:"total"`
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
// @Success      200 {object} Envelope{data=model.Job}
// @Failure      400,404 {object} Envelope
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

// @Summary      单位公开资料（仅启用的企业）
// @Tags         职位
// @Produce      json
// @Param        id path int true "单位 ID"
// @Success      200 {object} Envelope{data=model.Employer}
// @Failure      400,404 {object} Envelope
// @Router       /api/employers/{id} [get]
func (h *JobHandler) getEmployer(c *gin.Context) {
	id, ok := contentID(c, 40010, "单位")
	if !ok {
		return
	}
	e, err := h.svc.Employer(c.Request.Context(), id)
	if err != nil {
		mapError(c, err, 50013, "查询单位失败")
		return
	}
	OK(c, e)
}

// @Summary      本人发布的所有职位，含已关闭职位和当前模型索引状态
// @Tags         职位
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=managedJobList}
// @Failure      401,403 {object} Envelope
// @Router       /api/jobs/mine [get]
func (h *JobHandler) myJobs(c *gin.Context) {
	items, err := h.svc.Mine(c.Request.Context(), middleware.UserID(c))
	if err != nil {
		mapError(c, err, 50014, "查询本单位职位失败")
		return
	}
	OK(c, managedJobList{Items: items, Total: len(items)})
}

// createJob
// @Summary      发布职位（企业/管理员）
// @Tags         职位
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body createJobRequest true "职位信息"
// @Success      201 {object} Envelope{data=model.ManagedJob}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/jobs [post]
func (h *JobHandler) createJob(c *gin.Context) {
	var req createJobRequest
	if !req.bind(c) {
		return
	}
	j, err := h.svc.Create(c.Request.Context(), middleware.UserID(c), req.Title, req.Company, req.City, req.Description)
	if err != nil {
		mapError(c, err, 50012, "创建职位失败")
		return
	}
	recordAudit(c, h.audit, "job.create", "job_id="+strconv.FormatInt(j.ID, 10))
	Created(c, j)
}

// @Summary      全量编辑本人职位，indexed=false 时可重试
// @Tags         职位
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "职位 ID"
// @Param        body body createJobRequest true "职位信息"
// @Success      200 {object} Envelope{data=model.ManagedJob}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/jobs/{id} [put]
func (h *JobHandler) updateJob(c *gin.Context) {
	id, ok := contentID(c, 40010, "职位")
	var req createJobRequest
	if !ok || !req.bind(c) {
		return
	}
	j, err := h.svc.Update(c.Request.Context(), model.Job{ID: id, EmployerID: middleware.UserID(c),
		Title: req.Title, Company: req.Company, City: req.City, Description: req.Description})
	if err != nil {
		mapError(c, err, 50015, "更新职位失败")
		return
	}
	recordAudit(c, h.audit, "job.update", "job_id="+strconv.FormatInt(id, 10))
	OK(c, j)
}

// @Summary      关闭或重开本人发布的职位
// @Tags         职位
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "职位 ID"
// @Param        body body jobStatusRequest true "职位状态"
// @Success      200 {object} Envelope{data=statusResult}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/jobs/{id}/status [put]
func (h *JobHandler) setJobStatus(c *gin.Context) {
	id, ok := contentID(c, 40010, "职位")
	var req jobStatusRequest
	if !ok || !bindAdminJSON(c, &req) {
		return
	}
	if err := h.svc.SetStatus(c.Request.Context(), id, middleware.UserID(c), req.Status); err != nil {
		mapError(c, err, 50016, "更新职位状态失败")
		return
	}
	recordAudit(c, h.audit, "job.status", "job_id="+strconv.FormatInt(id, 10)+" status="+req.Status)
	OK(c, statusResult{ID: id, Status: req.Status})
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
