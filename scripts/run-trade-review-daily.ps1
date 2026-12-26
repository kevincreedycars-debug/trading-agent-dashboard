# The 21:00 Europe/London run of the daily trade review, with a same-evening catch-up.
#
# Why a wrapper rather than a task at "21:00": the owner asked for 21:00 UK time *through the daylight-saving changes*,
# and Windows Task Scheduler triggers on the host's own clock. A task set for 21:00 local drifts by an hour twice a
# year on any host that is not itself on Europe/London, and the trading host is on a different zone. So the task runs
# every quarter hour and this script decides whether it is time: it converts now to Europe/London, and every run after
# 21:00 that has not already delivered today does the work.
#
# Why "after 21:00" rather than "21:00-21:14": StartWhenAvailable means a host that was down at 21:00 fires late, and a
# window that closed at 21:14 would then skip the evening entirely and lose the day. The catch-up is therefore the whole
# evening - 21:00 to 23:59 London - and the run says it is a catch-up when it is one. A day that gets no review at all
# is recorded as missed on the next run, so the gap is stated rather than inferred from an absent file.
#
# Nothing here sends without -Send, and a day already handled is recorded by a marker file beside the PDF.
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
  # The lane's trader state file, which is where the instant each entry was placed is written down. Absent, the pages
  # say the placement time is not stated - which is true, but leaves the reader unable to tell a fill one minute after
  # the bar closed from one an hour after it. The default is this checkout's own loop state, the file the trader task
  # named above writes; a host that keeps it elsewhere names it. A bare path belongs to the lane that runs in this
  # checkout (root '.'), because another lane's trader writes a different file and one lane's placement rows read
  # against another's tickets would put a limit that account never placed into its page.
  [string]$State = "",
  # The relay's own document (the copier's read of the cTrader account) and, when a build is made from a frozen read taken
  # before the cutoff, the first read of that same document written after it. The second is used only to prove the relay's
  # record covers the minutes to 21:00 - never to restate a copy's money - and a build that names none states its coverage as
  # unproven rather than assuming the interval quiet. Empty means the builder's own default for the first; a host that
  # publishes the document elsewhere names it.
  [string]$Copier = "",
  [string]$CopierLater = "",
  # The lanes file: every lane in it is on the review, and the cover names each one - including a lane whose snapshot
  # or trader state is not on this host, which is stated as unavailable rather than left out. Empty means this
  # checkout's own config file.
  [string]$Lanes = "",
  # Where the lanes' published snapshots are resolved from, when they are not under the folder above the lanes file.
  # The publisher writes both the lanes file and the snapshots, so its own root is the default and this is the one
  # line to change when a host keeps them apart.
  [string]$LaneRoot = "",
  # The mail route's two secrets and the recipient, as a JSON file outside the repository:
  #   { "webhook": "https://.../webhook/<path>", "token": "<shared token>", "to": "<mailbox>" }
  # It is read here and passed to the child as environment variables, so neither the token nor the webhook path is
  # written to a log, an argument list or this repository. Absent, the variables are taken from the environment the
  # task already runs in.
  [string]$MailConfig = "",
  # The duplicate-protection slot to send under. A hand-run test passes its own so it cannot consume the day's slot;
  # the scheduled task never passes it.
  [string]$MailKey = "",
  # A correction that must not overwrite the day's delivered files: the stem they are written under (the builder's
  # --name), the message's own subject, and the folder to write them into. Empty means the day's own stem, the day's own
  # summary line and this checkout's daily folder. A re-send under its own -MailKey therefore leaves the delivered PDF,
  # HTML, case JSON and `.delivered-<day>` marker exactly as they were posted, and the annotation audit that gates the
  # run is read under the same stem rather than the day's.
  [string]$Name = "",
  [string]$Subject = "",
  [string]$Out = "",
  # A correction of a day already delivered: the pages and the mail open by saying so, in -Note's own words when it is
  # given (the builder's --revised and --revision-note), and the case JSON records the sentence it went out with.
  [switch]$Revised,
  [string]$Note = "",
  # The folder the chromium build the PDF is printed with is installed in. Playwright looks for its browser under the
  # *running account's* own local app data, so a task that runs as SYSTEM resolved
  # C:\Windows\system32\config\systemprofile\AppData\Local\ms-playwright - a folder no browser was ever installed into -
  # and the print step failed with "Executable doesn't exist" while the build ran by hand as Administrator worked
  # (2026-12-01). This names the folder the browser actually lives in, outside any profile, so the scheduled run and a
  # hand run render from the same files. Empty leaves Playwright's own resolution alone, which is right for a person's
  # checkout on a machine where that is where the browser was installed.
  [string]$BrowsersPath = "",
  # The publisher's read-only git clone, which is where the week, the month and the rolling 30 days come from: the
  # snapshots it has committed reach back past the fourteen days the bridge reads, and that is the record each copy's
  # original stop is taken from. Default: the lane root when one is named, else the folder above the lanes file's own
  # config directory, else this checkout.
  [string]$Publisher = "",
  # A run that must not read recovered history at all - a host with no clone of the publisher's repository, or a build
  # whose subject is the snapshot alone. The longer periods then reach exactly as far as the snapshots that were
  # published, and the log says so rather than leaving the shorter reach to be inferred from the page.
  [switch]$NoHistoryRecovery,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
# PowerShell 5.1 decodes a child process's stdout with the console's code page, so node's UTF-8 output became mojibake in
# this log twice over (`+14.31` arrived as `I"AªA+14.31`). The child speaks UTF-8 and so does the log; make the pipe agree.
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$repo = Split-Path -Parent $PSScriptRoot
$log = Join-Path $repo '.local\logs\trade-review.log'
$outDir = if ($Out) { $Out } else { Join-Path $repo '.local\tmp\trade-review\daily' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $log) | Out-Null
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Write-Log([string]$message) {
  $line = '{0} {1}' -f ([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')), $message
  # UTF-8, because the review's own lines carry a minus sign and a hash's ellipsis: the default ANSI append turned
  # every one of them into mojibake on the host's log (2026-12-01).
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
  Write-Output $line
}

# Europe/London as the host can name it. The IANA id resolves on most Windows builds through ICU, and the Windows id
# - which is the UK's own zone and does follow BST - is the fallback. A host that knows neither is a stated failure
# rather than a silent skip: a review that never sends because a clock cannot be read is worse than a broken run.
function Get-LondonZone {
  foreach ($id in @('Europe/London', 'GMT Standard Time')) {
    try {
      return [System.TimeZoneInfo]::FindSystemTimeZoneById($id)
    } catch {
      continue
    }
  }
  throw 'this host carries no Europe/London time zone (neither the IANA id nor "GMT Standard Time"), so 21:00 UK cannot be computed and no review is built.'
}

function Get-LondonTime {
  return [System.TimeZoneInfo]::ConvertTimeFromUtc([DateTime]::UtcNow, (Get-LondonZone))
}

# Everything below is inside one try, so a run that throws puts its reason in the log instead of leaving the task with a
# bare exit code. Measured on the host on 2026-12-01: the 21:01 run exited 1 having written no line at all, because the
# task's token was filtered (Interactive, RunLevel Limited) and the secret's ACL - SYSTEM and Administrators - refused
# the read, which `Test-Path` reports as "absent". A silent failure at 21:00 is the one outcome this task cannot afford.
try {

$londonNow = Get-LondonTime
# The day the review covers is the London date the run is in, not the one before it: the task fires at 21:00 London, the
# trading day is over and the snapshot the review reads carries that day's trades. The snapshot is not a single day's file,
# so the day has to be named rather than assumed: measured on the host on 2026-12-01 at 21:16, the published snapshot held
# 4 trades for 2026-12-01 and 5 for 2026-11-30. Naming yesterday by habit therefore does not fail loudly - it reviews the
# wrong day's trades against today's ladder.
$reviewDay = if ($Date) { $Date } else { $londonNow.ToString('yyyy-MM-dd') }
# A build-only task records what it built, a sending task what it delivered: the two are different claims and the day
# must not be built twice at 21:00 and again at 21:15 because the marker was looking for the other word. The marker
# follows the slot the send is posted under, so a hand-run test (-MailKey) is recorded against its own slot and cannot
# consume the day's: tonight's 21:00 delivery still has its own marker to write.
$markerPrefix = if ($Send) { '.delivered-' } else { '.built-' }
$markerKey = if ($MailKey) { $MailKey } else { $reviewDay }
$marker = Join-Path $outDir ($markerPrefix + $markerKey)
# The three files' stem. A correction names its own (-Name) so the day's delivered PDF, HTML and case JSON are not
# overwritten by the rebuild; the annotation audit that gates this run is read under the same stem, so a rebuild is
# measured by its own record rather than by the day's delivered one.
$stem = if ($Name) { $Name } else { 'trade-review-' + $reviewDay }

# The days whose review never left this host. The sweep only covers days from the moment the schedule was registered
# (`.schedule-since`, written on the first run), so an old checkout does not accuse itself of missing reviews it was
# never asked for. A day is missed when neither a built nor a delivered marker exists for it, and the marker written
# here is what the next PDF's cover reads back.
$sinceFile = Join-Path $outDir '.schedule-since'
$missedDays = @()
$today = $londonNow.Date
if (-not (Test-Path -LiteralPath $sinceFile)) {
  Set-Content -LiteralPath $sinceFile -Value $today.ToString('yyyy-MM-dd') -Encoding ascii
  Write-Log ('schedule first seen today (' + $today.ToString('yyyy-MM-dd') + '): no earlier day is judged missed')
} else {
  $sinceDay = [datetime]::ParseExact(((Get-Content -LiteralPath $sinceFile -Raw).Trim()), 'yyyy-MM-dd', $null)
  $from = if ($sinceDay -gt $today.AddDays(-8)) { $sinceDay } else { $today.AddDays(-8) }
  for ($day = $from; $day -lt $today; $day = $day.AddDays(1)) {
    $key = $day.ToString('yyyy-MM-dd')
    $missedMarker = Join-Path $outDir ('.missed-' + $key)
    if ((Test-Path -LiteralPath (Join-Path $outDir ('.delivered-' + $key))) -or
        (Test-Path -LiteralPath (Join-Path $outDir ('.built-' + $key))) -or
        (Test-Path -LiteralPath $missedMarker)) {
      continue
    }
    Set-Content -LiteralPath $missedMarker -Value ('no review was built or delivered for ' + $key + '; recorded at ' + [DateTime]::UtcNow.ToString('o')) -Encoding ascii
    Write-Log ('MISSED ' + $key + ': no review was built and none was delivered that evening')
  }
}
$missedDays = @(Get-ChildItem -LiteralPath $outDir -Filter '.missed-*' -ErrorAction SilentlyContinue |
  ForEach-Object { $_.Name.Substring(8) } |
  Where-Object { $_ -match '^\d{4}-\d{2}-\d{2}$' } |
  Sort-Object)

if (-not $Force) {
  # Before 21:00 London there is nothing to send: the trading day the review covers is still trading. The sweep above
  # has already run, which is how a missed evening is noticed during the next day rather than never.
  if ($londonNow.Hour -lt 21) {
    exit 0
  }
  if (Test-Path -LiteralPath $marker) {
    exit 0
  }
  if ($londonNow.Hour -gt 21 -or $londonNow.Minute -ge 15) {
    # Windows fires StartWhenAvailable late after an outage, and the quarter-hourly task keeps firing all evening: both
    # arrive here. The receipt says so, because a review delivered at 22:40 is not the 21:00 run.
    Write-Log ('catch-up at ' + $londonNow.ToString('HH:mm') + ' London: the 21:00 run did not happen, delivering ' + $reviewDay + ' now')
  }
}

# The mail route's secrets, read from a file outside the repository and handed to the child as its environment.
if ($MailConfig) {
  if (-not (Test-Path -LiteralPath $MailConfig)) {
    # A denied read and a missing file are the same answer from Test-Path, and the difference decides the fix: name the
    # account that could not open it.
    $runAs = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    throw ('the mail configuration cannot be read by ' + $runAs + ': ' + $MailConfig + ' - a task running with a filtered token (Interactive, RunLevel Limited) cannot open a file only SYSTEM and Administrators may read, and a refused read looks absent here')
  }
  $mailDoc = Get-Content -LiteralPath $MailConfig -Raw | ConvertFrom-Json
  foreach ($pair in @(@('webhook', 'TRADE_REVIEW_N8N_WEBHOOK'), @('token', 'TRADE_REVIEW_N8N_TOKEN'), @('to', 'TRADE_REVIEW_MAIL_TO'))) {
    $value = $mailDoc.($pair[0])
    if ($value) { Set-Item -Path ('Env:' + $pair[1]) -Value ([string]$value) }
  }
  $stated = @('webhook', 'token', 'to') | Where-Object { $mailDoc.$_ }
  Write-Log ('mail configuration read from ' + $MailConfig + ' (' + ($stated -join ', ') + ')')
}

# Named before node starts, because the child resolves the browser from the environment it inherits. A folder that is
# not there is a stated failure now rather than a print that dies two minutes later: the wrapper runs every quarter hour
# and a silent skip is the one outcome this task cannot afford.
if ($BrowsersPath) {
  if (-not (Test-Path -LiteralPath $BrowsersPath)) {
    throw ('the chromium folder named for the renderer is missing: ' + $BrowsersPath + ' - Playwright would fall back to the running account''s own profile, where no browser is installed, and the print step would fail')
  }
  $env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path -LiteralPath $BrowsersPath).Path
  Write-Log ('chromium: ' + $env:PLAYWRIGHT_BROWSERS_PATH)
}

# --- the record behind the week, the month and the rolling 30 days -----------------------------------------------------
#
# The published snapshot holds only the bounded window its bridge read (fourteen days), so the oldest close a lane's
# snapshot states is that window's edge and not the account's first trade. The longer periods are read from the same
# record, and so is every relay copy's original stop - a copy is matched to the lane row it copied, and the denominator
# for its R is on that row. This is why the 9 December 2026 review had no WTD, MTD or rolling-30-day R for the cTrader
# relay: every copy that closed before 25 November had no source row in the snapshot, so 31 copies stated cash and no
# multiple, and one gap anywhere in the store withheld R from all three periods.
#
# `scripts/recover-trade-history.js` reads the publisher's own commits over the rolling-30-day window, merges the windows
# each read states into the spans they cover, and writes one file per lane: the record's own row, with its own fill, stop,
# money and instants, and the commit it was read from. The builder merges that file into the lane's history (`--history-dir`)
# and states the provenance on the page. It reads a read-only clone with git: no broker, no order function, no network.
#
# The reads are bounded *above* by the cutoff, not by today: a correction of an older day must read the snapshots written
# around that day's 21:00, or the recovered record would describe a book the review never saw. `--until` is therefore the
# cutoff plus two hours when that has passed and now when it has not - the cutoff itself cannot be the newest read of a
# snapshot written before it.
$node = (Get-Command node -ErrorAction Stop).Source
$historyDir = $null
if ($NoHistoryRecovery) {
  Write-Log ('recovered history: not read (-NoHistoryRecovery), so the week, the month and the rolling 30 days reach only as far as the snapshots that were published')
} elseif ($Feed) {
  Write-Log ('recovered history: not read, because a single-lane run names its snapshot and no lanes file, so the lane whose history would be recovered is not named')
} else {
  $recoveryLanes = if ($Lanes) { $Lanes } else { Join-Path $repo 'config\live-trading-lanes.json' }
  $publisherRoot = if ($Publisher) { $Publisher } elseif ($LaneRoot) { $LaneRoot } else { Split-Path -Parent (Split-Path -Parent $recoveryLanes) }
  $recoveryScript = Join-Path $repo 'scripts\recover-trade-history.js'
  if (-not (Test-Path -LiteralPath $recoveryScript)) {
    Write-Log ('note: recovered history not read: ' + $recoveryScript + ' is not in this checkout, so the week, the month and the rolling 30 days reach only as far as the snapshots that were published')
  } elseif (-not (Test-Path -LiteralPath (Join-Path $publisherRoot '.git'))) {
    Write-Log ('note: recovered history not read: ' + $publisherRoot + ' is not a git clone of the publisher, so there is no record of earlier snapshots to read' + $(if ($Publisher) { '' } else { ' (name one with -Publisher)' }))
  } else {
    $zone = Get-LondonZone
    $cutoffUtc = [System.TimeZoneInfo]::ConvertTimeToUtc([datetime]::ParseExact(($reviewDay + ' 21:00'), 'yyyy-MM-dd HH:mm', $null), $zone)
    $fromUtc = $cutoffUtc.AddDays(-30)
    $stamp = { param($when) $when.ToString('yyyy-MM-ddTHH:mm:ssZ') }
    $historyDir = Join-Path $repo ('.local\tmp\trade-review\history\' + $reviewDay)
    if ([DateTime]::UtcNow -le $cutoffUtc) {
      # A -Force run before 21:00 London asks for a day whose window is still open. The recovery bounds its reads above by the
      # cutoff - a read at the cutoff is what proves the window was read to its end - and no such read exists yet, so the
      # script refuses the bound rather than bending it. That refusal is right, and it is not a failure: the periods reach
      # only as far as the published snapshot, which is what the page then says.
      Write-Log ('recovered history: not read, because the cutoff ' + (& $stamp $cutoffUtc) + ' has not happened yet, so no published read can speak for the window it closes')
      $historyDir = $null
    } else {
      $untilUtc = if ($cutoffUtc.AddHours(2) -lt [DateTime]::UtcNow) { $cutoffUtc.AddHours(2) } else { [DateTime]::UtcNow }
      New-Item -ItemType Directory -Force -Path $historyDir | Out-Null
      # A rerun of the same day must not read an earlier attempt as its own. A lane whose recovery fails now would
      # otherwise leave the file the previous run wrote, and the builder would merge a record taken before the
      # correction as if it had just been read. The directory holds this day alone, so it is emptied before the reads
      # start - and the builder additionally refuses a file whose own lane or cutoff is not this run's.
      Get-ChildItem -LiteralPath $historyDir -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
      Write-Log ('recovered history: reading ' + $publisherRoot + ' for the 30 days from ' + (& $stamp $fromUtc) + ' to the cutoff ' + (& $stamp $cutoffUtc) + ', newest read ' + (& $stamp $untilUtc))
      $written = 0
      foreach ($laneDoc in @((Get-Content -LiteralPath $recoveryLanes -Raw | ConvertFrom-Json).lanes)) {
        if (-not $laneDoc.id) { continue }
        $publishedPath = if ($laneDoc.published) { [string]$laneDoc.published } elseif ($laneDoc.feed) { [string]$laneDoc.feed } else { '' }
        if (-not $publishedPath) {
          Write-Log ('note: recovered history for ' + $laneDoc.id + ' not read: its lanes-file row names no published snapshot')
          continue
        }
        $target = Join-Path $historyDir ([string]$laneDoc.id + '.json')
        $recoveryArgs = @($recoveryScript, '--lane', [string]$laneDoc.id, '--file', $publishedPath, '--publisher', $publisherRoot, '--until', (& $stamp $untilUtc), '--cutoff', (& $stamp $cutoffUtc), '--from', (& $stamp $fromUtc), '--out', $target)
        if ($laneDoc.magic) { $recoveryArgs += @('--magic', [string]$laneDoc.magic) }
        # A lane that cannot be read is stated and left behind: one account's missing history must not cost the day's review.
        # Without the catch, the child's own stderr - written while $ErrorActionPreference is Stop - ends the run here, before
        # the build, and the wrapper's whole purpose (a review every evening, with its gaps named) fails silently at 21:00.
        $recoveryExit = 1
        try {
          & $node @recoveryArgs *>&1 | ForEach-Object { Write-Log ('  ' + [string]$_) }
          $recoveryExit = $LASTEXITCODE
        } catch {
          Write-Log ('  ' + [string]$_.Exception.Message)
          $recoveryExit = if ($null -ne $LASTEXITCODE) { [int]$LASTEXITCODE } else { 1 }
        }
        if ($recoveryExit -eq 0 -and (Test-Path -LiteralPath $target)) {
          $written++
        } else {
          Write-Log ('FAIL recovered history for ' + $laneDoc.id + ' could not be written (exit ' + $recoveryExit + '): its week, month and rolling 30 days reach only as far as its published snapshot, and a relay copy matched to one of its rows states no R')
        }
      }
      if (-not $written) {
        Write-Log ('note: recovered history not read: no lane record was written, so the week, the month and the rolling 30 days reach only as far as the snapshots that were published')
        $historyDir = $null
      } else {
        Write-Log ('recovered history: ' + $written + ' lane record' + $(if ($written -eq 1) { '' } else { 's' }) + ' in ' + $historyDir)
      }
    }
  }
}

# --- whether each account's terminal was connected over the reporting window -------------------------------------------
#
# The window is the reporting day the review's own tables cover: 21:00 London yesterday to 21:00 London today. A night the
# terminal spent disconnected is a night the published snapshots describe as quiet, so the disconnection has to be read out
# of the same publisher clone the trade history is read from: every published snapshot states its own `terminal.connected`
# (a lane) or `connection.connected` beside the copier's heartbeat (the relay), and `scripts/recover-connection-history.js`
# turns those commits into samples, oldest first. Whether a stretch between two samples is an outage or a publisher falling
# behind is decided by the builder, where the account's own trades and the copier's last successful poll are in hand.
#
# The walk is bounded the same way the trade history is: `--from` is the window's own first instant (the script itself leads
# back two hours so a stretch straddling 21:00 yesterday keeps the start it had), and `--until` is the cutoff plus two hours
# when that has passed and now when it has not - a read after the cutoff is what proves the window was read to its end.
$connectionsPath = $null
if ($NoHistoryRecovery) {
  Write-Log ('connection history: not read (-NoHistoryRecovery), so each terminal is stated as the snapshot in hand has it and no stretch is dated')
} elseif ($Feed) {
  Write-Log ('connection history: not read, because a single-lane run names its snapshot and no lanes file, so the accounts whose terminals would be read are not named')
} else {
  $connLanes = if ($Lanes) { $Lanes } else { Join-Path $repo 'config\live-trading-lanes.json' }
  $connPublisher = if ($Publisher) { $Publisher } elseif ($LaneRoot) { $LaneRoot } else { Split-Path -Parent (Split-Path -Parent $connLanes) }
  $connScript = Join-Path $repo 'scripts\recover-connection-history.js'
  if (-not (Test-Path -LiteralPath $connScript)) {
    Write-Log ('note: connection history not read: ' + $connScript + ' is not in this checkout, so each terminal is stated as the snapshot in hand has it and no stretch is dated')
  } elseif (-not (Test-Path -LiteralPath (Join-Path $connPublisher '.git'))) {
    Write-Log ('note: connection history not read: ' + $connPublisher + ' is not a git clone of the publisher, so there is no record of earlier reads to say a terminal was disconnected' + $(if ($Publisher) { '' } else { ' (name one with -Publisher)' }))
  } else {
    $connZone = Get-LondonZone
    $connCutoffUtc = [System.TimeZoneInfo]::ConvertTimeToUtc([datetime]::ParseExact(($reviewDay + ' 21:00'), 'yyyy-MM-dd HH:mm', $null), $connZone)
    if ([DateTime]::UtcNow -le $connCutoffUtc) {
      Write-Log ('connection history: not read, because the cutoff ' + $connCutoffUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' has not happened yet, so no published read can speak for the window it closes')
    } else {
      $connFromUtc = $connCutoffUtc.AddDays(-1)
      $connUntilUtc = if ($connCutoffUtc.AddHours(2) -lt [DateTime]::UtcNow) { $connCutoffUtc.AddHours(2) } else { [DateTime]::UtcNow }
      $connectionsDir = Join-Path $repo ('.local\tmp\trade-review\connections\' + $reviewDay)
      New-Item -ItemType Directory -Force -Path $connectionsDir | Out-Null
      # Emptied for the same reason the history folder is: a rerun must not read the previous attempt's samples as its own.
      Get-ChildItem -LiteralPath $connectionsDir -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
      $connTarget = Join-Path $connectionsDir 'connections.json'
      # The relay is read from the publisher's own copy, because that is the file its commits carry. A copier document named
      # outside the clone has no history inside it, so that is said and the clone's own path is still the one read.
      $connRelay = 'data/live-ctrader-copier.json'
      if ($Copier) {
        $copierFull = [System.IO.Path]::GetFullPath($Copier)
        $publisherFull = [System.IO.Path]::GetFullPath($connPublisher)
        if ($copierFull.StartsWith($publisherFull, [System.StringComparison]::OrdinalIgnoreCase)) {
          $connRelay = $copierFull.Substring($publisherFull.Length).TrimStart('\', '/').Replace('\', '/')
        } else {
          Write-Log ('note: the copier document named for this run (' + $Copier + ') is outside the publisher clone ' + $connPublisher + ', so the relay''s connection history is read from the clone''s own ' + $connRelay)
        }
      }
      Write-Log ('connection history: reading ' + $connPublisher + ' from ' + $connFromUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' to the cutoff ' + $connCutoffUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ', newest read ' + $connUntilUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'))
      $connArgs = @($connScript, '--from', $connFromUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'), '--until', $connUntilUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'), '--publisher', $connPublisher, '--lanes', $connLanes, '--relay', $connRelay, '--out', $connTarget)
      # As with the history, a child that fails is stated and left behind: a review that names each terminal as its snapshot
      # states it is still worth sending, and one account's unreadable archive must not cost the evening's delivery.
      $connExit = 1
      try {
        & $node @connArgs *>&1 | ForEach-Object { Write-Log ('  ' + [string]$_) }
        $connExit = $LASTEXITCODE
      } catch {
        Write-Log ('  ' + [string]$_.Exception.Message)
        $connExit = if ($null -ne $LASTEXITCODE) { [int]$LASTEXITCODE } else { 1 }
      }
      if ($connExit -eq 0 -and (Test-Path -LiteralPath $connTarget)) {
        $connectionsPath = $connTarget
        Write-Log ('connection history: written to ' + $connTarget)
      } else {
        Write-Log ('FAIL connection history could not be written (exit ' + $connExit + '): the review states each terminal as the snapshot in hand has it, and no stretch or missed trade is dated from the archive')
      }
    }
  }
}

$arguments = @((Join-Path $repo 'scripts\build-trade-review-pdf.js'), '--date', $reviewDay)
if ($Feed) {
  # A single-lane run: the snapshot and the magic named here, outside the lanes file.
  $arguments += @('--feed', $Feed)
} else {
  $lanesPath = if ($Lanes) { $Lanes } else { Join-Path $repo 'config\live-trading-lanes.json' }
  if (-not (Test-Path -LiteralPath $lanesPath)) {
    throw ('the lanes file cannot be read: ' + $lanesPath + ' - the review covers every lane named in it, so a run without it would name none of them and the cover would be empty rather than honest')
  }
  $arguments += @('--lanes', $lanesPath)
  if ($LaneRoot) {
    if (-not (Test-Path -LiteralPath $LaneRoot)) {
      throw ('the lane root cannot be read: ' + $LaneRoot + ' - the lanes'' published snapshots are resolved under it')
    }
    $arguments += @('--lane-root', $LaneRoot)
  }
}
if ($Levels) { $arguments += @('--levels', $Levels) }
if ($Copier) { $arguments += @('--copier', $Copier) }
if ($CopierLater) { $arguments += @('--copier-later', $CopierLater) }
# The recovered lane records, when they were read. Absent, the builder reaches exactly as far as the snapshots and says so.
if ($historyDir) { $arguments += @('--history-dir', $historyDir) }
# The connection archive, when it was read. Absent, the review states each terminal as its snapshot has it and dates no stretch.
if ($connectionsPath) { $arguments += @('--connections', $connectionsPath) }
$statePath = if ($State) { $State } else { Join-Path $repo 'tmp\live-trading-trader-state.json' }
# Where a lane's own files live: the layout the lanes file means first, then one ancestor at a time. The intended layout is
# <lane root>/<root>, and on the trading host it is not - the lanes file the task reads sits in C:\live-trading\publisher,
# its rows say ../ftmo2 and ../ftmo3, and the files are at C:\ftmo2 and C:\ftmo3. Resolving only the intended layout is why
# the 9 December review stated FTMO 2's and FTMO 3's placements as unrecorded while the files that record them sat unread.
# The walk is bounded at three ancestors, says the level it found the lane at, and leaves a layout that already works
# untouched.
function Resolve-LaneDir([string]$Base, [string]$Root) {
  $first = $null
  $at = $Base
  for ($level = 0; $level -lt 4; $level++) {
    if (-not $at) { break }
    $candidate = [System.IO.Path]::GetFullPath((Join-Path $at $Root))
    if (-not $first) { $first = $candidate }
    if (Test-Path -LiteralPath $candidate) { return [pscustomobject]@{ Dir = $candidate; Level = $level; First = $first } }
    $at = Split-Path -Parent $at
  }
  return [pscustomobject]@{ Dir = $null; Level = $null; First = $first }
}
# The reporting rows a state file holds - placements, stop amendments, cancellations, closes and retired cycles - survive a
# state file being replaced only if something keeps a copy of them, because the publisher's history keeps published
# snapshots rather than the trader's own rows. This is that copy, and the file the builder reads: the live state merged with
# every snapshot the lane has held, newest reading of each row winning. A lane it cannot read is passed as it is and the run
# says so; retention never fails the review.
$retainScript = Join-Path $repo 'scripts\retain-trade-review-state.js'
# The authoritative archive, and why it is not in this checkout's temporary tree: a `.local\tmp` folder is scratch - a host
# clean-up or a checkout that moves can take it - and the rows in it are the only copy of placements, amendments and
# cancellations the publisher's history does not hold. It lives outside the working tree, beside the host's own state, and it
# is where the five-minute capture (scripts\run-trade-review-capture.ps1) writes as well, so this merge reads the rows the
# day's captures kept and not only what the state file happens to hold at 21:00. $env:TRADE_REVIEW_ARCHIVE overrides it; a
# development checkout, which has no host, keeps its own folder under .local (gitignored) rather than inventing a host path.
$retainArchive = $env:TRADE_REVIEW_ARCHIVE
if (-not $retainArchive) {
  $retainArchive = if (Test-Path -LiteralPath 'C:\live-trading\state') { 'C:\live-trading\trade-review-archive' } else { Join-Path $repo '.local\trade-review-archive' }
}
[void](Write-Log ('retention archive: ' + $retainArchive))
function Retain-LaneState([string]$LaneId, [string]$StateFile) {
  if (-not (Test-Path -LiteralPath $retainScript)) {
    [void](Write-Log ('retention: ' + $LaneId + ' not retained (' + $retainScript + ' is not in this checkout), so this run reads the state file as the trader left it'))
    return $StateFile
  }
  try {
    # The retention script's own lines are logged, never returned: this function's answer is the path the builder reads, and
    # a log line that leaked into it became a `--state` argument of `System.Object[]` on the first SYSTEM run (2026-12-10).
    & $node $retainScript --lane $LaneId --state $StateFile --archive $retainArchive *>&1 | ForEach-Object { [void](Write-Log ('  ' + [string]$_)) }
    $merged = Join-Path $retainArchive ($LaneId + '\retained.json')
    if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $merged)) {
      [void](Write-Log ('trader state: ' + $LaneId + ' read from ' + $merged + ' (the live file ' + $StateFile + ' merged with every snapshot it has held)'))
      return $merged
    }
    [void](Write-Log ('retention: ' + $LaneId + ' wrote no merged file (exit ' + $LASTEXITCODE + '), so this run reads the live state file'))
  } catch {
    [void](Write-Log ('retention: ' + $LaneId + ' failed (' + $_.Exception.Message + '), so this run reads the live state file'))
  }
  return $StateFile
}
$lanesRows = @()
if (Test-Path -LiteralPath $lanesPath) { $lanesRows = @((Get-Content -LiteralPath $lanesPath -Raw | ConvertFrom-Json).lanes) }
$ownLane = @($lanesRows | Where-Object { [string]$_.root -eq '.' } | ForEach-Object { [string]$_.id })
$ownLaneId = if ($ownLane.Count) { $ownLane[0] } else { 'ftmo-1' }
if ($statePath -and (Test-Path -LiteralPath $statePath)) {
  $arguments += @('--state', (Retain-LaneState $ownLaneId $statePath))
}
# Every lane keeps its own trader state under its own root, and that file is where this account's placement instants and
# its stop's amendments are written down. Only this checkout's file was passed before, so the other accounts' pages stated
# a stop's silence as unproven - and read their own placements as unrecorded - while the file that could prove both sat on
# the host unread. A lane's own file is passed as `<id>=<path>`, which is how the builder reads a state per lane; the local
# file keeps its bare path, which the builder reads as this checkout's own lane. A lane whose file is absent is passed
# nothing and its pages state the gap, which is the same claim they made when no lane had a file at all.
if (-not $Feed) {
  $lanesBase = if ($LaneRoot) { $LaneRoot } else { Split-Path -Parent (Split-Path -Parent $lanesPath) }
  try {
    foreach ($laneDef in $lanesRows) {
      if (-not $laneDef.id -or -not $laneDef.root) { continue }
      # This checkout's own lane is the bare path passed above; naming it twice would only restate the same file.
      if ([string]$laneDef.root -eq '.') { continue }
      $resolved = Resolve-LaneDir $lanesBase ([string]$laneDef.root)
      if (-not $resolved.Dir) {
        Write-Log ('trader state: ' + $laneDef.id + ' has no lane folder at ' + $resolved.First + ' or under three ancestors of it, so its placements and its stop amendments are stated as not recorded')
        continue
      }
      if ($resolved.Level -gt 0) {
        Write-Log ('trader state: ' + $laneDef.id + ' lane folder resolved at ' + $resolved.Dir + ' (' + $resolved.Level + ' ancestor' + $(if ($resolved.Level -eq 1) { '' } else { 's' }) + ' above ' + $resolved.First + ')')
      }
      $laneState = Join-Path $resolved.Dir 'tmp\live-trading-trader-state.json'
      if (-not (Test-Path -LiteralPath $laneState)) {
        Write-Log ('trader state: ' + $laneDef.id + ' has none at ' + $laneState + ', so its placements and its stop amendments are stated as not recorded')
        continue
      }
      $arguments += @('--state', ([string]$laneDef.id + '=' + (Retain-LaneState ([string]$laneDef.id) $laneState)))
    }
  } catch {
    Write-Log ('note: per-lane trader state not read (' + $_.Exception.Message + '), so every account but this checkout''s own states its placements and stop amendments as not recorded')
  }
}
if ($missedDays.Count) { $arguments += @('--missed-days', ($missedDays -join ',')) }
if ($MailKey) { $arguments += @('--mail-key', $MailKey) }
if ($Name) { $arguments += @('--name', $Name) }
if ($Subject) { $arguments += @('--subject', $Subject) }
if ($Revised) { $arguments += '--revised' }
if ($Note) { $arguments += @('--revision-note', $Note) }
# Always named, so the child writes where this wrapper reads markers, audits and the record back from.
$arguments += @('--out', $outDir)
if ($Send) {
  $arguments += '--send'
  if ($DryRun) { $arguments += '--dry-run' }
}
Write-Log ('run: node ' + ($arguments -join ' '))
& $node @arguments *>&1 | ForEach-Object { Write-Log ([string]$_) }
$code = $LASTEXITCODE
Write-Log ('exit ' + $code)

if ($code -eq 0) {
  # What the run drew, read back from the run's own record before the evening is called done. The builder audits every chart
  # it draws and refuses to print a document that breaks the approved rule, so this is the second door on the same rule -
  # and the one that still holds when the builder alone is an older copy, which is exactly how the sideways annotation
  # lines came back on 2026-12-08: a task running a checkout whose scripts/ had been reverted, drawing the review with the
  # old right-hand label stack while every test on the branch passed. A run that cannot prove the rule here writes no
  # marker, sends nothing further and leaves the slot free for a corrected retry.
  $approvedTemplate = 'trade-review-template-3-vertical-leaders'
  $auditPath = Join-Path $outDir ($stem + '-annotations.json')
  if (-not (Test-Path -LiteralPath $auditPath)) {
    Write-Log ('FAIL the build wrote no annotation audit at ' + $auditPath + ' (stem ' + $stem + '): the builder that ran is not the approved one, or it stopped before the audit. Nothing is recorded as delivered and the slot is left free.')
    exit 1
  }
  $audit = Get-Content -LiteralPath $auditPath -Raw | ConvertFrom-Json
  if (-not $audit.ok) {
    $findings = @($audit.problems | ForEach-Object { 'chart ' + $_.chart + ': ' + $_.problem }) -join ' | '
    Write-Log ('FAIL the chart annotations break the approved rule: ' + $findings + '. Nothing is recorded as delivered and the slot is left free.')
    exit 1
  }
  if ([string]$audit.template_version -ne $approvedTemplate) {
    Write-Log ('FAIL this review was drawn by template ' + [string]$audit.template_version + ', not the approved ' + $approvedTemplate + ': scripts\build-trade-review-pdf.js in this checkout is not the approved builder. Nothing is recorded as delivered and the slot is left free.')
    exit 1
  }
  $digest = [string]$audit.builder.sha256
  if ($digest.Length -gt 12) { $digest = $digest.Substring(0, 12) + '...' }
  # A checkout whose git cannot be run states no commit; say so in words rather than leaving the line ending in 'commit )'.
  $commit = [string]$audit.builder.commit
  if (-not $commit) { $commit = '(not stated)' }
  Write-Log ('annotations: ' + $audit.charts + ' charts audited clean by ' + [string]$audit.builder.file + ' (template ' + $approvedTemplate + ', sha256 ' + $digest + ', commit ' + $commit + ')')
  $recorded = (-not $Send) -or (-not $DryRun)
  if ($recorded) { Set-Content -LiteralPath $marker -Value ([DateTime]::UtcNow.ToString('o')) -Encoding ascii }
}
exit $code

} catch {
  Write-Log ('FAIL ' + $_.Exception.Message)
  exit 1
}
