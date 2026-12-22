package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"semantic-job-matc/server/internal/app"
	"semantic-job-matc/server/internal/config"
)

// @title           semantic-job-matc API
// @version         0.3.0
// @description     在线求职招聘系统 + 实时语义职位推荐（人工智能功能 6）
// @BasePath        /
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	cfg := config.Load()
	ctx := context.Background()

	application, err := app.New(ctx, cfg)
	if err != nil {
		slog.Error("application init failed", "error", err)
		os.Exit(1)
	}
	defer application.Close()

	if cfg.SeedDemo {
		if err := application.SeedDemo(ctx); err != nil {
			slog.Error("seed demo data failed", "error", err)
			os.Exit(1)
		}
	}
	if n, err := application.EnsureEmbeddings(ctx); err != nil {
		slog.Warn("ensure embeddings failed", "error", err)
	} else if n > 0 {
		slog.Info("generated missing job embeddings", "count", n)
	}

	srv := &http.Server{
		Addr:              ":" + cfg.ServerPort,
		Handler:           application.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		slog.Info("server starting",
			"addr", srv.Addr,
			"embedding_provider", cfg.EmbeddingProvider,
			"embedding_model", cfg.EmbeddingModel,
			"embedding_dim", cfg.EmbeddingDim)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server stopped unexpectedly", "error", err)
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	slog.Info("shutting down server")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
