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
$statePath = if ($State) { $State } else { Join-Path $repo 'tmp\live-trading-trader-state.json' }
if ($statePath -and (Test-Path -LiteralPath $statePath)) { $arguments += @('--state', $statePath) }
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
$node = (Get-Command node -ErrorAction Stop).Source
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
