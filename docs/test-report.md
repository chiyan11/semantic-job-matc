# 测试报告

> 2026-12-28 平台补测见[候选版验收记录](platform-acceptance.md)。该记录补充 O-1 的 Compose 验证、O-2 的独立模型复核和 O-3 的部分浏览器路径。下文保留 D 当时的测试环境和观察结果。

维护人：毛兆乾（D） · 2026-12-28 · 代码基线：`main` `ba3aa0f` 与本轮 D 分支改动（PR #4 已合入、PR #7 已合入 `4d5661f`）

本报告只记录本机实际执行过的检查与结果；未执行的项在「未验证项与风险」中单独列出，不视为通过。后端检查与接口冒烟由 D 在 Windows 本机复跑，成员 B 的评测与接口测试记录见 [embedding-evaluation.md](embedding-evaluation.md) 与 [business.md](business.md)。

## 1. 测试环境

| 项            | 实际版本 / 位置                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| 操作系统      | Windows x64（本机）                                                                                         |
| Go            | 1.27.5，`C:\Users\Mzq\.local\go\bin\go.exe`                                                                 |
| Node.js / npm | 22.24.0 / 10.9.9，`C:\Users\Mzq\.local\node`                                                                |
| PostgreSQL    | 16.4 便携版，`localhost:5432`，用户 `postgres`（无口令，仅本机回环）                                        |
| pgvector      | 0.8.6（拷入便携版 `lib` 与 `share\extension`）                                                              |
| 迁移工具      | `goose-db` v3.29.0，`C:\Users\Mzq\go\bin`（须在 PATH 中，否则接口集成测试报 `executable file not found`）   |
| Lint          | golangci-lint v2.16.0                                                                                       |
| 数据库        | 开发库 `jobmatc`（三演示账号 + 种子数据），测试库 `jobmatc_test`（仅测试使用，两库均迁移到版本 3、12 张表） |
| 浏览器自动化  | 未安装 Playwright 等 E2E 工具；页面验证为 Vitest 交互测试 + 内嵌产物核对 + 手工接口冒烟                     |

复现检查命令（PowerShell）：

```powershell
$env:Path = "C:\Users\Mzq\.local\go\bin;C:\Users\Mzq\go\bin;$env:Path"

# 后端：需要测试库 jobmatc_test，测试会自行创建临时 schema
cd D:\ruanjian\semantic-job-matc\server
$env:TEST_DATABASE_URL = "postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable"
go vet ./...
go test -count=1 ./...

# 前端
cd D:\ruanjian\semantic-job-matc\web
npm run lint
npm run test
npm run build
```

## 2. 后端检查（D 本机复跑，2026-12-28）

| 检查     | 命令                     | 结果                                                                                                                                                                                                 |
| -------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 静态检查 | `go vet ./...`           | 无输出，退出码 0                                                                                                                                                                                     |
| 全量测试 | `go test -count=1 ./...` | 全部通过：`app`、`config`、`embed`、`handler`、`middleware`、`resume`、`security`、`service` 8 个包均为 `ok`；`cmd/server`、`docs`、`model`、`repository`、`repository/postgres`、`webui` 无测试文件 |
| 用例规模 | 仓库内 `_test.go`        | 常规构建含 30 个顶层 `Test` 函数（成员 B 记录含子测试共 55 条通过）；`evaluation` 构建标签下的 `TestQwenEvaluation`、`TestMetrics` 默认不编译，未在本机运行                                          |

> 说明：首次运行因 `C:\Users\Mzq\go\bin` 不在 PATH 中，7 个接口集成用例报 `goose-db: executable file not found in %PATH%`；把该目录加入 PATH 后全部通过。这是本机环境问题，不是代码缺陷。

## 3. 前端检查（D，2026-12-28）

在分支 `feat/member-d-talents-invite`（含 D01 + 人才页邀请改动）上执行：

| 检查          | 命令                              | 结果                                                                                                                                 |
| ------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 代码规范      | `npm run lint`（ESLint）          | 通过，无报错                                                                                                                         |
| 格式化        | `npx prettier --write <改动文件>` | D 所属改动文件已格式化                                                                                                               |
| 单元/交互测试 | `npm run test`（Vitest）          | 7 个测试文件 16 条用例全部通过                                                                                                       |
| 生产构建      | `npm run build`                   | 成功，`dist/assets/index-*.js` 1,293.08 kB（gzip 412.15 kB）；保留既有「主包超过 500 kB」提示（体验类问题，归 C03 拆包，不影响功能） |

前端用例清单（16 条）：

| 文件                                                  | 条数 | 覆盖内容                                                                                                                                  |
| ----------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/features/admin/AdminPage.test.tsx`（D01）        | 3    | 账号状态展示且管理员行不提供启停/编辑；恢复账号显式发送 `disabled=false` 并刷新列表、统计、审计；编辑资料先 GET 再仅 PUT `name/phone/bio` |
| `src/features/news/NewsPage.test.tsx`（D01）          | 2    | 编辑资讯带出原内容、保存走 PUT 并刷新；发布仍走创建接口                                                                                   |
| `src/features/job-fairs/JobFairsPage.test.tsx`（D01） | 3    | 编辑招聘会带出原值、拒绝不存在的日期（如 2 月 31 日）改正后提交并刷新；编辑兼职提交 PUT；普通求职者看不到发布/编辑/删除入口               |
| `src/features/talents/TalentsPage.test.tsx`（本轮）   | 3    | 企业邀请只列本单位开放职位并调用 `createInvitation(职位, 人才, 附言)`；无开放职位时提示且不能提交；管理员无邀请入口、求职者被拒绝访问     |
| 其余既有用例（`routes.test.ts`、`utils.test.ts` 等）  | 5    | 路由与工具函数                                                                                                                            |

> 说明：在 `main`（`ba3aa0f`）上只有 D01 的 8 条新用例，合计 13 条；本轮人才页新增 3 条随 PR #7 合入后为 16 条。

## 4. 接口冒烟（开发库 `jobmatc`，测后已还原）

服务：用当前源码构建 `server/bin/server.exe`（内嵌新前端构建产物），监听 `18080`；`/healthz` 返回 `db: up`、`embedding: hash-v1`、`embeddingDim: 256`，`/swagger/index.html` 返回 200。测试后停止服务，并 `git checkout -- server/internal/webui/dist`、清理未跟踪的新 asset。

### 4.1 D01 后台编辑与账号恢复（2026-12-28，D）

| 场景                     | 请求                                                                 | 实际结果                                                                                    |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 管理员改求职者资料       | `PUT /api/admin/users/:id/profile`                                   | 成功，页面可再次读取                                                                        |
| 停用自己的可管理账号     | `PUT /api/admin/users/:id/status {disabled:true}`                    | 成功；该账号随后登录返回 40301（账号已停用）                                                |
| 恢复账号                 | 同上 `{disabled:false}`                                              | 成功；可重新登录                                                                            |
| 管理员资料被改           | 对 `role=admin` 账号操作                                             | 后端按不在管理范围处理，返回 404                                                            |
| 编辑资讯 / 招聘会 / 兼职 | `PUT /api/news/:id`、`/api/job-fairs/:id`、`/api/part-time-jobs/:id` | 成功，按原值还原后列表正常                                                                  |
| 审计日志                 | 查询后台审计                                                         | 出现 `admin.user.profile.update`、`news.update`、`jobfair.update`、`parttime.update` 等记录 |

### 4.2 人才页邀请（本轮，2026-12-28，D）

| 场景                                   | 期望                | 实际结果                                                                          |
| -------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| 管理员 `POST /api/jobs/6/invitations`  | 403                 | `403 {"code":40300,"message":"当前角色无权访问该接口"}`                           |
| 求职者调用同一接口                     | 403                 | 同上 403                                                                          |
| 企业对开放职位邀请人才 2（附言 20 字） | 201                 | `201`，返回邀请 `id=1`、`status=pending`，含 `jobTitle`、`seekerName`、`message`  |
| 求职者 `GET /api/invitations`          | 200 且能看到该邀请  | `200`，`total=1`，内容一致                                                        |
| 企业 `GET /api/stats/me`               | `invitationsSent=1` | `invitationsSent: 1`（其余计数不变）                                              |
| 同职位同求职者重复邀请                 | 409                 | `409 {"code":40900,"message":"资源冲突或重复"}`                                   |
| 附言 501 字                            | 400                 | `400 {"code":40000}`                                                              |
| 先把职位 6 改为 `closed` 再邀请        | 非 2xx              | `404 {"code":40400,"message":"资源不存在"}`；验证后已恢复职位 6 为 `open`         |
| 清理                                   | —                   | 删除冒烟产生的邀请记录与本次审计日志；邀请表、审计表行数和职位 6 状态已核对回原值 |

### 4.3 内嵌前端核对

按 `scripts/build-web.sh` 的做法把前端构建到 `server/internal/webui/dist` 后编译 `server.exe`，在新的 JS 产物中检索到「发送邀请」文案；随后恢复受跟踪的 `server/internal/webui/dist`，工作区干净。

## 5. 持续集成（GitHub Actions）

`.github/workflows/ci.yml` 定义三个 job：`backend`（pgvector/pgvector:pg16 服务 + goose-db 迁移 + `go vet` + `go test -race` + golangci-lint）、`frontend`（Node 22：`npm ci`、lint、test、build）、`integration`（`docker compose up --build --wait` 后核对 `/healthz` 的 `db == "up"` 与首页 `id="root"`）。

| PR                               | 分支                               | 结果                                                                             |
| -------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| #4（D01 后台编辑，D）            | `feat/member-d-admin-editing`      | 已合并（`73d9818`）；frontend、backend、integration 均 success                   |
| #5（B01–B04，B）                 | `feat/member-b-business-recommend` | 已合并（`86dbb38`）；合入前由 A 评审                                             |
| #6（Windows 一键启动与增量迁移） | `feat/windows-dev-start`           | 已合并（`ba3aa0f`）                                                              |
| #7（人才页邀请，D）              | `feat/member-d-talents-invite`     | frontend、backend、integration 均通过，已合并（`4d5661f`） |

> `integration` job 在 GitHub 托管 runner 上以 Docker 引擎执行了 `docker compose up --build --wait` 并校验健康接口与首页，属于容器冷启动的 CI 证据；本机没有 Docker 引擎，无法做本机人工核对（见第 6 节）。

## 6. 未验证项与风险

| 编号 | 项                                                    | 现状                                                                                                                                                                  | 影响 / 下一步                                                                                          |
| ---- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| O-1  | D02 Docker Compose 本机冷启动与三角色浏览器回归       | 本机执行 `docker version` 不可用（未安装 Docker Desktop）；仅 CI 的 `integration` job 在 runner 上走通构建、启动与健康/首页检查，未在容器内做三角色页面人工回归       | 需在装有 Docker 引擎的机器（或 A 验收环境）按 [release.md](release.md) 执行一次并补记录                |
| O-2  | B04 真实模型独立复验（要求 6）                        | 未搭建 onnxruntime + Qwen3-Embedding-0.6B 本地评测环境，未独立重跑 `TestQwenEvaluation`；本机仅有成员 B 的评测记录，`hash` 模式只验证向量检索链路，不作为语义效果证据 | 由 B 提供 `QWEN_DIR` 权重与环境，或 A 决定是否以 B 的记录为准；答辩中不得把 `hash` 联调说成语义效果    |
| O-3  | 完整浏览器端到端回归                                  | 无 Playwright 等工具；目前依赖 Vitest 交互测试、接口冒烟和内嵌文案核对                                                                                                | 演示前按 [README](../README.md) 的体验流程与[分工详细.md](../分工详细.md) 的演示检查表人工走一遍并截图 |
| O-4  | C 负责的职位管理、意向/邀请收发箱、单位与职位详情页面 | 截至 `main` `ba3aa0f` 尚未合入，要求 2「C/D 接入职位管理、人才页邀请与收发箱，复测两家企业交叉访问」中的收发箱与职位管理仍未闭环                                      | 由 C 完成 PR 后，D 在 `jobmatc` 或独立演示库做页面回归并更新本报告                                     |
| O-5  | 要求 4「不同城市」核对                                | 招聘会页面以标签展示城市，列表由后端 `ORDER BY event_date DESC, id DESC` 排序，过去日期标注「已结束」；页面没有城市筛选控件                                           | 若验收要求按城市筛选，需新增前后端改动并另提 PR；当前按「展示不同城市、日期降序、过去提示」复验        |
| O-6  | 主包体积提示                                          | 前端生产构建主 JS 约 1.29 MB，超过 500 kB 警告线                                                                                                                      | 既有问题，归 C03 拆包处理，不阻断功能                                                                  |
| O-7  | B03 求职偏好                                          | 仅草案，需 A 评审字段并新增迁移，未上线、不可调用                                                                                                                     | 不纳入本轮测试范围                                                                                     |

## 7. 复验结论（D 视角）

- 看板要求 3（就业指南长文完整可读、分类筛选、修改后刷新）：页面正文以 `white-space: pre-wrap` 完整显示，分类页签「全部 / 职场资讯 / 热点资讯」按后端 `category` 查询，管理员编辑保存后失效 `['news']`、`['admin-stats']`、`['admin-audit']`；由 `NewsPage.test.tsx` 2 条用例与 D01 冒烟覆盖。通过。
- 看板要求 4（招聘会不同城市、日期排序、过去场次提示）：见 O-5。展示与排序、过去提示通过；城市筛选未提供。
- 看板要求 5（刷新后保持、普通角色无法写入）：后台编辑、停用/恢复、内容编辑均走真实接口，刷新后重新查询列表与统计；普通角色页面无写入口，后端对非管理员写操作返回 403；由 `AdminPage`/`JobFairsPage` 测试与 D01 冒烟覆盖。通过。
- 看板要求 2 中 D 负责的「人才页邀请」：页面只列本单位开放职位、附言校验、成功后刷新；接口冒烟 201/403/409/400/404 全部符合预期。功能通过，PR #7 已合入 `main`（`4d5661f`）。
- 看板要求 6：见 O-2，未独立复验，按 B 的记录引用并明确限制。
