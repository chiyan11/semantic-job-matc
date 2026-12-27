package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/embed"
)

// Pinger is the minimal dependency needed for health checks (satisfied by the store).
type Pinger interface {
	Ping(ctx context.Context) error
}

// HealthHandler exposes the /healthz endpoint.
type HealthHandler struct {
	pinger Pinger
	emb    embed.Embedder
}

func NewHealthHandler(pinger Pinger, emb embed.Embedder) *HealthHandler {
	return &HealthHandler{pinger: pinger, emb: emb}
}

// Health
// @Summary      健康检查
// @Tags         系统
// @Produce      json
// @Success      200 {object} Envelope
// @Failure      503 {object} Envelope
// @Router       /healthz [get]
func (h *HealthHandler) Health(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
	defer cancel()
	if err := h.pinger.Ping(ctx); err != nil {
		c.JSON(http.StatusServiceUnavailable, Envelope{Code: 50300, Message: "database unavailable"})
		return
	}
	OK(c, gin.H{
		"status":       "ok",
		"db":           "up",
		"embedding":    h.emb.ModelVersion(),
		"embeddingDim": h.emb.Dim(),
		"time":         time.Now().Format(time.RFC3339),
	})
}
