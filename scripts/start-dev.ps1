[CmdletBinding()]
param([switch]$NoBrowser, [switch]$DatabaseOnly)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$server = Join-Path $root 'server'
$web = Join-Path $root 'web'
$logs = Join-Path $root 'tmp\dev'
$api = 'http://localhost:18080'
$site = 'http://localhost:5173'

# 与后端一致，优先使用进程环境，其次读取首个 .env。只接受字面值，不执行配置内容。
function Read-Setting([string]$Name, [string]$Default = '') {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ($value) { return $value }
    $setting = $Default
    foreach ($line in $settings) {
        if ($line -cnotmatch "^\s*(?:export\s+)?$Name\s*=\s*(.*?)\s*$") { continue }
        $raw = $Matches[1]
        # Preserve # inside quotes or a URL. An unquoted comment needs preceding whitespace.
        if ($raw -match '^"([^"]*)"\s*(?:#.*)?$' -or $raw -match "^'([^']*)'\s*(?:#.*)?$") {
            $setting = $Matches[1]
        } elseif ($raw -match '^["'']') {
            throw "$Name 引号不匹配，请检查本地配置。"
        } else {
            $setting = ($raw -replace '\s+#.*$', '').Trim()
        }
        if ($setting -match '\$' -or $setting.Contains('\')) {
            throw "$Name 包含变量或转义字符，请通过进程环境变量提供完整值。"
        }
    }
    return $setting
}

function Test-PortInUse([int]$Port) {
    $network = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
    return $Port -in $network.GetActiveTcpListeners().Port
}

function Start-Database {
    $pgHome = Join-Path $HOME '.local\pg16'
    $pgRoot = if ($env:PGROOT) { $env:PGROOT } else { Join-Path $pgHome 'pgsql' }
    $data = if ($env:PGDATA) { $env:PGDATA } else { Join-Path $pgHome 'data' }
    $log = if ($env:PGLOG) { $env:PGLOG } else { Join-Path $pgHome 'server.log' }
    $ctl = Join-Path $pgRoot 'bin\pg_ctl.exe'
    $ready = Join-Path $pgRoot 'bin\pg_isready.exe'
    $port = if ($db.Port -gt 0) { $db.Port } else { 5432 }
    if (Test-PortInUse $port) {
        Write-Host "[1/4] 数据库端口 $port 已监听，跳过启动，检查连接。"
    } else {
        if (!(Test-Path -LiteralPath $ctl) -or !(Test-Path -LiteralPath "$data\PG_VERSION")) {
            throw "找不到便携版 PostgreSQL 或已初始化的数据目录。请检查 $pgRoot 和 $data。"
        }
        Write-Host '[1/4] 启动本机 PostgreSQL …'
        & $ctl -D $data -l $log -o "-p $port -c listen_addresses=localhost" -w -t 60 start
        if ($LASTEXITCODE -ne 0) { throw "数据库启动失败，请查看 $log" }
    }
    if (Test-Path -LiteralPath $ready) {
        & $ready -q -t 5 -h $db.Host -p $port -d $db.AbsolutePath.TrimStart('/') -U $db.UserInfo.Split(':')[0]
        if ($LASTEXITCODE -ne 0) { throw "端口 $port 上的 PostgreSQL 未就绪，请检查占用情况和数据库日志。" }
    }
}

function Update-Database {
    Write-Host '[2/4] 检查数据库迁移 …'
    $goose = Get-Command 'goose-db.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $tool = if ($goose) { $goose.Source } else { Join-Path $HOME 'go\bin\goose-db.exe' }
    if (!(Test-Path -LiteralPath $tool)) { throw '未找到 goose-db.exe，请按 README 安装数据库迁移工具。' }
    # 连接串只通过进程环境传递。Goose up 依据版本表跳过已执行的迁移。
    $env:GOOSE_DRIVER = 'postgres'
    $env:GOOSE_DBSTRING = $dsn
    try {
        $ErrorActionPreference = 'Continue'
        $output = & $tool -env none -dir "$server\migrations" up 2>&1
        $result = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = 'Stop'
        Remove-Item Env:GOOSE_DBSTRING, Env:GOOSE_DRIVER -ErrorAction SilentlyContinue
    }
    if ($result -ne 0) {
        throw '数据库连接或迁移失败。请检查 DATABASE_URL、pgvector 和迁移权限，启动已停止。'
    }
    $applied = [regex]::Matches(($output -join " "), 'OK\s+(\d+_\S+\.sql)')
    if ($applied.Count) {
        foreach ($item in $applied) { Write-Host "      已应用 $($item.Groups[1].Value)" }
    } else {
        Write-Host '      数据库已是最新版本，跳过迁移。'
    }
}

function Test-Project([string]$Url, [switch]$Frontend) {
    try {
        $options = @{ UseBasicParsing = $true; TimeoutSec = 2; MaximumRedirection = 0 }
        if ($Frontend) {
            $html = (Invoke-WebRequest "$Url/" @options).Content
            if ($html -notmatch 'semantic-job-matc' -or $html -notmatch '/@vite/client') { return $false }
        }
        $health = Invoke-RestMethod "$Url/healthz" @options
        return ($health.code -eq 0 -and $health.data.db -eq 'up' -and $health.data.embeddingDim -gt 0)
    } catch { return $false }
}

function Start-Component([switch]$Frontend) {
    if ($Frontend) {
        $label = '[4/4] 前端'
        $name = 'vite'
        $url = $site
        $dir = $web
    } else {
        $label = '[3/4] 后端'
        $name = 'backend'
        $url = $api
        $dir = $server
    }
    $port = ([uri]$url).Port
    if (Test-PortInUse $port) {
        if (Test-Project $url -Frontend:$Frontend) {
            Write-Host "$label 已就绪，跳过启动。"
            return
        }
        throw "$label 端口 $port 已占用，但项目健康检查失败。请检查已有进程，脚本不会强制关闭它。"
    }
    Write-Host "$label 正在启动 …"
    if ($Frontend) {
        $exe = Get-Command 'node.exe' -CommandType Application | Select-Object -First 1 -ExpandProperty Source
        if (!(Test-Path -LiteralPath "$web\node_modules\vite\bin\vite.js")) {
            throw '缺少前端依赖，请在 web 目录运行 npm ci。'
        }
        $arguments = @('node_modules/vite/bin/vite.js', '--host', 'localhost', '--port', $port, '--strictPort')
    } else {
        $exe = Join-Path $logs 'backend.exe'
        Push-Location $server
        try {
            & go.exe build -o $exe ./cmd/server
            if ($LASTEXITCODE -ne 0) { throw '后端编译失败，请检查上方 Go 编译信息。' }
        } finally { Pop-Location }
    }
    $options = @{
        FilePath = $exe
        WorkingDirectory = $dir
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = "$logs\$name.out.log"
        RedirectStandardError = "$logs\$name.err.log"
    }
    if ($Frontend) { $options.ArgumentList = $arguments }
    $process = Start-Process @options
    $deadline = [DateTime]::UtcNow.AddSeconds(65)
    do {
        Start-Sleep -Milliseconds 500
        if ($process.HasExited) { break }
        if ((Test-PortInUse $port) -and (Test-Project $url -Frontend:$Frontend)) {
            Write-Host "$label 已就绪，PID $($process.Id)。"
            return
        }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "$label 未能就绪，请查看 $logs\$name.err.log 和 $name.out.log。"
}

$lock = $null
try {
    New-Item -ItemType Directory -Force -Path $logs | Out-Null
    try {
        $lock = [IO.File]::Open("$logs\start.lock", 'OpenOrCreate', 'ReadWrite', 'None')
    } catch [IO.IOException] {
        Write-Host '已有启动任务正在运行，请等待该窗口完成。'
        exit 0
    }
    $config = @("$server\.env", "$root\.env") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    $settings = if ($config) { Get-Content -LiteralPath $config -Encoding UTF8 }
    $dsn = Read-Setting 'DATABASE_URL'
    $db = $null
    if ((Read-Setting 'APP_ENV' 'development') -ne 'development' -or
        ![uri]::TryCreate($dsn, [UriKind]::Absolute, [ref]$db) -or
        $db.Scheme -notin 'postgres','postgresql' -or $db.Host -notin 'localhost','127.0.0.1' -or
        $db.Query -match '(?i)[?&](host|hostaddr|port|service)=') {
        throw '仅支持本机开发库，请检查 .env 的 APP_ENV 和 DATABASE_URL。'
    }
    if (!$DatabaseOnly -and (Read-Setting 'SERVER_PORT' '18080') -ne '18080') {
        throw '当前 Vite 代理指向 18080，请核对 .env 的 SERVER_PORT 和 web/vite.config.ts。'
    }
    Start-Database
    Update-Database
    if ($DatabaseOnly) {
        Write-Host '数据库已就绪。请在 GoLand 服务中启动后端和前端。' -ForegroundColor Green
        return
    }
    Start-Component
    Start-Component -Frontend
    Write-Host "启动完成。前端 $site/   后端 $api/healthz" -ForegroundColor Green
    if (!$NoBrowser) {
        try { Start-Process $site }
        catch { Write-Warning "服务已就绪，请手动打开 $site/" }
    }
} catch {
    Write-Host "启动失败。$($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
