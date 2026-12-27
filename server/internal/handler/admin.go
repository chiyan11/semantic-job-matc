package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/service"
)

// AdminHandler serves personal/admin statistics, user management, audit logs and reindexing.
type AdminHandler struct {
	svc        *service.AdminService
	jobs       *service.JobService
	audit      *service.AuditService
	reindexing atomic.Bool
}

func NewAdminHandler(svc *service.AdminService, jobs *service.JobService, audit *service.AuditService) *AdminHandler {
	return &AdminHandler{svc: svc, jobs: jobs, audit: audit}
}

func (h *AdminHandler) Name() string { return "admin" }

func (h *AdminHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.GET("/stats/me", mw.AuthRequired(), h.myStats)
	admin := api.Group("/admin", mw.AuthRequired(), mw.RequireRole("admin"))
	admin.GET("/stats", h.adminStats)
	admin.GET("/users", h.adminListUsers)
	admin.GET("/users/:id/profile", h.adminGetProfile)
	admin.PUT("/users/:id/profile", h.adminUpdateProfile)
	admin.PUT("/users/:id/disabled", h.adminSetUserDisabled)
	admin.GET("/audit-logs", h.adminAuditLogs)
	admin.POST("/reindex", h.reindex)
}

type disableUserRequest struct {
	Disabled *bool `json:"disabled" binding:"required"`
}

type managedProfileRequest struct {
	Name  string `json:"name" binding:"required,max=50"`
	Phone string `json:"phone" binding:"max=30"`
	Bio   string `json:"bio" binding:"max=2000"`
}

type adminUserList struct {
	Items []model.User `json:"items"`
	Total int          `json:"total"`
}

type auditLogList struct {
	Items []model.AuditLog `json:"items"`
	Total int              `json:"total"`
}

// Only accept the fields declared for this operation. Validate after trimming
// so padding cannot satisfy a minimum length or turn a required value blank.
func bindAdminJSON(c *gin.Context, dst any, fields ...*string) bool {
	dec := json.NewDecoder(c.Request.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		bindError(c, err)
		return false
	}
	if err := dec.Decode(new(any)); err != io.EOF {
		bindError(c, err)
		return false
	}
	for _, field := range fields {
		if strings.ContainsRune(*field, '\x00') {
			Fail(c, http.StatusBadRequest, 40000, "字段中包含无效字符")
			return false
		}
		*field = strings.TrimSpace(*field)
	}
	if err := binding.Validator.ValidateStruct(dst); err != nil {
		bindError(c, err)
		return false
	}
	return true
}

func managedUserID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		Fail(c, http.StatusBadRequest, 40090, "用户 ID 无效")
		return 0, false
	}
	if id == middleware.UserID(c) {
		Fail(c, http.StatusBadRequest, 40091, "不能通过后台管理当前登录的管理员账号")
		return 0, false
	}
	return id, true
}

// myStats
// @Summary      我的统计信息
// @Tags         统计
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=model.MyStats}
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
// @Success      200 {object} Envelope{data=model.Stats}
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
// @Success      200 {object} Envelope{data=adminUserList}
// @Router       /api/admin/users [get]
func (h *AdminHandler) adminListUsers(c *gin.Context) {
	users, err := h.svc.ListUsers(c.Request.Context())
	if err != nil {
		mapError(c, err, 50092, "查询用户失败")
		return
	}
	OK(c, adminUserList{Items: users, Total: len(users)})
}

// adminGetProfile
// @Summary      读取单位或个人基本资料（管理员，不含简历）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "求职者或企业 ID"
// @Success      200 {object} Envelope{data=model.ManagedProfile}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/admin/users/{id}/profile [get]
func (h *AdminHandler) adminGetProfile(c *gin.Context) {
	id, ok := managedUserID(c)
	if !ok {
		return
	}
	p, err := h.svc.GetManagedProfile(c.Request.Context(), id)
	if err != nil {
		mapError(c, err, 50095, "读取用户资料失败")
		return
	}
	recordAudit(c, h.audit, "admin.user.profile.read", "user_id="+strconv.FormatInt(id, 10))
	OK(c, p)
}

// adminUpdateProfile
// @Summary      替换单位或个人基本资料（管理员）
// @Description  仅接受 name、phone 和 bio，省略电话或简介将清空对应值。账号、角色、启停状态和简历保持不变。
// @Tags         管理后台
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "求职者或企业 ID"
// @Param        body body managedProfileRequest true "基本资料"
// @Success      200 {object} Envelope{data=model.ManagedProfile}
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/admin/users/{id}/profile [put]
func (h *AdminHandler) adminUpdateProfile(c *gin.Context) {
	id, ok := managedUserID(c)
	var req managedProfileRequest
	if !ok || !bindAdminJSON(c, &req, &req.Name, &req.Phone, &req.Bio) {
		return
	}
	p, err := h.svc.UpdateManagedProfile(c.Request.Context(), id, req.Name, req.Phone, req.Bio)
	if err != nil {
		mapError(c, err, 50096, "保存用户资料失败")
		return
	}
	recordAudit(c, h.audit, "admin.user.profile.update", "user_id="+strconv.FormatInt(id, 10))
	OK(c, p)
}

// adminSetUserDisabled
// @Summary      启用 / 停用用户（管理员）
// @Tags         管理后台
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "求职者或企业 ID"
// @Param        body body disableUserRequest true "状态"
// @Success      200 {object} Envelope
// @Failure      400,401,403,404 {object} Envelope
// @Router       /api/admin/users/{id}/disabled [put]
func (h *AdminHandler) adminSetUserDisabled(c *gin.Context) {
	id, ok := managedUserID(c)
	var req disableUserRequest
	if !ok || !bindAdminJSON(c, &req) {
		return
	}
	if err := h.svc.SetUserDisabled(c.Request.Context(), id, *req.Disabled); err != nil {
		mapError(c, err, 50093, "更新用户状态失败")
		return
	}
	recordAudit(c, h.audit, "admin.user.disabled", "user_id="+strconv.FormatInt(id, 10)+" disabled="+strconv.FormatBool(*req.Disabled))
	OK(c, gin.H{"id": id, "disabled": *req.Disabled})
}

// adminAuditLogs
// @Summary      审计日志（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Param        limit query int false "最近记录条数" minimum(1) maximum(200) default(100)
// @Success      200 {object} Envelope{data=auditLogList}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/admin/audit-logs [get]
func (h *AdminHandler) adminAuditLogs(c *gin.Context) {
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "100"))
	if err != nil || limit < 1 || limit > 200 {
		Fail(c, http.StatusBadRequest, 40094, "limit 必须为 1 至 200 之间的整数")
		return
	}
	items, err := h.svc.ListAuditLogs(c.Request.Context(), limit)
	if err != nil {
		mapError(c, err, 50094, "查询审计日志失败")
		return
	}
	OK(c, auditLogList{Items: items, Total: len(items)})
}

// reindex
// @Summary      重建全部职位向量索引（管理员）
// @Tags         管理后台
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=service.ReindexResult}
// @Failure      401,403,409,502 {object} Envelope
// @Router       /api/admin/reindex [post]
func (h *AdminHandler) reindex(c *gin.Context) {
	if !h.reindexing.CompareAndSwap(false, true) {
		Fail(c, http.StatusConflict, 40900, "职位向量索引重建正在进行")
		return
	}
	defer h.reindexing.Store(false)
	res, err := h.jobs.Reindex(c.Request.Context())
	if err != nil {
		recordAudit(c, h.audit, "admin.reindex.failed", "read jobs failed")
		mapError(c, err, 50030, "读取职位失败")
		return
	}
	detail := "reindexed=" + strconv.Itoa(res.Reindexed) + "/" + strconv.Itoa(res.Total)
	if res.Reindexed != res.Total {
		recordAudit(c, h.audit, "admin.reindex.failed", detail)
		Fail(c, http.StatusBadGateway, 50220, "职位向量重建未全部成功，"+detail)
		return
	}
	recordAudit(c, h.audit, "admin.reindex", detail)
	OK(c, res)
}
