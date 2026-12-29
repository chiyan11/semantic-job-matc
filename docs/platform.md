# 平台架构、数据字典和接口契约

成员 A 维护 · 2026-12-29 · API 0.4.0 · 数据库迁移 00004

## 设计结论

四人团队保留模块化单体。Gin 和 React 共用一个发布单元，PostgreSQL 同时存储交易数据与职位向量。单机演示只依赖数据库和一个可执行文件。模块内按接口注入依赖，查询、鉴权与推荐可以单独测试。数据库短暂不可用时接口会受影响，外部向量服务超时时检索可能失败，关键词查询仍可用。现阶段没有独立消息队列、微服务或第二套向量库的部署需求。

| 约束 | 已选方案及代价 | 复核时机 |
| --- | --- | --- |
| 权限时效 | JWT 验签后查用户状态、角色与令牌版本，每个受保护请求增加一次主键查询 | 先测量数据库延迟，再评估缓存。缓存必须保留即时停用语义 |
| 招聘记录 | 求职申请和企业邀请分表，同一职位与求职者可双向联系。职位关闭后历史仍可读 | 复核双向统计、跨企业访问及终态保护。重复发送或处理返回 409 时重新读取对应列表和个人统计 |
| 推荐时效 | 发布后尝试生成职位向量，求职时仅计算简历向量。依赖外部服务时发布可能变慢或暂时缺索引 | B 按真实样本测量响应时间、漏召回和重建成本，再决定批处理方案 |
| 隐私与资源 | 使用合成数据和本机占位向量验证流程。外部模型按授权范围接收最少必要文本，禁止上传真实简历做演示 | 接入服务前记录来源、授权、维度及数据去向。无许可不发出数据 |
| 向量检索 | 单库 HNSW 余弦索引便于部署和关联过滤。近似检索在过滤后可能不足 K 条 | 评测要记录实际返回数，与精确检索及关键词基线对照 |

## 模块关系与部署

```mermaid
flowchart LR
  Browser[浏览器] -->|静态资源与 API| Gin
  subgraph Server[Go 单进程]
    Gin[路由和中间件] --> Web[webui 内嵌页面]
    Gin --> H[handler]
    H --> S[service]
    S --> Auth[security]
    S --> Parser[resume]
    S --> R[repository 接口]
    S --> E[embed 接口]
    PG[postgres Store] -.实现.-> R
  end
  PG --> DB[(PostgreSQL 16 + pgvector)]
  E --> Hash[本机 hash 联调]
  E -->|仅显式配置时| Model[兼容向量服务]
  Dev[Vite 5173] -->|代理 API 和健康检查| Gin
```

`cmd/server/main.go` 读取配置，`app.New` 校验配置、库连接、视图、令牌字段和向量列，再装配 Embedder、TokenManager、Services、middleware 与路由。新增模块时把接口放在 `repository/repository.go`，实现放入 `repository/postgres`，在 `Store.Repositories()`、`service.NewServices` 和 `app.buildModules` 接入相应依赖。handler 实现 `Name` 与 `RegisterRoutes`。接口组以 `/api` 为前缀。开发态 Swagger 和 `/healthz` 在组外。SPA 回退对未知 API 返回 JSON 404。

### 停用和恢复的调用顺序

```mermaid
sequenceDiagram
  participant A as 管理员
  participant M as 鉴权中间件
  participant H as AdminHandler
  participant S as AdminService
  participant P as PostgreSQL
  A->>M: PUT /api/admin/users/{id}/disabled
  M->>P: 校验签名后按 uid 取状态、角色和版本
  M->>H: 只放行有效 admin
  H->>H: 验证正整数、非自身、显式布尔值
  H->>S: SetUserDisabled
  S->>P: 单条 UPDATE 限定目标角色，变化才增加版本
  P-->>S: 受影响行数
  S-->>H: 成功或目标不存在
  H->>P: 成功后经 AuditService 记录目标 ID 和状态
  H-->>A: 返回 id 和 disabled
  Note over M,P: 停用时拒绝访问，恢复后旧令牌版本仍不匹配
```

### 推荐的调用顺序

```mermaid
sequenceDiagram
  participant U as 求职者
  participant G as Gin
  participant J as JobService
  participant E as Embedder
  participant D as PostgreSQL
  U->>G: POST /api/recommend
  G->>G: 认证、求职者角色、限流、文本校验
  G->>J: Recommend(resumeText, topK)
  J->>E: 请求当前模型的简历向量
  alt 生成失败
    E-->>J: error
    J-->>G: ErrEmbeddingFailed
    G-->>U: HTTP 502
  else 生成成功
    E-->>J: 查询向量
    J->>D: 同版本向量关联 available_jobs，按余弦距离升序
    D-->>J: 职位与 score
    G-->>U: items、total、topK、modelVersion
  end
```

## 业务对象与持久化

```mermaid
erDiagram
  USERS ||--o{ JOBS : publishes
  USERS ||--o| SEEKER_PREFERENCES : configures
  JOBS ||--o| JOB_EMBEDDINGS : indexed
  JOBS ||--o{ JOB_INTENTS : receives
  USERS ||--o{ JOB_INTENTS : applies
  JOBS ||--o{ RECRUITMENT_INVITATIONS : invites
  USERS ||--o{ RECRUITMENT_INVITATIONS : receives
  USERS ||--o{ FAVORITES : saves
  USERS o|--o{ NEWS : authors
  USERS o|..o{ AUDIT_LOGS : acts
```

常规业务表使用 `id BIGSERIAL` 主键和 `created_at TIMESTAMPTZ`。职位向量表使用职位主键与更新时间，求职偏好直接使用用户主键。JSON 时间使用 RFC 3339，招聘会日期是纯日期。数据库字段用 snake_case，接口用 camelCase。

| 对象 | 关键字段、约束与用途 |
| --- | --- |
| users | email 唯一，password_hash 为 bcrypt 摘要。name、phone、bio 为基本资料，resume_text 仅求职者使用。role 为 seeker、employer、admin。disabled 默认 false，token_version 非负且初始 0，后两者在登录和受保护请求时校验。摘要和版本不序列化 |
| jobs | employer_id 引用发布者，允许企业或管理员发布。title、company、city、description 是职位快照。status 为 open 或 closed，已有记录默认 open。按发布者和 ID、城市、创建时间建索引。company 字符串不能决定归属 |
| available_jobs | 视图，仅包含发布者未停用且身份为企业或管理员的 open 职位。详情、搜索、收藏、投递和推荐复用这一规则。历史意向关联原始 jobs |
| job_embeddings | job_id 既是主键又是职位外键，embedding 为 vector(256)，model_version 标识模型，updated_at 记录向量刷新时间。HNSW 使用 vector_cosine_ops。一职一条向量，重建覆盖旧版本 |
| job_intents | job_id、seeker_id 外键，组合唯一。message 为附言，status 默认 pending。按求职者与 ID 建索引 |
| recruitment_invitations | 企业由 job_id 的发布者推导，seeker_id 是接收者。组合唯一，message 最多 500 字。两个外键均限制删除 |
| seeker_preferences | seeker_id 为主键并引用 users.id，限制删除。target_title 为 2–100 字，city 最多 50 字，空串不限。visibility 默认 private，仅允许 private、employers。主键索引支持本人查询及人才关联 |
| news | title、content、category、author_id，作者移除时置空。handler 限制 category 为职场资讯或热点资讯，按分类建索引 |
| job_fairs | title、city、venue、event_date、description，日期格式 YYYY-MM-DD，按日期和 ID 倒序 |
| part_time_jobs | title、company、city、salary、description，独立于全职职位索引 |
| favorites | user_id、target_type、target_id 组合唯一。类型 job 或 talent，目标是多态引用，写入前验证有效性，重复收藏幂等，列表隐藏失效目标 |
| audit_logs | user_id 可空，action、detail、created_at。用户 ID 为逻辑引用，匿名拒绝可为空，时间索引用于追踪。接口按 ID 倒序，默认 100 条，允许 1–200 |

迁移 00001 建核心表与向量扩展，00002 补资料和内容，00003 增令牌版本、职位状态、有效职位视图、邀请表及索引。升级前核查 `job_intents.status` 只含 pending、accepted、rejected、withdrawn。已有其他值时需对照语义处理再迁移。回滚到 00002 无法表达已关闭的职位与企业邀请，存在这些记录时脚本会中止。旧版缺少令牌版本管理，降级或恢复备份后轮换 JWT 密钥并重新登录。

00004 不从已有简历推断偏好。触发器仅允许把偏好写给启用的求职者，禁止转移归属。企业查询通过 `employer_visible_preferences(bigint)` 传入服务端已认证的访问者 ID。仅当双方均启用、访问者为企业、所有者为求职者且主动选择 employers 时，返回求职者 ID、岗位、城市和可见性。任一方停用或撤销公开后，新查询立即隐藏偏好。恢复账号后沿用原选择。此函数不提供行级安全，API 仍须校验访问者与资源归属。本人接口和人才查询示例见 [B03 求职偏好](business.md#b03-求职偏好)。

启动检查要求偏好表和企业查询函数存在。回滚 00004 在同一事务内锁表并检查记录数，表非空时拒绝回滚。先保留数据库版本并核对备份，禁止为降级清空偏好。

两类意向从 pending 转入 accepted、rejected 或 withdrawn。仅接收者可接受或拒绝，仅发送者可撤回。带归属和旧状态条件的原子更新防止终态被覆盖。保留历史应关闭职位，禁止直接删除有申请记录的职位，原始外键的级联删除会清掉申请。

## 角色权限矩阵

“公开”表示浏览器可匿名读取。其余接口统一携带 `Authorization: Bearer <token>`。管理入口不能代替其他角色完成投递或请求求职推荐。

| 路径和方法 | 访客 | 求职者 | 企业 | 管理员 |
| --- | --- | --- | --- | --- |
| POST /api/auth/register、login | 公开 | 可用 | 可用 | 登录可用，禁止注册管理员 |
| GET /healthz、GET /api/jobs、jobs/{id}、news、news/{id}、job-fairs、part-time-jobs | 公开 | 可读 | 可读 | 可读 |
| GET、PUT /api/auth/me 和 GET /api/stats/me | 禁止 | 本人 | 本单位 | 本人 |
| GET、PUT、DELETE /api/auth/me/preference | 禁止 | 仅本人 | 禁止 | 禁止 |
| POST /api/auth/resume/upload、/api/recommend | 禁止 | 允许 | 禁止 | 禁止 |
| POST /api/jobs | 禁止 | 禁止 | 本单位 | 以本人名义 |
| GET /api/employers/{id} | 公开 | 可读 | 可读 | 可读 |
| GET /api/jobs/mine，PUT /api/jobs/{id}、/api/jobs/{id}/status | 禁止 | 禁止 | 本单位 | 仅自己发布 |
| POST /api/jobs/{id}/intents | 禁止 | 本人 | 禁止 | 禁止 |
| GET /api/intents | 禁止 | 本人申请 | 本单位收到的申请 | 最近 200 条 |
| PUT /api/intents/{id}/status | 禁止 | 撤回本人申请 | 接受或拒绝收到的申请 | 禁止 |
| POST /api/jobs/{id}/invitations | 禁止 | 禁止 | 本单位有效职位 | 禁止 |
| GET /api/invitations | 禁止 | 本人收到 | 本单位发出 | 禁止 |
| PUT /api/invitations/{id}/status | 禁止 | 接受或拒绝收到的邀请 | 撤回本单位发出的邀请 | 禁止 |
| GET /api/talents | 禁止 | 禁止 | 启用中的人才 | 启用中的人才 |
| GET、POST /api/favorites 和 DELETE /api/favorites/{type}/{id} | 禁止 | 自己的 job | 自己的 talent | 自己的 talent |
| POST、PUT、DELETE 资讯、招聘会、兼职 | 禁止 | 禁止 | 禁止 | 允许 |
| /api/admin/* 统计、用户资料、启停、审计、重建 | 禁止 | 禁止 | 禁止 | 允许，目标不能是管理员 |

### 求职偏好与账号切换

求职者在个人中心维护本人的目标岗位、城市和可见性。未设置或已清除时，GET 返回的 `data` 为 `null`。PUT 是全量替换，省略可见性时恢复私有。只有显式选择 `employers` 时，启用的企业才能从人才列表和收藏响应读取偏好。管理员即使可以浏览人才，也不可读取该字段。

验收时先由企业收藏一名合成求职者，再分别检查默认私有、公开、改回私有和删除四种情况。每次变更后重新查询两处接口。改回私有保留本人记录，删除后本人查询为空。切换身份时检查资料和查询缓存。详见[业务契约](business.md#b03-求职偏好)。

## 联调示例

成功响应为 `{"code":0,"message":"ok","data":{...}}`，创建资源用 HTTP 201 和 created。列表中的 total 表示本次返回数量。下表示例省略最外层信封，数字仅为示例。

| 接口 | 请求体或查询 | 成功响应要点 |
| --- | --- | --- |
| POST /api/auth/register | `{"email":"student@example.org","name":"小林","role":"seeker","password":"<自设密码>"}` | token 和 user，密码至少 6 个字符且不超过 72 个 UTF-8 字节 |
| POST /api/auth/login | email、password | token 和 user，登录后替换旧会话 |
| GET /api/admin/users | 无 | items 中含 id、email、name、role、disabled、createdAt |
| GET、PUT /api/admin/users/8/profile | PUT 用 `{"name":"示例单位","phone":"01000000000","bio":"单位介绍"}` | 返回账号摘要、电话与简介，不含简历。PUT 全量替换三项，省略电话或简介会清空。拒绝额外字段 |
| PUT /api/admin/users/8/disabled | `{"disabled":false}` | `{"id":8,"disabled":false}`，缺省或 null 拒绝 |
| POST /api/news，PUT /api/news/3 | `{"title":"面试建议","category":"职场资讯","content":"准备一个完整的项目案例并说明个人分工。"}` | 返回资讯对象，更新保留原作者 |
| POST /api/job-fairs，PUT /api/job-fairs/4 | `{"title":"春季双选会","city":"天津","venue":"一号厅","eventDate":"2027-03-01","description":"校招"}` | 返回招聘会对象，拒绝无效日期 |
| POST /api/part-time-jobs，PUT /api/part-time-jobs/5 | `{"title":"会务助理","company":"示例单位","city":"天津","salary":"面议","description":"整理报名资料并引导参会"}` | 返回兼职对象 |
| DELETE /api/news/3、/api/job-fairs/4、/api/part-time-jobs/5 | 无 | deleted 为已删除 ID，重复删除返回 404 |
| GET /api/admin/stats、/api/stats/me | 无 | 平台按存量记录计数，个人按本人或所属职位计数，收藏仅计可见目标。embeddings 是行数，不能据此判断模型一致性 |
| GET /api/admin/audit-logs?limit=50 | limit 可选 | items、total。审计只记录动作、路由、编号或数量，不写正文。写入最多等待 2 秒，失败告警，业务与审计未共用事务 |
| POST /api/recommend | `{"resumeText":"做过推荐系统","topK":5}` | items、total、modelVersion、topK。支持 2–20000 字，省略 K 或填 0 默认 10，指定时 1–50。score 是余弦相似度，不能解读成录用概率 |
| POST /api/admin/reindex | 无 | reindexed、total、modelVersion。同一服务实例内防并发重建，失败时保留已经写入的向量 |

`/api/auth/resume/upload` 使用 multipart 表单字段 file，文件限 5 MiB，扩展名 txt、md、pdf。解析后立即保存正文，最大 20000 字。JSON 请求体上限 1 MiB。注册和登录各按每 IP 每秒 5 次、突发 10 次，上传每秒 1 次、突发 3 次，推荐每秒 10 次、突发 20 次。限流按单实例运行，不信任任意转发头。反向代理场景需核对代理地址和限流效果。

| HTTP | 常见业务码 | 调用方处理 |
| --- | --- | --- |
| 400 | 40000、40001、40091、40094 | 校正字段、管理目标或日志条数 |
| 401 | 40100、40101、40102 | 缺凭据、账号密码错误、令牌失效。旧请求不得清空新会话 |
| 403 | 40300、40301、40302 | 角色不符、账号停用、跨域预检拒绝 |
| 404、409 | 40400、40900、40901 | 无目标、操作冲突或邮箱重复 |
| 413、429 | 41300、41341、42900 | 缩小请求或按 Retry-After 稍后重试 |
| 502、503 | 50220、50300、50301 | 检查模型或重建失败数量、数据库健康及鉴权可用性，不得降级放行 |

接口以 `server/docs/swagger.json` 与运行时路由共同验收。开发地址为 `/swagger/index.html`。在 Swagger 的 Authorize 中完整输入 Bearer 前缀和本次登录的令牌。请求排错使用响应头 X-Request-ID，禁止复制登录响应到任务看板。
