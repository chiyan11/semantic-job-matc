package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	swaggerFiles "github.com/swaggo/files"
	ginSwagger "github.com/swaggo/gin-swagger"
	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/docs"
	"semantic-job-matc/server/internal/api"
	"semantic-job-matc/server/internal/config"
	"semantic-job-matc/server/internal/embed"
	"semantic-job-matc/server/internal/store"
	"semantic-job-matc/server/internal/webui"
)

// @title           semantic-job-matc API
// @version         0.2.0
// @description     在线求职招聘系统 + 实时语义职位推荐（人工智能功能 6）
// @BasePath        /
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	cfg := config.Load()
	ctx := context.Background()

	st, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		slog.Error("database connection failed", "error", err)
		os.Exit(1)
	}
	defer st.Close()

	emb, err := embed.New(cfg.EmbeddingProvider, cfg.EmbeddingModel, cfg.EmbeddingAPIBase, cfg.EmbeddingAPIKey, cfg.EmbeddingDim)
	if err != nil {
		slog.Error("embedding init failed", "error", err)
		os.Exit(1)
	}

	if cfg.SeedDemo {
		if err := seedDemo(ctx, st, emb); err != nil {
			slog.Error("seed demo data failed", "error", err)
			os.Exit(1)
		}
	}
	if err := ensureEmbeddings(ctx, st, emb); err != nil {
		slog.Warn("ensure embeddings failed", "error", err)
	}

	router := api.NewRouter(cfg, st, emb)
	docs.SwaggerInfo.BasePath = "/"
	router.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))
	webui.Register(router)

	srv := &http.Server{
		Addr:              ":" + cfg.ServerPort,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		slog.Info("server starting", "addr", srv.Addr, "embedding_provider", cfg.EmbeddingProvider, "embedding_model", emb.ModelVersion(), "embedding_dim", emb.Dim())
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

func seedDemo(ctx context.Context, st *store.Store, emb embed.Embedder) error {
	hash, err := bcrypt.GenerateFromPassword([]byte("demo1234"), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	ensureUser := func(email, name, role string) (store.User, error) {
		u, err := st.GetUserByEmail(ctx, email)
		if err == nil {
			return u, nil
		}
		if !store.IsNotFound(err) {
			return store.User{}, err
		}
		return st.CreateUser(ctx, email, string(hash), name, role)
	}

	employer, err := ensureUser("employer@demo.local", "星云科技", "employer")
	if err != nil {
		return err
	}
	seeker, err := ensureUser("seeker@demo.local", "求职者小林", "seeker")
	if err != nil {
		return err
	}
	admin, err := ensureUser("admin@demo.local", "平台管理员", "admin")
	if err != nil {
		return err
	}
	if _, err := st.UpdateUserProfile(ctx, seeker.ID, seeker.Name, "13800000000", "计算机科学与技术专业，关注推荐系统与后端开发。", "做过推荐系统课程项目，熟悉协同过滤、Embedding 召回与向量检索，掌握 Go、Python 与 SQL。"); err != nil {
		return err
	}
	if _, err := st.UpdateUserProfile(ctx, employer.ID, employer.Name, "010-88886666", "星云科技是一家专注于智能招聘与推荐技术的公司。", ""); err != nil {
		return err
	}

	n, err := st.CountJobs(ctx)
	if err != nil {
		return err
	}
	if n == 0 {
		seedJobs := []struct{ title, company, city, desc string }{
			{"推荐算法工程师", "星云科技", "北京", "负责推荐系统召回与排序策略优化，熟悉协同过滤、Embedding 召回、向量检索与特征工程，具备 Python 或 Go 开发经验。"},
			{"后端开发工程师（Go）", "星云科技", "上海", "使用 Go 与 Gin 开发高并发招聘平台后端，熟悉 PostgreSQL、pgvector 向量检索、JWT 鉴权与 RESTful API 设计。"},
			{"前端开发工程师（React）", "星云科技", "杭州", "负责招聘平台 Web 前端开发，熟悉 React 18、TypeScript、Ant Design、React Router 与 TanStack Query。"},
			{"数据分析师", "星云科技", "深圳", "负责招聘业务数据分析与报表可视化，熟悉 SQL、Python、统计学基础与 A/B 实验。"},
			{"机器学习实习生", "星云科技", "北京", "参与文本向量化与语义检索项目，熟悉 PyTorch、Transformers、Embedding 模型微调与评估指标 Recall@K。"},
			{"全栈开发工程师", "星云科技", "远程", "负责在线求职平台全栈开发，涉及 Go、React、PostgreSQL、语义搜索与推荐功能。"},
		}
		for _, j := range seedJobs {
			if _, err := st.CreateJob(ctx, employer.ID, j.title, j.company, j.city, j.desc); err != nil {
				return err
			}
		}
		slog.Info("seeded demo jobs", "jobs", len(seedJobs), "password", "demo1234")
	}

	if err := seedExtras(ctx, st, admin.ID); err != nil {
		return err
	}
	return nil
}

func seedExtras(ctx context.Context, st *store.Store, adminID int64) error {
	var newsCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM news`).Scan(&newsCount); err != nil {
		return err
	}
	if newsCount == 0 {
		news := []struct{ title, category, content string }{
			{"2027 届秋招求职时间线与准备建议", "职场资讯", "秋招通常从 8 月持续到 11 月。建议提前梳理项目经历、准备简历，并针对目标岗位复习数据结构、数据库与项目细节。"},
			{"面试中如何讲清楚推荐系统项目", "热点资讯", "回答项目经历时可按“业务目标—数据与特征—召回/排序方案—离线与在线指标—效果与反思”的结构展开，突出你负责的部分与量化结果。"},
		}
		for _, n := range news {
			if _, err := st.CreateNews(ctx, n.title, n.category, n.content, adminID); err != nil {
				return err
			}
		}
	}

	var fairCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM job_fairs`).Scan(&fairCount); err != nil {
		return err
	}
	if fairCount == 0 {
		fairs := []struct{ title, city, venue, date, desc string }{
			{"河北工业大学 2027 届秋季双选会", "天津", "北辰校区大学生活动中心", "2026-11-15", "面向 2027 届毕业生的综合类招聘会，覆盖互联网、智能制造、金融等行业。"},
			{"京津冀信息技术专场招聘会", "北京", "国家会议中心", "2026-12-20", "聚焦软件开发、数据分析、人工智能等岗位的专场招聘活动。"},
		}
		for _, f := range fairs {
			if _, err := st.CreateJobFair(ctx, f.title, f.city, f.venue, f.date, f.desc); err != nil {
				return err
			}
		}
	}

	var partTimeCount int
	if err := st.Pool.QueryRow(ctx, `SELECT count(*) FROM part_time_jobs`).Scan(&partTimeCount); err != nil {
		return err
	}
	if partTimeCount == 0 {
		parts := []struct{ title, company, city, salary, desc string }{
			{"校园招聘会兼职助理", "星云科技", "天津", "150 元/天", "协助校园招聘会现场引导、简历收集与签到统计，周末两天。"},
			{"前端页面切图兼职", "星云科技", "远程", "200 元/天", "根据设计稿完成 React + Ant Design 页面开发，按周结算。"},
		}
		for _, p := range parts {
			if _, err := st.CreatePartTimeJob(ctx, p.title, p.company, p.city, p.salary, p.desc); err != nil {
				return err
			}
		}
	}
	return nil
}

func ensureEmbeddings(ctx context.Context, st *store.Store, emb embed.Embedder) error {
	jobs, err := st.JobsMissingEmbedding(ctx, emb.ModelVersion())
	if err != nil {
		return err
	}
	if len(jobs) == 0 {
		return nil
	}
	for _, j := range jobs {
		text := strings.Join([]string{j.Title, j.Company, j.City, j.Description}, " ")
		vecs, err := emb.Embed(ctx, []string{text})
		if err != nil {
			return err
		}
		if err := st.UpsertJobEmbedding(ctx, j.ID, vecs[0], emb.ModelVersion()); err != nil {
			return err
		}
	}
	slog.Info("generated missing job embeddings", "count", len(jobs), "model_version", emb.ModelVersion())
	return nil
}
