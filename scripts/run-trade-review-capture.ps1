# The five-minute capture of the reporting rows and the order journals, run beside the evening review rather than inside it.
#
# Why: the trader replaces its state file whole on every tick and keeps each reporting array at 200 rows, so an event rolled
# out of a buffer between 09:00 and 21:00 is gone by the time the evening build reads the file. The producers tick every five
# minutes (LiveTradingLane-* and LiveTradingTraderTick-*: PT5M), so this runs at the same five minutes: measured on the host on
# 2026-12-10, the busiest slice was FTMO 3's `placements` at about 13 events a day against a 200-row buffer, so a capture sees
# at most one or two new rows a read.
#
# What it does not do: send anything, build anything, decide anything, or touch a trader's files. It reads each lane's state
# file and order journal and copies what is new into the private archive. It never writes into the trading checkouts.
#
# The journal is the durable half: every lane's trader appends one JSON line per action to `tmp\live-trading-orders.log` and
# never rewrites it, so the copy is by byte offset - each byte archived once, and the chunk ranges and hashes prove it.
param(
  # The lanes file: every enabled lane in it is captured. Empty means this checkout's own config file.
  [string]$Lanes = "",
  # Where the lanes' folders are resolved from. Empty means the folder above the lanes file's own config directory, which is
  # the publisher's root on the host.
  [string]$LaneRoot = "",
  # The private archive. Empty means $env:TRADE_REVIEW_ARCHIVE, else C:\live-trading\trade-review-archive on a host with the
  # live tree, else this checkout's .local\trade-review-archive.
  [string]$Archive = "",
  # The relay's own document, archived when its bytes change. Empty means the publisher's copy under the lane root.
  [string]$Copier = "",
  # The publisher's read-only checkout, whose commit is recorded beside each archived relay document.
  [string]$Publisher = "",
  # This checkout's own lane: where its trader writes its state file and its order journal. Empty means under the lane's folder
  # as the lanes file lays it out - which on the host is the *publisher* checkout for the lane whose root is '.', while that
  # lane's trader writes into the runtime checkout. Measured on the host on 2026-12-10: the first capture reported ftmo-1 as
  # "no state file" because it looked in C:\live-trading\publisher\tmp while the file was in C:\live-trading\runtime\tmp.
  [string]$State = "",
  [string]$Journal = "",
  # A producer that has not written for this long is reported as a stale input (four of its own five-minute ticks).
  [int]$StaleSeconds = 1200,
  [int]$CadenceSeconds = 300
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repo '.local\logs'
$log = Join-Path $logDir 'trade-review-capture.log'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-CaptureLog([string]$message) {
  $line = '{0} {1}' -f ([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')), $message
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
  Write-Output $line
}

try {
  $lanesPath = if ($Lanes) { $Lanes } else { Join-Path $repo 'config\live-trading-lanes.json' }
  if (-not (Test-Path -LiteralPath $lanesPath)) { throw ('the lanes file cannot be read: ' + $lanesPath) }
  $lanesBase = if ($LaneRoot) { $LaneRoot } else { Split-Path -Parent (Split-Path -Parent $lanesPath) }
  if (-not (Test-Path -LiteralPath $lanesBase)) { throw ('the lane root cannot be read: ' + $lanesBase) }
  if (-not $Archive) {
    $Archive = $env:TRADE_REVIEW_ARCHIVE
    if (-not $Archive) {
      $Archive = if (Test-Path -LiteralPath 'C:\live-trading\state') { 'C:\live-trading\trade-review-archive' } else { Join-Path $repo '.local\trade-review-archive' }
    }
  }
  if (-not $Copier) {
    $candidate = Join-Path $lanesBase 'data\live-ctrader-copier.json'
    if (Test-Path -LiteralPath $candidate) { $Copier = $candidate }
  }
  if (-not $Publisher) { $Publisher = $lanesBase }
  $captureScript = Join-Path $repo 'scripts\capture-trade-review-state.js'
  if (-not (Test-Path -LiteralPath $captureScript)) { throw ('the capture script is not in this checkout: ' + $captureScript) }
  $node = (Get-Command node -ErrorAction Stop).Source
  $arguments = @($captureScript, '--lanes', $lanesPath, '--lane-root', $lanesBase, '--archive', $Archive, '--cadence-seconds', $CadenceSeconds, '--stale-seconds', $StaleSeconds)
  if ($Copier) { $arguments += @('--copier', $Copier) }
  if ($Publisher) { $arguments += @('--publisher', $Publisher) }
  # A bare --state/--journal belongs to the lane whose root is '.', which is this checkout: the lanes file cannot say where that
  # lane's trader writes, because the publisher's checkout and the trading checkout are different trees on this host.
  if ($State) { $arguments += @('--state', $State) }
  if ($Journal) { $arguments += @('--journal', $Journal) }
  Write-CaptureLog ('run: node ' + ($arguments -join ' '))
  & $node @arguments *>&1 | ForEach-Object { Write-CaptureLog ([string]$_) }
  $code = $LASTEXITCODE
  Write-CaptureLog ('exit ' + $code)
  exit $code
} catch {
  # A capture that throws says why in this log rather than leaving the task with a bare exit code: the whole point of the
  # archive is that its absence is visible, and a silent failure at five-minute cadence would be invisible by evening.
  Write-CaptureLog ('FAIL ' + $_.Exception.Message)
  exit 1
}
