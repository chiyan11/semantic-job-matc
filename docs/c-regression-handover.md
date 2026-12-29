# C 回归交接：个人中心邀请统计与冲突恢复

维护人：宋昊阳（C） · 2026-12-29 · 基线 `15796c3`（`main`） · 分支 `feat/c-profile-invite-stats-conflicts` · 功能与首轮证据提交 `20002e2` · 补记提交 `c6bd9cf` · [PR #17](https://github.com/chiyan11/semantic-job-matc/pull/17) 已合入 `main`（合并提交 `a8e82a5`）

本文件是《个人中心与收发箱剩余工作报告》中 C 侧实现、回归证据和发布交接的汇总。它只覆盖本轮前端 C 范围；未把 D 负责的企业偏好展示、最终页面验收或 A 负责的发布内嵌写成已完成。

> **最终合入后的收尾（2026-12-29）**：上文是 PR #17 首轮交接时的范围边界。其后 D 的偏好展示与邀请冲突刷新已随 [PR #19](https://github.com/chiyan11/semantic-job-matc/pull/19) 合入（`08dd3b2`），内嵌前端已随该分支重建（`6ced204`），D 的最终真栈验收记录见 [测试报告](test-report.md) 第 10 节；当前 `main` 为 `1565ae5`。本节首轮结论保留为历史记录，后续状态与 C 在最新主分支上的复跑结果见第 5、6 节。

## 1. 本轮改动

| 范围 | 改动与行为 | 位置 |
| --- | --- | --- |
| 个人中心邀请统计 | 复用现有 GET `/api/stats/me`，不新增接口。求职者显示“收到的招聘邀请”（`invitationsReceived`）并保留申请数、简历字数、收藏；企业显示“发出的招聘邀请”（`invitationsSent`）并保留发布职位、收到申请、收藏；管理员保留原有三项。四卡用响应式栅格。 | [ProfilePage.tsx](../web/src/features/profile/ProfilePage.tsx) |
| 公共错误识别 | `ApiError` 保留可展示消息及可选 HTTP 状态、业务码；`isConflictError` 只识别业务码 40900，不按提示文案判断；原 40100 会话失效清理保留。 | [http.ts](../web/src/shared/api/http.ts) |
| 重复投递冲突 | 40900 时展示服务端消息并失效 `intents`、`my-stats` 查询，不关闭申请弹窗、不丢失已填附言、不自动重试。其他错误仅提示。 | [ApplyIntentModal.tsx](../web/src/features/intents/ApplyIntentModal.tsx) |
| 并发处理冲突 | 40900 时在原有当前箱列表刷新上同步失效 `my-stats`，重查后按服务端终态移除接受/拒绝等过期操作按钮，不自动重发状态变更；非冲突仍只刷新当前箱。 | [IntentsPage.tsx](../web/src/features/intents/IntentsPage.tsx) |

本轮没有修改后端、数据库迁移或 D 负责的页面。新增或扩展的测试为 [http.test.ts](../web/src/shared/api/http.test.ts)、[ApplyIntentModal.test.tsx](../web/src/features/intents/ApplyIntentModal.test.tsx)、[IntentsPage.test.tsx](../web/src/features/intents/IntentsPage.test.tsx)、[ProfilePage.test.tsx](../web/src/features/profile/ProfilePage.test.tsx)。

## 2. 自动化验证

在 `web/` 最终复跑（2026-12-29）：

| 命令 | 实际结果 |
| --- | --- |
| `npm run lint` | 通过，无 lint 错误 |
| `npm run test` | **19 个测试文件、63 项测试全部通过**（27.20 s） |
| `npm run build` | TypeScript 通过；Vite 成功转换 1607 个模块，主脚本 434.23 kB（gzip 141.68 kB），无超过 500 kB 的警告 |

新增覆盖包括：40900 保留状态码、业务码、消息并能与同文案普通 Error 区分；无响应网络错误不伪造冲突；40100 仍清认证；重复投递失效申请与统计、不关闭不重试；非冲突不触发刷新；首次成功仍关闭并刷新；并发邀请 40900 后重查列表、移除过期按钮并刷新统计；求职者/企业统计分别显示本人对应的四项且不混入另一角色的统计项；企业不请求本人偏好接口。

Vitest 的 stderr 仍有既有提示：React Router v7 future flags、他人页面的 antd `destroyOnClose` 弃用、Upload 循环引用提示。它们不导致测试失败，本轮未扩大到其他模块处理。

## 3. 真实开发栈回归

环境：本机开发后端 `18080`、Vite 前端 `5173`、可移植 PostgreSQL 16.16/pgvector 0.8.7（独立端口 `55432`，迁移至 00004）。默认嵌入为 **hash-v1 占位模式**，仅验证页面接线和接口事实，不代表真实语义匹配效果。浏览器使用 Playwright Core 驱动无头 Chromium。

账号与数据：使用唯一标识的合成企业、求职者甲、求职者乙及合成职位，未使用任何真实简历、个人资料或密钥。完成 13 项断言后，脚本在 `finally` 中删除合成用户、职位及依赖数据并复核 `remaining=0`。

### 13 步结果

1. 甲登录个人中心，初始统计为已发送申请 0、简历字数 0、收到邀请 0、收藏 1，无企业统计卡。
2. 甲从真实开放且 `indexed=true` 的职位打开申请弹窗，默认附言为“希望应聘该职位”，提交返回 201 并提示“求职意向已发送”。
3. 再次打开同一职位申请，提交返回 HTTP 409、业务码 40900，页面提示“资源冲突或重复”；弹窗仍可见、附言保留，提交请求没有自动重发。
4. 进入求职意向箱“我的申请（1）”，同一职位只有一条待处理申请，可撤回。
5. 返回个人中心，甲统计为已发送申请 1、简历字数 0、收到邀请 0、收藏 1。
6. 企业登录，初始个人统计为已发布职位 1、收到申请 1、发出邀请 0、收藏 0，不出现求职者统计。
7. 企业用真实接口向甲发一条邀请后刷新/进入个人中心，发出的招聘邀请由 0 增至 1，其余统计不变。
8. 退出企业、重新登录甲，个人中心显示收到邀请 1，与本人接口一致；已发送申请仍为 1、收藏 1，无重复增加。
9. 退出甲、登录乙，显示乙本人统计 0/0/0/1 和“C验证求职乙”，不显示甲的统计或资料。
10. 甲登录并打开两个页面，均看到同一条待处理邀请及接受/拒绝按钮。
11. 第一页接受邀请返回 200；重查后“已接受”，两操作按钮消失。第二页仍暂时显示旧待处理状态，证明存在真实并发竞争窗口。
12. 第二页点击拒绝，服务端返回 HTTP 409、业务码 40900，提示后重查邀请箱，最终显示“已接受”且按钮消失；没有自动重发，第二页只产生一次过期拒绝请求。
13. 第二页进入个人中心，统计为已发送申请 1、简历字数 0、收到邀请 1、收藏 1，与 API 最终事实一致。

最终输出：`COMPLETED 13 PASS steps; unexpected console errors, page errors, HTTP errors = 0`；预期的 HTTP 冲突只有 `POST /api/jobs/13/intents` 和 `PUT /api/invitations/2/status` 两次，控制台仅对应两条浏览器网络级 409 日志。测试脚本为临时开发栈回归脚本，不在仓库中；脱敏截图随仓库保存如下。

## 4. 脱敏截图

以下均为合成账号、合成职位的真实页面截图，已去除对外部真实服务、真实简历、令牌、数据库凭据的暴露；截图目录为 `docs/screenshots/c-regression-2026-12-29/`。

| 证据 | 截图 |
| --- | --- |
| 甲初始求职者统计与收藏 | [stats-seeker-before-apply.png](screenshots/c-regression-2026-12-29/stats-seeker-before-apply.png) |
| 重复申请 40900：错误提示、弹窗和附言保留 | [apply-duplicate-409.png](screenshots/c-regression-2026-12-29/apply-duplicate-409.png) |
| 重复申请后收发箱仅一条申请 | [intents-after-duplicate.png](screenshots/c-regression-2026-12-29/intents-after-duplicate.png) |
| 企业发邀请后的四项统计 | [stats-employer-after-invite.png](screenshots/c-regression-2026-12-29/stats-employer-after-invite.png) |
| 切回甲：收到邀请为 1，与本人接口一致 | [stats-seeking-after-invite.png](screenshots/c-regression-2026-12-29/stats-seeking-after-invite.png) |
| 切换乙：不显示甲的数据 | [stats-seeking-b-own-data.png](screenshots/c-regression-2026-12-29/stats-seeking-b-own-data.png) |
| 第一窗口接受后终态、无操作按钮 | [invitation-accepted-first-tab.png](screenshots/c-regression-2026-12-29/invitation-accepted-first-tab.png) |
| 第二窗口 40900 重查后最终态、无操作按钮 | [invitation-conflict-409-refetched.png](screenshots/c-regression-2026-12-29/invitation-conflict-409-refetched.png) |
| 并发处理后切回甲，个人统计与最终事实一致 | [stats-seeking-after-conflict.png](screenshots/c-regression-2026-12-29/stats-seeking-after-conflict.png) |

截图为自动断言通过后的页面留档；邀请冲突截图是在提示淡出后补拍最终态，40900 提示本身由自动断言、请求序列和上方申请冲突截图共同佐证。

## 5. 未完成项与发布交接（PR #17 首轮交接时）

以下三项是 **2026-12-29 首轮交接当时**的边界，保留原文用于追溯；D 后续交付、内嵌重建与 C 最终复核见 5.1。

- **D（毛兆乾）**：企业人才列表和“收藏的人才”两处偏好展示仍属 D 页面范围，本轮未修改也未联验；需要 D 在双方改动同一版本后按报告验证首次私有隐藏、主动公开可见、改回私有、清除后隐藏和管理员不可见，并完成最终页面验收。因此本次不把“偏好公开/撤销两处页面联验完成”作为 C 的交付结论。
- **A（李响）**：本分支产物只是前端源码改动和本地 `web/dist` 构建结果，**尚未内嵌到 `server/internal/webui/dist`，也未重新编译发布后端**。请 A 取功能提交重新内嵌并编译后端，再与 D 从交付包确认求职者偏好表单、邀请统计和冲突后的最终态。发布内嵌与交付包验收不由本次本地 Vite 构建冒烟代替。
- **C**：本轮 C 范围自动化与真实开发栈 13 步回归通过，未发现失败断言；既有 Vitest stderr 提示、真实语义模型对照与 D02 本机 Docker 等团队遗留项不在本轮改动范围。功能与首轮证据已提交 `20002e2`，补记提交 `c6bd9cf` 已推送；[PR #17](https://github.com/chiyan11/semantic-job-matc/pull/17) 已由维护者合入 `main`（合并提交 `a8e82a5`）。

### 5.1 最终合入后的关闭状态

- **D 偏好展示与最终验收（原交接项已关闭）**：D 的 `d8fa40c`（人才页与收藏人才展示偏好、邀请冲突刷新）、`dd98d0a`（单测）、`6ced204`（重建内嵌产物）及最终报告随 [PR #19](https://github.com/chiyan11/semantic-job-matc/pull/19) 合入 `main`，合并提交 `08dd3b2`。据 D 的 [测试报告](test-report.md) 第 10 节，最终验收在独立空库执行 26 步、81 项检查、0 失败，覆盖偏好公开/私有/清除/管理员不可见、两处企业展示及邀请重复 40900 刷新；O-7 已关闭。该 81 项是 D 的验收证据，不是 C 新增执行的结果。
- **内嵌与发布交接（原交接项已处理）**：`server/internal/webui/dist` 已在 `6ced204` 按 D 合入后的前端源码重建并随 PR #19 进入 `main`；C 随后在最新主分支复跑的 `npm run build` 只生成本地忽略目录 `web/dist`，不声称由 C 完成内嵌或发布。发布与答辩仍按 [发布说明](release.md)、[测试报告](test-report.md) 第 10 节和看板执行。
- **C 最终集成复核**：PR #18 的合并状态文档已随 `013a314` 合入；PR #20 的 D 合入状态记录使 `main` 到达 `1565ae5`。C 在 `1565ae5` 上重新运行前端检查：`npm run lint` 通过；`npm run test` 为 19 个测试文件、71 项全部通过（31.11 s）；`npm run build` 转换 1608 个模块，主脚本 434.28 kB（gzip 141.71 kB），5.32 s 成功，无超过 500 kB 警告。既有 React Router flags、antd `destroyOnClose` 与 Upload 循环引用 stderr 不影响退出码。D 新增测试包含企业邀请 40900 刷新和两处偏好展示，C 原有统计/冲突/账号隔离用例同轮通过。
- **仍未由 C 关闭的团队事项**：D 本机 Docker 桌面冷启动受 WSL2/daemon 限制（O-1，容器证据来自 CI 与 A 候选环境）；正式答辩前四位成员现场口头彩排仍待组织；招聘会城市筛选为 O-5 按需项。这些不属于 C 的已合入代码范围，本轮不改产品代码，不将 hash-v1 页面回归当作真实语义模型效果，也不代替 D 的最终验收与现场人工彩排。

## 6. 交付记录

- 2026-12-29：功能与首轮回归证据提交 `20002e2`，包括角色统计、公共错误识别、重复申请与并发邀请的 40900 刷新、19 个测试文件 63 项测试、9 张脱敏截图和本交接文档。
- 同日补记提交 `c6bd9cf` 将分支推送至 `origin`，并创建以 `main` 为目标的 [PR #17](https://github.com/chiyan11/semantic-job-matc/pull/17)；后续证据与 CI 结果仍在本节续记。
- GitHub Actions `CI` 对 `c6bd9cf` 的 `pull_request` 运行 [52431694421](https://github.com/chiyan11/semantic-job-matc/actions/runs/52431694421) 和 `push` 运行 [52431634270](https://github.com/chiyan11/semantic-job-matc/actions/runs/52431634270) 均完成；两次运行的 `frontend`、`backend`、`integration` 共 6 个任务全部 `success`。该记录是合入前的自动检查结果，不等同人工评审结论。
- 验证当时的 PR 头 `c92f526`（CI/PR 结果补记提交）的两组 `CI` 运行 `pull_request` [52432354578](https://github.com/chiyan11/semantic-job-matc/actions/runs/52432354578) 和 `push` [52432348833](https://github.com/chiyan11/semantic-job-matc/actions/runs/52432348833) 也均完成，`frontend`、`backend`、`integration` 全部 `success`。
- 2026-12-29：[PR #17](https://github.com/chiyan11/semantic-job-matc/pull/17) 已由维护者合入 `main`，合并提交为 `a8e82a5`（父提交为 `15796c3` 与最终任务分支头 `b4db337`）；本地已拉取并核对 `origin/main` 与合入后的任务分支一致、无冲突。**该条为 PR #17 合入当天的当时记录**，其中 D 的偏好展示联验、最终页面验收及内嵌发布等后续事项现已由下条所述工作处理，不表示仍待办。
- 同日：PR #18 的 C 合入状态记录合入 `main`（`013a314`）；D 的 [PR #19](https://github.com/chiyan11/semantic-job-matc/pull/19) 合入（`08dd3b2`）；记录最终验收与合并状态的 PR #20 合入，`origin/main` 为 `1565ae5`。C 其后拉取并确认分支基于该提交，复跑前端 19 文件 71 项测试、lint 与构建通过，并据实际结果更新本交接与 [C 演示提纲](c-demo-guide.md) 的最终状态；不改业务代码或内嵌目录。
