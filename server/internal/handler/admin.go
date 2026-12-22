package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// AdminHandler serves personal/admin statistics, user management, audit logs and reindexing.
type AdminHandler struct {
	svc   *service.AdminService
	jobs  *service.JobService
	audit *service.AuditService
}

func NewAdminHandler(svc *service.AdminService, jobs *service.JobService, audit *service.AuditService) *AdminHandler {
	return &AdminHandler{svc: svc, jobs: jobs, audit: audit}
}

func (h *AdminHandler) Name() string { return "admin" }

func (h *AdminHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.GET("/stats/me", mw.AuthRequired(), h.myStats)
	api.GET("/admin/stats", mw.AuthRequired(), mw.RequireRole("admin"), h.adminStats)
	api.GET("/admin/users", mw.AuthRequired(), mw.RequireRole("admin"), h.adminListUsers)
	api.PUT("/admin/users/:id/disabled", mw.AuthRequired(), mw.RequireRole("admin"), h.adminSetUserDisabled)
	api.GET("/admin/audit-logs", mw.AuthRequired(), mw.RequireRole("admin"), h.adminAuditLogs)
	api.POST("/admin/reindex", mw.AuthRequired(), mw.RequireRole("admin"), h.reindex)
}

type disableUserRequest struct {
	Disabled bool `json:"disabled"`
}

// myStats
// @Summary      我的统计信息
// @Tags         统计
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/stats/me [get]
func (h *AdminHandler) myStats(c *gin.Context) {
	st, err := h.svc.MyStats(c.Request.Context(), middleware.UserID(c), middleware.Role(c))
	if err != nil {
		mapError(c, err, 50090, "查询统计失败")
		return
	}
	OK(c, st)
}

// adminStats
// @Summary      平台统计（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/admin/stats [get]
func (h *AdminHandler) adminStats(c *gin.Context) {
	st, err := h.svc.Stats(c.Request.Context())
	if err != nil {
		mapError(c, err, 50091, "查询平台统计失败")
		return
	}
	OK(c, st)
}

// adminListUsers
// @Summary      用户列表（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/admin/users [get]
func (h *AdminHandler) adminListUsers(c *gin.Context) {
	users, err := h.svc.ListUsers(c.Request.Context())
	if err != nil {
		mapError(c, err, 50092, "查询用户失败")
		return
	}
	OK(c, gin.H{"items": users, "total": len(users)})
}

// adminSetUserDisabled
// @Summary      启用 / 停用用户（管理员）
// @Tags         管理后台
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "用户 ID"
// @Param        body body disableUserRequest true "状态"
// @Success      200 {object} Envelope
// @Router       /api/admin/users/{id}/disabled [put]
func (h *AdminHandler) adminSetUserDisabled(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40090, "用户 ID 无效")
		return
	}
	if id == middleware.UserID(c) {
		Fail(c, http.StatusBadRequest, 40091, "不能停用当前登录的管理员账号")
		return
	}
	var req disableUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		Fail(c, http.StatusBadRequest, 40092, "参数校验失败")
		return
	}
	if err := h.svc.SetUserDisabled(c.Request.Context(), id, req.Disabled); err != nil {
		mapError(c, err, 50093, "更新用户状态失败")
		return
	}
	recordAudit(c, h.audit, "admin.user.disabled", "user_id="+strconv.FormatInt(id, 10)+" disabled="+strconv.FormatBool(req.Disabled))
	OK(c, gin.H{"id": id, "disabled": req.Disabled})
}

// adminAuditLogs
// @Summary      审计日志（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/admin/audit-logs [get]
func (h *AdminHandler) adminAuditLogs(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "100"))
	items, err := h.svc.ListAuditLogs(c.Request.Context(), limit)
	if err != nil {
		mapError(c, err, 50094, "查询审计日志失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}

// reindex
// @Summary      重建全部职位向量索引（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/admin/reindex [post]
func (h *AdminHandler) reindex(c *gin.Context) {
	res, err := h.jobs.Reindex(c.Request.Context())
	if err != nil {
		mapError(c, err, 50030, "读取职位失败")
		return
	}
	recordAudit(c, h.audit, "admin.reindex", "reindexed="+strconv.Itoa(res.Reindexed)+"/"+strconv.Itoa(res.Total))
	OK(c, res)
}
