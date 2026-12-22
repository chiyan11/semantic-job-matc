package handler

import (
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/resume"
	"semantic-job-matc/server/internal/service"
)

// AuthHandler serves registration, login, profile and resume upload endpoints.
type AuthHandler struct {
	svc   *service.AuthService
	audit *service.AuditService
}

func NewAuthHandler(svc *service.AuthService, audit *service.AuditService) *AuthHandler {
	return &AuthHandler{svc: svc, audit: audit}
}

func (h *AuthHandler) Name() string { return "auth" }

func (h *AuthHandler) RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager) {
	auth := api.Group("/auth")
	auth.POST("/register", mw.RateLimit(5, 10), h.register)
	auth.POST("/login", mw.RateLimit(5, 10), h.login)
	auth.GET("/me", mw.AuthRequired(), h.me)
	auth.PUT("/me", mw.AuthRequired(), h.updateProfile)
	auth.POST("/resume/upload", mw.AuthRequired(), mw.RequireRole("seeker"), h.uploadResume)
}

type registerRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required,min=6,max=72"`
	Name     string `json:"name" binding:"required,min=1,max=50"`
	Role     string `json:"role" binding:"required,oneof=seeker employer"`
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

type updateProfileRequest struct {
	Name       string `json:"name" binding:"required,min=1,max=50"`
	Phone      string `json:"phone" binding:"max=30"`
	Bio        string `json:"bio" binding:"max=2000"`
	ResumeText string `json:"resumeText" binding:"max=20000"`
}

// register
// @Summary      注册求职者或企业账号
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body registerRequest true "注册信息"
// @Success      201 {object} Envelope
// @Router       /api/auth/register [post]
func (h *AuthHandler) register(c *gin.Context) {
	var req registerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	u, token, err := h.svc.Register(c.Request.Context(), email, req.Password, strings.TrimSpace(req.Name), req.Role)
	if err != nil {
		mapError(c, err, 50002, "注册失败")
		return
	}
	Created(c, gin.H{"token": token, "user": u})
}

// login
// @Summary      登录
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body loginRequest true "登录信息"
// @Success      200 {object} Envelope
// @Router       /api/auth/login [post]
func (h *AuthHandler) login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	u, token, err := h.svc.Login(c.Request.Context(), strings.ToLower(strings.TrimSpace(req.Email)), req.Password)
	if err != nil {
		mapError(c, err, 50003, "登录失败")
		return
	}
	OK(c, gin.H{"token": token, "user": u})
}

// me
// @Summary      获取当前用户资料
// @Tags         认证
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope
// @Router       /api/auth/me [get]
func (h *AuthHandler) me(c *gin.Context) {
	p, err := h.svc.GetProfile(c.Request.Context(), middleware.UserID(c))
	if err != nil {
		mapError(c, err, 50041, "读取资料失败")
		return
	}
	OK(c, p)
}

// updateProfile
// @Summary      更新个人 / 企业资料
// @Tags         认证
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body updateProfileRequest true "资料"
// @Success      200 {object} Envelope
// @Router       /api/auth/me [put]
func (h *AuthHandler) updateProfile(c *gin.Context) {
	var req updateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	p, err := h.svc.UpdateProfile(c.Request.Context(), middleware.UserID(c),
		strings.TrimSpace(req.Name), strings.TrimSpace(req.Phone), strings.TrimSpace(req.Bio), strings.TrimSpace(req.ResumeText))
	if err != nil {
		mapError(c, err, 50040, "保存资料失败")
		return
	}
	recordAudit(c, h.audit, "profile.update", "user_id="+strconv.FormatInt(middleware.UserID(c), 10))
	OK(c, p)
}

// uploadResume
// @Summary      上传并解析简历附件（.txt/.md/.pdf，最大 5MB）
// @Tags         认证
// @Accept       multipart/form-data
// @Produce      json
// @Security     BearerAuth
// @Param        file formData file true "简历文件"
// @Success      200 {object} Envelope
// @Router       /api/auth/resume/upload [post]
func (h *AuthHandler) uploadResume(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, resume.MaxFileSize+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		Fail(c, http.StatusBadRequest, 40041, "请上传简历文件（表单字段名 file）")
		return
	}
	defer func() { _ = file.Close() }()
	if header.Size > resume.MaxFileSize {
		Fail(c, http.StatusRequestEntityTooLarge, 41341, "文件大小超过 5MB 限制")
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, resume.MaxFileSize+1))
	if err != nil {
		Fail(c, http.StatusBadRequest, 40042, "读取上传文件失败")
		return
	}
	result, err := h.svc.UploadResume(c.Request.Context(), middleware.UserID(c), header.Filename, data)
	if err != nil {
		mapError(c, err, 50043, "保存简历文本失败")
		return
	}
	recordAudit(c, h.audit, "resume.upload", "file="+header.Filename+" chars="+strconv.Itoa(result.Chars))
	OK(c, result)
}
