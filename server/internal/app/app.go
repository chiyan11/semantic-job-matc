// Package app wires configuration, repositories, services, middleware, handlers,
// Swagger and the embedded frontend into a runnable HTTP application.
package app

import (
	"context"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	swaggerFiles "github.com/swaggo/files"
	ginSwagger "github.com/swaggo/gin-swagger"

	_ "semantic-job-matc/server/docs"
	"semantic-job-matc/server/internal/config"
	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/handler"
	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/repository/postgres"
	"semantic-job-matc/server/internal/security"
	"semantic-job-matc/server/internal/service"
	"semantic-job-matc/server/internal/webui"
)

// App owns the long-lived dependencies of the HTTP server.
type App struct {
	store    *postgres.Store
	services *service.Services
	router   *gin.Engine
}

// New builds the application from configuration: database -> embedder -> services ->
// middleware -> handlers -> router.
func New(ctx context.Context, cfg config.Config) (*App, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	st, err := postgres.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, fmt.Errorf("database connection failed (%T), check DATABASE_URL and PostgreSQL", err)
	}
	if err := st.CheckSchema(ctx, cfg.EmbeddingDim); err != nil {
		st.Close()
		return nil, err
	}
	emb, err := embed.New(cfg.EmbeddingProvider, cfg.EmbeddingModel, cfg.EmbeddingAPIBase, cfg.EmbeddingAPIKey, cfg.EmbeddingDim)
	if err != nil {
		st.Close()
		return nil, fmt.Errorf("embedding init failed: %w", err)
	}
	tokens := security.NewTokenManager(cfg.JWTSecret, cfg.JWTExpireHours)
	services := service.NewServices(st.Repositories(), emb, tokens)
	mw := middleware.NewManager(services.Auth, cfg.CORSAllowOrigins, services.Audit)

	return &App{
		store:    st,
		services: services,
		router:   buildRouter(st, emb, services, mw, cfg.AppEnv != "production"),
	}, nil
}

func buildRouter(st *postgres.Store, emb embed.Embedder, svcs *service.Services, mw *middleware.Manager, swagger bool) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	_ = r.SetTrustedProxies(nil)
	r.Use(mw.SecurityHeaders(), mw.RequestLogger(), mw.Recovery(), mw.CORS())

	health := handler.NewHealthHandler(st, emb)
	r.GET("/healthz", health.Health)

	api := r.Group("/api", mw.BodyLimit())
	for _, module := range buildModules(svcs) {
		module.RegisterRoutes(api, mw)
	}

	if swagger {
		r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))
	}
	webui.Register(r)
	return r
}

func (a *App) Router() http.Handler        { return a.router }
func (a *App) Store() *postgres.Store      { return a.store }
func (a *App) Services() *service.Services { return a.services }
func (a *App) Close()                      { a.store.Close() }
