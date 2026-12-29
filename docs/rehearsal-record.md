# 彩排与三角色页面回归记录

维护人：毛兆乾（D） · 2026-12-28 · 基线：`main` `25b5148` + 本分支（内嵌前端已按当前源码重建）

本文件记录 D03「从报告初稿到答辩定稿」中两次彩排的执行环境、步骤、计时与结果，页面截图保存在 `docs/screenshots/`。所有操作由 D 通过 Playwright（playwright-core 1.66.1 驱动本机 Microsoft Edge 无头模式，视口 1440×900）执行并如实记录；两次彩排均为 D 本人脚本化执行，队友现场口头讲解需在答辩前另行组织。

## 彩排一：开发库只读走查（按基本要求逐项对应）

- 时间：2026-12-28 16:17:53–16:18:50（约 57 秒，19 步）
- 环境：开发库 `jobmatc`（种子数据：用户 3、职位 6、资讯 2、招聘会 2、兼职 2），`server-d.exe` 监听 `127.0.0.1:18080`，`hash-v1`；脚本 `D:\ruanjian\d-regression\ui\walkthrough.js`
- 结果：19 张截图（当时文件名 `01–19`，已由彩排二的同名更丰富截图覆盖；记录见 `walkthrough-report.json`），console error 0、失败响应 0、未保存任何数据修改。
- 关键检查：访客菜单 3 项；访客进入 `/admin` 重定向 `/login`；求职者菜单 6 项（含语义推荐、求职意向、个人中心），推荐页展示 `模型: hash-v1` 与「hash 占位联调」警告，首条推荐为「推荐算法工程师 相似度 60.8%」；退出后 `sjm_token`、`sjm_user` 均为 null；企业菜单 7 项（无后台管理、无语义推荐），个人中心显示企业名「星云科技」，访问 `/recommend` 被送回 `/`；管理员菜单 8 项（含后台管理、无求职者语义推荐），打开后台看到统计/用户/审计，打开编辑资料弹窗可回填，访问 `/recommend` 被送回 `/`；访客访问 `/talents` 重定向 `/login`。

## 彩排二：独立环境重建 + 三角色完整业务闭环（计时）

### 环境重建步骤（可复现）

```powershell
$env:Path = "C:\Users\Mzq\.local\pg16\pgsql\bin;C:\Users\Mzq\go\bin;C:\Users\Mzq\.local\node;$env:Path"

# 1) 独立空库
psql -U postgres -h localhost -c "DROP DATABASE IF EXISTS jobmatc_rehearsal"
psql -U postgres -h localhost -c "CREATE DATABASE jobmatc_rehearsal"
$env:GOOSE_DRIVER = 'postgres'
$env:GOOSE_DBSTRING = 'postgres://postgres@localhost:5432/jobmatc_rehearsal?sslmode=disable'
cd D:\ruanjian\semantic-job-matc
goose-db -env none -dir server\migrations up          # 00001–00004 全部成功，版本 4

# 2) 以当前源码内嵌前端产物启动演示服务（使用独立配置 18081，不与开发库混用）
cd D:\ruanjian\semantic-job-matc\web
npm run build -- --outDir ../server/internal/webui/dist --emptyOutDir
cd ..\server; go build -o bin\server-d.exe ./cmd/server
# 启动时环境变量覆盖 .env：SERVER_PORT=18081、DATABASE_URL=...jobmatc_rehearsal?sslmode=disable、APP_ENV=development、EMBEDDING_PROVIDER=hash、EMBEDDING_MODEL=hash-v1、EMBEDDING_DIM=256、SEED_DEMO=true

# 3) 通过管理员接口补一条往期招聘会（广州，2020-01-01）用于演示多城市/已结束
```

- 服务启动后 `/healthz` 返回 `{"db":"up","embedding":"hash-v1","embeddingDim":256,"status":"ok"}`；空库自动播种三演示账号 `employer@demo.local`、`seeker@demo.local`、`admin@demo.local`。
- 时间：2026-12-28 16:27:04–16:28:01，脚本执行耗时 **78 秒**（30 个步骤、30 张截图）；`rehearsal-report.json` 中 `consoleErrors=[]`、`pageErrors=[]`、`badResponses=[]`。

### 步骤、计时与结果

| 阶段 | 操作 | 实际结果 | 截图 |
| --- | --- | --- | --- |
| 访客 | 打开首页；点击「推荐算法工程师」进入详情并查看单位主页；就业指南切「热点资讯」；打开招聘会与兼职 | 职位/单位/资讯正常；详情页提示「登录求职者账号后可收藏职位并发送求职意向」；招聘会 3 条按 2027-01-11（北京）> 2027-01-04（天津）> 2020-01-01（广州，标「已结束」）降序；兼职 2 条 | 01–05 |
| 访客越权 | 访问 `/admin`、`/talents`、`/jobs/manage` | 均重定向 `/login` | 06 |
| 求职者 | 登录；打开语义推荐并点击「开始语义推荐」；在职位详情发送求职意向（附言「希望应聘该职位，期待进一沟通」） | 推荐结果 5 条，首条「推荐算法工程师 相似度 60.8%」，显示 `模型: hash-v1` 与「hash 占位联调」警告；申请成功提示「求职意向已发送」，`/intents`「我的申请（1）」待处理；个人中心保存简历、统计正常 | 07–11 |
| 求职者退出 | 点击退出登录 | `sjm_token=null`、`sjm_user=null` | — |
| 企业 | 登录；个人中心核对「星云科技」；进入人才查询，打开邀请弹窗选择本单位开放职位、填附言「方便本周三下午面试吗？」并发送；进入 `/intents` 接受求职者的申请；查看 `/jobs/manage` | 邀请成功提示「已向 求职者小林 发送邀请」；`/intents` 显示「收到的申请（1）」「发出的邀请（1）」；点击「接受申请」后状态变为「已接受」并提示；职位管理显示本单位 6 条职位且均显示「当前模型向量索引已就绪」；数据库核对 `job_intents id=1 accepted`、`recruitment_invitations id=1 accepted` | 12–16 |
| 切换回求职者 | 登录求职者，打开「收到的邀请（1）」，点击「接受邀请」；查看个人中心统计 | 邀请状态变为「已接受」，提示「已接受邀请」；个人中心「已发送求职意向 1」，无企业资料残留 | 17–19 |
| 管理员：后台 | 登录，进入 `/admin`；打开求职者「编辑资料」，修改简介保存，重新打开核对已持久化后还原原值 | 统计（用户 3、职位 6、向量 6 等）与用户/审计列表正常；简介保存后回读为修改值（`adminEditPersisted=true`），还原为原简介「计算机科学与技术专业，关注推荐系统与后端开发。」 | 20–21 |
| 管理员：停用与恢复 | 对求职者点「停用」并确认；用接口尝试求职者登录；再点「恢复」并确认；再次尝试登录 | 停用后登录返回 **403**；恢复后登录返回 **200**；审计写入 `admin.user.disabled` 两条（停用、恢复） | 22–24 |
| 管理员：长文资讯 | 发布 8 段长文资讯（职场资讯）；切到「职场资讯」查看；编辑标题加「（已修订）」保存；切到「热点资讯」核对 | 8 段正文按换行完整显示（`white-space: pre-wrap`）；编辑成功提示「资讯已更新」；修订标题仅在职场资讯分类出现，热点资讯分类不出现 | 25–27 |
| 管理员：招聘会 | 进入招聘会页核对三城市/排序/已结束；编辑「校园综合双选会（演示）」说明并保存 | 编辑成功提示「招聘会已更新」，刷新后显示「（已编辑验证）」；排序与「已结束」标签保持正确 | 28–29 |
| 管理员：审计与刷新 | 刷新 `/admin`，滚动到审计日志 | 审计含 `news.create/update`、`jobfair.create/update`、`admin.user.profile.read/update`、`admin.user.disabled`、`intent.create/status`、`invitation.create/status`、`auth.login` | 30 |
| 收尾 | 退出管理员，访客访问 `/talents`、`/jobs/manage` | 均重定向 `/login` | — |

### 与基本要求 / AI 功能 6 的对应

| 验收项 | 彩排覆盖 | 结论 |
| --- | --- | --- |
| 要求 1 个人求职 | 资料/简历展示、语义推荐、投递职位、接受企业邀请、切换账号无残留（另：接口回归覆盖撤回、企业处理、越权拒绝、双方统计） | 页面通过（旧轮；个人偏好四态与两处企业展示已由 2026-12-29 最终验收补齐） |
| 要求 2 企业招聘 | 企业资料、职位管理、人才查询与发邀请、处理申请、统计（另：接口回归覆盖两家企业交叉访问、关闭职位、重复/非法附言等） | 通过 |
| 要求 3 就业指南 | 长文换行完整显示、分类切换、发布/编辑/删除（删除由接口回归与 Vitest 覆盖） | 通过 |
| 要求 4 招聘会 | 三城市标签、日期降序、过去场次「已结束」、编辑保存；页面无城市筛选 | 展示/排序/提示通过；城市筛选缺口见 O-5 |
| 要求 5 后台管理 | 统计、用户编辑、停用/恢复与旧会话失效（接口回归）、普通用户越权 403（接口回归）、内容增改删、审计可追溯、刷新后保持 | 通过 |
| AI 功能 6 实时语义推荐 | 默认 `hash-v1` 链路与占位警告展示；真实模型效果由 B04 独立复验（见 [test-report.md](test-report.md) 第 6 节）记录，彩排未切真实模型 | 链路通过；真实模型结果见 B04 |

### 彩排发现与处理

1. 首次在 `18080` 直接打开页面时 `/jobs/1` 空白：仓库跟踪的 `server/internal/webui/dist` 停留在旧版单文件构建（1.29 MB），不含 PR #10 的页面路由；按 `scripts/build-web.sh` 等价方式重建内嵌产物（34 个按路由分包资源，主脚本 433.88 kB）并编译 `server-d.exe` 后全部恢复。已在分支提交修复，记录为 E-3。
2. 彩排脚本首次运行时管理员资料修改后回读校验失败，原因是弹窗异步加载未完成就读取输入框；脚本改为等待加载完成后复测通过（`adminEditPersisted=true`），未改动产品代码；记录为 E-4。
3. 彩排结束后 `jobmatc_rehearsal` 中保留本次产生的业务数据（1 条已接受申请、1 条已接受邀请、1 条长文资讯、1 条往期招聘会及编辑后的招聘会说明）作为演示样本；开发库 `jobmatc` 未受影响（3 用户、6 职位、6 向量、0 申请、0 邀请、2 资讯、2 招聘会、2 兼职）。

## 复现命令

```powershell
$env:Path = "C:\Users\Mzq\.local\node;$env:Path"
cd D:\ruanjian\d-regression\ui
node rehearsal.js http://127.0.0.1:18081 D:\ruanjian\semantic-job-matc\docs\screenshots
# 结果写入 D:\ruanjian\d-regression\ui\rehearsal-report.json
```

> 重跑需先按上文「环境重建步骤」重置 `jobmatc_rehearsal`（脚本假定空库，申请与邀请计数从 0 开始）。
## 最终交付验收 · 2026-12-29（独立空库 + 偏好展示/邀请冲突/三角色复测）

- 环境：`main` `a8e82a5` + 分支 `feat/d-preference-display-invite-refresh`（已通过 PR #19 合并至 `main` `08dd3b2`）；便携 PostgreSQL 16.4 + pgvector 0.8.6（`127.0.0.1:55432`）；独立空库 `jobmatc_d_accept4` 从空库执行 11 组迁移至版本 4 并播种三演示账号；内嵌前端重建后的 `server/bin/server-d.exe` 运行于 `127.0.0.1:18085`，`hash-v1`。
- 执行：`node docs/final-acceptance.js`（工作副本 `D:\ruanjian\d-regression\ui\final-acceptance.js`），Playwright + 本机 Microsoft Edge 无头模式 1440×900；报告 `docs/final-acceptance-report.json`。
- 时间：2026-12-29 14:15:11–14:16:37（本机 UTC+8，共 85.6 s；原始 UTC 06:15:11–06:16:37）。
- 结果：**26 步、81 项检查、0 失败、26 张截图**；`consoleErrors=0`、`pageErrors=0`、`badResponses=0`；预期内 409 冲突网络日志 1 条单列于 `expectedConsoleErrors`。
- 覆盖步骤与截图（`docs/screenshots/final-2026-12-29/`）：
  - `a1–a9`：未设置偏好隐藏 → 公开后企业人才页/收藏人才两处展示（目标职位、期望城市、可见范围）→ 城市留空显示「不限」→ 切回私有立即隐藏且条目/收藏保留 → 清除后个人中心表单清空 → 管理员人才页无偏好且无邀请按钮；同时校验 `GET /api/talents`、`GET /api/favorites?type=talent` 可见性与管理员不可见。
  - `b1–b4`：首次邀请 201 → 同职位重复邀请 409/40900 弹出冲突提示（弹窗与附言保留、窗口内 POST 仅 1 次、不自动重发）→ 企业「发出的招聘邀请」与求职者「收到的招聘邀请」各 1 条且 ID 一致 → 无开放职位时禁用发送；501 字附言 API 400/40000。
  - `c0–c12`：新注册企业乙、跨企业 403 与 `/api/jobs/mine` 隔离；求职者投递、双方接受/拒绝/撤回与统计（seeker `intentsSent=3`、`invitationsReceived=4`；em1 `jobsPublished=6`、`intentsReceived=1`、`invitationsSent=2`、`favorites=1`；em2 `jobsPublished=2`、`intentsReceived=2`、`invitationsSent=2`）；关闭职位阻塞新申请/邀请且历史保留；hash-v1 推荐按分数降序（0.35058 … -0.033）、关键词查询 0 条、语义 6 条、已关闭职位排除、卡片跳转详情；管理员资料回读还原、停用旧令牌失效且登录 403/40301、恢复后旧令牌仍失效新登录 200；资讯/招聘会/兼职 CRUD 与非法日期 400、普通用户写 403、刷新一致；审计 API 含偏好/用户/内容动作、审计页首屏展示最新记录。
- Docker 本机冷启动已补做并通过（2026-12-29 晚，O-1 关闭）：安装官方 WSL 3.0.5 与 Docker Desktop 4.103.0 后，在独立项目 `jobmatc-d-coldstart` 空卷执行 `docker compose up -d --build --wait`，db/app 双 healthy，`/healthz` db=up，首页与 Swagger 200；三角色接口回归 63 项全部 PASS、0 失败，详见 [test-report.md](test-report.md) 第 10.5 节与 [docker-coldstart-results.txt](docker-coldstart-results.txt)。
- 尚未完成：四位成员现场口头彩排/讲解仍未组织；本记录仅证明脚本化真栈验收完成，不替代现场人工彩排。
