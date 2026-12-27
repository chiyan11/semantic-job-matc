# Windows x64 release. Run from PowerShell 5.1+ with Node 22 and the Go version in server/go.mod.
[CmdletBinding()]
param([switch]$SkipInstall)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root 'release'
$zipName = 'semantic-job-matc-windows-amd64.zip'
$zipPath = Join-Path $output $zipName
Add-Type -AssemblyName System.IO.Compression

# Only these files and numbered migrations may enter the release. Never archive the working tree.
$files = [ordered]@{
    'server.exe' = Join-Path $root 'server/bin/server.exe'
    '.env.example' = Join-Path $root '.env.example'
    'docs/release.md' = Join-Path $root 'docs/release.md'
    'docs/platform.md' = Join-Path $root 'docs/platform.md'
}
$migrations = Get-ChildItem -LiteralPath (Join-Path $root 'server/migrations') -File -Filter '*.sql' | Sort-Object Name
if (!$migrations) { throw 'No numbered SQL migrations found.' }
foreach ($migration in $migrations) {
    if ($migration.Name -notmatch '^\d+_[a-zA-Z0-9_-]+\.sql$') { throw "Unexpected SQL file: $($migration.Name)" }
    $files["migrations/$($migration.Name)"] = $migration.FullName
}
foreach ($name in $files.Keys) {
    if ($name -ne 'server.exe' -and !(Test-Path -LiteralPath $files[$name] -PathType Leaf)) {
        throw "Missing release file: $name"
    }
}

Push-Location -LiteralPath (Join-Path $root 'web')
try {
    if (!$SkipInstall) {
        npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    }
    npm.cmd run build -- --outDir ../server/internal/webui/dist --emptyOutDir
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath '../server/internal/webui/dist/index.html')) {
        throw 'Frontend build failed'
    }
} finally {
    Pop-Location
}

$oldGoSettings = $env:GOOS, $env:GOARCH, $env:CGO_ENABLED
Push-Location -LiteralPath (Join-Path $root 'server')
try {
    $env:GOOS = 'windows'
    $env:GOARCH = 'amd64'
    $env:CGO_ENABLED = '0'
    New-Item -ItemType Directory -Path 'bin' -Force | Out-Null
    go build -mod=readonly -trimpath -buildvcs=false -ldflags '-s -w' -o bin/server.exe ./cmd/server
    if ($LASTEXITCODE -ne 0) { throw 'Backend build failed' }
} finally {
    $env:GOOS, $env:GOARCH, $env:CGO_ENABLED = $oldGoSettings
    Pop-Location
}

# Fixed order, paths and timestamps keep the archive independent of local checkout metadata.
New-Item -ItemType Directory -Path $output -Force | Out-Null
$timestamp = [DateTimeOffset]'2000-01-01T00:00:00Z'
$zip = [IO.Compression.ZipArchive]::new([IO.File]::Create($zipPath), [IO.Compression.ZipArchiveMode]::Create)
try {
    $checksums = foreach ($name in $files.Keys) {
        $entry = $zip.CreateEntry($name)
        $entry.LastWriteTime = $timestamp
        $inputFile = [IO.File]::OpenRead($files[$name])
        try {
            $stream = $entry.Open()
            try {
                $inputFile.CopyTo($stream)
            } finally {
                $stream.Dispose()
            }
            $inputFile.Position = 0
            $hash = (Get-FileHash -Algorithm SHA256 -InputStream $inputFile).Hash.ToLowerInvariant()
        } finally {
            $inputFile.Dispose()
        }
        "$hash  $name"
    }
    $manifest = $zip.CreateEntry('SHA256SUMS.txt')
    $manifest.LastWriteTime = $timestamp
    $writer = [IO.StreamWriter]::new($manifest.Open(), [Text.Encoding]::ASCII)
    try {
        $writer.Write(($checksums -join "`n") + "`n")
    } finally {
        $writer.Dispose()
    }
} finally {
    $zip.Dispose()
}
$digest = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$zipPath.sha256" -Value "$digest  $zipName" -Encoding ASCII
Write-Output "Created $zipPath ($digest)"
