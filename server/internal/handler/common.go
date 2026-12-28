// Package handler contains HTTP handlers grouped by business module. Each module
// handler implements the app.RouteModule contract (Name + RegisterRoutes) so new
// modules can be plugged into the router without touching existing handlers.
package handler

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// Envelope is the unified JSON response shape: {code, message, data}.
type Envelope struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

func OK(c *gin.Context, data any) {
	c.JSON(http.StatusOK, Envelope{Code: 0, Message: "ok", Data: data})
}

func Created(c *gin.Context, data any) {
	c.JSON(http.StatusCreated, Envelope{Code: 0, Message: "created", Data: data})
}

func Fail(c *gin.Context, status, code int, message string) {
	c.AbortWithStatusJSON(status, Envelope{Code: code, Message: message})
}

func bindError(c *gin.Context, err error) {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		Fail(c, http.StatusRequestEntityTooLarge, 41300, "请求体过大")
		return
	}
	Fail(c, http.StatusBadRequest, 40000, "请检查请求格式和字段取值")
}

// mapError converts service sentinel errors into consistent HTTP responses.
func mapError(c *gin.Context, err error, fallbackCode int, fallbackMessage string) {
	var validationErr *service.ValidationError
	switch {
	case errors.As(err, &validationErr):
		Fail(c, http.StatusBadRequest, 40001, validationErr.Message)
	case errors.Is(err, service.ErrEmailExists):
		Fail(c, http.StatusConflict, 40901, "该邮箱已注册")
	case errors.Is(err, service.ErrInvalidCredentials):
		Fail(c, http.StatusUnauthorized, 40101, "邮箱或密码错误")
	case errors.Is(err, service.ErrUserDisabled):
		Fail(c, http.StatusForbidden, 40301, "账号已被停用，请联系管理员")
	case errors.Is(err, service.ErrIntentForbidden):
		Fail(c, http.StatusForbidden, 40300, "仅发送方可撤回，仅接收方可接受或拒绝")
	case errors.Is(err, service.ErrNotFound):
		Fail(c, http.StatusNotFound, 40400, "资源不存在")
	case errors.Is(err, service.ErrConflict):
		Fail(c, http.StatusConflict, 40900, "资源冲突或重复")
	case errors.Is(err, service.ErrEmbeddingFailed):
		Fail(c, http.StatusBadGateway, 50220, "向量化失败，请检查 Embedding 配置")
	default:
		slog.Error("request failed", "path", c.FullPath(), "request_id", c.Writer.Header().Get("X-Request-ID"),
			"code", fallbackCode, "type", fmt.Sprintf("%T", err))
		Fail(c, http.StatusInternalServerError, fallbackCode, fallbackMessage)
	}
}

func recordAudit(c *gin.Context, audit *service.AuditService, action, detail string) {
	audit.Record(c.Request.Context(), middleware.UserID(c), action, detail)
}
