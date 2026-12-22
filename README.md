# semantic-job-matc

基于智能推荐的在线求职招聘系统 —— 实时语义职位推荐（求职者侧）

> 本 README 依据《2026 秋〈软件设计与编程实践〉实验指导书》中“参考题目 3：基于智能推荐的在线求职招聘系统的设计与实现”与“人工智能功能 6：实时语义职位推荐（求职者侧）”编写。项目已实现可运行的完整全栈功能（Go + Gin 后端、React 18 前端、PostgreSQL 16 + pgvector 数据库），并完成本地环境安装与端到端验证。

**核心要点速览**

- **选题**：实验指导书“参考题目 3”+“人工智能功能 6（实时语义职位推荐，求职者侧）”。
- **架构**：B/S 前后端分离，浏览器 SPA → Go REST API → PostgreSQL 16 + pgvector；生产构建时前端产物通过 `go:embed` 内嵌进 Go 二进制。
- **核心技术栈**：Go 1.27 + Gin + pgx/v5 + pgvector-go + PostgreSQL 16.4 + pgvector 0.8.0 + React 18 + Vite 5 + Ant Design 5 + React Router 6 + TanStack Query 5 + TypeScript。
- **当前状态**：业务模块、语义推荐、后台管理、Swagger 文档、审计日志、限流、安全响应头、单元/集成测试、ESLint/Prettier/Vitest、CI 工作流与单二进制部署均已实现；默认使用本地哈希向量占位，真实语义推荐需配置 Embedding API。

## 项目用途

本项目为《软件设计与编程实践》课程项目，面向个人求职者与招聘企业提供在线求职招聘服务，并重点实现面向求职者侧的**实时语义职位推荐**：将简历文本与职位描述映射到同一语义向量空间，实现超越关键词匹配的职位推荐，解决诸如“做过推荐系统”与“熟悉协同过滤、Embedding 召回”之间因缺乏字面重合而漏推的问题。

系统涉及三类使用者：个人求职者、招聘企业、后台管理员。按实验指导书“参考题目 3”的基本要求，当前实现情况如下：

| 模块 | 规划功能 | 当前实现 |
| --- | --- | --- |
| 个人求职 | 个人应聘信息统计、个人基本资料维护、浏览单位信息、求职意向维护、职位查询、发送求职意向、管理收到的招聘意向 | 注册登录、资料完善、简历文本与附件（.txt/.md/.pdf）解析、职位查询、语义推荐、收藏职位、发送/查看求职意向、个人统计 |
| 企业招聘 | 单位招聘信息统计、单位基本信息维护、浏览求职人员信息、招聘职位管理、快速发布职位、人才查询、人才收藏、发送招聘意向、管理收到的求职意向 | 注册登录、企业资料维护、发布职位、人才查询与收藏、查看收到的求职意向、企业统计（“发送招聘意向”暂未单独实现） |
| 就业指南 | 发布职场资讯和热点资讯 | 资讯列表与分类筛选；管理员发布、删除资讯 |
| 招聘会 | 发布各地的招聘会信息 | 招聘会列表；管理员发布、删除招聘会 |
| 后台管理 | 管理注册的单位或个人资料；添加、修改、删除职场资讯、招聘会和兼职信息 | 平台统计、用户列表与停用、审计日志、重建职位向量索引；资讯 / 招聘会 / 兼职信息管理 |

**人工智能功能（功能 6：实时语义职位推荐，求职者侧）**

- 面向对象：个人求职者（服务于“职位查询”场景）。
- 核心思路：将简历文本与职位描述映射到同一语义向量空间，按语义相似度为求职者推荐职位。
- 实现方式：`POST /api/recommend` 接收 `resumeText` 与 `topK`，调用 Embedding 提供方生成查询向量，在 `job_embeddings` 表中按 `pgvector` 余弦距离 `<=>` 召回 Top-K 职位并返回相似度分数；发布职位时同步生成向量，管理员可通过 `POST /api/admin/reindex` 重建全部向量。
- Embedding 提供方：支持 `hash`（默认，本地确定性哈希向量，离线开发/测试占位，**不是真实语义模型**）与 `openai_compatible`（调用 OpenAI 兼容的 `/embeddings` 接口）。

## 技术栈与实施优先级

```
浏览器（React 18 + Vite + Ant Design + React Router + TanStack Query）
        │  HTTP/JSON（JWT 鉴权；开发期 Vite 代理 /api → 127.0.0.1:18080；
        │  生产期由 Go 内嵌 web/dist 直接托管，SPA 路由回退 index.html）
        ▼
Go 后端（Gin + pgx/v5 + pgvector-go + JWT/bcrypt/RBAC + slog + 限流/安全头 + Swagger）
        │  SQL
        ▼
PostgreSQL 16.4 + pgvector 0.8.0（业务数据 + 职位向量，localhost:5432/jobmatc）
        │
        └── Embedding 提供方（默认 hash；可配置 openai_compatible API）
```

### 技术栈总览

| 类别 | 组件 / 选型 | 作用 | 必要性 | 当前状态 |
| --- | --- | --- | --- | --- |
| 后端基础 | Go 1.27 + Gin | HTTP API、路由分组、参数绑定与中间件 | 核心 | 已落地 |
| 前端基础 | React 18 + Vite 5 | SPA 开发与构建 | 核心 | 已落地 |
| UI 组件 | Ant Design 5 | 表格、表单、弹窗、上传等组件 | 核心 | 已落地 |
| 前端路由 | React Router 6 | 页面路由与布局 | 核心 | 已落地 |
| 服务端状态 | TanStack Query 5 | 接口数据缓存与失效刷新 | 核心 | 已落地 |
| 数据库与向量 | PostgreSQL 16.4 + pgvector 0.8.0 | 业务数据存储与向量相似度检索 | 核心 | 已落地（便携版 + 源码编译扩展） |
| 数据访问 | `pgx/v5` + `pgvector-go` | 连接池、参数化 SQL、`vector` 字段读写与 `<=>` 查询 | 必须 | 已落地 |
| AI / 语义推荐 | Embedding 接口 + Go `net/http` | 简历与职位文本向量化 | 必须 | 已实现接口；默认 hash 占位，真实 API 待配置 |
| | HNSW 索引 + `model_version` + 重建索引接口 | 余弦距离 Top-K 召回，换模型可重算 | 推荐 | 已落地 |
| 认证与授权 | `golang-jwt/jwt/v5` + `bcrypt` + Gin RBAC 中间件 | 登录态签发校验、密码哈希、三类角色权限隔离、账号停用 | 必须 | 已落地 |
| 配置管理 | `godotenv` + `os.Getenv` + `.env.example` | 注入数据库、JWT、Embedding 等配置并防泄漏 | 必须 | 已落地 |
| 数据库迁移 | `goose-db`（v3.29.0）+ SQL 迁移文件 | 启用 `vector` 扩展、建表、建 HNSW 索引、扩展业务表 | 必须 | 已落地（`00001_init.sql`、`00002_features.sql`） |
| | 种子数据 | 演示数据一键初始化 | 推荐 | 已落地（启动时 `SEED_DEMO=true` 自动写入） |
| API 文档 | `swaggo/swag` + `gin-swagger` | 接口文档与答辩展示 | 推荐 | 已落地（`/swagger/index.html`，25 个路径） |
| 日志与监控 | `log/slog` + 请求 ID、访问日志、panic 恢复 | 排障与请求追踪 | 必须 | 已落地 |
| | `/healthz` 健康检查 + 审计日志 | 部署探活、后台操作留痕 | 推荐 | 已落地（`audit_logs` 表 + 管理端查询） |
| 错误处理 | 统一响应 `{code,message,data}` + 全局恢复 + `validator/v10` 中文消息 | 统一返回、不泄漏堆栈和 SQL | 必须 | 已落地 |
| | Axios 拦截器 + TanStack Query 错误态 + React Error Boundary | 统一错误提示与兜底 | 必须 | 已落地 |
| 测试 | Go `testing` + `httptest` + 接口集成测试 | 核心逻辑与主流程回归 | 必须 | 已落地（`embed`、`resume` 单测 + `app` 集成测试） |
| | 前端 `Vitest` + React Testing Library | 工具函数/组件测试 | 推荐 | 已落地（Vitest 工具函数测试） |
| 部署与运维 | 多阶段 `Dockerfile` + `docker-compose.yml` | 容器化部署 | 推荐 | 已提供文件，因本机 Docker/WSL 受限未实际运行验证 |
| | 前端产物 `go:embed` 进二进制 | 单进程部署 | 必须 | 已落地（`/` 直接访问完整前端） |
| | 优雅停机 + `pgxpool` 连接池 | 稳定退出、控制并发连接 | 推荐 | 已落地 |
| 前端状态与表单 | `Axios` 实例 + 拦截器 | 统一 baseURL、token 注入、错误归一化 | 必须 | 已落地 |
| | React Context 管理登录态 | 跨组件状态共享 | 推荐 | 已落地（未引入 Zustand） |
| | Ant Design `Form` + 校验规则 | 登录、发布职位、资讯、招聘会、兼职等表单 | 必须 | 已落地 |
| | TypeScript 严格模式 | 类型安全 | 推荐 | 已落地 |
| | `ECharts` + 富文本编辑器 + `dayjs` | 统计图表、富文本资讯 | 推荐 | 未做（统计使用 AntD Statistic） |
| 安全防护 | CORS 白名单 + 参数化查询 + 输入校验 | 限制来源、防 SQL 注入 | 必须 | 已落地 |
| | 安全响应头 + 登录/推荐接口限流 + 上传大小/类型限制 + 审计日志 | 安全加固 | 推荐 | 已落地 |
| | 登录态策略（Bearer + localStorage） | 身份认证 | 必须 | 已落地（生产建议改用 HttpOnly Cookie） |
| CI/CD | GitHub Actions（后端测试 + lint；前端 lint/test/build） | 自动验证 | 推荐 | 已提供 `.github/workflows/ci.yml`（本地未运行） |
| 脚手架与代码规范 | `golangci-lint` + `gofmt` | 后端代码质量 | 推荐 | 已安装并通过（0 issues） |
| | `ESLint` + `Prettier` | 前端代码风格统一 | 推荐 | 已落地（0 errors） |
| | `Air` 热重载 | 开发效率 | 推荐 | 已提供 `server/.air.toml` |
| | 迁移脚本 + `.env.example` + `.gitignore` + Git 仓库 | 团队协作规范 | 推荐 | 已落地 |

### 必须完成项（验收底线）

| 领域 | 必须完成内容 | 状态 |
| --- | --- | --- |
| 数据访问与语义推荐 | `pgx/v5` + `pgvector-go`；Embedding 接入；pgvector 余弦距离 Top-K 查询 | 已完成（Embedding 默认为占位 hash，真实模型待配置） |
| 认证与授权 | JWT 签发与校验、bcrypt 密码哈希、三类角色 RBAC 中间件、前端 401 处理 | 已完成 |
| 配置管理 | 环境变量加载、`.env.example` + `.gitignore`、Vite 代理 | 已完成 |
| 数据库迁移 | `goose-db` 管理 `vector` 扩展、业务表与 HNSW 索引 | 已完成 |
| 接口与错误处理 | 统一响应结构/错误码；错误中间件 + validator；Axios 拦截器 + Query 错误态 + Error Boundary | 已完成 |
| 日志与安全 | slog 访问日志 + 请求 ID + panic 恢复；CORS 白名单；参数化查询 + 输入校验；Bearer 鉴权 | 已完成 |
| 前端必备 | Axios 实例；Ant Design Form 与校验规则 | 已完成 |
| 测试与部署 | Go 单测与接口集成测试；前端产物 `go:embed` 单二进制部署 | 已完成 |

### 推荐项（非强制，按时间补齐）

| 推荐项 | 作用 | 状态 |
| --- | --- | --- |
| Swagger/OpenAPI（`swaggo/swag` + `gin-swagger`） | 接口文档与报告素材 | 已完成 |
| 种子数据 | 演示数据一键初始化 | 已完成（含用户、职位、资讯、招聘会、兼职） |
| `golangci-lint` + `gofmt`、`ESLint` + `Prettier` | 代码风格统一 | 已完成 |
| `/healthz` 健康检查 | 部署探活 | 已完成 |
| HNSW 索引 + `model_version` + 重建索引接口 | 更换模型可重算向量 | 已完成 |
| 关键操作审计日志 | 操作留痕 | 已完成（管理端可查看） |
| TypeScript 严格模式 | 类型安全 | 已完成 |
| 限流、安全响应头、上传限制 | 安全加固 | 已完成（未引入 DOMPurify） |
| `Vitest` + React Testing Library | 前端测试 | 已完成基础测试（工具函数） |
| GitHub Actions CI | 自动验证 | 已提供工作流文件 |
| `go:embed` 单二进制部署 | 生产部署 | 已完成 |
| `Air` 热重载配置 | 开发效率 | 已提供配置 |
| `Dockerfile` + `docker-compose.yml` | 容器化部署 | 已提供文件，未在本机验证 |
| `ECharts` + 富文本编辑器 + `dayjs` | 统计图、富文本资讯 | 未做（统计用 AntD Statistic） |
| `Zustand` | 客户端状态管理 | 未用（React Context 替代） |
| `lefthook`、`Makefile` | 提交钩子与构建入口 | 未用（`scripts/*.sh` 替代 Makefile） |

### 最小可交付组合

Go + Gin + `pgx/v5` + `pgvector-go` + PostgreSQL 16.4 + pgvector 0.8.0 + Embedding 接口 + JWT/bcrypt/RBAC + 环境变量配置 + goose-db 迁移 + 统一响应/错误处理 + Axios + Ant Design + React Router + TanStack Query + `go:embed` 单二进制。真实语义推荐只需在 `.env` 配置可用的 Embedding API 并重建索引。

## 目录结构与扩展点

### 后端分层（`server/`）

```
server/
├── cmd/server/main.go              # 极薄入口：加载配置 → app.New → 种子数据 → 启动 HTTP + 优雅停机
├── internal/
│   ├── app/                        # 应用装配层
│   │   ├── app.go                  #   依赖组装：store → embedder → services → middleware → router
│   │   ├── modules.go              #   RouteModule 接口与 buildModules() 模块注册表（后端扩展点）
│   │   ├── seed.go                 #   演示数据种子与向量补齐
│   │   └── app_test.go             #   接口集成测试（TEST_DATABASE_URL）
│   ├── config/config.go            # 环境变量配置
│   ├── model/model.go              # 领域模型（User / Job / Intent / News / Stats ...）
│   ├── repository/                 # 数据访问抽象层
│   │   ├── repository.go           #   仓储接口 + ErrNotFound / ErrConflict + Repositories 聚合
│   │   └── postgres/               #   pgx + pgvector 实现（store.go / jobs.go / content.go）
│   ├── service/                    # 业务服务层（依赖仓储接口，不依赖 gin/pgx）
│   │   ├── services.go             #   Services 聚合
│   │   ├── auth.go / job.go / intent.go / content.go / favorite.go / admin.go
│   │   └── errors.go               #   service 哨兵错误与 ValidationError
│   ├── handler/                    # HTTP 处理层（每个模块实现 Name + RegisterRoutes）
│   │   ├── common.go               #   统一响应 Envelope、错误映射、审计辅助
│   │   ├── auth.go / jobs.go / intents.go / content.go / favorites.go / admin.go / health.go
│   ├── middleware/middleware.go    # 安全响应头、访问日志、CORS、JWT 鉴权、角色校验、限流
│   ├── security/token.go           # JWT TokenManager（签发/解析）
│   ├── embed/embed.go              # Embedding 接口 + 提供方注册表（ProviderFactory）
│   ├── resume/resume.go            # 简历附件解析（txt/md/pdf）
│   └── webui/embed.go              # go:embed 前端产物 + SPA 回退
├── migrations/                     # goose SQL 迁移（00001_init.sql、00002_features.sql）
├── docs/                           # swag 生成的 Swagger 文档
└── .air.toml                       # 热重载配置
```

### 前端分层（`web/src/`）

```
web/src/
├── main.tsx                        # 入口：ConfigProvider / QueryClient / Router / AuthProvider / ErrorBoundary
├── app/
│   ├── App.tsx                     # 布局、菜单与路由渲染（菜单由路由元数据自动生成）
│   └── routes.tsx                  # appRoutes 路由注册表（前端扩展点）
├── shared/
│   ├── api/http.ts                 # Axios 实例、拦截器、token/user 存储、ApiEnvelope
│   ├── api/types.ts                # 领域类型与 roleLabel
│   ├── auth/AuthContext.tsx        # 登录态 Context
│   ├── components/ErrorBoundary.tsx
│   └── utils.ts / utils.test.ts
├── features/                       # 按业务功能划分，每个功能自带 api.ts + 页面
│   ├── auth/ (api.ts, LoginPage.tsx)
│   ├── jobs/ (api.ts, JobsPage.tsx)
│   ├── recommend/ (api.ts, RecommendPage.tsx)
│   ├── intents/ (api.ts, IntentsPage.tsx)
│   ├── favorites/ (api.ts)
│   ├── profile/ (api.ts, ProfilePage.tsx)
│   ├── news/ (api.ts, NewsPage.tsx)
│   ├── job-fairs/ (api.ts, JobFairsPage.tsx)
│   ├── talents/ (api.ts, TalentsPage.tsx)
│   └── admin/ (api.ts, AdminPage.tsx)
└── test/setup.ts
```

### 扩展点指南

**新增后端业务模块（以“兼职信息”类模块为例）**

1. 数据库：在 `server/migrations/` 新增迁移文件（只增不改），执行 `./scripts/migrate.sh`。
2. 模型与仓储：在 `internal/model` 增加实体；在 `internal/repository/repository.go` 增加接口方法，并在 `internal/repository/postgres/` 实现（用 `mapErr` 映射 `ErrNotFound` / `ErrConflict`）。
3. 服务：在 `internal/service/` 新增服务并挂到 `Services` 聚合（`services.go`）。
4. 处理器：在 `internal/handler/` 新建文件，定义 `XxxHandler`，实现 `Name() string` 与 `RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager)`，并补充 Swagger 注释。
5. 注册：在 `internal/app/modules.go` 的 `buildModules` 列表追加该 handler；在 `internal/app/seed.go` 按需补充种子数据。
6. 文档与测试：执行 `cd server && swag init -g cmd/server/main.go -o docs --parseInternal` 更新 Swagger，并在 `internal/app/app_test.go` 增加接口测试。

**新增 Embedding 提供方**

实现 `embed.Embedder` 接口（`Embed` / `ModelVersion` / `Dim`），在 `init()` 中调用 `embed.RegisterProvider("my-provider", factory)`，然后在 `.env` 设置 `EMBEDDING_PROVIDER=my-provider`。无需修改 `New()` 或任何业务代码。

**新增前端页面**

1. 在 `web/src/features/<name>/` 新建 `api.ts`（复用 `shared/api/http.ts` 的 `http` / `unwrap`）和页面组件。
2. 在 `web/src/app/routes.tsx` 的 `appRoutes` 追加一条路由（`path`、`label`、`element`，可选 `roles` / `auth` / `showInMenu`）。
3. 菜单与路由会自动生成；管理员/企业专属入口由 `roles` 控制。若新增公共类型，放到 `web/src/shared/api/types.ts`。

**替换基础设施**

- 仓储：service 只依赖 `repository` 接口，可在不改业务逻辑的前提下替换为其他数据库/缓存实现。
- 审计：`service.AuditService.Record` 是统一埋点入口，可改为异步队列或外部日志系统。
- 认证：令牌逻辑集中在 `internal/security/token.go` 与 `middleware.AuthRequired`，可平滑切换 Cookie 方案。
- 前端请求：`shared/api/http.ts` 统一处理 baseURL、token 注入与 401；接口按功能拆分到各 `features/*/api.ts`。

## 功能与页面

前端页面（按功能分布在 `web/src/features/*/`，路由注册表见 `web/src/app/routes.tsx`）：

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/` | 职位查询 | 关键词搜索、发布职位（企业/管理员）、收藏职位、发送求职意向（求职者） |
| `/recommend` | 语义推荐 | 输入简历文本或一键填入个人简历，调用 `/api/recommend` 展示 Top-K 职位与相似度 |
| `/intents` | 求职意向 | 求职者查看自己的意向；企业查看收到的意向；管理员查看全部 |
| `/news` | 就业指南 | 按“职场资讯 / 热点资讯”筛选；管理员发布、删除 |
| `/job-fairs` | 招聘会 | 招聘会与兼职信息列表；管理员发布、删除 |
| `/talents` | 人才查询 | 企业/管理员按关键词检索求职者、收藏人才 |
| `/profile` | 个人中心 | 资料完善、简历文本编辑与附件上传解析（.txt/.md/.pdf）、我的统计、我的收藏 |
| `/admin` | 后台管理 | 平台统计、用户停用、重建向量索引、审计日志 |
| `/login` | 登录 / 注册 | 求职者与企业注册、登录；演示账号提示 |

后端接口（Swagger 文档：`http://localhost:18080/swagger/index.html`）：

- 系统：`GET /healthz`
- 认证与资料：`POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`、`PUT /api/auth/me`、`POST /api/auth/resume/upload`
- 职位：`GET /api/jobs`、`GET /api/jobs/:id`、`POST /api/jobs`
- 语义推荐：`POST /api/recommend`
- 求职意向：`POST /api/jobs/:id/intents`、`GET /api/intents`
- 就业指南：`GET /api/news`、`GET /api/news/:id`、`POST /api/news`、`DELETE /api/news/:id`
- 招聘会 / 兼职：`GET|POST /api/job-fairs`、`DELETE /api/job-fairs/:id`、`GET|POST /api/part-time-jobs`、`DELETE /api/part-time-jobs/:id`
- 人才 / 收藏：`GET /api/talents`、`GET|POST /api/favorites`、`DELETE /api/favorites/:type/:id`
- 统计与后台：`GET /api/stats/me`、`GET /api/admin/stats`、`GET /api/admin/users`、`PUT /api/admin/users/:id/disabled`、`GET /api/admin/audit-logs`、`POST /api/admin/reindex`

统一响应结构：`{"code":0,"message":"ok","data":...}`；错误时 `code` 非 0、`message` 为中文说明。`/api/*` 未命中返回 JSON 404，其余未知路径回退前端 `index.html`（SPA 路由）。

## 安装步骤

### 1. 运行环境（当前机器已安装）

| 依赖项 | 版本 / 位置 | 说明 |
| --- | --- | --- |
| Go | go1.27.5 windows/amd64（GOROOT `D:\go`） | 后端编译与运行 |
| Node.js / npm | v22.23.4 / 10.9.9 | 前端依赖、构建、lint 与测试（本机同时装有 pnpm 12.15.0） |
| PostgreSQL | 16.4 便携版，`C:\Users\李响\.local\pg16\pgsql` | 数据目录 `C:\Users\李响\.local\pg16\data`，本地 `localhost:5432`，数据库 `jobmatc`（测试库 `jobmatc_test`），用户 `postgres`（trust 认证） |
| pgvector | 0.8.0（`vector.dll` + `vector.control` + `vector--0.8.0.sql`） | 由源码用 MSYS2 gcc 编译后放入 PG 安装目录（Docker/WSL 在当前环境被策略禁用，改用此方案） |
| 迁移工具 | `goose-db` v3.29.0（`C:\Users\李响\go\bin\goose-db.exe`） | 注意：`~/.local/bin/goose` 是另一个同名 AI CLI，迁移请用 `goose-db` |
| Go 工具 | `golangci-lint` 2.16.0、`air` 1.68.0、`swag`、`sqlc` 1.31.1、`staticcheck`、`dlv`、`gopls` | 位于 `C:\Users\李响\go\bin` |

### 2. 启动数据库

```bash
# 在项目根目录（Git Bash）
./scripts/db-start.sh
# 停止
./scripts/db-stop.sh
```

数据库为便携版、未注册为 Windows 服务，重启电脑后需重新执行 `./scripts/db-start.sh`。

### 3. 执行数据库迁移

```bash
./scripts/migrate.sh
# 等价于：
# goose-db -dir server/migrations postgres "postgres://postgres@localhost:5432/jobmatc?sslmode=disable" up
```

迁移 `00001_init.sql` 创建 `vector` 扩展、`users`、`jobs`、`job_embeddings`（`vector(256)` + HNSW 余弦索引）、`job_intents`；`00002_features.sql` 增加用户资料字段、`news`、`job_fairs`、`part_time_jobs`、`favorites`、`audit_logs` 表。

### 4. 后端依赖与运行

```bash
cd server
go mod download
go run ./cmd/server
# 或构建二进制：
go build -o bin/server.exe ./cmd/server && ./bin/server.exe
```

首次启动且 `SEED_DEMO=true` 时会自动创建 3 个演示账号、6 条示例职位、2 条资讯、2 场招聘会、2 条兼职，并为缺少向量的职位生成向量。

### 5. 前端依赖与运行

```bash
cd web
npm install
npm run dev          # 开发模式：http://localhost:5173
npm run lint         # ESLint
npm run test         # Vitest
npm run build        # 构建到 web/dist
```

构建前端并同步到 Go 内嵌目录（更新单二进制页面）：

```bash
./scripts/build-web.sh
cd server && go build -o bin/server.exe ./cmd/server
```

> 若 `npm install` 报代理连接被拒绝，说明本机 npm 配置了失效代理（`npm config get proxy` 曾为 `http://127.0.0.1:7897`），可改用环境中的可用代理并指定镜像源：
> `npm install --proxy "$HTTP_PROXY" --https-proxy "$HTTP_PROXY" --registry https://registry.npmmirror.com`

### 6. 运行测试

```bash
# 后端单元测试 + 接口集成测试（需要 jobmatc_test 库并已迁移）
cd server
TEST_DATABASE_URL="postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable" go test ./...
golangci-lint run ./...

# 前端
cd web && npm run lint && npm run test && npm run build
```

创建并迁移测试库（一次即可）：

```bash
psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE jobmatc_test;"
goose-db -dir server/migrations postgres "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable" up
```

### 7. Docker Compose（可选，未在本机验证）

项目根目录提供 `Dockerfile` 与 `docker-compose.yml`（`pgvector/pgvector:pg16` + 应用容器，入口脚本自动执行 goose 迁移）。在支持 Docker 的机器上：

```bash
docker compose up --build
```

当前机器因 WSL 被安全策略禁止，Docker 守护进程无法启动，此方式未实际验证。

## 运行方式

1. **数据库**：`./scripts/db-start.sh`（监听 `localhost:5432`）。
2. **后端**（Go / Gin）：

   ```bash
   cd server && ./bin/server.exe
   # 或：go run ./cmd/server
   ```

   - 后端地址：`http://localhost:18080`（`SERVER_PORT` 可改；本机 8080/8081 被 `llama` 进程占用，故使用 18080）。
   - 单二进制内嵌前端：`http://localhost:18080/`（已通过 `go:embed` 托管 `web/dist`，无需启动 Vite）。
   - 健康检查：`GET http://localhost:18080/healthz`。
   - Swagger UI：`http://localhost:18080/swagger/index.html`。

3. **前端开发模式**（可选）：

   ```bash
   cd web && npm run dev
   ```

   前端地址：`http://localhost:5173`；Vite 将 `/api`、`/healthz` 代理到 `http://localhost:18080`。

4. **演示账号**（密码均为 `demo1234`）：
   - 求职者：`seeker@demo.local`
   - 招聘企业：`employer@demo.local`
   - 管理员：`admin@demo.local`

## 使用示例

### 页面流程

1. 打开 `http://localhost:18080/`（或开发地址 `http://localhost:5173`），在“职位查询”页浏览/搜索职位。
2. 用 `seeker@demo.local` 登录：
   - 在“个人中心”完善资料、编辑简历文本或上传 `.txt/.md/.pdf` 简历附件自动解析；
   - 在“语义推荐”页点击“使用我的简历”或输入简历文本，点击“开始语义推荐”，查看带相似度分数的 Top-K 职位；
   - 在“职位查询”页收藏职位、发送求职意向；在“求职意向”页查看记录；在“个人中心”查看收藏与统计。
3. 用 `employer@demo.local` 登录：发布职位（同步生成向量）、在“人才查询”检索并收藏求职者、在“求职意向”查看收到的意向。
4. 用 `admin@demo.local` 登录：进入“后台管理”查看平台统计、停用用户、重建向量索引、查看审计日志；在“就业指南”“招聘会”页面发布或删除资讯、招聘会与兼职信息。

### 接口示例

```bash
# 健康检查
curl http://localhost:18080/healthz

# 登录获取 token
TOKEN=$(curl -s -X POST http://localhost:18080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"seeker@demo.local","password":"demo1234"}' | python -c "import sys,json;print(json.load(sys.stdin)['data']['token'])")

# 更新资料 / 保存简历文本
curl -s -X PUT http://localhost:18080/api/auth/me \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"name":"求职者小林","phone":"13800000000","bio":"关注推荐系统","resumeText":"做过推荐系统，熟悉协同过滤与Embedding召回"}'

# 上传简历附件并解析（.txt/.md/.pdf，最大 5MB）
curl -s -X POST http://localhost:18080/api/auth/resume/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@resume.txt"

# 语义职位推荐
curl -s -X POST http://localhost:18080/api/recommend \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"resumeText":"做过推荐系统，熟悉协同过滤和Embedding召回","topK":3}'

# 职位列表 / 搜索
curl "http://localhost:18080/api/jobs?q=Go&limit=10"

# 收藏职位 / 查看收藏
curl -s -X POST http://localhost:18080/api/favorites \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"targetType":"job","targetId":1}'
curl "http://localhost:18080/api/favorites?type=job" -H "Authorization: Bearer $TOKEN"

# 就业指南 / 招聘会 / 兼职（公开查询）
curl "http://localhost:18080/api/news?category=职场资讯"
curl http://localhost:18080/api/job-fairs
curl http://localhost:18080/api/part-time-jobs

# 企业发布职位（需 employer 或 admin 令牌）
curl -s -X POST http://localhost:18080/api/jobs \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EMPLOYER_TOKEN" \
  -d '{"title":"向量检索工程师","company":"星云科技","city":"北京","description":"负责向量数据库与语义召回系统开发，熟悉 pgvector、HNSW 索引和 Go 后端开发。"}'

# 求职者发送求职意向 / 查看意向
curl -s -X POST http://localhost:18080/api/jobs/1/intents \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"message":"我有推荐系统项目经验，希望应聘"}'
curl http://localhost:18080/api/intents -H "Authorization: Bearer $TOKEN"

# 企业人才查询与收藏
curl "http://localhost:18080/api/talents?q=推荐" -H "Authorization: Bearer $EMPLOYER_TOKEN"
curl -s -X POST http://localhost:18080/api/favorites \
  -H "Content-Type: application/json" -H "Authorization: Bearer $EMPLOYER_TOKEN" \
  -d '{"targetType":"talent","targetId":2}'

# 管理员：统计、用户管理、审计日志、重建索引
curl http://localhost:18080/api/admin/stats -H "Authorization: Bearer $ADMIN_TOKEN"
curl http://localhost:18080/api/admin/users -H "Authorization: Bearer $ADMIN_TOKEN"
curl "http://localhost:18080/api/admin/audit-logs?limit=20" -H "Authorization: Bearer $ADMIN_TOKEN"
curl -s -X POST http://localhost:18080/api/admin/reindex -H "Authorization: Bearer $ADMIN_TOKEN"
```

## 关键配置说明

配置文件：项目根目录 `.env`（模板见 `.env.example`，已被 `.gitignore` 排除）。后端从当前目录的 `.env`、`../.env`、`../../.env` 依次尝试加载。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SERVER_PORT` | `18080` | 后端监听端口 |
| `DATABASE_URL` | `postgres://postgres@localhost:5432/jobmatc?sslmode=disable` | PostgreSQL 连接串 |
| `JWT_SECRET` | `dev-secret-change-me`（本地 `.env` 为 `local-dev-secret-please-change`） | JWT 签名密钥，生产必须更换 |
| `JWT_EXPIRE_HOURS` | `24` | 令牌有效期（小时） |
| `EMBEDDING_PROVIDER` | `hash` | `hash`（本地占位）或 `openai_compatible`（真实 Embedding API） |
| `EMBEDDING_MODEL` | `hash-v1` | 模型名；也作为 `job_embeddings.model_version` 写入数据库 |
| `EMBEDDING_DIM` | `256` | 向量维度，必须与数据库 `vector(256)` 一致 |
| `EMBEDDING_API_BASE` | 空 | `openai_compatible` 时的接口基地址（如 `https://api.example.com/v1`） |
| `EMBEDDING_API_KEY` | 空 | Embedding 服务 API Key |
| `CORS_ALLOW_ORIGINS` | `http://localhost:5173` | 允许的前端来源，逗号分隔（使用单二进制 18080 访问时可按需加入 `http://localhost:18080`） |
| `SEED_DEMO` | `true` | 首次启动时自动写入演示账号与示例数据 |

前端配置：`web/vite.config.ts` 中 `server.proxy` 将 `/api` 与 `/healthz` 代理到 `http://localhost:18080`；生产构建由 Go 内嵌静态文件托管，前端以相对路径 `/api/...` 发起请求。

安全提示：`.env` 中的数据库密码、JWT 密钥、Embedding API Key 不要提交到仓库。

## 常见问题

**Q1：执行 `goose` 命令报错或进入 AI 对话？**

本机 `~/.local/bin/goose` 是另一个同名 CLI；数据库迁移工具是 `goose-db`（v3.29.0）。请使用 `./scripts/migrate.sh` 或 `goose-db -dir migrations postgres "$DATABASE_URL" up`。

**Q2：启动或迁移时报 `type "vector" does not exist`？**

确认连接的是已安装 pgvector 的 PostgreSQL 16 实例（本机为 `localhost:5432/jobmatc`），并已执行迁移中的 `CREATE EXTENSION IF NOT EXISTS vector;`。可用 `psql -h localhost -U postgres -d jobmatc -c "SELECT extversion FROM pg_extension WHERE extname='vector';"` 验证（应返回 `0.8.0`）。

**Q3：Docker Desktop 启动失败 / 无法使用 Docker Compose？**

当前机器 WSL 被安全策略禁止、Docker 守护进程无法启动，因此改用 `C:\Users\李响\.local\pg16` 下的便携 PostgreSQL 16 + 本地编译的 pgvector。`Dockerfile` 与 `docker-compose.yml` 已提供但未在本机验证；在支持 Docker 的机器上可直接 `docker compose up --build`。

**Q4：`npm install` 报代理连接被拒绝（10061）？**

本机 npm 用户配置了失效代理 `http://127.0.0.1:7897`。安装时显式传入可用代理与镜像源即可：
`npm install --proxy "$HTTP_PROXY" --https-proxy "$HTTP_PROXY" --registry https://registry.npmmirror.com`。

**Q5：后端启动失败，提示端口被占用？**

本机 8080/8081 被 `llama` 进程占用，项目默认使用 18080。如需修改端口，同时调整 `.env` 的 `SERVER_PORT` 与 `web/vite.config.ts` 的代理目标。

**Q6：推荐结果语义效果不明显，只命中部分关键词？**

默认 `EMBEDDING_PROVIDER=hash` 是本地哈希向量占位，只能做字面/字片重叠匹配，不是真正语义模型。请配置 `EMBEDDING_PROVIDER=openai_compatible`、`EMBEDDING_API_BASE`、`EMBEDDING_MODEL`、`EMBEDDING_API_KEY`，并确保返回维度等于 `EMBEDDING_DIM`（默认 256；若模型维度不同需同步修改迁移中的 `vector(256)` 并重建索引）。

**Q7：新发布的职位在推荐里搜不到？**

发布职位时会同步生成向量；若 Embedding 调用失败，查看后端日志并调用管理员接口 `POST /api/admin/reindex` 重建。另外推荐查询只匹配当前 `EMBEDDING_MODEL` 对应的 `model_version`，更换模型后需重新索引。

**Q8：修改前端后访问 18080 页面没变化？**

18080 提供的是内嵌到二进制的 `web/dist`。需重新执行 `./scripts/build-web.sh` 并重新 `go build` 后端；开发调试请使用 `http://localhost:5173`（Vite 热更新）。

**Q9：重启电脑后接口连不上数据库？**

便携版 PostgreSQL 未注册为系统服务，需重新执行 `./scripts/db-start.sh` 启动（监听 `localhost:5432`）。

## 已知限制

- **Embedding 效果**：默认 `hash` 提供方是确定性哈希向量占位，仅保证离线可运行与流程验证；真实语义召回效果依赖所配置的 Embedding 模型，尚未进行 Recall@K / MRR 等评测。数据库向量列固定为 `vector(256)`，更换为其他维度模型需要修改迁移并重建索引。
- **业务细节**：企业侧“发送招聘意向”未单独提供入口（企业可浏览、收藏人才并查看收到的求职意向）；“个人应聘信息统计 / 单位招聘信息统计”以个人中心与后台统计卡片形式简化实现；未实现短信/邮箱验证码、找回密码与分页组件。
- **数据库部署方式**：当前 PostgreSQL 16.4 为 EDB 便携版（`C:\Users\李响\.local\pg16`），未注册为 Windows 服务，需脚本启动；pgvector 0.8.0 由源码经 MSYS2 gcc 编译（含 `pg_strtof` / `pg_popcount64` 适配并关闭运行时伪重定位），属于本机在 Docker 不可用情况下的替代方案，未在其它机器验证；生产/协作环境建议改用 `pgvector/pgvector:pg16` 镜像。
- **容器与 CI**：`Dockerfile`、`docker-compose.yml` 与 `.github/workflows/ci.yml` 已编写，但本机 Docker/WSL 受限、且未在 GitHub 上实际运行，尚未经过真实流水线验证。
- **前端工程**：未引入 ECharts、富文本编辑器与 Zustand（分别使用 AntD Statistic、纯文本、React Context 替代）；前端测试仅覆盖工具函数，未做组件级/E2E 测试；未实现前端路由守卫，未登录访问受限页面由页面内提示与接口 401 处理。
- **安全与认证**：令牌存储在 `localStorage`，开发环境使用默认 JWT 密钥与数据库 trust 认证，仅适用于本机演示；限流为单进程内存实现，多实例部署需换用共享存储；生产需更换密钥、启用 HTTPS 与更严格的认证/鉴权策略。
- **性能与规模**：未进行并发与性能测试；当前示例数据量很小，HNSW 索引已创建但大规模检索效果未验证；简历附件解析支持 `.txt`、`.md`、`.pdf`（扫描件/加密 PDF 无法提取文字）。
