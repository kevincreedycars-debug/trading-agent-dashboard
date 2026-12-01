# Registers (or removes) the scheduled task that runs the daily trade review.
#
# The task fires every fifteen minutes and the wrapper decides whether it is 21:00 in London, so the schedule survives
# the daylight-saving change without being edited twice a year. Registering the task is a host change: it is not done
# by a test, by the review script, or by anything that runs on a publish. Run it by hand on the machine that should
# send the mail:
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Send
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-trade-review-task.ps1 -Unregister
#
# Without -Send the task builds the PDF and writes it beside the day's HTML and case JSON, and sends nothing. With
# -Send it emails through the relay named by the TRADE_REVIEW_* variables, which are read from the environment the
# task runs in: a machine-level variable set for the account the task runs as.
param(
  [switch]$Send,
  [switch]$Unregister,
  # The published snapshot and ladder the review reads, so a two-checkout host reviews what its publisher serves rather
  # than a copy of the ladder only the publisher ever rewrites.
  [string]$Feed = '',
  [string]$Levels = '',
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

$argumentList = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $wrapper + '"'
if ($Send) { $argumentList += ' -Send' }
if ($Feed) { $argumentList += ' -Feed "' + $Feed + '"' }
if ($Levels) { $argumentList += ' -Levels "' + $Levels + '"' }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentList -WorkingDirectory $repo
# Every quarter hour, indefinitely: the wrapper's London clock check is the schedule.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 45)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description 'Daily trade review PDF at 21:00 Europe/London, emailed when -Send was registered.' -Force | Out-Null
$task = Get-ScheduledTask -TaskName $TaskName
Write-Output ("registered {0} as {1}" -f $TaskName, $task.State)
Write-Output ("action: powershell.exe {0}" -f $argumentList)
Write-Output ("log:    {0}" -f (Join-Path $repo '.local\logs\trade-review.log'))
Write-Output 'The relay is read from TRADE_REVIEW_SMTP_HOST, TRADE_REVIEW_SMTP_PORT, TRADE_REVIEW_SMTP_FROM, TRADE_REVIEW_MAIL_TO and, when the relay needs a credential, TRADE_REVIEW_SMTP_USER and TRADE_REVIEW_SMTP_PASSWORD.'
