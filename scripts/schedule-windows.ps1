<#
.SYNOPSIS
Registers or removes a daily Windows Task Scheduler job for eMotion Series Automation
(optimized for Windows 11 machines such as Dell G5 5587 GTX 1050 Ti).

.EXAMPLE
.\scripts\schedule-windows.ps1 -SeriesPath ".\series.json" -Time "09:00"
.\scripts\schedule-windows.ps1 -Unregister
#>
[CmdletBinding()]
param(
  [string]$SeriesPath = "",
  [string]$Time = "09:00",
  [string]$TaskName = "eMotionDailySeries",
  [string]$NodeExe = "node",
  [switch]$Unregister,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($SeriesPath)) {
  $SeriesPath = Join-Path $RepoRoot "series.json"
} else {
  $SeriesPath = [System.IO.Path]::GetFullPath($SeriesPath)
}

if ($Unregister) {
  if ($DryRun) {
    Write-Host "[DryRun] Would unregister scheduled task: $TaskName"
    exit 0
  }
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($null -ne $existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Unregistered scheduled task '$TaskName'."
  } else {
    Write-Host "Scheduled task '$TaskName' was not found."
  }
  exit 0
}

if ($Time -notmatch "^\d{2}:\d{2}$") {
  throw "Invalid -Time '$Time'. Expected HH:MM (24-hour), e.g. 09:00."
}

$EmotionCli = Join-Path $RepoRoot "bin\emotion.mjs"
$OutboxDir = Join-Path (Split-Path -Parent $SeriesPath) "outbox"
$LogFile = Join-Path $OutboxDir "daily-scheduler.log"

if (-not $DryRun) {
  New-Item -ItemType Directory -Force -Path $OutboxDir | Out-Null
}

$ResolvedNode = (Get-Command $NodeExe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)
if ([string]::IsNullOrWhiteSpace($ResolvedNode)) {
  $ResolvedNode = $NodeExe
}

$PsCommand = "Set-Location -LiteralPath '$RepoRoot'; & '$ResolvedNode' '$EmotionCli' daily '$SeriesPath' *>> '$LogFile'"
$EncodedCmd = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($PsCommand))
$ActionArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand $EncodedCmd"

if ($DryRun) {
  Write-Host "[DryRun] TaskName   : $TaskName"
  Write-Host "[DryRun] Time       : $Time (Daily)"
  Write-Host "[DryRun] RepoRoot   : $RepoRoot"
  Write-Host "[DryRun] SeriesPath : $SeriesPath"
  Write-Host "[DryRun] LogFile    : $LogFile"
  Write-Host "[DryRun] Command    : powershell.exe $ActionArgs"
  exit 0
}

$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $ActionArgs -WorkingDirectory $RepoRoot
$Trigger = New-ScheduledTaskTrigger -Daily -At $Time
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2)

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Description "eMotion Video Studio daily curated YouTube series generator" `
  -Force | Out-Null

Write-Host "Registered Windows daily task '$TaskName' at $Time for series: $SeriesPath"
Write-Host "Logs: $LogFile"
