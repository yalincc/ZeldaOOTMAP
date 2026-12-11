<#
.SYNOPSIS
    ZeldaOOTMAP 发版收尾脚本：推双远端（GitHub + Gitee）→ 核对远端哈希 → 抽检线上 manifest.json。

.EXAMPLE
    .\tools\release-finish.ps1
    .\tools\release-finish.ps1 -CheckOnline
#>

[CmdletBinding()]
param(
    [switch]$SkipPush,
    [switch]$CheckOnline
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$branch = "master"

Push-Location $root
try {
    Write-Host "=== [1/3] 预检分支与工作区 ===" -ForegroundColor Cyan
    $cur = (& git rev-parse --abbrev-ref HEAD).Trim()
    if ($cur -ne $branch) {
        throw "当前分支为 '$cur'，发布必须位于 '$branch' 分支"
    }
    $dirty = (& git status --porcelain) | Where-Object { $_ -and $_ -notmatch '^\?\?' }
    if ($dirty) {
        Write-Host ($dirty -join "`n") -ForegroundColor Yellow
        throw "存在未提交的已跟踪改动，请先手工 git commit 确认后再运行本脚本"
    }
    $localHash = (& git rev-parse HEAD).Trim()
    Write-Host "  本地 HEAD: $localHash" -ForegroundColor Green

    if (-not $SkipPush) {
        Write-Host "=== [2/3] 推送 GitHub (origin) + Gitee (gitee) ===" -ForegroundColor Cyan
        & git push origin $branch
        if ($LASTEXITCODE -ne 0) { throw "push origin 失败" }
        & git push gitee $branch
        if ($LASTEXITCODE -ne 0) { throw "push gitee 失败" }

        $origHash  = ((& git ls-remote origin "refs/heads/$branch") -split '\s+')[0]
        $giteeHash = ((& git ls-remote gitee  "refs/heads/$branch") -split '\s+')[0]
        if ($origHash -ne $localHash -or $giteeHash -ne $localHash) {
            throw "远端哈希不一致: local=$localHash origin=$origHash gitee=$giteeHash"
        }
        Write-Host "  双远端哈希一致: $($localHash.Substring(0,7))" -ForegroundColor Green
    }

    if ($CheckOnline) {
        Write-Host "=== [3/3] 抽检线上站点与增量清单 ===" -ForegroundColor Cyan
        $r1 = Invoke-WebRequest -Uri "https://oot.yalin.site/" -Method Head -UseBasicParsing
        $r2 = Invoke-RestMethod -Uri "https://oot.yalin.site/update/manifest.json"
        Write-Host "  首页 HTTP: $($r1.StatusCode)" -ForegroundColor Green
        Write-Host "  线上清单: nav=$($r2.nav.version) ($($r2.nav.build)) | map=$($r2.map.version) ($($r2.map.build))" -ForegroundColor Green
    } else {
        Write-Host "=== [3/3] 推送完成（等 EdgeOne 构建 ~35 秒后可加 -SkipPush -CheckOnline 抽检线上清单）===" -ForegroundColor Cyan
    }
} finally {
    Pop-Location
}
