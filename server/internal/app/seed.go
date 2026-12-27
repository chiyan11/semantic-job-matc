package app

import (
	"context"
	"time"

	"golang.org/x/crypto/bcrypt"

	"semantic-job-matc/server/internal/model"
	"semantic-job-matc/server/internal/repository"
)

// SeedDemo writes demo accounts, sample jobs, news, job fairs and part-time jobs
// when the database is empty. It is idempotent.
func (a *App) SeedDemo(ctx context.Context) error {
	return a.store.SeedIfEmpty(ctx, seedDemo)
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
	createUser := func(email, name, role string) (model.User, error) {
		return repos.Users.CreateUser(ctx, email, string(hash), name, role)
	}

	employer, err := createUser("employer@demo.local", "星云科技", string(model.RoleEmployer))
	if err != nil {
		return err
	}
	seeker, err := createUser("seeker@demo.local", "求职者小林", string(model.RoleSeeker))
	if err != nil {
		return err
	}
	admin, err := createUser("admin@demo.local", "平台管理员", string(model.RoleAdmin))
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

	return seedExtras(ctx, repos, admin.ID)
}

func seedExtras(ctx context.Context, repos repository.Repositories, adminID int64) error {
	news := []struct{ title, category, content string }{
		{"2027 届秋招求职时间线与准备建议", "职场资讯", "秋招通常从 8 月持续到 11 月。建议提前梳理项目经历、准备简历，并针对目标岗位复习数据结构、数据库与项目细节。"},
		{"面试中如何讲清楚推荐系统项目", "热点资讯", "回答项目经历时可按“业务目标—数据与特征—召回/排序方案—离线与在线指标—效果与反思”的结构展开，突出你负责的部分与量化结果。"},
	}
	for _, n := range news {
		if _, err := repos.Content.CreateNews(ctx, n.title, n.category, n.content, adminID); err != nil {
			return err
		}
	}
	now := time.Now()
	fairs := []struct{ title, city, venue, date, desc string }{
		{"校园综合双选会（演示）", "天津", "北辰校区大学生活动中心", now.AddDate(0, 0, 7).Format(time.DateOnly), "面向应届毕业生的综合类招聘会，覆盖互联网、智能制造、金融等行业。"},
		{"京津冀信息技术专场招聘会（演示）", "北京", "国家会议中心", now.AddDate(0, 0, 14).Format(time.DateOnly), "聚焦软件开发、数据分析、人工智能等岗位的专场招聘活动。"},
	}
	for _, f := range fairs {
		if _, err := repos.Content.CreateJobFair(ctx, f.title, f.city, f.venue, f.date, f.desc); err != nil {
			return err
		}
	}
	parts := []struct{ title, company, city, salary, desc string }{
		{"校园招聘会兼职助理", "星云科技", "天津", "150 元/天", "协助校园招聘会现场引导、简历收集与签到统计，周末两天。"},
		{"前端页面切图兼职", "星云科技", "远程", "200 元/天", "根据设计稿完成 React + Ant Design 页面开发，按周结算。"},
	}
	for _, p := range parts {
		if _, err := repos.Content.CreatePartTimeJob(ctx, p.title, p.company, p.city, p.salary, p.desc); err != nil {
			return err
		}
	}
	return nil
}
