# 题目 3 项目看板与答辩安排

维护人 李响（A） · 2026-12-29 · API 0.4.0 · 数据库 00004 · [平台验收记录](platform-acceptance.md) · [答辩讲稿与彩排表](platform-defense.md)

**当前交付基线为 `1565ae5`。** [PR #19](https://github.com/chiyan11/semantic-job-matc/pull/19) 已合入，企业偏好展示与邀请冲突刷新已进入主分支。PR #20 同步了合入记录。下方各轮历史记录保留当时的结论。

本页按指导书题目 3 的五项基本要求和 AI 第 6 项跟踪。状态依据仓库实现与本次本地测试，未收到的同学评审、外部服务评测或现场演示不计为完成。任务编号是仓库内引用，未向外部平台建单。

## 当前验收范围

| 要求 | 已有能力 | 缺口和验收方法 |
| --- | --- | --- |
| 1 个人求职 | 资料、简历、统计、职位查询、收藏和申请；B03 求职偏好读写、个人中心表单与企业两处展示已接入 | 2026-12-29 D 最终验收通过：偏好未设置/公开/城市空=不限/私有/清除四态、企业人才页与收藏人才两处展示、管理员/停用不可见、清除后条目与收藏保留 |
| 2 企业招聘 | 单位资料和统计、快速发布、人才检索和收藏；职位管理、邀请与申请处理已接入；公开偏好仅启用企业可见 | D 最终验收通过：两家企业隔离、409/40900 冲突刷新与不重发、无开放职位禁用发送、501 字 400、关闭职位保留历史、双方邀请与申请状态/统计一致 |
| 3 就业指南 | 职场与热点两类资讯发布、分类浏览、详情接口可用 | D 最终验收通过：长文换行完整、分类筛选与编辑同步、增改删与普通用户 403、非法/匿名拒绝 |
| 4 招聘会 | 日期、地点、场馆和详情可展示，具备发布接口 | D 最终验收通过：多城市、日期降序、过去场次「已结束」、非法日期 400、兼职增改删；无城市筛选控件（O-5） |
| 5 后台管理 | 用户启停和恢复、资料编辑、平台统计、审计、两类资讯/招聘会/兼职的增改删接口与页面已接入 | D 最终验收通过：资料修改回读还原、停用旧令牌 401/403 且登录 403/40301、恢复后旧令牌仍失效新登录 200、普通用户写 403、刷新一致、审计动作齐全 |
| 6 实时语义职位推荐 | 求职者即时查询、同模型过滤、pgvector 余弦排序、重建、Top-K 和版本展示；D 本机独立复验真实模型小样本 | D 最终验收确认 hash-v1 排序、关键词空结果、已关闭职位排除与详情跳转；真实语义效果以 B04 复验（语义 Recall@3/MRR@3=1.00）为准，不将 hash 联调作为语义效果 |

## 任务看板

任务编号的首字母对应[主责成员](../分工详细.md#12-成员与角色一览)。A 为李响，B 为王浩然，C 为宋昊阳，D 为毛兆乾。箭头从交付方指向接收方。

优先级 P0 为课程验收缺口，P1 为集成风险，P2 为体验优化。B、C、D 任务按建议顺序安排，进度由各责任人核实。

| 编号 | 负责人 | 状态 | 交付内容及验收依据 |
| --- | --- | --- | --- |
| A01 | A | 本地通过 | 配置校验、组装、优雅停机路径、空库事务播种，重复启动不重置资料。见 `config_test.go` 和 `TestPlatformAccessAndVisibility` |
| A02 | A | 本地通过 | 00001–00004、偏好默认私有、企业查询、停用隐藏、空表回滚及有数据拒绝降级，见[字段说明](platform.md)及[迁移测试](../server/internal/app/preference_schema_test.go) |
| A03 | A | 本地通过 | 注册角色、JWT、停用与恢复、拒绝访问审计、限流、跨域、上传限制及跨账号缓存验证。相关包 security、middleware、service、handler |
| A04 | A | 本地通过 | 后台资料、统计、重建、审计与三类内容管理，Swagger 0.4.0 和 TS 调用封装。见 `TestAdminContentLifecycle` |
| A05 | A，D 配合 | `1565ae5` 基线重新打包并通过本机验收，待同学评审和现场彩排 | [Windows 与 Compose 验收](platform-acceptance.md)各 81 项通过，另测本机 PostgreSQL 启动、Qwen、权限、迁移保护和恢复。[现场预案](platform-defense.md)已备，未对外发布 |
| B01 · P0 | B → C | 接口已合入 | [单位和职位接口](business.md)。按 employer_id 限定编辑和开闭，修改与旧向量失效原子提交，失败可重试 |
| B02 · P0 | B → C/D | 接口已合入 | [收发箱及状态](business.md)。双向独立去重、原子处理、归属校验、关闭后历史、邀请统计见[业务集成测试](../server/internal/app/business_test.go) |
| B03 · P0 | A → B → C/D | 已关闭（2026-12-29 最终验收通过） | [本人 GET/PUT/DELETE、人才与收藏可见性](business.md#b03-求职偏好)及[跨账号测试](../server/internal/app/preference_test.go)。C 已接个人偏好表单；D 已接人才页与收藏人才两处企业展示，并完成未设置/公开/城市空/私有/清除四态、管理员与停用不可见验收，见 [test-report.md](test-report.md) 第 10 节 |
| B04 · P0 | B → A/D | 已由 D 独立复验 | [真实模型评测记录](embedding-evaluation.md)。含异词、同词、无关、空文本和已关闭对照；D 本机两轮复跑排名、指标与 B/A 一致，见文末「D 独立复核记录」 |
| C01 · P0 | C | PR #15、#17 均已合入；最终页面验收已通过 | 职位详情与单位页、企业职位管理、双向收发箱及操作权限已随 PR #10 合入；个人中心求职偏好表单已随 PR #15 合入。PR #17 新增求职者“收到的招聘邀请”、企业“发出的招聘邀请”，保留原有统计；重复投递与并发处理 40900 后提示并刷新对应列表和个人统计，保留表单或终态、不自动重发（`20002e2`、`c6bd9cf`）。最终交付由 D 补齐两处企业偏好展示并完成 81 项真栈验收（[test-report.md](test-report.md) 第 10 节）。 |
| C02 · P0 | C | 已随 PR #10 合入 | 推荐卡片可定位职位，可选用本人简历；hash-v1 明确显示占位联调警告，真实模型不显示该警告。发布与编辑按 indexed 状态提示索引结果，不承诺必然成功。见 `recommend/RecommendPage.test.tsx` 与 C 本地验证记录 |
| D01 · P0 | D | 已合入 | PR #4 后台编辑及账号恢复、PR #7 人才邀请。浏览器已验证企业选择职位并成功发送邀请 |
| D02 · P1 | D，A 验收 | 已完成（O-1 关闭） | A 环境 Compose 冷启动通过；D 于 2026-12-29 在独立空库 `jobmatc_d_accept4` 完成 26 步/81 项检查/26 张截图真栈验收（偏好四态、邀请冲突、三角色、内容 CRUD、推荐 hash、审计），0 失败，见 [test-report.md](test-report.md) 第 10 节；同日在 WSL 3.0.5 + Docker Desktop 4.103.0 下用独立项目 `jobmatc-d-coldstart` 空卷完成 `docker compose up -d --build --wait`（db/app 双 healthy），三角色接口回归 63 项 0 失败，见第 10.5 节 |
| D03 · P1 | D，全员供稿 | 定稿文档与正式 PPT 已按 2026-12-29 最终验收更新 | [实验报告](report.md)、[测试报告](test-report.md)、[设计图汇总](design-diagrams.md)、[证据索引](test-evidence.md)、[彩排记录](rehearsal-record.md)、[正式答辩 PPT](slides/答辩演示.pptx)；PPT 已更新偏好展示/409 刷新/最新测试数、Docker 冷启动 O-1 关闭与三张验收截图；四位成员现场口头彩排仍待组织 |
| C03 · P2 | C | 已随 PR #10 合入 | Vite 按路由拆包并拆分 React、数据层 vendor，主脚本由约 1.29 MB 降至 433.88 kB（gzip 141.55 kB），消除超过 500 kB 的构建提示；简历附件解析成功后立即回填并刷新资料与统计，明确提示已保存。见 `vite.config.ts`、`profile/ProfilePage.test.tsx` 与 C 本地验证记录 |

## 跨端交接与逻辑改进

1. **A → B**　先升级到 00004。偏好按本人身份读写，企业查询使用 employer_visible_preferences。公开职位查询复用 available_jobs，后台与历史查询按业务使用 jobs。控制职位所有权必须查询发布者 ID，不能依赖客户端传入的公司名称。两类意向独立保留历史。
2. **A → C**　JWT 已升级，历史登录需重登。推荐和简历上传仅 seeker 可调用。已同步路由和菜单权限、切换身份清理缓存、拦截会话失效、避免持久化完整简历，交 C 复核公共层。管理员可查询人才和收藏人才，不能使用求职者推荐。
3. **A → D**　管理接口 PUT 按完整表单提交，不能携带 id、role、resumeText 等多余字段。启用账号须显式发送 disabled=false。按[权限矩阵和联调示例](platform.md)对照后台页面和开发 Swagger 回归。
4. **A/D 发布交接**　按 [发布说明](release.md) 在干净目录验证。不得根据发布请求成功推断向量生成成功，不得使用演示数据库承担线上服务。现有前端登录页展示演示账号，非演示场景上线前应移除提示。
5. **共同建模**　[平台设计](platform.md) 包含组件、部署、持久化对象与时序。小组共同补充实际需求调研、页面原型与完整用例。架构暂维持模块化单体，优先补业务闭环与真实模型实验。

### 第 6 项评测交接

固定一份去标识、人工标注的样本集。示例查询为“做过推荐系统”，正例描述为“熟悉协同过滤、Embedding 召回”，无关对照可选财务核算。正例标题也要避免重复查询短语。先记关键词结果，再记录真实模型 Top-K 和分数。至少包含同义异词、字面命中、无关对照、空文本和已关闭岗位。明确每条查询的相关职位集合。记录 Recall@K（命中相关职位数除以该查询全部相关职位数）和 MRR（首个相关结果排名倒数的均值，未命中计 0），同时写明 K、样本数、模型版本、维度、延迟和失败次数。无相关职位的查询单独报告，避免除零。

### B 接口与应用联调 · 2026-12-29

- 基线 `002d39e`，仅使用已迁移到 00004 的独立 jobmatc_test 运行集成测试。Go 1.27.5 下 gofmt、Swagger 生成、`go vet ./...`、`go test -count=1 -v ./...`、`go test -race -count=1 ./...`、`golangci-lint run ./...` 通过。常规测试 34 个顶层用例，含子测试 59 条通过记录，跳过 0。新增偏好权限和可见性测试。
- 前端同步偏好类型和调用封装。lint、Vitest（16 个文件 46 项）、构建均通过。C/D 接入页面后还需联测缓存与跨账号展示，D 的 O-7 待页面验收后再核销。
- [Qwen 实测](embedding-evaluation.md)包含独立评测复跑及隔离演示库的 8/8 重建。无头 Edge 验证手输经历和本人合成简历的推荐列表、模型标识及首项详情跳转。未更改团队演示库或默认配置。

### B 本地验证 · 2026-12-28

- 在独立 jobmatc_test 执行 00001–00003。Go 1.27.5 下 `go vet ./...`、`go test ./...`、`go test -race ./...`、`golangci-lint run ./...`、后端编译通过。常规测试 30 个顶层用例，含子测试 55 条通过记录，无用例跳过。Swagger 按注解重新生成。
- TypeScript 仅同步类型与调用封装。前端 lint、5 项 Vitest、生产构建通过，保留约 1.27 MB 主脚本警告。C 需按 indexed 更新发布提示，C/D 接入页面并做浏览器回归。
- 本机 Qwen3-Embedding-0.6B Q4、256 维、K=3 两轮排序一致。四条有正例查询的语义 Recall@3、MRR@3 均为 1.00，关键词均为 0.25。无关查询仍返回三个结果。详细数据和限制见 [B04](embedding-evaluation.md)。

### D 本地验证 · 2026-12-28

- D01 已通过 PR #4 合入（`73d9818`）：后台资料编辑与账号恢复、资讯/招聘会/兼职编辑页面及 8 条交互测试；CI frontend、backend、integration 均通过。测试后已还原开发库数据并清理审计记录。
- 人才页邀请（PR #7，`feat/member-d-talents-invite`）：企业从本单位开放职位向人才发送带附言邀请；新增 3 条交互测试，前端 lint/test（7 文件 16 条）/build 通过；开发库接口冒烟 201/403/409/400/404 符合预期并已清理；CI 三项检查通过，已合入 `main`（`4d5661f`）。
- 后端本机复跑：`go vet ./...` 无输出，`go test -count=1 ./...` 在 `jobmatc_test` 上 8 个包全部通过（`goose-db` 需在 PATH）。前端构建主包约 1.29 MB，仍有 >500 kB 提示（归 C03）。
- D02 本机未执行：本机无 Docker 引擎；CI `integration` 已在托管 runner 上完成 `docker compose up --build --wait` 与健康/首页校验，容器内三角色人工回归仍需在具备 Docker 的机器补做。
- D03 产出：[测试报告](test-report.md)（环境、实测结果、未验证项 O-1 至 O-7）与[实验报告与答辩材料](report.md)（需求规格、设计规格、实现说明、贡献与来源、PPT 大纲、演示脚本、复现命令）。B04 真实模型未独立复验，结论引用成员 B 的记录；C01/C02 合入后需补页面回归。

### C 本地验证 · 2026-12-28

- 在 `feat/c-job-seeker-workflows` 上合入最新 `origin/main`（`ef1ad11`）后复验。已完成职位详情与单位公开主页、企业职位编辑与开闭、发布索引状态提示、求职申请与招聘邀请双向收发箱及状态操作、推荐卡片定位职位与占位警告、简历附件上传成功后回填并提示已保存；推荐可选本人简历，真实模型不显示占位警告。个人偏好依赖 B03 正式接口，尚未接入，C01 暂按部分完成记录。
- 合入后分别将开发库 `jobmatc` 与独立测试库 `jobmatc_test` 升级到 `00004`，重启后端并确认 `/healthz` 为 `db=up`、`embedding=hash-v1`、`embeddingDim=256`。带 `TEST_DATABASE_URL` 复跑 `go vet ./...` 和 `go test -count=1 ./...`，全部有测试的包通过；本轮未修改后端业务代码。此结果仅验证接口与前端联调，不代表真实语义模型效果或独立复验 B04。
- 前端 `npm run lint` 通过；`npm run test` 为 **16 个测试文件、46 项测试全部通过**；`npm run build` 成功转换 1606 个模块，主脚本 `index-D3IURjUb.js` 433.88 kB（gzip 141.55 kB），React vendor 163.28 kB、data vendor 112.62 kB，各页面独立按需加载，超过 500 kB 警告已消除。测试 stderr 仍有 React Router future flags、他人页面 antd `destroyOnClose` 弃用及 Upload 循环引用提示，均非本轮测试失败。
- 无头 Chrome 页面回归 7 步通过：访客看职位详情且无求职操作并进入单位主页；求职者登录、打开申请弹窗并取消；推荐返回 Top-5 且显示 `hash-v1` / `hash 占位联调` 与非真实语义提示、首条可定位职位；申请/邀请双栏与本人简历回填；企业登录查看本单位 6 条职位、打开编辑回填并取消；退出后访客访问职位管理重定向登录。失败网络响应与浏览器错误均为空，未保存测试数据修改。
- 补充同一浏览器会话切换账号回归：求职者加载 Top-5 后退出，`sjm_token` 与 `sjm_user` 均清空；随后登录企业账号，个人中心表单显示“企业名称=星云科技”且不存在求职者资料字段，访问 `/recommend` 被导航守卫送回职位页；再访问职位管理可见本单位 6 条职位；最终退出再访问职位管理重定向登录且不显示前账号内容。该段全程无 HTTP ≥ 400 与浏览器错误。
- 以上前端改动提交于 `c5a67da`，已通过 [PR #10](https://github.com/chiyan11/semantic-job-matc/pull/10) 由仓库维护者合入 `main`，合并提交为 `25b5148`；该 PR 的 GitHub Actions frontend、backend、integration 检查在推送与 PR 事件中均通过。个人偏好仍依赖 B03 正式接口，C01 保持部分完成；D 需在最终合入版本完成三角色全流程回归与现场记录，B03 接口落地后由 C 接个人偏好并补充跨账号/公开撤销联测。

### C 本地验证 · 2026-12-29（个人偏好接入）

- 拉取最新 `origin/main`（`d6bc7db`，含 B03 的 PR #14 与 `2b99629`），从该提交新建 `feat/c-job-seeker-preferences`。个人中心增加独立的求职偏好卡片：仅求职者显示；本人通过现有认证封装调用 GET/PUT/DELETE，表单默认“仅自己可见”，选择“向认证企业公开”后保存；提示会明确说明管理员始终不可见、撤销后立即隐藏。目标职位去除首尾空白后须为 2–100 个字符，期望城市去除首尾空白后不超过 50 个字符（留空不限），公开范围必选；保存成功后按服务端响应回填并提示，清除须二次确认，成功后回到空表单和默认私有状态。
- 本轮只修改前端 C 范围：`web/src/features/profile/ProfilePage.tsx`、`SeekerPreferenceCard.tsx` 及对应测试、`web/src/shared/auth/AuthContext.test.tsx`；未改后端、迁移或接口契约。本地用既有可移植 PostgreSQL 16.16/pgvector 0.8.7 实例的 55432 端口，迁移 `00004` 已应用；未动占用本机 5432 的 Windows PostgreSQL 服务。联调后端 `18080`、前端 `5173` 均为本轮最新源码。
- 本轮实际结果：`npm run lint` 通过；`npm run test` 为 **17 个测试文件、54 项测试全部通过**；`npm run build` 成功转换 1607 个模块，主脚本 433.89 kB（gzip 141.54 kB），无超过 500 kB 的提示。组件测试覆盖默认私有、空值及边界校验、去空白后保存、保存回显、服务端失败回显且无成功提示、清除确认与取消、查询失败重试；AuthContext 测试确认切换身份时清除旧偏好查询缓存、企业账号不请求偏好接口。
- 在真实开发栈用无头 Chrome 完成 8 步回归：未保存时为默认私有且不可清除；输入 ` a ` 由客户端校验拒绝；填写带首尾空格的 `Go 后端工程师`、`上海` 并公开，真实 PUT 返回 200 后回填去空白值；刷新经真实 GET 回填；退出时清空认证存储，企业个人中心不显示偏好且不请求偏好接口；切换企业再切回原求职者仍取回原值；确认清除后真实 DELETE 返回 200 并恢复空表单/默认私有；再次刷新服务端为空。回归结束后 `seeker_preferences` 为空，未留测试数据；除项目既有 `favicon.ico` 404 外，无未捕获页面异常或 API 失败响应。该证据验证页面与缓存接线，不替代 D 的人才页展示/撤销公开页面验收，也不表示重新执行了真实语义模型评测。
- 以上改动提交于 `38ef4e8`，已通过 [PR #15](https://github.com/chiyan11/semantic-job-matc/pull/15) 由仓库维护者合入 `main`，合并提交为 `f71d07d`；该 PR 的推送与 `pull_request` 事件中 frontend、backend、integration 检查均通过。最终发布前的内嵌前端重建、企业人才页展示与撤销公开验收、三角色全流程现场记录仍由 A/D 按发布流程完成。

### C 本地验证 · 2026-12-29（邀请统计、冲突恢复与回归交付）

- 按《个人中心与收发箱剩余工作报告》在 `feat/c-profile-invite-stats-conflicts`（基线 `15796c3`）完成 C 范围修改，未改后端、迁移或 D 负责的页面。`ProfilePage.tsx` 复用 GET `/api/stats/me`：求职者四项为已发送求职意向、简历文本字数、收到的招聘邀请、我的收藏；企业四项为已发布职位、收到求职意向、发出的招聘邀请、我的收藏。`http.ts` 的 `ApiError` 保留消息、HTTP 状态和业务码，`isConflictError` 只识别 40900，不按错误文案猜测。`ApplyIntentModal.tsx` 遇 40900 提示后失效 `intents` 与 `my-stats`，保持弹窗和已填附言，不自动重试；`IntentsPage.tsx` 遇 40900 同时失效当前收发箱和 `my-stats`，过期操作按钮随重查后的服务端终态消失。
- 本轮补齐公共请求层 3 项、申请弹窗 3 项、统计 2 项与并发邀请箱 1 项测试。最终在 `web/` 复跑：`npm run lint` 通过；`npm run test` 为 **19 个测试文件、63 项测试全部通过**；`npm run build` 成功转换 1607 个模块，主脚本 434.23 kB（gzip 141.68 kB），无超过 500 kB 的提示。Vitest 仍有既存的 React Router future flags、他人页面 antd `destroyOnClose` 弃用和 Upload 循环引用提示，本轮未处理。
- 在最新开发栈（便携 PostgreSQL 16.16/pgvector 0.8.7、迁移 00004、hash-v1 占位模式）用合成账号和真实 HTTP 完成 **13 步**无头浏览器回归：申请成功及重复申请 40900 后弹窗保留、不重发；企业发邀请后本人统计更新；切换到另一求职者不显示甲的数据；两个窗口先后处理同一邀请，第二个窗口的拒绝返回 40900 后重查并显示“已接受”、按钮消失且不自动重发。全部断言通过，未预期的 pageerror、console error 和 HTTP 错误为 0；仅记录到两次刻意触发的 409（POST 申请、PUT 邀请状态）及浏览器对应的两条网络级错误日志。回归脚本 finally 清理合成数据并复核 `remaining=0`。
- 脱敏截图和逐项复现记录见 [C 回归交接](c-regression-handover.md)，个人答辩演示提纲见 [C 答辩演示提纲](c-demo-guide.md)。**仍待完成**：D 负责的人才列表与“收藏的人才”两处偏好展示尚未接入，其公开/撤销联验及最终页面验收不能记为本轮完成；本轮构建尚未内嵌，按报告交 A 以交付提交重新内嵌前端并编译后端，再请 D 从交付包验收。真实语义模型对照与 13 步回归无关，继续引用既有 B04 记录，不能用本轮 hash-v1 页面回归代替。
- 本轮功能与首轮证据提交于 `20002e2`，补记提交 `c6bd9cf` 已推送并创建 [PR #17](https://github.com/chiyan11/semantic-job-matc/pull/17)（目标 `main`）。`CI` 对 `c6bd9cf` 的 `pull_request` 运行 [52431694421](https://github.com/chiyan11/semantic-job-matc/actions/runs/52431694421) 与 `push` 运行 [52431634270](https://github.com/chiyan11/semantic-job-matc/actions/runs/52431634270) 均完成，两次运行的 `frontend`、`backend`、`integration` 共 6 个任务全部 `success`；最终 PR 头 `b4db337` 的两套 CI 也全部通过。PR #17 已由维护者合入 `main`（合并提交 `a8e82a5`，2026-12-29），D 的偏好展示联验与最终页面验收、A 的重新内嵌发布仍需后续完成。

### D 合入后回归 · 2026-12-28（`main` `25b5148`）

- 在 `origin/main`（`25b5148`，含 PR #9、#10）切分支 `docs/d-post-merge-regression`；两库 `jobmatc` 与 `jobmatc_test` 已升级到迁移 00004。复跑 `go vet ./...` 无输出、`go test -count=1 ./...` 8 个含测试的包全部 `ok`。
- 前端 `npm run lint` 通过；`npm run test` 16 个测试文件 46 条全部通过（首次并发跑 `JobFairsPage.test.tsx` 第 135 行 `findByText` 1000 ms 超时偶发失败，给该文件 5 处 `findBy*` 加 `{timeout:5000}` 后连续全绿，属测试稳定性调整）；`npm run build` 主脚本 433.88 kB，无 >500 kB 警告。
- 启动本机后端（`18080`，开发库 `jobmatc`，`hash-v1`）执行合入后全量接口回归 60 项：企业注册/职位发布、两家企业交叉访问（甲用乙职位邀请 404）、邀请与申请全状态流转、越权与跨企业拒绝（403/404）、双方统计一致、管理员改资料/停用/恢复与旧令牌失效（40301/40102）、资讯/招聘会/兼职增删改与校验（非法日期 400/40061、长文 1501 字完整返回、日期降序与多城市）、普通角色写入 403 与匿名 401、审计日志、hash 推荐 200/空文本 400/企业 403——全部符合预期，新发现缺陷 0 条。首次 3 条兼职用例报 400 为脚本数据 `description` 仅 4 字不满足最小 5 字校验，改数据重测通过，非产品缺陷。
- 测后已用 SQL 清理回归数据（用户 4、职位 7/8、邀请 3/5/6、申请 1/3/4、对应向量），各业务表恢复种子计数；审计日志按只追加保留。证据与明细见 [test-report.md](test-report.md) 第 5 节。
- 本轮未完成：D02 本机 Docker Desktop 冷启动（安装因 Windows 虚拟化功能未启用回滚，KB5043080 已装、KB5143579 已下载待装且需重启后再启用功能并重装 Docker Desktop；A 候选环境 Compose 冷启动已通过）；B04 真实模型 D 未独立复跑（引用 A 的 Qwen3-Embedding 复核记录）；页面层人工走查与截图待演示前补；B03 偏好接口仍未上线（O-7 不变）。
- 本次回归产生的工作区改动（`JobFairsPage.test.tsx` 与 `docs/`）提交到 `docs/d-post-merge-regression` 并发起 PR，待队友评审后合入。
- **后续补齐（同一分支）**：
  - **B04 独立复验完成**：D 本机新建 Python 3.11.9 环境（NumPy 1.24.3、ONNX Runtime 1.20.1、tokenizers 0.21.4），下载 `Qwen3-Embedding-0.6B-q4-c25a394-256` 权重并校验 SHA-256，连续两轮 `TestQwenEvaluation`/`TestMetrics` 均 PASS（未跳过）：语义 Recall@3/MRR@3=1.00、关键词 0.25，排名与 B/A 一致；记录见 `embedding-evaluation.md` 文末与 `test-report.md` 第 6 节，O-2 关闭。
  - **交付产物修复（E-3）**：`main` 上跟踪的内嵌前端 `server/internal/webui/dist` 仍是旧版单文件（1.29 MB，缺 PR #10 路由，导致 `/jobs/1` 空白）；按当前源码重建为 34 个分包资源（主脚本 433.88 kB）并重新编译 `server-d.exe`，页面恢复正常，改动随本分支提交。
  - **页面回归与彩排**：用 playwright-core 驱动本机 Edge 无头模式完成开发库只读走查 19 步（约 57 s）与独立空库 `jobmatc_rehearsal` 重建后的完整业务流程彩排 30 步（78 s、30 张截图），覆盖求职者投递/接受邀请、企业发邀请/接受申请、管理员编辑资料/停用恢复/长文资讯/招聘会/审计/刷新保持，console error 与失败响应均为 0；详见 [rehearsal-record.md](rehearsal-record.md)，截图在 `docs/screenshots/`。彩排为脚本化执行，队友现场口头讲解仍需答辩前另行组织。
  - **答辩材料定稿**：完成 [design-diagrams.md](design-diagrams.md)（7 类设计图与代码对照）、[test-evidence.md](test-evidence.md)（系统测试证据与缺陷 E-1~E-5）、更新 [report.md](report.md)，并制作正式答辩 PPT `docs/slides/答辩演示.pptx`。
  - **2026-12-28 时仍未完成（后续见下方 2026-12-29 最终验收记录）**：D02 本机 Docker Desktop 冷启动（系统需安装 KB5143579 并重启后启用 VirtualMachinePlatform；当前以 A 候选环境冷启动与 CI `integration` 为容器证据，O-1 保留）；B03 偏好接口未上线（O-7 当时保留，现已关闭）。

### D 最终交付验收 · 2026-12-29（`main` `a8e82a5` + `feat/d-preference-display-invite-refresh`，已合并 PR #19 `08dd3b2`）

- 拉取 `chiyan11/semantic-job-matc` 最新 `main`（`a8e82a5`，含 PR #15 偏好接口/表单与 PR #17 邀请统计/40900 刷新），新建分支 `feat/d-preference-display-invite-refresh` 完成交付清单剩余项。
- 功能：新增 `TalentPreferenceDisplay.tsx`，仅启用状态的企业可见 `visibility==='employers'` 偏好（目标职位、期望城市空显示「不限」、可见范围「向认证企业公开」），其余角色/停用/私有/缺失不渲染且不请求；接入人才页与个人中心「收藏的人才」两处。`InviteModal` 识别 40900 冲突后失效 `['invitations']`/`['my-stats']`，保留弹窗与附言、不自动重发。
- 自动化：前端 `npm run lint` 0、Vitest **19 文件 71 条全过**（`TalentsPage.test.tsx` 9 条、`ProfilePage.test.tsx` 7 条）、`npm run build` 通过；按最新源码重建 `server/internal/webui/dist` 并编译 `server/bin/server-d.exe`。后端 `go vet` 0、`go test -count=1 ./...` 8 包 `ok`、34 个顶层测试 PASS / 0 SKIP、59 条 PASS 记录、`golangci-lint` 0 issues。
- 真栈验收：独立空库 `jobmatc_d_accept4`（11 组迁移至版本 4、seed 三账号）在 `127.0.0.1:18085`（hash-v1）运行 `docs/final-acceptance.js`，**26 步、81 项检查、0 失败、26 张截图**（`docs/screenshots/final-2026-12-29/`），未预期 console/page error 0、失败响应 0；覆盖偏好四态与两处展示、40900 冲突刷新与不重发、两家企业隔离、双向状态流转与统计、关闭职位历史、推荐排序/关键词/语义条数/关闭职位排除、管理员停用恢复令牌失效、内容 CRUD、审计动作。报告见 `docs/final-acceptance-report.json` 与 [test-report.md](test-report.md) 第 10 节，脚本化彩排记录见 [rehearsal-record.md](rehearsal-record.md) 末节。
- 文档与 PPT：更新 `README.md`、`docs/report.md`、`docs/test-report.md`、`docs/test-evidence.md`、`docs/rehearsal-record.md`、`docs/team.md` 与 `docs/slides/答辩演示.pptx`（第 3/5/6/8/9/10/11/12 页文案、第 7/8/9 页替换 2026-12-29 验收截图）。
- Docker：`docker version` 客户端 29.10.2 存在，但 `//./pipe/docker_engine` 不存在；`VirtualMachinePlatform` InstallState=1，但 `wsl --status` 提示未安装适用于 Linux 的 Windows 子系统，O-1 当时仍受阻，未计为通过（当日后续已由下方 Docker 冷启动验收记录关闭）。
- 未完成/待人工：四位成员现场口头彩排尚未组织，正式答辩前完成；O-7 已关闭，O-1 当时保留（当日后续已由下方 Docker 冷启动验收记录关闭），O-5（城市筛选）按需补充。

### D Docker 本机冷启动验收 · 2026-12-29（O-1 关闭）

- 通过官方渠道安装 WSL 3.0.5 与 Docker Desktop 4.103.0（安装包 SHA-256 校验一致），系统重启后 Docker 引擎可用；独立项目 `jobmatc-d-coldstart`、独立空卷，宿主端口 `45432/48082`（避开本机 5432/18080），`SEED_DEMO=true`、`hash-v1`。
- `docker compose -p jobmatc-d-coldstart up -d --build --wait` 构建并启动成功；`down -v` 清空数据卷后 `up -d --wait` 12 s 内 db/app 双 healthy；goose 迁移至版本 4 并生成 6 条职位向量，`/healthz` 返回 `db=up`、`/swagger/index.html` 200。
- 三角色接口回归 63 项全部 PASS、0 失败（原始输出 [docker-coldstart-results.txt](docker-coldstart-results.txt)）；**O-1 关闭**，容器冷启动由 D 本机空卷实测、A 候选环境记录与 CI `integration` 三方共同证明。详见 [test-report.md](test-report.md) 第 10.5 节。
- 仍待人工：四位成员现场口头彩排（正式答辩前）；O-5 招聘会城市筛选按需补充。

## 平台周报 · 2026-12-29

- **版本与集成**　主分支 `1565ae5` 包含 PR #19、#20，[基线 CI](https://github.com/chiyan11/semantic-job-matc/actions/runs/52466470325) 三项通过。按最新源码重新生成内嵌资源和 Windows x64 包。新增默认关闭的本机数据库启动选项，使用方法见[部署说明](release.md)。
- **本地验收**　独立测试库常规和竞态测试各 37 个顶层用例，均无跳过。前端 71 项通过。Windows 解压版和 Compose 分别运行 26 步、81 项检查，均无失败。另用真实 Qwen 复核推荐和模型故障，备份还原后 12 张表的行数与内容摘要一致。详见[本次证据](platform-acceptance.md)。
- **企业端复核**　PR #19 已合入并随本轮打包。人才及收藏两处偏好、撤销可见性、城市留空、重复邀请和跨企业归属均已复测。D 本机 Docker 的 O-1 单独保留。
- **发布前确认**　任务分支通过检查及同学评审后再经 PR 合入。如代码有变动，A 重新构建并登记摘要，D 按同一包回归。两轮讲解和实机确认按[现场表](platform-defense.md)记录。

## 历史周报 · 2026-12-28

- 本轮完成 00004 及回滚保护、GoLand 数据库模式、Windows 内嵌更新、Compose 冷启动、三角色浏览器冒烟、备份恢复与本机 Qwen 复核。环境、命令及观察值见[平台验收记录](platform-acceptance.md)。
- 交接次序为 B 接入偏好接口，C 并行补职位、推荐和收发箱，D 根据最终版本更新回归材料。接口落地后联测偏好公开和撤销，检查账号切换后无残留。
- 合入前需队友评审和当前分支自动检查。最终验收再用同一版本完成实机彩排、现场确认和发布。尚未对外发送通知或取得签字。

## 上一轮进度记录

周期为 2026-12-21 至 2026-12-27。本次整理以工作区为依据，不记录未发生的会议、出勤或个人工时。

- 已完成题目核对、全组 Agent 规则、A 的平台实现与发布候选包。修复旧测试先关连接再清理、演示资料被重置、账号恢复后旧会话继续有效、收藏绕过人才权限、重建部分失败仍显示成功等问题。
- 验证环境为 Windows x64、Go 1.27.5、Node 24.16.0、PostgreSQL 16.4、pgvector 0.8.0。使用独立 jobmatc_test 和临时 schema，未在开发库运行清理。临时实例已关闭。
- 数据库执行 00001 至 00003，验证 00003 的 Down、Up。Go 的 vet、golangci-lint、常规和 race 测试通过，24 个顶层用例，含子测试共 45 条通过记录，已运行的套件无用例跳过。无测试文件的包不计入用例数。
- 前端 lint、Vitest 5 项、TypeScript 与 Vite 生产构建通过。主脚本约 1.27 MB，构建提示超过 500 kB。尚未进行完整浏览器端到端验收。
- Windows ZIP 的外部摘要和包内 7 个文件摘要全部匹配。由解压版启动，核对健康、首页及实际 JS、Swagger 0.4.0、三角色登录、资料、发布、占位推荐、收藏、投递、企业收件、越权拒绝、管理员统计与重建 7 条向量、审计查询。隔离环境下验证 production 模式关闭 Swagger。
- Compose 配置和脚本语法检查通过。本机 Docker Desktop Linux 引擎管道不可用，暂未实跑容器或 GitHub Actions。尚无真实模型证据，尚未收到队友评审或现场签字。
- 下一轮先由 B 定业务契约，C、D 并行补推荐入口与后台编辑，再按两家企业交叉访问、双方意向状态、真实推荐评测和冷启动回归。若新增字段，A 评审迁移并核对向前兼容。

## 答辩与现场安排

| 顺序 | 主讲 | 展示与证据 | 需要回答的问题 |
| --- | --- | --- | --- |
| 1 | 李响（A） | 指导书对应关系、组件与表关系、登录权限、后台变更和审计、启动与回滚 | 为什么使用单体与 pgvector，停用后如何防止旧会话恢复 |
| 2 | 王浩然（B） | 发布职位、推荐请求与同模型过滤、异词对照和评测记录、双向意向 | 为什么 hash 无法证明语义效果，索引缺失怎么办 |
| 3 | 宋昊阳（C） | 求职者维护资料、关键词和推荐查询、职位详情、意向处理与切换账号 | 如何避免跨账号读取旧数据，路由与服务端权限怎样配合 |
| 4 | 毛兆乾（D） | 资讯、招聘会、兼职、后台编辑、求职偏好展示、邀请冲突刷新、三角色回归、Docker 冷启动、部署与已知限制 | 哪些路径实际测过，哪些仍待验证（O-5），如何复现 |

建议第一次彩排对照基本要求逐条确认，第二次在独立目录重建演示环境。D 记录缺陷、截图与命令，B 准备真实模型实验材料，C 复核角色切换，A 汇总发布结论。演示前两天冻结非阻断改动。仅在真实验收和同学评审后标记最终通过。
