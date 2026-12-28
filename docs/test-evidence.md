# 系统测试证据（可复查）

维护人：毛兆乾（D） · 2026-12-28 · 代码基线：`main` `25b5148` + 本分支 `docs/d-post-merge-regression`（提交 `a444728` 及后续文档/内嵌资源提交）

本文件对应待办 02「整理可复查的系统测试证据」，把环境与版本、用例与缺陷、三角色验收范围集中列在一处。详细断言与逐条结果见 [test-report.md](test-report.md)、[rehearsal-record.md](rehearsal-record.md) 与 `docs/screenshots/`（19 → 30 张实机截图）。所有账号均为开发模式演示账号，未使用真实简历、密钥或口令；演示口令仅 `demo1234` 为仓库公开的演示约定。

## 1. 环境与版本

| 记录项 | 内容 |
| --- | --- |
| 代码版本 | `main` `25b5148`（PR #9、#10 合入后）；本次测试修复提交 `a444728`（`JobFairsPage.test.tsx` 5 处 `findBy*` 超时），以及同一分支上重建内嵌前端产物与交付文档提交 |
| 操作系统 | Windows 11 x64，内部版本 26300.10251 |
| 工具链 | Go 1.27.5；Node.js 22.24.0 / npm 10.9.9；PostgreSQL 16.4；pgvector 0.8.6；goose-db 3.29.0；e2e 驱动 playwright-core 1.66.1 + 本机 Microsoft Edge（无头，1440×900） |
| 真实模型评测环境 | Python 3.11.9；numpy 1.24.3；onnxruntime 1.20.1（CPU，4 线程）；tokenizers 0.21.4；模型 `Qwen3-Embedding-0.6B-q4-c25a394-256`（Q4 ONNX，256 维），`tokenizer.json` SHA-256 `def76fb0…b4b50a`、`model_q4.onnx` SHA-256 `8be554b3…daa428` 与适配器内置校验值一致；运行于 `127.0.0.1:18563`，仅用于独立 `jobmatc_test` 临时 schema |
| 部署方式 A（默认演示） | 单二进制 `server/bin/server-d.exe`（由当前源码 `go build`，内嵌当前前端产物），开发模式，监听 `127.0.0.1:18080`，`DATABASE_URL` 指向开发库 `jobmatc`（迁移 00004），`EMBEDDING_PROVIDER=hash`、`EMBEDDING_MODEL=hash-v1`、`EMBEDDING_DIM=256`、`SEED_DEMO=true`；启动命令见 [report.md](report.md) 第 7 节 |
| 部署方式 B（独立彩排） | 空库 `jobmatc_rehearsal` 重新执行 `goose-db up` 至 00004，由同一 `server-d.exe` 在 `127.0.0.1:18081` 以开发模式启动并自动播种三演示账号；经管理员接口补一条往期广州招聘会（2020-01-01）作为「已结束」与多城市样本 |
| 部署方式 C（CI / 容器） | GitHub Actions `backend` / `frontend` / `integration` 三 job；A 在候选环境执行 `docker compose up --build --wait` 独立项目空卷冷启动（见 [platform-acceptance.md](platform-acceptance.md)）；D 本机 Docker Desktop 因系统虚拟化功能未启用安装回滚，未在本机复跑（O-1） |
| 测试时间 | 2026-12-28：接口回归约 15:57；三角色只读走查 16:17–16:18；B04 评测 16:19（两轮）；独立环境彩排 16:27–16:28 |

## 2. 用例与缺陷

### 2.1 检查汇总

| 检查 | 命令 / 入口 | 结果 | 证据 |
| --- | --- | --- | --- |
| 后端静态与测试 | `go vet ./...`、`go test -count=1 ./...` | vet 无输出；8 个含测试包 `ok`（32 个顶层测试） | [test-report.md](test-report.md) 第 2 节 |
| 前端 lint / 测试 / 构建 | `npm run lint`、`npm run test`、`npm run build` | lint 0；16 文件 46 条全过；主脚本 433.88 kB（gzip 141.55 kB），无 >500 kB 警告 | [test-report.md](test-report.md) 第 3 节 |
| 接口回归 | `D:\ruanjian\d-regression\run.ps1`（59 条）+ 兼职修正数据重测（3 条） | 60 项全部符合预期；新发现产品缺陷 0 | [test-report.md](test-report.md) 第 5 节；`D:\ruanjian\d-regression\results.txt` |
| 真实模型独立复验（B04） | `go test -tags=evaluation ./internal/app -run 'TestQwenEvaluation\|TestMetrics' -count=1 -v` | 两轮均 PASS；Recall@3/MRR@3 语义 1.00 / 关键词 0.25 | [test-report.md](test-report.md) 第 6 节；`D:\ruanjian\d-regression\b04-run1.txt`、`b04-run2.txt` |
| 三角色浏览器走查（开发库只读） | `D:\ruanjian\d-regression\ui\walkthrough.js` | 19 步、19 张截图；console error 0、失败响应 0 | `walkthrough-report.json`；`docs/screenshots/01–07` 等 |
| 独立环境彩排（完整业务流程） | `D:\ruanjian\d-regression\ui\rehearsal.js` | 30 步、30 张截图、耗时 78 s；console error 0、失败响应 0；资料编辑/停用恢复/长文资讯/招聘会编辑/双向意向全部生效并留审计 | [rehearsal-record.md](rehearsal-record.md)；`rehearsal-report.json` |

### 2.2 缺陷与问题记录

| 编号 | 现象 | 分类 | 定位与处理 | 复测 |
| --- | --- | --- | --- | --- |
| E-1 | 接口回归脚本 3 条兼职写入用例返回 400 | 测试脚本数据问题，非产品缺陷 | 脚本 `description='资料整理'` 仅 4 字，触发后端 `partTimeRequest` 的 `required,min=5,max=400` 校验；改为合规描述（「资料整理与现场引导参会」） | 重测发布 201、修改 200、删除 200、列表回读正确，通过 |
| E-2 | Vitest 并发跑时 `JobFairsPage.test.tsx` 第 135 行 `findByText` 偶发 1000 ms 超时 | 测试稳定性（非产品缺陷） | 单文件重跑 3 条通过，确认非断言问题；给该文件 5 处 `findBy*` 显式加 `{timeout:5000}` | 复跑 16 文件 46 条全过；代码已提交 `a444728` |
| E-3 | 直接 `go build` 后访问 `/jobs/1` 页面空白；仓库跟踪的 `server/internal/webui/dist` 仍是旧版单文件构建（`index-CzRbR9-8.js` 1.29 MB），缺少 PR #10 的路由与页面 | 交付产物未同步（已修复） | 按 `scripts/build-web.sh` 等价方式用当前源码重建 `server/internal/webui/dist`（34 个按路由分包资源，主脚本 433.88 kB）并随本分支提交；README/report 的复现命令均先重建再编译 | 重建后 `server-d.exe` 三角色 19 步与彩排 30 步全部通过 |
| E-4 | 全新种子库管理员编辑资料后回读校验曾失败一次 | 彩排自动化脚本等待时机问题，非产品缺陷 | 弹窗打开后资料异步加载未完成即读取输入框；脚本改为等待加载完成再取值，未改产品代码 | 重置独立库重跑彩排，`adminEditPersisted=true`，恢复原简介成功 |
| E-5 | 首轮接口冒烟曾因 `goose-db` 不在 PATH 报 `executable file not found` | 本机环境问题 | 将 `C:\Users\Mzq\go\bin` 加入 PATH | 重跑通过 |

**结论：本轮产品缺陷 0 条；测试脚本/环境问题 3 条已修正并复测；交付产物问题 1 条（E-3）已修复并提交。**

## 3. 三角色验收路径（页面 + 接口）

| 角色 | 已完成路径（实际执行） | 结果与证据 |
| --- | --- | --- |
| 访客 | 浏览公开职位与详情（有登录提示）、查看单位主页、就业指南切换「热点资讯」分类、招聘会三城市（北京 / 2027-01-11、天津 / 2027-01-04、广州 / 2020-01-01 且标「已结束」）按日期降序；访问 `/admin`、`/talents`、`/jobs/manage` 均重定向 `/login` | 截图 01–06；`rehearsal-report.json` checks |
| 求职者 | 登录、维护资料、关键词/语义推荐（`hash-v1` 占位警告与相似度展示）、向职位 1 发送附言申请、查看「我的申请（1）」、在「收到的邀请（1）」接受企业邀请；退出后 `sjm_token` / `sjm_user` 清空；再次登录无上一账号残留；访问 `/recommend` 正常、访问 `/admin` 被拒 | 截图 07–11、17–19；`walkthrough-report.json.storageChecks` |
| 招聘企业 | 登录（菜单无「后台管理」「语义推荐」）、个人中心显示企业名称、人才查询、邀请弹窗只列本单位开放职位并向人才发送附言邀请（落库 `invitation id=1`）、「收到的申请（1）」接受申请落库 `accepted`、「发出的邀请（1）」可见、职位管理显示本单位 6 条职位且向量索引已就绪、「个人中心」无求职者简历字段 | 截图 12–16；数据库核对 `job_intents id=1 accepted`、`recruitment_invitations id=1 accepted` |
| 管理员 | 后台统计（用户 3、职位 6、向量 6 等）、编辑求职者简介保存并回读一致后还原原值、停用求职者后企业/求职者登录接口返回 403、恢复后登录 200、发布 8 段长文资讯（职场资讯）并完整换行显示、编辑标题成功且不出现在热点资讯分类、招聘会编辑说明保存生效、审计日志含 `admin.user.profile.update`、`admin.user.disabled`、`news.create/update`、`jobfair.create/update`、`intent.*`、`invitation.*`；刷新后数据保持 | 截图 20–30；`rehearsal-report.json` checks 全部为 true |
| 接口层（脚本） | 两家企业交叉访问（甲用乙职位邀请 404、关闭职位邀请 404 且不进推荐）、邀请/申请 201/409/400/403/404 校验、空附言与 501 字、非法状态、撤回/接受/拒绝越权、双方统计一致、匿名 401 与普通角色 403、非法招聘会日期 400（40061）、1501 字长文、审计、hash 推荐 200/空文本 400/企业 403 | [test-report.md](test-report.md) 第 5 节 60 项全部符合预期 |
| 真实模型（B04） | 「做过推荐系统」关键词无命中 vs 语义 Top-3 为个性化算法 1、用户增长算法 6、后端 4；对照「财务核算」2,5,1、「开发浏览器端交互界面」3,4,1、「搭建高并发服务端 API」4,3,1、「擅长法式甜点烘焙」仍返 1,6,2；关闭职位 7 不出现；空文本 400；两轮排名/分数一致 | [test-report.md](test-report.md) 第 6 节；`b04-run1.txt`、`b04-run2.txt` |

## 4. 尚未验证的步骤与影响

| 未验证项 | 现状 | 影响与下一步 |
| --- | --- | --- |
| D02 本机 Docker Compose 冷启动 | D 本机 Docker Desktop 安装因 Windows 虚拟化功能（VirtualMachinePlatform）未启用回滚；KB5143579 累积更新已下载待安装，需用户安装并重启后再启用功能、重装 Docker Desktop。Compose 冷启动已由 A 在候选环境验证、CI `integration` 通过 | 不影响当前单二进制演示与本地彩排；待系统补丁/重启完成后由 D 补本机 `docker compose up --build --wait`、三角色容器内操作记录并交 A 验收（O-1） |
| B03 求职偏好三态（未公开 / 公开 / 撤销公开） | 仅迁移 00004、隐私函数与迁移测试已合入；HTTP 接口尚未实现、前端未接入 | 不纳入本轮测试范围；接口上线后补跨账号与三态验证（O-7） |
| 真实模型接入页面演示 | 真实模型评测在 `evaluation` 构建标签下经真实路由 + 适配器完成；默认运行的服务仍是 `hash-v1` | 答辩演示真实模型效果时使用 `b04-run*.txt` 与 `platform-acceptance.md` 记录，或按 `embedding-evaluation.md` 临时切换配置并重建索引；不得把 `hash` 结果说成语义效果（O-2） |
| 招聘会按城市筛选 | 页面仅以标签展示城市，无筛选控件 | 现有验收按「展示不同城市、日期降序、过去提示」通过；若要求筛选需另提改动（O-5） |
| 现场人工彩排与讲解 | 两次彩排由 D 用脚本化浏览器执行并计时、截图；未组织四位成员现场口头讲解 | 答辩前由 D 按 [report.md](report.md) 6.3 演示脚本走一遍并记录现场缺陷与截图 |

## 5. 证据文件索引

| 类别 | 路径 | 说明 |
| --- | --- | --- |
| 截图 | `docs/screenshots/01-guest-jobs.png` … `30-admin-audit.png` | 独立彩排库实机截图 30 张；对应步骤见 [rehearsal-record.md](rehearsal-record.md) |
| 接口回归 | `D:\ruanjian\d-regression\run.ps1`、`results.txt` | 59 条接口检查脚本与原始输出（3 条重新数据说明在本文件 E-1） |
| B04 评测原始日志 | `D:\ruanjian\d-regression\b04-run1.txt`、`b04-run2.txt` | 两轮 `TestQwenEvaluation` / `TestMetrics` 的 `-v` 输出 |
| 浏览器自动化 | `D:\ruanjian\d-regression\ui\walkthrough.js`、`rehearsal.js`、`walkthrough-report.json`、`rehearsal-report.json` | 走查与彩排脚本、页面检查项与控制台/失败响应记录 |
| 模型与适配器 | `D:\ruanjian\qwen-model\{tokenizer.json,model_q4.onnx}`（SHA-256 已校验） | 模型文件不入库；按 [embedding-evaluation.md](embedding-evaluation.md) 复现 |
| 文档 | [test-report.md](test-report.md)、[rehearsal-record.md](rehearsal-record.md)、[design-diagrams.md](design-diagrams.md)、[platform-acceptance.md](platform-acceptance.md)、[embedding-evaluation.md](embedding-evaluation.md) | 测试报告、彩排记录、设计图、平台验收、B04 评测（含 D 复核附录） |