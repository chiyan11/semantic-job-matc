package handler

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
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
	api.GET("/job-fairs", h.listJobFairs)
	api.GET("/part-time-jobs", h.listPartTimeJobs)

	admin := api.Group("", mw.AuthRequired(), mw.RequireRole("admin"))
	admin.POST("/news", h.createNews)
	admin.PUT("/news/:id", h.updateNews)
	admin.DELETE("/news/:id", h.deleteNews)
	admin.POST("/job-fairs", h.createJobFair)
	admin.PUT("/job-fairs/:id", h.updateJobFair)
	admin.DELETE("/job-fairs/:id", h.deleteJobFair)
	admin.POST("/part-time-jobs", h.createPartTimeJob)
	admin.PUT("/part-time-jobs/:id", h.updatePartTimeJob)
	admin.DELETE("/part-time-jobs/:id", h.deletePartTimeJob)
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

type newsList struct {
	Items []model.News `json:"items"`
	Total int          `json:"total"`
}

type jobFairList struct {
	Items []model.JobFair `json:"items"`
	Total int             `json:"total"`
}

type partTimeList struct {
	Items []model.PartTimeJob `json:"items"`
	Total int                 `json:"total"`
}

func (req *newsRequest) bind(c *gin.Context) bool {
	return bindAdminJSON(c, req, &req.Title, &req.Category, &req.Content)
}

func (req *jobFairRequest) bind(c *gin.Context) bool {
	if !bindAdminJSON(c, req, &req.Title, &req.City, &req.Venue, &req.EventDate, &req.Description) {
		return false
	}
	if date, err := time.Parse(time.DateOnly, req.EventDate); err != nil || date.Year() == 0 {
		Fail(c, http.StatusBadRequest, 40061, "eventDate 应为有效日期，格式 YYYY-MM-DD")
		return false
	}
	return true
}

func (req *partTimeRequest) bind(c *gin.Context) bool {
	return bindAdminJSON(c, req, &req.Title, &req.Company, &req.City, &req.Salary, &req.Description)
}

func contentID(c *gin.Context, code int, label string) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		Fail(c, http.StatusBadRequest, code, label+" ID 无效")
		return 0, false
	}
	return id, true
}

// listNews
// @Summary      就业指南资讯列表
// @Tags         就业指南
// @Produce      json
// @Param        category query string false "职场资讯 / 热点资讯"
// @Success      200 {object} Envelope{data=newsList}
// @Router       /api/news [get]
func (h *ContentHandler) listNews(c *gin.Context) {
	items, err := h.svc.ListNews(c.Request.Context(), strings.TrimSpace(c.Query("category")))
	if err != nil {
		mapError(c, err, 50050, "查询资讯失败")
		return
	}
	OK(c, newsList{Items: items, Total: len(items)})
}

// getNews
// @Summary      资讯详情
// @Tags         就业指南
// @Produce      json
// @Param        id path int true "资讯 ID"
// @Success      200 {object} Envelope{data=model.News}
// @Router       /api/news/{id} [get]
func (h *ContentHandler) getNews(c *gin.Context) {
	id, ok := contentID(c, 40050, "资讯")
	if !ok {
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
// @Success      201 {object} Envelope{data=model.News}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/news [post]
func (h *ContentHandler) createNews(c *gin.Context) {
	var req newsRequest
	if !req.bind(c) {
		return
	}
	n, err := h.svc.CreateNews(c.Request.Context(), req.Title, req.Category, req.Content, middleware.UserID(c))
	if err != nil {
		mapError(c, err, 50052, "发布资讯失败")
		return
	}
	recordAudit(c, h.audit, "news.create", "news_id="+strconv.FormatInt(n.ID, 10))
	Created(c, n)
}

// updateNews
// @Summary      修改资讯（管理员，保留原发布人和发布时间）
// @Tags         就业指南
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "资讯 ID"
// @Param        body body newsRequest true "完整资讯内容"
// @Success      200 {object} Envelope{data=model.News}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/news/{id} [put]
func (h *ContentHandler) updateNews(c *gin.Context) {
	id, ok := contentID(c, 40050, "资讯")
	var req newsRequest
	if !ok || !req.bind(c) {
		return
	}
	n, err := h.svc.UpdateNews(c.Request.Context(), id, req.Title, req.Category, req.Content)
	if err != nil {
		mapError(c, err, 50054, "修改资讯失败")
		return
	}
	recordAudit(c, h.audit, "news.update", "news_id="+strconv.FormatInt(id, 10))
	OK(c, n)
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
	id, ok := contentID(c, 40052, "资讯")
	if !ok {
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
// @Success      200 {object} Envelope{data=jobFairList}
// @Router       /api/job-fairs [get]
func (h *ContentHandler) listJobFairs(c *gin.Context) {
	items, err := h.svc.ListJobFairs(c.Request.Context())
	if err != nil {
		mapError(c, err, 50060, "查询招聘会失败")
		return
	}
	OK(c, jobFairList{Items: items, Total: len(items)})
}

// createJobFair
// @Summary      发布招聘会（管理员）
// @Tags         招聘会
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body jobFairRequest true "招聘会信息"
// @Success      201 {object} Envelope{data=model.JobFair}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/job-fairs [post]
func (h *ContentHandler) createJobFair(c *gin.Context) {
	var req jobFairRequest
	if !req.bind(c) {
		return
	}
	f, err := h.svc.CreateJobFair(c.Request.Context(), req.Title, req.City, req.Venue, req.EventDate, req.Description)
	if err != nil {
		mapError(c, err, 50061, "发布招聘会失败")
		return
	}
	recordAudit(c, h.audit, "jobfair.create", "job_fair_id="+strconv.FormatInt(f.ID, 10))
	Created(c, f)
}

// updateJobFair
// @Summary      修改招聘会（管理员）
// @Tags         招聘会
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "招聘会 ID"
// @Param        body body jobFairRequest true "完整招聘会信息，eventDate 格式为 YYYY-MM-DD"
// @Success      200 {object} Envelope{data=model.JobFair}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/job-fairs/{id} [put]
func (h *ContentHandler) updateJobFair(c *gin.Context) {
	id, ok := contentID(c, 40062, "招聘会")
	var req jobFairRequest
	if !ok || !req.bind(c) {
		return
	}
	f, err := h.svc.UpdateJobFair(c.Request.Context(), id, req.Title, req.City, req.Venue, req.EventDate, req.Description)
	if err != nil {
		mapError(c, err, 50063, "修改招聘会失败")
		return
	}
	recordAudit(c, h.audit, "jobfair.update", "job_fair_id="+strconv.FormatInt(id, 10))
	OK(c, f)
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
	id, ok := contentID(c, 40062, "招聘会")
	if !ok {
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
// @Success      200 {object} Envelope{data=partTimeList}
// @Router       /api/part-time-jobs [get]
func (h *ContentHandler) listPartTimeJobs(c *gin.Context) {
	items, err := h.svc.ListPartTimeJobs(c.Request.Context())
	if err != nil {
		mapError(c, err, 50070, "查询兼职信息失败")
		return
	}
	OK(c, partTimeList{Items: items, Total: len(items)})
}

// createPartTimeJob
// @Summary      发布兼职信息（管理员）
// @Tags         兼职信息
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body partTimeRequest true "兼职信息"
// @Success      201 {object} Envelope{data=model.PartTimeJob}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/part-time-jobs [post]
func (h *ContentHandler) createPartTimeJob(c *gin.Context) {
	var req partTimeRequest
	if !req.bind(c) {
		return
	}
	p, err := h.svc.CreatePartTimeJob(c.Request.Context(), req.Title, req.Company, req.City, req.Salary, req.Description)
	if err != nil {
		mapError(c, err, 50071, "发布兼职信息失败")
		return
	}
	recordAudit(c, h.audit, "parttime.create", "part_time_id="+strconv.FormatInt(p.ID, 10))
	Created(c, p)
}

// updatePartTimeJob
// @Summary      修改兼职信息（管理员）
// @Tags         兼职信息
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "兼职 ID"
// @Param        body body partTimeRequest true "完整兼职信息"
// @Success      200 {object} Envelope{data=model.PartTimeJob}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/part-time-jobs/{id} [put]
func (h *ContentHandler) updatePartTimeJob(c *gin.Context) {
	id, ok := contentID(c, 40072, "兼职")
	var req partTimeRequest
	if !ok || !req.bind(c) {
		return
	}
	p, err := h.svc.UpdatePartTimeJob(c.Request.Context(), id, req.Title, req.Company, req.City, req.Salary, req.Description)
	if err != nil {
		mapError(c, err, 50073, "修改兼职信息失败")
		return
	}
	recordAudit(c, h.audit, "parttime.update", "part_time_id="+strconv.FormatInt(id, 10))
	OK(c, p)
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
	id, ok := contentID(c, 40072, "兼职")
	if !ok {
		return
	}
	if err := h.svc.DeletePartTimeJob(c.Request.Context(), id); err != nil {
		mapError(c, err, 50072, "删除兼职信息失败")
		return
	}
	recordAudit(c, h.audit, "parttime.delete", "part_time_id="+strconv.FormatInt(id, 10))
	OK(c, gin.H{"deleted": id})
}
