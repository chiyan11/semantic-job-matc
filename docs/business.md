# 业务接口与求职偏好契约

王浩然（B） · 2026-12-28 · B01、B02 基于迁移 00003，B03 依赖 00004。C 对接职位、推荐与收发箱，D 对接人才页邀请和回归，A 评审数据与权限。沿用[平台契约](platform.md)的鉴权、响应信封和限流，以下示例省略信封，编号为示例。

## B01 单位和职位

| 方法和路径 | 权限和请求 | 返回 |
| --- | --- | --- |
| GET /api/employers/8 | 公开，取职位的 employerId，仅启用的 employer | 200 `{"id":8,"name":"示例单位","bio":"单位介绍"}`，无电话、邮箱、简历。管理员发布的职位没有单位页 |
| GET /api/jobs/mine | 企业或管理员本人，包括已关闭职位 | 200，items、total，按 ID 倒序 |
| POST /api/jobs、PUT /api/jobs/12 | 企业或管理员发布、全量修改本人职位。示例 `{"title":"算法工程师","company":"示例单位","city":"北京","description":"熟悉协同过滤、Embedding 召回"}` | 创建 201，修改 200。与 mine 共用职位字段，另有 status 和 indexed |
| PUT /api/jobs/12/status | 仅发布者，`{"status":"closed"}` 或 `{"status":"open"}` | 200 `{"id":12,"status":"closed"}` |

标题、公司各 2–100 字，城市最多 50 字，描述 10–5000 字。company 是展示文本，不能转移归属。关闭后从公开详情、关键词、收藏和推荐中隐藏，禁止新申请和邀请，保留历史。indexed 仅表示当前模型有向量。修改向量输入会原子清除旧向量，生成失败仍保存职位并返回 false。可重发完整 PUT 或由管理员 POST /api/admin/reindex 重试。模型切换后先重建，hash 仅供联调。

## B02 申请与邀请

| 方法和路径 | 权限和请求 | 返回 |
| --- | --- | --- |
| POST /api/jobs/12/intents | 求职者本人，`{"message":"希望应聘"}` | 201，申请 |
| POST /api/jobs/12/invitations | 企业自己的有效职位，`{"seekerId":9,"message":"邀请面试"}`，目标为启用的求职者 | 201，邀请 |
| GET /api/intents | 求职者发件箱、企业收件箱、管理员最近 200 条申请 | 200，items、total |
| GET /api/invitations | 企业发件箱、求职者收件箱 | 200，items、total |
| PUT /api/intents/3/status、PUT /api/invitations/3/status | 对应记录的发送方撤回，接收方接受或拒绝。例 `{"status":"accepted"}` | 200 `{"id":3,"status":"accepted"}` |

申请和邀请沿用 Intent 结构，按路径区分，ID 可重号。同职位与求职者每个方向最多一条，终态也不可重复发送。附言选填，最多 500 字。状态仅允许 pending 一次转为 accepted、rejected 或 withdrawn。双方通过各自列表刷新结果。个人统计新增 invitationsSent、invitationsReceived，平台统计新增 invitations，原申请计数不变。

例如，企业收到一条申请时，GET /api/intents 的 data 如下。关闭职位后仍可在列表查看历史，处理前应刷新状态。管理员可读申请，不参与状态流转。

```json
{
  "items": [
    {
      "id": 3, "jobId": 12, "jobTitle": "算法工程师", "company": "示例单位",
      "seekerId": 9, "seekerName": "示例求职者", "message": "希望应聘",
      "status": "pending", "createdAt": "2026-12-28T09:00:00+08:00"
    }
  ],
  "total": 1
}
```

| HTTP | 业务码 | 处理 |
| --- | --- | --- |
| 400 | 40000、40001、40010、40020、40030 | 检查请求字段、状态值、文本和正整数 ID。职位、申请、邀请写入只接受约定字段 |
| 401 | 40100、40102 | 未登录或令牌失效 |
| 403 | 40300、40301 | 角色或操作方向不允许、账号已停用 |
| 404 | 40400 | 目标不存在、不可用或不属于本人 |
| 409 | 40900 | 重复发送或已处理，刷新对应收发箱 |
| 502 | 50220 | 检查模型服务、维度和版本。若服务返回 model，非空值须与 EMBEDDING_MODEL 一致。关键词查询仍可用 |

联调使用 [jobs/api.ts](../web/src/features/jobs/api.ts) 和 [intents/api.ts](../web/src/features/intents/api.ts)。D 从企业本人的 open 职位中选择邀请岗位。C/D 处理以下两种情况。

- 保存成功且 `indexed=false` 时提示“职位已保存，暂未生成推荐索引”。开放且发布者启用的职位仍可按关键词搜索。重试时编辑原职位并完整保存，避免重新发布产生重复职位。
- 重复申请、邀请或并发处理返回 40900 时，刷新对应收发箱和个人统计，按服务器返回的最终状态展示。保留已生效的结果，避免自动重复发送。

## B03 求职偏好

先应用 [00004](../server/migrations/00004_seeker_preferences.sql)。每名启用的求职者仅可读写本人的一份偏好，与投递、邀请、简历分开。已有账号无初始偏好。统一路径为 `/api/auth/me/preference`，以下示例包含完整响应信封。

| 求职者偏好表 seeker_preferences | JSON | 约束 |
| --- | --- | --- |
| seeker_id | 不接受客户端传入 | BIGINT 主键，引用 users.id，写入取认证身份，仅 seeker |
| target_title | targetTitle | TEXT 非空，去空格后 2–100 字 |
| city | city | TEXT NOT NULL，最多 50 字，空串表示不限 |
| visibility | visibility | TEXT 非空，默认 private，仅 private 或 employers |

| 请求 | HTTP | 响应示例 |
| --- | --- | --- |
| GET 未设置或已清除 | 200 | `{"code":0,"message":"ok","data":null}` |
| PUT `{"targetTitle":" 后端开发 ","city":"杭州","visibility":"employers"}`，随后 GET 相同 | 200 | `{"code":0,"message":"ok","data":{"targetTitle":"后端开发","city":"杭州","visibility":"employers"}}` |
| PUT `{"targetTitle":"后端开发"}` 全量替换 | 200 | `{"code":0,"message":"ok","data":{"targetTitle":"后端开发","city":"","visibility":"private"}}` |
| DELETE，可重复清除 | 200 | `{"code":0,"message":"ok","data":{"deleted":true}}` |
| PUT `{"targetTitle":"后端开发","visibility":"public"}` | 400 | `{"code":40001,"message":"可见范围仅支持 private 或 employers"}` |

- 求职者 ID 来自认证信息。PUT 只接受表中三个 JSON 字段，拒绝附带用户 ID、未知字段或显式 null（40000）。岗位和城市先去除首尾空白，再按字符数校验。字段值越界返回 40001。未登录返回 401，非求职者或停用账号返回 403，业务码见上表。
- 仅显式选 employers 后，已认证启用企业通过人才列表及人才收藏读取启用求职者的 preference 子对象。其他情况省略该字段。禁止将简历、电话、邮箱投影为偏好，禁止匿名查询。撤销公开后重新请求必须立即隐藏，C/D 在保存、删除和切换账号后失效对应缓存。
- 人才及收藏查询使用 `LEFT JOIN employer_visible_preferences($1::bigint) p ON p.seeker_id = u.id`。$1 绑定当前登录者，u 指被查询的求职者。选择空值时省略 preference，不能因偏好私有而过滤掉整名人才。禁止在这些查询中直接关联原表。该函数按调用者权限执行，不能替代 API 鉴权。
- C 使用 [fetchPreference、savePreference、deletePreference](../web/src/features/auth/api.ts) 对接个人中心。D 在 `GET /api/talents` 和 `GET /api/favorites?type=talent` 中按 [SeekerProfile](../web/src/shared/api/types.ts) 的可选字段 `items[].preference` 展示三字段。管理员可查人才，响应中始终省略偏好。
- 验收见[偏好接口测试](../server/internal/app/preference_test.go)和[数据库测试](../server/internal/app/preference_schema_test.go)，覆盖两名求职者、两家企业、管理员、停用、改回私有、省略可见范围和删除。
