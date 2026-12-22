package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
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
}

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
// @Success      201 {object} Envelope
// @Router       /api/jobs/{id}/intents [post]
func (h *IntentHandler) createIntent(c *gin.Context) {
	jobID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40030, "职位 ID 无效")
		return
	}
	var req createIntentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	it, err := h.svc.Create(c.Request.Context(), jobID, middleware.UserID(c), strings.TrimSpace(req.Message))
	if err != nil {
		mapError(c, err, 50031, "发送求职意向失败")
		return
	}
	recordAudit(c, h.audit, "intent.create", "job_id="+strconv.FormatInt(jobID, 10))
	Created(c, it)
}

// listIntents
// @Summary      查看求职 / 招聘意向
// @Tags         求职意向
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/intents [get]
func (h *IntentHandler) listIntents(c *gin.Context) {
	items, err := h.svc.List(c.Request.Context(), middleware.UserID(c), middleware.Role(c))
	if err != nil {
		mapError(c, err, 50032, "查询意向失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}
