package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// FavoriteHandler serves talent search and job/talent favorites.
type FavoriteHandler struct {
	svc *service.FavoriteService
}

func NewFavoriteHandler(svc *service.FavoriteService) *FavoriteHandler {
	return &FavoriteHandler{svc: svc}
}

func (h *FavoriteHandler) Name() string { return "favorites" }

func (h *FavoriteHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	api.GET("/talents", mw.AuthRequired(), mw.RequireRole("employer", "admin"), h.listTalents)
	api.GET("/favorites", mw.AuthRequired(), h.listFavorites)
	api.POST("/favorites", mw.AuthRequired(), h.addFavorite)
	api.DELETE("/favorites/:type/:id", mw.AuthRequired(), h.removeFavorite)
}

type favoriteRequest struct {
	TargetType string `json:"targetType" binding:"required,oneof=job talent"`
	TargetID   int64  `json:"targetId" binding:"required,min=1"`
}

// listTalents
// @Summary      人才查询（企业/管理员）
// @Tags         人才
// @Produce      json
// @Security     BearerAuth
// @Param        q query string false "关键词"
// @Success      200 {object} Envelope
// @Router       /api/talents [get]
func (h *FavoriteHandler) listTalents(c *gin.Context) {
	items, err := h.svc.ListTalents(c.Request.Context(), strings.TrimSpace(c.Query("q")))
	if err != nil {
		mapError(c, err, 50080, "查询人才失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}

// addFavorite
// @Summary      添加收藏（职位 / 人才）
// @Tags         收藏
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body favoriteRequest true "收藏目标"
// @Success      200 {object} Envelope
// @Router       /api/favorites [post]
func (h *FavoriteHandler) addFavorite(c *gin.Context) {
	var req favoriteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	if err := h.svc.AddFavorite(c.Request.Context(), middleware.UserID(c), req.TargetType, req.TargetID); err != nil {
		mapError(c, err, 50081, "收藏失败")
		return
	}
	OK(c, gin.H{"targetType": req.TargetType, "targetId": req.TargetID})
}

// removeFavorite
// @Summary      取消收藏
// @Tags         收藏
// @Produce      json
// @Security     BearerAuth
// @Param        type path string true "job / talent"
// @Param        id path int true "目标 ID"
// @Success      200 {object} Envelope
// @Router       /api/favorites/{type}/{id} [delete]
func (h *FavoriteHandler) removeFavorite(c *gin.Context) {
	targetType := c.Param("type")
	if targetType != "job" && targetType != "talent" {
		Fail(c, http.StatusBadRequest, 40081, "收藏类型无效")
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		Fail(c, http.StatusBadRequest, 40082, "目标 ID 无效")
		return
	}
	if err := h.svc.RemoveFavorite(c.Request.Context(), middleware.UserID(c), targetType, id); err != nil {
		mapError(c, err, 50082, "取消收藏失败")
		return
	}
	OK(c, gin.H{"removed": id})
}

// listFavorites
// @Summary      我的收藏列表
// @Tags         收藏
// @Produce      json
// @Security     BearerAuth
// @Param        type query string false "job / talent"
// @Success      200 {object} Envelope
// @Router       /api/favorites [get]
func (h *FavoriteHandler) listFavorites(c *gin.Context) {
	uid := middleware.UserID(c)
	if c.DefaultQuery("type", "job") == "talent" {
		items, err := h.svc.ListFavoriteTalents(c.Request.Context(), uid)
		if err != nil {
			mapError(c, err, 50083, "查询收藏人才失败")
			return
		}
		OK(c, gin.H{"items": items, "total": len(items)})
		return
	}
	items, err := h.svc.ListFavoriteJobs(c.Request.Context(), uid)
	if err != nil {
		mapError(c, err, 50084, "查询收藏职位失败")
		return
	}
	OK(c, gin.H{"items": items, "total": len(items)})
}
