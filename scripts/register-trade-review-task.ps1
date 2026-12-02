# Registers (or removes) the scheduled task that runs the daily trade review.
#
# The task fires every fifteen minutes and the wrapper decides whether it is 21:00 in London, so the schedule survives
# the daylight-saving change without being edited twice a year, and a host that was down at 21:00 catches the evening up
# when it comes back. Registering the task is a host change: it is not done by a test, by the review script, or by
# anything that runs on a publish. Run it by hand on the machine that should send the mail:
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Send -MailConfig C:\live-trading\secrets\trade-review-mail.json
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Send -MailConfig C:\live-trading\secrets\trade-review-mail.json -Feed C:\live-trading\publisher\data\live-trading.json -Levels C:\live-trading\publisher\data\l2l-levels.json -BrowsersPath C:\live-trading\ms-playwright
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Unregister
#
# Without -Send the task builds the PDF and writes it beside the day's HTML and case JSON, and sends nothing. With -Send
# it posts the PDF to the n8n workflow that owns the Gmail connection (TRADE_REVIEW_N8N_WEBHOOK and
# TRADE_REVIEW_N8N_TOKEN), or, when those are absent, emails it through the SMTP relay named by the TRADE_REVIEW_SMTP_*
# variables. -MailConfig names a JSON file outside this repository holding the n8n route's two secrets and the recipient,
# so the task's environment does not have to carry them and nothing secret is written into the task's own arguments.
param(
  [switch]$Send,
  [switch]$Unregister,
  # The published snapshot and ladder the review reads, so a two-checkout host reviews what its publisher serves rather
  # than a copy of the ladder only the publisher ever rewrites. -Feed is a single-lane run; leaving it empty makes the
  # review cover every lane in -Lanes, which is what the host is registered with.
  [string]$Feed = '',
  [string]$Levels = '',
  # The lanes file and the root its published snapshots are resolved under. The host's lanes file lives with its
  # publisher, and its `published` paths are relative to the publisher's own root, so a host that publishes from a
  # second checkout names that checkout's config folder here.
  [string]$Lanes = '',
  [string]$LaneRoot = '',
  # The local lane's trader state, where each entry's placement instant and its stop moves are written. A bare path in
  # the wrapper belongs to the lane that runs in this checkout ('.'); leaving it empty makes the wrapper use its own
  # tmp\live-trading-trader-state.json.
  [string]$State = '',
  [string]$MailConfig = '',
  # The folder the chromium build the PDF is printed with is installed in, outside any user profile. A task that runs as
  # a service account renders under that account's own local app data, where Playwright finds no browser and the print
  # step fails - measured on the host on 2026-12-01. Naming the folder here is therefore required for a service account:
  # the registration refuses rather than registering a task whose print step cannot start.
  [string]$BrowsersPath = '',
  # Who the task runs as. A task that must read the mail secret and must fire after a reboot with nobody logged on cannot
  # be the interactive account: Windows gives an interactive run a filtered token (RunLevel Limited), which the secret's
  # SYSTEM-and-Administrators ACL refuses - measured on the host on 2026-12-01, where the 21:01 run exited 1 in silence.
  # SYSTEM is in that ACL, needs no session, and cannot be logged out.
  [string]$Principal = 'NT AUTHORITY\SYSTEM',
  [string]$RunLevel = 'Highest',
  [string]$TaskName = 'TradeReviewDaily'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$wrapper = Join-Path $repo 'scripts\run-trade-review-daily.ps1'
if (-not (Test-Path -LiteralPath $wrapper)) { throw "the wrapper is missing: $wrapper" }

if ($Unregister) {
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $existing) { Write-Output "no task named $TaskName"; exit 0 }
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "unregistered $TaskName"
  exit 0
}

# See the -Principal comment above: left to itself, Register-ScheduledTask registers the interactive caller with a filtered
# token, which cannot read the secret the send route is configured from. Computed here because the browser-folder guard
# below needs it: a service account's profile carries no browser.
$logonType = if ($Principal -match '^(NT AUTHORITY|NT SERVICE)\\' -or $Principal -in @('SYSTEM', 'LOCAL SERVICE', 'NETWORK SERVICE')) { 'ServiceAccount' } else { 'Interactive' }

if ($Lanes -and -not (Test-Path -LiteralPath $Lanes)) { throw "the lanes file is missing: $Lanes" }
if ($LaneRoot -and -not (Test-Path -LiteralPath $LaneRoot)) { throw "the lane root is missing: $LaneRoot" }
$argumentList = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $wrapper + '"'
if ($Send) { $argumentList += ' -Send' }
if ($Feed) { $argumentList += ' -Feed "' + $Feed + '"' }
if ($Levels) { $argumentList += ' -Levels "' + $Levels + '"' }
if ($Lanes) { $argumentList += ' -Lanes "' + $Lanes + '"' }
if ($LaneRoot) { $argumentList += ' -LaneRoot "' + $LaneRoot + '"' }
if ($State) { $argumentList += ' -State "' + $State + '"' }
if ($MailConfig) { $argumentList += ' -MailConfig "' + $MailConfig + '"' }
if ($BrowsersPath) {
  if (-not (Test-Path -LiteralPath $BrowsersPath)) { throw "the chromium folder is missing: $BrowsersPath" }
  $argumentList += ' -BrowsersPath "' + (Resolve-Path -LiteralPath $BrowsersPath).Path + '"'
}
elseif ($logonType -eq 'ServiceAccount') {
  # Fail closed: Playwright resolves its browser from the running account's own profile, and SYSTEM's profile has none,
  # so a registration that leaves this empty registers a task whose 21:00 print cannot start - and the failure would
  # arrive as a silent evening, which is what 2026-12-01 was.
  throw "a task running as $Principal renders in that account's own profile, where Playwright has no browser: pass -BrowsersPath naming the folder the chromium build is installed in (for example C:\live-trading\ms-playwright)."
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentList -WorkingDirectory $repo
# Every quarter hour, indefinitely: the wrapper's London clock check is the schedule.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
$taskPrincipal = New-ScheduledTaskPrincipal -UserId $Principal -LogonType $logonType -RunLevel $RunLevel

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $taskPrincipal -Description 'Daily trade review PDF at 21:00 Europe/London, caught up the same evening, emailed when -Send was registered.' -Force | Out-Null
$task = Get-ScheduledTask -TaskName $TaskName
Write-Output (("registered {0} as {1} running as {2} ({3}, {4})") -f $TaskName, $task.State, $Principal, $logonType, $RunLevel)
Write-Output ("action: powershell.exe {0}" -f $argumentList)
Write-Output ("chromium: {0}" -f $(if ($BrowsersPath) { (Resolve-Path -LiteralPath $BrowsersPath).Path } else { "Playwright's own folder for the running account" }))
Write-Output ("log:    {0}" -f (Join-Path $repo '.local\logs\trade-review.log'))
Write-Output 'The mail route is the n8n workflow named by TRADE_REVIEW_N8N_WEBHOOK and TRADE_REVIEW_N8N_TOKEN; with neither, the SMTP relay named by TRADE_REVIEW_SMTP_HOST, TRADE_REVIEW_SMTP_PORT, TRADE_REVIEW_SMTP_FROM, TRADE_REVIEW_MAIL_TO and, when the relay needs a credential, TRADE_REVIEW_SMTP_USER and TRADE_REVIEW_SMTP_PASSWORD.'
