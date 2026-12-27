<#
  Passive performance sampler for one application's process group.
  Reads only Windows performance counters: CPU time, memory and GPU use per process.
  Never reads window titles, command lines (beyond a match marker), screen content or network traffic.

  Phases are announced with beeps so the person driving the app knows when to switch:
    1 beep   start of a phase
    3 beeps  capture finished

  Example:
    .\perf-sampler.ps1 -ProcessName OtherApp -ExcludeProcess other_helper -Out other.csv
    .\perf-sampler.ps1 -CommandLineMarker vp-bench-profile -Out viewport.csv
#>
param(
  [string]$ProcessName,
  [string]$CommandLineMarker,
  [string]$Out = "perf.csv",
  [string[]]$Phases = @("idle", "pan-zoom", "select-move", "edit"),
  [int]$PhaseSeconds = 30,
  [switch]$Quiet,
  # Show instructions and a live countdown, and wait for Enter before starting.
  [switch]$Interactive,
  [string]$AppLabel = "the app",
  # Helper processes with the same name prefix to leave out (for example a background agent).
  [string[]]$ExcludeProcess = @(),
  # Start when this file appears (written by an automated workload once it is ready).
  [string]$WaitForFile
)

if (-not $ProcessName -and -not $CommandLineMarker) { throw "Give -ProcessName or -CommandLineMarker" }
$cores = [Environment]::ProcessorCount
$inv = [System.Globalization.CultureInfo]::InvariantCulture

function Get-GroupIds {
  if ($ProcessName) {
    return @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Where-Object { $ExcludeProcess -notcontains $_.ProcessName } | ForEach-Object { $_.Id })
  }
  # Match our own benchmark browser by a marker in its profile path; the command line itself is not stored.
  return @(Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" | Where-Object { $_.CommandLine -like "*$CommandLineMarker*" } | ForEach-Object { [int]$_.ProcessId })
}

function Get-GpuSample([int[]]$ids) {
  $util = 0.0; $dedicated = 0.0; $shared = 0.0
  if ($ids.Count -eq 0) { return @(0, 0, 0) }
  $paths = @("\GPU Engine(*engtype_3D)\Utilization Percentage", "\GPU Process Memory(*)\Dedicated Usage", "\GPU Process Memory(*)\Shared Usage")
  try {
    $samples = (Get-Counter -Counter $paths -ErrorAction SilentlyContinue).CounterSamples
  } catch { return @(0, 0, 0) }
  foreach ($s in $samples) {
    if ($s.InstanceName -notmatch '^pid_(\d+)_') { continue }
    if ($ids -notcontains [int]$Matches[1]) { continue }
    if ($s.Path -like "*utilization percentage") { $util += $s.CookedValue }
    elseif ($s.Path -like "*dedicated usage") { $dedicated += $s.CookedValue }
    elseif ($s.Path -like "*shared usage") { $shared += $s.CookedValue }
  }
  return @([math]::Round($util, 1), [math]::Round($dedicated / 1MB, 1), [math]::Round($shared / 1MB, 1))
}

function Beep([int]$n) {
  if ($Quiet) { return }
  for ($i = 0; $i -lt $n; $i++) { [console]::Beep(880, 180); Start-Sleep -Milliseconds 120 }
}

$Instructions = @{
  "idle"        = "Hands off. Leave $AppLabel open on the file, do nothing."
  "pan-zoom"    = "Pan and zoom constantly across the whole file (scroll, Ctrl+scroll)."
  "select-move" = "Click layers to select them and drag them around."
  "edit"        = "Edit: resize things, change colours, type some text."
}
if ($Interactive) {
  $host.UI.RawUI.WindowTitle = "Viewport performance capture: $AppLabel"
  Write-Host ""
  Write-Host "  Performance capture for $AppLabel" -ForegroundColor Cyan
  Write-Host "  Records CPU, memory and GPU use only. No window titles, files, screen or network."
  Write-Host ""
  Write-Host "  1. Open your largest file in $AppLabel and maximise the window."
  Write-Host "  2. Come back here and press Enter. Then switch to $AppLabel within 5 seconds."
  Write-Host "  3. Follow the beeps. Each phase lasts $PhaseSeconds seconds:"
  $n = 1
  foreach ($ph in $Phases) { Write-Host ("     Beep {0}: {1}" -f $n, $Instructions[$ph]); $n++ }
  Write-Host "     Three beeps: finished."
  Write-Host ""
  Read-Host "  Press Enter when the file is open" | Out-Null
  for ($i = 5; $i -ge 1; $i--) { Write-Host "  Starting in $i... switch to $AppLabel now"; Start-Sleep 1 }
}

if ($WaitForFile) {
  $deadline = (Get-Date).AddMinutes(3)
  while (-not (Test-Path $WaitForFile)) {
    if ((Get-Date) -gt $deadline) { throw "Timed out waiting for $WaitForFile" }
    Start-Sleep -Milliseconds 100
  }
}

"t_s,phase,processes,cpu_pct_of_machine,working_set_mb,private_mb,gpu_3d_pct,gpu_dedicated_mb,gpu_shared_mb" | Set-Content -Path $Out -Encoding utf8
$prevCpu = @{}
$ids = Get-GroupIds
$tick = 0
$t0 = Get-Date
$last = $t0
foreach ($phase in $Phases) {
  if ($Interactive) { Write-Host ""; Write-Host ("  NOW: {0}" -f $Instructions[$phase]) -ForegroundColor Yellow }
  Beep 1
  $phaseEnd = (Get-Date).AddSeconds($PhaseSeconds)
  while ((Get-Date) -lt $phaseEnd) {
    # Get-Counter itself waits about a second per read, which paces the loop.
    $tick++
    if ($tick % 5 -eq 0 -or $ids.Count -eq 0) { $ids = Get-GroupIds }
    $gpu = Get-GpuSample $ids
    $now = Get-Date
    $dt = ($now - $last).TotalSeconds
    $last = $now
    $cpu = 0.0; $ws = 0.0; $priv = 0.0
    foreach ($id in $ids) {
      $p = Get-Process -Id $id -ErrorAction SilentlyContinue
      if (-not $p) { continue }
      $total = $p.TotalProcessorTime.TotalSeconds
      if ($prevCpu.ContainsKey($id)) { $cpu += ($total - $prevCpu[$id]) }
      $prevCpu[$id] = $total
      $ws += $p.WorkingSet64
      $priv += $p.PrivateMemorySize64
    }
    $cpuPct = [math]::Round(100 * $cpu / $dt / $cores, 1)
    $line = [string]::Format($inv, "{0},{1},{2},{3},{4},{5},{6},{7},{8}", [math]::Round(($now - $t0).TotalSeconds, 1), $phase, $ids.Count, $cpuPct, [math]::Round($ws / 1MB), [math]::Round($priv / 1MB), $gpu[0], $gpu[1], $gpu[2])
    Add-Content -Path $Out -Value $line -Encoding utf8
  }
}
Beep 3
if ($Interactive) {
  Write-Host ""
  Write-Host "  Finished. Results saved. You can close this window and report back." -ForegroundColor Green
}
