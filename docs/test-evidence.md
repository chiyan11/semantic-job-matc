# 系统测试证据（可复查）

维护人：毛兆乾（D） · 2026-12-29 · 最新代码基线：`main` `1565ae5`（含 PR #19 `08dd3b2`、PR #20 `1565ae5` 与 Docker 本机冷启动验收分支；保留 2026-12-28 `25b5148` 基线记录作对照）

本文件对应待办 02「整理可复查的系统测试证据」，把环境与版本、用例与缺陷、三角色验收范围集中列在一处。详细断言与逐条结果见 [test-report.md](test-report.md)、[rehearsal-record.md](rehearsal-record.md) 与 `docs/screenshots/`（历史彩排 30 张 + `final-2026-12-29/` 最终验收 26 张）。所有账号均为开发模式演示/验收账号，未使用真实简历、密钥或口令；演示口令仅 `demo1234` 为仓库公开的演示约定。

## 1. 环境与版本

| 记录项 | 内容 |
| --- | --- |
| 代码版本 | 最新：`main` `a8e82a5`（含 PR #15、#17）+ `feat/d-preference-display-invite-refresh`；历史：`main` `25b5148` + `docs/d-post-merge-regression`（`a444728` 等） |
| 操作系统 | Windows 11 x64，内部版本 26300.10251 |
| 工具链 | Go 1.27.5；Node.js 22.24.0 / npm 10.9.9；PostgreSQL 16.4；pgvector 0.8.6；goose-db 3.29.0；golangci-lint 2.16.0；Playwright 通过 playwright-core + 本机 Microsoft Edge（无头，1440×900） |
| 真实模型评测环境 | Python 3.11.9；numpy 1.24.3；onnxruntime 1.20.1（CPU，4 线程）；tokenizers 0.21.4；模型 `Qwen3-Embedding-0.6B-q4-c25a394-256`（Q4 ONNX，256 维），`tokenizer.json` SHA-256 `def76fb0…b4b50a`、`model_q4.onnx` SHA-256 `8be554b3…daa428` 与适配器内置校验值一致；运行于 `127.0.0.1:18563`，仅用于独立 `jobmatc_test` 临时 schema |
| 部署方式 A（开发/旧轮彩排） | 单二进制 `server/bin/server-d.exe`（当前源码 `go build`，内嵌前端），开发模式，`DATABASE_URL` 指向 `jobmatc`（18080）或独立库 `jobmatc_rehearsal`（18081），`hash-v1`、`SEED_DEMO=true`；启动命令见 [report.md](report.md) 第 7 节 |
| 部署方式 B（2026-12-29 最终验收） | 独立空库 `jobmatc_d_accept4`，`127.0.0.1:55432` 便携 PostgreSQL，从空库迁移 11 组至版本 4 并播种三演示账号；由重新内嵌前端后编译的 `server/bin/server-d.exe` 在 `127.0.0.1:18085` 启动（`hash-v1`） |
| 部署方式 C（CI / 容器） | GitHub Actions `backend` / `frontend` / `integration` 三 job；A 在候选环境执行 `docker compose up --build --wait` 独立项目空卷冷启动（见 [platform-acceptance.md](platform-acceptance.md)）；D 本机 2026-12-29 用 WSL 3.0.5 + Docker Desktop 4.103.0 在独立项目 `jobmatc-d-coldstart` 空卷执行 `up -d --build --wait`，db/app 双 healthy，三角色接口回归 63 项 0 失败（O-1 关闭） |
| 测试时间 | 2026-12-28：接口回归、只读走查、B04 两轮、独立彩排 16:27–16:28；2026-12-29：前端/后端全量自动化、内嵌重建、独立空库最终验收 26 步、Docker 本机空卷冷启动与三角色接口回归 63 项 |

## 2. 用例与缺陷

### 2.1 检查汇总

| 检查 | 命令 / 入口 | 结果 | 证据 |
| --- | --- | --- | --- |
| 后端静态与测试（最新） | `go vet ./...`、`go test -count=1 ./...`（`jobmatc_test`） | vet 无输出；8 个含测试包 `ok`；**34 个顶层测试 PASS、0 SKIP**，PASS 记录 59 条；`golangci-lint` 0 issues | [test-report.md](test-report.md) 第 10.2 节 |
| 前端 lint / 测试 / 构建（最新） | `npm run lint`、`npm run test`、`npm run build` | lint 0；**19 文件 71 条全过**；构建通过；内嵌产物已重建 | [test-report.md](test-report.md) 第 10.2 节 |
| 后端静态与测试（2026-12-28） | `go vet ./...`、`go test -count=1 ./...` | vet 无输出；8 个含测试包 `ok`（32 个顶层测试） | [test-report.md](test-report.md) 第 2 节 |
| 前端 lint / 测试 / 构建（2026-12-28） | `npm run lint`、`npm run test`、`npm run build` | lint 0；16 文件 46 条全过；主脚本 433.88 kB（gzip 141.55 kB） | [test-report.md](test-report.md) 第 3 节 |
| 接口回归（2026-12-28） | `D:\ruanjian\d-regression\run.ps1`（59 条）+ 兼职修正数据重测（3 条） | 60 项全部符合预期；新发现产品缺陷 0 | [test-report.md](test-report.md) 第 5 节；`results.txt` |
| 真实模型独立复验（B04） | `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation\|TestMetrics' -count=1 -v` | 两轮均 PASS；Recall@3/MRR@3 语义 1.00 / 关键词 0.25 | [test-report.md](test-report.md) 第 6 节；`b04-run1.txt`、`b04-run2.txt` |
| 三角色浏览器走查（旧轮开发库只读） | `D:\ruanjian\d-regression\ui\walkthrough.js` | 19 步、19 张截图；console error 0、失败响应 0 | `walkthrough-report.json` |
| 独立环境彩排（旧轮完整业务流程） | `D:\ruanjian\d-regression\ui\rehearsal.js` | 30 步、30 张截图、耗时 78 s；console error 0、失败响应 0 | [rehearsal-record.md](rehearsal-record.md)；`rehearsal-report.json` |
| **最终交付真栈验收（2026-12-29）** | `docs/final-acceptance.js`（独立空库 `jobmatc_d_accept4`，18085，Edge 无头） | **26 步、81 项检查、0 失败、26 张截图；未预期 console/page error 0、失败响应 0** | `docs/final-acceptance-report.json`；[test-report.md](test-report.md) 第 10 节；`docs/screenshots/final-2026-12-29/` |
| **Docker 本机空卷冷启动（2026-12-29）** | `docker compose -p jobmatc-d-coldstart up -d --build --wait`、`down -v` 后 `up -d --wait`、`run-docker.ps1` | **db/app 双 healthy；`/healthz` db=up、首页与 Swagger 200；63 项三角色接口检查全部 PASS、0 失败** | [test-report.md](test-report.md) 第 10.5 节；[docker-coldstart-results.txt](docker-coldstart-results.txt) |

### 2.2 缺陷与问题记录

| 编号 | 现象 | 分类 | 定位与处理 | 复测 |
| --- | --- | --- | --- | --- |
| E-1 | 接口回归脚本 3 条兼职写入用例返回 400 | 测试脚本数据问题，非产品缺陷 | 脚本 `description='资料整理'` 仅 4 字，触发后端 `partTimeRequest` 的 `required,min=5,max=400` 校验；改为合规描述 | 重测发布 201、修改 200、删除 200，通过 |
| E-2 | Vitest 并发跑时 `JobFairsPage.test.tsx` 第 135 行 `findByText` 偶发 1000 ms 超时 | 测试稳定性（非产品缺陷） | 给该文件 5 处 `findBy*` 显式加 `{timeout:5000}`；代码已提交 `a444728` | 16 文件 46 条全过 |
| E-3 | 直接 `go build` 后访问 `/jobs/1` 页面空白；内嵌 `server/internal/webui/dist` 仍旧单文件且缺路由 | 交付产物未同步（已修复） | 用当前源码重建内嵌目录并提交；README/report 复现命令均先重建再编译 | 重建后旧轮彩排、最终验收均通过；2026-12-29 又按最新源码重建并提交 |
| E-4 | 种子库管理员编辑资料后回读校验曾失败一次 | 彩排自动化脚本等待时机问题 | 弹窗异步加载未完成即读取输入框；脚本改为等待加载完成，未改产品代码 | 重置独立库重跑 `adminEditPersisted=true` |
| E-5 | 首轮接口冒烟因 `goose-db` 不在 PATH 报 `executable file not found` | 本机环境问题 | 将 `C:\Users\Mzq\go\bin` 加入 PATH | 重跑通过 |
| E-6 | 最终验收脚本曾选中隐藏 Tabs 面板中的旧条目、保存按钮误命中「清除已保存偏好」 | 测试脚本兼容问题，非产品缺陷 | 条目选择器限定 `.ant-tabs-tabpane-active .ant-list-item`；按钮按精确名称匹配；预期内 409 网络日志单列为 expectedConsoleErrors | 最终验收 26 步 81 项 0 失败 |

**结论：各轮产品缺陷 0 条；测试脚本/环境问题均已修正并复测。**

### 2.3 本轮新增/更新的自动化用例

- `TalentsPage.test.tsx`（3 → 9 条）：公开偏好展示、城市留空显示「不限」、缺少偏好隐藏、私有与管理员防御、40900 冲突失效 `['invitations']`/`['my-stats']` 且窗口内仅 1 次请求且弹窗/附言保留、非冲突错误不失效、501 字禁止发送。
- `ProfilePage.test.tsx`（5 → 7 条）：收藏人才展示公开偏好；城市空显示「不限」、缺失/私有隐藏，且不调用 `fetchPreference`。
- 全仓 Vitest 由 16 文件 46 条增至 **19 文件 71 条**；后端测试数由 32 增至 **34 个顶层测试（0 跳过）**。

## 3. 三角色验收路径（页面 + 接口）

| 角色 | 已完成路径（实际执行） | 结果与证据 |
| --- | --- | --- |
| 访客 | 旧轮：浏览公开职位与详情、单位主页、就业指南分类、招聘会三城市（北京/天津/广州，过去场次「已结束」）降序；访问 `/admin`、`/talents`、`/jobs/manage` 重定向 `/login` | 旧轮截图 01–06；`rehearsal-report.json` |
| 求职者 | 旧轮：登录、维护资料、关键词/语义推荐（hash 占位警告）、投递申请、查看申请、接受企业邀请、切号无残留；**最终验收**：保存/公开/私有/清除偏好、刷新回填与清空、投递申请、接受/拒绝企业邀请、撤回申请、撤回邀请、统计 `intentsSent=3`/`invitationsReceived=4`、查看 hash 推荐并跳转详情 | 最终验收截图 `a1–a9`、`b2–b4`、`c0–c12`；`final-acceptance-report.json` |
| 招聘企业 | 旧轮：登录、人才查询、发送附言邀请、处理申请、职位管理、个人中心无求职者字段；**最终验收**：新注册企业乙、两家企业跨改 403 与 `/api/jobs/mine` 隔离、人才页与「收藏的人才」两处公开偏好展示（城市空=不限）、私有/清除/停用隐藏、重复邀请 40900 弹窗与附言保留且不重发、无开放职位禁用发送、关闭职位阻塞新申请/邀请但保留历史、双方邀请/申请/统计一致 | 最终验收截图 `a1–a9`、`b1–b4`、`c0–c12` |
| 管理员 | 旧轮：后台统计、编辑资料回读还原、停用/恢复与旧会话失效、长文资讯、招聘会编辑、审计；**最终验收**：编辑资料回读还原、停用 `emp2` 旧令牌失效且登录 403/40301、恢复后旧令牌仍失效且新登录 200、管理员人才页无偏好且无邀请按钮、资讯/招聘会/兼职 CRUD、非法日期 400、普通用户写 403、刷新一致、审计 API 含偏好/用户/内容动作、审计页首屏最新记录 | 最终验收截图 `c8–c12`；`final-acceptance-report.json` |
| 接口层（脚本） | 旧轮 60 项 + 最终验收 81 项 + Docker 容器 63 项：偏好四态与 API 可见性、邀请 40900/501 字 400/无权 403/跨企业 403/404、双向状态流转与统计、关闭职位过滤与历史、推荐 hash 排序与关键词/语义条数、停用恢复令牌失效、内容 CRUD、审计动作 | [test-report.md](test-report.md) 第 5、10 节及第 10.5 节 |
| 容器三角色回归（本机） | 独立项目 `jobmatc-d-coldstart` 空卷，`run-docker.ps1` 对 `127.0.0.1:48082`：三个演示账号登录、企业注册/职位、邀请/申请状态流转、越权与跨企业拒绝、管理员资料/停用恢复、内容 CRUD、审计、推荐 hash | **63 项 PASS、0 失败**；原始输出见 [docker-coldstart-results.txt](docker-coldstart-results.txt) |
| 真实模型（B04） | 「做过推荐系统」关键词无命中 vs 语义 Top-3 为职位 1、6、4；其余查询排名与 B/A 一致；关闭职位 7 不出现；空文本 400；两轮排名/分数一致 | [test-report.md](test-report.md) 第 6 节；`b04-run1.txt`、`b04-run2.txt` |

## 4. 尚未验证的步骤与影响

| 未验证项 | 现状 | 影响与下一步 |
| --- | --- | --- |
| 真实模型接入页面演示 | 真实模型评测在 `evaluation` 构建标签下经真实路由 + 适配器完成；默认运行服务仍是 `hash-v1` | 答辩演示真实模型效果时使用 `b04-run*.txt` 与 [platform-acceptance.md](platform-acceptance.md) 记录，或按 [embedding-evaluation.md](embedding-evaluation.md) 临时切换配置；不得把 `hash` 结果说成语义效果（O-2 已关闭） |
| 招聘会按城市筛选（O-5） | 页面仅以标签展示城市，无筛选控件 | 现有验收按「展示不同城市、日期降序、过去提示」通过；若要求筛选需另提改动 |
| 现场人工彩排与讲解 | 所有彩排/最终验收均由 D 用脚本化浏览器执行并计时、截图；未组织四位成员现场口头讲解 | 答辩前由 D 按 [report.md](report.md) 6.3 演示脚本走一遍并记录现场缺陷与截图 |

## 5. 证据文件索引

| 类别 | 路径 | 说明 |
| --- | --- | --- |
| 最终验收截图 | `docs/screenshots/final-2026-12-29/a1…a9.png`、`b1…b4.png`、`c0…c12.png` | 独立空库 `jobmatc_d_accept4` 实机截图 26 张，对应 [test-report.md](test-report.md) 第 10 节 |
| 最终验收脚本与报告 | `docs/final-acceptance.js`、`docs/final-acceptance-report.json` | 26 步 81 项检查脚本与原始结果（也存于 `D:\ruanjian\d-regression\`） |
| 历史彩排截图 | `docs/screenshots/01-guest-jobs.png` … `30-admin-audit.png` | 旧轮独立彩排库截图 30 张；对应步骤见 [rehearsal-record.md](rehearsal-record.md) |
| 接口回归（旧轮） | `D:\ruanjian\d-regression\run.ps1`、`results.txt` | 59 条接口检查脚本与原始输出（3 条重新数据说明见 E-1） |
| Docker 冷启动回归 | `docs/docker-coldstart-results.txt`；工作副本 `D:\ruanjian\d-regression\run-docker.ps1`、`results-docker-final.txt` | 独立项目空卷下的 63 项三角色接口检查原始输出（全部 PASS） |
| B04 评测原始日志 | `D:\ruanjian\d-regression\b04-run1.txt`、`b04-run2.txt` | 两轮 `TestQwenEvaluation` / `TestMetrics` 的 `-v` 输出 |
| 历史浏览器自动化 | `D:\ruanjian\d-regression\ui\walkthrough.js`、`rehearsal.js`、`walkthrough-report.json`、`rehearsal-report.json` | 旧轮走查与彩排脚本、页面检查项与控制台/失败响应记录 |
| 模型与适配器 | `D:\ruanjian\qwen-model\{tokenizer.json,model_q4.onnx}`（SHA-256 已校验） | 模型文件不入库；按 [embedding-evaluation.md](embedding-evaluation.md) 复现 |
| 文档 | [test-report.md](test-report.md)、[rehearsal-record.md](rehearsal-record.md)、[design-diagrams.md](design-diagrams.md)、[platform-acceptance.md](platform-acceptance.md)、[embedding-evaluation.md](embedding-evaluation.md) | 测试报告、彩排记录、设计图、平台验收、B04 评测（含 D 复核附录） |