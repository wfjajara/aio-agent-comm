<#
.SYNOPSIS
  Inventory of opencode.exe process trees with a CPU-activity sample (ADR-0004).

.DESCRIPTION
  Report-only by default: lists every opencode process tree, CPU delta over
  a sampling window, age, and protection flags (ancestor of this script,
  background-service pid/parent). Trees idle for the whole window and older
  than MinAgeMinutes are flagged IDLE-CANDIDATE.

  With -KillIdle, candidate trees are terminated with taskkill /T /F after
  re-verifying that no protected pid (script ancestors, service pid/parent)
  sits inside the tree. NEVER schedule -KillIdle unattended; it is a manual,
  supervised cleanup tool (sessions in the tree lose their live runtime;
  history persists in the OpenCode DB).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\audit-opencode-processes.ps1
.EXAMPLE
  ... -KillIdle -MinAgeMinutes 60
#>
[CmdletBinding()]
param(
  [int]$SampleSeconds = 10,
  [int]$MinAgeMinutes = 30,
  [switch]$KillIdle
)
$ErrorActionPreference = 'SilentlyContinue'

$svcPid = $null
try { $svcPid = (opencode api get /api/info 2>$null | ConvertFrom-Json).pid } catch {}

$all = Get-CimInstance Win32_Process -Filter "Name='opencode.exe'"
if (-not $all) { Write-Host "AUDIT_OPENCODE no opencode processes"; exit 0 }

$svcParent = ($all | Where-Object { $_.ProcessId -eq $svcPid }).ParentProcessId
if ($KillIdle -and -not $svcPid) {
  # Without the service pid we cannot protect its tree: refuse to kill.
  Write-Host "AUDIT_OPENCODE ABORT: service pid unknown (opencode api get /api/info failed); refusing -KillIdle without service protection"
  exit 2
}
$chain = @(); $p = $PID
while ($p -and $p -ne 0) {
  $chain += $p
  $w = Get-CimInstance Win32_Process -Filter "ProcessId=$p"
  if (-not $w) { break }
  $p = $w.ParentProcessId
}
$protected = @($chain) + @($svcPid) + @($svcParent)
# A dispatcher executor session waiting on a slow free-model call looks
# CPU-idle over a short sample — exactly the IDLE-CANDIDATE profile. Its
# tree (cmdline contains 'bridge-dispatch') is protected while the local
# dispatcher state shows a fresh 'running' claim (round-2 review).
$dispatchRunning = $false
try {
  $ds = Get-Content (Join-Path $PSScriptRoot '..\.bridge-dispatch-state.json') -Raw | ConvertFrom-Json
  foreach ($prop in $ds.claims.PSObject.Properties) {
    $c = $prop.Value
    # DateTimeOffset parse keeps the Z offset honest (a naive [datetime]
    # cast would shift by the local UTC offset and skew the 2h window).
    if ($c.status -eq 'running' -and ((Get-Date).ToUniversalTime() - ([DateTimeOffset]$c.claimedAt).UtcDateTime).TotalHours -lt 2) { $dispatchRunning = $true }
  }
} catch {}

function Get-Descendants([int]$RootPid) {
  $out = @($RootPid); $front = @($RootPid)
  while ($front.Count -gt 0) {
    $next = @($all | Where-Object { $front -contains $_.ParentProcessId } | Select-Object -ExpandProperty ProcessId)
    foreach ($n in $next) { if ($out -notcontains $n) { $out += $n } }
    $front = $next
  }
  return $out
}

$snap1 = @{}
foreach ($pr in $all) { $gp = Get-Process -Id $pr.ProcessId; if ($gp) { $snap1[$pr.ProcessId] = $gp.TotalProcessorTime.TotalSeconds } }
Start-Sleep -Seconds $SampleSeconds
$now = Get-Date
$roots = @($all | Where-Object { $all.ProcessId -notcontains $_.ParentProcessId })

Write-Host "AUDIT_OPENCODE processes=$($all.Count) trees=$($roots.Count) sample=${SampleSeconds}s KillIdle=$KillIdle service_pid=$svcPid"
$killed = 0
foreach ($root in $roots) {
  $tree = Get-Descendants $root.ProcessId
  $delta = 0.0; $maxAge = 0
  foreach ($pidTree in $tree) {
    $gp = Get-Process -Id $pidTree -ErrorAction SilentlyContinue
    if ($gp -and $snap1.ContainsKey($pidTree)) { $delta += $gp.TotalProcessorTime.TotalSeconds - $snap1[$pidTree] }
    $age = [math]::Round(($now - ($all | Where-Object { $_.ProcessId -eq $pidTree }).CreationDate).TotalMinutes)
    if ($age -gt $maxAge) { $maxAge = $age }
  }
  $bad = @($tree | Where-Object { $protected -contains $_ })
  # Belt-and-suspenders: a non-stdio `serve` (background service shape)
  # is protected even if pid-based protection missed it (review bug).
  $hasServe = $false
  foreach ($pidTree in $tree) {
    $cl = ($all | Where-Object { $_.ProcessId -eq $pidTree }).CommandLine
    if ($cl -match '\bserve\b' -and $cl -notmatch '--stdio') { $hasServe = $true }
  }
  if ($hasServe -and $bad.Count -eq 0) { $bad = @('serve-cmd') }
  if ($dispatchRunning -and $bad.Count -eq 0) {
    foreach ($pidTree in $tree) {
      $cl = ($all | Where-Object { $_.ProcessId -eq $pidTree }).CommandLine
      if ($cl -match 'bridge-dispatch') { $bad = @('dispatch-running'); break }
    }
  }
  $rootCmd = $root.CommandLine; if ($rootCmd.Length -gt 90) { $rootCmd = $rootCmd.Substring(0, 90) + '...' }
  $idle = ($delta -lt 0.5 -and $maxAge -ge $MinAgeMinutes -and $bad.Count -eq 0)
  $flag = if ($bad.Count -gt 0) { 'PROTECTED' } elseif ($idle) { 'IDLE-CANDIDATE' } else { 'active/recent' }
  Write-Host ("tree root={0} pids=[{1}] age_min={2} cpu_delta={3} flag={4} cmd={5}" -f $root.ProcessId, ($tree -join ','), $maxAge, [math]::Round($delta, 2), $flag, $rootCmd)
  if ($KillIdle -and $idle) {
    Write-Host "  KILL tree root=$($root.ProcessId)"
    taskkill /PID $root.ProcessId /T /F 2>&1 | Out-Null
    $killed++
  }
}
if ($KillIdle) {
  Start-Sleep -Seconds 2
  Write-Host "AUDIT_OPENCODE killed_trees=$killed remaining_opencode=$((Get-Process opencode -ErrorAction SilentlyContinue).Count)"
  # `opencode service status` reported stale 'stopped' while the daemon
  # was alive (2026-12-15): the API pid is the ground truth.
  $alive = $false
  try {
    $info2 = opencode api get /api/info 2>$null | ConvertFrom-Json
    $alive = [bool](Get-Process -Id $info2.pid -ErrorAction SilentlyContinue)
  } catch {}
  Write-Host "service_api_pid_alive=$alive"
}
