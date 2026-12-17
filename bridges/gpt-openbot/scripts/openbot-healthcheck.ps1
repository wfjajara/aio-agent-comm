# AIO OpenBot Healthcheck - single PowerShell command (READ-ONLY prototype).
# Usage (from anywhere):  powershell -File <repo>\scripts\openbot-healthcheck.ps1
# Optional:               -OutDir <dir>  -Spec <path-in-repo>
# Exit codes: 0 PASS, 1 PARTIAL/NOT_VERIFIED, 2 FAIL/BLOCKED.
# This wrapper never sends agent messages and never changes configuration.
param(
  [string]$OutDir = "reports",
  [string]$Spec = "agents/specs/aio-openbot-healthcheck-2026-12-16.json"
)
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot
node (Join-Path $repoRoot "scripts\openbot-healthcheck.mjs") --spec $Spec --out-dir $OutDir
exit $LASTEXITCODE
