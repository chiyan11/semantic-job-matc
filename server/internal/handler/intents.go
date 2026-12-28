package handler

import (
	"strconv"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/service"
)

// IntentHandler serves job intentions (求职意向 / 招聘意向).
type IntentHandler struct {
	svc   *service.IntentService
	audit *service.AuditService
}

func NewIntentHandler(svc *service.IntentService, audit *service.AuditService) *IntentHandler {
	return &IntentHandler{svc: svc, audit: audit}
}

func (h *IntentHandler) Name() string { return "intents" }

func (h *IntentHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.POST("/jobs/:id/intents", mw.AuthRequired(), mw.RequireRole("seeker"), h.createIntent)
	api.GET("/intents", mw.AuthRequired(), h.listIntents)
	api.POST("/jobs/:id/invitations", mw.AuthRequired(), mw.RequireRole("employer"), h.createInvitation)
	parties := api.Group("", mw.AuthRequired(), mw.RequireRole("seeker", "employer"))
	parties.GET("/invitations", h.listInvitations)
	parties.PUT("/intents/:id/status", h.setIntentStatus)
	parties.PUT("/invitations/:id/status", h.setInvitationStatus)
}

type createIntentRequest struct {
	Message string `json:"message" binding:"max=500"`
}

type createInvitationRequest struct {
	SeekerID int64  `json:"seekerId" binding:"required,gt=0"`
	Message  string `json:"message" binding:"max=500"`
}

type intentStatusRequest struct {
	Status string `json:"status" binding:"required" enums:"accepted,rejected,withdrawn"`
}

type statusResult struct {
	ID     int64  `json:"id"`
	Status string `json:"status"`
}

type intentList struct {
	Items []model.Intent `json:"items"`
	Total int            `json:"total"`
}

// createIntent
// @Summary      发送求职意向（求职者）
// @Tags         求职意向
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "职位 ID"
// @Param        body body createIntentRequest true "附言"
// @Success      201 {object} Envelope{data=model.Intent}
// @Failure      400,401,403,404,409 {object} Envelope
// @Router       /api/jobs/{id}/intents [post]
func (h *IntentHandler) createIntent(c *gin.Context) {
	jobID, ok := contentID(c, 40030, "职位")
	var req createIntentRequest
	if !ok || !bindAdminJSON(c, &req, &req.Message) {
		return
	}
	it, err := h.svc.Create(c.Request.Context(), jobID, middleware.UserID(c), req.Message)
	if err != nil {
		mapError(c, err, 50031, "发送求职意向失败")
		return
	}
	recordAudit(c, h.audit, "intent.create", "job_id="+strconv.FormatInt(jobID, 10))
	Created(c, it)
}

// @Summary      企业通过自己的有效职位邀请在用求职者
// @Tags         求职意向
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "职位 ID"
// @Param        body body createInvitationRequest true "求职者和附言"
// @Success      201 {object} Envelope{data=model.Intent}
// @Failure      400,401,403,404,409 {object} Envelope
// @Router       /api/jobs/{id}/invitations [post]
func (h *IntentHandler) createInvitation(c *gin.Context) {
	id, ok := contentID(c, 40030, "职位")
	var req createInvitationRequest
	if !ok || !bindAdminJSON(c, &req, &req.Message) {
		return
	}
	it, err := h.svc.Invite(c.Request.Context(), id, middleware.UserID(c), req.SeekerID, req.Message)
	if err != nil {
		mapError(c, err, 50033, "发送邀请失败")
		return
	}
	recordAudit(c, h.audit, "invitation.create", "job_id="+strconv.FormatInt(id, 10))
	Created(c, it)
}

// @Summary      查看本人发出或本单位收到的申请，管理员查看最近 200 条
// @Tags         求职意向
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=intentList}
// @Failure      401,403 {object} Envelope
// @Router       /api/intents [get]
func (h *IntentHandler) listIntents(c *gin.Context) {
	h.list(c, false)
}

// @Summary      查看本单位发出或本人收到的邀请
// @Tags         求职意向
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=intentList}
// @Failure      401,403 {object} Envelope
// @Router       /api/invitations [get]
func (h *IntentHandler) listInvitations(c *gin.Context) {
	h.list(c, true)
}

func (h *IntentHandler) list(c *gin.Context, invitation bool) {
	items, err := h.svc.List(c.Request.Context(), middleware.UserID(c), middleware.Role(c), invitation)
	if err != nil {
		mapError(c, err, 50032, "查询意向失败")
		return
	}
	OK(c, intentList{Items: items, Total: len(items)})
}

// @Summary      求职者撤回申请，发布企业接受或拒绝
// @Tags         求职意向
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "申请 ID"
// @Param        body body intentStatusRequest true "目标状态"
// @Success      200 {object} Envelope{data=statusResult}
// @Failure      400,401,403,404,409 {object} Envelope
// @Router       /api/intents/{id}/status [put]
func (h *IntentHandler) setIntentStatus(c *gin.Context) {
	h.setStatus(c, false)
}

// @Summary      发布企业撤回邀请，求职者接受或拒绝
// @Tags         求职意向
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path int true "邀请 ID"
// @Param        body body intentStatusRequest true "目标状态"
// @Success      200 {object} Envelope{data=statusResult}
// @Failure      400,401,403,404,409 {object} Envelope
// @Router       /api/invitations/{id}/status [put]
func (h *IntentHandler) setInvitationStatus(c *gin.Context) {
	h.setStatus(c, true)
}

func (h *IntentHandler) setStatus(c *gin.Context, invitation bool) {
	id, ok := contentID(c, 40030, "意向")
	var req intentStatusRequest
	if !ok || !bindAdminJSON(c, &req) {
		return
	}
	if err := h.svc.SetStatus(c.Request.Context(), id, middleware.UserID(c), middleware.Role(c), req.Status, invitation); err != nil {
		mapError(c, err, 50034, "更新意向状态失败")
		return
	}
	action := "intent.status"
	if invitation {
		action = "invitation.status"
	}
	recordAudit(c, h.audit, action, "id="+strconv.FormatInt(id, 10)+" status="+req.Status)
	OK(c, statusResult{ID: id, Status: req.Status})
}
