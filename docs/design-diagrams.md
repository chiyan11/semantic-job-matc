# 设计图汇总（用例 / 类 / 包 / 组件 / 部署 / 协作 / 序列）

维护人：毛兆乾（D） · 2026-12-28 · 核对基线：`main` `25b5148`（API 0.4.0、迁移 00004）

本文件是 D03「答辩定稿」要求的设计图汇总，按最终合入代码与表结构核对绘制。组件图、时序图（后台查询与停用）、ER 图另见 [platform.md](platform.md)；平台权限流程图见 [platform-acceptance.md](platform-acceptance.md)。所有图均为 Mermaid 文本，随仓库版本可追溯。

## 1. 业务用例图

```mermaid
flowchart LR
    guest([访客])
    seeker([求职者])
    employer([招聘企业])
    admin([管理员])

    subgraph 公共浏览
        UC1[浏览公开职位与详情]
        UC2[查看招聘单位主页]
        UC3[阅读就业指南 / 切换分类]
        UC4[查看招聘会与兼职]
        UC5[登录 / 注册]
    end

    subgraph 求职者
        UC6[维护个人资料与简历附件]
        UC7[关键词查询与收藏职位]
        UC8[实时语义职位推荐 / 语义搜索]
        UC9[发送 / 撤回求职申请]
        UC10[接受 / 拒绝企业邀请]
    end

    subgraph 招聘企业
        UC11[维护企业资料]
        UC12[发布 / 编辑 / 开闭本单位职位]
        UC13[检索并收藏人才]
        UC14[用本单位开放职位发送 / 撤回邀请]
        UC15[接受 / 拒绝收到的申请]
    end

    subgraph 管理员
        UC16[查看平台统计与审计]
        UC17[启停 / 恢复账号、编辑用户资料]
        UC18[重建职位向量索引]
        UC19[发布 / 编辑 / 删除资讯、招聘会、兼职]
    end

    guest --> UC1 & UC2 & UC3 & UC4 & UC5
    seeker --> UC1 & UC2 & UC3 & UC4 & UC6 & UC7 & UC8 & UC9 & UC10
    employer --> UC1 & UC3 & UC4 & UC11 & UC12 & UC13 & UC14 & UC15
    admin --> UC1 & UC3 & UC4 & UC16 & UC17 & UC18 & UC19
```

说明：求职偏好的「未公开 / 公开 / 撤销公开」接口（B03）尚未上线，未列入已实现用例；其数据库约束已在 00004 落地。

## 2. 业务类图（与表结构一致）

```mermaid
classDiagram
    class User {
        +int64 id
        +string email
        +string passwordHash
        +string name
        +string role "seeker | employer | admin"
        +string phone
        +string bio
        +string resumeText
        +bool disabled
        +int64 tokenVersion
        +time createdAt
    }
    class Job {
        +int64 id
        +int64 employerId
        +string title
        +string company
        +string city
        +string description
        +string status "open | closed"
        +time createdAt
    }
    class JobEmbedding {
        +int64 jobId
        +string modelVersion
        +vector256 embedding
    }
    class JobIntent {
        +int64 id
        +int64 jobId
        +int64 seekerId
        +string message
        +string status "pending | accepted | rejected | withdrawn"
        +time createdAt
    }
    class RecruitmentInvitation {
        +int64 id
        +int64 jobId
        +int64 seekerId
        +string message
        +string status "pending | accepted | rejected | withdrawn"
        +time createdAt
    }
    class Favorite {
        +int64 id
        +int64 userId
        +string targetType
        +int64 targetId
        +time createdAt
    }
    class SeekerPreference {
        +int64 seekerId
        +string targetTitle
        +string city
        +string visibility "private | employers"
    }
    class News {
        +int64 id
        +string title
        +string category "职场资讯 | 热点资讯"
        +string content
        +int64 authorId
        +time createdAt
    }
    class JobFair {
        +int64 id
        +string title
        +string city
        +string venue
        +string eventDate
        +string description
    }
    class PartTimeJob {
        +int64 id
        +string title
        +string company
        +string city
        +string salary
        +string description
    }
    class AuditLog {
        +int64 id
        +int64 userId
        +string action
        +string detail
        +time createdAt
    }

    User "1" --> "0..*" Job : employer_id 发布
    Job "1" --> "0..1" JobEmbedding : job_id 当前模型向量
    User "1" --> "0..*" JobIntent : seeker_id 提交
    Job "1" --> "0..*" JobIntent : job_id 收到
    User "1" --> "0..*" RecruitmentInvitation : seeker_id 收到
    Job "1" --> "0..*" RecruitmentInvitation : job_id 发出
    User "1" --> "0..*" Favorite : user_id
    User "1" --> "0..1" SeekerPreference : seeker_id 默认私有
    User "1" --> "0..*" News : author_id
    User "1" --> "0..*" AuditLog : user_id 可空
```

说明：`favorites` 以 `(user_id, target_type, target_id)` 多态引用职位或人才；`job_intents` 与 `recruitment_invitations` 各自独立去重，同一职位同一人可同时存在两类记录；`available_jobs` 为仅含 `open` 状态且企业未停用、已生成当前模型向量的视图。迁移版本 00001–00004，测试库与开发库均已升级到 4。

## 3. 包图

```mermaid
flowchart TB
    subgraph repo[仓库根]
        subgraph web[web/ 前端 SPA]
            W1[src/app<br/>App 外壳 / routes 路由与菜单权限]
            W2[src/shared<br/>http 客户端 / AuthContext / 类型 / ErrorBoundary / utils]
            W3[src/features/auth]
            W4[src/features/jobs]
            W5[src/features/recommend]
            W6[src/features/intents]
            W7[src/features/profile]
            W8[src/features/talents]
            W9[src/features/admin]
            W10[src/features/news]
            W11[src/features/job-fairs]
            W12[src/features/favorites]
        end
        subgraph server[server/ Go 后端]
            S0[cmd/server<br/>进程入口]
            S1[internal/app<br/>路由装配 / 启动 / 集成测试]
            S2[internal/config<br/>配置与校验]
            S3[internal/handler<br/>HTTP 处理器 / 校验]
            S4[internal/service<br/>业务编排]
            S5[internal/repository/postgres<br/>SQL 与事务]
            S6[internal/model<br/>领域模型]
            S7[internal/middleware<br/>鉴权 / 限流 / CORS / 审计]
            S8[internal/security<br/>口令哈希 / JWT]
            S9[internal/embed<br/>hash 与 openai_compatible 向量化]
            S10[internal/resume<br/>txt/md/pdf 文本提取]
            S11[internal/webui<br/>前端 dist 内嵌]
            S12[docs<br/>Swagger 生成]
            S13[eval/qwen.py<br/>本机 Qwen 评测适配器]
            S14[migrations<br/>00001–00004]
        end
        scripts[scripts/ 构建与发布脚本]
        compose[Dockerfile / docker-compose.yml]
        ci[.github/workflows/ci.yml]
    end
    W1 --> W2
    W3 & W4 & W5 & W6 & W7 & W8 & W9 & W10 & W11 & W12 --> W2
    W1 --> W3 & W4 & W5 & W6 & W7 & W8 & W9 & W10 & W11
    S0 --> S1
    S1 --> S2 & S3 & S4 & S5 & S7 & S8 & S9 & S10 & S11
    S3 --> S4 & S6
    S4 --> S5 & S6 & S9
    S5 --> S6 & S14
    S7 --> S8
    S9 -.HTTP 18563.-> S13
    S1 --> S12
```

## 4. 组件图

```mermaid
flowchart LR
    subgraph browser[浏览器]
        UI[React 18 SPA<br/>Vite 按路由分包]
    end
    subgraph server[Go 模块化单体 server.exe]
        Router[Gin 路由 + 中间件<br/>JWT 鉴权 / 角色校验 / BodyLimit / 限流 / CORS / 安全头]
        Handler[handler 处理器]
        Service[service 业务服务]
        Store[repository/postgres 仓储]
        Embed[embed 向量化器<br/>hash-v1 或 openai_compatible]
        Resume[resume 解析器]
        WebUI[webui 内嵌静态资源]
        Audit[audit_logs 记录]
    end
    PG[(PostgreSQL 16<br/>+ pgvector 0.8.6)]
    Model[可选：OpenAI 兼容向量服务<br/>如本机 qwen.py:18563]

    UI -->|HTTP /api, /healthz| Router
    Router --> WebUI
    Router --> Handler
    Handler --> Service
    Handler --> Audit
    Service --> Store
    Service --> Embed
    Service --> Resume
    Store -->|pgx 连接池| PG
    Embed -->|/v1/embeddings| Model
```

## 5. 部署图

```mermaid
flowchart TB
    subgraph local[本机 / 演示环境（Windows 11）]
        B[浏览器 Edge / Chrome]
        S["server-d.exe :18080<br/>内嵌前端 + API + Swagger（开发模式）"]
        D[(PostgreSQL 16 :5432<br/>jobmatc / jobmatc_test / 彩排库)]
        Q["可选 Python 3.11<br/>server/eval/qwen.py :18563"]
        B -->|http://127.0.0.1:18080| S
        S -->|postgres://…:5432| D
        S -. EMBEDDING_PROVIDER=openai_compatible .-> Q
    end
    subgraph docker[容器环境（A 候选验收 / CI integration）]
        C1["app 容器<br/>宿主 48082 → 容器 18080"]
        C2[("db 容器 pgvector/pgvector:pg16<br/>宿主 45432 → 容器 5432")]
        C1 --> C2
    end
    subgraph gh[GitHub Actions]
        J1[backend job: pgvector 服务 + go test -race + lint]
        J2[frontend job: Node 22 lint/test/build]
        J3[integration job: docker compose up --build --wait]
    end
```

说明：本机演示默认 `EMBEDDING_PROVIDER=hash`（`hash-v1`、256 维），只验证链路；真实模型评测使用独立测试库与 `server/eval/qwen.py`（模型 `Qwen3-Embedding-0.6B-q4-c25a394-256`），不改变应用默认配置。

## 6. 协作图（对象协作，编号对应时序）

**6.1 发送面试邀请（企业）**

```mermaid
flowchart LR
    1["1: TalentPage<br/>点击邀请 / InviteModal"] --> 2["2: features/talents/api.ts<br/>fetchMyJobs() 筛选 open 后 POST /api/jobs/:id/invitations"]
    2 --> 3["3: middleware<br/>JWT → RequireRole(employer)"]
    3 --> 4["4: handler.intents<br/>绑定 seekerId/message 并校验"]
    4 --> 5["5: service 业务校验<br/>职位归属 + 开放状态 + 去重"]
    5 --> 6["6: repository<br/>INSERT recruitment_invitations"]
    6 --> 7["7: handler 返回 201 Intent"]
    7 --> 8["8: 前端失效 ['invitations'] ['my-stats']"]
```

**6.2 实时语义推荐（求职者）**

```mermaid
flowchart LR
    1["1: RecommendPage<br/>POST /api/recommend resumeText/topK"] --> 2["2: middleware 鉴权 / RequireRole(seeker)"]
    2 --> 3["3: service 推荐流程<br/>读取配置的 provider / model / dim"]
    3 --> 4["4: embed<br/>hash 或 openai_compatible 生成查询向量"]
    4 --> 5["5: repository<br/>available_jobs JOIN job_embeddings<br/>同 model_version 按 <=> 排序 LIMIT topK"]
    5 --> 6["6: 返回 items / modelVersion / 分数"]
    6 --> 7["7: 前端展示模型标识与 hash 占位警告"]
```

## 7. 序列图

### 7.1 求职申请与处理（含状态流转）

```mermaid
sequenceDiagram
    autonumber
    actor S as 求职者
    participant W as React 前端
    participant A as Go API 中间件
    participant H as handler/service
    participant P as PostgreSQL

    S->>W: 打开职位详情，点击「发送求职意向」
    W->>A: POST /api/jobs/{id}/intents (JWT seeker)
    A->>H: 角色校验通过，进入意向处理器
    H->>P: 校验职位 open 且非本人 + 唯一约束 (job_id, seeker_id)
    P-->>H: 插入 job_intents (status=pending)
    H-->>W: 201 返回申请
    W-->>S: 提示已发送并刷新「我的申请」
    actor E as 招聘企业
    E->>W: 登录企业，打开「求职意向 → 收到的申请」
    W->>A: PUT /api/intents/{id}/status {status: accepted}
    A->>H: RequireRole(employer)，校验归属与 pending
    H->>P: 更新 status=accepted（条件更新防并发重复处理）
    P-->>H: 1 行
    H-->>W: 200 返回已接受
    W-->>E: 提示已接受申请，刷新列表与统计
```

### 7.2 管理员停用账号与旧会话失效

```mermaid
sequenceDiagram
    autonumber
    actor Ad as 管理员
    participant W as React 后台页
    participant A as 中间件 + handler
    participant P as PostgreSQL
    participant U as 目标账号旧会话

    Ad->>W: 后台用户列表点击「停用」并确认
    W->>A: PUT /api/admin/users/{id}/disabled {disabled: true}
    A->>P: token_version + 1、disabled = true，写审计 admin.user.disabled
    P-->>A: 提交成功
    A-->>W: 200
    U->>A: 携旧 JWT 请求任意鉴权接口
    A->>P: 校验签名、账号状态与 token_version
    P-->>A: 已停用 / 版本不匹配
    A-->>U: 403 (40301) 或 401 (40102)；恢复后需重新登录
```

### 7.3 注册企业并发布职位（建索引）

```mermaid
sequenceDiagram
    autonumber
    actor E as 招聘企业
    participant W as React 前端
    participant A as Go API
    participant Emb as embed 向量化器
    participant P as PostgreSQL

    E->>W: 注册企业 / 登录
    W->>A: POST /api/auth/register {role: employer}
    A->>P: 创建 users 记录，签发 JWT
    E->>W: 填写职位标题/单位/城市/描述并发布
    W->>A: POST /api/jobs
    A->>Emb: 拼接标题+单位+城市+描述生成向量
    Emb-->>A: 256 维向量 + model_version
    A->>P: 事务写入 jobs (open) 与 job_embeddings
    P-->>A: 提交
    A-->>W: 201 {indexed: true}
```

## 8. 图与代码对照核对表

| 图 | 核对对象 | 结论 |
| --- | --- | --- |
| 用例图 | `web/src/app/routes.tsx` 路由、`server/internal/handler` 路由注册与权限 | 一致；B03 偏好三态接口未上线，已单列说明 |
| 类图 | `server/migrations/00001–00004`、`server/internal/model` | 一致；12 张表 + `available_jobs` 视图 |
| 包图 | `server/internal/*`、`web/src/*` 实际目录 | 一致；`internal/app` 含装配与集成测试 |
| 组件图 | `handler/service/repository`、`embed`、`resume`、`webui` | 一致 |
| 部署图 | `.env` 默认值、`docker-compose.yml` 宿主端口 45432/48082、`ci.yml` 三 job | 一致（Compose 端口取自 `platform-acceptance.md` 记录） |
| 协作/序列图 | `Service` 层校验、`RequireRole` 中间件、状态机取值 `pending/accepted/rejected/withdrawn` | 一致 |