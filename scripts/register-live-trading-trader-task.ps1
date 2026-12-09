<#
.SYNOPSIS
  Registers (or removes) the one Windows scheduled task that runs the Live Trading trader loop.

.DESCRIPTION
  scripts/run-live-trading-trader.js is the loop that asks the L2L rule for every pair the feed publishes and
  places the ticket a confirmed row states, through tools/mt5-bridge/live-trading-order.py - the one file in
  this repository that can send. This script puts that loop on the same five-minute clock as the feed, later
  in the bar than the feed's own run, and hides its window.

  Nothing is placed unless -Arm is passed. The loop gates every send behind --confirm-live, the same word the
  order tool itself gates on, so an unarmed registration is a cadence that reads the artifacts, reads the
  terminal and writes down the ticket it would have left, and sends nothing whatever.

  -Show and -Test are read-only with respect to production. -Show writes nothing at all. -Test runs the
  launcher unarmed against its own state, journal, log and lock under tmp\live-trading-selftest, and checks
  that the live wrapper and the task definition are byte-for-byte what they were before it started. Neither
  branch is allowed to pass --confirm-live, whatever the registration being tested will carry.

  The loop reads its own artifacts by path and resolves the published checkout the same way the feed
  publisher does, so no path here has to name them: the calls and the ladder come from the published tree,
  the bars from this machine's own snapshot. A host that runs the publisher in one checkout and this loop in
  another passes -Published <that checkout>, so the two are not looking at two different copies of the branch.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1 -Show
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1 -Arm
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1 -RepoRoot C:\live-trading\runtime -Lane ftmo-1 -Published C:\live-trading\publisher -Arm
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1 -Remove
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/register-live-trading-trader-task.ps1 -Test
#>
param(
  [string] $TaskName = "LiveTradingTraderTick019",
  [int] $IntervalMinutes = 5,
  [string] $RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string] $Terminal = "C:\Program Files\FTMO Global Markets MT5 Terminal",
  [string] $Node = $null,
  [string] $Python = $null,
  [string] $HiddenRunner = "C:\Users\A17\.trading-agent-dashboard\scripts\run-hidden.vbs",
  # How long a placed limit stays working, and the two caps the loop keeps on itself. They are written into the
  # task so the cadence in the scheduler and the numbers in the loop's own log cannot disagree.
  #
  # 0 is the rule's own answer and the default: the L2L entry carries no expiry, because the user ruled it on
  # 2026-10-05 - the levels are permanent and deactivate only on their take-profit being taken or the day's call
  # changing direction, and the loop removes the resting limit on those two readings. A positive number is this
  # lane's own hand cap, added deliberately.
  [int] $ExpireMinutes = 0,
  # 0 is the rule's own answer and the default, for the same reason the expiry is: the user restated the hold on
  # 2026-10-06 as "each asset can have only one pending order running at a time", so how many pairs may be working
  # at once is the rule's own one-ticket-per-pair and this loop adds no cap of its own across pairs. A positive
  # number is this lane's own hand cap, added deliberately, and it is written into the task only when it is asked
  # for - the way --expire-minutes is - so the cadence in the scheduler and the loop's own log cannot disagree.
  [int] $MaxOpen = 0,
  # The daily entry count's cap. 0 is the default and the rule's own answer since 2026-11-14: the owner removed the
  # strategy-imposed daily limit on all three accounts ("There is no strategy-imposed daily entry limit on FTMO 1,
  # FTMO 2 or FTMO 3"), so the registration writes `--max-per-day unlimited` - the word rather than an absent flag,
  # because an explicit no-cap is what has to survive a restart or a re-registration. A positive number is a hand
  # cap someone asked for deliberately, and the loop still counts and prints the day's entries either way.
  [int] $MaxPerDay = 0,
  # The rule this lane trades, and the account it trades: a half grid at three to one on the second account, with
  # a magic of its own and the private identity file the order tool checks before every send. Empty or the lane-1
  # defaults mean the loop's own defaults, so an unchanged registration writes an unchanged command line.
  [string] $Grid = "",
  [int] $RMultiple = 0,
  [int] $Magic = 0,
  [string] $ExpectIdentity = "",
  # A lane parked for new entries: the loop still reviews, exits and moves stops, but leaves no new limit. Written
  # into the task so pausing is a registration rather than a hand edit of the scheduler.
  [switch] $PauseEntries,
  # The put-back rule this lane trades. Off is lane 1's: a standing trade's level is put back whatever the candles
  # are doing. On is lane 2's, added 2026-11-11: the ticket only goes back after a closed M5 candle has finished
  # beyond that level since the previous attempt on it ended, because a put-back after a stop-out that no candle has
  # re-crossed is new exposure rather than the same trade put back.
  [switch] $ReentryCrossing,
  # The owner's gate of 2026-12-01, and lane 1's from that day: no ticket goes back at a level until the full M5
  # leave-and-reclaim sequence has completed in the candles available at that moment - the level held, a close left
  # it, and a later close came back across it, all inside one session, with the reclaim as the newest completed close.
  # The dip may begin before the previous exit ended: "its dip need not start after the previous exit". That is what
  # --reentry-sequence reads and what --reentry-crossing does not, which is why the 13:24Z fill of 2026-11-30 is
  # refused by this switch while the 15:10Z and 18:01Z fills on the same day stand.
  [switch] $ReentrySequence,
  # What a level does to its pair once the market has left it (owner, 2026-12-08). Empty or `held` is the reference
  # model and the loop's own default, so lane 1's command line stays byte-identical: the level the standing trade
  # was triggered at holds the pair until one of the endings ends it. `bounded` is lane 2's: a fully qualifying
  # set-up the candles confirm at another line takes a pair whose level the market has already left, but only
  # inside one full main-line spacing either side of the main L2L line nearest the 05:00 London opening price, that
  # reference and its spacing frozen for the session. Checked against the lane's own row exactly as the grid, the
  # multiple and the put-back gate are, because a lane pricing with the other rule is a model nobody approved.
  [string] $Standing = "",
  # The blind lane's rule: no Layer 1 call is read, each pair watches the nearest original L2L above price and the
  # nearest below, either line may arm either side, and the target is the next original line in the trade's
  # direction. Written into the task so which rule an account trades is a registration rather than a hand edit, and
  # checked against the lane's own row exactly as the grid and the multiple are.
  [switch] $Blind,
  # One task per lane, running the snapshot producer and then this loop inside the same scheduled run. That is
  # what removes the ordering assumption the two separate tasks carried: the loop can never start before the
  # snapshot that carries the bar it reads, because the producer's own run has to finish first, and a producer
  # that fails stops the run instead of handing the loop an older snapshot. The 90-second settle the rule states
  # belongs to the producer's --align in this shape, so the loop is not asked to align again on top of it.
  [switch] $ChainFeed,
  [int] $FeedSettleSeconds = 90,
  [int] $FeedIntervalSeconds = 300,
  # The lane this checkout trades, exactly as config/live-trading-lanes.json names it. An ask from the page now
  # names the account it was asked on, and a loop without a lane cannot claim one, so the task has to carry the
  # id. Empty means "work it out from the lanes file's root for this checkout", which is one lane by construction
  # and refuses rather than guessing when it is not.
  [string] $Lane = "",
  # The published tree the calls, the ladder and the close requests are read from. Empty is the loop's own
  # default - <canonical root>/.local/live-trading-feed-publish - which is right when this machine's publisher and
  # trader share a canonical root. A host that publishes from one checkout and trades from another, the way the
  # two-checkout layout does, names that checkout here so the loop reads the bytes the page actually serves
  # instead of looking for a tree nobody has created.
  [string] $Published = "",
  [switch] $Arm,
  # The token the task runs with. Off is the engine's default - the interactive user with the token it holds, which
  # is what lanes 1 and 2 were registered with. On asks for `Highest`, and a lane whose private identity file is ACL'd
  # to `Administrators` and `SYSTEM` needs it: under the filtered token of a Limited task the Administrators group is
  # deny-only, so the order tool cannot read the file it has to check, and the loop refuses every tick with
  # `identity_missing` while sending nothing (lane 3, 2026-11-15, first armed tick). Stated as a switch rather than a
  # default so no existing lane's registration changes because this file did.
  [switch] $Elevated,
  [switch] $NoStart,
  [switch] $Remove,
  [switch] $Show,
  [switch] $Test
)

$ErrorActionPreference = "Stop"

# Lane 1's own two numbers, stated in one place: a registration that passes neither writes neither, so these are what
# its command line means by saying nothing - and they are what the lane check below compares a completed command
# line against the lanes file's own row.
$lane1DefaultMagic = 20261004
$lane1DefaultRMultiple = 5

if ($ExpireMinutes -lt 0) {
  throw "-ExpireMinutes must be 0 (the rule's own answer: no expiry) or a positive number of minutes."
}

if ($MaxOpen -lt 0) {
  throw "-MaxOpen must be 0 (the rule's own answer: one ticket per pair, no cap across pairs) or a positive number."
}

if ($MaxPerDay -lt 0) {
  throw "-MaxPerDay must be 0 (no cap: the owner removed the daily entry limit on 2026-11-14) or a positive number of entries."
}

if ($Remove) {
  $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $existing) {
    Write-Output "No task named $TaskName; nothing to remove."
    return
  }
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "Removed scheduled task $TaskName. Any ticket it already left stays with the broker."
  return
}

$runner = Join-Path $RepoRoot "scripts\run-live-trading-trader.js"
$orderTool = Join-Path $RepoRoot "tools\mt5-bridge\live-trading-order.py"
$feedRunner = Join-Path $RepoRoot "scripts\run-live-trading-feed.js"
$producer = Join-Path $RepoRoot "tools\mt5-bridge\live-trading-snapshot.py"
$required = @($runner, $orderTool)
if ($ChainFeed) { $required += @($feedRunner, $producer) }
foreach ($requiredPath in $required) {
  if (-not (Test-Path -LiteralPath $requiredPath)) { throw "Not found: $requiredPath" }
}
if ($FeedSettleSeconds -lt 0 -or $FeedSettleSeconds -ge $FeedIntervalSeconds) {
  throw "-FeedSettleSeconds must be 0 or more and smaller than -FeedIntervalSeconds, or the chained cadence chases itself."
}

if (-not $Node) {
  $resolved = Get-Command node -ErrorAction SilentlyContinue
  if (-not $resolved) { throw "node is not on PATH; pass -Node <path>." }
  $Node = $resolved.Source
}
if (-not $Python) {
  $resolved = Get-Command python -ErrorAction SilentlyContinue
  if (-not $resolved) { throw "python is not on PATH; pass -Python <path>." }
  $Python = $resolved.Source
}

$logPath = Join-Path $RepoRoot "tmp\live-trading-trader.log"
$lockPath = Join-Path $RepoRoot "tmp\live-trading-trader.lock"
$statePath = Join-Path $RepoRoot "tmp\live-trading-trader-state.json"
$journalPath = Join-Path $RepoRoot "tmp\live-trading-orders.log"
# The producer's own paths, used only when -ChainFeed asks for it. They stay the artifact's own defaults so the
# snapshot this loop reads is the same file the feed cadence writes and the dashboard publishes.
$feedOutPath = Join-Path $RepoRoot "data\live-trading.json"
$feedLogPath = Join-Path $RepoRoot "tmp\live-trading-feed.log"
$feedLockPath = Join-Path $RepoRoot "tmp\live-trading-feed.lock"
$wrapperPath = Join-Path $RepoRoot "tmp\live-trading-trader-run.cmd"
$terminalArgument = ""
if ($Terminal -and (Test-Path -LiteralPath $Terminal)) {
  $terminalArgument = " --terminal `"$Terminal`""
} else {
  Write-Output "Terminal path '$Terminal' is absent; the order tool's own discovery will be used."
}
# Written only when the caller named a tree, so a host that runs the publisher and the trader in one checkout keeps
# the loop's own default and nothing here can quietly point it at a tree that is not the served one.
$publishedArgument = ""
if ($Published) {
  $publishedResolved = Resolve-Path -LiteralPath $Published -ErrorAction SilentlyContinue
  if (-not $publishedResolved) { throw "Not found: $Published (the published tree the trader reads)." }
  $publishedArgument = " --published `"$($publishedResolved.Path)`""
}

# The one flag that turns a reading into a placing, written only when it was asked for. Without it the loop
# still reads everything and writes down the ticket it would have left - and sends nothing.
$armArgument = ""
if ($Arm) { $armArgument = " --confirm-live" }

# The lane the task carries. A loop that was not told its lane cannot claim a close request, because every ask
# now names the account it was asked on; so the id is resolved here, from the lanes file's own root for this
# checkout, and a registration that cannot resolve exactly one lane stops rather than registering a loop that
# would refuse every ask.
$laneId = $Lane.Trim()
if (-not $laneId) {
  $lanesConfig = Join-Path $RepoRoot "config\live-trading-lanes.json"
  if (-not (Test-Path -LiteralPath $lanesConfig)) {
    throw "Not found: $lanesConfig. Pass -Lane <id> if this checkout has no lanes file."
  }
  try {
    $lanes = (Get-Content -LiteralPath $lanesConfig -Raw | ConvertFrom-Json).lanes
  } catch {
    throw "The lanes file $lanesConfig could not be read: $($_.Exception.Message)"
  }
  $resolvedRoot = (Resolve-Path -LiteralPath $RepoRoot).Path.TrimEnd('\')
  $matches = @($lanes | Where-Object {
    $candidate = Join-Path $RepoRoot ($_.root)
    $resolved = Resolve-Path -LiteralPath $candidate -ErrorAction SilentlyContinue
    $resolved -and $resolved.Path.TrimEnd('\') -eq $resolvedRoot
  })
  if ($matches.Count -eq 1) {
    $laneId = [string]$matches[0].id
  } elseif ($matches.Count -eq 0) {
    throw "No lane in $lanesConfig has this checkout ($resolvedRoot) as its root. Pass -Lane <id> explicitly."
  } else {
    throw ("More than one lane in $lanesConfig has this checkout as its root (" +
      (($matches | ForEach-Object { $_.id }) -join ", ") + "). Pass -Lane <id> explicitly.")
  }
}
if (-not $laneId) { throw "The lane id resolved to nothing; pass -Lane <id>." }
$laneArgument = " --lane `"$laneId`" "

# The lane's own row, and the command line held to it. The wrapper writes a flag only when a registration asks for
# one - that is what keeps lane 1's command line byte-identical to before the second account existed - so a task
# registered for ftmo-2 without -Magic would carry no --magic at all and the loop would keep lane 1's number while
# the operator believed otherwise. The registration therefore refuses instead of registering: it computes the
# numbers the wrapper will actually carry, compares them with the lane's row in the lanes file, and names the flag
# that is missing. Nothing here rewrites the row or fills a default in: a task is either registered as the file
# states the lane, or it is not registered.
$lanesConfigPath = Join-Path $RepoRoot "config\live-trading-lanes.json"
$laneRecord = $null
if (Test-Path -LiteralPath $lanesConfigPath) {
  try {
    $lanesDocument = (Get-Content -LiteralPath $lanesConfigPath -Raw | ConvertFrom-Json)
  } catch {
    throw "The lanes file $lanesConfigPath could not be read: $($_.Exception.Message)"
  }
  $laneRecord = @($lanesDocument.lanes | Where-Object { $_ -and $_.id -eq $laneId }) | Select-Object -First 1
}
if (-not $laneRecord) {
  throw ("No lane named '$laneId' in $lanesConfigPath. A registration is checked against that file, so a lane it " +
    "does not carry is not registered.")
}
$declaredMagic = 0
if ($null -ne $laneRecord.magic) { $declaredMagic = [int]$laneRecord.magic }
$effectiveMagic = if ($Magic -gt 0) { $Magic } else { $lane1DefaultMagic }
if ($declaredMagic -gt 0 -and $effectiveMagic -ne $declaredMagic) {
  throw ("Lane $laneId carries magic $declaredMagic in $lanesConfigPath, but this registration would write " +
    "$effectiveMagic. Pass -Magic $declaredMagic -ExpectIdentity <path>, or register the lane that number belongs " +
    "to. Nothing is registered.")
}
if ($laneRecord.expect_identity) {
  $declaredIdentity = [string]$laneRecord.expect_identity
  if (-not $ExpectIdentity) {
    throw ("Lane $laneId declares an identity file ($declaredIdentity) in $lanesConfigPath, so this registration " +
      "must pass -ExpectIdentity naming the private file its terminal has to match. Nothing is registered.")
  }
}
$declaredGrid = ""
if ($laneRecord.strategy -and $laneRecord.strategy.grid) { $declaredGrid = [string]$laneRecord.strategy.grid }
$effectiveGrid = if ($Grid) { $Grid } else { "full" }
if ($declaredGrid -and $effectiveGrid -ne $declaredGrid) {
  throw ("Lane $laneId trades the $declaredGrid grid in $lanesConfigPath, but this registration would write " +
    "$effectiveGrid. Pass -Grid $declaredGrid. Nothing is registered.")
}
$declaredR = 0
if ($laneRecord.strategy -and $null -ne $laneRecord.strategy.r_multiple) { $declaredR = [int]$laneRecord.strategy.r_multiple }
$effectiveR = if ($RMultiple -gt 0) { $RMultiple } else { $lane1DefaultRMultiple }
if ($declaredR -gt 0 -and $effectiveR -ne $declaredR) {
  throw ("Lane $laneId trades $declaredR to one in $lanesConfigPath, but this registration would write " +
    "$effectiveR. Pass -RMultiple $declaredR. Nothing is registered.")
}
# The rule itself, not only its numbers: the blind lane reads no Layer 1 call, and a registration that leaves the
# flag off would put a called rule's command line on the account the file says trades blind.
$declaredBlind = ($laneRecord.strategy -and $laneRecord.strategy.blind -eq $true)
if ($declaredBlind -and -not $Blind) {
  throw ("Lane $laneId trades the blind rule in $lanesConfigPath (strategy.blind), but this registration would " +
    "write a command line that reads a Layer 1 call. Pass -Blind. Nothing is registered.")
}
if (-not $declaredBlind -and $Blind) {
  throw ("Lane $laneId trades a rule built on the Layer 1 call in $lanesConfigPath, and -Blind reads no call at " +
    "all. Register the lane whose row carries strategy.blind. Nothing is registered.")
}
# The put-back gate, checked the same way round as the grid and the blind flag. The owner's ruling of 2026-12-05 (R1)
# is that FTMO 1 is the reference model and FTMO 2 enters and re-enters on the same rule: "there must be no separate
# crossing-after-exit restriction and no different sequence window on lane 2". So a lane whose row states a gate is
# registered with that gate and no other, and the row is where the parity lives: a lane whose wrapper lost the flag,
# or was given a different one, is a lane entering on a different rule, and this is the check that says so before the
# task is written rather than after a fill.
$declaredReentry = ""
if ($laneRecord.strategy -and $laneRecord.strategy.reentry) { $declaredReentry = [string]$laneRecord.strategy.reentry }
if ($declaredReentry -and $declaredReentry -notin @("sequence", "crossing", "level")) {
  throw ("Lane $laneId states strategy.reentry '$declaredReentry' in $lanesConfigPath. The gates this file knows are " +
    "'sequence', 'crossing' and 'level'. Nothing is registered.")
}
$effectiveReentry = if ($ReentrySequence) { "sequence" } elseif ($ReentryCrossing) { "crossing" } else { "level" }
if ($declaredReentry -and $effectiveReentry -ne $declaredReentry) {
  $reentryFlag = switch ($declaredReentry) {
    "sequence" { "-ReentrySequence" }
    "crossing" { "-ReentryCrossing" }
    default { "neither -ReentrySequence nor -ReentryCrossing" }
  }
  throw ("Lane $laneId's put-back gate is '$declaredReentry' in $lanesConfigPath, but this registration would write " +
    "'$effectiveReentry'. Pass $reentryFlag. Nothing is registered.")
}

# The loop refuses these pairs itself, with a usage error at the first tick; refusing them here means a lane is never
# left with a command line it cannot run. --blind re-arms a level on the three-leg deviation by itself, so a second
# gate would be a second reading of the same bars, and the two crossing gates open their windows differently.
if ($ReentrySequence -and $ReentryCrossing) {
  throw "-ReentrySequence and -ReentryCrossing open the put-back window differently (the session, or the previous exit); pass one. Nothing is registered."
}
if ($ReentrySequence -and $Blind) {
  throw "-Blind already re-arms a level on the three-leg deviation after every exit, so -ReentrySequence states a second gate for the same read. Nothing is registered."
}

# What a level does to its pair once the market has left it, checked the same way round as the grid and the gate:
# the owner's instruction of 2026-12-08 gives each called lane its own answer, and a lane registered with the other
# one would either keep the reservation the instruction removed or replace a set-up the reference model keeps.
$declaredStanding = ""
if ($laneRecord.strategy -and $laneRecord.strategy.standing) { $declaredStanding = [string]$laneRecord.strategy.standing }
if ($declaredStanding -and $declaredStanding -notin @("held", "bounded")) {
  throw ("Lane $laneId states strategy.standing '$declaredStanding' in $lanesConfigPath. The values this file knows " +
    "are 'held' and 'bounded'. Nothing is registered.")
}
$effectiveStanding = if ($Standing) { $Standing } else { "held" }
if ($Standing -and $Standing -notin @("held", "bounded")) {
  throw "-Standing must be 'held' or 'bounded'. Nothing is registered."
}
if ($declaredStanding -and $effectiveStanding -ne $declaredStanding) {
  throw ("Lane $laneId's level rule is '$declaredStanding' in $lanesConfigPath, but this registration would write " +
    "'$effectiveStanding'. Pass -Standing $declaredStanding. Nothing is registered.")
}
if ($Blind -and $Standing) {
  throw "-Blind re-selects its own two lines after every exit and prices nothing at a retained level, so -Standing states a rule this lane does not read. Nothing is registered."
}


# The hidden launcher takes the command to run as one argument, and Task Scheduler doubles every quote inside
# an argument it stores, so the command the task passes is quote-free - `cmd.exe /c <wrapper>` - and every
# quote lives inside the wrapper, where cmd.exe's own rules apply.
function Write-Wrapper($path, $lines) {
  $directory = Split-Path -Parent $path
  New-Item -ItemType Directory -Force -Path $directory | Out-Null
  Set-Content -LiteralPath $path -Value $lines -Encoding ascii
  return $path
}

function Get-WrapperLines($extraFlags, $paths = $null) {
  # Where this wrapper writes. The live registration passes nothing and gets the production files below; the
  # self test passes its own directory, so a launcher test cannot spend the signal bar or the state the live
  # loop is about to read.
  if (-not $paths) {
    $paths = @{
      state = $statePath
      log = $logPath
      lock = $lockPath
      journal = $journalPath
    }
  }
  # The rule's entry carries no expiry, and the hold that decides how many pairs may be working at once is the
  # rule's own one ticket per pair, so both flags are written into the task only when a registration asked for one
  # deliberately: 0 means the rule's own answer in each case, and the loop removes a limit whose reason has gone
  # instead of letting one run out or holding a second pair's ticket back.
  $expireArgument = ""
  if ($ExpireMinutes -gt 0) { $expireArgument = "--expire-minutes $ExpireMinutes " }
  $maxOpenArgument = ""
  if ($MaxOpen -gt 0) { $maxOpenArgument = "--max-open $MaxOpen " }
  # The daily count's cap, always written: 0 becomes the word `unlimited`, so a re-registration cannot leave the old
  # four behind and a reader of the task sees the no-cap decision rather than inferring it from a missing flag.
  $maxPerDayValue = if ($MaxPerDay -gt 0) { "$MaxPerDay" } else { "unlimited" }
  # The lane's own rule and account, written only when a registration asks for them: lane 1 passes nothing and its
  # command line is byte-identical to before the second account existed.
  $laneStyleArgument = ""
  if ($Grid) {
    if ($Grid -notin @("full", "half")) { throw "-Grid must be 'full' or 'half'." }
    if ($Grid -ne "full") { $laneStyleArgument += "--grid $Grid " }
  }
  if ($RMultiple -gt 0 -and $RMultiple -ne $lane1DefaultRMultiple) { $laneStyleArgument += "--r-multiple $RMultiple " }
  if ($Magic -gt 0 -and $Magic -ne $lane1DefaultMagic) { $laneStyleArgument += "--magic $Magic " }
  if ($ExpectIdentity) {
    if (-not (Test-Path -LiteralPath $ExpectIdentity)) {
      throw "Not found: $ExpectIdentity. The identity file must exist before a task is registered to check it."
    }
    $laneStyleArgument += "--expect-identity `"$ExpectIdentity`" "
  }
  if ($PauseEntries) { $laneStyleArgument += "--pause-entries " }
  if ($ReentryCrossing) { $laneStyleArgument += "--reentry-crossing " }
  if ($ReentrySequence) { $laneStyleArgument += "--reentry-sequence " }
  # The level rule, written only when a registration asks for the one that is not the loop's default: lane 1 and the
  # blind lane pass nothing, and their command lines stay exactly as they were.
  if ($Standing -and $Standing -ne "held") { $laneStyleArgument += "--standing $Standing " }
  if ($Blind) { $laneStyleArgument += "--blind " }
  $command = "`"$Node`" `"$runner`" --once $extraFlags --quiet --python `"$Python`" " +
    "--state `"$($paths.state)`" --log `"$($paths.log)`" --lock `"$($paths.lock)`" --journal `"$($paths.journal)`" " +
    "${laneArgument}${laneStyleArgument}${expireArgument}${maxOpenArgument}--max-per-day $maxPerDayValue$terminalArgument$publishedArgument"
  $lines = @(
    "@echo off",
    "rem Generated by scripts/register-live-trading-trader-task.ps1. Machine specific; rewritten at each registration.",
    "rem The quotes belong here on purpose: the command line the task passes must not contain any.",
    "cd /d `"$RepoRoot`""
  )
  if ($ChainFeed) {
    # The snapshot first, in this same process tree, and the loop only if it succeeded: a producer that could not
    # write a fresh snapshot leaves the loop reading an older one, so the run stops and the scheduler reports it
    # rather than trading on what the last good run saw. `--align` sits here, so the run starts at the bar close
    # plus -FeedSettleSeconds, the 90 seconds the rule states.
    $lines += "`"$Node`" `"$feedRunner`" --once --align --interval-seconds $FeedIntervalSeconds --settle-seconds $FeedSettleSeconds --quiet --python `"$Python`" " +
      "--out `"$feedOutPath`" --log `"$feedLogPath`" --lock `"$feedLockPath`"$terminalArgument"
    $lines += "if errorlevel 1 exit /b %ERRORLEVEL%"
  }
  $lines += $command
  $lines += "exit /b %ERRORLEVEL%"
  return $lines
}

# The one place the hidden-launcher hop is spelled out, so the task and the self test cannot drift apart.
function Get-LauncherPair($wrapper) {
  if (Test-Path -LiteralPath $HiddenRunner) {
    return "wscript.exe", "`"$HiddenRunner`" `"cmd.exe /c $wrapper`""
  }
  Write-Output "Hidden runner '$HiddenRunner' is absent; cmd.exe will be started directly and its window may flash."
  return "cmd.exe", "/c $wrapper"
}

# Fingerprints of the two things a read-only run must leave alone: the wrapper the scheduler runs, and the
# task definition the scheduler holds. They are read, never written, and -Test compares them before and after
# its run so "nothing changed" is a checked fact rather than a claim in a comment.
function Get-FileSha256($path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLower()
}

function Get-TextSha256($text) {
  if ($null -eq $text) { return $null }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes([string]$text)
    return ([System.BitConverter]::ToString($sha.ComputeHash($bytes)) -replace "-", "").ToLower()
  } finally {
    $sha.Dispose()
  }
}

function Get-ProductionFingerprint {
  $taskXml = $null
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    $taskXml = Export-ScheduledTask -TaskName $TaskName
  }
  return @{
    wrapper_sha256 = Get-FileSha256 $wrapperPath
    task_sha256 = Get-TextSha256 $taskXml
  }
}

# --align is the point of the task, and the settle window is later here than the feed's own twenty seconds:
# the producer samples the bar close first, publishes it, and this loop then reads what it wrote. In the chained
# shape the producer does that aligning itself at -FeedSettleSeconds, so the loop starts the moment the snapshot
# has been written and is not asked to wait for the following bar.
$alignArgument = if ($ChainFeed) { $armArgument } else { "--align --settle-seconds 90$armArgument" }
if ($wrapperPath -match " ") {
  throw "The wrapper path '$wrapperPath' contains a space, which the hidden launcher cannot be handed without " +
    "quoting it and reintroducing the doubled-quote fault. Move the repository to a path without spaces."
}
# The live wrapper is written only on the path that registers the task, at the bottom of this file. -Show and
# -Test are read-only: an earlier build wrote it here, above the -Show branch, so inspecting the task rewrote
# the wrapper the scheduler runs. On 2026-10-24 that is how this PC's production loop silently lost
# --confirm-live, --max-open 1 and --expire-minutes 30 while the task name and log line looked unchanged.
$launcher, $launcherArguments = Get-LauncherPair $wrapperPath
$innerCommand = "cmd.exe /c $wrapperPath"

$terminalLabel = "<terminal discovery>"
if ($terminalArgument) { $terminalLabel = $Terminal }

# One line per fact, as text: a reader pastes this output into the handoff, and an object dump is not a fact.
function Write-Plan($dictionary) {
  foreach ($key in $dictionary.Keys) {
    $value = $dictionary[$key]
    if ($value -is [bool]) { $value = ([string]$value).ToLower() }
    Write-Output ("{0,-18} = {1}" -f $key, ([string]$value))
  }
}

# What the live wrapper carries now, so -Show answers the question a reader actually has: is the task that runs
# every five minutes armed, and with which caps? Read-only, like the rest of -Show.
$liveWrapperArmed = "no wrapper yet"
if (Test-Path -LiteralPath $wrapperPath) {
  $liveWrapperArmed = ([bool]((Get-Content -LiteralPath $wrapperPath -Raw) -match '--confirm-live')).ToString().ToLower()
}

$plan = [ordered]@{
  task_name          = $TaskName
  interval_minutes   = $IntervalMinutes
  repo_root          = $RepoRoot
  lane               = $laneId
  log                = $logPath
  lock               = $lockPath
  state              = $statePath
  journal            = $journalPath
  node               = $Node
  python             = $Python
  terminal           = $terminalLabel
  published          = $(if ($publishedArgument) { $publishedArgument.Trim() } else { "the loop's own default (<canonical root>/.local/live-trading-feed-publish)" })
  launcher           = $launcher
  inner_command      = $innerCommand
  wrapper            = $wrapperPath
  live_wrapper_armed = $liveWrapperArmed
  order_path         = "tools/mt5-bridge/live-trading-order.py, one pending limit per confirmed row"
  armed              = [bool]$Arm
  run_level          = $(if ($Elevated) { "Highest (asked for with -Elevated: the private identity file admits Administrators and SYSTEM only)" } else { "the engine's default for the interactive user (no -Elevated)" })
  chain_feed         = [bool]$ChainFeed
  feed_snapshot      = $(if ($ChainFeed) { $feedOutPath } else { "separate task (not chained)" })
  feed_log           = $(if ($ChainFeed) { $feedLogPath } else { "separate task (not chained)" })
  feed_settle_seconds = $(if ($ChainFeed) { $FeedSettleSeconds } else { "separate task (not chained)" })
  expire_minutes     = $(if ($ExpireMinutes -gt 0) { $ExpireMinutes } else { "none (the entry stands until its reason is gone)" })
  max_open           = $(if ($MaxOpen -gt 0) { $MaxOpen } else { "none (the rule's own one ticket per pair)" })
  max_per_day        = $(if ($MaxPerDay -gt 0) { $MaxPerDay } else { "unlimited (no strategy cap, owner 2026-11-14)" })
  rule               = $(if ($Blind) { "blind: two watched lines, no Layer 1 call" } else { "Layer 1 call" })
  put_back_gate      = $(if ($ReentrySequence) { "sequence: the level held, a close left it and a later close reclaimed it, all in one session, read from the completed candles at that moment" } elseif ($ReentryCrossing) { "crossing: the newest two completed candles straddle the level since the previous attempt ended" } elseif ($laneRecord.strategy -and $laneRecord.strategy.reentry) { "lane file says $($laneRecord.strategy.reentry)" } else { "the level is put back whatever the candles are doing" })
  level_rule         = $(if ($effectiveStanding -eq "bounded") { "bounded: a confirmed set-up inside one full spacing of the main line nearest the 05:00 London opening price takes a pair whose level the market has left (owner 2026-12-08)" } else { "held: the level the standing trade was triggered at keeps the pair until an ending ends it (owner 2026-12-08, the reference model)" })
}

if ($Show) {
  # Read-only, and it says so with numbers: the fingerprints of the wrapper and the task definition are what a
  # reader compares against a run made later, or against the same two values on the host after a migration.
  $productionFingerprint = Get-ProductionFingerprint
  $plan["wrapper_sha256"] = $productionFingerprint.wrapper_sha256
  $plan["task_sha256"] = $productionFingerprint.task_sha256
  # The two command lines this registration would write, spelled out rather than described. `Get-WrapperLines`
  # builds text and writes nothing, so showing them keeps -Show read-only - and a reader (or a test) can check
  # what the task will actually carry without registering it and without opening the wrapper's old copy.
  $plannedLines = @(Get-WrapperLines "")
  $plan["loop_command"] = @($plannedLines | Where-Object { $_ -like "*run-live-trading-trader.js*" })[0]
  $plan["feed_command"] = @($plannedLines | Where-Object { $_ -like "*run-live-trading-feed.js*" })[0]
  Write-Plan $plan
  return
}

# -Test proves the launcher, not the cadence: a throwaway task with the same action and runtime, a wrapper
# without --align so the run happens within seconds, and its own log watched for a new line. Two things it must
# never do. It must never carry --confirm-live, whatever the registration being tested will carry: a self test
# that can place a ticket is not a test, and `-Arm -Test` used to pass the arming flag straight into the wrapper
# it ran. And it must never write the production state, journal, log or lock: a run against the live state
# records the signal bar it read as spent, which can stop the very trade the loop was about to place. It
# therefore runs unarmed against files under tmp\live-trading-selftest, and the production wrapper and task
# definition are fingerprinted before and after the run; a change to either one fails the test instead of
# passing quietly.
if ($Test) {
  $selfTestName = "$TaskName-Selftest"
  $selfTestDir = Join-Path $RepoRoot "tmp\live-trading-selftest"
  New-Item -ItemType Directory -Force -Path $selfTestDir | Out-Null
  $selfTestWrapper = Join-Path $selfTestDir "live-trading-trader-selftest.cmd"
  $selfTestPaths = @{
    state = Join-Path $selfTestDir "live-trading-trader-state.json"
    log = Join-Path $selfTestDir "live-trading-trader.log"
    lock = Join-Path $selfTestDir "live-trading-trader.lock"
    journal = Join-Path $selfTestDir "live-trading-orders.log"
  }
  $productionBefore = Get-ProductionFingerprint
  Write-Wrapper $selfTestWrapper (Get-WrapperLines "" $selfTestPaths) | Out-Null
  $selfTestLauncher, $selfTestArguments = Get-LauncherPair $selfTestWrapper
  $selfTestAction = New-ScheduledTaskAction -Execute $selfTestLauncher -Argument $selfTestArguments
  $selfTestTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddSeconds(10)
  $selfTestSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
  if (Get-ScheduledTask -TaskName $selfTestName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $selfTestName -Confirm:$false
  }
  $before = if (Test-Path -LiteralPath $selfTestPaths.log) { @(Get-Content -LiteralPath $selfTestPaths.log).Count } else { 0 }
  Register-ScheduledTask -TaskName $selfTestName -Action $selfTestAction -Trigger $selfTestTrigger `
    -Settings $selfTestSettings -Description "Temporary launcher self test for the Live Trading trader loop." | Out-Null
  Start-ScheduledTask -TaskName $selfTestName

  $deadline = (Get-Date).AddSeconds(60)
  $after = $before
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $after = if (Test-Path -LiteralPath $selfTestPaths.log) { @(Get-Content -LiteralPath $selfTestPaths.log).Count } else { 0 }
    if ($after -gt $before) { break }
  }
  $selfTestInfo = Get-ScheduledTaskInfo -TaskName $selfTestName
  $lastLine = if ($after -gt $before) { Get-Content -LiteralPath $selfTestPaths.log -Tail 1 } else { "" }
  Unregister-ScheduledTask -TaskName $selfTestName -Confirm:$false

  $verdict = "the launcher never reached the loop"
  if ($lastLine -like '*"status":"placed"*') { $verdict = "the launcher ran the loop and a ticket was placed - it should not have been able to" }
  elseif ($lastLine -like '*"status":"nothing_to_place"*') { $verdict = "the launcher ran the loop, which found nothing confirmed" }
  elseif ($lastLine -like '*"status":"planned"*') { $verdict = "the launcher ran the loop unarmed, which placed nothing" }
  elseif ($after -gt $before) { $verdict = "the launcher ran the loop, which reported: $lastLine" }

  $productionAfter = Get-ProductionFingerprint
  $wrapperUnchanged = $productionBefore.wrapper_sha256 -eq $productionAfter.wrapper_sha256
  $taskUnchanged = $productionBefore.task_sha256 -eq $productionAfter.task_sha256
  Write-Output "self_test_task      = $selfTestName"
  Write-Output "self_test_command   = cmd.exe /c $selfTestWrapper"
  Write-Output "self_test_armed     = false (a self test never passes --confirm-live)"
  if ($Arm) { Write-Output "self_test_note      = -Arm was passed and was not used: a launcher test places nothing" }
  Write-Output "self_test_files     = $selfTestDir"
  Write-Output "self_test_result    = $($selfTestInfo.LastTaskResult)"
  Write-Output ( "self_test_log_lines = {0} before, {1} after" -f $before, $after )
  Write-Output "self_test_verdict   = $verdict"
  Write-Output "self_test_production_unchanged = $($wrapperUnchanged -and $taskUnchanged)"
  if (-not $wrapperUnchanged) { throw "The self test changed the live wrapper $wrapperPath; it must not." }
  if (-not $taskUnchanged) { throw "The self test changed the definition of task $TaskName; it must not." }
  return
}

# The one place the live wrapper is written, reached only when this run is really registering the task. A copy of
# what it held is kept first, so the flags a previous registration carried are readable and restorable rather than
# a sentence in a log saying the loop used to be armed.
if (Test-Path -LiteralPath $wrapperPath) {
  $backupPath = "$wrapperPath.bak-" + (Get-Date).ToString("yyyyMMddHHmmss")
  Copy-Item -LiteralPath $wrapperPath -Destination $backupPath -Force
  Write-Output "previous_wrapper   = $backupPath"
}
Write-Wrapper $wrapperPath (Get-WrapperLines $alignArgument) | Out-Null

$action = New-ScheduledTaskAction -Execute $launcher -Argument $launcherArguments
# An interval with no duration is an indefinite repetition on this engine, which is what a cadence wants. A
# bounded duration would silently stop the loop when it expired.
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddSeconds(20) `
  -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)
# StartWhenAvailable picks the run back up after a reboot or a sleep, and IgnoreNew keeps a still-aligning run
# and the next repetition from reading the terminal together. The ten-minute limit covers the align wait.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
# An empty splat leaves the principal exactly as the engine would register it, which is what every lane before this
# switch was registered with. -Elevated names the same interactive user at `Highest`, so the task's token is a member
# of the Administrators group rather than the deny-only filtered copy of it, and the order tool can read the private
# identity file it has to check before any send. The account is taken from the token this registration runs under and
# resolved to its SID before anything is touched: on 2026-11-15 a registration from an SSH session built the id from
# USERDOMAIN/USERNAME, those were empty there, and the engine unregistered the old task and then refused
# `No mapping between account names and security IDs was done` - a lane with no trader for as long as nobody looked.
$principalArgument = @{}
if ($Elevated) {
  $elevatedUser = $null
  try { $elevatedUser = ([System.Security.Principal.WindowsIdentity]::GetCurrent()).Name } catch { $elevatedUser = $null }
  if (-not $elevatedUser) { $elevatedUser = "$env:COMPUTERNAME\$env:USERNAME" }
  if (-not $elevatedUser -or $elevatedUser -notmatch "\\") {
    throw "This registration cannot name the account it would run as (got '$elevatedUser'); nothing is registered."
  }
  try {
    $null = (New-Object System.Security.Principal.NTAccount($elevatedUser)).Translate([System.Security.Principal.SecurityIdentifier])
  } catch {
    throw "The account '$elevatedUser' does not resolve to a security id ($($_.Exception.Message)); nothing is registered and the existing task, if any, is untouched."
  }
  $principalArgument = @{
    Principal = New-ScheduledTaskPrincipal -UserId $elevatedUser -LogonType Interactive -RunLevel Highest
  }
}
$ruleSourceWords = if ($Blind) { "the published ladder" } else { "the published calls and ladder" }
$dayCapWords = if ($MaxPerDay -gt 0) { "a cap of $MaxPerDay trades a day" } else { "no daily entry cap" }
$description = "Live Trading trader loop: one run per M5 bar, reading $ruleSourceWords and " +
  "placing the ticket a confirmed row states through tools/mt5-bridge/live-trading-order.py at the symbol " +
  "minimum, once per signal bar and one working ticket per pair, with $dayCapWords. " +
  $(if ($Arm) { "Armed: --confirm-live is passed, so a confirmed row is placed." } else { "Unarmed: it reads and records and places nothing." })

# Replace any earlier registration cleanly: -Force over a task whose run is still in flight left the scheduler
# reporting the task as running and quietly refusing every repetition, which reads as a cadence that stopped.
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
  if ($existing.State -eq "Running") { Stop-ScheduledTask -TaskName $TaskName }
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description $description @principalArgument | Out-Null

$task = Get-ScheduledTask -TaskName $TaskName
$plan["task_state"] = $task.State
$plan["task_principal"] = "$($task.Principal.UserId) / $($task.Principal.LogonType) / $($task.Principal.RunLevel)"
$plan["registered_at"] = (Get-Date).ToString("o")

if (-not $NoStart) {
  Start-ScheduledTask -TaskName $TaskName
  Start-Sleep -Seconds 8
  $info = Get-ScheduledTaskInfo -TaskName $TaskName
  $plan["last_run_time"] = $info.LastRunTime.ToString("o")
  $plan["last_task_result"] = $info.LastTaskResult
  $plan["next_run_time"] = $info.NextRunTime.ToString("o")
  $plan["task_result_note"] = "267009 = still aligning; 2147946720 (0x800710E0) = refused because the previous run is still aligning"
  if (Test-Path -LiteralPath $logPath) {
    $plan["last_log_line"] = (Get-Content -LiteralPath $logPath -Tail 1)
  }
}

Write-Plan $plan
