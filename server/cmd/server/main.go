package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"semantic-job-matc/server/internal/app"
	"semantic-job-matc/server/internal/config"
)

// @title           semantic-job-matc API
// @version         0.4.0
// @description     在线求职招聘系统 + 实时语义职位推荐（人工智能功能 6）
// @BasePath        /
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("server failed", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	startup, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	if cfg.LocalPostgresAutostart {
		if err := ensureLocalPostgres(startup, cfg.DatabaseURL, startPortablePostgres); err != nil {
			return err
		}
	}
	application, err := app.New(startup, cfg)
	if err != nil {
		return err
	}
	defer application.Close()

	if cfg.SeedDemo {
		if err := application.SeedDemo(startup); err != nil {
			return fmt.Errorf("cannot initialize demo data (%T)", err)
		}
	}
	if n, err := application.EnsureEmbeddings(startup); err != nil {
		slog.Warn("embedding backfill incomplete; retry via admin reindex", "type", fmt.Sprintf("%T", err))
	} else if n > 0 {
		slog.Info("generated missing job embeddings", "count", n)
	}
	cancel()

	srv := &http.Server{
		Addr:              net.JoinHostPort(cfg.ServerHost, cfg.ServerPort),
		Handler:           application.Router(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      2 * time.Minute,
		IdleTimeout:       90 * time.Second,
	}

	done := make(chan error, 1)
	go func() {
		slog.Info("server starting",
			"addr", srv.Addr,
			"embedding_provider", cfg.EmbeddingProvider,
			"embedding_model", cfg.EmbeddingModel,
			"embedding_dim", cfg.EmbeddingDim)
		done <- srv.ListenAndServe()
	}()

	select {
	case err := <-done:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
	}
	slog.Info("shutting down server")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		_ = srv.Close()
		return err
	}
	return nil
}
