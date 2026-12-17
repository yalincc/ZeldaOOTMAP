<#
.SYNOPSIS
    ZeldaOOTMAP & OOTNavi 一键构建 → 白名单组装 → 生成增量更新清单（对齐 TOTKmap 规范）。

.EXAMPLE
    .\tools\release.ps1 -Version v1.1.0 -MapVersion V1.1.0
    .\tools\release.ps1 -Version v1.1.0 -MapVersion V1.1.0 -SkipBuild
    .\tools\release.ps1 -Version v1.1.0 -MapVersion V1.1.0 -WithZip
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [Parameter(Mandatory = $true)]
    [string]$MapVersion,

    [string[]]$NavNotes = @(
        "适配最新版 Longshot，并自动识别新版 profiles/.../saves/save-work/ 存档目录。",
        "新增更新系统，可一键增量更新离线地图与导航程序本体，后续更新无需重新下载整包。"
    ),

    [string[]]$MapNotes = @(
        "网页免安装自动同步，「加载存档」一次，游戏内每次保存自动同步进度。",
        "跨区点位与任务引导优化，支持迷宫自动切层与三层地图联动显示。"
    ),

    [switch]$SkipBuild,
    [switch]$WithZip
)

$ErrorActionPreference = "Stop"

$repoDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$guiDir  = Join-Path $repoDir "ootnavi-gui"
$appDir  = Join-Path $repoDir "app"
$relDir  = Join-Path $repoDir "release"
New-Item -ItemType Directory -Path $relDir -Force | Out-Null

# 1. 校验版本号一致性
Write-Host "=== [1/5] 校验版本号一致性 (nav=$Version, map=$MapVersion) ===" -ForegroundColor Cyan
$appGo = Get-Content (Join-Path $guiDir "app.go") -Raw -Encoding UTF8
if ($appGo -notmatch "const guiVersion = `"$([regex]::Escape($Version))`"") {
    throw "ootnavi-gui/app.go 中的 guiVersion 与 -Version ($Version) 不一致，请先同步！"
}
$bareMapVer = $MapVersion -replace '^[Vv]', ''
$appJs = Get-Content (Join-Path $appDir "js\app.js") -Raw -Encoding UTF8
if ($appJs -notmatch "var APP_VERSION = `"$([regex]::Escape($bareMapVer))`"") {
    throw "app/js/app.js 中的 APP_VERSION 与 -MapVersion ($MapVersion) 不一致，请先同步！"
}

# 2. 验收与编译
Write-Host "=== [2/5] 站点验收与单测 ===" -ForegroundColor Cyan
& python (Join-Path $repoDir "tools\verify_all.py")
if ($LASTEXITCODE -ne 0) { throw "verify_all.py 验收失败" }

Push-Location $guiDir
try {
    & go test ./...
    if ($LASTEXITCODE -ne 0) { throw "ootnavi-gui go test 失败" }
    if (-not $SkipBuild) {
        Write-Host "=== [3/5] Wails 编译 OOTNavi.exe ===" -ForegroundColor Cyan
        & wails build -clean -s
        if ($LASTEXITCODE -ne 0) { throw "wails build 失败（禁止用 go build 替代）" }
    } else {
        Write-Host "=== [3/5] 跳过编译 (-SkipBuild) ===" -ForegroundColor Yellow
    }
} finally {
    Pop-Location
}

$guiExe = Join-Path $guiDir "build\bin\OOTNavi.exe"
if (-not (Test-Path $guiExe)) { throw "找不到 $guiExe" }

# 同步最新测试版至 release\OOTNavi-Debug\ 供本地实测
$debugDir = Join-Path $relDir "OOTNavi-Debug"
New-Item -ItemType Directory -Path $debugDir -Force | Out-Null
Copy-Item $guiExe (Join-Path $debugDir "OOTNavi.exe") -Force
Write-Host "已同步最新 OOTNavi.exe 至 $debugDir" -ForegroundColor DarkCyan

# 4. 白名单组装干净发布目录（禁止 cp * 混入运行期日志/配置）
Write-Host "=== [4/5] 白名单组装干净目录 ===" -ForegroundColor Cyan
$stageDir = Join-Path $relDir "OOTNavi-$Version-PC"
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

Copy-Item $guiExe (Join-Path $stageDir "OOTNavi.exe") -Force
$readmeSrc = Join-Path $relDir "OOTNavi-v1.0.0-PC\README.txt"
if (Test-Path (Join-Path $relDir "OOTNavi-Debug\README.txt")) {
    $readmeSrc = Join-Path $relDir "OOTNavi-Debug\README.txt"
}
if (Test-Path $readmeSrc) {
    Copy-Item $readmeSrc (Join-Path $stageDir "README.txt") -Force
}

# 5. 生成 app/update/manifest.json 与 app/update/files/<sha256>
Write-Host "=== [5/5] 生成增量更新清单 app/update/manifest.json ===" -ForegroundColor Cyan
$pyArgs = @(
    (Join-Path $repoDir "tools\gen_manifest.py"),
    "--nav-dir", $stageDir,
    "--nav-version", $Version,
    "--map-dir", $appDir,
    "--map-version", $MapVersion,
    "--out", (Join-Path $appDir "update"),
    "--site-url", "https://oot.yalin.site/"
)
foreach ($n in $NavNotes) { $pyArgs += @("--nav-note", $n) }
foreach ($m in $MapNotes) { $pyArgs += @("--map-note", $m) }

& python @pyArgs
if ($LASTEXITCODE -ne 0) { throw "gen_manifest.py 失败" }

if ($WithZip) {
    $zipPath = Join-Path $relDir "OOTNavi-$Version-PC.zip"
    if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
    Compress-Archive -Path (Join-Path $stageDir "*") -DestinationPath $zipPath
    Write-Host "ZIP 已生成: $zipPath" -ForegroundColor Green
}

Write-Host "`n完成！下一步确认无误后可执行 tools\release-finish.ps1 推送上线。" -ForegroundColor Green
