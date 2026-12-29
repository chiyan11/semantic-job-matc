# Windows 发布与验收说明

维护人 A，部署协作 D · 2026-12-29 · API 0.4.0 候选版 · 数据库 00004

本轮以 `1565ae5` 为代码基线。解压后，求职者的个人中心应显示“求职偏好”和“收到的招聘邀请”，企业应看到“发出的招聘邀请”。求职者明确公开偏好后，已启用的企业可以在人才查询和收藏人才两处查看。开发服务器和解压版结果不一致时，先核对进程路径、ZIP 摘要与内嵌版本。

## 从 ZIP 启动

1. 使用 Windows x64，准备 PostgreSQL 16、pgvector 0.8.x 和 PostgreSQL 迁移工具 `goose-db` v3.29.0。发布包内置前端，运行时不用安装 Node 或 Go。数据库、模型和真实配置均不随包分发。
2. 对照交付记录和同目录的 `.sha256` 校验压缩包。从 ZIP 所在目录运行以下 PowerShell 命令。使用全新的目录解压，任何校验不匹配时停止。

```powershell
$ErrorActionPreference = 'Stop'
$zip = 'semantic-job-matc-windows-amd64.zip'
$expected = ((Get-Content -LiteralPath "$zip.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash -ne $expected) { throw 'ZIP 校验失败' }
$destination = Join-Path (Get-Location) ("check-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $zip -DestinationPath $destination
Set-Location -LiteralPath $destination
Get-Content -LiteralPath ./SHA256SUMS.txt | ForEach-Object {
    $hash, $relative = $_ -split '  ', 2
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $relative).Hash -ne $hash) {
        throw "校验失败 $relative"
    }
}
```

3. 启动 PostgreSQL。为演示创建空库 `jobmatc`，数据库需支持 `CREATE EXTENSION vector`。已有数据先用 pg_dump 备份到受控目录，验证备份可恢复。若使用本机便携版，仓库根目录可运行 `bash scripts/db-start.sh`，此脚本依赖已初始化的本机数据目录。
4. 首次配置复制模板。示例连接适用于本机无需口令的独立开发数据库，连接其他实例需替换。带密码时优先使用数据库凭据文件，避免写入命令历史。配置文件和环境变量中必须使用同一目标库。已有环境变量优先，启动会读取当前、上一级、上两级目录中最近一份 .env。

```powershell
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
$env:DATABASE_URL = 'postgres://postgres@127.0.0.1:5432/jobmatc?sslmode=disable'
$env:GOOSE_DRIVER = 'postgres'
$env:GOOSE_DBSTRING = $env:DATABASE_URL
goose-db -env none -dir migrations up
if ($LASTEXITCODE -ne 0) { throw '迁移失败，请先检查数据库和 pgvector' }
goose-db -env none -dir migrations status
if ($LASTEXITCODE -ne 0) { throw '无法核对迁移状态' }
Remove-Item Env:GOOSE_DBSTRING, Env:GOOSE_DRIVER -ErrorAction SilentlyContinue
./server.exe
```

5. 确认 00001 到 00004 均已执行。浏览器访问 [首页](http://127.0.0.1:18080/)、[健康检查](http://127.0.0.1:18080/healthz) 和开发模式的 [Swagger](http://127.0.0.1:18080/swagger/index.html)。停止服务按 Ctrl+C，最多等待 10 秒退出。跨越 00003 的旧会话需重新登录，00004 本身不轮换令牌。
6. `APP_ENV=development` 且 `SEED_DEMO=true` 时，空库启动会在同一事务内创建三种演示身份、六个职位和各两条资讯、招聘会、兼职，账号见登录页。已有用户或内容时不会补写、重置或覆盖资料。忘记演示密码请另建空演示库，不要清空原库。

## 配置与场景

| 场景 | 要求 |
| --- | --- |
| 本机演示 | 默认 SERVER_HOST=127.0.0.1，SERVER_PORT=18080。Vite 5173 调试时 CORS_ALLOW_ORIGINS 填精确来源。默认 hash-v1 只验证链路 |
| 真实模型验收 | EMBEDDING_PROVIDER=openai_compatible，配置 EMBEDDING_API_BASE、EMBEDDING_MODEL 和服务要求的密钥。基础地址由程序追加 /embeddings。远程用 HTTPS，本机回环可用 HTTP。模型名不能使用 hash- 前缀。实际维度、EMBEDDING_DIM 与数据库列须一致，当前 256 |
| 外部部署准备 | 使用独立数据库和受控管理员身份。设置 APP_ENV=production、SEED_DEMO=false、独立随机 JWT_SECRET 至少 32 字节，移除开发来源，使用受信任的 HTTPS 入口。生产模式关闭 Swagger。关闭播种不会删除历史演示账号，严禁复用演示数据库 |
| 首位管理员 | 非演示环境不开放管理员注册。先由授权人员在隔离环境注册自己的账号，核验身份和 ID 后，由数据库管理员通过受控变更把该账号的 role 改为 admin 并递增 token_version，记录变更后重新登录。对外开放前完成身份核验 |

启动时最多用 45 秒检查依赖、播种及补齐缺少的向量。补齐失败时保留关键词查询，管理员可重建。健康接口只验证应用和数据库，不能作为 AI 效果证据。重建全部成功才返回 200，部分失败返回 502，已完成项仍保留。当前每个职位只存一版向量，切换前先备份，切换后核对版本与条数。

## 从仓库构建和验证

### 从 GoLand 运行后端时启动 PostgreSQL

Windows 本机开发可在项目根目录的 `.env` 或 GoLand 后端运行配置中设置 `LOCAL_POSTGRES_AUTOSTART=true`。为后端选择 `server` 工作目录并运行 `cmd/server`，前端照常运行 `npm run dev`。使用已有的前后端运行组合也有效。仅打开 IDE 或添加数据库面板连接不会触发这个选项。

- 默认关闭。只允许 `APP_ENV=development`，连接地址限 `localhost` 或 `127.0.0.1`，查询参数只允许 `sslmode`。使用连接地址中的端口，缺省 5432。其他环境及远程库请保持关闭。
- 本机端口已有监听时不启动第二个实例，由后端继续验证身份和库表。端口空闲时使用 `%USERPROFILE%\.local\pg16\pgsql\bin\pg_ctl.exe` 等待数据库就绪，最多 30 秒。默认数据目录为 `%USERPROFILE%\.local\pg16\data`，也可用 `PGDATA` 指定已初始化的本地绝对路径。数据库日志为数据目录下的 `local-start.log`。停止后端后数据库仍会运行。
- 自动启动只负责已有实例，不创建数据目录或数据库，不执行迁移。首次准备或有新迁移时，从仓库根目录运行 `.\一键启动.cmd -DatabaseOnly`。关闭自动启动时也可以使用此命令。避免重复启动占用 18080 或 5173 的进程。

如果 GoLand 报 `database connection failed`，先确认工作目录和数据库地址，检查运行配置是否覆盖了本机配置。用 `Test-NetConnection localhost -Port 5432` 检查默认端口，自定义环境请换成实际地址和端口。端口已有监听但仍无法连接时，检查进程归属、数据库名、凭据和迁移版本。不要删除数据目录或强制移除数据库锁文件。

### 真实模型与构建检查

真实模型复验使用仓库内的 `docs/embedding-evaluation.md` 和 `server/eval/qwen.py`。请另建隔离演示库并使用合成数据。先启动适配器，在启动解压版的 PowerShell 会话设置以下变量，关闭该会话即可解除覆盖。不要在日常开发库上试切模型。

```powershell
$env:EMBEDDING_PROVIDER = 'openai_compatible'
$env:EMBEDDING_API_BASE = 'http://127.0.0.1:18563/v1'
$env:EMBEDDING_MODEL = 'Qwen3-Embedding-0.6B-q4-c25a394-256'
$env:EMBEDDING_DIM = '256'
```

启动后用管理员重建，核对成功数、模型版本，再用求职者发起短文本推荐。此适配器只接受单条、最多 512 token 的输入。模型调用失败时检查服务和配置，不得用 hash 结果代替。

- 依赖版本参考 `server/go.mod`、`web/package-lock.json` 及 CI。Go 1.27.5，CI 与 Docker 使用 Node 22，本次 Windows 打包使用 Node 24.16.0。检查工具为 golangci-lint v2.16.0、swag CLI v1.16.4。SQL 工具需命名为 `goose-db`，避免与其他同名程序混用。
- 准备独立的 `jobmatc_test`，先运行 `goose-db -env none -dir server/migrations postgres "$env:TEST_DATABASE_URL" up`。测试 URL 必须明确指向该库，需有创建临时 schema 的权限。未传 TEST_DATABASE_URL 时接口集成测试会跳过。
- 在 `server` 依次执行 `go vet ./...`、`go test -count=1 ./...`、`go test -race -count=1 ./...`、`golangci-lint run ./...`。竞态检测需可用的 C 编译器。Windows 上若 cgo 处理中文路径失败，可仅在当前终端把 TMP、TEMP、GOTMPDIR 统一指向已创建的纯英文临时目录，使用 PostgreSQL 工具的绝对路径。
- 在 `web` 执行 `npm ci`、`npm run lint`、`npm run test`、`npm run build`。回到根目录执行 `pwsh -File scripts/release.ps1`。已有与锁文件一致的依赖时可加 `-SkipInstall`。脚本重建内嵌目录，用 Go 构建 `server/bin/server.exe`，输出 `release/semantic-job-matc-windows-amd64.zip` 与外部 SHA-256 文件。
- ZIP 仅收录可执行文件、配置模板、编号 SQL、平台文档、本说明与校验清单。发布物在 Git 忽略目录。应将校验值独立留存，不以工作区中的旧二进制替代验收包。

## Compose 与恢复

在仓库根目录用 .env 设置独立的 POSTGRES_PASSWORD 和 JWT_SECRET，按场景选择 SEED_DEMO。先用 `docker compose config --quiet` 检查，Docker 引擎可访问时执行 `docker compose up --build --wait`。容器使用 db 服务地址和 PGPASSWORD，启动时先执行迁移，默认仅向宿主机回环地址映射 5432、18080。若本机数据库已占用 5432，可在独立终端设置 `$env:POSTGRES_HOST_PORT='15432'`，容器内部仍连 db:5432。停止用 `docker compose down`，保留数据卷。本机 2026-12-29 已在 WSL 3.0.5 + Docker Desktop 4.103.0 下用独立项目 `jobmatc-d-coldstart` 空卷实测通过（db/app 双 healthy，三角色接口回归 63 项 0 失败），见[测试报告](test-report.md)第 10.5 节。

发布失败先停应用、留存脱敏日志，核对版本和备份。在独立恢复库验证原版本后切回。00004 遇到任何求职偏好会阻止回滚，00003 遇到邀请或关闭职位也会中止。禁止删除业务记录强行降级。演示前备份与恢复演练由 A/D 现场确认，禁止把含个人数据的备份装入发布包。

## 候选版检查单

| 检查 | 预期 |
| --- | --- |
| 三个演示账号依次登录，退出后切换身份 | 菜单随角色变化，前一账号的私有数据不可见 |
| 求职者填写岗位和城市，保存并刷新，再改回私有、确认清除 | 默认私有。改回私有时本人保留内容，清除后本人读取为空。企业和管理员均无编辑表单 |
| 企业发出邀请后，双方分别回到个人中心 | 发出数和收到数各增加 1。换号后应显示当前账号的统计 |
| 向同一职位重复提交申请，再用两个窗口先后接受和拒绝同一邀请 | 两次冲突均为 HTTP 409、业务码 40900。重复申请保留附言，并发处理后显示先前成功的终态，不再显示过期按钮。确认没有自动重发 |
| 企业先收藏人才，检查人才查询和个人中心“收藏的人才” | 仅公开时两处显示目标职位，城市留空显示“不限”。私有或清除后重新查询，接口省略 `preference`，页面不再展示。管理员无法查看 |
| 同一企业再次向同一人发送同一职位的邀请 | 返回 HTTP 409、业务码 40900。保留附言，不自动重发，回读邀请记录，统计不应增加 |
| 求职者修改简历，重启，重新登录 | 资料保持，推荐返回当前模型版本和分数，收藏、申请可查询 |
| 企业发布，求职者投递，企业查看 | 只有本单位收到申请，其他企业不可见 |
| 管理员在 Swagger 读取、修改单位和个人基本资料，停用再恢复 | 停用期间拒绝，恢复后旧令牌失效，审计可追溯，普通账号被拒绝 |
| 两类资讯、招聘会、兼职逐一新增、修改、查询、删除 | 查询反映变更，重复删除返回 404。对照后台页面和 Swagger 验证 |
| 管理员重建向量，求职者再查询 | 成功数等于总数，关闭职位与停用发布者无结果。使用真实模型另做异词对照评测 |

本轮 A 在基线 `1565ae5` 上集成本机 PostgreSQL 按需启动与内嵌前端后重新构建，用于本机联调。当前交付包含 PR #19 的企业偏好展示与重复邀请处理、个人偏好表单、收发箱、职位管理和推荐详情跳转。A 的 Compose 与 Windows 解压包各通过 26 步 81 项检查，见 [platform-acceptance.md](platform-acceptance.md)；D 的独立空库验收及 26 张截图见 [test-report.md](test-report.md) 第 10 节，本机 Docker 空卷冷启动另有 63 项接口回归 0 失败（O-1 已关闭）。真实模型评测见 [embedding-evaluation.md](embedding-evaluation.md)。后续重新打包须按上表单独复核包摘要、数据库、模型和实际页面，容器可运行性以当前机器实测为准。
