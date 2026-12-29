# 实验报告与答辩材料（D03 整理稿）

> 版本补充见[平台验收记录](platform-acceptance.md)。当前候选版要求迁移至 00004。复现实验时按[发布说明](release.md)准备数据库。下文保留原报告基线和各成员当时的实测范围。

整理：毛兆乾（D，文档与交付负责人） · 2026-12-29 · 最新代码基线：`main` `a8e82a5`（含 PR #15、#17）+ 最终交付 PR #19（已合并，`08dd3b2`）；2026-12-28 旧记录保留，最终验收见 [test-report.md](test-report.md) 第 10 节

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
| 可移植性   | Windows 本机可一键启动；容器化与 CI 可复现                                                                                                     | `一键启动.cmd`、`Dockerfile`、`docker-compose.yml`、CI 三 job；Compose 已由 A 候选环境与 D 本机独立项目空卷冷启动（db/app 双 healthy，63 项接口回归 0 失败，O-1 关闭）及 CI `integration` 验证 |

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
| D（毛兆乾） | 业务页面（就业指南、招聘会与兼职、人才查询、后台管理）、企业人才页与收藏人才偏好展示、邀请 409 冲突刷新、前端交互测试、部署与 CI 文件维护、README 与交付文档、测试与冒烟、合入后全量接口回归、2026-12-29 最终交付三角色验收 | 见 3.2 与 [test-report.md](test-report.md)；PR #4、PR #7、PR #8（已合入）、PR #12/#13（旧轮回归与交付材料）、PR #19（已合并 `08dd3b2`） |

### 3.2 D 负责页面的实现要点

**后台管理（D01，已合入）**　`AdminPage.tsx` 新增「状态」列，把停用与恢复合成一个切换按钮，恢复时显式发送 `disabled=false`；新增编辑资料弹窗 `ManagedProfileModal`，打开时先 `fetchManagedProfile` 再 `updateManagedProfile`，只提交 `name/phone/bio` 三个字段；`role==='admin'` 的行显示「管理员账号不在管理范围」并不提供按钮（后端对 admin 目标返回 404）；每次变更后失效 `['admin-users']`、`['admin-stats']`、`['admin-audit']`。

**就业指南（D01）**　管理员可发布、编辑、删除；编辑时表单带出原内容，发布与编辑共用同一弹窗和 mutation；正文以 `white-space: pre-wrap` 保留换行完整显示；字段限制与后端一致（标题 2–120 字、正文 10–10000 字、分类为「职场资讯」或「热点资讯」）；保存后失效 `['news']`、`['admin-stats']`、`['admin-audit']`。

**招聘会与兼职（D01）**　招聘会与兼职均可编辑并带出原值；招聘会日期用 dayjs `customParseFormat` 严格校验 `YYYY-MM-DD`（`2026-02-31` 这类不存在的日期会被拦截）；过去场次显示「已结束」标签；列表顺序由后端 `event_date DESC, id DESC` 给出，城市以标签展示；成功后失效 `['job-fairs']`、`['part-time-jobs']`、`['admin-stats']`、`['admin-audit']`。

**人才查询与邀请（PR #7）**　`TalentsPage.tsx` 对企业和管理员开放浏览与收藏；仅企业（`role==='employer'`）看到「邀请」按钮。点击后打开 `InviteModal`：读取 `fetchMyJobs()` 并过滤 `status==='open'`，用下拉框选择职位（只有一个开放职位时自动选中），附言选填且最多 500 字；没有开放职位时弹出警示并禁用「发送邀请」；提交调用 `createInvitation(jobId, seekerId, message)`，成功提示并失效 `['invitations']` 与 `['my-stats']`。管理员不显示邀请入口（后端对 admin 返回 403），求职者访问页面提示「人才查询与收藏仅对招聘企业和管理员开放」。

**求职偏好展示与邀请冲突刷新（2026-12-29 最终交付分支）**　新增 `TalentPreferenceDisplay.tsx`，仅当当前用户为启用状态的企业且偏好 `visibility === 'employers'` 时展示「求职偏好」标签区：目标职位、期望城市（`trim()` 为空显示「不限」）、可见范围「向认证企业公开」；私有、缺失、停用、管理员等场景返回 `null` 且不请求偏好接口。人才页列表与个人中心「收藏的人才」两处接入同一组件。`InviteModal` 收到 40900 时用 `isConflictError` 识别冲突，失效 `['invitations']` 与 `['my-stats']`，保留弹窗与附言并提示错误，不自动重发；非冲突错误不触发失效。相关交互测试：`TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条。

### 3.3 测试与质量保障

- 前端使用 Vitest + Testing Library，按页面写交互测试：mock `./api` 与 `useAuth`，以真实 Ant Design 表单/弹窗渲染，断言请求参数与缓存失效调用；2026-12-29 最新全量 **19 个测试文件、71 条用例全部通过**（较旧轮新增 25 条；`TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条，覆盖偏好隐私防御与 40900 冲突刷新）；`npm run lint` 0、`npm run build` 通过。
- 后端使用 `go test`，接口集成测试在 `jobmatc_test` 中通过临时 schema 跑真实 PostgreSQL，含权限拒绝、并发处理、向量失效与重试等场景；2026-12-29 最新复跑 **8 个含测试包全部 `ok`，34 个顶层测试 PASS、0 SKIP**，`go vet` 与 `golangci-lint` 均 0 问题。
- 接口回归：旧轮在开发库 `jobmatc` 执行 60 项全部符合预期；2026-12-29 在独立空库 `jobmatc_d_accept4`（迁移 11 组至版本 4、播种三账号）执行 **26 步 / 81 项检查、0 失败**，覆盖偏好四态（未设置/公开/城市空=不限/私有/清除）、企业人才页与收藏人才两处展示、管理员/停用不可见、重复邀请 40900 刷新且不重发、两家企业隔离、双向状态流转与统计、关闭职位保留历史、hash-v1 推荐排序与关闭职位排除、管理员资料/停用恢复/内容 CRUD 与审计，新发现产品缺陷 0 条。
- 浏览器端到端回归由 D 用 playwright-core 驱动本机 Microsoft Edge 无头模式（1440×900）完成：历史记录包括开发库只读走查 19 步与独立空库彩排 30 步（78 s、30 张截图）；2026-12-29 最终验收 26 步（85.6 s、26 张截图，`docs/screenshots/final-2026-12-29/`），未预期 console/page error 与失败响应均为 0（1 条刻意 409 网络日志单列）。记录见 [rehearsal-record.md](rehearsal-record.md)。
- 真实模型 B04 已由 D 独立复验：D 本机搭建 Python 3.11.9 + onnxruntime 1.20.1 环境并校验模型权重 SHA-256，连续两轮 `TestQwenEvaluation`、`TestMetrics` 均 PASS（未跳过），语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 一致（见 [embedding-evaluation.md](embedding-evaluation.md) 文末与 [test-evidence.md](test-evidence.md)）。
- 测试环境/脚本问题 E-1~E-5（含 `main` 跟踪的旧版内嵌前端产物导致详情页空白，已按当前源码重建并提交）见 [test-evidence.md](test-evidence.md)；详细结果、未验证项与风险见 [test-report.md](test-report.md)。

### 3.4 部署与工程配套

- `Dockerfile` 多阶段构建（Node 构建前端 → Go 编译内嵌 → 运行镜像）；`docker-compose.yml` 定义 `db`（`pgvector/pgvector:pg16`）与应用服务，启动时先迁移；A 已在候选环境完成独立项目空卷 `docker compose up --build --wait` 冷启动与三角色冒烟（见 [platform-acceptance.md](platform-acceptance.md)），CI `integration` 通过；D 本机已按最新源码重建 `server/internal/webui/dist` 并编译 `server-d.exe`，独立空库真栈验收全部通过；D 本机 2026-12-29 通过官方渠道安装 WSL 3.0.5 与 Docker Desktop 4.103.0，在独立项目 `jobmatc-d-coldstart` 空卷执行 `docker compose up -d --build --wait`，db/app 双 healthy、`/healthz` db=up、首页与 Swagger 200，三角色接口回归 63 项 0 失败（O-1 关闭）。
- `.github/workflows/ci.yml`：`backend`（服务容器 pgvector、goose-db 迁移、`go vet`、`go test -race`、golangci-lint v2.16.0）、`frontend`（Node 22：`npm ci`、lint、test、build）、`integration`（`docker compose up --build --wait` 后校验 `/healthz` 与首页）。
- `scripts/`：`db-start.sh`、`db-stop.sh`、`migrate.sh`、`build-web.sh` 为 Bash 脚本（Git Bash 运行）；`start-dev.ps1`、`release.ps1` 与根目录 `一键启动.cmd` 面向 Windows 自带 PowerShell；`goose` 命令统一以 `goose-db` 命名以避免与本机同名 AI 工具混淆。

## 4. 测试结论摘要

| 项                                                                               | 结果                                                                                                                        |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 后端 `go vet ./...`、`go test -count=1 ./...`（2026-12-29 最新） | 通过（8 个含测试的包全部 `ok`，34 个顶层测试 PASS、0 SKIP；golangci-lint 0 issues）                                      |
| 前端 `npm run lint`、`npm run test`、`npm run build`（2026-12-29 最新）           | 通过；19 个测试文件 71 条用例；构建通过，内嵌产物已重建                                          |
| CI（PR #4、#7、#8、#9、#10、#12、#15、#17）                                     | 历史 PR 已合入；最终交付分支的 CI 结果见 PR 与 [test-report.md](test-report.md) 第 7 节                                    |
| 最终交付真栈验收（2026-12-29，`main` `a8e82a5` + 本分支，独立库 `jobmatc_d_accept4`，18085） | 26 步 / 81 项检查全部通过、26 张截图、0 失败；未预期 console/page error 0、失败响应 0；新发现产品缺陷 0                  |
| 旧轮接口回归（2026-12-28，`main` `25b5148`，开发库 `jobmatc`）                    | 60 项检查全部符合预期（含 3 条脚本数据修正后重测），数据已清理回种子状态（历史记录）                                      |
| D02 本机 Docker 冷启动                                                           | **已通过（2026-12-29）**：WSL 3.0.5 + Docker Desktop 4.103.0 下独立项目空卷 `docker compose up -d --build --wait`，db/app 双 healthy；`/healthz` db=up、首页与 Swagger 200；三角色接口回归 63 项 0 失败（O-1 关闭） |
| B04 独立复验（真实模型）                                                         | **D 本机独立复验通过**：两轮 `TestQwenEvaluation`/`TestMetrics` PASS，语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 一致 |
| 浏览器端到端回归（页面三角色）                                                   | **D 已完成**：旧轮 Edge 无头 19 步 + 30 步彩排；2026-12-29 最终验收 26 步/81 检查/26 张截图（偏好四态、邀请 409、三角色全流程），见 [rehearsal-record.md](rehearsal-record.md) |
| 系统测试证据与设计图                                                             | 已产出 [test-evidence.md](test-evidence.md)（检查汇总、缺陷 E-1~E-6、三角色验收路径、证据索引）与 [design-diagrams.md](design-diagrams.md)（用例图、类图、包图、组件图、部署图、协作图、4 张序列图） |

## 5. 实际贡献与资料来源

### 5.1 贡献记录（以仓库提交与 PR 为准）

| 成员        | 本轮（2026-12-27 至 2026-12-29）可核对的工作                                                                                                                             | 对应 PR / 提交                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| A（李响）   | 平台实现与发布候选包；流程文档与任务看板；Windows 一键启动与增量迁移脚本；00004 求职偏好迁移与权限框架 | PR #1（`2ec7034`）、PR #2/#3、PR #6（`feat/windows-dev-start`，`ba3aa0f`）、PR #9；PR #6 的成员归属按仓库维护记录推断，以看板为准 |
| B（王浩然） | 单位与职位接口、双向意向与邀请、真实模型评测、业务集成测试、`docs/business.md`、`docs/embedding-evaluation.md`；PR #14 求职偏好接口 | PR #5（`2c1f8e8`，合并 `86dbb38`）、PR #14 |
| C（宋昊阳） | 前端工程与核心页面（`jobs`、`recommend`、`intents`、`profile` 等）、按路由拆包与简历附件回填；个人偏好表单、邀请统计与 40900 冲突刷新 | PR #10（`25b5148`）、PR #15（`f71d07d`）、PR #17（合并至 `a8e82a5`） |
| D（毛兆乾） | D01 后台编辑/账号恢复与资讯、招聘会、兼职编辑页面；人才页邀请；测试报告、实验报告与答辩材料（PR #8）；旧轮全量回归、B04 本机独立复验、内嵌前端旧产物修复、三角色走查与独立库彩排（PR #12）；系统测试证据、设计图与正式 PPT（PR #13）；2026-12-29 企业两处偏好展示、邀请 409 刷新、内嵌重建、独立空库 81 项最终验收、文档与 PPT 更新 | PR #4（`6d92efa`，合并 `73d9818`）、PR #7（`d05d6eb`，合并 `4d5661f`）、PR #8（`594e7e2`）、PR #12（`f88a732`）、PR #13（`002d39e`）、PR #19（合并 `08dd3b2`） |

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

D 主讲业务页面（就业指南、招聘会与兼职、人才查询、企业偏好展示、后台管理）、测试与部署、文档与已知限制；答辩问题聚焦「哪些路径实际测过，哪些仍待验证，如何复现」。A 讲架构与后台，B 讲业务接口与 AI 功能 6，C 讲前端架构与核心交互。

### 6.2 PPT 大纲（12 页，可直接导出为幻灯片）

| 页  | 标题                    | 要点                                                                                 | 证据 / 截图建议                                         |
| --- | ----------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| 1   | 封面                    | 项目名、课程、四位成员与分工一句话                                                   | 系统首页截图                                            |
| 2   | 选题与目标              | 参考题目 3 + 人工智能功能 6；语义推荐要解决的问题                                    | 指导书对应关系                                          |
| 3   | 角色与功能地图          | 求职者 / 企业 / 管理员三大用例与页面（含偏好维护、查看公开偏好、邀请）                 | [README](../README.md) 核心功能表                       |
| 4   | 总体架构                | 浏览器 → Go 单体（handler/service/repository）→ PostgreSQL + pgvector；前端内嵌      | [platform.md](platform.md) 模块关系图                   |
| 5   | 数据与权限              | 12 张表、向量列与版本；角色权限矩阵；停用与旧令牌失效；偏好仅启用企业可见公开内容与「不限」展示 | [platform.md](platform.md) 权限矩阵                     |
| 6   | 业务闭环（B）           | 职位维护、双向意向/邀请及状态机、去重与 409；重复邀请 40900 刷新统计且不自动重发 | [business.md](business.md) 时序示例                     |
| 7   | 语义推荐与真实模型（B） | `hash` 仅占位；B04 异词/同词/无关对照与 Recall@K、MRR；D 本机独立复验通过             | [embedding-evaluation.md](embedding-evaluation.md) 表格 |
| 8   | 业务页面（D）           | 后台编辑与账号恢复；资讯长文与分类；招聘会日期校验与「已结束」；人才邀请与 40900 冲突；人才页/收藏人才两处偏好展示 | `/admin`、`/news`、`/job-fairs`、`/talents`、`/profile` 截图 |
| 9   | 测试与质量（D）         | 后端 34 个顶层测试与 8 包通过、前端 19 文件 71 条、最终验收 81 项检查/26 张截图、CI 三 job | [test-report.md](test-report.md) 第 10 节              |
| 10  | 部署与复现（D）         | 本机便携 PG + 一键启动；Compose（A 候选环境冷启动）与 CI；演示账号                 | [release.md](release.md)、[platform-acceptance.md](platform-acceptance.md) |
| 11  | 已知限制与风险          | Docker 本机冷启动已通过（O-1 关闭）；B04 已独立复验；O-7 偏好已关闭；招聘会无城市筛选（O-5） | [test-report.md](test-report.md) 第 10 节                |
| 12  | 总结与分工致谢          | 各成员贡献与下一步（现场彩排、O-5 按需补充）                                           | 贡献表                                                  |

> 说明：正式幻灯片已按本大纲制作并随仓库提交：[docs/slides/答辩演示.pptx](slides/答辩演示.pptx)（12 页、16:9，含 `docs/screenshots/` 实机截图与 B04 复验数据）；如需在线版可将同一内容导入飞书幻灯片。演示前请按 [rehearsal-record.md](rehearsal-record.md) 组织四位成员现场口头彩排一次。

### 6.3 D 段演示脚本（约 3 分钟）

1. 打开 `http://localhost:18080/healthz`，展示 `db: up`；打开首页说明前端已内嵌在二进制中。
2. 用 `admin@demo.local / demo1234` 登录：在后台管理展示统计卡片、用户状态列；对求职者点「编辑资料」改简介保存，再点「停用」→ 用无痕窗口尝试登录该求职者，展示被拒提示（40301）→ 回到后台点「恢复」→ 旧会话仍失效、重新登录恢复。说明管理员自身不提供停用/编辑按钮；打开人才页说明管理员不显示邀请按钮与求职偏好。
3. 进入就业指南：切换「职场资讯 / 热点资讯」页签，展示长文换行完整；编辑一条资讯保存，列表、统计与审计日志同步刷新。
4. 进入招聘会与兼职：展示不同城市标签、按日期降序与过去场次「已结束」；编辑一场招聘会，填入不存在的日期说明会被拦截；演示兼职维护。
5. 退出，用求职者 `seeker@demo.local` 登录：在个人中心保存求职偏好（目标职位、期望城市留空保存），展示「仅自己可见 / 向认证企业公开」提示；随后退出。
6. 用 `employer@demo.local` 登录：人才查询页展示公开求职偏好（城市留空显示「不限」），在「收藏的人才」再次展示；用同一开放职位向同一人才发送附言邀请，若已存在则展示 40900 冲突 toast、弹窗与附言保留、统计刷新且不自动重发；展示无开放职位时「发送邀请」禁用；管理员与求职者调用邀请接口均为 403，两家企业互不能使用对方职位。
7. 如需回到求职者侧：清除已保存偏好，确认企业两处立即隐藏；展示投递申请与接受/拒绝邀请等状态；进入语义推荐说明 `hash-v1` 占位警告、结果按分数降序并可跳转详情。
8. 最后说明限制：D 本机 Docker 空卷冷启动已于 2026-12-29 通过（db/app 双 healthy、三角色接口回归 63 项 0 失败，O-1 关闭），容器证据由 D 本机实测、A 候选环境冷启动与 CI `integration` 共同提供；默认 `hash` 推荐不作为语义效果，真实模型结果以 D 本机独立复验的 B04 记录为准（语义 Recall@3/MRR@3=1.00、关键词 0.25，7 条合成职位小样本）；O-7 求职偏好已关闭，招聘会页面未提供城市筛选（O-5）；最终交付已通过独立空库 81 项检查与 26 张截图验收，但四位成员现场口头彩排仍待答辩前完成。
9. （备用）如需展示真实模型：在仓库外单独终端用 Python 3.11 启动 `server/eval/qwen.py <模型目录>` 至 Ready，在 `jobmatc_test` 上执行 `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation|TestMetrics' -count=1 -v`；正式演示环境仍使用 `hash-v1` 默认配置，不改开发库。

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
cd D:\dl\rj\semantic-job-matc\server
$env:TEST_DATABASE_URL = "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable"
go vet ./...
go test -count=1 ./...

# 4) 前端检查与内嵌构建
cd D:\dl\rj\semantic-job-matc\web
npm run lint; npm run test; npm run build
npm run build -- --outDir ../server/internal/webui/dist --emptyOutDir   # 与 scripts/build-web.sh 等价，Windows 无 Git Bash 时可用

# 5) 启动单二进制并核对
cd D:\dl\rj\semantic-job-matc\server
go build -o bin\server.exe ./cmd/server
.\bin\server.exe        # 工作目录为仓库根或 server 均可，配置读取仓库根 .env
# 新终端：
curl.exe http://localhost:18080/healthz
# 浏览器：http://localhost:18080/ 或 http://localhost:18080/swagger/index.html

# 6) 演示账号（开发模式空库播种，密码均为 demo1234）
#    seeker@demo.local（求职者）、employer@demo.local（企业）、admin@demo.local（管理员）

# 7) 最终交付真栈验收（需先启动独立空库服务 18085 并安装页面依赖）
#    node docs\final-acceptance.js  # 结果写入 docs\final-acceptance-report.json 与 docs\screenshots\final-2026-12-29\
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
| 业务页面（后台管理、就业指南、招聘会与兼职、人才查询与邀请、偏好展示） | `web/src/features/{admin,news,job-fairs,talents,profile}`；`talents/TalentPreferenceDisplay.tsx` | D01、PR #7 已合入；偏好展示与邀请 409 刷新随最终交付分支提交 |
| 前端交互测试                                                 | 全仓 19 文件 71 条（`TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条）            | 已随最终交付分支提交并通过                  |
| 最终验收脚本与证据                                           | `docs/final-acceptance.js`、`docs/final-acceptance-report.json`、`docs/screenshots/final-2026-12-29/` | 26 步 81 项检查全通过、26 张截图；独立空库 `jobmatc_d_accept4` |
| 测试报告                                                     | [docs/test-report.md](test-report.md)                                                   | 已更新：新增第 10 节最终验收、O-7 与 O-1 关闭、本机 Docker 空卷冷启动 63 项接口回归 0 失败、测试数 34/71/81 |
| 系统测试证据与彩排记录                                       | [docs/test-evidence.md](test-evidence.md)、[docs/rehearsal-record.md](rehearsal-record.md) | 已更新：检查汇总、缺陷 E-1~E-6、最终验收记录与证据索引 |
| 设计图汇总                                                   | [docs/design-diagrams.md](design-diagrams.md)                                            | 已产出：用例图、类图、包图、组件图、部署图、协作图、4 张序列图与代码对照表 |
| 实验报告与答辩材料                                           | 本文、[docs/slides/答辩演示.pptx](slides/答辩演示.pptx)                                  | 已更新最新基线、偏好展示/冲突刷新、测试摘要、PPT 第 3/5/6/7/8/9/10/11/12 页与三张实机截图 |
| 部署与 CI 文件                                               | `Dockerfile`、`docker-compose.yml`、`.github/workflows/ci.yml`、`scripts/`              | 已存在；Compose 由 A 候选环境、D 本机空卷冷启动（2026-12-29，63 项接口回归 0 失败）与 CI 验证 |
| 开放项                                                       | 现场四人口头彩排；O-5 城市筛选按需补充（O-1 已于 2026-12-29 关闭）                     | 见 [test-report.md](test-report.md) 第 8、10 节；O-7、O-1 已关闭 |
