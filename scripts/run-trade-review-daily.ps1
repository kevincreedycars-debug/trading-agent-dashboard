# The 21:00 Europe/London run of the daily trade review.
#
# Why a wrapper rather than a task at "21:00": the owner asked for 21:00 UK time *through the daylight-saving changes*,
# and Windows Task Scheduler triggers on the host's own clock. A task set for 21:00 local drifts by an hour twice a
# year on any host that is not itself on Europe/London, and the trading host is on a different zone. So the task runs
# every quarter hour and this script decides whether it is time: it converts now to Europe/London, and only a
# 21:00-21:14 window that has not already delivered today does any work. That makes the run exactly once a day, at
# 21:00 London, in both GMT and BST, whatever the host's zone is.
#
# Nothing here sends without --Send, and a day already delivered is recorded by a marker file beside the PDF.
param(
  [switch]$Send,
  [switch]$DryRun,
  [string]$Date = "",
  # The snapshot and the marked ladder the review is read from. Empty means this checkout's own `data/` copies, which
  # is right on a host that trades and publishes in one tree. A host that publishes from a second checkout names that
  # checkout's files here: the published snapshot is the account's record as the page serves it, and the runtime's own
  # copy of the ladder can be days old because only the publisher rewrites it.
  [string]$Feed = "",
  [string]$Levels = "",
  # The trader's own state file, which is where the instant each entry was placed is written down. Absent, the pages
  # say the placement time is not stated - which is true, but leaves the reader unable to tell a fill one minute after
  # the bar closed from one an hour after it. The default is this checkout's own loop state, the file the trader task
  # named above writes; a host that keeps it elsewhere names it.
  [string]$State = "",
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$log = Join-Path $repo '.local\logs\trade-review.log'
$outDir = Join-Path $repo '.local\tmp\trade-review\daily'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $log) | Out-Null
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Write-Log([string]$message) {
  $line = '{0} {1}' -f ([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')), $message
  Add-Content -LiteralPath $log -Value $line
  Write-Output $line
}

# Europe/London as the host can name it. The IANA id resolves on most Windows builds through ICU, and the Windows id
# - which is the UK's own zone and does follow BST - is the fallback. A host that knows neither is a stated failure
# rather than a silent skip: a review that never sends because a clock cannot be read is worse than a broken run.
function Get-LondonTime {
  foreach ($id in @('Europe/London', 'GMT Standard Time')) {
    try {
      return [System.TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, $id)
    } catch {
      continue
    }
  }
  throw 'this host carries no Europe/London time zone (neither the IANA id nor "GMT Standard Time"), so 21:00 UK cannot be computed and no review is built.'
}

$londonNow = Get-LondonTime
# The day the review covers is the London date the run is in, not the one before it: the task fires at 21:00 London, the
# trading day is over, and the snapshot the review reads carries that day's trades - asking for yesterday reads a
# snapshot that no longer holds them and builds an empty review. Verified on the host on 2026-12-01: `-Date 2026-12-01`
# found 4 trades in `data/live-trading.json` while the same file holds none for 2026-11-30.
$reviewDay = if ($Date) { $Date } else { $londonNow.ToString('yyyy-MM-dd') }
$marker = Join-Path $outDir ('.delivered-' + $reviewDay)

if (-not $Force) {
  if ($londonNow.Hour -ne 21 -or $londonNow.Minute -ge 15) {
    # Outside the window: the quarter-hourly task stands down silently, because logging every quarter hour would bury
    # the one line a day that matters.
    exit 0
  }
  if (Test-Path -LiteralPath $marker) {
    exit 0
  }
}

$arguments = @((Join-Path $repo 'scripts\build-trade-review-pdf.js'), '--date', $reviewDay)
if ($Feed) { $arguments += @('--feed', $Feed) }
if ($Levels) { $arguments += @('--levels', $Levels) }
$statePath = if ($State) { $State } else { Join-Path $repo 'tmp\live-trading-trader-state.json' }
if ($statePath -and (Test-Path -LiteralPath $statePath)) { $arguments += @('--state', $statePath) }
if ($Send) {
  $arguments += '--send'
  if ($DryRun) { $arguments += '--dry-run' }
}
Write-Log ('run: node ' + ($arguments -join ' '))
$node = (Get-Command node -ErrorAction Stop).Source
& $node @arguments *>&1 | ForEach-Object { Write-Log ([string]$_) }
$code = $LASTEXITCODE
Write-Log ('exit ' + $code)

if ($code -eq 0 -and $Send -and -not $DryRun) {
  Set-Content -LiteralPath $marker -Value ([DateTime]::UtcNow.ToString('o')) -Encoding ascii
}
exit $code
