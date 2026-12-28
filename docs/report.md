# 实验报告与答辩材料（D03 整理稿）

> 版本补充见[平台验收记录](platform-acceptance.md)。当前候选版要求迁移至 00004。复现实验时按[发布说明](release.md)准备数据库。下文保留原报告基线和各成员当时的实测范围。

整理：毛兆乾（D，文档与交付负责人） · 2026-12-28 · 依据仓库 `main` `25b5148`（PR #9、#10 合入后）与 D 的 PR #4、PR #7、PR #8；合入后全量回归记录见 [test-report.md](test-report.md) 第 5 节

本文是 D03 的交付总稿：把需求规格、设计规格、实现说明、测试结论、实际贡献与答辩材料汇总到一处，细节以各专项文档为准——平台与接口契约见 [platform.md](platform.md)，业务接口与示例见 [business.md](business.md)，真实模型评测见 [embedding-evaluation.md](embedding-evaluation.md)，发布与验收见 [release.md](release.md)，看板与答辩安排见 [team.md](team.md)，测试明细见 [test-report.md](test-report.md)，使用说明见 [README.md](../README.md)。文中命令、路径、端口均为本机实测值；未验证的项在各节显式标注，不写成已完成。

## 1. 需求规格

### 1.1 项目背景与目标

面向课程实验指导书“参考题目 3：基于智能推荐的在线求职招聘系统”与“人工智能功能 6：实时语义职位推荐（求职者侧）”，实现一个浏览器直接使用的招聘网站：求职者维护简历、搜索与收藏职位、发送求职意向并获得语义推荐；企业发布与维护职位、检索并收藏人才、向人才发邀请并处理收到的申请；管理员维护资讯、招聘会与兼职等内容并管理系统用户与审计。核心亮点是语义推荐：不是只匹配关键词，而是理解“做过推荐系统”和“熟悉协同过滤、Embedding 召回”描述的是同一类经历。

### 1.2 角色与用例

| 角色     | 主要用例                                                                                                                                                                                                                                            | 对应页面                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 求职者   | 注册/登录；维护姓名、电话、简介与简历文本，上传并解析 `.txt/.md/.pdf` 简历附件（≤5MB）；关键词搜索职位、查看详情、收藏职位；输入简历或一键用个人简历获得 Top-K 语义推荐（含相似度百分比）；向职位发送求职意向并查看记录；浏览就业指南、招聘会与兼职 | `/login`、`/profile`、`/`、`/recommend`、`/intents`、`/news`、`/job-fairs` |
| 招聘企业 | 维护企业资料；发布职位（自动生成向量）、编辑职位与开闭状态（B01）；按姓名/简介/简历文本检索人才并收藏；从本单位开放职位向人才发送带附言的邀请并处理收到的申请/邀请（B02）；查看统计                                                                 | `/profile`、`/`、`/talents`、`/intents` 等                                 |
| 管理员   | 查看平台统计；查看用户状态，停止/恢复普通账号，编辑用户基本资料；查询全部意向与邀请；查看审计日志；重建全部职位向量索引；发布、编辑、删除资讯、招聘会与兼职                                                                                         | `/admin`、`/news`、`/job-fairs`、`/intents`                                |

### 1.3 功能性需求

| 编号  | 需求                                                                                                   | 验收依据（实现位置）                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| FR-1  | 注册、登录、角色权限与账号停用/恢复；被停用账号旧令牌失效                                              | `server/internal/security`、`middleware`、`service`；停用后登录返回 40301                 |
| FR-2  | 求职者简历维护与附件解析（`.txt/.md/.pdf`，UTF-8，≤5MB）                                               | `server/internal/resume`、`handler` 上传接口                                              |
| FR-3  | 职位查询、发布、编辑、开闭；企业只能改自己的职位；向量失效与重建                                       | `docs/business.md` B01、`docs/platform.md`；`GET /api/jobs/mine`                          |
| FR-4  | 求职意向与招聘邀请：双向投递、收发箱、双方处理（接受/拒绝/撤回），同一职位对同一人同类意向唯一         | `docs/business.md` B02；`server/internal/app/business_test.go`                            |
| FR-5  | 实时语义职位推荐：Top-K、余弦相似度、同模型过滤、模型版本展示、管理员重建索引                          | `docs/platform.md`；默认 `hash` 仅验证链路，真实效果见 B04 评测                           |
| FR-6  | 就业指南：两类资讯（职场资讯/热点资讯）的浏览、分类筛选、长文完整可读；管理员发布、编辑、删除          | `web/src/features/news/NewsPage.tsx`、`NewsPage.test.tsx`                                 |
| FR-7  | 招聘会与兼职：展示城市、场馆、日期与详情；过去日期标注“已结束”；按日期降序；管理员发布、编辑、删除     | `web/src/features/job-fairs/JobFairsPage.tsx`、`JobFairsPage.test.tsx`                    |
| FR-8  | 人才查询与收藏；企业从开放职位邀请人才（附言选填 ≤500 字）；重复邀请或已处理返回 409                   | `web/src/features/talents/TalentsPage.tsx`、`TalentsPage.test.tsx`；`handler/intents.go`  |
| FR-9  | 后台管理：统计、用户启停、资料编辑、审计查询、重建索引；普通角色无写权限                               | `web/src/features/admin/AdminPage.tsx`、`AdminPage.test.tsx`；`docs/platform.md` 权限矩阵 |
| FR-10 | 个人中心：资料与简历、个人统计（意向数、收藏数、简历字数、邀请收发数等）、收藏列表                     | `web/src/features/profile`（C 负责）、`/api/stats/me`                                     |
| FR-11 | 工程配套：Swagger、`/healthz`、限流、安全响应头、审计日志、单元/集成测试、Docker、CI、Windows 启动脚本 | `server/docs`、`.github/workflows/ci.yml`、`scripts/`、`一键启动.cmd`                     |

### 1.4 非功能需求

| 类别       | 要求                                                                                                                                           | 现状                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 安全       | 口令哈希存储；JWT 鉴权；路由级角色校验；管理接口按完整表单 PUT，拒绝多余字段；停用账号拒绝访问并审计；上传类型与大小限制；生产模式关闭 Swagger | 已实现并有后端测试覆盖；细节见 [platform.md](platform.md)                                            |
| 离线可用   | 不配置真实模型时也能完整跑通流程                                                                                                               | 默认 `EMBEDDING_PROVIDER=hash` 占位，README Q6 与答辩口径明确其局限                                  |
| 数据一致性 | 只新增迁移不修改历史迁移；测试库 `jobmatc_test` 与开发库 `jobmatc` 分离；修改职位与旧向量失效同事务                                            | 已实现（00001–00004）；迁移由 A 维护                                                                 |
| 可维护性   | 模块化单体，前后端分离目录；TYPE/接口类型集中定义                                                                                              | 见 [platform.md](platform.md)「模块关系与部署」                                                      |
| 性能与体验 | 首屏可用、列表刷新及时；构建产物大小可接受                                                                                                     | C03 按路由拆包后主脚本 433.88 kB（gzip 141.55 kB），无 >500 kB 警告                                  |
| 可移植性   | Windows 本机可一键启动；容器化与 CI 可复现                                                                                                     | `一键启动.cmd`、`Dockerfile`、`docker-compose.yml`、CI 三 job；Compose 已由 A 在候选环境冷启动，D 本机 Docker Desktop 因系统虚拟化功能未启用未装成（O-1） |

## 2. 设计规格

### 2.1 总体架构

- **形态**：B/S 单页应用 + 模块化单体后端。前端构建产物内嵌进 Go 二进制（`server/internal/webui/dist` 由 `embed` 打包），运行只启动一个 `server.exe`，浏览器访问 `http://localhost:18080/`；开发模式另起 Vite `5173` 代理 `/api` 与 `/healthz` 到 `18080`。
- **后端**：Go + Gin；分层为 `handler → service → repository（postgres Store）`，`security` 负责口令与 JWT，`middleware` 负责鉴权、限流、CORS、安全响应头、审计，`embed` 提供 `hash` 与 `openai_compatible` 两种向量化，`resume` 负责文本与 PDF 提取，`webui` 负责静态资源内嵌。
- **数据**：PostgreSQL 16 + pgvector；12 张表（`users`、`jobs`、`job_embeddings`、`favorites`、`job_intents`、`recruitment_invitations`、`news`、`job_fairs`、`part_time_jobs`、`audit_logs`、`seeker_preferences`、`goose_db_version`）与 `available_jobs` 视图；`job_embeddings.embedding vector(256)` 配 HNSW 余弦索引，`model_version` 标记向量所属模型；迁移 00001–00004 由 `goose-db` 管理（00004 新增求职偏好表，默认私有）。
- **前端**：React 18 + TypeScript + Vite + Ant Design + React Router + TanStack Query；`app/` 放路由与外壳，`shared/` 放 HTTP 封装、类型、登录态与错误兜底，`features/<模块>/` 放页面与 `api.ts`，页面私有文案与交互就近放置。

详细关系图、对象与权限矩阵见 [platform.md](platform.md)，本文不重复。

### 2.2 关键设计决策

| 决策                                         | 理由                                                                                                  | 代价 / 限制                                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 模块化单体而非微服务                         | 课程规模小，单进程部署、事务简单、内嵌前端即得单个可执行文件                                          | 扩展需整体扩容；已按 `handler/service/repository` 分层预留拆分点                |
| pgvector 直接在 PostgreSQL 内做向量检索      | 不引入额外向量库，事务与备份统一                                                                      | 维度固定为 256，换模型需迁移；HNSW 索引参数未针对大规模调优                     |
| 默认 `hash` 占位、可切换 `openai_compatible` | 不联网也能演示完整链路；真实模型通过配置接入                                                          | `hash` 结果不具语义效果，必须在报告与答辩中区分（B04）                          |
| 单向列表 + 独立双向意向表                    | `job_intents`（申请）与 `recruitment_invitations`（邀请）独立去重，同一人对同一职位可既有申请又有邀请 | 前端需两个入口：求职者在职位/推荐页投递，企业在人才页邀请                       |
| 停用账号用 `token_version` 递增              | 无需黑名单即可让旧 JWT 失效                                                                           | 恢复后需重新登录                                                                |
| 前端内嵌进二进制                             | 演示机器无需 Node，双击即可看页面                                                                     | 改前端后须重新 `scripts/build-web.sh` 并 `go build`；Docker/CI 需 Node 构建阶段 |
| 管理接口 PUT 按完整表单整体替换              | 契约清晰，避免局部更新歧义                                                                            | 前端需先 GET 再 PUT（D01 的 `ManagedProfileModal` 即如此）                      |
| 迁移只增不改                                 | 保护已部署库与团队并行开发                                                                            | 历史迁移缺陷只能新迁移修正                                                      |

### 2.3 前端页面与状态设计

- **路由与权限**：`web/src/app/routes.tsx` 定义路由与菜单可见性；后端按角色二次校验，前端隐藏入口只是体验优化，不作为安全边界（例如管理员对邀请接口会得到 403，人才页因此对管理员不显示「邀请」）。
- **数据获取与刷新**：TanStack Query 以模块为键（`['news']`、`['job-fairs']`、`['part-time-jobs']`、`['talents', q]`、`['favorites','talent']`、`['my-jobs']`、`['invitations']`、`['my-stats']`、`['admin-users']`、`['admin-stats']`、`['admin-audit']`）。所有写操作成功后按影响面 `invalidateQueries`，保证列表、统计与审计同步刷新。
- **角色切换清缓存**：切换身份时清空 Query 缓存，避免跨账号读到上一个身份的数据（C 负责公共层）。

### 2.4 接口约定（摘要）

完整约定见 [platform.md](platform.md) 与 [business.md](business.md)。与本轮 D 改动直接相关的三个接口：

- `GET /api/jobs/mine`：仅 `employer`；返回 `items`（含 `status`、`indexed`），用于人才页筛选开放职位。
- `POST /api/jobs/:id/invitations`：仅 `employer`（管理员与求职者为 403）；请求体 `{seekerId(>0, 必填), message(≤500, 选填)}`；成功 201 返回 `Intent`；仅允许 `open` 职位，重复或已处理 409，职位已关闭对非所有者/不可见返回 404。
- `GET /api/invitations`、`PUT /api/invitations/:id/status`：seeker 与 employer 双方可用。

错误响应统一 `{code, message}`；常见错误码：`40000` 参数校验失败、`40300` 角色无权访问、`40301` 账号已停用、`40400` 资源不存在、`40900` 冲突或重复。

## 3. 实现说明

### 3.1 按成员的主责实现

| 成员        | 主责实现                                                                                                                                                                | 证据                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| A（李响）   | 后端底座、配置与优雅停机、00001–00004 迁移与视图（00004 求职偏好）、JWT/角色/停用、限流与安全头、审计、后台管理与统计、内容接口、发布包与 Windows 启动脚本 | `server/internal/{security,middleware,service,repository}`、`server/migrations`、`docs/platform.md`、`docs/release.md`；PR #1、#6、#9 |
| B（王浩然） | 单位公开详情、职位编辑与开闭（B01）、双向意向收发箱与处理（B02）、邀请统计；`hash`/`openai_compatible` 向量化、推荐 Top-K 与重建；真实模型评测（B04）；后端业务集成测试 | `handler/{jobs,intents}.go`、`server/internal/app/business_test.go`、`docs/business.md`、`docs/embedding-evaluation.md`、`server/eval/qwen.py`；PR #5 |
| C（宋昊阳） | 前端工程配置与拆包、公共层（`shared/`、`app/`）、职位与单位详情、职位管理、求职/邀请收发箱、推荐页与个人中心 | `web/src/app`、`web/src/shared`、`web/src/features/{jobs,recommend,intents,profile}`、`vite.config.ts`；PR #10（已合入 `25b5148`） |
| D（毛兆乾） | 业务页面（就业指南、招聘会与兼职、人才查询、后台管理）、前端交互测试、部署与 CI 文件维护、README 与交付文档、测试与冒烟、合入后全量接口回归 | 见 3.2 与 [test-report.md](test-report.md)；PR #4（已合入）、PR #7（已合入）、PR #8（已合入） |

### 3.2 D 负责页面的实现要点

**后台管理（D01，已合入）**　`AdminPage.tsx` 新增「状态」列，把停用与恢复合成一个切换按钮，恢复时显式发送 `disabled=false`；新增编辑资料弹窗 `ManagedProfileModal`，打开时先 `fetchManagedProfile` 再 `updateManagedProfile`，只提交 `name/phone/bio` 三个字段；`role==='admin'` 的行显示「管理员账号不在管理范围」并不提供按钮（后端对 admin 目标返回 404）；每次变更后失效 `['admin-users']`、`['admin-stats']`、`['admin-audit']`。

**就业指南（D01）**　管理员可发布、编辑、删除；编辑时表单带出原内容，发布与编辑共用同一弹窗和 mutation；正文以 `white-space: pre-wrap` 保留换行完整显示；字段限制与后端一致（标题 2–120 字、正文 10–10000 字、分类为「职场资讯」或「热点资讯」）；保存后失效 `['news']`、`['admin-stats']`、`['admin-audit']`。

**招聘会与兼职（D01）**　招聘会与兼职均可编辑并带出原值；招聘会日期用 dayjs `customParseFormat` 严格校验 `YYYY-MM-DD`（`2026-02-31` 这类不存在的日期会被拦截）；过去场次显示「已结束」标签；列表顺序由后端 `event_date DESC, id DESC` 给出，城市以标签展示；成功后失效 `['job-fairs']`、`['part-time-jobs']`、`['admin-stats']`、`['admin-audit']`。

**人才查询与邀请（PR #7）**　`TalentsPage.tsx` 对企业和管理员开放浏览与收藏；仅企业（`role==='employer'`）看到「邀请」按钮。点击后打开 `InviteModal`：读取 `fetchMyJobs()` 并过滤 `status==='open'`，用下拉框选择职位（只有一个开放职位时自动选中），附言选填且最多 500 字；没有开放职位时弹出警示并禁用「发送邀请」；提交调用 `createInvitation(jobId, seekerId, message)`，成功提示并失效 `['invitations']` 与 `['my-stats']`。管理员不显示邀请入口（后端对 admin 返回 403），求职者访问页面提示「人才查询与收藏仅对招聘企业和管理员开放」。

### 3.3 测试与质量保障

- 前端使用 Vitest + Testing Library，按页面写交互测试：mock `./api` 与 `useAuth`，以真实 Ant Design 表单/弹窗渲染，断言请求参数与缓存失效调用；D 负责的四个页面共 11 条，仓库合计 46 条（16 个文件），在 `main` `25b5148` 上全部通过。
- 后端使用 `go test`，接口集成测试在 `jobmatc_test` 中通过临时 schema 跑真实 PostgreSQL，含权限拒绝、并发处理、向量失效与重试等场景，常规构建 32 个顶层测试；`go vet` 与 8 个含测试的包在 `main` `25b5148` 上复跑通过。
- 接口回归在开发库 `jobmatc` 上进行：`main` `25b5148` 合入后执行 60 项检查（企业/职位/邀请交叉访问、申请与邀请状态流转与双方统计、后台与内容管理权限、推荐接口），全部符合预期，新发现缺陷 0 条；测试数据用 SQL 清理回种子状态，审计日志保留。
- 页面回归由 D 用 playwright-core 1.66.1 驱动本机 Microsoft Edge 无头模式（1440×900）完成：开发库只读走查 19 步（约 57 秒）和独立空库 `jobmatc_rehearsal` 重建、迁移、播种后的三角色完整业务彩排 30 步（78 秒，30 张截图），console error 0、失败响应 0；彩排覆盖三城市招聘会与已结束排序、语义推荐（hash 占位警告）、投递与接受邀请、企业邀请与接受申请、管理员编辑资料回读/停用 403/恢复 200/长文换行/资讯编辑/招聘会编辑/审计/刷新保持。记录见 [rehearsal-record.md](rehearsal-record.md)，截图见 `docs/screenshots/`。
- 真实模型 B04 已由 D 独立复验：D 本机搭建 Python 3.11.9 + onnxruntime 1.20.1 环境并校验模型权重 SHA-256，连续两轮 `TestQwenEvaluation`、`TestMetrics` 均 PASS（未跳过），语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 一致（见 [embedding-evaluation.md](embedding-evaluation.md) 文末与 [test-evidence.md](test-evidence.md)）。
- 测试环境/脚本问题 E-1~E-5（含 `main` 跟踪的旧版内嵌前端产物导致详情页空白，已按当前源码重建并提交）见 [test-evidence.md](test-evidence.md)；详细结果、未验证项与风险见 [test-report.md](test-report.md)。

### 3.4 部署与工程配套

- `Dockerfile` 多阶段构建（Node 构建前端 → Go 编译内嵌 → 运行镜像）；`docker-compose.yml` 定义 `db`（`pgvector/pgvector:pg16`）与应用服务，启动时先迁移；A 已在候选环境完成独立项目空卷 `docker compose up --build --wait` 冷启动与三角色冒烟（见 [platform-acceptance.md](platform-acceptance.md)），CI `integration` 通过；D 本机已重建仓库内嵌前端产物 `server/internal/webui/dist`（34 个按路由分包资源，主脚本 433.88 kB，替换旧版 1.29 MB 单文件构建）并验证直接 `go build` 后 `/jobs/1` 等页面正常；D 本机的 Docker Desktop 因 Windows 虚拟化功能未启用安装回滚，待补丁与重启后重装再跑本机冷启动（O-1）。
- `.github/workflows/ci.yml`：`backend`（服务容器 pgvector、goose-db 迁移、`go vet`、`go test -race`、golangci-lint v2.16.0）、`frontend`（Node 22：`npm ci`、lint、test、build）、`integration`（`docker compose up --build --wait` 后校验 `/healthz` 与首页）。
- `scripts/`：`db-start.sh`、`db-stop.sh`、`migrate.sh`、`build-web.sh` 为 Bash 脚本（Git Bash 运行）；`start-dev.ps1`、`release.ps1` 与根目录 `一键启动.cmd` 面向 Windows 自带 PowerShell；`goose` 命令统一以 `goose-db` 命名以避免与本机同名 AI 工具混淆。

## 4. 测试结论摘要

| 项                                                                               | 结果                                                                                                                        |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 后端 `go vet ./...`、`go test -count=1 ./...`（测试库 `jobmatc_test`，`main` `25b5148`） | 通过（8 个含测试的包全部 `ok`，32 个顶层测试）                                                                              |
| 前端 `npm run lint`、`npm run test`、`npm run build`（`main` `25b5148`）           | 通过；16 个测试文件 46 条用例；主脚本 433.88 kB（gzip 141.55 kB），无 >500 kB 警告                                          |
| CI（PR #4、#7、#8、#9、#10）                                                     | 已合入；文档分支审查记录见 [test-report.md](test-report.md) 第 7 节                                                          |
| 合入后全量接口回归（`main` `25b5148`，开发库 `jobmatc`）                          | 60 项检查全部符合预期（含 3 条脚本数据修正后重测），新发现缺陷 0；数据已清理回种子状态                                      |
| D02 本机 Docker 冷启动                                                           | 未执行（Docker Desktop 因 Windows 虚拟化功能未启用安装回滚，待补丁与重启）；A 候选环境 Compose 冷启动与 CI `integration` 通过 |
| B04 独立复验（真实模型）                                                         | **D 本机独立复验通过**：两轮 `TestQwenEvaluation`/`TestMetrics` PASS，语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 一致 |
| 浏览器端到端回归（页面三角色）                                                   | **D 已完成**：Edge 无头 19 步只读走查 + 独立空库 30 步完整彩排（78 s、30 张截图），console error 0、失败响应 0，见 [rehearsal-record.md](rehearsal-record.md) |
| 系统测试证据与设计图                                                             | 已产出 [test-evidence.md](test-evidence.md)（检查汇总、缺陷 E-1~E-5、三角色验收路径、证据索引）与 [design-diagrams.md](design-diagrams.md)（用例图、类图、包图、组件图、部署图、协作图、4 张序列图） |

## 5. 实际贡献与资料来源

### 5.1 贡献记录（以仓库提交与 PR 为准）

| 成员        | 本轮（2026-12-27 至 2026-12-28）可核对的工作                                                                                                                             | 对应 PR / 提交                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| A（李响）   | 平台实现与发布候选包；流程文档与任务看板；Windows 一键启动与增量迁移脚本                                                                                                 | PR #1（`2ec7034`）、PR #2/#3、PR #6（`feat/windows-dev-start`，`ba3aa0f`）；PR #6 的成员归属按仓库维护记录推断，以看板为准 |
| B（王浩然） | 单位与职位接口、双向意向与邀请、真实模型评测、业务集成测试、`docs/business.md`、`docs/embedding-evaluation.md`                                                           | PR #5（`2c1f8e8`，合并 `86dbb38`）                                                                                         |
| C（宋昊阳） | 前端工程与核心页面（`jobs`、`recommend`、`intents`、`profile` 等）、按路由拆包与简历附件回填 | PR #10（`25b5148`） |
| D（毛兆乾） | D01 后台编辑/账号恢复与资讯、招聘会、兼职编辑页面及 8 条交互测试、README 同步；人才页邀请与 3 条交互测试；测试报告、实验报告与答辩材料（PR #8）；`main` 合入后全量回归与文档更新；B04 本机独立复验；内嵌前端旧产物修复（E-3）；三角色页面走查与独立库彩排（30 步、30 张截图）；系统测试证据、设计图汇总与正式答辩 PPT（本分支 PR） | PR #4（`6d92efa`，合并 `73d9818`）、PR #7（`d05d6eb`，合并 `4d5661f`）、PR #8（`594e7e2`）、本分支 PR #12 |

> 说明：Git 历史中的提交者昵称不直接对应真实姓名，上表按分支名称、任务编号与 PR 标题归属；未记入的工作（会议、出勤、工时）不在本表推断。

### 5.2 资料来源

| 类别           | 来源                                                                                                                                                                                                                                             | 用途                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 课程材料       | 实验指导书“参考题目 3”与“人工智能功能 6”（[分工详细.md](../分工详细.md) 转述）                                                                                                                                                                   | 需求范围与五+一项验收口径                                 |
| 自研文档       | [README.md](../README.md)、[platform.md](platform.md)、[business.md](business.md)、[embedding-evaluation.md](embedding-evaluation.md)、[release.md](release.md)、[team.md](team.md)                                                              | 接口、部署、看板与本报告的事实来源                        |
| 官方文档       | Go、Gin、PostgreSQL 16、pgvector、pressly/goose、golangci-lint、React 18、Vite、Ant Design、TanStack Query、Vitest、Testing Library、dayjs                                                                                                       | 命令、配置与 API 用法                                     |
| 外部工具与模型 | MinGit 2.56.1；Go 模块经 `goproxy.cn` 获取；npm 包经 `registry.npmmirror.com` 获取；Windows 版 pgvector 0.8.6 二进制来自 `andreiramani/pgvector_pgsql_windows` 的 `vector.v0.8.6-pg16.zip`；Python 3.11.9 通过清华 PyPI 镜像安装 NumPy 1.24.3、ONNX Runtime 1.20.1、tokenizers 0.21.4；`Qwen3-Embedding-0.6B-q4-c25a394-256`（Q4 ONNX，256 维）由 hf-mirror 同提交下载并校验 SHA-256；页面走查与彩排用 playwright-core 1.66.1 驱动本机 Microsoft Edge 无头模式（测试脚本不入库） | 本机环境搭建、B04 评测与 D 独立复验、页面回归；模型与工具许可遵循其各自开源许可 |
| 未采用         | 测试中未使用真实外部 Embedding API；端到端脚本仅作验收证据，未纳入仓库与 CI                                                                                                                                                                     | 限制已在第 4 节与 [test-report.md](test-report.md) 说明   |

## 6. 答辩材料

### 6.1 D 的主讲范围与分工

D 主讲业务页面（就业指南、招聘会与兼职、人才查询、后台管理）、测试与部署、文档与已知限制；答辩问题聚焦「哪些路径实际测过，哪些仍待验证，如何复现」。A 讲架构与后台，B 讲业务接口与 AI 功能 6，C 讲前端架构与核心交互。

### 6.2 PPT 大纲（12 页，可直接导出为幻灯片）

| 页  | 标题                    | 要点                                                                                 | 证据 / 截图建议                                         |
| --- | ----------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| 1   | 封面                    | 项目名、课程、四位成员与分工一句话                                                   | 系统首页截图                                            |
| 2   | 选题与目标              | 参考题目 3 + 人工智能功能 6；语义推荐要解决的问题                                    | 指导书对应关系                                          |
| 3   | 角色与功能地图          | 求职者 / 企业 / 管理员三大用例与页面                                                 | [README](../README.md) 核心功能表                       |
| 4   | 总体架构                | 浏览器 → Go 单体（handler/service/repository）→ PostgreSQL + pgvector；前端内嵌      | [platform.md](platform.md) 模块关系图                   |
| 5   | 数据与权限              | 12 张表、向量列与版本；角色权限矩阵；停用与旧令牌失效                                | [platform.md](platform.md) 权限矩阵                     |
| 6   | 业务闭环（B）           | 职位维护、双向意向/邀请及状态机、去重与 409                                          | [business.md](business.md) 时序示例                     |
| 7   | 语义推荐与真实模型（B） | `hash` 仅占位；B04 异词/同词/无关对照与 Recall@K、MRR                                | [embedding-evaluation.md](embedding-evaluation.md) 表格 |
| 8   | 业务页面（D）           | 后台编辑与账号恢复；资讯长文与分类；招聘会日期校验与「已结束」；人才页邀请只开放职位 | `/admin`、`/news`、`/job-fairs`、`/talents` 截图        |
| 9   | 测试与质量（D）         | 后端 32 个顶层测试与 8 包通过、前端 16 文件 46 条、合入后 60 项接口回归、CI 三 job  | [test-report.md](test-report.md) 第 2–6 节              |
| 10  | 部署与复现（D）         | 本机便携 PG + 一键启动；Compose（A 候选环境冷启动）与 CI；演示账号                 | [release.md](release.md)、[platform-acceptance.md](platform-acceptance.md) |
| 11  | 已知限制与风险          | Docker 本机未冷启动（补丁/重启待完成）；B04 D 未独立复验（A 已复核）；B03 接口未上线；招聘会无城市筛选 | [test-report.md](test-report.md) 第 7 节                |
| 12  | 总结与分工致谢          | 各成员贡献与下一步                                                                   | 贡献表                                                  |

> 说明：正式幻灯片已按本大纲制作并随仓库提交：[docs/slides/答辩演示.pptx](slides/答辩演示.pptx)（12 页、16:9，含 `docs/screenshots/` 实机截图与 B04 复验数据）；如需在线版可将同一内容导入飞书幻灯片。演示前请按 [rehearsal-record.md](rehearsal-record.md) 组织四位成员现场口头彩排一次。

### 6.3 D 段演示脚本（约 3 分钟）

1. 打开 `http://localhost:18080/healthz`，展示 `db: up`；打开首页说明前端已内嵌在二进制中。
2. 用 `admin@demo.local / demo1234` 登录：在后台管理展示统计卡片、用户状态列；对求职者点「编辑资料」改简介保存，再点「停用」→ 用无痕窗口尝试登录该求职者，展示被拒提示（40301）→ 回到后台点「恢复」→ 可重新登录。说明管理员自身不提供停用/编辑按钮。
3. 进入就业指南：切换「职场资讯 / 热点资讯」页签，展示长文换行完整；编辑一条资讯保存，列表、统计与审计日志同步刷新。
4. 进入招聘会：展示不同城市标签、按日期降序与过去场次「已结束」；编辑一场招聘会，填入不存在的日期说明会被拦截。
5. 退出，用 `employer@demo.local` 登录：人才查询点「邀请」，展示只可选本单位开放职位、无开放职位时按钮禁用；发送邀请后在「求职意向」或接口侧展示邀请记录；说明同一职位不可重复邀请，管理员与求职者调用邀请接口均为 403。
6. 最后说明限制：本机 Docker Desktop 因系统虚拟化功能未启用未装成，Compose 冷启动由 A 的候选环境验收与 CI `integration` 证明；默认 `hash` 推荐不作为语义效果，真实模型结果以 D 本机独立复验的 B04 记录为准（语义 Recall@3/MRR@3=1.00、关键词 0.25，7 条合成职位小样本）；B03 求职偏好接口尚未上线；招聘会页面未提供城市筛选；未验证的项如实说明。
7. （备用）如需展示真实模型：在仓库外单独终端用 Python 3.11 启动 `server/eval/qwen.py <模型目录>` 至 Ready，在 `jobmatc_test` 上执行 `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation|TestMetrics' -count=1 -v`；正式演示环境仍使用 `hash-v1` 默认配置，不改开发库。

## 7. 可复现样例

以下命令均为本机（Windows x64，PowerShell 7）实测或与 [README.md](../README.md) 一致；路径按本机安装位置书写，其他机器替换为各自路径即可。

```powershell
# 0) 工具路径（本机）
$env:Path = "C:\Users\Mzq\.local\go\bin;C:\Users\Mzq\go\bin;C:\Users\Mzq\.local\node;$env:LOCALAPPDATA\Programs\Git\cmd;$env:Path"

# 1) 数据库（便携版 PostgreSQL 16 + pgvector 0.8.6）
$pg = "C:\Users\Mzq\.local\pg16\pgsql\bin"
& "$pg\pg_ctl.exe" -D "C:\Users\Mzq\.local\pg16\data" status      # server is running
# 未运行时：& "$pg\pg_ctl.exe" -D "C:\Users\Mzq\.local\pg16\data" -l "C:\Users\Mzq\.local\pg16\server.log" start

# 2) 迁移（开发库与测试库分别执行；当前版本 4）
goose-db -env none -dir server\migrations postgres "postgres://postgres@localhost:5432/jobmatc?sslmode=disable" up
goose-db -env none -dir server\migrations postgres "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable" up

# 3) 后端检查
cd D:\ruanjian\semantic-job-matc\server
$env:TEST_DATABASE_URL = "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable"
go vet ./...
go test -count=1 ./...

# 4) 前端检查与内嵌构建
cd D:\ruanjian\semantic-job-matc\web
npm run lint; npm run test; npm run build
npm run build -- --outDir ../server/internal/webui/dist --emptyOutDir   # 与 scripts/build-web.sh 等价，Windows 无 Git Bash 时可用

# 5) 启动单二进制并核对
cd D:\ruanjian\semantic-job-matc\server
go build -o bin\server.exe ./cmd/server
.\bin\server.exe        # 工作目录为仓库根或 server 均可，配置读取仓库根 .env
# 新终端：
curl.exe http://localhost:18080/healthz
# 浏览器：http://localhost:18080/ 或 http://localhost:18080/swagger/index.html

# 6) 演示账号（开发模式空库播种，密码均为 demo1234）
#    seeker@demo.local（求职者）、employer@demo.local（企业）、admin@demo.local（管理员）
```

接口冒烟示例（以邀请接口为例）：

```powershell
$base = "http://localhost:18080/api"
$emp = (Invoke-RestMethod -Uri "$base/auth/login" -Method Post -ContentType "application/json" `
  -Body '{"email":"employer@demo.local","password":"demo1234"}').data.token
$h = @{ Authorization = "Bearer $emp" }
(Invoke-RestMethod -Uri "$base/jobs/mine" -Headers $h).data.items | Select-Object id, title, status
$body = @{ seekerId = 2; message = "方便本周三下午面试吗？" } | ConvertTo-Json -Compress
Invoke-WebRequest -Uri "$base/jobs/6/invitations" -Method Post -ContentType "application/json" -Headers $h -Body $body -SkipHttpErrorCheck | Select-Object StatusCode, Content
```

> 冒烟会在开发库产生一条邀请与相应审计日志；测试后按 [test-report.md](test-report.md) 4.2 的清理步骤删除，避免污染演示数据。

## 8. 交付物与开放项

| 交付物                                                       | 位置                                                                                    | 状态                                        |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------- |
| 业务页面（后台管理、就业指南、招聘会与兼职、人才查询与邀请） | `web/src/features/{admin,news,job-fairs,talents}`                                       | D01 已合入；邀请功能 PR #7 已合入                             |
| 前端交互测试                                                 | 上述目录下 `*.test.tsx` 共 11 条（全仓 16 文件 46 条）                                   | 已随分支提交；`JobFairsPage.test.tsx` 超时微调已提交          |
| 测试报告                                                     | [docs/test-report.md](test-report.md)                                                   | 已更新：补第 6 节 B04 独立复验、彩排与截图、O-2 关闭、O-3/O-4 完成、O-1 保留 |
| 系统测试证据与彩排记录                                       | [docs/test-evidence.md](test-evidence.md)、[docs/rehearsal-record.md](rehearsal-record.md) | 已产出；含缺陷 E-1~E-5、三角色验收路径与 30 张截图映射 |
| 设计图汇总                                                   | [docs/design-diagrams.md](design-diagrams.md)                                            | 已产出：用例图、类图、包图、组件图、部署图、协作图、4 张序列图与代码对照表 |
| 实验报告与答辩材料                                           | 本文、[docs/slides/答辩演示.pptx](slides/答辩演示.pptx)                                  | 已更新基线、测试摘要与开放项；正式 PPT 已完成（12 页 16:9，含真实截图） |
| 部署与 CI 文件                                               | `Dockerfile`、`docker-compose.yml`、`.github/workflows/ci.yml`、`scripts/`              | 已存在；Compose 由 A 候选环境冷启动；本机未冷启动（O-1）      |
| 开放项                                                       | D02 本机 Docker 冷启动；B03 接口未上线；O-5 城市筛选                                     | 见 [test-report.md](test-report.md) 第 8 节；B04 独立复验与页面走查/彩排已完成、O-2/O-3/O-4 关闭 |
