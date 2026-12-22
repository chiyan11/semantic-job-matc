package app

import (
	"context"
	"log/slog"

	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// SeedDemo writes demo accounts, sample jobs, news, job fairs and part-time jobs
// when the database is empty. It is idempotent.
func (a *App) SeedDemo(ctx context.Context) error {
	return seedDemo(ctx, a.store.Repositories())
}

// EnsureEmbeddings generates vectors for jobs missing the active model version.
func (a *App) EnsureEmbeddings(ctx context.Context) (int, error) {
	return a.services.Jobs.EnsureEmbeddings(ctx)
}

func seedDemo(ctx context.Context, repos repository.Repositories) error {
	hash, err := bcrypt.GenerateFromPassword([]byte("demo1234"), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	ensureUser := func(email, name, role string) (model.User, error) {
		u, err := repos.Users.GetUserByEmail(ctx, email)
		if err == nil {
			return u, nil
		}
		if err != repository.ErrNotFound {
			return model.User{}, err
		}
		return repos.Users.CreateUser(ctx, email, string(hash), name, role)
	}

	employer, err := ensureUser("employer@demo.local", "星云科技", string(model.RoleEmployer))
	if err != nil {
		return err
	}
	seeker, err := ensureUser("seeker@demo.local", "求职者小林", string(model.RoleSeeker))
	if err != nil {
		return err
	}
	admin, err := ensureUser("admin@demo.local", "平台管理员", string(model.RoleAdmin))
	if err != nil {
		return err
	}
	if _, err := repos.Users.UpdateUserProfile(ctx, seeker.ID, seeker.Name, "13800000000",
		"计算机科学与技术专业，关注推荐系统与后端开发。",
		"做过推荐系统课程项目，熟悉协同过滤、Embedding 召回与向量检索，掌握 Go、Python 与 SQL。"); err != nil {
		return err
	}
	if _, err := repos.Users.UpdateUserProfile(ctx, employer.ID, employer.Name, "010-88886666",
		"星云科技是一家专注于智能招聘与推荐技术的公司。", ""); err != nil {
		return err
	}

	n, err := repos.Jobs.CountJobs(ctx)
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
			if _, err := repos.Jobs.CreateJob(ctx, employer.ID, j.title, j.company, j.city, j.desc); err != nil {
				return err
			}
		}
		slog.Info("seeded demo jobs", "jobs", len(seedJobs), "password", "demo1234")
	}

	return seedExtras(ctx, repos, admin.ID)
}

func seedExtras(ctx context.Context, repos repository.Repositories, adminID int64) error {
	news, err := repos.Content.ListNews(ctx, "", 1)
	if err != nil {
		return err
	}
	if len(news) == 0 {
		items := []struct{ title, category, content string }{
			{"2027 届秋招求职时间线与准备建议", "职场资讯", "秋招通常从 8 月持续到 11 月。建议提前梳理项目经历、准备简历，并针对目标岗位复习数据结构、数据库与项目细节。"},
			{"面试中如何讲清楚推荐系统项目", "热点资讯", "回答项目经历时可按“业务目标—数据与特征—召回/排序方案—离线与在线指标—效果与反思”的结构展开，突出你负责的部分与量化结果。"},
		}
		for _, n := range items {
			if _, err := repos.Content.CreateNews(ctx, n.title, n.category, n.content, adminID); err != nil {
				return err
			}
		}
	}

	fairs, err := repos.Content.ListJobFairs(ctx)
	if err != nil {
		return err
	}
	if len(fairs) == 0 {
		items := []struct{ title, city, venue, date, desc string }{
			{"河北工业大学 2027 届秋季双选会", "天津", "北辰校区大学生活动中心", "2026-11-15", "面向 2027 届毕业生的综合类招聘会，覆盖互联网、智能制造、金融等行业。"},
			{"京津冀信息技术专场招聘会", "北京", "国家会议中心", "2026-12-20", "聚焦软件开发、数据分析、人工智能等岗位的专场招聘活动。"},
		}
		for _, f := range items {
			if _, err := repos.Content.CreateJobFair(ctx, f.title, f.city, f.venue, f.date, f.desc); err != nil {
				return err
			}
		}
	}

	parts, err := repos.Content.ListPartTimeJobs(ctx)
	if err != nil {
		return err
	}
	if len(parts) == 0 {
		items := []struct{ title, company, city, salary, desc string }{
			{"校园招聘会兼职助理", "星云科技", "天津", "150 元/天", "协助校园招聘会现场引导、简历收集与签到统计，周末两天。"},
			{"前端页面切图兼职", "星云科技", "远程", "200 元/天", "根据设计稿完成 React + Ant Design 页面开发，按周结算。"},
		}
		for _, p := range items {
			if _, err := repos.Content.CreatePartTimeJob(ctx, p.title, p.company, p.city, p.salary, p.desc); err != nil {
				return err
			}
		}
	}
	return nil
}
