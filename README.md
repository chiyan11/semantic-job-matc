# semantic-job-matc

> 基于智能推荐的在线求职招聘系统 —— 实时语义职位推荐（求职者侧）

本项目是《软件设计与编程实践》课程项目，对应实验指导书“参考题目 3：基于智能推荐的在线求职招聘系统的设计与实现”与“人工智能功能 6：实时语义职位推荐（求职者侧）”。

**2026-12-29 · 平台与业务更新**　单位公开详情、职位编辑和开闭、企业邀请、双向收发箱及状态处理已通过本地接口测试。求职偏好依赖迁移 00004，默认私有，启用的企业仅可查看求职者主动公开的偏好；个人中心可维护/清除偏好，企业的人才页与「收藏的人才」两处展示公开偏好，重复邀请返回 40900 时刷新邀请记录与个人统计且不自动重发。见[业务接口与示例](docs/business.md)、[真实模型对照实验](docs/embedding-evaluation.md)和[平台验收记录](docs/platform-acceptance.md)。D 最终交付三角色验收（81 项检查、26 张截图）见 [docs/test-report.md](docs/test-report.md) 第 10 节。

## 0.4.0 候选版基线

**一句话介绍**：这是一个浏览器直接使用的招聘网站，求职者可以维护简历、搜索职位并发送求职意向；企业可以发布职位、查看人才；管理员可以管理平台内容与用户。项目的核心亮点是“语义职位推荐”——不是只匹配关键词，而是理解“做过推荐系统”和“熟悉协同过滤、Embedding 召回”说的是同一类经历。

**当前为本地联调候选版。** 后台资料编辑、账号恢复、内容编辑、职位维护、单位与职位详情、双向收发箱及求职偏好展示均已接入页面。Windows 解压版与 Compose 验收见[平台验收记录](docs/platform-acceptance.md)。默认 `hash` 只能验证检索链路。第 6 项已用本机 Qwen 完成合成样本的异词对照实验。

全组先读 [AGENTS.md](AGENTS.md) 与 [任务看板和答辩安排](docs/team.md)。后端交接见 [数据库、权限与接口示例](docs/platform.md)，运行 Windows 发布包见 [部署与验收](docs/release.md)。**旧库先按顺序迁移到 00004，跨越 00003 的旧会话需重新登录。**

---

## 阅读指引（不同角色先看哪里）

| 如果你是…… | 建议重点阅读 | 说明 |
| --- | --- | --- |
| 第一次接触项目 / 负责答辩与文档 | 项目简介、核心功能、启动及使用方法 | 先跑起来看页面，再理解功能清单 |
| 前端成员 | 目录结构说明、启动及使用方法、配置说明 | 页面在 `web/src/features/`，路由在 `web/src/app/routes.tsx` |
| 后端 / 部署成员 | 目录结构说明、环境依赖与安装步骤、配置说明、常见问题 | 后端在 `server/`，启动前先确保数据库和迁移就绪 |
| 测试 / 产品 / 非技术成员 | 核心功能、启动及使用方法、常见问题 | 使用演示账号按流程体验即可，无需写代码 |
| 需要了解四人分工与交接 | [成员与角色一览](分工详细.md#12-成员与角色一览) · [任务看板](docs/team.md#任务看板) | 按姓名查职责和任务编号，再按编号查进度与验收依据 |

> 本文命令按独立终端编写，脚本从仓库根目录用 Git Bash 运行。PowerShell 打包命令为 `pwsh -File scripts/release.ps1`，本轮实测范围见看板。

---

## 项目简介

### 解决什么问题

传统招聘网站的“职位查询”主要靠关键词匹配。求职者写“做过推荐系统”，职位要求写“熟悉协同过滤、Embedding 召回”，字面上没有重合，系统就会漏掉这个职位。

本项目的做法是：把**简历文本**和**职位描述**都交给 Embedding 模型转换成同一空间里的“语义向量”，再在数据库中计算向量之间的相似度（余弦距离），把最相近的职位排在前面推荐给求职者。这就是实验指导书里的“人工智能功能 6”。

### 系统形态与角色

- **形态**：B/S 网页应用（浏览器/服务器），不需要安装客户端；前端页面已经打包进后端程序，启动后端后浏览器直接访问即可。
- **求职者**：注册登录、维护资料与简历（可上传附件）、搜索职位、收藏职位、获取语义推荐、发送并查看求职意向。
- **招聘企业**：注册登录、维护企业资料、发布职位、查询并收藏人才、从本单位开放职位向人才发送面试邀请、查看收到的求职意向。
- **管理员**：查看平台统计、停用用户、查看审计日志、重建职位向量索引、发布/删除资讯、招聘会与兼职信息。

### 用到的技术（通俗版）

| 名词 | 在本项目里是什么 | 通俗理解 |
| --- | --- | --- |
| React + Ant Design | 前端页面 | 用户在浏览器里看到和点击的界面 |
| Go + Gin | 后端服务 | 接收页面请求、处理业务逻辑、读写数据库的“后台程序” |
| PostgreSQL 16 | 数据库 | 存放用户、职位、资讯、意向等数据 |
| pgvector | PostgreSQL 的向量扩展 | 让数据库能存“语义向量”并按相似度排序 |
| Embedding | 文本向量化模型/服务 | 把一段文字变成一串数字（向量），意思越近数字越像 |
| JWT | 登录令牌 | 登录成功后发给浏览器的“通行证”，后续请求带着它证明身份 |

---

## 核心功能

| 模块 | 能做什么 | 使用角色 | 对应页面 |
| --- | --- | --- | --- |
| 账号与资料 | 注册/登录、角色权限、修改姓名/电话/简介、编辑简历文本、上传并解析简历附件（`.txt` / `.md` / `.pdf`，最大 5MB） | 求职者、企业 | `/login`、`/profile` |
| 职位查询与发布 | 按关键词搜索职位、查看详情；企业/管理员发布职位（自动生成向量）；求职者收藏职位 | 全部 | `/` |
| **实时语义职位推荐（功能 6）** | 输入简历文本或一键使用个人简历，返回 Top-K 最相近职位及相似度百分比；管理员可一键重建全部职位向量索引 | 求职者（管理员重建） | `/recommend`、`/admin` |
| 求职意向 | 求职者向职位发送求职意向并查看记录；企业查看收到的意向；管理员查看全部 | 全部 | `/intents` |
| 就业指南 | 按“职场资讯 / 热点资讯”分类浏览；管理员发布、编辑、删除资讯 | 全部（管理员管理） | `/news` |
| 招聘会与兼职 | 浏览各地招聘会与兼职信息（过去场次标注“已结束”）；管理员发布、编辑、删除 | 全部（管理员管理） | `/job-fairs` |
| 人才查询与收藏 | 企业/管理员按姓名、简介、简历内容检索求职者并收藏人才；企业可从本单位开放中的职位向人才发送带附言的面试邀请（同一职位对同一求职者仅可邀请一次） | 企业（邀请）、管理员 | `/talents` |
| 个人中心 | 维护资料与简历、查看个人统计和收藏。求职者可保存或清除求职偏好，并决定是否向认证企业公开 | 求职者、企业 | `/profile` |
| 后台管理 | 平台统计卡片、用户列表与停用/恢复、编辑用户基本资料、审计日志、重建向量索引 | 管理员 | `/admin` |
| 工程配套 | Swagger 接口文档、健康检查、限流、安全响应头、审计日志、单元/集成测试、Docker 与 CI 配置 | 开发/测试 | `/swagger/index.html`、`/healthz` |

> 企业邀请已接入人才查询页：点“邀请”后只能选择本单位状态为开放中的职位，附言选填且最多 500 字，发送成功后刷新邀请记录与个人统计；没有开放职位时弹窗会提示先去发布或重开职位。管理员编辑个人或单位资料、恢复账号、修改两类资讯及招聘会和兼职已接入页面：后台管理页可编辑姓名/电话/简介（三项整体替换）、停用或恢复账号，就业指南与招聘会页可编辑资讯、招聘会与兼职；每次变更后刷新列表、统计与审计日志。接口示例见 [平台契约](docs/platform.md) 与 [业务接口与示例](docs/business.md)。

---

## 目录结构说明

```text
semantic-job-matc/
├── README.md                  # 本文件：面向全体成员的使用说明
├── 分工详细.md                # 四人团队角色分工、交接与协作流程
├── .env.example               # 环境变量模板（复制为 .env 使用）
├── .env                       # 本地实际配置（已被 .gitignore 忽略，不要提交）
├── Dockerfile                 # 容器化构建文件（可选，需 Docker 环境）
├── docker-compose.yml         # 一键启动 PostgreSQL + 应用（可选）
├── .github/workflows/ci.yml   # GitHub Actions 自动检查配置
├── scripts/                   # 常用一键脚本
│   ├── db-start.sh            #   启动本地 PostgreSQL 16
│   ├── db-stop.sh             #   停止本地 PostgreSQL 16
│   ├── migrate.sh             #   执行数据库迁移
│   └── build-web.sh           #   构建前端并同步到后端内嵌目录
├── server/                    # 后端（Go + Gin + pgx + pgvector）
│   ├── cmd/server/main.go     #   程序入口（启动 HTTP、优雅停机）
│   ├── internal/
│   │   ├── app/               #   依赖装配、模块注册（modules.go）、演示数据（seed.go）
│   │   ├── config/            #   环境变量读取
│   │   ├── model/             #   数据模型定义
│   │   ├── repository/        #   数据访问接口；postgres/ 为 PostgreSQL 实现
│   │   ├── service/           #   业务逻辑（认证、职位与推荐、意向、内容、收藏、后台、审计）
│   │   ├── handler/           #   HTTP 接口处理（按模块拆分，含 Swagger 注释）
│   │   ├── middleware/        #   登录与停用校验、角色、限流、安全头、访问日志、CORS
│   │   ├── security/          #   JWT 令牌签发与解析
│   │   ├── embed/             #   Embedding 提供方（hash / openai_compatible，可扩展）
│   │   ├── resume/            #   简历附件解析（txt / md / pdf）
│   │   └── webui/             #   内嵌前端产物（dist）与 SPA 回退
│   ├── migrations/            #   00001 核心表、00002 功能表、00003 平台权限及招聘状态、00004 求职偏好
│   ├── docs/                  #   自动生成的 Swagger 文档
│   └── .air.toml              #   后端热重载配置（可选）
└── web/                       # 前端（React 18 + Vite + Ant Design + TypeScript）
    ├── src/
    │   ├── main.tsx           #   前端入口
    │   ├── app/               #   App.tsx（布局/菜单）、routes.tsx（路由注册表）
    │   ├── shared/            #   公共能力：Axios 请求、类型、登录态、错误边界、工具函数
    │   └── features/          #   按功能划分的页面与接口封装
    │       ├── auth/          #     登录/注册
    │       ├── jobs/          #     职位查询与发布
    │       ├── recommend/     #     语义推荐
    │       ├── intents/       #     求职意向
    │       ├── favorites/     #     收藏（接口）
    │       ├── profile/       #     个人中心
    │       ├── news/          #     就业指南
    │       ├── job-fairs/     #     招聘会与兼职
    │       ├── talents/       #     人才查询、收藏与公开求职偏好展示（TalentPreferenceDisplay）
    │       └── admin/         #     后台管理
    ├── package.json           #   前端依赖与脚本
    ├── vite.config.ts         #   开发端口 5173 与接口代理配置
    └── eslint.config.js       #   代码规范配置
```

**“我想改某个东西，去哪里找？”**

| 想做的事 | 去哪里 |
| --- | --- |
| 改某个页面的文字或交互 | `web/src/features/<模块>/XxxPage.tsx` |
| 新增一个页面/菜单 | 在 `web/src/features/` 新建目录，再到 `web/src/app/routes.tsx` 增加一条路由 |
| 改接口地址或请求封装 | 各 `web/src/features/<模块>/api.ts`；公共拦截器在 `web/src/shared/api/http.ts` |
| 新增或修改后端接口 | `server/internal/handler/`（接口层）→ `server/internal/service/`（业务）→ `server/internal/repository/`（数据） |
| 新增后端模块 | 写迁移 SQL、仓储、服务、handler 后，在 `server/internal/app/modules.go` 的 `buildModules()` 追加一行 |
| 改数据库表结构 | 在 `server/migrations/` 新增迁移文件（只增不改），执行 `./scripts/migrate.sh` |
| 改环境变量或默认值 | `.env`、`.env.example`、`server/internal/config/config.go` |
| 新增 Embedding 模型/服务商 | 在 `server/internal/embed/` 实现 `Embedder` 并用 `RegisterProvider` 注册 |
| 改演示数据 | `server/internal/app/seed.go` |
| 改接口文档 | 更新 handler 上的注释后执行 `cd server && swag init -g cmd/server/main.go -o docs --parseInternal` |

---

## 环境依赖与安装步骤

### 1. 环境依赖

| 依赖 | 版本 / 要求 | 用途 | 当前机器情况 |
| --- | --- | --- | --- |
| Go | 按 server/go.mod 使用 1.27.5 | 编译、运行后端 | Windows 验证使用 go1.27.5 |
| Node.js + npm | CI / Docker 使用 Node 22 | 安装前端依赖、开发与构建 | Windows 打包使用 Node 24.16.0 / npm 11.18.0 |
| PostgreSQL 16 + pgvector | 16.x + pgvector 0.8.x | 存储业务数据与职位向量 | 已安装便携版，位于 `%USERPROFILE%\.local\pg16` |
| 数据库迁移工具 | `goose-db`（v3.29.0） | 执行 `server/migrations` 下的 SQL | 已安装（`%USERPROFILE%\go\bin\goose-db.exe`） |
| Git Bash 或终端 | — | 执行脚本与命令 | 已具备 |
| Embedding 服务（可选） | OpenAI 兼容的 `/embeddings` 接口 | 真实语义向量 | 未配置，默认使用离线占位 `hash` |
| Docker（可选） | Docker Desktop + Compose | 容器化运行数据库与应用 | 本机已用 Docker Desktop 4.103.0 + Compose 完成独立项目空卷冷启动（db/app 双 healthy），三角色接口回归 63 项 0 失败 |
| 开发辅助（可选） | `golangci-lint`、`air`、`swag`、`sqlc` | 代码检查、热重载、文档生成 | 已安装 |

> 已有环境仍需检查迁移和配置。运行发布包不需要本地编译工具。

### 2. 安装步骤（从零开始）

**第 1 步：获取代码**

```bash
git clone 【你的仓库地址】
cd semantic-job-matc
```

**第 2 步：准备配置文件**

首次使用执行 `test -f .env || cp .env.example .env`，核对 DATABASE_URL。保留已有配置。使用 Compose 时先设置 POSTGRES_PASSWORD 和独立的 JWT_SECRET。

**第 3 步：准备并启动数据库**

- 本机（已配置好便携版 PostgreSQL 16 + pgvector）：

  ```bash
  bash scripts/db-start.sh     # 启动数据库，监听 localhost:5432
  ```

- 换到新机器时，可选任一方式：
  - 在 Docker 引擎可用的环境执行 `docker compose up -d db`，镜像为 `pgvector/pgvector:pg16`，数据库名 `jobmatc`、用户 `postgres`，密码取自 POSTGRES_PASSWORD。仅起数据库时本机迁移和应用也要配置匹配的凭据。
  - 或自行安装 PostgreSQL 16 并启用 pgvector 扩展，创建数据库 `jobmatc` 与测试库 `jobmatc_test`，把连接串写入 `.env` 的 `DATABASE_URL`。

**第 4 步：执行数据库迁移**

```bash
bash scripts/migrate.sh
```

迁移会自动创建 `vector` 扩展、用户表、职位表、职位向量表、求职意向表，以及资讯、招聘会、兼职、收藏、审计日志等表。

> 注意：迁移工具是 `goose-db`，不是 `goose`（本机的 `goose` 是另一个同名 AI 工具，直接输入 `goose` 会进入对话界面）。

**第 5 步：安装后端依赖**

```bash
cd server
go mod download
```

**第 6 步：安装前端依赖**

```bash
cd web
npm install
```

如果 `npm install` 报“连接被拒绝（10061）”，说明本机 npm 配了失效代理，可改用下面的命令（使用环境变量里的可用代理和国内镜像源）：

```bash
npm install --proxy "$HTTP_PROXY" --https-proxy "$HTTP_PROXY" --registry https://registry.npmmirror.com
```

**第 7 步（可选）：准备测试数据库**

运行后端接口集成测试需要测试库 `jobmatc_test`（与开发库 `jobmatc` 分开，避免污染演示数据）：

```bash
psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE jobmatc_test;"
goose-db -dir server/migrations postgres "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable" up
```

**第 8 步：构建前端并内嵌到后端（修改前端后需要）**

```bash
bash scripts/build-web.sh
cd server
go build -o bin/server.exe ./cmd/server
```

---

## 启动及使用方法

### Windows 一键启动

完成首次环境配置后，双击仓库根目录的 **[一键启动.cmd](一键启动.cmd)**。脚本会检查本机 PostgreSQL，使用 `goose-db` 补齐缺少的迁移，依次启动 Go 后端和 Vite 前端。前端代理能访问后端健康检查后，默认浏览器会打开 [开发首页](http://localhost:5173/)。

- 首次使用前，按上文安装 Go、Node.js、`goose-db` 和 PostgreSQL 16 + pgvector，创建本地开发库，配置 `.env`，在 `web` 下运行一次 `npm ci`。脚本使用 Windows 自带的 PowerShell，无需 Git Bash。
- 默认使用 `%USERPROFILE%\.local\pg16` 下的便携数据库，可通过 `PGROOT`、`PGDATA`、`PGLOG` 指定位置。仅接受本机开发库，后端和前端端口分别为 `18080` 和 `5173`。
- 可以重复双击。已就绪的服务会保留，数据库即使已启动也会检查迁移。端口被其他程序占用或迁移失败时，窗口会保留错误信息。前后端日志位于 `tmp/dev/`。
- 关闭启动窗口后服务仍在后台运行。拉取后端代码后，若需运行新版本，请先停止旧后端再双击。只想启动服务时，可在项目根目录执行 `.\一键启动.cmd -NoBrowser`。
- Windows 使用 GoLand「服务」时，首次准备数据库或升级迁移先在仓库根目录执行 `.\一键启动.cmd -DatabaseOnly`。它不占用 18080 或 5173。以后可在本机 `.env` 中设置 `LOCAL_POSTGRES_AUTOSTART=true`，从 GoLand 运行后端时自动启动已初始化的便携 PostgreSQL，已有监听则复用。此选项默认关闭，仅限本机开发，详见[启动条件和排查步骤](docs/release.md)。再运行 npm dev 启动前端。配置值可加单、双引号，行尾注释前留空格。带变量替换或转义的值请通过进程环境变量提供。

### 方式一：最简体验（推荐第一次使用）

适合只想看页面、做演示或写文档的成员：

```bash
# 1. 确保数据库已启动（重启电脑后需要执行一次）
bash scripts/db-start.sh

# 2. 启动后端（内置前端页面）
cd server
./bin/server.exe
# 或者：go run ./cmd/server
```

启动后访问：

| 地址 | 用途 |
| --- | --- |
| http://localhost:18080/ | 系统主页（已内嵌前端页面） |
| http://localhost:18080/swagger/index.html | Swagger 接口文档（可在线调试接口） |
| http://localhost:18080/healthz | 健康检查（返回 `db: up` 表示服务与数据库正常） |

开发模式、SEED_DEMO=true 且数据库为空时，首次启动会创建 3 个演示账号、6 条示例职位、2 条资讯、2 场招聘会、2 条兼职信息。之后启动不会覆盖资料或重新插入已删除内容。

### 方式二：开发模式（前后端分离，改代码即时生效）

适合前端/后端开发成员，需要打开三个终端：

```bash
# 终端 1：数据库（已启动可跳过）
./scripts/db-start.sh

# 终端 2：后端
cd server && go run ./cmd/server

# 终端 3：前端开发服务器（支持热更新）
cd web && npm run dev
```

开发模式访问 http://localhost:5173 ，Vite 会把 `/api` 和 `/healthz` 自动转发到 `http://localhost:18080`。

> 后端默认使用 **18080**。如需改端口，请同时修改 `.env` 的 `SERVER_PORT` 和 `web/vite.config.ts` 中的代理地址。

### 演示账号

| 角色 | 邮箱 | 密码 | 能做什么 |
| --- | --- | --- | --- |
| 求职者 | `seeker@demo.local` | `demo1234` | 维护简历、语义推荐、收藏职位、发送求职意向 |
| 招聘企业 | `employer@demo.local` | `demo1234` | 发布职位、查询/收藏人才、查看收到的意向 |
| 管理员 | `admin@demo.local` | `demo1234` | 后台统计、用户停用、审计日志、重建索引、发布资讯/招聘会/兼职 |

### 按角色的体验流程

**求职者**

1. 打开首页 → 右上角“登录 / 注册” → 用 `seeker@demo.local` 登录。
2. 进入“个人中心”：完善资料，粘贴简历文本，或上传 `.txt / .md / .pdf` 简历附件自动解析，点击“保存资料”。
3. 进入“语义推荐”：点击“使用我的简历”或直接输入“做过推荐系统，熟悉协同过滤、Embedding 召回”，点击“开始语义推荐”，查看带相似度百分比的推荐职位。
4. 回到“职位查询”：搜索职位、收藏职位、发送求职意向；在“求职意向”和“个人中心”查看记录与统计。
5. 在“就业指南”“招聘会”浏览资讯、招聘会与兼职信息。

**招聘企业**

1. 用 `employer@demo.local` 登录。
2. 在“职位查询”点击“发布职位”，填写职位信息并提交（系统会自动为新职位生成向量）。
3. 在“人才查询”按关键词检索求职者并收藏；点某位人才的“邀请”，选择本单位开放中的职位并（可选）填写附言后发送；在“求职意向”查看收到的意向。

**管理员**

1. 用 `admin@demo.local` 登录。
2. 进入“后台管理”：查看平台统计；在用户列表查看账号状态，对求职者/企业点“编辑资料”修改姓名、电话、简介，点“停用”或“恢复”切换账号状态；查看审计日志；点击“重建职位向量索引”。
3. 在“就业指南”“招聘会”页面发布、编辑或删除资讯、招聘会与兼职信息（编辑时表单会带出原有内容，保存后列表自动刷新）。

### 常用开发与检查命令

```bash
# 后端测试（含接口集成测试，需要 jobmatc_test 库）
cd server
TEST_DATABASE_URL="postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable" go test ./...
golangci-lint run ./...

# 前端检查
cd web
npm run lint     # 代码规范检查
npm run test     # 单元测试（Vitest）
npm run build    # 生产构建（输出到 web/dist）

# 更新内嵌前端到后端二进制
./scripts/build-web.sh
cd server && go build -o bin/server.exe ./cmd/server
```

### 停止服务

- 后端 / 前端开发服务器：在对应终端按 `Ctrl + C`；
- 数据库：在项目根目录执行 `./scripts/db-stop.sh`。

---

## 配置说明

后端优先使用进程环境变量，按当前、上级、上两级目录顺序只加载第一份存在的 `.env`，模板见 `.env.example`。迁移脚本使用进程变量或仓库根目录的配置。

| 配置项 | 默认值 | 作用 | 什么时候需要修改 |
| --- | --- | --- | --- |
| `APP_ENV` | `development` | 运行模式 | `production` 关闭 Swagger，要求禁用演示数据并设置至少 32 字节的随机 JWT 密钥 |
| `SERVER_HOST` | `127.0.0.1` | 本机监听地址 | 容器内为 0.0.0.0，宿主机仅映射回环地址 |
| `SERVER_PORT` | `18080` | 后端监听端口 | 端口冲突时修改，同时改前端代理地址 |
| `POSTGRES_PASSWORD` | 空 | Compose 数据库口令 | Compose 启动之前设置，已有数据卷需使用原口令 |
| `DATABASE_URL` | `postgres://postgres@localhost:5432/jobmatc?sslmode=disable` | PostgreSQL 连接串 | 数据库地址/账号/库名不同时修改 |
| `JWT_SECRET` | 模板仅供本地开发 | 登录令牌签名密钥 | 不共享真实值，轮换后重新登录 |
| `JWT_EXPIRE_HOURS` | `24` | 登录令牌有效小时数 | 需要调整登录时长时修改 |
| `EMBEDDING_PROVIDER` | `hash` | 向量化方式：`hash` 为离线占位，`openai_compatible` 为真实模型服务 | 需要真实语义推荐时改为 `openai_compatible` |
| `EMBEDDING_MODEL` | `hash-v1` | 模型名称，同时写入数据库 `model_version` 字段 | 切换模型时修改；修改后需重建索引 |
| `EMBEDDING_DIM` | `256` | 向量维度，必须与数据库 `vector(256)` 一致 | 更换模型且维度不同时需同时修改数据库迁移 |
| `EMBEDDING_API_BASE` | 空 | 真实 Embedding 服务的接口地址（如 `https://api.example.com/v1`） | 使用 `openai_compatible` 时必填 |
| `EMBEDDING_API_KEY` | 空 | 模型凭据 | 按服务要求设置，远程 API 使用 HTTPS，不要提交到仓库 |
| `CORS_ALLOW_ORIGINS` | `http://localhost:5173` | 允许跨域访问的前端来源（逗号分隔） | 用 5173 开发时保持默认；通过 18080 访问一般无需跨域；部署到域名后改成实际域名 |
| `SEED_DEMO` | 本机开发默认 `true` | 仅空库播种 | 正式环境必须为 `false`，已有演示账号不会自动删除 |

**前端配置**在 `web/vite.config.ts`，开发端口为 `5173`，代理 `/api`、`/healthz` 到 `http://localhost:18080`。普通构建输出到 `web/dist`，运行 `bash scripts/build-web.sh` 直接重新生成 `server/internal/webui/dist`，重新编译后端并重启后生效。

**切换到真实 Embedding 模型（可选）**：

1. 在 `.env` 中设置 `EMBEDDING_PROVIDER=openai_compatible`、`EMBEDDING_API_BASE`、`EMBEDDING_MODEL`、`EMBEDDING_API_KEY`；
2. 确认模型输出维度等于 `EMBEDDING_DIM`（当前数据库固定为 256；若模型维度不同，需要新增迁移修改 `job_embeddings.embedding` 的维度）；
3. 重启后端，用管理员账号调用“后台管理 → 重建职位向量索引”（或接口 `POST /api/admin/reindex`）；
4. 重新在“语义推荐”页测试效果。

**安全提醒**：`.env` 里的数据库密码、JWT 密钥、Embedding API Key 不要提交到 Git；仓库已通过 `.gitignore` 忽略 `.env`。

---

## 常见问题

**Q1：我是非技术成员，怎么最快看到系统？**
确认数据库已启动（`./scripts/db-start.sh`），在 `server` 目录运行 `./bin/server.exe`，浏览器打开 `http://localhost:18080/`，用上面的演示账号登录即可。不用安装 Node.js，也不用启动前端开发服务器。

**Q2：打开页面后提示网络错误或数据加载失败？**
按顺序检查：① 数据库是否已启动（`./scripts/db-start.sh`）；② 后端是否在运行（访问 `http://localhost:18080/healthz` 应返回 `db: up`）；③ 如果用的是 5173 开发地址，确认后端在 18080 且 `web/vite.config.ts` 代理地址没被改过。

**Q3：重启电脑后所有接口都连不上数据库？**
本机 PostgreSQL 是便携版，没有注册为 Windows 服务。每次重启电脑后请在项目根目录执行 `./scripts/db-start.sh`。

**Q4：输入 `goose` 后进入了 AI 对话，或者提示命令不认识？**
本机 `goose` 是另一个同名 AI 工具，数据库迁移请用 `goose-db`，或者直接运行 `./scripts/migrate.sh`。

**Q5：`npm install` 报 `ECONNREFUSED 127.0.0.1:7897` / 10061？**
本机 npm 配置了失效代理。安装时显式指定可用代理和镜像源：
`npm install --proxy "$HTTP_PROXY" --https-proxy "$HTTP_PROXY" --registry https://registry.npmmirror.com`

**Q6：为什么推荐结果看起来只是匹配了相同词语，没有“语义”效果？**
默认 `EMBEDDING_PROVIDER=hash` 是离线占位方案（把文字做哈希得到向量），只用于保证不联网也能跑通流程和演示，不代表真实语义模型。配置真实的 `openai_compatible` Embedding 服务并重建索引后，才会有真正的语义召回效果。

**Q7：企业发布了新职位，但语义推荐里搜不到？**
先查 `GET /api/jobs/mine`。只有开放且发布者启用的职位可被推荐。若 `indexed=false`，本次职位已经保存，但缺少当前模型的向量。检查模型名称、256 维输出和服务可用性后，重新提交完整职位编辑表单或由管理员重建索引。关键词查询不依赖向量。切换模型后也要重建。

**Q8：改了前端代码，刷新 18080 页面却没有变化？**
18080 提供的是内嵌到后端程序里的前端构建产物。开发调试请用 `http://localhost:5173`（自动热更新）；如果要更新 18080 页面，执行 `./scripts/build-web.sh` 后重新 `go build` 并重启后端。

**Q9：Docker Desktop 启动失败，`docker compose` 不能用？**
先执行 `docker version` 确认引擎可访问，再用 `docker compose config --quiet` 检查配置。若便携版已占用 5432，可在启动 Compose 的终端设置 `$env:POSTGRES_HOST_PORT='15432'`。容器启动步骤见[发布说明](docs/release.md)。

**Q10：上传简历附件失败？**
仅支持 `.txt`、`.md`、`.pdf`，大小不超过 5MB，文本文件需为 UTF-8 编码；扫描版/加密 PDF 提取不到文字会提示失败，可以改为直接粘贴简历文本。

**Q11：端口被占用启动失败？**
检查 18080 是否已被其他程序监听。如有冲突，修改 `.env` 的 `SERVER_PORT`，并同步修改 `web/vite.config.ts` 中的代理目标。

**Q12：忘记演示账号或演示数据被改乱了怎么办？**
请新建独立的空演示库，核对连接后迁移，再以开发模式和 SEED_DEMO=true 启动。不要清空已有数据。测试只使用 `jobmatc_test`。

**已知限制（简要）**

- 默认 Embedding 为离线占位，界面会显示「hash 占位联调」警告；真实模型 `Qwen3-Embedding-0.6B-q4-c25a394-256`（256 维、K=3）已完成 B 评测与 D 独立复验，语义 Recall@3/MRR@3 均为 1.00、关键词 0.25，仅限 7 条合成职位的小样本，不代表线上效果。
- 便携版 PostgreSQL 与本地编译的 pgvector 仅在本机验证；其他机器建议使用 `pgvector/pgvector:pg16` 镜像或按官方方式安装。
- PR #4、#7、#8、#9、#10、#11、#12、#13、#14、#15、#16、#17 已合并至 `main` `a8e82a5`（含 C 的求职偏好接口/个人表单、邀请统计与 40900 冲突刷新，及 D 的旧轮回归与交付材料）。D 最终交付 PR #19 已在 `a8e82a5` 上补齐企业人才页与收藏人才的偏好展示、邀请 409 刷新，并完成内嵌产物重建、三角色真栈验收（81 项检查、26 张截图、0 失败）与文档/PPT 更新，已合并至 `main`（`08dd3b2`）；详见 [docs/test-report.md](docs/test-report.md) 第 10 节、[docs/rehearsal-record.md](docs/rehearsal-record.md)、[docs/test-evidence.md](docs/test-evidence.md)。D 本机另于 2026-12-29 通过官方渠道安装 WSL 3.0.5 与 Docker Desktop 4.103.0，在独立项目 `jobmatc-d-coldstart` 空卷执行 `docker compose up -d --build --wait`（db/app 双 healthy），`/healthz` 返回 `db=up`、首页可访问，三角色接口回归 63 项 0 失败，O-1 关闭；详见 [docs/test-report.md](docs/test-report.md) 第 10.5 节。
- 职位管理、单位与职位详情、双向收发箱、推荐跳转与求职偏好全链路已合入。招聘会页面以城市标签展示不同城市、按日期降序并标注已结束，暂未提供按城市筛选控件（O-5）。求职偏好提供 `GET/PUT/DELETE /api/auth/me/preference`，个人中心可保存/清除，企业人才页与收藏人才仅对启用的企业展示公开偏好（城市留空显示「不限」），私有、清除或管理员访问均不显示。
- 前端共 19 个测试文件、71 条 Vitest 用例（较上一轮新增 25 条，其中 `TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条），覆盖公共层与全部页面；后端常规构建 34 个顶层测试、8 个含测试包全部 `ok`、0 跳过。
- [新版发布验收](docs/platform-acceptance.md)与[讲稿、现场彩排表](docs/platform-defense.md)按合入 PR #19、#20 后的主分支核验。
