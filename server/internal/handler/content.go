package handler

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// ContentHandler serves 就业指南 (news), 招聘会 (job fairs) and 兼职信息 (part-time jobs).
type ContentHandler struct {
	svc   *service.ContentService
	audit *service.AuditService
}

func NewContentHandler(svc *service.ContentService, audit *service.AuditService) *ContentHandler {
	return &ContentHandler{svc: svc, audit: audit}
}

func (h *ContentHandler) Name() string { return "content" }

func (h *ContentHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.GET("/news", h.listNews)
	api.GET("/news/:id", h.getNews)
	api.POST("/news", mw.AuthRequired(), mw.RequireRole("admin"), h.createNews)
	api.DELETE("/news/:id", mw.AuthRequired(), mw.RequireRole("admin"), h.deleteNews)

	api.GET("/job-fairs", h.listJobFairs)
	api.POST("/job-fairs", mw.AuthRequired(), mw.RequireRole("admin"), h.createJobFair)
	api.DELETE("/job-fairs/:id", mw.AuthRequired(), mw.RequireRole("admin"), h.deleteJobFair)

	api.GET("/part-time-jobs", h.listPartTimeJobs)
	api.POST("/part-time-jobs", mw.AuthRequired(), mw.RequireRole("admin"), h.createPartTimeJob)
	api.DELETE("/part-time-jobs/:id", mw.AuthRequired(), mw.RequireRole("admin"), h.deletePartTimeJob)
}

type newsRequest struct {
	Title    string `json:"title" binding:"required,min=2,max=120"`
	Category string `json:"category" binding:"required,oneof=职场资讯 热点资讯"`
	Content  string `json:"content" binding:"required,min=10,max=10000"`
}

type jobFairRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=120"`
	City        string `json:"city" binding:"max=50"`
	Venue       string `json:"venue" binding:"max=120"`
	EventDate   string `json:"eventDate" binding:"required"`
	Description string `json:"description" binding:"max=2000"`
}

type partTimeRequest struct {
	Title       string `json:"title" binding:"required,min=2,max=120"`
	Company     string `json:"company" binding:"max=100"`
	City        string `json:"city" binding:"max=50"`
	Salary      string `json:"salary" binding:"max=50"`
	Description string `json:"description" binding:"required,min=5,max=2000"`
}

// listNews
// @Summary      就业指南资讯列表
// @Tags         就业指南
// @Produce      json
// @Param        category query string false "职场资讯 / 热点资讯"
// @Success      200 {object} Envelope
// @Router       /api/news [get]
func (h *ContentHandler) listNews(c *gin.Context) {
	items, err := h.svc.ListNews(c.Request.Context(), strings.TrimSpace(c.Query("category")))
	if err != nil {
		mapError(c, err, 50050, "查询资讯失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}

// getNews
// @Summary      资讯详情
// @Tags         就业指南
// @Produce      json
// @Param        id path int true "资讯 ID"
// @Success      200 {object} Envelope
// @Router       /api/news/{id} [get]
func (h *ContentHandler) getNews(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40050, "资讯 ID 无效")
		return
	}
	n, err := h.svc.GetNews(c.Request.Context(), id)
	if err != nil {
		mapError(c, err, 50051, "查询资讯失败")
		return
	}
	OK(c, n)
}

// createNews
// @Summary      发布资讯（管理员）
// @Tags         就业指南
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body newsRequest true "资讯内容"
// @Success      201 {object} Envelope
// @Router       /api/news [post]
func (h *ContentHandler) createNews(c *gin.Context) {
	var req newsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	n, err := h.svc.CreateNews(c.Request.Context(), strings.TrimSpace(req.Title), req.Category, strings.TrimSpace(req.Content), middleware.UserID(c))
	if err != nil {
		mapError(c, err, 50052, "发布资讯失败")
		return
	}
	recordAudit(c, h.audit, "news.create", "news_id="+strconv.FormatInt(n.ID, 10)+" title="+n.Title)
	Created(c, n)
}

// deleteNews
// @Summary      删除资讯（管理员）
// @Tags         就业指南
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "资讯 ID"
// @Success      200 {object} Envelope
// @Router       /api/news/{id} [delete]
func (h *ContentHandler) deleteNews(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40052, "资讯 ID 无效")
		return
	}
	if err := h.svc.DeleteNews(c.Request.Context(), id); err != nil {
		mapError(c, err, 50053, "删除资讯失败")
		return
	}
	recordAudit(c, h.audit, "news.delete", "news_id="+strconv.FormatInt(id, 10))
	OK(c, gin.H{"deleted": id})
}

// listJobFairs
// @Summary      招聘会列表
// @Tags         招聘会
// @Produce      json
// @Success      200 {object} Envelope
// @Router       /api/job-fairs [get]
func (h *ContentHandler) listJobFairs(c *gin.Context) {
	items, err := h.svc.ListJobFairs(c.Request.Context())
	if err != nil {
		mapError(c, err, 50060, "查询招聘会失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}

// createJobFair
// @Summary      发布招聘会（管理员）
// @Tags         招聘会
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body jobFairRequest true "招聘会信息"
// @Success      201 {object} Envelope
// @Router       /api/job-fairs [post]
func (h *ContentHandler) createJobFair(c *gin.Context) {
	var req jobFairRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	if _, err := time.Parse("2006-01-02", req.EventDate); err != nil {
		Fail(c, http.StatusBadRequest, 40061, "eventDate 格式应为 YYYY-MM-DD")
		return
	}
	f, err := h.svc.CreateJobFair(c.Request.Context(), strings.TrimSpace(req.Title), strings.TrimSpace(req.City),
		strings.TrimSpace(req.Venue), req.EventDate, strings.TrimSpace(req.Description))
	if err != nil {
		mapError(c, err, 50061, "发布招聘会失败")
		return
	}
	recordAudit(c, h.audit, "jobfair.create", "job_fair_id="+strconv.FormatInt(f.ID, 10)+" title="+f.Title)
	Created(c, f)
}

// deleteJobFair
// @Summary      删除招聘会（管理员）
// @Tags         招聘会
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "招聘会 ID"
// @Success      200 {object} Envelope
// @Router       /api/job-fairs/{id} [delete]
func (h *ContentHandler) deleteJobFair(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40062, "招聘会 ID 无效")
		return
	}
	if err := h.svc.DeleteJobFair(c.Request.Context(), id); err != nil {
		mapError(c, err, 50062, "删除招聘会失败")
		return
	}
	recordAudit(c, h.audit, "jobfair.delete", "job_fair_id="+strconv.FormatInt(id, 10))
	OK(c, gin.H{"deleted": id})
}

// listPartTimeJobs
// @Summary      兼职信息列表
// @Tags         兼职信息
// @Produce      json
// @Success      200 {object} Envelope
// @Router       /api/part-time-jobs [get]
func (h *ContentHandler) listPartTimeJobs(c *gin.Context) {
	items, err := h.svc.ListPartTimeJobs(c.Request.Context())
	if err != nil {
		mapError(c, err, 50070, "查询兼职信息失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}

// createPartTimeJob
// @Summary      发布兼职信息（管理员）
// @Tags         兼职信息
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body partTimeRequest true "兼职信息"
// @Success      201 {object} Envelope
// @Router       /api/part-time-jobs [post]
func (h *ContentHandler) createPartTimeJob(c *gin.Context) {
	var req partTimeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	p, err := h.svc.CreatePartTimeJob(c.Request.Context(), strings.TrimSpace(req.Title), strings.TrimSpace(req.Company),
		strings.TrimSpace(req.City), strings.TrimSpace(req.Salary), strings.TrimSpace(req.Description))
	if err != nil {
		mapError(c, err, 50071, "发布兼职信息失败")
		return
	}
	recordAudit(c, h.audit, "parttime.create", "part_time_id="+strconv.FormatInt(p.ID, 10)+" title="+p.Title)
	Created(c, p)
}

// deletePartTimeJob
// @Summary      删除兼职信息（管理员）
// @Tags         兼职信息
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "兼职 ID"
// @Success      200 {object} Envelope
// @Router       /api/part-time-jobs/{id} [delete]
func (h *ContentHandler) deletePartTimeJob(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40072, "兼职 ID 无效")
		return
	}
	if err := h.svc.DeletePartTimeJob(c.Request.Context(), id); err != nil {
		mapError(c, err, 50072, "删除兼职信息失败")
		return
	}
	recordAudit(c, h.audit, "parttime.delete", "part_time_id="+strconv.FormatInt(id, 10))
	OK(c, gin.H{"deleted": id})
}
