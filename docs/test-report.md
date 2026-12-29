# 测试报告

> 2026-12-29 最终交付验收（偏好展示、邀请冲突刷新、三角色 81 项检查与 26 张截图）见第 10 节。2026-12-28 平台补测见[候选版验收记录](platform-acceptance.md)。该记录补充 O-2 的独立模型复核和 O-3 的部分浏览器路径；O-1 已由第 10.5 节 D 本机 Docker 空卷冷启动关闭。

维护人：毛兆乾（D） · 2026-12-29 · 最新代码基线：`main` `1565ae5`（含 PR #19 `08dd3b2`、PR #20 `1565ae5` 与 Docker 本机冷启动验收）；第 2–6、9 节保留 2026-12-28 基线 `25b5148` 的实测记录，第 10 节为最终交付版本复测与 Docker 冷启动验收

本报告只记录本机实际执行过的检查与结果；未执行的项在「未验证项与风险」中单独列出，不视为通过。后端检查、接口冒烟与合入后全量回归由 D 在 Windows 本机复跑；成员 B 的评测与接口测试见 [embedding-evaluation.md](embedding-evaluation.md) 与 [business.md](business.md)；成员 C 的前端与无头 Chrome 记录见 [team.md](team.md)；成员 A 的候选版验收见 [platform-acceptance.md](platform-acceptance.md)。

## 1. 测试环境

| 项            | 实际版本 / 位置                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| 操作系统      | Windows 11 x64（本机，内部版本 26300.10251）                                                                     |
| Go            | 1.27.5，`C:\Users\Mzq\.local\go\bin\go.exe`                                                                       |
| Node.js / npm | 22.24.0 / 10.9.9，`C:\Users\Mzq\.local\node`                                                                      |
| PostgreSQL    | 16.4 便携版，`127.0.0.1:5432`（旧轮）/ `127.0.0.1:55432`（最终验收），用户 `postgres`（无口令，仅本机回环）                                              |
| pgvector      | 0.8.6（拷入便携版 `lib` 与 `share\extension`）                                                                     |
| 迁移工具      | `goose-db` v3.29.0，`C:\Users\Mzq\go\bin`（须在 PATH 中，否则接口集成测试报 `executable file not found`）        |
| Lint          | golangci-lint v2.16.0                                                                                            |
| 数据库        | 开发库 `jobmatc`（三演示账号 + 种子数据）、测试库 `jobmatc_test`（仅测试使用）与最终验收空库 `jobmatc_d_accept4`，均已迁移到版本 4（12 张表）  |
| 浏览器自动化  | D 本机使用 playwright-core + Microsoft Edge 无头模式；页面层另有 Vitest 交互测试、成员 C 的无头 Chrome 记录；接口层为本报告第 5、10 节的回归脚本 |
| Docker 引擎   | 本机可用（2026-12-29）：官方 WSL 3.0.5 + Docker Desktop 4.103.0，Docker Engine 29.10.2、Compose v5.8.1；独立项目空卷冷启动 db/app 双 healthy，见第 10.5 节 |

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

## 2. 后端检查（D 本机复跑，2026-12-28，`main` `25b5148`）

| 检查     | 命令                     | 结果                                                                                                                                                                                                                     |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 静态检查 | `go vet ./...`           | 无输出，退出码 0                                                                                                                                                                                                         |
| 全量测试 | `go test -count=1 ./...` | 全部通过：`app`、`config`、`embed`、`handler`、`middleware`、`resume`、`security`、`service` 8 个含测试的包均为 `ok`；`cmd/server`、`docs`、`model`、`repository`、`repository/postgres`、`webui` 无测试文件              |
| 用例规模 | 仓库内 `_test.go`        | 常规构建 32 个顶层 `Test` 函数（A 在候选版记录中为 32 个顶层测试通过）；`evaluation` 构建标签下的 `TestQwenEvaluation`、`TestMetrics` 默认不编译，未在本机运行                                                                 |

> 说明：首次运行（较早轮次）因 `C:\Users\Mzq\go\bin` 不在 PATH 中，接口集成用例报 `goose-db: executable file not found in %PATH%`；把该目录加入 PATH 后全部通过，属本机环境问题，不是代码缺陷。合入 `main` 后两库已从版本 3 升级到 00004。

## 3. 前端检查（D 本机复跑，2026-12-28，`main` `25b5148`）

| 检查          | 命令                     | 结果                                                                                                                                                                             |
| ------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 代码规范      | `npm run lint`（ESLint） | 通过，退出码 0，无报错                                                                                                                                                           |
| 单元/交互测试 | `npm run test`（Vitest） | **16 个测试文件、46 条用例全部通过**                                                                                                                                             |
| 生产构建      | `npm run build`          | 成功；主脚本 433.88 kB（gzip 141.55 kB），React/data vendor 与页面按需分包；既有「主包超过 500 kB」提示已由 C03 拆包消除                                                       |

- 首次全量并发跑 `npm run test` 时 `src/features/job-fairs/JobFairsPage.test.tsx` 第 135 行 `findByText` 默认 1000 ms 超时偶发失败；单文件重跑 3 条均通过。处理：给该文件 5 处 `findBy*` 显式加 `{timeout:5000}`，复跑 16 文件 46 条全通过。属测试稳定性调整，不改业务代码与断言。
- 用例构成：D 负责的四个页面（`AdminPage` 3、`NewsPage` 2、`JobFairsPage` 3、`TalentsPage` 3）共 11 条；其余 35 条为 C 与公共层（`routes`、`utils`、认证组件、职位/推荐/意向/个人中心等）用例。原 16 条清单中的 D01 与人才页用例在合入后保持不变。
- 前端构建主包已从旧基线约 1.29 MB 降至约 434 kB，旧的体积警告不再出现（O-6 关闭）。
- 仓库跟踪的 `server/internal/webui/dist` 在 `main` `25b5148` 上仍是旧版单文件产物（`index-CzRbR9-8.js`，1.29 MB，缺少 PR #10 路由），直接 `go build` 会出现详情页空白；本分支已按当前源码重建为 34 个按路由分包资源并提交（E-3），此后 `go build` 即内嵌最新页面。

## 4. 历史接口冒烟（PR #4、PR #7 期间，2026-12-28，D）

### 4.1 D01 后台编辑与账号恢复

| 场景                     | 请求                                                                 | 实际结果                                                                                    |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 管理员改求职者资料       | `PUT /api/admin/users/:id/profile`                                   | 成功，页面可再次读取                                                                        |
| 停用自己的可管理账号     | `PUT /api/admin/users/:id/status {disabled:true}`                    | 成功；该账号随后登录返回 40301（账号已停用）                                                |
| 恢复账号                 | 同上 `{disabled:false}`                                              | 成功；可重新登录                                                                            |
| 管理员资料被改           | 对 `role=admin` 账号操作                                             | 后端按不在管理范围处理，返回 404                                                            |
| 编辑资讯 / 招聘会 / 兼职 | `PUT /api/news/:id`、`/api/job-fairs/:id`、`/api/part-time-jobs/:id` | 成功，按原值还原后列表正常                                                                  |
| 审计日志                 | 查询后台审计                                                         | 出现 `admin.user.profile.update`、`news.update`、`jobfair.update`、`parttime.update` 等记录 |

### 4.2 人才页邀请

| 场景                                   | 期望                | 实际结果                                                                          |
| -------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| 管理员 / 求职者 `POST /api/jobs/6/invitations` | 403          | `403 {"code":40300,"message":"当前角色无权访问该接口"}`                           |
| 企业对开放职位邀请人才 2（附言 20 字） | 201                 | `201`，返回邀请 `id=1`、`status=pending`，含 `jobTitle`、`seekerName`、`message`  |
| 求职者 `GET /api/invitations`          | 200 且能看到该邀请  | `200`，`total=1`，内容一致                                                        |
| 企业 `GET /api/stats/me`               | `invitationsSent=1` | `invitationsSent: 1`（其余计数不变）                                              |
| 同职位同求职者重复邀请                 | 409                 | `409 {"code":40900,"message":"资源冲突或重复"}`                                   |
| 附言 501 字                            | 400                 | `400 {"code":40000}`                                                              |
| 先把职位 6 改为 `closed` 再邀请        | 非 2xx              | `404 {"code":40400,"message":"资源不存在"}`；验证后恢复职位 6 为 `open`            |
| 清理                                   | —                   | 删除冒烟产生的邀请记录与本次审计日志；邀请表、审计表行数与职位 6 状态核对回原值   |

## 5. 合入后全量接口回归（`main` `25b5148`，2026-12-28，D）

### 5.1 环境与测法

- 服务：当前源码构建的 `server/bin/server-d.exe`，监听 `127.0.0.1:18080`；`APP_ENV=development`、`EMBEDDING_PROVIDER=hash`、`EMBEDDING_MODEL=hash-v1`、`EMBEDDING_DIM=256`、`SEED_DEMO=true`；开发库 `jobmatc`（版本 4）。
- 脚本：`D:\ruanjian\d-regression\run.ps1`（PowerShell 7，`Invoke-WebRequest -SkipHttpErrorCheck` 逐条校验状态码与响应字段），共 59 条检查，原始输出保存于同目录 `results.txt`。
- 数据：全部使用合成数据（临时企业乙、临时职位、临时资讯与招聘会）。测后执行 SQL 清理，开发库恢复种子状态：用户 3、职位 6、向量 6、申请 0、邀请 0、资讯 2、招聘会 2、兼职 2；审计日志保留 66 条并含本轮各动作（不删审计记录）。

### 5.2 结果总览

**59 条检查中 56 条一次通过；3 条报 400 的兼职写入用例经定位为测试脚本自身的数据问题，修正后单独重测全部通过，合计 60 项检查全部符合预期。**

3 条 FAIL 定位：脚本里兼职的 `description` 写成「资料整理」只有 4 个字，被后端 `partTimeRequest` 的 `required,min=5,max=400` 校验拒绝返回 400。这是后端校验按设计生效，不是产品缺陷。改用合规数据（「资料整理与现场引导参会」）重测：`POST /api/part-time-jobs` 201 且返回 `id=3`、`PUT /api/part-time-jobs/3` 200 且列表回读薪酬与描述已更新、`DELETE /api/part-time-jobs/3` 200 且列表不再出现该条。

### 5.3 分类明细

**A. 企业、职位与邀请（含两家企业交叉访问）**

| 检查                                                         | 预期 | 实际 |
| ------------------------------------------------------------ | ---- | ---- |
| 注册新企业乙（`POST /api/auth/register`，employer）           | 201  | 201，`id=4` |
| 企业乙发布两个职位                                           | 201  | 201，`id=7`、`id=8` |
| 企业甲（种子账号）用企业乙的职位 `7` 向 seeker 发邀请         | 404  | 404（归属校验生效） |
| 企业甲用本单位职位 `6` 邀请 seeker(2)                         | 201  | 201，`status=pending` |
| 同职位同求职者重复邀请                                       | 409  | 409 |
| 空附言邀请（另一职位）                                       | 201  | 201，`message` 为空 |
| 附言 501 字                                                  | 400  | 400 |
| 管理员 / 求职者调用企业发邀请接口                             | 403  | 均 403 |
| 关闭企业乙的职位后，再对其发邀请                             | 404  | 404 |
| 关闭后职位不出现在推荐结果（topK=50）                        | 不出现 | 不出现 |
| `GET /api/talents`：管理员 / 企业 / 求职者                    | 200 / 200 / 403 | 200 / 200 / 403 |

**B. 邀请与申请的状态流转及双方统计**

| 检查                                                         | 预期 | 实际 |
| ------------------------------------------------------------ | ---- | ---- |
| 企业代求职者接受邀请                                         | 403  | 403 |
| 求职者接受邀请 / 拒绝另一条邀请                              | 200  | 200，状态为 `accepted` / `rejected` |
| 求职者撤回邀请（仅企业可撤回）                               | 403  | 403 |
| 企业撤回邀请                                                 | 200  | 200，状态 `withdrawn` |
| 更新为非法状态                                               | 400  | 400 |
| 求职者向职位提交申请                                         | 201  | 201 |
| 重复申请同一职位                                             | 409  | 409 |
| 求职者撤回申请                                               | 200  | 200，`withdrawn` |
| 越权接受他人申请                                             | 403  | 403 |
| 企业接受 / 拒绝申请                                          | 200  | 200，`accepted` / `rejected` |
| 另一家企业处理不属于自己的申请                               | 404  | 404 |
| 统计一致：企业甲 `invitationsSent=1`、`intentsReceived=1`；企业乙 `jobsPublished=2`、`intentsReceived=2`、`invitationsSent=2`；求职者 `intentsSent=3`、`invitationsReceived=3` | 一致 | 一致 |

**C. 后台管理、内容管理与权限**

| 检查                                                         | 预期 | 实际 |
| ------------------------------------------------------------ | ---- | ---- |
| 管理员读取并修改求职者资料后回读                             | 一致 | 一致 |
| 管理员停用求职者后，旧会话访问                               | 403（40301） | 403，`40301` |
| 停用后该账号登录                                             | 403  | 403 |
| 恢复账号后旧令牌访问                                         | 401（40102） | 401，`40102` |
| 恢复后重新登录                                               | 200  | 200 |
| 普通用户（seeker/employer）写资讯、招聘会、兼职               | 403  | 均 403 |
| 匿名访问后台接口                                             | 401  | 401 |
| 管理员发布 1501 字长文资讯并读取                              | 201 / 完整返回 | 201，正文 1501 字完整返回 |
| 修改该资讯、按分类筛选、删除                                 | 200 / 命中 / 200 | 通过；删除后单条读取 404 |
| 招聘会非法日期（如 2026-02-31）                              | 400（40061） | 400，`40061` |
| 招聘会列表排序与多城市                                       | 日期降序、城市可多个 | 2027-01-11 > 2027-01-04 > 2020-01-01；北京 / 广州 / 天津 |
| 兼职发布 / 修改 / 删除（修正数据后重测）                     | 201 / 200 / 200 | 201 / 200 / 200，列表回读与删除后消失均正确 |
| 审计日志                                                       | 含各动作 | 含 `admin.user.profile.update`、`admin.user.status.update`、`news.*`、`jobfair.*`、`parttime.*`、邀请与申请动作 |

**D. 语义推荐接口（hash 占位模式）**

| 检查                                                         | 预期 | 实际 |
| ------------------------------------------------------------ | ---- | ---- |
| 求职者推荐请求（topK=3）                                     | 200，`model=hash-v1` | 200，返回 3 条，`model` 为 `hash-v1` |
| 空文本查询                                                   | 400  | 400 |
| 企业调用推荐接口                                             | 403  | 403 |

> 本节只验证推荐链路、权限与同模型过滤；`hash-v1` 结果不具语义效果，第 6 项真实模型结论见 O-2 与 [platform-acceptance.md](platform-acceptance.md)。

## 6. 真实模型独立复验（B04 评测，D 本人复跑，2026-12-28）

> 对应待办 01「独立复验真实语义推荐」。D 在本机独立搭建模型环境并复跑成员 B 的评测测试，不使用 A/B 的记录作为本机结果；A 与 B 的记录仅作交叉对照。

### 6.1 环境与步骤

- 模型：`Qwen3-Embedding-0.6B-q4-c25a394-256`（来自 `onnx-community/Qwen3-Embedding-0.6B-ONNX` 提交 `c25a394…`，256 维，K=3）；`tokenizer.json` 与 `onnx/model_q4.onnx` 经 SHA-256 校验，分别与 `server/eval/qwen.py` 内置摘要一致（`def76fb0…b4b50a`、`8be554b3…daa428`）；模型文件存放于仓库外 `D:\ruanjian\qwen-model`，不入库。
- 运行环境（D 本机新建）：Python 3.11.9，numpy 1.24.3，onnxruntime 1.20.1（CPU，4 线程），tokenizers 0.21.4；通过 `C:\Users\Mzq\.local\py311\python.exe server/eval/qwen.py D:\ruanjian\qwen-model` 启动适配器，输出 `Ready: Qwen3-Embedding-0.6B-q4-c25a394-256 at http://127.0.0.1:18563/v1`。
- 测试：`TEST_DATABASE_URL=postgres://postgres@localhost:5432/jobmatc_test?sslmode=disable`（独立测试库，临时 schema），执行 `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation|TestMetrics' -count=1 -v`；测试显式使用 `openai_compatible` + 本机适配器，未改应用默认配置；确认 `TestQwenEvaluation` 与 `TestMetrics` 均 PASS（未跳过）；原始日志保存于 `D:\ruanjian\d-regression\b04-run1.txt`、`b04-run2.txt`。

### 6.2 两轮实测结果（D 本机，2026-12-28 16:19）

| 查询 | 预设相关职位 | 关键词 Top-3 | 语义 Top-3（得分） | 首轮 / 复跑耗时 | 精确余弦参照 |
| --- | --- | --- | --- | --- | --- |
| 做过推荐系统 | 1、6 | 无 | **1 (0.64214)、6 (0.59579)、4 (0.45141)** | 48.14 ms / 54.35 ms | 1、6、4 一致 |
| 财务核算 | 2 | 2 | 2 (0.69164)、5 (0.54512)、1 (0.43872) | 40.73 ms / 44.81 ms | 2、5、1 一致 |
| 开发浏览器端交互界面 | 3 | 无 | 3 (0.66486)、4 (0.58357)、1 (0.51311) | 59.13 ms / 59.36 ms | 3、4、1 一致 |
| 搭建高并发服务端 API | 4 | 无 | 4 (0.70856)、3 (0.56528)、1 (0.55349) | 57.74 ms / 68.83 ms | 4、3、1 一致 |
| 擅长法式甜点烘焙 | 无 | 无 | 1 (0.47454)、6 (0.38310)、2 (0.37218) | 80.85 ms / 75.04 ms | 1、6、2 一致 |

- 指标：关键词 n=4，Recall@3=0.2500、MRR@3=0.2500；语义 n=4，**Recall@3=1.0000、MRR@3=1.0000**；两轮结果完全相同。
- 耗时与失败：每轮 5 次非空请求平均耗时分别为 57.32 ms、60.48 ms（含鉴权、本机模型 HTTP 往返与数据库查询）；意外失败 0 次；空文本两轮均按预期返回 400；7 个岗位发布 + 关闭 7 号两轮耗时 1.17 s、1.12 s。
- 控制项核对：「做过推荐系统」关键词无字面命中而语义命中两个算法岗 1、6 且分列前二（4 为后端岗）；「财务核算」语义第 1 为会计岗 2；关闭的 7 号岗位（同词「做过推荐系统」）未出现在任一结果；无关查询「擅长法式甜点烘焙」仍返回 3 条，不纳入指标均值——原因是接口按相似度排序且无最低相似度阈值，相似度分数不能解释为录用概率或适配结论。
- 与 B/A 记录对照：排名、指标完全一致；D 本机余弦分数与 B/A 记录略有差异（如「做过推荐系统」首名 0.64214，B/A 为 0.63372，差值 <0.01），模型与分词器文件 SHA-256 相同、测试代码未改，差异来自 CPU 指令/推理数值路径的微小浮点差异，未影响排名与 Recall/MRR。

**结论：D 已用真实模型独立复验 B04-v1 样本：四条有正例查询语义 Recall@3 与 MRR@3 均为 1.00，关键词均为 0.25；结果与 B/A 记录一致，O-2 关闭（D 独立复验完成）。**

## 7. 持续集成（GitHub Actions）

`.github/workflows/ci.yml` 定义三个 job：`backend`（pgvector/pgvector:pg16 服务 + goose-db 迁移 + `go vet` + `go test -race` + golangci-lint）、`frontend`（Node 22：`npm ci`、lint、test、build）、`integration`（`docker compose up --build --wait` 后核对 `/healthz` 的 `db == "up"` 与首页 `id="root"`）。

| PR                               | 分支                               | 结果                                                                             |
| -------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| #4（D01 后台编辑，D）            | `feat/member-d-admin-editing`      | 已合并（`73d9818`）；frontend、backend、integration 均 success                   |
| #5（B01–B04，B）                 | `feat/member-b-business-recommend` | 已合并（`86dbb38`）；合入前由 A 评审                                             |
| #6（Windows 一键启动与增量迁移） | `feat/windows-dev-start`           | 已合并（`ba3aa0f`）                                                              |
| #7（人才页邀请，D）              | `feat/member-d-talents-invite`     | 已合并（`4d5661f`）；frontend、backend、integration 均 success                   |
| #8（测试报告与答辩材料，D03，D） | `docs/member-d-report`             | 已合并（`594e7e2`）                                                              |
| #9（平台偏好迁移、独立启动与发布验收更新，A） | 平台特性分支             | 已合并（`ef1ad11`）                                                              |
| #10（C 端求职流程、前端拆包等，C） | `feat/c-job-seeker-workflows`    | 已合并（`25b5148`）；含 C01/C02/C03 前端页面与拆包                               |
| #15（求职偏好接口与个人表单，B/C） | `feat/c-job-seeker-preferences` | 已合并（`f71d07d`） |
| #17（邀请统计与 40900 冲突刷新，C） | C 回归分支 | 已合并至 `main` `a8e82a5`；final 交付分支基于 `a8e82a5` |
| #12（旧轮合入后回归与文档，D） | `docs/d-post-merge-regression` | 已合并（`f88a732`） |
| #13（旧轮最终交付材料，D） | `docs/d-final-deliverables` | 已合并（`002d39e`） |
| #14（求职偏好接口与企业可见性，B） | `feat/member-b-preference-demo` | 已合并（`d6bc7db`） |
| #15（求职偏好个人表单，C） | `feat/c-job-seeker-preferences` | 已合并（`f71d07d`） |
| #16（C 合入后记录，C） | `docs/c-post-preference-merge` | 已合并（`15796c3`） |
| #17（邀请统计与 40900 冲突刷新，C） | `feat/c-profile-invite-stats-conflicts` | 已合并（`a8e82a5`）；最终交付分支基于 `a8e82a5` |
| 最终交付 PR（D，偏好展示 + 邀请冲突刷新 + 最终验收） | `feat/d-preference-display-invite-refresh` | **已合并（PR #19，合并提交 `08dd3b2`）**；backend、frontend、integration 三项 CI 均 success；本报告第 10 节 |

> `integration` job 在 GitHub 托管 runner 上以 Docker 引擎执行了 `docker compose up --build --wait` 并校验健康接口与首页，属于容器冷启动的 CI 证据；A 另在候选环境完成独立项目空卷冷启动与三角色冒烟（见 [platform-acceptance.md](platform-acceptance.md)）；D 本机于 2026-12-29 完成独立项目空卷冷启动与 63 项三角色接口回归（见第 10.5 节），O-1 已关闭。

## 8. 未验证项与风险

| 编号 | 项                                                    | 现状                                                                                                                                                                                                                                                                                                  | 影响 / 下一步                                                                                          |
| ---- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| O-1  | D02 Docker Compose 本机冷启动与三角色回归       | **已关闭（2026-12-29）**：安装 WSL 3.0.5 与 Docker Desktop 4.103.0 后，在独立项目 `jobmatc-d-coldstart` 空卷执行 `docker compose up -d --build --wait`，db/app 双 healthy；`/healthz` 返回 db=up，首页与 Swagger 200；三角色接口回归 63 项全部 PASS、0 失败。详见第 10.5 节 | 已交 A 验收；后续环境变更按 [release.md](release.md) 复跑 |
| O-2  | B04 真实模型独立复验（要求 6）                        | **已关闭（D 独立复验完成）**：D 在本机搭建 Python 3.11.9 + onnxruntime 1.20.1 + tokenizers 0.21.4 环境，校验模型与分词器 SHA-256 后运行适配器，两轮 `TestQwenEvaluation`/`TestMetrics` 均 PASS（未跳过），语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 记录一致；详见第 6 节 | 答辩可用 D 本机记录（`b04-run1.txt`、`b04-run2.txt`）；仍不得把 `hash` 联调结果说成语义效果                                        |
| O-3  | 完整浏览器端到端回归                                  | 已由 D 补充：playwright-core 驱动本机 Edge 无头模式完成开发库只读走查 19 步（57 s）、独立空库完整流程彩排 30 步（78 s、30 张截图），以及 2026-12-29 最终验收 26 步 81 项检查（26 张截图、0 失败），console error 0、未预期失败响应 0；见 [rehearsal-record.md](rehearsal-record.md)、第 10 节与 `docs/screenshots/final-2026-12-29/` | 答辩前现场人工口头讲解仍需四位成员实际彩排一次                                                        |
| O-4  | C 负责的职位管理、意向/邀请收发箱、单位与职位详情页面 | 已随 PR #10 合入（`25b5148`）；D 已完成页面层回归：职位详情、单位主页、职位管理（6 条职位且索引就绪）、收发箱（申请/邀请发送、接受、撤回入口与状态展示、双栏计数）、切换账号无残留，并留存截图                                                                                              | 页面走查已完成；无遗留                                                                                 |
| O-5  | 要求 4「不同城市」核对                                | 招聘会页面以标签展示城市，列表由后端 `ORDER BY event_date DESC, id DESC` 排序，过去日期标注「已结束」；页面没有城市筛选控件；本轮接口回归确认多城市与日期降序                                                                                                                                         | 若验收要求按城市筛选，需新增前后端改动并另提 PR；当前按「展示不同城市、日期降序、过去提示」复验        |
| O-6  | 主包体积提示                                          | 已消除：C03 按路由拆包后主脚本 433.88 kB（gzip 141.55 kB），构建无 >500 kB 提示                                                                                                                                                                                                                       | 已关闭                                                                                               |
| O-7  | B03 求职偏好                                          | **已关闭（2026-12-29 最终验收通过）**：个人中心表单（保存/刷新回填/清除/二次确认）与人才页、「收藏的人才」两处企业展示已接入；验收覆盖未设置隐藏、公开可见（企业 API 可见、管理员不可见）、城市留空显示「不限」、私有立即隐藏且条目/收藏保留、清除后表单清空，以及停用/管理员不展示、不产生额外偏好请求；详见第 10 节 | 已关闭；新增企业展示与冲突刷新回归由本分支提交并在独立库复测通过 |
| O-8  | 测试数据清理                                          | 2026-12-28 回归数据已用 SQL 清理（用户 4、职位 7/8、邀请 3/5/6、申请 1/3/4、向量）；2026-12-29 最终验收改用独立空库 `jobmatc_d_accept4`，不触碰开发库与演示种子，审计日志按只追加原则保留在各验收库内 | 演示前如需纯净审计，请使用独立空演示库而非清理现有库                                                  |

## 9. 复验结论（D 视角）

- 看板要求 1（个人求职）中 D 复测部分：接口回归覆盖申请提交 201、重复 409、撤回 200、越权处理 403、企业接受/拒绝 200、跨企业处理 404、双方统计一致；页面层已在独立彩排完成投递申请、接受邀请、双栏计数展示与账号切换无残留。2026-12-29 最终验收补齐偏好四态（未设置/公开/私有/清除）、企业两处展示与 40900 刷新不重发（第 10 节）。通过。
- 看板要求 2（企业招聘）：人才页邀请本轮复验通过——只能对开放职位发邀请、两家企业交叉访问被归属校验拦截（404）、重复 409、权限 403、非法状态 400、企业撤回 200、关闭职位不出现在推荐结果；企业不能替求职者处理邀请（403）；统计口径一致。页面层完成邀请发送、接受申请与状态回显。通过。
- 看板要求 3（就业指南）：1501 字长文创建后完整返回，修改、分类筛选、删除（后 404）正常；页面层完成 8 段长文换行完整显示、分类切换与编辑生效；普通用户写操作 403。通过。
- 看板要求 4（招聘会不同城市、日期排序、过去场次提示）：接口回归确认多城市与日期降序，非法日期 400（40061）；页面层确认北京/天津/广州三城市标签、日期降序、过去场次「已结束」与编辑保存；页面无城市筛选，见 O-5。展示与排序通过，城市筛选未提供。
- 看板要求 5（后台管理）：管理员编辑资料回读一致、停用即时生效（旧会话 403/40301）、停用后登录拒绝、恢复后旧令牌 401/40102、重新登录成功；资讯/招聘会/兼职增改删与刷新正常；匿名 401、普通角色写操作 403、非管理员访问后台被拒；审计可查各动作。页面层与接口层均通过。
- 看板要求 6（实时语义推荐）：`hash-v1` 链路（返回 3 条、空文本 400、企业 403、页面展示占位警告）通过；真实模型已由 D 在本机独立复验（第 6 节，O-2 关闭）。
- 历史项：D01 后台编辑与账号恢复（PR #4）、人才页邀请（PR #7）均已合入并复验；本轮新发现产品缺陷 0 条；测试脚本/环境问题与交付产物问题（E-1~E-5，见 [test-evidence.md](test-evidence.md)）均已修正并复测；仓库内嵌前端旧产物（E-3）已按当前源码重建并提交。
## 10. 2026-12-29 最终交付验收（偏好展示、邀请冲突刷新与三角色复测）

### 10.1 环境与版本

- 代码基线：`main` `a8e82a5`（含 PR #15 求职偏好接口/个人表单与 PR #17 邀请统计、40900 冲突刷新）+ 最终交付分支 `feat/d-preference-display-invite-refresh`（PR #19，合并提交 `08dd3b2`）。
- 数据库：本机便携 PostgreSQL 16.4 + pgvector 0.8.6，`127.0.0.1:55432`；验收使用独立空库 `jobmatc_d_accept4`，按顺序执行 11 组迁移至 goose 版本 4 并播种三次演示账号（`seeker@demo.local`、`employer@demo.local`、`admin@demo.local`，密码 `demo1234`），验收过程新注册第二家企业 `emp2-accept@demo.local`。
- 服务：当前源码重新构建内嵌前端 `server/internal/webui/dist` 后编译 `server/bin/server-d.exe`，监听 `127.0.0.1:18085`，`APP_ENV=development`、`EMBEDDING_PROVIDER=hash`、`EMBEDDING_MODEL=hash-v1`、`EMBEDDING_DIM=256`、`SEED_DEMO=true`。
- 自动化脚本：Playwright（playwright-core + 本机 Microsoft Edge 无头模式，1440×900）执行 `docs/final-acceptance.js`，原始结果 `docs/final-acceptance-report.json`；执行记录见 [rehearsal-record.md](rehearsal-record.md) 末节。

### 10.2 自动化检查（D 本机，2026-12-29）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 前端代码规范 | `npm run lint` | 退出码 0，无报错 |
| 前端单测 | `npm run test` | **19 个测试文件、71 条用例全部通过**；较上一轮新增 25 条，其中 `TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条 |
| 前端构建 | `npm run build` | 通过；按路由分包（含新增 `TalentPreferenceDisplay` 分包） |
| 内嵌前端 | `npm run build -- --outDir ../server/internal/webui/dist --emptyOutDir` | 成功，`server/internal/webui/dist` 已按最新源码重建并随分支提交 |
| 后端静态检查 | `go vet ./...` | 无输出，退出码 0 |
| 后端测试（测试库） | `go test -count=1 ./...`（`TEST_DATABASE_URL` 指向 `jobmatc_test`） | 8 个含测试包全部 `ok`；顶层测试 **34 个 PASS、0 SKIP**，`PASS` 记录 59 条 |
| 后端 Lint | `golangci-lint run ./...` | 0 issues |
| 后端编译 | `go build -o bin\server-d.exe ./cmd/server` | 通过 |

本轮前端实现要点：新增 `web/src/features/talents/TalentPreferenceDisplay.tsx`，仅当当前用户为启用状态的企业且偏好 `visibility === 'employers'` 时渲染「求职偏好」标签区（目标职位、期望城市 `trim()` 为空时显示「不限」、可见范围「向认证企业公开」）；其他角色、停用账号、私有或缺少偏好时返回 `null` 且不发起偏好请求。人才页列表接入该组件；`InviteModal` 在 40900 冲突时失效 `['invitations']` 与 `['my-stats']`、保留弹窗与附言、提示错误且不自动重发。个人中心「收藏的人才」接入同一组件。

### 10.3 独立库真栈验收（26 步、81 项检查，0 失败）

`docs/final-acceptance.js` 在 `jobmatc_d_accept4` 上执行 26 个步骤，汇总 **checks=81、failures=0、consoleErrors=0、pageErrors=0、badResponses=0**；因脚本刻意触发重复邀请 409，浏览器网络层产生的 1 条预期内 console error 单独计入 expectedConsoleErrors，不计为缺陷。

**A. 求职偏好展示与隐私四态（a1–a9 截图）**

| 场景 | 预期 / 实际结果 |
| --- | --- |
| 未设置偏好 | 人才页卡片不显示求职偏好标签；API 对企业返回空偏好 |
| 公开偏好（目标职位 + 期望城市） | 企业人才页显示「求职偏好」及目标职位、城市、可见范围；企业 API `GET /api/talents` 可读到公开偏好；管理员 API 与页面均不可见 |
| 期望城市留空 | 企业页面城市位置显示「不限」 |
| 切换为私有 | 页面立即隐藏偏好；人才条目与收藏关系仍保留（`GET /api/talents`、`GET /api/favorites?type=talent` 行为断言） |
| 清除偏好 | 个人中心表单回到空值；企业两处均不显示 |
| 管理员人才页 | 不显示偏好且不显示邀请按钮 |
| 企业收藏人才 | 「收藏的人才」卡片显示同一公开偏好；私有/缺失时隐藏 |
| 停用或非企业身份 | 不展示偏好，不推断、不请求偏好接口（由 Vitest 用例覆盖） |

**B. 企业邀请与 40900 冲突恢复（b1–b4 截图）**

| 场景 | 预期 / 实际结果 |
| --- | --- |
| 首次向人才发送邀请（附言） | 201 创建成功，个人统计与邀请列表刷新 |
| 同一职位重复邀请 | 409 + `code=40900`；浏览器窗口内 POST 仅 1 次（不自动重发）；弹窗与已填附言保留，截图含 toast「资源冲突或重复」；前端失效 `['invitations']` 与 `['my-stats']` 后展示最新状态 |
| 离开人才页后通过收发箱/个人中心入口 | `/intents` 发出的招聘邀请 1 条、`/profile` 发出的招聘邀请 1 条；企业/求职者双方 `GET /api/invitations` 返回同一 id，双方统计各 1 |
| 无开放职位 | 邀请弹窗提示并禁用「发送邀请」 |
| 附言 501 字 | 接口返回 400 / `code=40000`，页面按附件限制阻止发送 |
| 权限与边界 | 管理员/求职者调用邀请接口 403；两家企业跨改与跨用职位均被拒绝（403/404），`/api/jobs/mine` 仅返回本单位职位 |

**C. 三角色全流程与系统验收（c0–c12 截图）**

| 场景 | 预期 / 实际结果 |
| --- | --- |
| 新注册企业乙 `emp2-accept@demo.local` | 201；两家企业职位、申请、邀请互相隔离 |
| 求职者投递、企业处理 | UI 投递申请，企业接受/拒绝/撤回；求职者接受/拒绝邀请、撤回申请、撤回邀请均成功回显 |
| 统计口径 | 求职者 `intentsSent=3`、`invitationsReceived=4`；企业甲 `jobsPublished=6`、`intentsReceived=1`、`invitationsSent=2`、`favorites=1`；企业乙 `jobsPublished=2`、`intentsReceived=2`、`invitationsSent=2` |
| 关闭职位 | 不再接受新申请/邀请；历史申请与邀请记录仍保留可查 |
| 语义推荐（hash-v1） | 结果按相似度降序（0.35058、0.1675、0.1616、0、0、-0.033）；关键词查询「做过推荐系统」返回 0 条，语义查询返回 6 条；已关闭职位 id 7、4 被排除；UI 推荐卡片可跳转职位详情 |
| 后台资料与停用恢复 | 管理员编辑用户资料回读后还原；停用 `emp2` 后旧令牌请求返回 401/403（40301），重新登录 403/40301；恢复后旧令牌仍失效、重新登录 200；普通用户写操作 403、匿名 401 |
| 内容管理 CRUD | 资讯、招聘会、兼职增改删成功；招聘会非法日期 400；刷新后列表一致 |
| 审计日志 | API 包含 `preference.update`/`preference.delete`、`admin.user.disabled`、`admin.user.profile.update`、`news.*`/`jobfair.*`/`parttime.*`；UI 审计页首屏展示最新记录（每页 8 条，完整动作由 API 校验） |

> 关于真实模型：本节推荐验证使用 `hash-v1` 占位模型，只证明链路、排序与过滤；真实语义效果以第 6 节 D 本机 B04 独立复验（语义 Recall@3/MRR@3=1.00）为准，不将 hash 结果表述为语义效果。

### 10.4 验收脚本、报告与截图

- 脚本：`docs/final-acceptance.js`（工作副本 `D:\ruanjian\d-regression\ui\final-acceptance.js`）。
- 结果：`docs/final-acceptance-report.json`（26 steps / 81 checks / 0 failures / 0 console errors / 0 page errors / 0 bad responses）。
- 截图：`docs/screenshots/final-2026-12-29/` 共 **26 张**，按 `a1–a9`（偏好四态与两处展示）、`b1–b4`（重复邀请冲突、附言保留、邀请记录与禁用态）、`c0–c12`（三角色流程、关闭职位历史、推荐 hash 与详情、内容 CRUD、审计）编号。
- 脚本执行期间的兼容性修正：Ant Design Tabs 隐藏面板仍保留 DOM，条目选择器改为 `.ant-tabs-tabpane-active .ant-list-item`；偏好保存按钮采用精确匹配避免命中「清除已保存偏好」；409 冲突的网络错误日志按预期单列统计。均仅为测试脚本调整，不改产品断言。

### 10.5 Docker 本机冷启动验收（O-1，已关闭）

- 环境：Windows 11 x64（26300.10251）；通过官方渠道安装 WSL 3.0.5（官方 MSIX bundle，SHA-256 `98cb1219…93a5` 校验一致）与 Docker Desktop 4.103.0（官方安装包，SHA-256 `f4466956…9f81a` 校验一致）；Docker Engine 29.10.2、Compose v5.8.1。`VirtualMachinePlatform` 与 `Microsoft-Windows-Subsystem-Linux` 已启用，系统重启后 WSL2 与 Docker 引擎正常启动。
- 独立空卷冷启动：`docker compose -p jobmatc-d-coldstart up -d --build --wait` 构建并启动成功；随后 `down -v` 清空数据卷再 `up -d --wait`，12 s 内 `db`（pgvector/pgvector:pg16）与 `app` 均 healthy。宿主端口设 `POSTGRES_HOST_PORT=45432`、`SERVER_PORT=48082`，未占用 5432/18080；`SEED_DEMO=true`、`EMBEDDING_PROVIDER=hash`、`EMBEDDING_MODEL=hash-v1`。
- 启动日志：goose 依次执行 `00001_init.sql` 至 `00004_seeker_preferences.sql`，输出 `successfully migrated database to version: 4`，并生成 6 条职位向量。`/healthz` 返回 `{"code":0,"message":"ok","data":{"db":"up","embedding":"hash-v1","embeddingDim":256,"status":"ok",...}}`；首页 HTTP 200（含 `id="root"`，标题 `semantic-job-matc · 语义职位推荐`）；`/swagger/index.html` HTTP 200。
- 三角色接口回归：在空卷新库执行 `run-docker.ps1`（由 `run.ps1` 仅改基址为 `http://127.0.0.1:48082`），**63 项检查全部 PASS、0 失败**（原始输出见 [docker-coldstart-results.txt](docker-coldstart-results.txt)）。覆盖三个演示账号登录；注册企业乙并发布职位；邀请与申请全状态流转及越权/跨企业隔离（403/404/409）；关闭职位不出现在推荐；管理员编辑资料/停用恢复与旧令牌失效；资讯/招聘会/兼职 CRUD 与非法日期校验；审计日志；hash-v1 推荐模型标识及空文本 400、企业 403。
- 环境说明：本机 Docker Hub DNS 不可直连，构建前经镜像源 `docker.1panel.live` 预拉 `pgvector/pgvector:pg16`、`node:22-alpine`、`golang:1.27.5-alpine`、`alpine:3.20` 并按官方名 tag；`proxy.golang.org` 本机拒连，构建时临时设置 `GOPROXY=https://goproxy.cn,direct`，仓库 `Dockerfile` 未改动。上述仅为本机环境绕过，不改变镜像内容与断言。
- 结论：O-1 关闭；容器冷启动现由 D 本机空卷实测、A 候选环境记录与 CI `integration` 三方共同证明。

### 10.6 最终验收结论

- 2026-12-29 最终交付版本在独立空库真栈上 81 项检查全部通过、26 张截图留存、未预期 console/page error 与失败响应均为 0；本机 Docker 空卷冷启动另完成 63 项三角色接口回归、0 失败；新发现产品缺陷 0 条。
- **O-7（B03 求职偏好）关闭**：四态与两处企业展示、管理员/停用不可见、清除保留条目与收藏均已实测通过。
- **O-1（D02 Docker 本机冷启动）关闭**：官方 WSL 3.0.5 + Docker Desktop 4.103.0 下独立项目空卷启动 db/app 双 healthy，`/healthz` db=up、首页与 Swagger 200，三角色接口回归 63 项 0 失败。
- 仍需人工完成：正式答辩前四位成员按 [report.md](report.md) 6.3 与 [rehearsal-record.md](rehearsal-record.md) 组织一次现场口头彩排。
