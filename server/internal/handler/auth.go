package handler

import (
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/model"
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
	preference := auth.Group("/me/preference", mw.AuthRequired(), mw.RequireRole("seeker"))
	preference.GET("", h.getPreference)
	preference.PUT("", h.savePreference)
	preference.DELETE("", h.deletePreference)
	auth.POST("/resume/upload", mw.AuthRequired(), mw.RequireRole("seeker"), mw.RateLimit(1, 3), h.uploadResume)
}

// @Summary      读取本人求职偏好（仅求职者）
// @Tags         认证
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=model.SeekerPreference} "未设置时 data 为 null"
// @Failure      401,403 {object} Envelope
// @Router       /api/auth/me/preference [get]
func (h *AuthHandler) getPreference(c *gin.Context) {
	p, err := h.svc.GetPreference(c.Request.Context(), middleware.UserID(c))
	if err != nil {
		mapError(c, err, 50044, "读取求职偏好失败")
		return
	}
	OK(c, p)
}

// @Summary      全量保存本人求职偏好（仅求职者）
// @Tags         认证
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body model.SeekerPreference true "省略 city 表示不限，省略 visibility 恢复私有"
// @Success      200 {object} Envelope{data=model.SeekerPreference}
// @Failure      400,401,403 {object} Envelope
// @Router       /api/auth/me/preference [put]
func (h *AuthHandler) savePreference(c *gin.Context) {
	// Defaults apply to omitted fields. Explicit JSON null must fail validation.
	req := struct {
		TargetTitle string  `json:"targetTitle" binding:"required"`
		City        *string `json:"city" binding:"required"`
		Visibility  *string `json:"visibility" binding:"required"`
	}{City: new(""), Visibility: new("private")}
	if !bindAdminJSON(c, &req) {
		return
	}
	id := middleware.UserID(c)
	p, err := h.svc.SavePreference(c.Request.Context(), id, model.SeekerPreference{
		TargetTitle: req.TargetTitle, City: *req.City, Visibility: *req.Visibility,
	})
	if err != nil {
		mapError(c, err, 50045, "保存求职偏好失败")
		return
	}
	recordAudit(c, h.audit, "preference.update", "user_id="+strconv.FormatInt(id, 10))
	OK(c, p)
}

// @Summary      清除本人求职偏好（仅求职者）
// @Tags         认证
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=object{deleted=bool}}
// @Failure      401,403 {object} Envelope
// @Router       /api/auth/me/preference [delete]
func (h *AuthHandler) deletePreference(c *gin.Context) {
	id := middleware.UserID(c)
	if err := h.svc.DeletePreference(c.Request.Context(), id); err != nil {
		mapError(c, err, 50046, "清除求职偏好失败")
		return
	}
	recordAudit(c, h.audit, "preference.delete", "user_id="+strconv.FormatInt(id, 10))
	OK(c, gin.H{"deleted": true})
}

type registerRequest struct {
	Email    string `json:"email" binding:"required,email,max=254"`
	Password string `json:"password" binding:"required,min=6,max=72"`
	Name     string `json:"name" binding:"required,min=1,max=50"`
	Role     string `json:"role" binding:"required,oneof=seeker employer"`
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email,max=254"`
	Password string `json:"password" binding:"required"`
}

type authResponse struct {
	Token string     `json:"token"`
	User  model.User `json:"user"`
}

type updateProfileRequest struct {
	Name       string `json:"name" binding:"required,min=1,max=50"`
	Phone      string `json:"phone" binding:"max=30"`
	Bio        string `json:"bio" binding:"max=2000"`
	ResumeText string `json:"resumeText" binding:"max=20000"`
}

// register
// @Summary      注册求职者或企业账号
// @Description  仅接受 seeker 和 employer。密码至少 6 个字符，UTF-8 编码后最多 72 字节。
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body registerRequest true "注册信息"
// @Success      201 {object} Envelope{data=authResponse}
// @Failure      400 {object} Envelope "注册参数无效"
// @Failure      409 {object} Envelope "邮箱已注册"
// @Failure      429 {object} Envelope "请求过于频繁"
// @Router       /api/auth/register [post]
func (h *AuthHandler) register(c *gin.Context) {
	var req registerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	u, token, err := h.svc.Register(c.Request.Context(), req.Email, req.Password, req.Name, req.Role)
	if err != nil {
		mapError(c, err, 50002, "注册失败")
		return
	}
	h.audit.Record(c.Request.Context(), u.ID, "auth.register", "role="+u.Role)
	Created(c, authResponse{Token: token, User: u})
}

// login
// @Summary      登录
// @Tags         认证
// @Accept       json
// @Produce      json
// @Param        body body loginRequest true "登录信息"
// @Success      200 {object} Envelope{data=authResponse}
// @Failure      400 {object} Envelope "登录参数无效"
// @Failure      401 {object} Envelope "邮箱或密码错误"
// @Failure      403 {object} Envelope "账号已停用"
// @Failure      429 {object} Envelope "请求过于频繁"
// @Router       /api/auth/login [post]
func (h *AuthHandler) login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	u, token, err := h.svc.Login(c.Request.Context(), req.Email, req.Password)
	if err != nil {
		mapError(c, err, 50003, "登录失败")
		return
	}
	h.audit.Record(c.Request.Context(), u.ID, "auth.login", "role="+u.Role)
	OK(c, authResponse{Token: token, User: u})
}

// me
// @Summary      获取当前用户资料
// @Tags         认证
// @Produce      json
// @Security     BearerAuth
// @Success      200 {object} Envelope{data=model.Profile}
// @Failure      401 {object} Envelope "未登录或令牌失效"
// @Failure      403 {object} Envelope "账号已停用"
// @Failure      503 {object} Envelope "账号校验暂时不可用"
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
// @Success      200 {object} Envelope{data=model.Profile}
// @Failure      400 {object} Envelope "资料参数无效"
// @Failure      401 {object} Envelope "未登录或令牌失效"
// @Failure      403 {object} Envelope "账号已停用或非求职者提交简历"
// @Failure      503 {object} Envelope "账号校验暂时不可用"
// @Router       /api/auth/me [put]
func (h *AuthHandler) updateProfile(c *gin.Context) {
	var req updateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		bindError(c, err)
		return
	}
	if middleware.Role(c) != string(model.RoleSeeker) && strings.TrimSpace(req.ResumeText) != "" {
		Fail(c, http.StatusForbidden, 40300, "仅求职者可提交简历")
		return
	}
	p, err := h.svc.UpdateProfile(c.Request.Context(), middleware.UserID(c),
		req.Name, strings.TrimSpace(req.Phone), strings.TrimSpace(req.Bio), strings.TrimSpace(req.ResumeText))
	if err != nil {
		mapError(c, err, 50040, "保存资料失败")
		return
	}
	recordAudit(c, h.audit, "profile.update", "user_id="+strconv.FormatInt(middleware.UserID(c), 10))
	OK(c, p)
}

// uploadResume
// @Summary      上传并解析简历附件（.txt/.md/.pdf，最大 5MB）
// @Description  仅求职者可用，解析后立即保存，简历正文最多 20000 字。
// @Tags         认证
// @Accept       multipart/form-data
// @Produce      json
// @Security     BearerAuth
// @Param        file formData file true "简历文件"
// @Success      200 {object} Envelope{data=service.ResumeUploadResult}
// @Failure      400 {object} Envelope "简历文件或正文无效"
// @Failure      401 {object} Envelope "未登录或令牌失效"
// @Failure      403 {object} Envelope "账号已停用或非求职者"
// @Failure      413 {object} Envelope "文件过大"
// @Failure      429 {object} Envelope "请求过于频繁"
// @Failure      503 {object} Envelope "账号校验暂时不可用"
// @Router       /api/auth/resume/upload [post]
func (h *AuthHandler) uploadResume(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, resume.MaxFileSize+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			Fail(c, http.StatusRequestEntityTooLarge, 41341, "文件大小超过 5MB 限制")
			return
		}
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
	recordAudit(c, h.audit, "resume.upload", "chars="+strconv.Itoa(result.Chars))
	OK(c, result)
}
