// The one automatic order path in the Live Trading lane: one run that asks the L2L rule for every pair the
// feed publishes and places the ticket a confirmed row states, at the instrument's own minimum size.
//
//   node scripts/run-live-trading-trader.js --once                  plan only: print what it would place
//   node scripts/run-live-trading-trader.js --once --confirm-live   arm one run and place what is confirmed
//   node scripts/run-live-trading-trader.js --loop --align --confirm-live
//
// The rule is lib/l2l_strategy.js - the same module the published page loads - so the row a reader can see
// and the ticket this loop places come out of one piece of arithmetic. Nothing in this file names an order
// function: it spawns tools/mt5-bridge/live-trading-order.py, the only file in the repository that can send,
// once per confirmed row, and it reads the account back through that same tool's read-only `status` action
// before it decides anything. `tests/live_trading_order_tool.test.js` holds that boundary.
//
// What it reads, and why each one is read there:
//
//   the marked ladder   <published>/data/l2l-levels.json, the bytes the published page serves, so a level
//                       the reader can see is a level this loop can trade from
//   the sealed calls    <published>/data/layer1.json, read exactly the way the page reads them: the
//                       priority call's direction, falling back to the 24h call's, and a call whose own
//                       window has closed is not a direction at all
//   the bars            this machine's own data/live-trading.json, the freshest snapshot that exists,
//                       written by the feed cadence seconds after each M5 close
//   the account's record  the same snapshot's `closed_trades`, which is the one artifact that says how a ticket
//                       this loop left ended: at its own take-profit or at its own stop. A limit that never filled
//                       has no row there, which is the same fact as a position that is still open.
//
// Four things stand between a confirmed row and a ticket, and each one refuses rather than warns:
//
//   1. --confirm-live. Without it the run reads everything, prints the ticket it would place and sends
//      nothing; the same word the tool itself gates on, so arming is one deliberate act in two places.
//   2. a fresh feed and a live terminal read. A stale snapshot or a terminal that cannot be read is no
//      snapshot of anything, so the run stops instead of trading on what it cannot see.
//   3. one ticket per pair, one per signal bar, and --max-per-day (default 4) trades a day. A signal bar
//      already taken on a pair is never taken twice, even after its ticket closes: the crossing that produced
//      it has been spent. A ticket put back at the level an existing trade was triggered on is not a fresh
//      crossing and does not spend that cap: it is the same trade put back rather than a second one. The hold
//      that decides how many pairs may be working at once is the rule's own one ticket per pair, which the user
//      restated on 2026-10-06: "each asset can have only one pending order running at a time". --max-open is a
//      hand cap over and above that rule when a run asks for one, not a cap across pairs (default: none).
//   4. the size is the tool's own default, the symbol's volume_min. This loop passes no --lots at all, so
//      the smallest trade the instrument accepts is what is placed, and growing it takes a hand edit in
//      the tool's own words rather than a number here.
//
// Before any of those gates is asked, each run reviews what this loop already has working. An L2L entry is a
// limit left at a marked line rather than a position, and the user ruled its lifetime on 2026-10-05: "the levels
// are permanent, they are activated when a deviation happens on the 5m in line with the Layer 1 call. They stay
// active even if a SL is hit, they ractivate when a 5m candle deviates again they are only deactivated if the TP
// is hit or the daily call direction changes." So the entry carries no expiry at all - `--expire-minutes` stays a
// deliberate hand-run cap on the tool and this loop passes none. He restated the same lifetime on 2026-10-06, as
// the two ways a working limit ends: "just when the conditions are set for an entry you set the limit and wait for
// it to be hit or invalidated either by price hitting the TP without it touching the limit or if the directioncal
// call changed during the day, if it did then exit the position." So the review below takes this loop's own limit
// and its own position back out on three readings:
//
//   the call has ended or turned   the call the entry was left for is not standing as its own side any more,
//                                 read through the module's own `sideForDirection` rather than restated here.
//   the target has been taken     the account's own record shows the trade closing at its take-profit, which is
//                                 a price the market only has to touch, so no candle in this snapshot states it.
//   the target has been reached   the market has reached the take-profit this entry was left for while the entry
//                                 is still working: a limit that has not filled with its own target behind the
//                                 market is waiting on a move that has already happened without it.
//
// All three are stated with the reading that decided them, and the removal goes through the tool's `cancel`, which
// removes only a pending order carrying this lane's own magic. A position this loop holds on a pair whose call has
// turned is exited rather than left waiting on a direction that is gone - the user's own instruction in the same
// sentence - through the tool's `close`, which reaches only this lane's own magic. A ticket removed in a run frees
// its slot in that same run, so the caps and the one-ticket-per-pair hold are judged on the account as it stands
// after the review.
//
// The same run reads the trade each pair already has on, and the user ruled that on the same day: "It should
// have re-entered at the same level it originally was triggered on until price crosses the next level. Until the
// next level as crossed the trigger level is the main entry level and you re-enter on that level until either the
// direction changes or TP is hit at which point you wait for the next day." So a pair with a standing trade is not
// read for a fresh crossing at all - the level that trade was triggered on is its entry level, and a stop-out is
// answered by putting the limit back at that same level with the same next-line target and one-fifth stop. The
// trade ends, and the level is not re-entered, on exactly two readings: the call it was left for changes, or the
// account's own record shows the ticket closing at its own take-profit. A line further out being passed is *not*
// one of them - the user ruled on 2026-10-05 that the levels are permanent and only deactivate on the take-profit
// or a change of direction - so a run past the level's target leaves the level standing, waiting for price to
// come back to it. Once a trade has ended, the rule's own crossing is what opens the next one, the way it always
// was.
//
// Two things were added to that reading, and both are the user's own instruction rather than a loosening of it:
//
//   the stop's two rungs        a position that has run to twice the risk it was placed with has its stop taken
//                               to breakeven - to the entry it was placed with, plus the floor below - and one
//                               that has run to three
//                               times that risk has the stop follow the market instead, kept the same distance
//                               behind the furthest price the trade has reached since it was placed as it was
//                               placed behind the entry: never behind the stop that already stands and never past
//                               the target. Those are the only amendments this
//                               file makes to an open position, both go through the tool's `modify`, and the
//                               numbers are read from the trade's own placement rather than from the stop the
//                               terminal now holds: the breakeven move is what overwrites that stop, so the risk
//                               the trade was placed with is the only number either rung can be measured from.
//                               Nothing else about the position changes - the target is carried through
//                               unchanged, the exit readings above are untouched, and a trade that never reaches
//                               two times its risk never sees its stop move at all.
//   the floor a breakeven stop has to clear
//                               the owner's instruction: a stop taken to breakeven has to leave the trade at
//                               least +0.25 in the account's currency after everything the exit costs. The level
//                               is read from the fill the terminal reports - not the price the entry was
//                               requested at - and is set that much past it in the trade's favour: past it by the
//                               round-trip commission the account's own closed trades state for the pair, the
//                               swap the position has already paid when it is negative, and the 0.25 itself,
//                               rounded away from the entry on the symbol's own point grid so the written level
//                               can only clear more than the floor and never less. No fixed execution allowance
//                               is added to it: the owner removed the 20-point one on 2026-12-05, and the
//                               tool's own deviation and the symbol's stop distance are execution settings
//                               rather than part of this number. A fee no closed trade states is refused rather
//                               than counted as nothing, because a floor built on a zero it never measured is
//                               the loss this reading exists to rule out. A stop already sitting at the entry is
//                               raised to that floor, the trail is floored by it so a step forward never gives
//                               the floor back, and the arithmetic is one function and one constant for every
//                               lane - lane 1, the half lane and the blind lane cannot drift apart.
//   --close-ticket <n>          a hand-run close of one ticket: this once, whatever the rule would say, and
//                               nothing else that run. The artifacts are not read and the rule is not asked,
//                               because the instruction is to be out of a named position rather than to judge it;
//                               the ticket still has to be an open position carrying this lane's own magic, and
//                               --confirm-live still gates the send.
//
// One line of JSON per run in tmp/live-trading-trader.log, one JSON line per send in the tool's own journal
// tmp/live-trading-orders.log, and what has already been placed in tmp/live-trading-trader-state.json, so
// the next run - or the next reader - can tell what this path has done without trusting this file.
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const strategy = require("../lib/l2l_strategy.js");
// The publisher owns two things this loop needs and must not restate: where the published checkout lives,
// and what "this snapshot is still fresh" means. Reading them from one place is what stops the loop and the
// page drifting on either.
const feedPublisher = require("./publish-live-trading-feed.js");
// The coverage plan the ladder is held to, and the writer that produces it. The loop plans the same extension in
// memory before it reads a single entry, so a lane judges its own snapshot's price against a ladder that reaches ten
// full lines either side of it - independently of when the publisher's cadence last ran. The tick writes no levels:
// the publisher remains the one writer.
const coverage = require("./ensure-l2l-coverage.js");
// The dashboard's own close request: the one document the page's Open positions table writes, and the rules
// that decide whether a row in it may be acted on at all. The loop reads the rules rather than restating
// them, so the file the page writes and the file this tick reads cannot drift apart.
const closeRequests = require("../lib/live_trading_close_request.js");

const REPO_ROOT = path.resolve(__dirname, "..");
// Which machine and checkout produced a run, so the page can tell the PC from the always-on host while both
// exist during a migration. It is evidence rather than configuration: a heartbeat that says "armed" and names
// this machine is the only way to know which host wrote it, because two hosts can run the same lane and each
// one's lock says nothing about the other. A computer name, the checkout's folder name and the platform are
// not credentials, and the absolute path is left out because it would name the operator's Windows profile.
const HOST_IDENTITY = Object.freeze({
  computer: (() => {
    try {
      return os.hostname() || null;
    } catch {
      return null;
    }
  })(),
  platform: process.platform,
  checkout: path.basename(REPO_ROOT)
});
// The code a heartbeat was written by, so a daily check reads the version off the record instead of asking
// somebody to open the host and look. It is this loop's own file rather than the checkout's HEAD, because the
// deployment is a one-file copy into a pinned checkout: on 2026-11-05 that checkout's HEAD was the 2026-11-02
// commit while the trader in it had been replaced by hand, so HEAD named neither the code that ran nor the code
// that was meant to.
//
// Two digests, because one of them cannot answer the question on its own. `git_blob` is the file as git hashes
// it, which is the value `git rev-parse origin/main:scripts/run-live-trading-trader.js` states from any checkout:
// that is the version, and it is the same number on every machine, because git normalises the line endings of a
// tracked file to the ones the repository stores. `sha256` is the bytes this process actually read off the disk,
// which is what "the file that ran" means, and it is not the same number everywhere: a checkout that converts
// line endings holds CRLF where the blob holds LF, so this PC's file and the host's file can be the same version
// and still digest differently. A reader comparing machines uses the blob; a reader asking what sat on this disk
// uses the sha256. Both are read once per process, because what a run may report is the code it loaded rather
// than whatever was copied over the file after it started. `checkout_head` is carried beside them only as the
// checkout's own label, and is null where git cannot be run, which is not an error.
const CODE_SCRIPT_RELATIVE = "scripts/run-live-trading-trader.js";
function codeIdentity({ scriptPath = __filename, repoRoot = REPO_ROOT, exec = spawnSync } = {}) {
  let sha256 = null;
  try {
    sha256 = crypto.createHash("sha256").update(fs.readFileSync(scriptPath)).digest("hex");
  } catch {
    sha256 = null;
  }
  const blob = feedPublisher.git(["-C", repoRoot, "hash-object", scriptPath], { exec });
  const head = feedPublisher.git(["-C", repoRoot, "rev-parse", "--short", "HEAD"], { exec });
  return {
    script: CODE_SCRIPT_RELATIVE,
    sha256,
    git_blob: blob.ok && /^[0-9a-f]{40,64}$/.test(blob.stdout) ? blob.stdout : null,
    checkout_head: head.ok && head.stdout ? head.stdout : null
  };
}
// Read once, at load, and not at the first heartbeat: a run that waits out the settle window would otherwise name
// whatever was copied over the file while it waited. That is not a hypothetical - on 2026-11-05 a tick started at
// 21:40:01, the file was replaced at 21:40:06, and a lazy read at 21:41:30 named the newer file while the older
// code was the code that ran. The block exists to say what ran, so it is taken at the moment the module loads.
const CODE_IDENTITY = Object.freeze(codeIdentity());
const ORDER_TOOL_RELATIVE = "tools/mt5-bridge/live-trading-order.py";
// The calls and the ladder come from the published checkout - the bytes the published page serves - and that
// path is resolved by the feed publisher's own helper, so one checkout is read by both.
const CALLS_RELATIVE = "data/layer1.json";
const LEVELS_RELATIVE = "data/l2l-levels.json";
// The bars and the account read come from this machine's own snapshot: the cadence rewrites it seconds
// after each bar close, which is fresher than anything published.
const FEED_RELATIVE = "data/live-trading.json";
const DEFAULT_LOG = "tmp/live-trading-trader.log";
const DEFAULT_LOCK = "tmp/live-trading-trader.lock";
const DEFAULT_STATE = "tmp/live-trading-trader-state.json";
const DEFAULT_JOURNAL = "tmp/live-trading-orders.log";
// The one small document this loop writes for the page: which lane it is, whether it is armed, when it last
// ran and what it did. The snapshot says what the account holds; this says whether a loop is alive behind it,
// so an account with a fresh snapshot and no heartbeat is a feed that is running without a trader. It lives in
// tmp/ with every other local record, and the lanes publisher carries it to the page beside that lane's
// snapshot. It holds no credential and no full login: the masked login the page already shows, or nothing.
const DEFAULT_STATUS_OUT = "tmp/live-trading-trader-status.json";
const STATUS_SCHEMA_VERSION = "live-trading-trader-status-v1";
// Where the dashboard's close requests are read from in the published tree, and the branch they are read out
// of. The page commits the file to the published branch, so the loop asks the remote for it on each tick
// rather than waiting for the publish checkout to be refreshed under it: the ask is a hand act, and half an
// hour of publisher cadence is not a reasonable wait for one. The branch is fetched into FETCH_HEAD only, so
// the read moves no branch and no working tree the publisher is using.
const DEFAULT_CLOSE_REQUESTS = closeRequests.DEFAULT_REQUEST_PATH;
// M5: the timeframe the rule confirms on, and the cadence this loop aligns to.
const BAR_SECONDS = 300;
const DEFAULT_INTERVAL_SECONDS = BAR_SECONDS;
// Later than the feed runner's own 20 seconds on purpose: the producer samples the bar close first and this
// loop reads the snapshot it wrote, rather than racing it for the same second.
const DEFAULT_SETTLE_SECONDS = 90;
// An entry this loop leaves is a limit at a marked line, and the rule states no lifetime for it: the user
// ruled that on 2026-10-05 - the levels are permanent, active from the 5m deviation that confirmed the call,
// and deactivated only by their take-profit being taken or by the day's call changing direction - so the loop
// passes no expiry and removes the ticket itself on those two readings. The flag stays here for a deliberate
// hand run, and `null` is what "no expiry" means.
const DEFAULT_EXPIRE_MINUTES = null;
// One working ticket per pair, and four placements a day: the rule holds one trade per pair, and four is one per
// pair. The per-pair hold is the rule itself - the user's words on 2026-10-06 were "each asset can have only one
// pending order running at a time" - so this loop applies no cap of its own across pairs, and `--max-open` is a
// deliberate hand cap when a run passes one. `null` is what "no cap of its own" means, the way a `null` expiry
// means no expiry.
const DEFAULT_MAX_OPEN = null;
// No daily entry cap of its own. The owner removed it on 2026-11-14 in the same terms the per-pair hold is stated
// in: "There is no strategy-imposed daily entry limit on FTMO 1, FTMO 2 or FTMO 3." Four a day was one per pair of
// the four the feed publishes, and it was never the rule - it was a count kept beside the rule, and a count that
// could refuse a fifth valid setup on a day the ladder offered five. The day is still counted and still printed,
// because "how many entries today" is reporting rather than a gate; `null` is what "no cap" means here, the same
// way it means no expiry and no hand cap across pairs.
const DEFAULT_MAX_PER_DAY = null;
// The words that state the same thing, so a registration can say "no cap" in the agent's own language rather than
// remembering that zero is the number for it. They are matched case-insensitively and nothing else is accepted.
const NO_CAP_WORDS = Object.freeze(["unlimited", "none", "off", "no-cap", "nocap"]);
// The rungs this loop adds to a position, and the user's own instruction for them: a trade that has run to twice the
// risk it was placed with has its stop taken to breakeven - the floor below, a step past the entry rather than the
// entry itself - and a trade that has run to three times that risk has the stop follow the market rather than sit at
// that level. The trail keeps the trade's own risk between the furthest price it has reached and the stop - the same
// distance that separated the entry from the stop when the trade was placed - so a trade three times its risk up is
// held at its breakeven floor, one four times up at entry + 1R, and every further R of price carries the stop up with
// it. Never behind where the stop already stands, never behind the breakeven floor - a trade that has paid for its own
// exit does not give that back - and never at or past the target. The level is read from the furthest price itself
// rather than in whole-R steps, so the distance it keeps is the one the user asked for at every price, and the
// symbol's own digits decide where the level lands. The state file remembers both kinds, so neither is asked for
// twice.
const BREAKEVEN_R_MULTIPLE = 2;
const TRAIL_FROM_R_MULTIPLE = 3;
const TRAIL_BEHIND_R = 3;
// Those three numbers as a lane states them. They belong to the model rather than to this file: a lane whose lattice or
// whose multiple of the risk is a different number of price points carries a different "twice the risk", so the rungs
// have to be that lane's own for the instruction to mean the same thing on every account. `strategy.rungs` in
// config/live-trading-lanes.json states them, read by `laneRungs` below. A run that names no lane, or a lane whose row
// states none, keeps these - which is what lane 1's task means by saying nothing - and a value that is not a positive
// number, or a trail that starts before the breakeven move, is a refusal rather than a number this file corrects.
const DEFAULT_RUNGS = Object.freeze({
  breakeven_r: BREAKEVEN_R_MULTIPLE,
  trail_from_r: TRAIL_FROM_R_MULTIPLE,
  trail_behind_r: TRAIL_BEHIND_R
});
// The floor a breakeven stop has to clear, and the owner's own instruction: a stop taken to breakeven must leave
// the trade at least this much after everything the exit costs, in the account's own currency, on every lane. The
// costs are the round-trip commission the account's own records state for the pair - the fee booked on the entry
// deal and on the exit deal - and the swap the position has already paid when it is negative. Nothing else is
// added. The owner removed the 20-point execution allowance this floor carried from 2026-12-03 to 2026-12-05: the
// level targets +0.25 after the trade's costs, and how far a fill actually slipped is what the realised result
// answers, not a fixed number of points held back from the level itself.
//
// The order tool's own execution settings are untouched by this number and stay exactly where they were: the
// deviation a market order may slip (`--deviation`), and the symbol's own stated stop distance (`stops_level`)
// that decides where a stop may stand at all.
//
// The number is a constant rather than a flag, and deliberately the same on all three lanes: the called lanes and
// the blind lane go through one function and one number, so no lane can drift from another's stop rule, which is
// the second half of the same instruction.
const MIN_BREAKEVEN_NET = 0.25;
// Mirrors MAGIC in tools/mt5-bridge/live-trading-order.py: a position or a pending order carrying it is one
// this lane placed. tests/live_trading_trader.test.js holds the two files to the same number.
const ORDER_MAGIC = 20261004;
// Mirrors HALF_LANE_MAGIC in lib/l2l_strategy.js: the second account's own ownership number. A magic says which
// path placed a ticket; it says nothing about which account the terminal is logged into, which is why a lane that
// passes this one must also pass --expect-identity.
const HALF_LANE_MAGIC = 20261005;
// The rule's two numbers as a run gets them. Lane 1 passes neither: five to one on the marked grid is the default,
// which is what every existing task's command line means by saying nothing.
const DEFAULT_R_MULTIPLE = 5;
const DEFAULT_GRID = "full";
// What a level does to its pair once the market has left it, which is the one thing the owner changed on 2026-12-08:
//
//   `held`    - the reference model (FTMO 1). The level the pair's standing trade was triggered at is the pair's
//               entry level until one of the endings ends it, whatever the candles are doing at another line. A
//               stop-out is not one of those endings, so the pair waits at that level, and nothing replaces it. The
//               session's own stop is the target: a target the session reached retires that set-up for the rest of
//               the session, whether or not a ticket was ever taken on it.
//   `bounded` - FTMO 2. The reservation is not indefinite: when the market has left the level, nothing of the trade
//               is on the account, and the candles confirm a set-up at *another* line, that set-up takes the pair -
//               but only at a level inside one full main-line spacing either side of the main L2L line nearest the
//               price the session opened at (05:00 London), both boundary levels included. That reference line and
//               the spacing are frozen for the session, restarts included, and are never shifted to follow price. A
//               level outside the boundary does not refuse the pair for the day and closes nothing: the standing
//               level simply keeps it.
//
// The blind lane prices nothing through this reading - it re-selects its own pair - so it states no value here.
const STANDING_LEVELS = Object.freeze(["held", "bounded"]);
const DEFAULT_STANDING = "held";
// The lanes file, which is the one place a lane's own ownership number, its rule and its identity file are written
// down. A command line is not checked against it in general - lane 1's task says nothing and must keep meaning what
// it always meant - but a run that *names* its lane is checked against that lane's own row, because the one
// misconfiguration this loop cannot notice by itself is the one that silently keeps lane 1's defaults while the
// operator believes the second account was selected. A magic is what a ticket carries and what every filter in this
// file reads, so `--lane ftmo-2` with lane 1's magic is not a small mistake: it would review, close and move the
// other account's tickets on this account's terminal.
const LANES_RELATIVE = "config/live-trading-lanes.json";
// The deals this loop places are labelled with the pair and the rule they came from, so a reader of the
// terminal's own history can tell them from the hand-run plumbing proof.
const COMMENT_PREFIX = "l2l-rule-";
const TOOL_TIMEOUT_MS = 120000;
// A run that dies without releasing its lock must not stop the cadence for ever.
const LOCK_STALE_MS = 600000;
// How many placements the state file keeps. Enough to cover a day's worth many times over and still be
// readable by eye.
const STATE_HISTORY = 200;


const USAGE = [
  "Usage:",
  "  node scripts/run-live-trading-trader.js [--once|--loop] [options]",
  "",
  "  --once                     read the artifacts, read the terminal, place what is confirmed (default)",
  "  --loop                     the same run at every 5m bar close until stopped (Ctrl-C)",
  "  --align                    sleep to the next bar close plus the settle window before running",
  "  --interval-seconds <n>     bar width the cadence aligns to (default 300, i.e. M5)",
  "  --settle-seconds <n>       seconds after the bar close the run starts (default 90, after the feed run)",
  "  --confirm-live             required to place anything; without it the run prints the tickets it would",
  "                             send and sends nothing",
  "  --published <dir>          the published tree the calls and the ladder are read from",
  `                             (default <canonical root>/${feedPublisher.DEFAULT_CHECKOUT_RELATIVE})`,
  "  --calls <path>             Layer 1 artifact (default <published>/data/layer1.json)",
  "  --levels <path>            marked L2L ladder (default <published>/data/l2l-levels.json)",
  "  --feed <path>              snapshot holding the bars (default data/live-trading.json, this machine's own)",
  "  --expire-minutes <n>       hand cap only: make a placed limit run out on the terminal's own clock after",
  "                             n minutes. The rule's entry carries no expiry (default: none), because the level",
  "                             is permanent: it stands until the call it was left for changes direction or its",
  "                             take-profit is taken. This loop removes it on those two readings, through the",
  "                             tool's cancel",
  "  --max-open <n>             hand cap only: working tickets this loop allows at once, across all pairs. The",
  "                             rule's own hold is the cap and it is per pair - one ticket per pair at a time -",
  "                             so this is left out unless a run asks for one (default: none)",
  "  --max-per-day <n>          hand cap only: placements this loop allows in one Europe/Prague day (default:",
  "                             no cap - the owner removed the count on 2026-11-14). The clock is the one FTMO's",
  "                             own day and loss limits roll on, where 00:00-02:00 Prague is still the previous",
  "                             UTC day and both clock changes are read in the named zone rather than as a",
  "                             fixed offset. `unlimited`, `none`, `off` and `0` all state no cap. A ticket put",
  "                             back at the level a standing trade was triggered on is that same trade rather",
  "                             than a new one, so it does not count either way. The count is printed in the",
  "                             heartbeat whether or not a cap is in force, because it is reporting",
  "  --r-multiple <n>           the target's multiple of the risk (default 5, lane 1's own). The stop is the",
  "                             entry-to-target distance divided by this, so the second account's lane passes 3",
  "  --grid <full|half>         which ladder the rule reads (default full, the marked one). `half` inserts one",
  "                             midpoint between every adjacent pair of marked levels, and every original and every",
  "                             midpoint is then a line for both an entry and a target",
  "  --standing <held|bounded>  what a level does to its pair once the market has left it (default held, lane 1's",
  "                             rule). `held`: the level of the pair's standing trade is its entry level until one",
  "                             of the endings ends it - a stop-out is not one - and nothing replaces it; the",
  "                             session's own stop is the target, which retires that set-up for the session. `bounded`",
  "                             (lane 2, owner, 2026-12-08): when the market has left that level, nothing of the",
  "                             trade is on the account, and the candles confirm a set-up at another line, that",
  "                             set-up takes the pair - but only inside one full main-line spacing either side of",
  "                             the main L2L line nearest the price the session opened at (05:00 London), both",
  "                             boundary levels included. The reference line and the spacing are frozen for the",
  "                             session, restarts included, and never shift to follow price; a level outside the",
  "                             boundary closes nothing and refuses nothing for the day - the standing level simply",
  "                             keeps the pair",
  "  --session-selection        select each pair's set-up for the London session the run is in and freeze it for that",
  "                             session, including across restarts (lane 1's row states it, owner, 2026-12-09). A",
  "                             placement from an earlier session does not own the pair in this one: the level is",
  "                             selected by the lane's own three-leg deviation, not inherited from a ticket the day",
  "                             before. Price moving away from the selection does not move the selection towards",
  "                             price, and the same numeric level may be selected again when this session's own",
  "                             candles select it",
  "  --instrument-lock          lock the instrument for the rest of the London session once that session's set-up has",
  "                             had its target reached - before an entry filled or after it (lane 1's row states it,",
  "                             owner, 2026-12-09). Another line, another set-up identifier, a refreshed call and a",
  "                             restart all reach the same lock, which is this lane's, this instrument's and this",
  "                             session's: the other pairs stay eligible, nothing open is closed, and no stop, target",
  "                             or rung is loosened by it",
  "  --reentry-crossing         put a ticket back at the level a standing trade was triggered on only after a",
  "                             closed M5 candle has finished beyond that level since the previous attempt on it",
  "                             ended. Lane 2's rule, added 2026-11-11: the levels are re-armed by a candle",
  "                             deviating at them again, so a put-back after a stop-out that no candle has",
  "                             re-crossed is new exposure rather than the same trade. Without it, a standing",
  "                             trade's level is put back whatever the candles are doing (lane 1's rule)",
  "  --reentry-sequence         put a ticket back at the level a standing trade was triggered on only after the",
  "                             whole three-leg sequence - the level held, left by at least a point, and reclaimed",
  "                             by a completed close - has finished on this session's candles. The dip may begin",
  "                             whenever it likes in the session, before or after the previous exit: this is the",
  "                             -reentry-crossing read with the window opened at the session's first candle",
  "                             rather than at the exit or the call's seal, which is the reading the owner asked",
  "                             for on 2026-12-01 after three put-backs at one level on 2026-11-30, one of which",
  "                             filled with no close under the level behind it at all",
  "  --require-deviation        the three-leg entry signature, kept as a flag because command lines name it: read a",
  "                             close back across a level as a reclaim only if price had already both held and left",
  "                             that level - a close on the trade's side of it, a close at least a point beyond the",
  "                             far side, and then the newest close back across. 102 -> 99 -> 100 -> 101 leaves one",
  "                             buy limit at 100; 102 -> 100 -> 101 leaves none, because nothing left the line, and",
  "                             99 -> 98 -> 101 leaves none, because nothing had held it. All three legs have to",
  "                             be closes in one symbol, at one fixed level, in one trading session (Europe/",
  "                             Prague, the loop's own day). Since 2026-11-24 the signature is the rule on every",
  "                             lane, so this flag no longer turns it on; naming it asks for the two things it used",
  "                             to imply - the crossing gate on a put-back, and --session-expiry",
  "  --session-expiry           a reading expires with the session it was made in: Friday's last close is not",
  "                             judged on Sunday, and only a crossing completed inside the run's own session may",
  "                             state a limit. The blind lane's rule and what --require-deviation asks for; the two",
  "                             called lanes trade without it until their owner approves the guard. Separate from",
  "                             the entry signature, which is always on",
  "  --blind                    the blind lane's rule: no Layer 1 call is read at all. Each pair watches the",
  "                             nearest original full L2L above price and the nearest below, both fixed while",
  "                             waiting, and either watched line may produce a bullish or bearish setup - the",
  "                             first qualifying deviation sets the direction. The three-leg deviation of",
  "                             --require-deviation is always on, the target is the next original L2L in the",
  "                             trade's direction and the stop a fifth of that distance. A working limit is",
  "                             cancelled only when its target is reached before entry or its entry line",
  "                             leaves the marked set; there is no timed expiry. Requires a lane whose row in",
  "                             config/live-trading-lanes.json carries `strategy.blind: true`",
  "  --magic <n>                the ownership number this lane's tickets carry (default 20261004). A lane with its",
  "                             own number is required to pass --expect-identity as well: a magic says which path",
  "                             placed a ticket, not which account the terminal is logged into",
  "  --expect-identity <path>   the private identity file this lane's terminal must match - account login, server,",
  "                             connected state and terminal path - checked by the order tool immediately before",
  "                             every send, retries included. A wrong or missing identity sends nothing. Required",
  "                             when --magic is not lane 1's",
  "  --pause-entries            place nothing new this run: the two decisions that would leave a limit become",
  "                             stated skips, while the review of working tickets, the exits and the stop rungs go",
  "                             on. A working limit can still fill while entries are paused - the broker holds it,",
  "                             not this loop - and the heartbeat says entries are paused so the page can say so",
  "  --close-ticket <n>         hand run only: close this ticket this once, whatever the rule would say, and place",
  "                             nothing else that run. The artifacts are not read and the rule is not asked, since",
  "                             the act is to be out of a named position rather than to judge it; the ticket must be",
  "                             an open position carrying this lane's own magic, and --confirm-live still gates the",
  "                             send. Needs --once: a hand act on one ticket is not a cadence",
  "  --close-requests <path>    the dashboard's own close-request log, read from the published branch at each run",
  `                             (default ${DEFAULT_CLOSE_REQUESTS}). A reader pressing Close in the page's Open`,
  "                             positions table asks for one named ticket to be taken out; the row has to name",
  "                             this loop's lane and account, the ticket still has to carry this lane's own",
  "                             magic, the ask has to be younger than thirty minutes and before its own expiry,",
  "                             and --confirm-live still gates the send. `off` stops the read",
  "  --lane <id>                the lane this checkout trades, exactly as config/live-trading-lanes.json names it",
  "                             (for example ftmo-1). Required for close requests: a row asked on one account is",
  "                             never acted on by the other account's loop",
  "  --requests-remote <name>   remote the close-request log is fetched from (default origin)",
  "  --requests-branch <name>   branch the close-request log is fetched from (default main)",
  "  --status-out <path>        the small heartbeat this run leaves for the page, carried by the lanes publisher",
  "                             beside this lane's snapshot (default tmp/live-trading-trader-status.json)",
  "  --state <path>             what has already been placed (default tmp/live-trading-trader-state.json)",
  "  --log <path>               append-only run log (default tmp/live-trading-trader.log)",
  "  --lock <path>              the guard against two runs at once (default tmp/live-trading-trader.lock)",
  "  --journal <path>           the order tool's own journal (default tmp/live-trading-orders.log)",
  "  --python <path>            the interpreter that runs the order tool (default: python on PATH)",
  "  --terminal <path>          terminal64.exe or its folder, if the package cannot find the terminal",
  "  --quiet                    print nothing; the log line is still written",
  "  --help                     print this text",
  "",
  "Automatic, and not a flag: a position that has run twice the risk it was placed with - or the breakeven number",
  "the lane's own strategy.rungs states in config/live-trading-lanes.json, where its row states one - has its stop",
  "moved to breakeven: the level past its own",
  "fill that still leaves +0.25 in the account's currency after the round-trip commission the account's own records state",
  "and any swap the position has already paid, so the stop is a small profit rather than a small loss. One that has run",
  "the trail-from multiple of that risk - three times it by default - has the stop follow the market instead, staying the",
  "lane's trail-behind multiple of that risk behind the furthest price the trade has reached rather than a rung down from",
  "it, never behind the stop that already stands, never below that floor and never past the target, through the tool's",
  "modify. A stop the terminal already holds at the entry is raised to the floor. No fixed execution allowance is added",
  "to that floor, and the tool's own deviation and the symbol's stop distance are left as they are. Nothing else about an",
  "open position is ever amended.",
  "",
  "Exit 0 when the run read everything and did what the rule said (which may be nothing at all), 1 when a",
  "gate refused or a ticket that was sent did not land, 2 on a bad command line."
].join("\n");

// The one error a caller is meant to see as a message rather than a stack: a bad command line.
class UsageError extends Error {}

// The row `config/live-trading-lanes.json` carries for one lane id, as the loop needs it: the ownership number the
// lane's tickets carry, the rule it trades, and the identity file its terminal has to match. Read only when a run
// names its lane, and a lane the file does not carry is a refusal rather than a fallback: the loop cannot check a
// command line against a row that is not there, and guessing lane 1's defaults is exactly the fault this closes.
function laneRecord(id, { repoRoot = REPO_ROOT, readFile = fs.readFileSync } = {}) {
  const filePath = path.join(repoRoot, LANES_RELATIVE);
  let document = null;
  try {
    document = JSON.parse(String(readFile(filePath, "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new UsageError(
      `--lane ${id} was passed, so this run has to be checked against ${LANES_RELATIVE}, and that file could not be read: ${error.message}. Nothing is sent.`
    );
  }
  const rows = Array.isArray(document?.lanes) ? document.lanes : [];
  const record = rows.find(row => row && row.id === id) || null;
  if (!record) {
    throw new UsageError(
      `--lane ${id} is not one of the lanes ${LANES_RELATIVE} carries (${rows.map(row => row?.id).filter(Boolean).join(", ") || "none"}). Nothing is sent.`
    );
  }
  return record;
}

// The command line against the lane's own row. Every refusal here happens before the lock is taken, before the
// artifacts are read and before the terminal is touched, so a misconfigured second-account run sends nothing at
// all - not a placement, not a cancellation, not a close, not a stop move.
function checkLaneCommandLine(options, record) {
  const expectedMagic = Number(record?.magic);
  if (Number.isFinite(expectedMagic) && expectedMagic !== options.magic) {
    throw new UsageError(
      `--lane ${options.lane} carries magic ${expectedMagic} in ${LANES_RELATIVE}, but this run would send tickets carrying ${options.magic}. ` +
        `Pass --magic ${expectedMagic}, or name the lane ${options.magic} belongs to. Nothing is sent.`
    );
  }
  const declaredIdentity = record?.expect_identity ? String(record.expect_identity) : null;
  if (declaredIdentity && options.expectIdentity === null) {
    throw new UsageError(
      `--lane ${options.lane} declares an identity file (${declaredIdentity}) in ${LANES_RELATIVE}, so this run trades a second account: pass --expect-identity <path> naming the private file its terminal has to match. Nothing is sent.`
    );
  }
  const declaredGrid = record?.strategy?.grid ? String(record.strategy.grid) : null;
  if (declaredGrid && declaredGrid !== options.grid) {
    throw new UsageError(
      `--lane ${options.lane} trades the ${declaredGrid} grid in ${LANES_RELATIVE}, but this run would read the ${options.grid} grid: pass --grid ${declaredGrid}. Nothing is sent.`
    );
  }
  const declaredR = Number(record?.strategy?.r_multiple);
  if (Number.isFinite(declaredR) && declaredR > 0 && declaredR !== options.rMultiple) {
    throw new UsageError(
      `--lane ${options.lane} trades ${declaredR} to one in ${LANES_RELATIVE}, but this run would place ${options.rMultiple} to one: pass --r-multiple ${declaredR}. Nothing is sent.`
    );
  }
  // What a level does to its pair, which is the owner's change of 2026-12-08 and therefore has to be the lane's own
  // reading rather than a default that happens to be on the command line: lane 2 pricing with lane 1's retention
  // would keep the reservation the instruction removed, and lane 1 pricing with lane 2's boundary would replace a
  // set-up the reference model keeps. Both are refusals before anything is sent.
  const declaredStanding = record?.strategy?.standing === undefined || record?.strategy?.standing === null
    ? null
    : String(record.strategy.standing).trim().toLowerCase();
  if (declaredStanding !== null && !STANDING_LEVELS.includes(declaredStanding)) {
    throw new UsageError(
      `strategy.standing is ${JSON.stringify(record?.strategy?.standing)} in ${LANES_RELATIVE} for ${options.lane}, and a level is either held or bounded: ${STANDING_LEVELS.join(" or ")} is what this file can price. Nothing is sent.`
    );
  }
  if (declaredStanding !== null && declaredStanding !== options.standing) {
    throw new UsageError(
      `--lane ${options.lane} trades the ${declaredStanding} level rule in ${LANES_RELATIVE}, but this run would price with --standing ${options.standing}: pass --standing ${declaredStanding}. Nothing is sent.`
    );
  }
  // The owner's correction of 2026-12-09: the pair's set-up is selected per London session and frozen for it, and a
  // reached target locks the instrument on the lane that states so. Both are the lane's own reading in the same way
  // `standing` is - a run that would price another lane's session rule sends nothing.
  [["sessionSelection", "session_selection", "session selection"], ["instrumentLock", "instrument_lock", "instrument lock"]]
    .forEach(([key, rowKey, words]) => {
      if (options[key] === null || options[key] === undefined) return;
      const declared = record?.strategy?.[rowKey] === true;
      if ((options[key] === true) === declared) return;
      throw new UsageError(
        `--lane ${options.lane} ${declared ? "trades" : "does not trade"} the ${words} rule its row states in ${LANES_RELATIVE} (strategy.${rowKey}), and this run would price it ${declared ? "off" : "on"}: ${declared ? "pass" : "drop"} ${key === "sessionSelection" ? "--session-selection" : "--instrument-lock"}. Nothing is sent.`
      );
    });
  // The rule itself, not only its numbers: the blind lane reads no Layer 1 call, so a run that keeps the called
  // lane's reading would place tickets its own row does not describe, and a run that reads blind against a called
  // lane's row would ignore the call that lane exists to follow. Both are refusals at the command line.
  const declaredBlind = record?.strategy?.blind === true;
  if (declaredBlind && options.blind !== true) {
    throw new UsageError(
      `--lane ${options.lane} trades the blind rule (${LANES_RELATIVE} carries strategy.blind), but this run would read a Layer 1 call: pass --blind. Nothing is sent.`
    );
  }
  if (!declaredBlind && options.blind === true) {
    throw new UsageError(
      `--lane ${options.lane} trades a rule built on the Layer 1 call in ${LANES_RELATIVE}, and --blind reads no call at all: name the lane whose row carries strategy.blind. Nothing is sent.`
    );
  }
}

// The rungs one lane trades, read from its own row. Every key is read on its own, because a lane may state only the one
// number its model differs on - the half lattice's risk is half the full lattice's, so the trail it keeps is a different
// number of price points while two and three still describe what its strategy does. A key the row does not state is the
// default, and the `source` line says where each number came from, so a run's own record states the rule it traded
// rather than leaving a reader to know the config by heart.
function laneRungs(record, laneId = null) {
  const stated = record?.strategy?.rungs;
  const rows = stated && typeof stated === "object" && !Array.isArray(stated) ? stated : {};
  const read = (key, fallback) => {
    const raw = rows[key];
    // Absent is the only thing that is not a statement: a key the row omits is this file's number, while a key it
    // states as null, as an empty string or as anything else that is not a positive number is a rule nobody can read
    // and therefore a refusal, not a quiet fallback.
    if (!Object.prototype.hasOwnProperty.call(rows, key) || raw === undefined) return { value: fallback, from: "default" };
    const value = Number(raw);
    if (typeof raw !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new UsageError(
        `strategy.rungs.${key} is ${JSON.stringify(raw)} in ${LANES_RELATIVE}${laneId ? ` for ${laneId}` : ""}, and a rung is a positive number of times the trade's own risk: ${JSON.stringify(raw)} is not one, so nothing is sent.`
      );
    }
    return { value, from: "lane" };
  };
  const breakeven = read("breakeven_r", DEFAULT_RUNGS.breakeven_r);
  const trailFrom = read("trail_from_r", DEFAULT_RUNGS.trail_from_r);
  const trailBehind = read("trail_behind_r", DEFAULT_RUNGS.trail_behind_r);
  // A stop that follows the market before it has been taken to breakeven is not this rule at all, whoever wrote the
  // row: the two numbers are read together, so the order they are asked for in is checked here rather than discovered
  // on a live position.
  if (trailFrom.value < breakeven.value) {
    throw new UsageError(
      `strategy.rungs in ${LANES_RELATIVE}${laneId ? ` for ${laneId}` : ""} puts the trail at ${trailFrom.value}R and the breakeven move at ${breakeven.value}R: a stop that follows the market before the breakeven move is not this rule, so nothing is sent.`
    );
  }
  const statedCount = [breakeven, trailFrom, trailBehind].filter(entry => entry.from === "lane").length;
  return {
    breakeven_r: breakeven.value,
    trail_from_r: trailFrom.value,
    trail_behind_r: trailBehind.value,
    source: statedCount === 0
      ? `the defaults in this file${laneId ? `, because ${laneId} states no strategy.rungs in ${LANES_RELATIVE}` : ", because this run names no lane"}`
      : `${statedCount} number(s) from ${laneId ? `${laneId}'s strategy.rungs in ` : ""}${LANES_RELATIVE} and ${3 - statedCount} from the defaults in this file`
  };
}

// The same three numbers as a review reads them, tolerant of a caller that states none: each key falls back on its own
// rather than the whole set being replaced, so a hand run or a test that passes only the one number it asks about still
// gets this file's other two, and a review can never be handed a NaN and quietly trail at it.
function runRungs(rungs = null) {
  const rows = rungs && typeof rungs === "object" && !Array.isArray(rungs) ? rungs : {};
  const read = (key, fallback) => {
    const value = Number(rows[key]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
  return {
    breakeven_r: read("breakeven_r", DEFAULT_RUNGS.breakeven_r),
    trail_from_r: read("trail_from_r", DEFAULT_RUNGS.trail_from_r),
    trail_behind_r: read("trail_behind_r", DEFAULT_RUNGS.trail_behind_r),
    source: typeof rows.source === "string" ? rows.source : "the defaults in this file, because the caller stated no rungs"
  };
}

function parseArgs(argv) {
  const options = {
    mode: "once",
    align: false,
    quiet: false,
    help: false,
    confirmLive: false,
    intervalSeconds: DEFAULT_INTERVAL_SECONDS,
    settleSeconds: DEFAULT_SETTLE_SECONDS,
    published: null,
    calls: null,
    levels: null,
    feed: FEED_RELATIVE,
    expireMinutes: DEFAULT_EXPIRE_MINUTES,
    maxOpen: DEFAULT_MAX_OPEN,
    maxPerDay: DEFAULT_MAX_PER_DAY,
    rMultiple: DEFAULT_R_MULTIPLE,
    grid: DEFAULT_GRID,
    // What a level does to its pair once the market has left it: `held` is the reference model and the default, so a
    // command line that says nothing keeps meaning what it has always meant.
    standing: DEFAULT_STANDING,
    // The owner's correction of 2026-12-09, stated on the lane that trades it rather than as a new default: the pair's
    // set-up is selected for the London session the run is in and frozen for it (`session_selection`), and the
    // instrument takes no further entry once that set-up's target is reached (`instrument_lock`). Both are `null` until
    // either the command line or the lane's own row states one, so a run that names neither - and lane 2 and lane 3,
    // whose rows state neither - behaves exactly as it did before the correction.
    sessionSelection: null,
    instrumentLock: null,
    // Whether a ticket put back at a standing trade's level waits for a fresh crossing of that level. Lane 1
    // answers no - the level is its entry level until the call or the take-profit ends the trade - and lane 2
    // answers yes since 2026-11-11, which is why this is a flag rather than a value.
    reentryCrossing: false,
    // The same gate with the window opened at the first candle of the session rather than at the previous exit:
    // the three legs have to be complete before a ticket goes back, and the dip may have begun before the exit
    // that ended the last attempt. The owner's ruling of 2026-12-01, asked for after the three 2026-11-30 put-backs
    // at one gold level, the first of which filled with no completed close under the level behind it at all.
    reentrySequence: false,
    // The three-leg signature - a close back across a level is a reclaim only if price had already held the level
    // and left it - is the rule itself since 2026-11-24, not a switch: both called lanes and the blind lane judge
    // every entry by it, so `requireDeviation` no longer decides whether the signature applies. It is kept because
    // a command line that names it still has to parse, and because naming it still asks for the two things it used
    // to imply on the put-back path: the crossing gate and the session guard below.
    requireDeviation: false,
    // Whether a reading expires with the session it was made in - a deviation does not carry across a market close.
    // Its own switch, because that is a decision about the account's close rather than part of the signature: the
    // blind lane states it, and a called lane only when its owner approves the guard (the 52.4h EURUSD window of
    // 2026-11-22 is the case that raised it).
    sessionExpiry: false,
    // The blind lane: no Layer 1 call is read, the pair watches two original rungs, and either line may arm
    // either side. It implies the three-leg deviation and a re-selection of the pair after every exit, which is
    // why it is a mode rather than another switch on top of the two lanes' rule.
    blind: false,
    magic: ORDER_MAGIC,
    expectIdentity: null,
    pauseEntries: false,
    closeTicket: null,
    closeRequests: DEFAULT_CLOSE_REQUESTS,
    lane: null,
    // The stop rungs this run trades. A run that names its lane replaces this with that lane's own numbers; a run that
    // names none - lane 1's task says nothing, and must keep meaning what it always meant - trades the defaults.
    rungs: { ...DEFAULT_RUNGS, source: "the defaults in this file, because this run names no lane" },
    requestsRemote: feedPublisher.DEFAULT_REMOTE,
    requestsBranch: feedPublisher.DEFAULT_BRANCH,
    state: DEFAULT_STATE,
    log: DEFAULT_LOG,
    lock: DEFAULT_LOCK,
    journal: DEFAULT_JOURNAL,
    statusOut: DEFAULT_STATUS_OUT,
    python: null,
    terminal: null
  };
  let sawOnce = false;
  let sawLoop = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => {
      index += 1;
      if (index >= argv.length) throw new UsageError(`Argument ${token} needs a value`);
      return argv[index];
    };
    switch (token) {
      case "--once":
        sawOnce = true;
        options.mode = "once";
        break;
      case "--loop":
        sawLoop = true;
        options.mode = "loop";
        break;
      case "--align":
        options.align = true;
        break;
      case "--quiet":
        options.quiet = true;
        break;
      case "--confirm-live":
        options.confirmLive = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      case "--interval-seconds":
        options.intervalSeconds = positiveNumber(token, next());
        break;
      case "--settle-seconds":
        options.settleSeconds = nonNegativeNumber(token, next());
        break;
      case "--expire-minutes":
        options.expireMinutes = positiveInteger(token, next());
        break;
      case "--max-open":
        options.maxOpen = positiveInteger(token, next());
        break;
      case "--max-per-day":
        options.maxPerDay = perDayCap(token, next());
        break;
      case "--r-multiple":
        options.rMultiple = positiveNumber(token, next());
        break;
      case "--grid": {
        const grid = String(next()).trim().toLowerCase();
        if (!strategy.GRIDS.includes(grid)) {
          throw new UsageError(`--grid must be one of ${strategy.GRIDS.join(", ")}, got ${JSON.stringify(grid)}`);
        }
        options.grid = grid;
        break;
      }
      case "--standing": {
        const standing = String(next()).trim().toLowerCase();
        if (!STANDING_LEVELS.includes(standing)) {
          throw new UsageError(`--standing must be one of ${STANDING_LEVELS.join(", ")}, got ${JSON.stringify(standing)}`);
        }
        options.standing = standing;
        break;
      }
      case "--session-selection":
        options.sessionSelection = true;
        break;
      case "--instrument-lock":
        options.instrumentLock = true;
        break;
      case "--magic":
        options.magic = positiveInteger(token, next());
        break;
      case "--expect-identity":
        options.expectIdentity = String(next()).trim() || null;
        break;
      case "--pause-entries":
        options.pauseEntries = true;
        break;
      case "--reentry-crossing":
        options.reentryCrossing = true;
        break;
      case "--reentry-sequence":
        options.reentrySequence = true;
        break;
      case "--require-deviation":
        options.requireDeviation = true;
        // Named for the rule that is now always on, so it asks for the two things it used to imply as well: the
        // crossing gate on a put-back and the session guard. Nothing a live host passes changes meaning.
        options.sessionExpiry = true;
        break;
      case "--session-expiry":
        options.sessionExpiry = true;
        break;
      case "--blind":
        options.blind = true;
        break;
      case "--close-ticket":
        options.closeTicket = positiveInteger(token, next());
        break;
      case "--close-requests":
        options.closeRequests = String(next()).trim() || DEFAULT_CLOSE_REQUESTS;
        break;
      case "--lane":
        options.lane = String(next()).trim() || null;
        break;
      case "--requests-remote":
        options.requestsRemote = String(next()).trim();
        break;
      case "--requests-branch":
        options.requestsBranch = String(next()).trim();
        break;
      case "--published":
        options.published = next();
        break;
      case "--calls":
        options.calls = next();
        break;
      case "--levels":
        options.levels = next();
        break;
      case "--feed":
        options.feed = next();
        break;
      case "--state":
        options.state = next();
        break;
      case "--log":
        options.log = next();
        break;
      case "--lock":
        options.lock = next();
        break;
      case "--journal":
        options.journal = next();
        break;
      case "--status-out":
        options.statusOut = next();
        break;
      case "--python":
        options.python = next();
        break;
      case "--terminal":
        options.terminal = next();
        break;
      default:
        throw new UsageError(`Unknown argument: ${token}`);
    }
  }

  if (sawOnce && sawLoop) throw new UsageError("--once and --loop are alternatives; pass one of them.");
  if (sawLoop && options.closeTicket !== null) {
    throw new UsageError("--close-ticket is one hand act on one ticket rather than a cadence; pass it with --once.");
  }
  if (options.settleSeconds >= options.intervalSeconds) {
    throw new UsageError("--settle-seconds must be smaller than --interval-seconds, or the cadence chases itself.");
  }
  if (options.lane !== null && !closeRequests.isLane(options.lane)) {
    throw new UsageError(
      `--lane must be a lane id from config/live-trading-lanes.json (for example ftmo-1), got ${JSON.stringify(options.lane)}.`
    );
  }
  // A run that names its lane is held to that lane's own row before anything else happens: its magic, whether an
  // identity file is required, its grid and its multiple. This is what makes `--lane ftmo-2` alone, or with lane 1's
  // magic, a refusal rather than a run that quietly keeps lane 1's defaults on the second account.
  if (options.lane !== null) {
    const lane = laneRecord(options.lane);
    checkLaneCommandLine(options, lane);
    // The lane's own rungs, resolved here so a row this file cannot read refuses the run before the lock, before the
    // artifacts are read and before the terminal is touched, the way every other lane mismatch does.
    options.rungs = laneRungs(lane, options.lane);
    // And the two rules the owner corrected on 2026-12-09, read the same way: the lane's row states them, a command
    // line that names them has to agree with it, and a run that names neither inherits the row's answer rather than
    // this file's default. Lane 1's registered task therefore carries them without being re-registered.
    options.sessionSelection = lane?.strategy?.session_selection === true;
    options.instrumentLock = lane?.strategy?.instrument_lock === true;
  }
  if (options.sessionSelection === null) options.sessionSelection = false;
  if (options.instrumentLock === null) options.instrumentLock = false;
  // A lane with an ownership number of its own is a second account, and a second account is exactly the case the
  // identity gate exists for: the wrong terminal is one flag away and nothing else on this machine notices. So the
  // file is required rather than merely honoured, and a run that would trade another account refuses to start.
  if (options.magic !== ORDER_MAGIC && options.expectIdentity === null) {
    throw new UsageError(
      `--magic ${options.magic} is not lane 1's own (${ORDER_MAGIC}), so this run trades a second account: pass --expect-identity <path> naming the private file the terminal must match. See docs/live-trading/SECOND_LANE_HALF_L2L.md.`
    );
  }
  // The blind lane and the two called lanes are separate rules, and a command line that mixes them is a run nobody
  // signed off: the blind lane reads no call, so a deviation flag on it states a reading it does not take, and one
  // of the called lanes passing --blind would trade a rule its row in the lanes file does not describe.
  if (options.blind) {
    if (options.expireMinutes !== null) {
      throw new UsageError("--blind carries no timed expiry (owner, 2026-11-14): pass no --expire-minutes; the limit leaves when its target is reached or its entry line leaves the marked set.");
    }
    if (options.reentryCrossing) {
      throw new UsageError("--blind re-arms a level with the three-leg deviation after every exit, which --reentry-crossing is not: pass --blind alone rather than both.");
    }
    if (options.reentrySequence) {
      throw new UsageError("--blind already re-arms a level on the three-leg deviation after every exit, so --reentry-sequence states a second gate for the same read: pass --blind alone rather than both.");
    }
    if (options.standing !== DEFAULT_STANDING) {
      throw new UsageError("--blind re-selects its own two lines after every exit and prices nothing at a retained level, so --standing states a rule this lane does not read: pass --blind alone.");
    }
    if (options.sessionSelection === true) {
      throw new UsageError("--blind re-selects its own two lines after every exit, so a morning selection frozen for the session states a rule this lane does not read: pass --blind alone.");
    }
    if (options.instrumentLock === true) {
      throw new UsageError("--blind takes the next three-leg deviation on either line until its own stop or target answers it, so an instrument locked for the session states a rule this lane does not read: pass --blind alone.");
    }
    options.requireDeviation = true;
    // The blind lane's own approved rule also states that a reading does not carry across the day it was made in.
    options.sessionExpiry = true;
  }
  return options;
}

function positiveNumber(flag, raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new UsageError(`${flag} needs a positive number, got ${raw}`);
  return value;
}

function nonNegativeNumber(flag, raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new UsageError(`${flag} needs a number of seconds, got ${raw}`);
  return value;
}

// The published checkout, resolved by the feed publisher's own helper: in the canonical root beside the other
// release checkouts, so this lane's worktree never grows an untracked copy of the published tree. A checkout
// that is not there is not an error at this point - each file is checked as it is read, and the record says
// which tree was used and when that file was written.
function resolvePublishedDir(exec = spawnSync) {
  try {
    return feedPublisher.resolveDefaultCheckout(exec);
  } catch {
    return path.join(REPO_ROOT, ...feedPublisher.DEFAULT_CHECKOUT_RELATIVE.split("/"));
  }
}

function resolveInside(base, relative) {
  return path.isAbsolute(relative) ? relative : path.resolve(base, ...String(relative).split("/"));
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

// Paths in the log are written the way the rest of the repository writes them, so a log line can be pasted
// into a shell or an issue without a Windows backslash surprise.
function relativePath(absolutePath) {
  return path.relative(REPO_ROOT, absolutePath).replace(/\\/g, "/") || absolutePath;
}

// The page's own reading of a Layer 1 call, mirrored from `liveTradingRuleCall` in script.js: the priority
// call's direction, falling back to the 24h call's, and a call whose own window has closed is not a
// direction at all - the artifact keeps the older call until the next run overwrites it, so handing it over
// would size a ticket on a forecast that ended days ago. The validity fields read here are the same three
// the page reads, so the published table and this loop cannot disagree about which pairs have a direction.
function layer1Validity(agent) {
  const priority = agent?.priority_call;
  const daily = agent?.calls?.["24h"];
  return {
    sealed_at: agent?.sealed_at || priority?.sealed_at || daily?.sealed_at || null,
    forecast_window_end: agent?.forecast_window_end ?? priority?.forecast_window_end ?? daily?.forecast_window_end ?? null,
    expires_at: agent?.expires_at ?? priority?.expires_at ?? daily?.expires_at ?? null,
    effective_status: agent?.effective_status || priority?.effective_status || daily?.effective_status || null,
    status_at_build: agent?.status_at_build || priority?.status_at_build || daily?.status_at_build || null
  };
}

function layer1Call(agent, nowMs) {
  const validity = layer1Validity(agent);
  const direction = agent?.priority_call?.direction || agent?.calls?.["24h"]?.direction || null;
  const expiresAt = validity.forecast_window_end || validity.expires_at || null;
  const expiryMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const status = String(validity.effective_status || validity.status_at_build || "").toUpperCase();
  const open = Boolean(direction) && Number.isFinite(expiryMs) && expiryMs > nowMs && status !== "EXPIRED";
  return {
    asset: agent?.agent || null,
    published: direction,
    direction: open ? direction : null,
    live: open,
    status: status || null,
    sealed_at: validity.sealed_at,
    expires_at: expiresAt
  };
}

// Every direction the artifact carries, keyed by the dashboard's asset code, plus the same rows for the log.
// The rule is handed the directions and refuses a pair it has none for.
function readCalls(callsJson, nowMs) {
  const agents = Array.isArray(callsJson?.agents) ? callsJson.agents : [];
  const rows = agents.map(agent => layer1Call(agent, nowMs));
  const directions = {};
  rows.forEach(row => {
    if (row.asset) directions[row.asset] = row.direction;
  });
  return { rows, directions, generated_at_utc: callsJson?.dashboard_meta?.last_updated_et ?? null };
}

// The marked levels for one symbol, filtered the way the page filters them: a level without a readable price
// is not a price, and is dropped rather than repaired.
function levelsFor(entry) {
  return Array.isArray(entry?.levels) ? entry.levels.filter(level => Number.isFinite(Number(level?.price))) : [];
}

// The feed and the ladder are two artifacts joined on the broker symbol, exactly as `applyLiveTradingLevels`
// joins them for the page. An instrument the feed does not carry is ignored rather than invented.
function joinLevels(feed, levelsJson) {
  const bySymbol = {};
  (Array.isArray(levelsJson?.instruments) ? levelsJson.instruments : []).forEach(entry => {
    if (entry && typeof entry.symbol === "string") bySymbol[entry.symbol] = entry;
  });
  const instruments = (Array.isArray(feed?.instruments) ? feed.instruments : []).map(instrument => {
    const marked = bySymbol[instrument?.symbol];
    if (!marked) return instrument;
    return { ...instrument, levels: levelsFor(marked) };
  });
  return { instruments, levels_generated_at_utc: levelsJson?.generated_at_utc ?? null };
}


// Which of the two prices a closed trade left at: the one it was placed with, or its take-profit. The exit
// price is the one price the position closed at, and the two it could have closed at are the ones placed with
// it - the exit sits nearer exactly one of them, which is the price the market reached first. A trade that
// ended away from both is a hand close if it was not the stop, and `other` is what says so.
function exitEnding(row) {
  const exit = Number(row?.price_close);
  if (!Number.isFinite(exit)) return null;
  const distance = price => {
    const value = price === null || price === undefined || price === "" ? Number.NaN : Number(price);
    return Number.isFinite(value) ? Math.abs(exit - value) : Number.POSITIVE_INFINITY;
  };
  const toTarget = distance(row?.take_profit);
  const toStop = distance(row?.stop_loss);
  if (!Number.isFinite(toTarget) && !Number.isFinite(toStop)) return null;
  if (toTarget < toStop) return "target";
  if (toStop < toTarget) return "stop";
  return "other";
}

// Whether the account's own record of a closed trade shows it leaving at its target rather than at its stop. A
// trade that ended away from both is not read as having taken its target: this reading is what ends a trade's
// life for the day at its target, and the separate hand-close reading below is what ends it when a person did.
function closedAtItsTarget(row) {
  return exitEnding(row) === "target";
}

// The trade each pair already has on: the level its newest ticket was placed at - the level it was triggered on -
// and whether the evidence says that trade is over. The user corrected this on 2026-10-05, in his own words: "It
// should have re-entered at the same level it originally was triggered on until price crosses the next level.
// Until the next level as crossed the trigger level is the main entry level and you re-enter on that level until
// either the direction changes or TP is hit at which point you wait for the next day." So a pair with a trade on is
// not read for a fresh crossing at all: the level it was triggered at is the entry level, and what this loop
// watches is the endings the user has stated.
//
// Those endings, as the account and the artifacts state them:
//
//   the direction changes   the call the ticket was left for is gone, or is the other side. This is the reading
//                           `reviewPendings` drops a working limit on, taken from the same artifact.
//   the target is taken     the account's own record of the trade shows it closed at its own take-profit, which
//                           is what `closedAtItsTarget` reads.
//   the target is reached   the market has arrived at the target this trade aims at while its entry is still a
//                           working limit rather than a position - the invalidation the user stated on
//                           2026-10-06: "wait for it to be hit or invalidated either by price hitting the TP
//                           without it touching the limit". One reading of "the target has been reached", shared
//                           with `reviewPendings` through `marketHasReached`, so the limit and the level's turn
//                           end together rather than a run apart.
//
// Nothing else ends a level, and the user ruled that in his own words: the levels are permanent, activated by the
// 5m deviation that confirmed the call, still active after a stop is hit and re-armed when a 5m candle deviates
// at them again, deactivated only by the take-profit or a change of direction. So a candle finishing beyond the
// level's own target line ends nothing: the level waits for price to come back to it, which the `resting`
// reading below is what decides can happen at all.
//
// A trade that has ended is not re-entered: the level's turn is over, and what opens the next ticket is the rule's
// own crossing again. A trade that is still the pair's own carries the ticket this loop would put back, priced from
// the level it was triggered at through the module's `reentryPlan`, plus one fact this file can see and the module
// cannot: whether a limit at that level can rest where the market is now. The comparison the tool makes when it
// refuses - a buy limit at or above the market is a buy now, a sell limit at or below it is a sell now - is stated
// here only so a doomed ticket is not sent every five minutes. The tool stays the authority on the send, and an
// unreadable quote leaves this reading null so the attempt is made and answered there.
//
// There is no candle reading left in this function: it is the state file and the account's record alone, which is
// what the permanence ruling leaves.
function tradeCycles({
  state,
  directions = {},
  joined,
  closedTrades = [],
  magic = ORDER_MAGIC,
  grid = DEFAULT_GRID,
  rMultiple = DEFAULT_R_MULTIPLE,
  reentryCrossing = false,
  reentrySequence = false,
  requireDeviation = false,
  blind = false,
  // The account's own working orders and positions as this run read them, tickets of every magic: the blind lane
  // asks which of its tickets are still on the account, so a trade whose level the market has left behind and whose
  // ticket the account no longer carries is read as ended rather than as still standing. Null when the caller made
  // no such read, and then nothing about the account is inferred.
  accountRows = null,
  callSealedMs = {},
  nowMs = null
} = {}) {
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const instrumentBySymbol = new Map(instruments.filter(row => row?.symbol).map(row => [row.symbol, row]));
  const ours = (Array.isArray(closedTrades) ? closedTrades : []).filter(
    row => Number(row?.magic) === magic && String(row?.comment || "").startsWith(COMMENT_PREFIX)
  );
  // Every act this lane wrote down that took a ticket out by hand: the closes and cancellations of an ask or a
  // hand run, and the answers to close requests that say one landed. They are what lets a trade a person ended
  // be recognised even when the account's own record is not in the snapshot's window.
  const manualEnds = (Array.isArray(state?.closes) ? state.closes : [])
    .concat(Array.isArray(state?.cancellations) ? state.cancellations : [])
    .concat(Array.isArray(state?.close_requests) ? state.close_requests : [])
    .filter(row => row && (row.done === true || row.outcome === "closed" || row.outcome === "cancelled"));
  // The limits this lane withdrew because the call they were left for ended. The owner drew the boundary on
  // 2026-11-12: that is not an exit - nothing filled - but it is an event of its own, and the set-up it belonged to
  // ends with it, so the level does not go back on a call that merely reads the same direction again. This is the
  // reading the two 06:11Z replacements of that morning were missing.
  const withdrawnByCall = (Array.isArray(state?.cancellations) ? state.cancellations : [])
    .filter(row => row && row.call_ended === true);
  // One row per pair: the newest ticket this loop placed on it. Everything older is the same trade put back, or a
  // trade that has already been answered, and the account itself is the live fact about what is still working.
  const newest = new Map();
  (Array.isArray(state?.placements) ? state.placements : [])
    .filter(row => row?.placed === true && row?.symbol)
    .forEach(row => {
      const previous = newest.get(row.symbol);
      if (previous && (Date.parse(previous?.placed_at_utc || "") || 0) > (Date.parse(row?.placed_at_utc || "") || 0)) return;
      newest.set(row.symbol, row);
    });
  const cycles = new Map();
  for (const [symbol, row] of newest) {
    cycles.set(symbol, tradeCycle(symbol, row, {
      directions,
      instrument: instrumentBySymbol.get(symbol) || null,
      closedTrades: ours,
      manualEnds,
      // The lane's own rule, so the ticket put back at the level is priced by the ladder and the multiple
      // that lane trades rather than by the defaults lane 1 answers to. Lane 1 names neither flag and gets
      // the defaults it has always had.
      grid,
      rMultiple,
      // And whether the level has to be crossed afresh before the ticket goes back: only the lane that asks
      // for it reads the bars here, and `nowMs` is what keeps a candle still forming out of that read. The
      // instants the window can open on travel beside it: the seal of the call now published for the pair.
      reentryCrossing,
      // And whether that gate's window is the session rather than the exit: the same three legs, judged on the
      // candles this session published, so a dip that began before the previous exit still counts.
      reentrySequence,
      // And whether that crossing has to be a reclaim of the level rather than the first crossing of it.
      requireDeviation,
      // This lane reads no Layer 1 call, so a call that has gone or turned is not one of the ways its trades end.
      blind,
      // Which tickets the account itself still carries, so a trade the record no longer covers is not left standing
      // on a level the market has already left.
      ours: accountRows,
      withdrawnByCall,
      callSealedMs,
      nowMs
    }));
  }
  return cycles;
}

// The trade row the log carries beside a decision and in its own block: the level it was triggered at, the target
// it aims at, the ticket this loop placed for it, and which of the user's endings - if any - has happened.
function tradeSummary(cycle) {
  return {
    side: cycle.side,
    trigger_level: cycle.trigger_level,
    target: cycle.target,
    signal_time_utc: cycle.signal_time_utc,
    placed_at_utc: cycle.placed_at_utc,
    order_ticket: cycle.order_ticket,
    market: cycle.market,
    exit_price: cycle.exit_price,
    resting: cycle.resting,
    target_reached: cycle.target_reached,
    ended: cycle.ended,
    ended_by: cycle.ended_by,
    blind: cycle.blind === true,
    // Which call answer ended it - a call that turned or one whose limit was withdrawn unfilled - and the limit
    // that came out, because the owner asked for the withdrawal to be its own event in the log rather than a
    // second kind of exit.
    ended_call: cycle.ended_call ?? null,
    withdrawn: cycle.withdrawn ?? null,
    // The account's own close of the previous attempt on this level - the instant the crossing window opens - and
    // the crossing it waited for, when the lane asks for one, so one log line states the previous exit, the candle
    // that re-armed the level and the ticket that followed, which is the set-up the owner checks.
    last_exit_utc: cycle.last_exit_utc ?? null,
    call_sealed_utc: cycle.call_sealed_utc ?? null,
    crossing: cycle.crossing ?? null,
    reason: cycle.reason
  };
}

// What is true of a pair's trade right now, in one sentence: either what keeps it alive, or which of the endings
// that are the user's own has happened. The words are this lane's own, so the log reads the same way when a trade
// is standing, when its call has gone, when its target has been taken and when its target has been reached by a
// market that never touched the entry.
function tradeReason({ symbol, asset, side, trigger, target, direction, endedBy, settled, stopExit, ticketNumber, exitPrice, withdrawn, blind } = {}) {
  if (blind) {
    // The blind lane's own words: no call is read, so nothing here can be said in terms of one. The level stands
    // until the trade it belongs to is over; the pair is re-selected on that event rather than the next day.
    if (!endedBy) {
      return `The blind lane's trade ${symbol} was triggered at ${trigger} and is still the pair's own: its target sits at ${target}, the level is permanent, and no Layer 1 call is read on this lane, so the trade stands until that target is taken, its own stop is filled or a hand ends it. The entry stays at that same level until a fresh three-leg deviation re-arms it.`;
    }
    if (endedBy === "target-fill") {
      return `The blind lane's trade at ${trigger} has taken its target: the account's own record shows ${symbol} closing at ${settled?.price_close}, its own take-profit, so this pair's turn on these two lines is over and the next two lines are selected again.`;
    }
    // A stop is the other price the account can answer a trade at, and on this lane it is an ending rather than a
    // level to stand on: the pair's turn at that line is over, so the two lines are selected again and the next
    // three-leg deviation - on either of them - is what opens the next ticket. Left standing instead, the stopped
    // rung was handed back to the entry path run after run (EURUSD and US100.cash from 2026-11-16, XAUUSD from
    // 2026-11-18) and every deviation confirmed on the pair's new lines was refused against that old level.
    if (endedBy === "stop-fill") {
      return `The blind lane's trade at ${trigger} was closed at its own stop: the account's own record shows ${symbol} closing at ${stopExit?.price_close}, away from its take-profit at ${target}, so this trade is over and the two lines are selected again - the next three-leg deviation on either of them opens the next ticket rather than the level being put back as it stood.`;
    }
    // The same ending read off the account when the record no longer carries the trade: a limit whose level the
    // market has left behind, with no working order or position of this loop's own behind it, is an entry that has
    // been and gone. Nothing about it is on the account, so nothing of it is put back.
    if (endedBy === "entry-gone") {
      return `The blind lane's trade at ${trigger} is no longer on the account: ticket ${ticketNumber ?? "it was placed with"} is neither a working order nor an open position of this loop's, and ${side === "long" ? "the ask" : "the bid"} at ${exitPrice} is already past ${trigger}, so a limit there would not be a limit. Nothing filled and nothing stands, so this trade is over and the pair is selected again for its next deviation.`;
    }
    if (endedBy === "target-touched") {
      return `The blind lane's trade at ${trigger} has had its target reached without its entry filling: ${side === "long" ? "the bid" : "the ask"} is ${exitPrice} and the target this ticket was aiming at is ${target}, so the move the level was waiting for has happened without this entry and the pair is selected again for the next deviation.`;
    }
    return `The blind lane's trade at ${trigger} was taken out by hand, and a ticket a person closed is not one this loop puts back: the level waits for a fresh three-leg deviation at a new candle rather than reopening the trade someone chose to end.`;
  }
  if (!endedBy) {
    return `The trade ${symbol} was triggered at ${trigger} is still the pair's own: the call it was left for reads ${direction ? `"${direction}"` : "no direction"} and stands as a ${side} call, and the level is permanent, so it goes on standing with its target at ${target} until that target is taken or the call changes direction. The entry stays at that same level.`;
  }
  if (endedBy === "call" && withdrawn) {
    return `The call this trade was left for ended and its limit at ${withdrawn.entry ?? trigger} was taken back out unfilled (ticket ${withdrawn.ticket ?? "unstated"}): nothing filled, so this is a withdrawal rather than an exit, and the set-up it belonged to is over - Layer 1 now reads ${direction ? `"${direction}"` : "no direction"} for ${asset || symbol}, and a call published now, even one in the same direction, needs a crossing of its own at ${trigger} before a limit goes back there.`;
  }
  if (endedBy === "call") {
    return `The call this trade was left for has ended: Layer 1 now reads ${direction ? `"${direction}"` : "no direction"} for ${asset || symbol}, which is not a ${side} call standing, so the trade at ${trigger} has nothing left to be in and the level is not re-entered.`;
  }
  if (endedBy === "target-fill") {
    return `The trade at ${trigger} has taken its target: the account's own record shows ${symbol} closing at ${settled?.price_close}, its own take-profit, so the level's turn is over and the next day is what this pair waits for.`;
  }
  if (endedBy === "hand-close") {
    return `The trade at ${trigger} was taken out by hand, not by its stop and not at its target, and a ticket a person closed is not one this loop puts back: the level waits for the rule's own crossing at a fresh bar rather than reopening the trade someone chose to end.`;
  }
  if (endedBy === "target-touched") {
    return `The trade at ${trigger} has had its target reached without its entry filling: ${side === "long" ? "the bid" : "the ask"} is ${exitPrice} and the target this ticket was left aiming at is ${target}, so what the level was waiting for has already happened without this entry, the level's turn is over for now, and a fresh crossing is what would open the next one.`;
  }
}

// One pair's trade, from the ticket this loop placed on it. Split out of `tradeCycles` only so this file keeps one
// function per idea: everything below is the arithmetic of reading the two artifacts and the account's record.
function tradeCycle(symbol, row, {
  directions = {},
  instrument = null,
  closedTrades = [],
  manualEnds = [],
  grid = DEFAULT_GRID,
  rMultiple = DEFAULT_R_MULTIPLE,
  reentryCrossing = false,
  reentrySequence = false,
  requireDeviation = false,
  blind = false,
  // The account's own working orders and positions for this loop, when the run made that read: the blind lane asks
  // it which tickets are still standing, because a limit whose level the market has left behind and whose ticket
  // the account no longer carries is an entry that has been and gone. Left null by a caller that made no such read,
  // and then nothing on the account is inferred.
  ours = null,
  withdrawnByCall = [],
  callSealedMs = {},
  nowMs = null
} = {}) {
  const asset = row?.asset || instrument?.dashboard_asset || null;
  const side = row?.side === "short" ? "short" : "long";
  const trigger = Number(row?.level ?? row?.entry);
  const entryIsPrice = Number.isFinite(trigger);
  const placedTicket = row?.order_ticket === undefined || row?.order_ticket === null
    ? null
    : Number(row.order_ticket);
  // The ladder the lane trades: the marked one for lane 1, and the marked one with its midpoints for the
  // second account. The target stated beside the trade has to come off the same grid the ticket is priced
  // on, or the row would read as aiming at a line the loop would never send.
  const levels = strategy.gridLevels(instrument?.levels, grid);
  const point = instrument?.point ?? null;
  const direction = directions && typeof directions === "object" ? directions[asset] : null;
  const callSide = strategy.sideForDirection(direction);
  const placedAtMs = Date.parse(row?.placed_at_utc || "") || null;
  // The limit this trade's newest ticket left working and this lane took back unfilled because the call it waited
  // on ended. Nothing filled, so it is not an exit - and the set-up it belonged to is over all the same: a call
  // published afterwards needs a crossing of its own before a ticket goes back at this level, even when it reads
  // the same direction. The owner drew that boundary on 2026-11-12, and the pair the 06:11Z run replaced is the
  // case he named. Matched on the ticket the loop placed, and falling back to the instant it was placed for rows
  // that do not carry one.
  const withdrawn = (Array.isArray(withdrawnByCall) ? withdrawnByCall : []).find(entry => {
    if (!entry || entry.symbol !== symbol) return false;
    if (placedTicket !== null && Number.isFinite(placedTicket) && Number(entry.ticket) === placedTicket) return true;
    const when = Date.parse(entry.cancelled_at_utc || entry.decided_at_utc || "") || 0;
    return placedAtMs !== null && when >= placedAtMs;
  }) || null;
  const level = entryIsPrice
    ? side === "long"
      ? strategy.nearestAbove(levels, trigger)
      : strategy.nearestBelow(levels, trigger)
    : null;
  const target = level ? Number(level.price) : null;
  // The trade this ticket produced, when the account has finished one: a record opened at or after the ticket was
  // placed. A ticket that never filled has no such record, which is the same fact as a position still being open -
  // and in both cases the trade is still the pair's own and the limit belongs back at the level.
  const settled = placedAtMs === null
    ? null
    : closedTrades.find(entry =>
        entry?.symbol === symbol
        && (Date.parse(entry?.opened?.time_utc || "") || 0) >= placedAtMs
        && closedAtItsTarget(entry)
      ) || null;
  // A trade that ended by a person rather than by the market, read two ways so neither the page nor the
  // account's own record has to be the only witness. The account's record says it left away from both its
  // stop and its target; this lane's own state says a close or a cancellation was written for this ticket or
  // symbol after it was placed. Either one ends the trade here, because a ticket a person took out is not one
  // this loop puts back - that is the whole difference between a stop, which the rule re-arms, and a hand.
  const closedByHand = placedAtMs === null
    ? null
    : closedTrades.find(entry =>
        entry?.symbol === symbol
        && (Date.parse(entry?.opened?.time_utc || "") || 0) >= placedAtMs
        && exitEnding(entry) === "other"
      ) || null;
  const askedByHand = (Array.isArray(manualEnds) ? manualEnds : []).find(entry => {
    if (!entry || entry.symbol !== symbol) return false;
    if (placedTicket !== null && Number.isFinite(placedTicket) && Number(entry.ticket) === placedTicket) return true;
    const when = Date.parse(entry.done_at_utc || entry.answered_at_utc || "") || 0;
    return placedAtMs !== null && when >= placedAtMs;
  }) || null;
  const quote = instrument?.quote && typeof instrument.quote === "object" ? instrument.quote : null;
  const bid = Number(quote?.bid);
  const ask = Number(quote?.ask);
  // The price a market order of this side would take, which is the reference the tool refuses a limit against.
  const market = side === "long" ? ask : bid;
  const resting = Number.isFinite(market) && entryIsPrice
    ? side === "long"
      ? trigger < market
      : trigger > market
    : null;
  // The account's own record of this ticket's trade ending at its stop. A stop is not one of the endings the two
  // called lanes read - their level goes back while the call stands - but on the blind lane it is the market's own
  // answer to the level, and the pair's turn there is over. What standing on a stop cost, from the pulled window:
  // EURUSD's ticket 200695485 stopped at 1.10115 and US100.cash's 200695492 at 27697.63 on 2026-11-16, XAUUSD's
  // 201323839 at 3840.21 on the 18th - and every run after them read the old level and the old side as still the
  // pair's own, so the deviations confirmed on the pair's *new* lines (EURUSD's long at 1.09782, XAUUSD's short at
  // 3783.11 on the 18th) were answered with a ticket at the old level and refused as resting on the wrong side of
  // the market. The trade is the level's, so it ends where the level's own stop is filled.
  const stopExit = blind
    ? closedTrades.reduce((latest, entry) => {
        if (placedAtMs === null || entry?.symbol !== symbol) return latest;
        if ((Date.parse(entry?.opened?.time_utc || "") || 0) < placedAtMs) return latest;
        if (exitEnding(entry) !== "stop") return latest;
        const closedAt = Date.parse(entry?.closed?.time_utc || "");
        if (!Number.isFinite(closedAt)) return latest;
        const latestAt = latest ? Date.parse(latest?.closed?.time_utc || "") || 0 : null;
        return latestAt === null || closedAt > latestAt ? entry : latest;
      }, null)
    : null;
  // And the same ending read off the account rather than off its history, for a stop older than the closed-trade
  // window the feed states: the ticket this trade was placed with is not among this loop's own working orders or
  // positions, and the market is on the far side of its level, so a limit there would be a market order and no
  // position carries it. Either the entry filled and the trade left, or it never filled at all - in both cases
  // nothing of this trade is on the account. `ours` is null when the run made no read, and then nothing is inferred.
  const ownTickets = Array.isArray(ours)
    ? new Set(ours.map(entry => Number(entry?.ticket)).filter(value => Number.isFinite(value)))
    : null;
  const heldByAccount = ownTickets !== null && placedTicket !== null && ownTickets.has(placedTicket);
  const entryGone = blind
    && ownTickets !== null
    && placedTicket !== null
    && resting === false
    && !heldByAccount;
  // The instant the trade ended, for a record that no longer carries it: the run that first saw the account without
  // it is the only witness left, and the pair's re-selection reads a time rather than a boolean.
  const stopExitMs = stopExit
    ? Date.parse(stopExit?.closed?.time_utc || "") || null
    : entryGone
      ? (Number.isFinite(Number(nowMs)) ? Number(nowMs) : null)
      : null;
  // The user's endings: a call that has gone or turned, the account's own record of the take-profit being taken,
  // and - added on 2026-10-06 - a market that has reached this trade's target while its entry is still only a
  // working limit. That last one is the invalidation the user stated ("wait for it to be hit or invalidated either
  // by price hitting the TP without it touching the limit"): a limit the terminal still reports as working has not
  // filled, so a market at the target has made the move the level was left for without the entry, and the level's
  // turn is over. A candle finishing beyond the target's line is still deliberately not one of them: what is read
  // is the price the target sits at being reached, not a bar's close.
  const targetReached = marketHasReached(side, target, instrument, placedAtMs) === true;
  const exitPrice = exitPriceFor(side, instrument);
  // On the blind lane there is no call to end a trade with: the two live lanes read a call that has gone or turned
  // as the end of the set-up, and this lane never had one. Its trades end where the owner said they do - the target
  // taken, the target reached without a fill, or a hand - and, since 2026-11-19, at the trade's own stop as well
  // (`stopExit`, and `entryGone` for a ticket the account no longer carries): a stop is the market answering the
  // level, so the pair's turn at that line is over and the level is re-armed by the next three-leg deviation rather
  // than by a put-back at the price the market has already left.
  const callEnded = !blind && (!callSide || callSide !== side);
  const endedBy = callEnded
    ? "call"
    : !blind && withdrawn
      ? "call"
      : askedByHand || closedByHand
        ? "hand-close"
        : settled
          ? "target-fill"
          : stopExit
            ? "stop-fill"
            : entryGone
              ? "entry-gone"
              : targetReached
                ? "target-touched"
                : null;
  // The exit that ended the previous attempt on this level: the account's own close of the position the newest
  // ticket produced. A ticket that never filled has no such close, and a trade with no exit on it asks the
  // candles nothing - there is nothing the level would be re-armed after.
  const lastExitMs = closedTrades.reduce((latest, entry) => {
    if (placedAtMs === null || entry?.symbol !== symbol) return latest;
    if ((Date.parse(entry?.opened?.time_utc || "") || 0) < placedAtMs) return latest;
    const closedAt = Date.parse(entry?.closed?.time_utc || "");
    if (!Number.isFinite(closedAt)) return latest;
    return latest === null || closedAt > latest ? closedAt : latest;
  }, null);
  // The same instant as a trade whose exit the record no longer carries: the run that found its ticket gone from the
  // account is the window's own witness, and the pair's re-selection has to read a time.
  const exitMs = stopExitMs === null || (lastExitMs !== null && lastExitMs >= stopExitMs) ? lastExitMs : stopExitMs;
  // Lane 2's correction of 2026-11-11, tightened on 2026-11-12 and asked for with --reentry-crossing: the newest
  // two completed M5 candles have to straddle the level - the one before the newest at or on the near side of it,
  // the newest at least a point beyond it - and the newest of the two has to *close* after the window opens. The
  // window opens on the later of two instants: the exit that ended the previous attempt on this level, and the
  // seal of the call now published for the pair. The second one is the owner's sentence of 2026-11-12, "when a new
  // call arrives, even in the same direction, require a fresh qualifying crossing under that call": a crossing
  // that happened under the call before it cannot re-arm the level under this one. Read from the same bars the
  // fresh path reads; a lane that does not ask for it reads nothing here and puts its level back whatever the
  // candles are doing.
  //
  // --require-deviation asks for the same read, because that rule can only be answered from the newest completed
  // candle: the deviation is a close at least a point beyond the line before the reclaiming close, so a put-back
  // that replayed an older bar could not state which candle it was judging and the owner's "use the newest
  // completed M5 reclaim candle once" would have no meaning on this path. Asking for the deviation therefore asks
  // for the crossing, and the 13:46Z put-back of 2026-11-13 - which replayed a 06:40 close - is refused by it.
  const crossingRequired = reentryCrossing === true || requireDeviation === true || reentrySequence === true;
  const sealedMs = Number.isFinite(Number(callSealedMs?.[asset])) ? Number(callSealedMs[asset]) : null;
  // --reentry-sequence opens the window at the first candle of the session rather than at the exit that ended the
  // previous attempt, and only when neither of the stricter flags is asked for. The owner's sentence of 2026-12-01
  // is the reason: "the full M5 leave-and-reclaim sequence must be complete before entry, but its dip need not
  // start after the previous exit". The three legs are still the module's own reading - the level held, left, and
  // reclaimed, all in one session - and what moves is only the instant the window opens: the exit is no longer
  // part of the question, so the dip that preceded it is evidence rather than a stale crossing. On 2026-11-30 this
  // is the reading that refuses the 13:24Z fill (no close under the level behind it) while keeping the 15:10Z and
  // 18:01Z fills, whose dips began nine and five minutes before the exits they followed.
  const sequenceWindow = reentrySequence === true && reentryCrossing !== true && requireDeviation !== true;
  const sessionMs = sequenceWindow ? strategy.sessionStartMs(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()) : null;
  const exitWindowStart = exitMs === null ? sealedMs : sealedMs === null ? exitMs : Math.max(exitMs, sealedMs);
  const windowStart = sequenceWindow ? sessionMs : exitWindowStart;
  const windowBasis = sequenceWindow
    ? (sessionMs === null ? null : "session")
    : exitMs === null
      ? (sealedMs === null ? null : "call")
      : sealedMs !== null && sealedMs > exitMs
        ? "call"
        : "exit";
  const crossing = crossingRequired && !endedBy
    ? windowStart === null
      // No exit on the ticket and no readable seal on the call: the two candles can still be read, but nothing says
      // which crossing re-arms the level, so the level waits rather than being put back on a window that is missing.
      ? {
          crossed: false,
          bar: null,
          close: null,
          previous_bar: null,
          previous_close: null,
          beyond_points: null,
          since_utc: null,
          since_basis: null,
          reason: sequenceWindow
            ? `The first candle of the session ${Number.isFinite(Number(nowMs)) ? new Date(Number(nowMs)).toISOString() : "this run was read at"} belongs to cannot be stated, so no three-leg sequence completed inside one session can be read: ${symbol} waits rather than putting a ticket back at ${trigger}.`
            : `Neither the instant the previous attempt on ${trigger} ended nor the instant the call now published for ${asset || symbol} was sealed can be read, so no crossing since either can be stated: ${symbol} waits rather than putting a ticket back at ${trigger}.`
        }
      : (sequenceWindow ? strategy.reclaimSequence : strategy.crossedSince)({
          side,
          level: trigger,
          bars: instrument?.m5?.bars,
          sinceMs: windowStart,
          point,
          nowMs,
          // The gate is asked for above; the crossing it reads is judged by the entry signature every lane now
          // trades, so the reclaim legs apply whenever a lane asks to read the candles here at all.
          requireDeviation: true,
          symbol
        })
    : null;
  // The ticket a standing trade is put back with, priced from the level it was triggered on. The level is handed
  // in already gridded above, so the plan is asked for the raw ladder with the lane's own grid and multiple -
  // until 2026-11-11 this call passed neither, and every put-back was priced at five to one on the marked ladder
  // whatever lane asked for it. The arithmetic is the same with or without the crossing gate; what the gate
  // changes is whether the ticket is stated at all.
  const plan = endedBy
    ? null
    : strategy.reentryPlan({ symbol, side, entry: trigger, levels: instrument?.levels, point, grid, rMultiple });
  const ticket = crossing && !crossing.crossed
    ? { stage: "waiting", plan: null, reason: crossing.reason }
    : plan;
  return {
    symbol,
    asset,
    side,
    trigger_level: entryIsPrice ? trigger : null,
    target,
    target_level: level ? { ...level } : null,
    signal_time_utc: row?.signal_time_utc ?? null,
    placed_at_utc: row?.placed_at_utc ?? null,
    order_ticket: row?.order_ticket ?? null,
    ended: Boolean(endedBy),
    ended_by: endedBy,
    // Which rule ended it: on the blind lane no Layer 1 call is read, so "the call has ended" is not an ending this
    // trade can have and the log says so rather than leaving a reader to infer it from a null direction.
    blind: blind === true,
    // Which ending the call answer is: a call that has turned or gone is `turned`, and a limit withdrawn unfilled
    // because its call ended while a new call reads the same direction is `withdrawn`. Both end the set-up; the log
    // says which one it was, because the owner asked for the withdrawal to be kept separate from an exit.
    ended_call: endedBy !== "call" ? null : withdrawn ? "withdrawn" : "turned",
    // The limit this lane withdrew unfilled, when the trade it belonged to was ended by that withdrawal rather than
    // by the call reading alone: which ticket came out, at which level and when. Null on every other trade.
    withdrawn: endedBy === "call" && withdrawn
      ? {
          ticket: withdrawn.ticket ?? null,
          level: Number.isFinite(Number(withdrawn.entry)) ? Number(withdrawn.entry) : null,
          cancelled_at_utc: withdrawn.cancelled_at_utc ?? null,
          reason: withdrawn.reason ?? null
        }
      : null,
    target_reached: targetReached,
    exit_price: exitPrice,
    reason: tradeReason({ symbol, asset, side, trigger, target, direction, endedBy, settled, stopExit, ticketNumber: placedTicket, exitPrice, withdrawn, blind }),
    // The ticket this loop would put back, and the module's own words for why it is not a ticket at all when the
    // ladder cannot price one - no line marked beyond the level, or a stop the instrument's grid cannot hold.
    ticket: ticket && ticket.stage === "confirmed" ? ticket.plan : null,
    ticket_stage: ticket ? ticket.stage : null,
    ticket_reason: ticket ? ticket.reason : null,
    // Which candle re-armed the level, or the instant the window opened rather than a ticket: the log line is read
    // by the owner to check the set-up in front of the ticket, so the exit time it is measured from travels with
    // the crossing itself rather than only inside it.
    last_exit_utc: exitMs === null ? null : new Date(exitMs).toISOString(),
    call_sealed_utc: sealedMs === null ? null : new Date(sealedMs).toISOString(),
    // The crossing the put-back waited for, when the lane asks for one: the two newest completed candles the gate
    // compares - the one on the near side and the one beyond - the instant the window opened and which of the two
    // instants opened it. Null on a lane that puts its level back whatever the candles are doing.
    crossing: crossing
      ? {
          crossed: crossing.crossed === true,
          bar_time_utc: crossing.bar?.time_utc ?? null,
          close: crossing.close ?? null,
          previous_bar_time_utc: crossing.previous_bar?.time_utc ?? null,
          previous_close: crossing.previous_close ?? null,
          beyond_points: crossing.beyond_points ?? null,
          since_utc: crossing.since_utc ?? null,
          since_basis: crossing.since_basis ?? windowBasis ?? null,
          reason: crossing.reason ?? null
        }
      : null,
    resting,
    market: Number.isFinite(market) ? market : null,
    resting_reason: resting === false
      ? `The level this trade was triggered at, ${trigger}, is on the far side of the market (${market}) for a ${side} entry: a ${side === "long" ? "buy" : "sell"} limit at that level would be a ${side === "long" ? "buy" : "sell"} now, so the retrace it waits for has already happened and this pair waits for the price to trade back to ${trigger}.`
      : null
  };
}

// The price a position of this side would close at: a long's take-profit is taken at the bid and a short's at the
// ask. `null` when the snapshot carries no readable quote, which is not a reading that may end anything.
function exitPriceFor(side, instrument) {
  const quote = instrument?.quote && typeof instrument.quote === "object" ? instrument.quote : null;
  const price = Number(side === "long" ? quote?.bid : quote?.ask);
  return Number.isFinite(price) ? price : null;
}

// A readable instant, or null. `Number(null)` and `Number("")` are both 0, and 0 is 1970 rather than "no instant at
// all": a window opened there would read every bar the snapshot carries, which is the reading this whole file exists
// to keep out of a trade's own rungs and out of a session's retirement.
function instantMs(value) {
  if (value === null || value === undefined || value === "") return null;
  const at = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isFinite(at) ? at : null;
}

// The bars a window may be read from, and the one rule every reading in this file shares: a bar is evidence only
// when the snapshot dates it at or after the instant the window opens, and a bar whose time cannot be read is not
// evidence at all - nothing here can put it on the right side of that instant. An unknown window is therefore an
// empty window rather than every bar the snapshot carries, which is the difference between "the market has been
// there since this position filled" and "the market was there at some point in the snapshot".
function barsSince(instrument, sinceMs) {
  const bars = Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [];
  const from = instantMs(sinceMs);
  if (from === null) return [];
  return bars.filter(bar => {
    const at = Date.parse(bar?.time_utc || "");
    return Number.isFinite(at) && at >= from;
  });
}

// Whether the market has already reached a price an entry was aimed at, asked for the side that would be exiting
// there, so the price that decides it is the one a position of that side closes at. One function, so the review of
// a working limit and the reading of the trade that limit belongs to cannot disagree about what "the target has
// been reached" means.
//
// Two readings, because a take-profit is a price the market only has to touch and this loop samples every five
// minutes: the snapshot's own quote first, and then - for a touch that happened between two runs - the extreme of
// every M5 bar the window carries. A long's target is reached at the bar's high, a short's at its low, which is
// the side a take-profit is taken on. The answer is `null` when neither reading is available, which is not a
// reading that may end anything.
function marketHasReached(side, price, instrument, sinceMs = null) {
  if (price === null || price === undefined || price === "") return null;
  const target = Number(price);
  if (!Number.isFinite(target)) return null;
  const exitPrice = exitPriceFor(side, instrument);
  if (exitPrice !== null && (side === "long" ? exitPrice >= target : exitPrice <= target)) return true;

  const window = barsSince(instrument, sinceMs);
  if (!window.length) return exitPrice === null ? null : false;
  return window.some(bar => {
    const extreme = Number(side === "long" ? bar?.high : bar?.low);
    if (!Number.isFinite(extreme)) return false;
    return side === "long" ? extreme >= target : extreme <= target;
  });
}

// The furthest price a position of this side has seen inside the window: the price a position of that side would
// close at, and the extreme of every M5 bar the window carries - a long's high and a short's low, the way a target
// is read - so a run that samples every five minutes does not miss a spike between two of them. One function, so
// the trail and the target cannot disagree about how far the market has run.
//
// The quote is always inside the window: it is a reading of this instant, and every instant this function is asked
// about is in the past. The bars are inside it only when the snapshot dates them at or after the window opens, and
// a window that cannot be dated contributes no bars at all - which is what keeps a limit's own pre-fill prices out
// of the risk a filled position is managed against.
function marketExtreme(side, instrument, sinceMs = null) {
  const quote = exitPriceFor(side, instrument);
  const seen = barsSince(instrument, sinceMs)
    .map(bar => Number(side === "long" ? bar?.high : bar?.low))
    .filter(value => Number.isFinite(value));
  if (quote !== null) seen.push(quote);
  if (!seen.length) return null;
  return side === "long" ? Math.max(...seen) : Math.min(...seen);
}

// The M5 candle an instant falls inside, as the snapshot dates it: the bar that opens at or before the instant and
// before the next one opens. It is the one bar a fill cannot be read through - inside a five-minute candle the prices
// either side of a fill cannot be told apart - so it is named on the row rather than silently dropped, and the reading
// that follows this file's rule starts at that bar rather than being presented as if the fill came before it.
function fillCandle({ instrument, fillMs } = {}) {
  const at = instantMs(fillMs);
  if (at === null) return null;
  const bars = Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [];
  const containing = bars.find(bar => {
    const startsAt = Date.parse(bar?.time_utc || "");
    return Number.isFinite(startsAt) && startsAt <= at && startsAt + BAR_SECONDS * 1000 > at;
  });
  if (!containing) return null;
  const startsAt = Date.parse(containing.time_utc);
  return {
    time_utc: new Date(startsAt).toISOString(),
    closes_at_utc: new Date(startsAt + BAR_SECONDS * 1000).toISOString(),
    high: Number.isFinite(Number(containing.high)) ? Number(containing.high) : null,
    low: Number.isFinite(Number(containing.low)) ? Number(containing.low) : null,
    // The fill sits somewhere inside it, so neither extreme can be dated against the fill: the bar is recorded and
    // left out of the window rather than read as post-fill evidence.
    ambiguous: true
  };
}

// The furthest price an earlier run of this loop saw and wrote down, when that sighting is evidence for this position:
// it has to be for this same ticket, and it has to be dated at or after the fill, because a sighting from before the
// fill is a limit's own pre-entry price rather than this trade's run. This is how a reading taken inside the fill candle
// survives the moment that candle is no longer in the snapshot, and how a rung already set is not lost to a later run
// whose window has moved past the price that set it. It never *decides* anything on its own: it joins the same
// `bestOfReadings` the bars and the quote feed, so the rungs still need the market to have reached them.
function storedSighting({ fillMs, state, ticket } = {}) {
  const at = instantMs(fillMs);
  const row = state?.fills && typeof state.fills === "object" ? state.fills[String(ticket)] : null;
  const best = row?.best && typeof row.best === "object" ? row.best : null;
  const price = Number(best?.price);
  const seenAt = instantMs(best?.at_utc);
  if (!Number.isFinite(price) || seenAt === null) return { price: null, at_utc: null, basis: null, refusal: null };
  if (at === null) {
    return {
      price: null,
      at_utc: best.at_utc ?? null,
      basis: best.basis ?? null,
      refusal: `ticket ${ticket} carries a recorded sighting of ${price} at ${best.at_utc}, but this run cannot date the fill, so it cannot tell whether that price was printed before it or after it`
    };
  }
  if (seenAt < at) {
    return {
      price: null,
      at_utc: best.at_utc ?? null,
      basis: best.basis ?? null,
      refusal: `ticket ${ticket} carries a recorded sighting of ${price} at ${best.at_utc}, which is before the position filled at ${new Date(at).toISOString()}: a price printed before the fill is not part of this trade's run`
    };
  }
  return { price, at_utc: best.at_utc ?? null, basis: best.basis ?? null, refusal: null };
}

// The best of the readings a position's rungs may be measured from: the bars and the quote this snapshot carries from
// the fill onwards, plus any timestamped sighting an earlier run recorded after the fill. One function, so the trail and
// the post-fill floor cannot disagree about how far the market has run, and so a reading this loop already made cannot
// be undone by the snapshot moving on.
function bestOfReadings({ side, instrument, fillMs, stored = null } = {}) {
  const live = marketExtreme(side, instrument, fillMs);
  const readings = [live, stored === null ? null : Number(stored)].filter(value => Number.isFinite(value));
  if (!readings.length) return null;
  return side === "long" ? Math.max(...readings) : Math.min(...readings);
}

// A price on the grid the symbol itself quotes on, because a stop the terminal is asked for has to land on it: the
// snapshot states the symbol's digits, and a snapshot stating neither digits nor a point leaves this empty rather
// than guessing a scale - a stop rounded to the wrong number of decimals is a level the terminal either refuses or
// reads as somewhere else. The digits come from the feed, which reads them off the terminal's own symbol spec.
function priceOnDigits(instrument, value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const stated = Number(instrument?.digits);
  if (Number.isInteger(stated) && stated >= 0 && stated <= 8) return Number(numeric.toFixed(stated));
  const point = Number(instrument?.point);
  if (!Number.isFinite(point) || point <= 0) return null;
  return Number(numeric.toFixed(Math.max(0, Math.min(8, Math.round(-Math.log10(point))))));
}

// The smallest price step the symbol itself quotes on, which is the grid a stop has to be rounded on: a level
// between two steps is a level the terminal reads as somewhere else. The point comes first because it is the step
// the terminal's own stop distance is counted in; the tick size is the same fallback the digits above take, and a
// snapshot stating neither is not a grid to guess on.
function priceStep(instrument) {
  const point = Number(instrument?.point);
  if (Number.isFinite(point) && point > 0) return point;
  const tick = Number(instrument?.tick_size);
  if (Number.isFinite(tick) && tick > 0) return tick;
  return null;
}

// Which way a working pending order waits, read from the order type the terminal itself reports rather than
// from the state file: the account is the live fact, and a state file that was deleted or pruned must still
// leave a ticket this loop can judge.
function pendingDirection(row) {
  const type = String(row?.type || "");
  if (type.startsWith("ORDER_TYPE_BUY")) return "long";
  if (type.startsWith("ORDER_TYPE_SELL")) return "short";
  return null;
}

// The same question asked of a row the terminal read back, whether it is a working limit or a position: the side
// the account itself states is what is read, and the order's own type is the fallback for a row that states none.
function rowDirection(row) {
  const side = String(row?.side ?? "").toLowerCase();
  if (side === "buy") return "long";
  if (side === "sell") return "short";
  return pendingDirection(row);
}

// Every working pending order of this loop's own, judged against the two things the user ruled on 2026-10-05:
// the entry stands while the directional call it was left for is standing, and it comes out when that call ends or
// turns. That reading is taken from the artifact the rule itself reads - the call through the module's own
// `sideForDirection` - so "the call ended" means here what it means everywhere else in this lane, and this file
// states no rule of its own.
//
// A second reason was added with the trade reading below, because the candles cannot see it: a trade whose target
// has been taken. The account's own record of the ticket closing at its take-profit is what says so - a
// take-profit is a price the market only has to touch, so a trade can be over without any candle finishing past
// the line it sat on, and the limit left under it would then be waiting on a trade that has already been answered.
//
// A third reason was removed on 2026-10-05, and the removal is the user's own ruling rather than a bug fix: the
// levels are permanent. A marked line further out being passed is therefore *not* a reason to take the limit out,
// because the level was activated by its own 5m deviation in line with the call and it stays active until the
// take-profit is taken or the call changes direction. Nothing about a candle's close is read here.
//
// On 2026-10-06 the user stated the same lifetime as the two ways a working limit ends: "you set the limit and
// wait for it to be hit or invalidated either by price hitting the TP without it touching the limit or if the
// directioncal call changed during the day". The third reading below is that sentence's first half, and it is not
// the removed one back again: what is read is the order's own take-profit against the live quote, not a candle
// that finished past a line - a limit the terminal still reports as working has not filled, so a market at its
// target has made the move the entry was left for without the entry, and that is exactly what "invalidated" means
// here. The reading is the same one the trade below ends a level's turn on, through the same helper.
function reviewPendings({ live, joined, calls = {}, cycles = new Map(), magic = ORDER_MAGIC, blind = false, nowMs = null } = {}) {
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const directions = calls?.directions && typeof calls.directions === "object" ? calls.directions : {};
  const orders = (Array.isArray(live?.orders) ? live.orders : []).filter(row => Number(row?.magic) === magic);
  // The window a standing limit's target is judged in: the trading session it is standing in, because the owner's
  // rule of 2026-12-05 is that a target the session has already reached retires the set-up - including a touch
  // that happened before the limit was left. The session's own first instant is the module's, and a run that
  // cannot date the session falls back to the instant the ticket was left rather than to every bar in the
  // snapshot: an undated window is not a window, and a target touched two days ago is not a touch this set-up
  // answered.
  const sessionStart = instantMs(nowMs) === null ? null : strategy.sessionStartMs(instantMs(nowMs));

  return orders.map(row => {
    const side = rowDirection(row);
    const entry = Number(row?.price_open);
    const instrument = instruments.find(candidate => candidate?.symbol === row?.symbol) || null;
    const asset = instrument?.dashboard_asset ?? null;
    const base = {
      ticket: row?.ticket ?? null,
      symbol: row?.symbol ?? null,
      asset,
      side,
      order_type: row?.type ?? null,
      entry: Number.isFinite(entry) ? entry : null,
      decision: "keep",
      reason: null
    };
    const keep = reason => ({ ...base, decision: "keep", reason });
    const drop = (reason, extra = {}) => ({ ...base, decision: "cancel", reason, ...extra });

    if (!side || !Number.isFinite(entry)) {
      return keep(
        `The terminal reports ${row?.symbol} pending order ${row?.ticket} as ${row?.type}, which is not one of the four kinds this loop leaves, so nothing here knows what it waits on: it is left alone.`
      );
    }
    if (!instrument) {
      return keep(
        `The snapshot carries no ${row?.symbol} pair, so neither its call nor its ladder can be read for this entry: it is left where it is rather than removed on a reading that is missing.`
      );
    }
    // The blind lane's two endings, and they are the owner's own list of 2026-11-14: "Cancel it if its target is
    // reached before entry or its entry line is removed." There is no call on this lane, so the two reasons below
    // the call reading in the other lanes - a call that has ended or turned - are reasons this lane cannot have,
    // and a limit whose target is taken or whose line has been unmarked is the whole of its removal.
    if (blind) {
      const ladder = strategy.readLevels(instrument?.levels);
      const point = Number(instrument?.point) > 0 ? Number(instrument.point) : 0.00001;
      const decimals = Math.max(0, Math.ceil(-Math.log10(point)));
      const stillMarked = ladder.some(level => Number(Number(level.price).toFixed(decimals)) === Number(entry.toFixed(decimals)));
      if (!stillMarked) {
        return drop(
          `The line this limit sits at has been removed from the marked ladder: no original L2L at ${entry} is marked for ${row?.symbol} any more, so the entry line this ticket was left against is gone and the ${side} limit is taken back out. The pair is re-selected on the next run, and a fresh three-leg deviation at the new pair is what leaves the next ticket.`,
          { entry_removed: true, event: "withdrawn-line-removed", basis: "line-removed" }
        );
      }
      const cycle = cycles instanceof Map ? cycles.get(row?.symbol) || null : null;
      if (cycle && cycle.ended_by === "target-fill") {
        return drop(
          `The trade this entry was left for has taken its target: the account's own record shows ${row?.symbol} closing at its own take-profit, so the move the limit was waiting on has happened and the ${side} limit at ${entry} is taken back out. The pair is re-selected and the next deviation opens the next trade, which is the cycle this lane repeats through the day.`,
          {
            target_line: cycle.target,
            basis: "target-taken",
            target: cycle.target ?? null,
            // When that target trade finished, as the account's own record states it: the instant the
            // ordering question behind a lost cancellation is measured against.
            reached_at_utc: cycle.last_exit_utc ?? null
          }
        );
      }
      const statedTarget = Number(row?.take_profit);
      const missingTarget = row?.take_profit === null || row?.take_profit === undefined || row?.take_profit === "";
      const targetPrice = missingTarget || !Number.isFinite(statedTarget) ? (cycle?.target ?? null) : statedTarget;
      const leftAtMs = cycle?.placed_at_utc ? Date.parse(cycle.placed_at_utc) : null;
      const windowStart = Number.isFinite(sessionStart) ? sessionStart : leftAtMs;
      if (marketHasReached(side, targetPrice, instrument, windowStart) === true) {
        return drop(
          `The target this entry was left for has been reached without the entry filling: ${side === "long" ? "the bid" : "the ask"} is ${exitPriceFor(side, instrument)}, at or past the take-profit ${targetPrice} this working limit carries, so the move the deviation was left for has already happened without this entry and the ${side} limit at ${entry} is taken back out.`,
          {
            target_line: targetPrice,
            target_reached: true,
            basis: "target-reached",
            target: targetPrice,
            // The first bar in the session's own window that reached it, which is the instant that decides
            // whether a fill this cancellation then loses the race to came before the touch or after it.
            reached_at_utc: targetTouchedInSession({ side, target: targetPrice, instrument, sessionStartMs: windowStart, nowMs }).first_utc
          }
        );
      }
      return keep(
        `The ${side} limit at ${entry} sits on a line that is still marked, its target at ${targetPrice ?? "no stated price"} is still in front of the market, and this lane's limits carry no timed expiry: it stands until that target is reached before the entry or the line itself leaves the marked set.`
      );
    }
    const callSide = strategy.sideForDirection(directions[asset]);
    if (!callSide) {
      return drop(
        `The call this entry was left for has ended: Layer 1 now reads ${directions[asset] ? `"${directions[asset]}"` : "no direction"} for ${asset || row?.symbol}, which is not a live call, so the ${side} limit at ${entry} has nothing left to be filled by. The set-up that limit belonged to ends with it: what opens the next ticket at this level is a fresh crossing under whatever call is published next, even one in the same direction.`,
        { call_ended: true, event: "withdrawn-unfilled-limit", basis: "call-ended" }
      );
    }
    if (callSide !== side) {
      return drop(
        `The call this entry was left for has ended: Layer 1 now reads ${directions[asset]} for ${asset || row?.symbol}, a ${callSide} call against this ${side} limit, so it waits on a direction that is no longer standing. The set-up that limit belonged to ends with it: what opens the next ticket at this level is a fresh crossing under whatever call is published next, even one in the same direction.`,
        { call_ended: true, event: "withdrawn-unfilled-limit", basis: "call-turned" }
      );
    }
    // The reason the candles cannot see: the account's own record shows the trade this entry belongs to closing at
    // its target. A take-profit is a price the market only has to touch, so the trade can be over without any candle
    // finishing past the line it sat on - and the user's rule is that a trade the target has been taken on waits for
    // the next day, which leaves nothing for the limit at this level to be filled by.
    const cycle = cycles instanceof Map ? cycles.get(row?.symbol) || null : null;
    if (cycle && cycle.ended_by === "target-fill") {
      return drop(
        `The trade this entry was left for has taken its target: the account's own record shows ${row?.symbol} closing at its own take-profit, and a trade whose target has been taken waits for the next day, so the ${side} limit at ${entry} is taken back out.`,
        {
          target_line: cycle.target,
          basis: "target-taken",
          target: cycle.target ?? null,
          reached_at_utc: cycle.last_exit_utc ?? null
        }
      );
    }
    // The user's sentence of 2026-10-06, and the reading no candle in this snapshot states: the entry is
    // invalidated "by price hitting the TP without it touching the limit". A limit the terminal still reports as
    // working has not filled, so a market that has reached the take-profit this order carries has made the move
    // the entry was left for without the entry: the deviation is behind the market now, and there is nothing left
    // for this limit to be filled by. The order's own take-profit is the price the terminal was given when the
    // ticket was left, and the trade's own target is the fallback for a row that does not state one.
    const statedTarget = Number(row?.take_profit);
    const missing = row?.take_profit === null || row?.take_profit === undefined || row?.take_profit === "";
    const targetPrice = missing || !Number.isFinite(statedTarget) ? (cycle?.target ?? null) : statedTarget;
    // The window this set-up's target is judged in is the session it stands in, not only the instant the ticket
    // was left: a target the session reached before the limit went out has answered the move just the same, and
    // the owner's rule of 2026-12-05 retires the set-up on that reading. A run that cannot date the session falls
    // back to the placement, and a window that cannot be dated is no window at all rather than every bar.
    const leftAtMs = cycle?.placed_at_utc ? Date.parse(cycle.placed_at_utc) : null;
    const windowStart = Number.isFinite(sessionStart) ? sessionStart : leftAtMs;
    if (marketHasReached(side, targetPrice, instrument, windowStart) === true) {
      return drop(
        `The target this entry was left for has been reached without the entry filling: ${side === "long" ? "the bid" : "the ask"} is ${exitPriceFor(side, instrument)}, at or past the take-profit ${targetPrice} this working limit carries, so the move the deviation was left for has already happened without this entry and the ${side} limit at ${entry} is taken back out.`,
        {
          target_line: targetPrice,
          target_reached: true,
          basis: "target-reached",
          target: targetPrice,
          reached_at_utc: targetTouchedInSession({ side, target: targetPrice, instrument, sessionStartMs: windowStart, nowMs }).first_utc
        }
      );
    }
    return keep(
      `The ${side} call for ${asset || row?.symbol} is still standing with the target at ${targetPrice ?? "no stated price"} still in front of the market, and a level only deactivates when its take-profit is taken or the call changes direction, so the entry at ${entry} stands and carries no expiry of its own.`
    );
  });
}


// The other half of the user's sentence of 2026-10-06: "or if the directioncal call changed during the day, if it
// did then exit the position." A position this loop holds - read from the account by this lane's own magic, the way
// the working limits above are - is exited when the call it was opened for has turned against it, through the
// tool's `close`, which reaches only a position carrying the same magic. A call that is simply absent is not a
// call that has turned: nothing is closed on it, because the resting limit is what the review above removes on
// that reading and the position is left to the stop and target it was placed with rather than exited at whatever
// the market happens to be. This is the only place this file takes a position out, and the module still decides
// nothing about it: which way the call stands is `sideForDirection`'s answer, as everywhere else in this lane.
function reviewPositions({ live, joined, calls = {}, magic = ORDER_MAGIC } = {}) {
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const directions = calls?.directions && typeof calls.directions === "object" ? calls.directions : {};
  const positions = (Array.isArray(live?.positions) ? live.positions : []).filter(row => Number(row?.magic) === magic);

  return positions.map(row => {
    const side = rowDirection(row);
    const instrument = instruments.find(candidate => candidate?.symbol === row?.symbol) || null;
    const asset = instrument?.dashboard_asset ?? null;
    const entry = Number(row?.price_open);
    const volume = Number(row?.volume);
    const profit = Number(row?.profit);
    const base = {
      ticket: row?.ticket ?? null,
      symbol: row?.symbol ?? null,
      asset,
      side,
      volume: Number.isFinite(volume) ? volume : null,
      entry: Number.isFinite(entry) ? entry : null,
      profit: Number.isFinite(profit) ? profit : null,
      decision: "keep",
      reason: null
    };
    const keep = reason => ({ ...base, decision: "keep", reason });
    const exit = reason => ({ ...base, decision: "close", reason });

    if (!side) {
      return keep(
        `The terminal reports ${row?.symbol} position ${row?.ticket} as ${row?.type ?? "an unstated type"}, so nothing here knows which way it waits: it is left alone.`
      );
    }
    if (!instrument) {
      return keep(
        `The snapshot carries no ${row?.symbol} pair, so its call cannot be read for this position: it is left where it is rather than closed on a reading that is missing.`
      );
    }
    const callSide = strategy.sideForDirection(directions[asset]);
    if (callSide && callSide !== side) {
      return exit(
        `The call this position was opened for has turned: Layer 1 now reads ${directions[asset]} for ${asset || row?.symbol}, a ${callSide} call against this ${side} position, so the user's rule for a changed call is that the position is exited rather than left waiting on a direction that is gone.`
      );
    }
    return keep(
      callSide
        ? `The ${side} call for ${asset || row?.symbol} is still standing, so this position stays: it is exited when the call turns against it, and until then its own stop and target are what answer it.`
        : `Layer 1 states no live call for ${asset || row?.symbol} at this instant, and a call that has ended is not a call that has turned: the resting limit is reviewed on that reading, and this position is left to its own stop and target.`
    );
  });
}


// The stop levels this loop has already moved, by ticket. Every row carries the rung it was asked for - `breakeven`
// or `trail` - so a run can tell a trade whose one breakeven move has been made from one that is on the trail
// already, and a row written before the trail existed carries no rung at all: it can only be the breakeven move.
// This is what stops a run asking for a level twice: the terminal's own stop is at it by then, but a run that read
// the account between the send and its landing would otherwise ask again.
function movedTickets(state) {
  const moved = new Map();
  (Array.isArray(state?.moves) ? state.moves : []).forEach(row => {
    const ticket = Number(row?.ticket);
    if (Number.isFinite(ticket)) moved.set(ticket, row);
  });
  return moved;
}

// The risk the trade was placed with, read from its own placement rather than from the stop the terminal holds now:
// the first move this loop makes is what overwrites that stop, and a breakeven stop would read as a trade with no
// risk at all. The placement's own stated risk comes first, then the distance it placed between its entry and its
// stop, then its target divided by the multiple it was placed with. `null` when the row states none of them, which
// is not a number a stop may be moved against.
function placementRisk(placement) {
  const stated = Number(placement?.risk);
  if (Number.isFinite(stated) && stated > 0) return stated;
  const entry = Number(placement?.entry);
  const stop = Number(placement?.stop);
  if (Number.isFinite(entry) && Number.isFinite(stop) && Math.abs(entry - stop) > 0) return Math.abs(entry - stop);
  const target = Number(placement?.target);
  const multiple = Number(placement?.r_multiple);
  if (Number.isFinite(target) && Number.isFinite(multiple) && multiple > 0) {
    const placed = Math.abs(target - entry) / multiple;
    if (Number.isFinite(placed) && placed > 0) return placed;
  }
  return null;
}

// The risk a filled position carries, and the only one the owner allows: the distance between the price the
// position actually filled at and the stop it was placed with, fixed for that position. A stop the loop has
// already moved does not redefine it, and neither does a later amendment: both numbers are facts about the trade
// rather than about the loop. `null` when either is unstated, which is not a number a stop may be moved against.
function fillRisk({ fill, initialStop } = {}) {
  const unstated = value => value === null || value === undefined || value === "";
  if (unstated(fill) || unstated(initialStop)) return null;
  const price = Number(fill);
  const stop = Number(initialStop);
  if (!Number.isFinite(price) || !Number.isFinite(stop) || price <= 0 || stop <= 0) return null;
  const risk = Math.abs(price - stop);
  return risk > 0 ? risk : null;
}

// The gap between the broker's wall clock and UTC, as the feed itself states it: the explicit offset first, and
// then the two instants the feed writes for the same moment. Nothing here reads this host's clock or its zone, so
// a terminal time is converted with the number the snapshot published rather than with an assumption.
function serverOffsetSeconds(feed) {
  const stated = Number(feed?.server_offset_seconds);
  if (Number.isFinite(stated)) return stated;
  const serverMs = Date.parse(String(feed?.time_server ?? ""));
  const utcMs = Date.parse(String(feed?.generated_at_utc ?? ""));
  if (Number.isFinite(serverMs) && Number.isFinite(utcMs)) return Math.round((serverMs - utcMs) / 1000);
  return null;
}

// When a position filled, read from the account's own statement of the position before anything this file
// remembers. Four sources, in the order that puts the most direct evidence first:
//
//   1. an instant the row itself states in UTC;
//   2. the feed's own row for the same ticket, whose `opened` block is the terminal's position time written twice -
//      the broker's clock and the same instant corrected by the offset the feed measured;
//   3. any of those broker-clock instants, converted with the offset the feed states rather than with this host's
//      zone - a terminal time read as UTC would put the fill hours away from the bars it is measured against;
//   4. the first run that saw the ticket as a position, recorded in the state file. That instant is at or after
//      the fill and never before it, so a rung measured from it can only wait longer, never fire sooner.
//
// `at_ms` is null when none of the four is available. The caller then has no window to read bars from: the live
// quote is all it may use, and the run records the sighting so the next run has one.
function fillReading({ position, feed = null, state = null, nowMs = null } = {}) {
  const ticket = Number(position?.ticket);
  const feedRow = Number.isFinite(ticket)
    ? (Array.isArray(feed?.positions) ? feed.positions : []).find(row => Number(row?.ticket) === ticket) || null
    : null;
  const statedUtc = [
    position?.opened_at_utc, position?.fill_at_utc, position?.fill_time_utc, position?.time_utc,
    position?.opened?.time_utc,
    feedRow?.opened_at_utc, feedRow?.time_utc, feedRow?.opened?.time_utc
  ].map(value => Date.parse(String(value ?? ""))).find(value => Number.isFinite(value));
  if (Number.isFinite(statedUtc)) {
    return { at_ms: statedUtc, at_utc: new Date(statedUtc).toISOString(), basis: "the UTC instant the snapshot states for this position's fill", offset_seconds: null, refusal: null };
  }
  const serverClock = [
    position?.opened_server, position?.time_server, position?.time, position?.opened?.time_server,
    feedRow?.opened_server, feedRow?.time_server, feedRow?.opened?.time_server
  ].map(value => {
    if (value === null || value === undefined || value === "") return Number.NaN;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 1000000000) return numeric * 1000;
    return Date.parse(String(value));
  }).find(value => Number.isFinite(value));
  if (Number.isFinite(serverClock)) {
    const offset = serverOffsetSeconds(feed);
    if (offset === null) {
      return {
        at_ms: null,
        at_utc: null,
        basis: "the broker's own clock, which the snapshot does not state a UTC offset for",
        offset_seconds: null,
        refusal: "the snapshot states this position's open time on the broker's clock and states no offset between that clock and UTC, so the instant it filled cannot be placed against the bars"
      };
    }
    const at = serverClock - offset * 1000;
    return { at_ms: at, at_utc: new Date(at).toISOString(), basis: "the terminal's open time, converted with the offset the feed states", offset_seconds: offset, refusal: null };
  }
  const remembered = state?.fills && typeof state.fills === "object" ? state.fills[String(ticket)] : null;
  const seen = Date.parse(String(remembered?.seen_at_utc ?? ""));
  if (Number.isFinite(seen)) {
    return { at_ms: seen, at_utc: new Date(seen).toISOString(), basis: "the run that first saw this ticket as a position, which is at or after the fill", offset_seconds: null, refusal: null };
  }
  const now = instantMs(nowMs) === null ? Date.now() : instantMs(nowMs);
  return {
    at_ms: null,
    at_utc: null,
    basis: "no instant at all: this run is the first to see the ticket as a position",
    offset_seconds: null,
    sighting: new Date(now).toISOString(),
    refusal: "this is the first run to see this ticket as a position and the snapshot states no open time for it, so the prices printed before the fill cannot be told apart from those after it"
  };
}

// than assumed: the tool books the fee on the deals and the snapshot pairs each position's entry and exit deals into
// one record, so `commission` there is the round trip - the entry fee and the exit fee, counted once each. The median
// is taken so one unusual record cannot set the number for every trade after it, and `samples` says how many records
// it came from. A stated zero is a measured zero (an instrument the account books no commission on), while no record
// at all is not: `observed: false` travels with it and `breakevenFloor` refuses the move in words rather than
// measuring a floor against a fee it has silently read as nothing.
function roundTripCommission(closedTrades = [], symbol, volume) {
  const perLot = (Array.isArray(closedTrades) ? closedTrades : [])
    .filter(row => row && symbol && String(row?.symbol || "") === String(symbol))
    .map(row => {
      const lots = Number(row?.volume);
      const fee = Math.abs(Number(row?.commission));
      if (!Number.isFinite(lots) || lots <= 0 || !Number.isFinite(fee)) return null;
      return fee / lots;
    })
    .filter(value => value !== null)
    .sort((left, right) => left - right);
  const lots = Number(volume);
  const per_lot = perLot.length ? perLot[Math.floor((perLot.length - 1) / 2)] : 0;
  return {
    per_lot,
    samples: perLot.length,
    observed: perLot.length > 0,
    money: Number.isFinite(lots) && lots > 0 ? per_lot * lots : 0
  };
}

// Whether a stop this loop means to send stands far enough behind the market for the terminal to take it, and which
// way round that is: a long's stop has to sit below the price it would be filled at, a short's above it, and both by
// at least the symbol's own stated stop distance. A level on the wrong side of the market is not a stop the terminal
// accepts, and one sitting exactly at the price is a position closed the moment it is sent. A snapshot that states no
// quote leaves the question to the tool, which checks the same distance against the terminal's own number.
function stopClearsMarket({ side, level, exitPrice, instrument } = {}) {
  const step = priceStep(instrument);
  const stated = Number(instrument?.stops_level);
  const minimum = Number.isFinite(stated) && stated > 0 && step !== null ? stated * step : 0;
  if (!Number.isFinite(Number(level))) return { ok: false, minimum, gap: null };
  if (exitPrice === null || exitPrice === undefined || !Number.isFinite(Number(exitPrice))) {
    return { ok: true, minimum, gap: null, unstated: true };
  }
  const gap = side === "long" ? Number(exitPrice) - Number(level) : Number(level) - Number(exitPrice);
  return { ok: gap >= minimum - 1e-9, minimum, gap, unstated: false };
}

// The level a breakeven stop has to stand at, and the money it leaves, from the costs the owner named: the
// round-trip commission the account's own records state for this pair - the entry deal's fee and the exit's, which
// the snapshot books together - and the swap the position has already paid when it is negative, plus the +0.25 the
// trade has to be left with after them, in the account's currency. There is no fixed execution allowance in this
// number: the owner removed the 20-point one on 2026-12-05, asked for the floor to be the costs and the +0.25 and
// nothing else, and left the tool's own deviation and the symbol's `stops_level` as the execution settings they are.
// The money one price unit is worth is the symbol's own contract size at this position's size - every pair this loop
// trades is quoted in the account's currency, so one price unit on one lot is that many of them - and it is read from
// the snapshot rather than assumed, so a pair whose contract size the snapshot does not state is refused rather than
// measured against a number this loop does not have. A fee that is not known is refused for the same reason: the
// caller states whether the account's records actually carried one, and a floor built on a fee read as zero would
// leave less than the +0.25 it is meant to keep.
//
// The distance is rounded away from the entry on the symbol's own point grid, and the written level is checked once
// more after the digits have been applied, so the level that is sent can only leave more than the floor and never
// less: a stop one step short is the loss this whole reading exists to rule out.
function breakevenFloor({
  side,
  entry,
  volume,
  instrument,
  swap = 0,
  commission = 0,
  commissionObserved = true,
  commissionSource = null,
  accountCurrency = null,
  minNet = MIN_BREAKEVEN_NET
} = {}) {
  const refusalFor = (refusal, costs = null) => ({
    level: null,
    offset: null,
    net: null,
    required: null,
    money_per_price: null,
    step: null,
    costs,
    refusal
  });
  if (side !== "long" && side !== "short") {
    return refusalFor("the terminal states no side for this position, so there is no direction to measure a breakeven level in");
  }
  const symbol = instrument?.symbol || "this pair";
  const numericEntry = Number(entry);
  const numericVolume = Number(volume);
  const contract = Number(instrument?.contract_size);
  const step = priceStep(instrument);
  if (!Number.isFinite(numericEntry) || numericEntry <= 0) {
    return refusalFor(`the trade's own entry is ${entry === null || entry === undefined ? "unstated" : entry}, which is not a price a stop can be measured from`);
  }
  if (!Number.isFinite(numericVolume) || numericVolume <= 0) {
    return refusalFor(`the terminal states no volume for this position (${volume === null || volume === undefined ? "unstated" : volume}), so what the trade costs cannot be turned into a price`);
  }
  if (!Number.isFinite(contract) || contract <= 0) {
    return refusalFor(`the snapshot states no ${symbol} contract size, so the money one price unit is worth at this size cannot be read`);
  }
  if (step === null) {
    return refusalFor(`the snapshot states neither the ${symbol} point nor its tick size, so a level on the symbol's own grid cannot be written`);
  }
  // The pair's own currency, when the snapshot states one. The floor is money in the account's currency, and a pair
  // quoted in another one would need a conversion this file is not given - so it is refused rather than measured at a
  // rate nobody stated. Every pair the three lanes trade is quoted in the account's currency, which is why nothing
  // today reaches this refusal; it is here so that the assumption is checked rather than assumed.
  const quotedIn = instrument?.currency_profit ?? instrument?.currency_margin ?? null;
  if (quotedIn && accountCurrency && String(quotedIn) !== String(accountCurrency)) {
    return refusalFor(
      `this ${symbol} position is priced in ${quotedIn} and the account holds ${accountCurrency}, and the snapshot states no rate between them, so the fee this exit pays cannot be turned into the account's own money`
    );
  }
  // A fee the account's records do not state is not a fee of nothing. The caller passes whether the snapshot actually
  // carried one, and an unstated fee refuses the level here rather than being counted as zero: a floor built on a zero
  // it never measured is a stop that still leaves a loss, which is the one thing this reading exists to rule out.
  if (commissionObserved === false) {
    return refusalFor(
      `no closed ${symbol} trade states a commission, so the fee this exit pays is not known here - and a floor that counted an unknown fee as nothing would leave less than the +${Number(minNet)} it is meant to keep`
    );
  }
  // The two costs, and the +0.25 the trade has to be left with after them. Nothing else is added: no execution
  // allowance of points, no spread, no projection of a fee that has not been booked. A swap the position has earned is
  // not counted as income here either: the floor is what the trade keeps when the account stands against it.
  const moneyPerPrice = contract * numericVolume;
  const numericSwap = Number(swap);
  const swapCost = Number.isFinite(numericSwap) && numericSwap < 0 ? Math.abs(numericSwap) : 0;
  const numericCommission = Number(commission);
  const commissionCost = Number.isFinite(numericCommission) && numericCommission > 0 ? numericCommission : 0;
  const costs = {
    commission: Number(commissionCost.toFixed(2)),
    swap: Number(swapCost.toFixed(2)),
    min_net: Number(minNet),
    total: Number((commissionCost + swapCost).toFixed(4)),
    commission_source: commissionSource
  };
  const required = Number((Number(minNet) + costs.total).toFixed(4));
  // The first whole step that covers the requirement, then up a step at a time if snapping the level to the symbol's
  // digits wrote something short: at most a couple of steps, and never a level that leaves less than the floor.
  const firstStep = Math.max(1, Math.ceil(required / moneyPerPrice / step - 1e-9));
  let level = null;
  let net = null;
  for (let extra = 0; extra < 4 && level === null; extra += 1) {
    const distance = (firstStep + extra) * step;
    const candidate = priceOnDigits(instrument, side === "long" ? numericEntry + distance : numericEntry - distance);
    if (candidate === null) break;
    const gain = side === "long" ? candidate - numericEntry : numericEntry - candidate;
    const left = gain * moneyPerPrice - costs.total;
    if (left + 1e-9 >= Number(minNet)) {
      level = candidate;
      net = Number(left.toFixed(2));
    }
  }
  if (level === null) {
    return refusalFor(
      `a stop on the ${symbol} grid that still leaves +${Number(minNet)} after the ${costs.total} this exit costs cannot be written from the entry ${numericEntry} at ${numericVolume} lot`,
      costs
    );
  }
  return {
    level,
    offset: Number(Math.abs(level - numericEntry).toFixed(8)),
    net,
    required: Number(required.toFixed(4)),
    money_per_price: moneyPerPrice,
    step,
    costs,
    refusal: null
  };
}

// The two amendments this loop makes to an open position: the stop taken to breakeven once the trade has run the
// lane's own breakeven multiple of the risk it carries, and - from the lane's trail-from multiple - the stop following
// the market, kept the trail-behind multiple of that risk behind the furthest price the position has seen since its
// fill. The multiples are the lane's (`strategy.rungs` in config/live-trading-lanes.json), because the half lattice's
// risk is a different number of price points from the full lattice's and "twice the risk" is therefore a different
// distance on each account. Read here rather than acted on, so a plan-only run states the move it would send and the
// one reason for it, and the send itself stays in the one place the other sends are.
//
// Every number here is the position's own, and the owner's 2026-12-05 ruling is what that means: tracking starts
// when the position actually filled rather than when the signal formed or the order was placed, R is the distance
// between the actual fill and the stop the trade was placed with - fixed for the position, never re-read from a
// stop this loop has since moved - and every reading of the market is taken from the fill instant onwards. The
// order's own level is kept in the row as `entry` and is not used for any of it: a limit that fills away from its
// level would otherwise be measured from a price the position never traded at, and a limit that waits under the
// market for an hour would arrive with the high it printed before the fill already counted as a run in its favour.
//
// Each refusal names the one fact that decided it. The market readings are the same `marketHasReached` and
// `marketExtreme` a target and an invalidated entry are read through, from the fill instant onwards, so a touch
// between two runs is answered here the way it is answered there. A position whose fill instant cannot be
// established is recorded for the next run and left alone for this one: inside a five-minute candle the prices
// either side of the fill cannot be told apart, and an amendment made on that reading is the one the owner ruled
// out. A position this same run is already exiting is left to its own exit rather than having its stop moved on
// the way out, and a position whose state row is gone - or whose row states no risk - is left alone rather than
// moved against a number this loop does not have. One move per position per run: a trade that reaches its
// breakeven rung and the trail's first step between two runs is taken to breakeven by this one and to the trail's
// own level by the next, so a reader never sees two levels for the same rung in one run.
//
// The level a breakeven stop is written at is the trade's own fill plus the floor that leaves +0.25 after the
// round-trip commission the account's own records state and the swap the position has already paid - see
// `breakevenFloor` - so a stop called breakeven is a small profit rather than the small loss the fees make of an
// entry-level stop. That floor also raises a stop the terminal already holds at its entry, and it is the lowest
// level the trail may write. The closed trades the commission is read from are the snapshot's own records, so the
// reading is the account's fee rather than a number this file assumes, and every lane reads it through here. A run
// whose snapshot states no fee for the pair refuses the move in words and leaves the stop where it stands, rather
// than counting the fee as nothing and calling a level breakeven that is not.
function stopReview({ live, joined, state, closing = [], magic = ORDER_MAGIC, closedTrades = [], minNet = MIN_BREAKEVEN_NET, feed = null, nowMs = null, rungs = DEFAULT_RUNGS } = {}) {
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const placements = Array.isArray(state?.placements) ? state.placements : [];
  const alreadyMoved = movedTickets(state);
  const exiting = new Set((Array.isArray(closing) ? closing : []).map(value => Number(value)));
  const positions = (Array.isArray(live?.positions) ? live.positions : []).filter(row => Number(row?.magic) === magic);
  // The lane's own rungs, read once for the whole review: what two and three times the risk mean here is the model's
  // rule rather than this file's, and the half-lattice lane's risk is a different number of price points from the full
  // lattice's, so one lane's 3R behind the high is not another's.
  const rungsRead = runRungs(rungs);
  const breakevenR = rungsRead.breakeven_r;
  const trailFromR = rungsRead.trail_from_r;
  const trailBehindR = rungsRead.trail_behind_r;

  return positions.map(row => {
    const ticket = Number(row?.ticket);
    const side = rowDirection(row);
    const instrument = instruments.find(candidate => candidate?.symbol === row?.symbol) || null;
    const asset = instrument?.dashboard_asset ?? null;
    // The placement this ticket came from, newest first: one position is one trade, and a pair that has re-entered
    // at its own level has a newer row than the tracking entry that was stopped out.
    const placement = placements.slice().reverse().find(entry => Number(entry?.order_ticket) === ticket) || null;
    const level = price => {
      const value = Number(price);
      return Number.isFinite(value) ? value : null;
    };
    const base = {
      ticket: row?.ticket ?? null,
      symbol: row?.symbol ?? null,
      asset,
      side,
      volume: Number.isFinite(Number(row?.volume)) ? Number(row.volume) : null,
      // The level the order was left at, kept for the record beside the price it actually filled at. Nothing below
      // is measured from it: an entry price is what the order asked for, and this file's rungs are the trade's own.
      entry: level(placement?.entry),
      fill: level(row?.price_open),
      fill_at_utc: null,
      fill_basis: null,
      fill_record: null,
      initial_stop: level(placement?.stop),
      target: level(placement?.target),
      held_stop: level(row?.stop_loss),
      risk: null,
      risk_basis: null,
      breakeven_stop: null,
      breakeven_net: null,
      breakeven_costs: null,
      net_at_held_stop: null,
      topped_up: false,
      trigger_price: null,
      new_stop: null,
      exit_price: null,
      best_price: null,
      best_source: null,
      at_r: null,
      rung: null,
      // The window the rungs are measured in, the candle the fill landed inside, the sighting an earlier run recorded,
      // and the sighting this run writes down for the next one. None of them decides anything: they are what the row
      // says about how it read the market, so a reader can check the reading rather than only its conclusion.
      window: null,
      fill_candle: null,
      stored_sighting: null,
      observation: null,
      decision: "keep",
      reason: null
    };
    const keep = reason => ({ ...base, decision: "keep", reason });
    const move = (reason, extra = {}) => ({ ...base, decision: "move", reason, ...extra });

    if (!Number.isFinite(ticket) || !side) {
      return keep(
        `The terminal reports ${row?.symbol} position ${row?.ticket} as ${row?.type ?? "an unstated type"}, so nothing here knows which way it waits: its stop is left where it is.`
      );
    }
    if (exiting.has(ticket)) {
      return keep(
        `This run is already exiting ${row?.symbol} position ${ticket} on the call reading above, so its stop is left alone: that exit is what answers the trade, and a stop moved on the way out would be an amendment nothing asked for.`
      );
    }
    if (!placement) {
      return keep(
        `The state file carries no placement for ticket ${ticket}, so the risk this trade was placed with is not known here: its stop is left where it is rather than moved against a number this loop does not have.`
      );
    }
    if (base.initial_stop === null || base.fill === null) {
      return keep(
        `The placement this trade came from states a stop of ${base.initial_stop} and the terminal a fill of ${base.fill}, which is not a pair of prices this trade's own risk can be measured from: its stop is left where it is.`
      );
    }
    if (!instrument) {
      return keep(
        `The snapshot carries no ${row?.symbol} pair, so the market cannot be read for this position: its stop is left where it was placed rather than moved on a reading that is missing.`
      );
    }
    // Tracking starts at the fill, not at the signal and not at the order. The window every rung below is measured
    // in opens at that instant, and R is the distance between the price the position actually filled at and the
    // stop it was placed with - fixed for the position, and never re-read from a stop this loop has since moved.
    // A position whose fill instant cannot be established is recorded and left alone for this run: the prices a
    // limit printed before it filled cannot be told apart from the ones after it inside a five-minute candle, and
    // an amendment made on that reading is the amendment the owner ruled out.
    const fillRead = fillReading({ position: row, feed, state, nowMs });
    base.fill_at_utc = fillRead.at_utc;
    base.fill_basis = fillRead.basis;
    if (fillRead.at_ms === null) {
      base.fill_record = {
        ticket,
        symbol: row?.symbol ?? null,
        side,
        seen_at_utc: fillRead.sighting,
        price_open: base.fill,
        initial_stop: base.initial_stop,
        placed_at_utc: placement?.placed_at_utc ?? null
      };
      return keep(
        `The stop is left where it was placed: ${fillRead.refusal}. This run records the instant it first saw ticket ${ticket} as a position, and every rung is measured from that instant onwards rather than from the price action that came before it.`
      );
    }
    const fillAtMs = fillRead.at_ms;
    base.risk = fillRisk({ fill: base.fill, initialStop: base.initial_stop });
    base.risk_basis = `the fill of ${base.fill} against the ${base.initial_stop} the trade was placed with, fixed for ticket ${ticket}`;
    if (base.risk === null) {
      return keep(
        `The fill of ${base.fill} and the stop of ${base.initial_stop} this trade was placed with leave no risk to measure its rungs against: its stop is left where it is.`
      );
    }
    const exitPrice = exitPriceFor(side, instrument);
    const reading = `${side === "long" ? "the bid" : "the ask"}${exitPrice === null ? " this snapshot does not state" : ` at ${exitPrice}`}`;
    // Which rung this ticket is on. The state file's own row is the reading, and a terminal whose stop already
    // stands at or past the fill says the breakeven move has been made whether or not a row survived it; a row
    // written before the trail existed carries no rung at all, and can only be that breakeven move.
    const moved = alreadyMoved.get(ticket) || null;
    const rung = moved ? (moved.rung || "breakeven") : null;
    const atEntry = base.held_stop !== null
      && (side === "long" ? base.held_stop >= base.fill : base.held_stop <= base.fill);

    // The price this trade actually opened at: the terminal's own price_open. The level the order was left at is a
    // different number and is never substituted for it, because a limit that filled better or worse than its level
    // would otherwise have its rungs measured from a price the position never traded at.
    const fill = base.fill;
    const costs = roundTripCommission(closedTrades, row?.symbol, base.volume);
    const floor = breakevenFloor({
      side,
      entry: fill,
      volume: base.volume,
      instrument,
      swap: row?.swap,
      commission: costs.money,
      commissionObserved: costs.observed,
      commissionSource: costs.observed
        ? `${costs.per_lot} per lot, read from ${costs.samples} closed trade(s) on this pair - the entry deal and the exit deal together`
        : "no closed trade on this pair states a commission, so the fee this exit pays is not known",
      accountCurrency: live?.account?.currency ?? null,
      minNet
    });
    // The money a level on this trade would leave: the gain from the fill, less what the exit costs. Null when the floor
    // could not be measured at all, which is the one case a reader is told about rather than shown a number.
    const netAt = price => (floor.money_per_price === null || floor.costs === null || price === null || price === undefined)
      ? null
      : Number(((side === "long" ? Number(price) - fill : fill - Number(price)) * floor.money_per_price - floor.costs.total).toFixed(2));
    base.fill = fill;
    base.breakeven_stop = floor.level;
    base.breakeven_net = floor.net;
    base.breakeven_costs = floor.costs === null ? null : { ...floor.costs, offset: floor.offset, required: floor.required };
    base.net_at_held_stop = netAt(base.held_stop);
    // The candle the fill landed inside, and the window the rungs are read in: the bars from the fill onwards. Both are
    // stated on the row, because the overlap is a real limit of the reading - a five-minute candle holds prices from
    // both sides of the fill - and a reader shown a high without that note would take it as evidence the market moved
    // after the fill when the snapshot cannot say so. The bars named here are the ones `barsSince` returns, so this note
    // and the reading below cannot disagree.
    const fillBar = fillCandle({ instrument, fillMs: fillAtMs });
    const windowBars = barsSince(instrument, fillAtMs);
    base.fill_candle = fillBar;
    base.window = {
      from_utc: base.fill_at_utc,
      bars: windowBars.length,
      first_bar_utc: windowBars.length ? new Date(Date.parse(windowBars[0].time_utc || "")).toISOString() : null,
      overlap_bar_utc: fillBar ? fillBar.time_utc : null,
      overlap_excluded: Boolean(fillBar),
      note: fillBar
        ? `the fill landed inside the ${fillBar.time_utc} candle, which holds prices from both sides of it, so that candle is named here rather than counted as evidence of a move after the fill`
        : `the fill did not land inside any candle this snapshot carries, so every bar from ${base.fill_at_utc} onwards is read`
    };
    base.stored_sighting = storedSighting({ fillMs: fillAtMs, state, ticket });
    // The furthest price this position has seen since it filled, read once: the top-up below has to know whether
    // the trail is going to move this stop in the same run, and a run makes one amendment per position. The bars
    // read here start at the fill instant, so a limit that sat under the market for an hour cannot arrive with the
    // high it printed before it was filled already counted as a run in its favour.
    //
    // A sighting an earlier run wrote down joins that reading, because a run that sampled the price inside the fill
    // candle saw a price this snapshot's bars cannot reach once that candle is behind the window - and without it the
    // stop would fall back to a rung it has already left, which is the one move the post-fill rule forbids.
    const liveBest = marketExtreme(side, instrument, fillAtMs);
    const best = bestOfReadings({ side, instrument, fillMs: fillAtMs, stored: base.stored_sighting.price });
    // The reading itself, stated on every row rather than only on the one that moves a stop: what the furthest price
    // since the fill is, and where it came from, is how a reader checks a "keep" as much as a "move".
    base.best_price = best;
    const storedLeads = base.stored_sighting.price !== null
      && (liveBest === null || (side === "long" ? base.stored_sighting.price > liveBest : base.stored_sighting.price < liveBest));
    base.best_source = best === null
      ? null
      : storedLeads
        ? `a sighting an earlier run recorded at ${base.stored_sighting.at_utc}, which this snapshot's own bars no longer reach`
        : "this snapshot's own bars and quote since the fill";
    // The price this run saw, written down for the next one when it stands further out than anything recorded before it,
    // so a rung set here is not lost to a later run whose window has moved past the moment it was set in. Only the price
    // is remembered, never the decision: the next run still has to find the market at that price before a rung moves.
    const seenNow = exitPrice === null ? null : {
      ticket,
      symbol: row?.symbol ?? null,
      side,
      price: exitPrice,
      at_utc: new Date(instantMs(nowMs) === null ? Date.now() : instantMs(nowMs)).toISOString(),
      basis: "this run's own reading of the price, taken with the fill already open"
    };
    if (seenNow && (base.stored_sighting.price === null || (side === "long" ? seenNow.price > base.stored_sighting.price : seenNow.price < base.stored_sighting.price))) {
      base.observation = seenNow;
    }
    const bestR = best === null ? null : (side === "long" ? best - fill : fill - best) / base.risk;
    const trailLevelNow = best === null
      ? null
      : (side === "long" ? best - trailBehindR * base.risk : best + trailBehindR * base.risk);
    const trailMovingNow = trailLevelNow !== null
      && bestR + 1e-9 >= trailFromR
      && (base.held_stop === null
        || (side === "long" ? trailLevelNow > base.held_stop + 1e-9 : trailLevelNow < base.held_stop - 1e-9));

    // The first rung: the lane's breakeven multiple of the risk this position carries - twice it, unless the lane's
    // own row states another number - measured from its fill, and the stop goes to the breakeven floor: the fill plus
    // the small distance that leaves +0.25 after the trade's own costs, rather than to the entry itself.
    if (rung === null && !atEntry) {
      const distance = breakevenR * base.risk;
      const trigger = side === "long" ? fill + distance : fill - distance;
      const reached = marketHasReached(side, trigger, instrument, fillAtMs);
      if (reached === null) {
        return keep(
          `The trade's own ${breakevenR}R level is ${trigger}, measured from its fill of ${fill} at ${base.fill_at_utc}, and this snapshot carries neither a quote nor a bar for ${row?.symbol} from that instant onwards: there is no market to measure that level against, so the stop stays where it was placed.`
        );
      }
      if (reached === false) {
        return keep(
          `The stop stays where it was placed: the market has to reach ${trigger}, ${breakevenR} times the ${base.risk} this trade carries from its fill of ${fill}, and ${reading}. The trade's own target is ${base.target}, and the level that reaches it is the one that moves the stop.`
        );
      }
      // A floor that could not be measured is stated rather than guessed at: a stop written from a cost this run
      // cannot read is the loss the floor exists to rule out, so the stop stays where it was placed until the
      // snapshot states what it needs.
      if (floor.level === null) {
        return keep(
          `The trade on ${row?.symbol} has run to ${breakevenR} times the ${base.risk} it was placed with, at or past ${trigger}, but a breakeven stop cannot be written for it here: ${floor.refusal}. The stop stays where it was placed rather than being sent at a level whose cost cannot be measured.`
        );
      }
      // The level has to stand behind the market, the way round this trade's own side needs, and far enough back for
      // the terminal to hold it: a stop written on the wrong side of the price is a stop the terminal refuses, and one
      // at the price is the position closed on the spot.
      const clear = stopClearsMarket({ side, level: floor.level, exitPrice, instrument });
      if (!clear.ok) {
        return keep(
          `The breakeven level for this trade is ${floor.level} - the fill of ${fill} moved ${floor.offset} in its favour, which leaves +${floor.net} after the ${floor.costs.total} the exit costs - and ${reading}, so the market has not yet run far enough past it for the terminal to hold a stop there${clear.minimum > 0 ? ` (this pair's stop distance is ${clear.minimum})` : ""}: sending it now would be a stop the terminal refuses or one the price has already gone through, so the stop stays where it was placed.`
        );
      }
      if (base.target !== null && (side === "long" ? floor.level >= base.target : floor.level <= base.target)) {
        return keep(
          `The breakeven level for this trade is ${floor.level}, at or past the target ${base.target} it was placed with: a stop there would be the target itself, which is what answers this trade, so nothing is sent.`
        );
      }
      return move(
        `The trade on ${row?.symbol} has run to ${breakevenR} times the ${base.risk} its fill of ${fill} at ${base.fill_at_utc} fixed: ${reading}, at or past ${trigger}, so the stop is taken to breakeven through the tool's modify - to ${floor.level}, the fill of ${fill} moved ${floor.offset} in its favour, which leaves +${floor.net} after the ${floor.costs.total} this exit costs (commission ${floor.costs.commission} booked on the entry and the exit, swap ${floor.costs.swap} already paid) rather than to the entry itself, which those costs would turn into a loss. From ${trailFromR} times that risk the stop follows the market instead, floored by this same level. The target at ${base.target} is carried through unchanged.`,
        { rung: "breakeven", trigger_price: trigger, new_stop: floor.level, exit_price: exitPrice, window_from_utc: base.fill_at_utc }
      );
    }

    // The breakeven rung is spent, but the stop it left does not clear this trade's floor: the state file's row was
    // written before the floor existed, or the account books a commission the entry-level stop does not cover. The
    // level is raised to the floor here - a step forward and never one back, with the same arithmetic the first rung
    // uses, spending no rung - so a stop on this trade cannot sit at a level the trade pays money to leave.
    if (floor.level !== null && base.held_stop !== null && !trailMovingNow) {
      const behind = side === "long" ? base.held_stop + 1e-9 < floor.level : base.held_stop - 1e-9 > floor.level;
      if (behind) {
        const clear = stopClearsMarket({ side, level: floor.level, exitPrice, instrument });
        if (!clear.ok) {
          return keep(
            `This trade's stop already stands at ${base.held_stop}, and breakeven at its own size and costs is ${floor.level} - the fill of ${fill} moved ${floor.offset} in its favour, which leaves +${floor.net} after the ${floor.costs.total} the exit costs - but ${reading}, so the market has not run far enough past that level for the terminal to hold a stop there: the stop stays where it stands and the next run asks again.`
          );
        }
        if (base.target !== null && (side === "long" ? floor.level >= base.target : floor.level <= base.target)) {
          return keep(
            `This trade's stop stands at ${base.held_stop}, and breakeven at its own size and costs is ${floor.level}, at or past the target ${base.target} it was placed with: a stop there would be the target itself, which is what answers the trade, so nothing is sent.`
          );
        }
        return move(
          `This trade's stop is already past its breakeven rung, and the terminal holds it at ${base.held_stop}; breakeven at this trade's own size and costs is ${floor.level} - the fill of ${fill} moved ${floor.offset} in its favour, which leaves +${floor.net} after the ${floor.costs.total} the exit costs - so the stop is raised to it through the tool's modify. It is a step forward and never one back, and the target at ${base.target} is carried through unchanged.`,
          { rung: "breakeven", new_stop: floor.level, exit_price: exitPrice, topped_up: true }
        );
      }
    }

    // The second rung: the stop follows the market. The furthest price the position has reached since it filled
    // decides the level, the trade's own risk behind that price and on the symbol's own grid - never behind where
    // the stop already stands, so a retracement cannot walk it back, and never at or past the target, which answers
    // the trade by itself. That distance is the user's instruction: it is the risk the fill fixed, so the stop
    // arrives at the fill exactly as the trade becomes the lane's trail-from multiple of its risk up and follows
    // one-for-one from there, rather than walking up in steps of its own choosing.
    const trailFrom = side === "long"
      ? fill + trailFromR * base.risk
      : fill - trailFromR * base.risk;
    if (best === null) {
      return keep(
        `This trade's stop has already been taken to breakeven, and from ${trailFrom} - ${trailFromR} times the ${base.risk} its fill fixed - it would follow the market, but this snapshot carries neither a quote nor a bar for ${row?.symbol} from the fill at ${base.fill_at_utc} onwards: there is no price to trail behind, so the stop stays where it stands.`
      );
    }
    const shownR = Number(bestR.toFixed(4));
    if (bestR + 1e-9 < trailFromR) {
      return keep(
        `This trade's stop has already been taken to breakeven - at or past the fill ${fill} it opened at - and the trail starts at ${trailFromR} times the ${base.risk} its fill fixed, which is ${trailFrom}: the furthest price since ${base.fill_at_utc} is ${best}, ${shownR} times that risk, so the stop stays where it stands.`
      );
    }
    // The level is the furthest price less the trail's own multiple of the risk - the lane's trail-behind number of
    // them, the distance the trade's fill fixed - so the stop sits exactly that distance behind the high (the low, on
    // a short) at whatever price the trade has reached, rather than a rung down from it.
    const atR = Number((bestR - trailBehindR).toFixed(4));
    // The trail's own level, and the floor it is never allowed to give back: a stop that follows the market keeps the
    // breakeven level this trade has to hold, so a trade that has run the trail's multiple of its risk is held no worse
    // than the level that pays for its own exit. Without a floor for this trade - a snapshot that states no contract
    // size, or a fill it cannot measure - the fill is the floor, which is the level this rung always used.
    const trailLevel = side === "long" ? best - trailBehindR * base.risk : best + trailBehindR * base.risk;
    const keptLevel = floor.level === null ? fill : floor.level;
    const floored = floor.level !== null
      && (side === "long" ? keptLevel > trailLevel + 1e-9 : keptLevel < trailLevel - 1e-9);
    const newStop = priceOnDigits(
      instrument,
      side === "long" ? Math.max(trailLevel, keptLevel) : Math.min(trailLevel, keptLevel)
    );
    const held = base.held_stop;
    if (newStop === null) {
      return keep(
        `The trail would stand ${trailBehindR} times the ${base.risk} this trade's fill fixed behind ${best}, but this snapshot states neither the ${row?.symbol} digits nor its point, so a level on the symbol's own grid cannot be written: the stop stays where it stands rather than being sent at a scale the terminal would read as somewhere else.`
      );
    }
    if (held !== null && (side === "long" ? newStop <= held + 1e-9 : newStop >= held - 1e-9)) {
      return keep(
        `The trade's furthest price since it filled at ${base.fill_at_utc} is ${best}, ${shownR} times the ${base.risk} its fill fixed, and the trail's level for that is ${newStop}; the position's own stop is ${held}, at or past it, so nothing is sent - the stop already placed is the one the market has to come back through.`
      );
    }
    if (base.target !== null && (side === "long" ? newStop >= base.target : newStop <= base.target)) {
      return keep(
        `The trail's level for a furthest price of ${best} - ${shownR} times the ${base.risk} this trade's fill fixed - is ${newStop}, at or past the target ${base.target} it was placed with: a stop there would be the target itself, and the target is what answers this trade, so nothing is sent.`
      );
    }
    return move(
      `The trade on ${row?.symbol} has run to ${shownR} times the ${base.risk} its fill fixed: the furthest price since ${base.fill_at_utc} is ${best} (${reading}), so the stop follows the market and stays ${trailBehindR} times that risk behind it - ${newStop}, ${atR} times the risk and ${trailBehindR}R below the furthest point - through the tool's modify.${floored ? ` The trail's own level would be ${priceOnDigits(instrument, trailLevel)}, but the stop keeps this trade's breakeven floor of ${keptLevel} rather than giving it back.` : ""} The stop it already holds is ${held === null ? "unstated" : held}, so this is a step forward and never one back, and the target at ${base.target} is carried through unchanged.`,
      { rung: "trail", trigger_price: trailFrom, new_stop: newStop, exit_price: exitPrice, at_r: atR, window_from_utc: base.fill_at_utc }
    );
  });
}

function positiveInteger(flag, raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new UsageError(`${flag} needs a positive integer, got ${raw}`);
  return value;
}

// The daily count's cap, or `null` for none. The owner removed the limit on 2026-11-14, so the default and the
// explicit words all mean the same thing; a positive whole number is a hand cap a registration asked for
// deliberately, and a number that is neither is a refusal rather than a number the loop quietly rounds.
function perDayCap(flag, raw) {
  const word = String(raw === null || raw === undefined ? "" : raw).trim().toLowerCase();
  if (word === "0" || NO_CAP_WORDS.includes(word)) return null;
  const value = Number(word);
  if (!Number.isInteger(value) || value <= 0) {
    throw new UsageError(
      `${flag} needs a positive whole number, or unlimited/none/off/0 for no cap, got ${JSON.stringify(raw)}`
    );
  }
  return value;
}



// Every invocation of the order tool is built here, so the one place that names the tool is one place. A read
// is the tool's own read-only `status`; a send adds the ticket's numbers and the tool's `--confirm-live`.
function toolArgs(action, options, extra = []) {
  const args = [path.resolve(REPO_ROOT, ORDER_TOOL_RELATIVE), action];
  if (options.terminal) args.push("--path", options.terminal);
  args.push("--journal", path.resolve(REPO_ROOT, options.journal));
  // Lane 1's own arguments are what they always were: the tool's defaults are lane 1's magic, so it is named only
  // when a lane carries a different one, and the identity file is named only when the lane has one. That keeps the
  // published evidence for lane 1 - its task's XML and its journal - byte-identical to before this lane existed.
  if (options.magic !== undefined && options.magic !== ORDER_MAGIC) args.push("--magic", String(options.magic));
  if (options.expectIdentity) args.push("--expect-identity", path.resolve(REPO_ROOT, options.expectIdentity));
  return args.concat(extra);
}

function tail(text, limit = 200) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  return trimmed.slice(-limit).replace(/\s+/g, " ");
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

// The tool prints its human lines and then one JSON record as the last line. Reading that record rather than
// the printed block is what keeps this loop on the tool's own words, refusals included.
function parseToolRecord(stdout) {
  const lines = String(stdout || "").split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line.startsWith("{")) continue;
    try {
      return JSON.parse(line);
    } catch {
      // Not this line; keep looking upwards.
    }
  }
  return null;
}

// One run of the tool. Nothing here decides anything: it spawns, waits, and hands back the tool's own record
// and exit code, so the reasons a trade did or did not happen are the sender's own words.
function runTool(spawn, options, args) {
  const result = spawn(options.python || "python", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: TOOL_TIMEOUT_MS,
    windowsHide: true
  });
  const exitCode = typeof result?.status === "number" ? result.status : null;
  if (result?.error) {
    return { exitCode, record: null, error: String(result.error.message || result.error).slice(0, 200) };
  }
  const record = parseToolRecord(result?.stdout);
  const error = record ? null : tail(result?.stderr) || tail(result?.stdout) || `the order tool exited ${exitCode}`;
  return { exitCode, record, error };
}

// The account as the terminal has it, with this lane's own tickets picked out by the magic the tool marks
// them with. A read that does not come back as a status record is null, which is a refusal: a loop that
// cannot see the account must not place anything into it.
function liveFromStatus(record, magic = ORDER_MAGIC) {
  if (!record || record.action !== "status") return null;
  const positions = Array.isArray(record.positions) ? record.positions : [];
  const orders = Array.isArray(record.orders) ? record.orders : [];
  const ours = positions.concat(orders).filter(row => Number(row?.magic) === magic);
  return { account: record.account || null, positions, orders, ours };
}

// What has already been placed. The one thing this file must not lose between runs is which signal bars have
// been taken: without it a loop ticking every five minutes would place the same ticket again.
function readState(statePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, statePath), "utf8"));
    return {
      placements: Array.isArray(parsed?.placements) ? parsed.placements : [],
      cancellations: Array.isArray(parsed?.cancellations) ? parsed.cancellations : [],
      closes: Array.isArray(parsed?.closes) ? parsed.closes : [],
      moves: Array.isArray(parsed?.moves) ? parsed.moves : [],
      // The positions this loop has seen filled, by ticket: the instant it first saw each one as a position, which
      // is the conservative stand-in for a fill time the snapshot does not state. It is what stops a restart from
      // re-reading a trade's earlier price action as if it had just happened, and what keeps one position's window
      // from being inherited by another.
      fills: parsed?.fills && typeof parsed.fills === "object" && !Array.isArray(parsed.fills) ? parsed.fills : {},
      // The set-ups this session has already answered: a target the market reached earlier in the trading session
      // retires that level, direction and target until the session rolls, and a restart reads the retirement back
      // rather than putting the same ticket back under a move that has already happened.
      retired: Array.isArray(parsed?.retired) ? parsed.retired : [],
      // The blind lane's state: the pair of rungs each symbol is watching, when it was selected and why. It is
      // state rather than a reading, because the pair has to outlive a restart and stay fixed under a working
      // limit - a run that re-selected on every tick would move its own entry line between the send and the fill.
      blind: parsed?.blind && typeof parsed.blind === "object" && !Array.isArray(parsed.blind) ? parsed.blind : {},
      // Every ask from the dashboard's Open positions table this loop has already answered, whether it acted
      // on it or left it alone. It is what makes a request a one-shot: the page's log is append-only, so the
      // only place a request can be marked as dealt with is here.
      close_requests: Array.isArray(parsed?.close_requests) ? parsed.close_requests : [],
      // The set-ups whose cancellation is still owed an answer: written before the removal is sent, so a run
      // that dies between the send and the reconciliation leaves a row the next tick reads back. It is what
      // makes a lost race to a fill a fact the lane follows up rather than a moment nobody saw.
      invalidation: Array.isArray(parsed?.invalidation) ? parsed.invalidation : [],
      // The morning ranges a lane that prices inside one has fixed for the sessions it traded: the main line
      // nearest the session's opening price and the spacing around it, written down the first time each could be
      // read (owner, 2026-12-08). A restart reads the same line and the same spacing back, so a later tick cannot
      // move a reference the morning fixed. The two called lanes that hold their level write none.
      boundaries: Array.isArray(parsed?.boundaries) ? parsed.boundaries : [],
      // The set-up this lane selected for each London session, and the instruments its reached targets locked for the
      // rest of that session (owner, 2026-12-09). Both are state rather than readings for the same reason the morning
      // range is: a selection has to survive a restart and hold under a working limit, and a lock has to outlive the
      // tick that wrote it. A lane whose row states neither rule writes neither block.
      selection: Array.isArray(parsed?.selection) ? parsed.selection : [],
      locks: Array.isArray(parsed?.locks) ? parsed.locks : []
    };
  } catch {
    // No readable state is an empty state: a fresh machine's first run is not a reason to refuse.
    return { placements: [], cancellations: [], closes: [], moves: [], close_requests: [], blind: {}, fills: {}, retired: [], invalidation: [], boundaries: [], selection: [], locks: [] };
  }
}

function writeState(statePath, state) {
  const resolved = path.resolve(REPO_ROOT, statePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const placements = state.placements.slice(-STATE_HISTORY);
  const cancellations = (state.cancellations || []).slice(-STATE_HISTORY);
  const closes = (state.closes || []).slice(-STATE_HISTORY);
  const moves = (state.moves || []).slice(-STATE_HISTORY);
  const closeRequestsAnswered = (state.close_requests || []).slice(-STATE_HISTORY);
  const blindPairs = state.blind && typeof state.blind === "object" ? state.blind : {};
  // The cancellations, closes, moves and answered requests are written only when there is one, so a file that
  // has never had a removal, an exit, a stop moved or an ask from the page keeps the shape it has always had.
  const payload = { placements };
  if (cancellations.length) payload.cancellations = cancellations;
  if (closes.length) payload.closes = closes;
  if (moves.length) payload.moves = moves;
  if (closeRequestsAnswered.length) payload.close_requests = closeRequestsAnswered;
  // The watched pairs are written whenever the lane has any, and a lane that never selects one keeps a file
  // without the block - the blind lane's state is its own, and the two called lanes do not grow a key they do
  // not use.
  if (Object.keys(blindPairs).length) payload.blind = blindPairs;
  // The fills this loop has seen and the set-ups this session has retired are evidence of what the account and the
  // market did, not of anything this loop sent, so they travel whenever there is one: a run that sent nothing still
  // writes the fill it first saw, because the next run's window opens there.
  const fills = state.fills && typeof state.fills === "object" ? state.fills : {};
  const fillKeys = Object.keys(fills);
  if (fillKeys.length) {
    payload.fills = Object.fromEntries(fillKeys.slice(-STATE_HISTORY).map(ticket => [ticket, fills[ticket]]));
  }
  const retired = (state.retired || []).slice(-STATE_HISTORY);
  if (retired.length) payload.retired = retired;
  // The reconciliation of invalidated set-ups travels whenever there is one: a row still waiting is the record
  // that makes a restart pick the race back up, and a row that is done is what stops the same close being sent
  // twice.
  const invalidations = (state.invalidation || []).slice(-STATE_HISTORY);
  if (invalidations.length) payload.invalidation = invalidations;
  // The morning ranges are written only when a session has fixed one: a lane that holds its level never grows the
  // block, and a row states the session it belongs to so a later session's own reading is not read as this one's.
  const boundaries = (state.boundaries || []).slice(-STATE_HISTORY);
  if (boundaries.length) payload.boundaries = boundaries;
  // The session's own selection of each pair and the locks its reached targets armed (owner, 2026-12-09), written
  // whenever the lane has one: a row states the session it belongs to, so a later session's own reading is not read as
  // this one's, and a lane whose row states neither rule never grows the block.
  const selection = (state.selection || []).slice(-STATE_HISTORY);
  if (selection.length) payload.selection = selection;
  const locks = (state.locks || []).slice(-STATE_HISTORY);
  if (locks.length) payload.locks = locks;
  fs.writeFileSync(resolved, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return resolved;
}

// ---- Taking one ticket out by hand, from either of the two ways a person asks for it -------------------
// One act, two ways in. A ticket named on the command line and a ticket named by a row in the dashboard's
// own close-request log are the same act on the account: the terminal is read first, the ticket still has to
// carry this lane's own magic, a working limit is cancelled and a position is exited at the market, and
// --confirm-live still decides whether anything is sent. What differs is only who asked, which the row's
// comment and the run's own reason say, so a reader can tell a hand run from a press on the page.
//
// The record this fills is the one the flag has always filled: `hand` for the act, `terminal` for what was
// read, `placements` emptied, because a close is not a trade this loop placed.
function takeTicketOut({ options, record, statePath, spawn, now, ticket, comment, request, state: injectedState }) {
  const handTicket = Number(ticket);
  const read = runTool(spawn, options, toolArgs("status", options));
  const live = liveFromStatus(read.record);
  if (!live) {
    record.terminal_read = {
      exit_code: read.exitCode,
      refused: read.record?.refused === true,
      message: read.record?.message ? String(read.record.message).slice(0, 300) : null,
      error: read.error
    };
    return {
      status: "refused",
      exitCode: 1,
      outcome: "terminal_unreadable",
      reason: `the terminal could not be read, so ticket ${handTicket} could not be looked up and nothing was sent: ${read.error || record.terminal_read.message || `the order tool exited ${read.exitCode}`}`
    };
  }
  record.terminal = {
    account: live.account?.login_masked ?? null,
    server: live.account?.server ?? null,
    positions_open: live.positions.length,
    orders_open: live.orders.length,
    ours: live.ours.length
  };
  record.placements = [];
  const position = live.positions.find(row => Number(row?.ticket) === handTicket) || null;
  const order = live.orders.find(row => Number(row?.ticket) === handTicket) || null;
  const ours = live.ours.find(row => Number(row?.ticket) === handTicket) || null;
  record.hand = {
    ticket: handTicket,
    artifacts_read: false,
    kind: position ? "position" : order ? "working_limit" : null,
    symbol: position?.symbol ?? order?.symbol ?? null,
    side: rowDirection(position || order),
    ours: ours !== null,
    action: null,
    sent: false,
    done: false,
    refused: false,
    retcode_name: null,
    tool_exit: null,
    done_at_utc: null,
    tool_reason: null
  };
  // A ticket an ask from the page named carries the ask's own id, its stamp and who asked, so the state file
  // says which press produced the row rather than only that something took the ticket out.
  if (request) {
    record.hand.request_id = request.request_id;
    record.hand.requested_at_utc = request.requested_at_utc;
    record.hand.requested_by = request.requested_by;
    record.hand.account = request.account || null;
    // Defence in depth on the same fact the ask carried. The row named a lane and a masked login; the terminal
    // read a moment ago is the account those have to match. A row copied from the other lane's page, or a
    // terminal logged into the other account since the ask was written, is refused here - before the ticket is
    // looked up in this loop's own magic - so nothing can be closed on the wrong account.
    const owned = closeRequests.accountMatches(request, {
      lane: options.lane,
      loginMasked: live.account?.login_masked ?? null,
      server: live.account?.server ?? null
    });
    if (!owned.ok) {
      record.status = "nothing_to_close";
      record.reason = `${owned.reason}, so ticket ${handTicket} was not taken out: nothing was sent.`;
      return { status: "nothing_to_close", exitCode: 0, outcome: "foreign_account", reason: record.reason };
    }
  }

  // A ticket on the account that is not this loop's own is not this loop's to take out: a position opened by
  // hand or by another lane is left alone, and the reason says which of the two facts failed rather than
  // "not found".
  if (!ours) {
    record.status = "nothing_to_close";
    record.reason = position || order
      ? `ticket ${handTicket} is on this account but does not carry this loop's own magic, so it is not this loop's to take out: nothing was sent.`
      : `ticket ${handTicket} is not an open order or position on this account: there is nothing to close.`;
    return { status: "nothing_to_close", exitCode: 0, outcome: "nothing_to_close", reason: record.reason };
  }
  // The kind decides the tool's own action: a position is exited at the market and a resting limit is taken
  // back out. One flag, because from the user's side both are "be out of this ticket".
  const action = position ? "close" : "cancel";
  record.hand.action = action;
  if (!options.confirmLive) {
    record.status = "planned";
    record.reason = `not armed: --confirm-live was not passed, so ticket ${handTicket} would have been taken out as a ${action} and nothing was sent.`;
    return { status: "planned", exitCode: 0, outcome: "planned", reason: record.reason };
  }
  const result = runTool(spawn, options, toolArgs(action, options, [
    "--ticket", String(handTicket),
    "--comment", comment,
    "--confirm-live"
  ]));
  const answer = result.record?.answer || null;
  record.hand.sent = true;
  record.hand.done = answer?.done === true;
  record.hand.refused = result.record?.refused === true;
  record.hand.retcode_name = answer?.retcode_name ?? null;
  record.hand.tool_exit = result.exitCode;
  record.hand.done_at_utc = record.hand.done ? new Date(now()).toISOString() : null;
  record.hand.tool_reason = record.hand.done
    ? null
    : (result.record?.message ? String(result.record.message).slice(0, 300) : result.error);
  // Only what was sent and landed is written down, the way every other send in this file is: the state file is
  // this lane's record of what it did to the account, and one of these acts is one of those.
  if (record.hand.done) {
    const handState = injectedState || readState(statePath);
    const handRow = { ...record.hand, comment };
    if (action === "close") {
      handState.closes = (handState.closes || []).concat([handRow]);
    } else {
      handState.cancellations = (handState.cancellations || []).concat([handRow]);
    }
    writeState(statePath, handState);
  }
  if (record.hand.sent && !record.hand.done && !record.hand.refused) {
    record.status = "send_failed";
    record.reason = `ticket ${handTicket} was sent to the terminal as a ${action} and did not land; the order tool's own journal holds the terminal's answer.`;
    return { status: "send_failed", exitCode: 1, outcome: "send_failed", reason: record.reason };
  }
  if (record.hand.done) {
    const kindWord = action === "close" ? "position" : "working limit";
    record.status = action === "close" ? "closed" : "cancelled";
    record.reason = request
      ? `${kindWord} ${handTicket} was taken out in answer to the dashboard's close request asked at ${request.requested_at_utc}, and nothing else was read, reviewed or placed this run.`
      : `${kindWord} ${handTicket} was taken out by hand, and nothing else was read, reviewed or placed this run.`;
    return { status: record.status, exitCode: 0, outcome: record.status, reason: record.reason };
  }
  record.status = "refused";
  record.reason = `ticket ${handTicket} was refused before anything was sent: ${record.hand.tool_reason}`;
  return { status: "refused", exitCode: 0, outcome: "refused", reason: record.reason };
}

// ---- The dashboard's own close request, read once per run ----------------------------------------------
// The published branch is asked for the log first, because the page commits there and a request that waits
// for the checkout under this tick to be refreshed is a request answered half an hour late. The fetch moves
// FETCH_HEAD and nothing else, so it disturbs no branch and no working tree the publisher is using. The
// checkout's own copy is the fallback for a machine with no remote to ask, and every failure here is a note
// in the record rather than a refusal: a network problem must not stop the loop trading.
function parseRequestsDocument(raw) {
  let parsed = null;
  try {
    parsed = JSON.parse(String(raw || ""));
  } catch (error) {
    return { state: null, error: `it could not be read as JSON: ${error.message}` };
  }
  const problems = closeRequests.validateRequestsState(parsed);
  if (problems.length) return { state: null, error: problems.join("; ") };
  return { state: closeRequests.normaliseState(parsed), error: null };
}

function readCloseRequests({ options, published, exec = spawnSync }) {
  const relative = options.closeRequests;
  if (relative === "off") return { enabled: false, source: null, state: null, error: null };
  const fetched = feedPublisher.git(
    ["-C", published, "fetch", "--quiet", options.requestsRemote, options.requestsBranch],
    { exec }
  );
  if (fetched.ok) {
    const shown = feedPublisher.git(["-C", published, "show", `FETCH_HEAD:${relative}`], { exec });
    if (shown.ok) {
      const parsed = parseRequestsDocument(shown.stdout);
      if (parsed.state) return { enabled: true, source: `FETCH_HEAD:${relative}`, state: parsed.state, error: null };
      return { enabled: true, source: null, state: null, error: `the published ${relative} is not a close-request document this loop can act on: ${parsed.error}` };
    }
  }
  const local = resolveInside(published, relative);
  try {
    const parsed = parseRequestsDocument(fs.readFileSync(local, "utf8"));
    if (parsed.state) return { enabled: true, source: relativePath(local), state: parsed.state, error: null };
    return { enabled: true, source: null, state: null, error: parsed.error };
  } catch (error) {
    const why = fetched.ok ? relativePath(local) : (fetched.stderr || fetched.error?.message || "git could not be run");
    return { enabled: true, source: null, state: null, error: `the close-request log could not be read (${why}): ${error.message}` };
  }
}

// One ask per run, the oldest this loop has not already answered. The ask is taken before the artifacts and
// before the freshness gate for the same reason a hand-run close is: the instruction is to be out of a named
// ticket rather than to read the market. What comes back is the act itself - its status, its reason and the
// code the run exits with - or null when there was nothing to act on, in which case the run carries on and
// judges the market as it always did.
//
// The ask is written into the state whatever the outcome was, including "there was nothing to close",
// because it is this file and not the page's log that makes an ask a one-shot: the page's log is append-only
// and cannot mark anything as dealt with.
function closeRequestStep({ options, record, published, statePath, spawn, now, state: injectedState, exec = spawnSync }) {
  const read = readCloseRequests({ options, published, exec });
  record.close_requests = {
    enabled: read.enabled,
    lane: options.lane ?? null,
    source: read.source,
    error: read.error,
    published: read.state ? read.state.requests.length : null,
    asked: null,
    taken: null,
    answered: []
  };
  if (!read.enabled || !read.state) return null;
  const state = injectedState || readState(statePath);
  // Every ask now names the account it was asked on. A loop that was not told its own lane cannot claim one,
  // and saying so once per run is better than acting on a row that might belong to the other account.
  if (!options.lane) {
    record.close_requests.error =
      "this loop was not told which lane it is (--lane), so it cannot claim a close request: every ask names its account now, and a loop without a lane must not act on one.";
    return null;
  }
  // What this lane has already dealt with: its own answers, and the closes and cancellations it wrote when an
  // ask turned into an act. Both make an id answered, and an answered id is a replay rather than a close.
  const answered = new Set((state.close_requests || []).map(row => row?.request_id).filter(Boolean));
  (state.closes || []).concat(state.cancellations || []).forEach(row => {
    if (row?.request_id) answered.add(row.request_id);
  });
  const answeredRows = new Set((state.close_requests || []).map(row => row?.request_id).filter(Boolean));
  const askedAtMs = now();
  const acks = [];
  const answer = (request, fields) => {
    const row = closeRequests.answerFor(request, {
      answeredAtUtc: new Date(askedAtMs).toISOString(),
      source: read.source,
      ...fields
    });
    acks.push(row);
    record.close_requests.answered.push({
      request_id: row.request_id,
      ticket: row.ticket,
      outcome: row.outcome,
      reason: row.reason
    });
    return row;
  };

  // Walk the log once, oldest ask first. A row is refused for exactly one reason and that reason is written
  // down: it was already answered, it has expired, it names another account, or it is this lane's and waits.
  // Only the waiting rows are candidates, and only the oldest of them is taken this run.
  const mine = [];
  for (const request of read.state.requests) {
    if (answered.has(request.request_id)) {
      if (!answeredRows.has(request.request_id)) {
        answer(request, {
          outcome: closeRequests.ANSWER_OUTCOMES.replay,
          reason: `ask ${request.request_id} was already answered by this lane, so it is not acted on again.`
        });
      }
      continue;
    }
    if (!closeRequests.isOpenRequest(request, askedAtMs)) {
      answer(request, {
        outcome: closeRequests.ANSWER_OUTCOMES.expired,
        reason: `ask ${request.request_id} expired at ${request.expires_at_utc || "the end of its window"} without being acted on: nothing was sent.`
      });
      continue;
    }
    const ownership = closeRequests.accountMatches(request, { lane: options.lane });
    if (!ownership.ok) {
      answer(request, {
        outcome: closeRequests.ANSWER_OUTCOMES.foreign_account,
        reason: `${ownership.reason}: this lane left it alone, and nothing was sent.`
      });
      continue;
    }
    mine.push(request);
  }

  if (acks.length) {
    state.close_requests = (state.close_requests || []).concat(acks);
    writeState(statePath, state);
  }
  if (!mine.length) return null;

  const ask = mine[0];
  record.close_requests.asked = {
    request_id: ask.request_id,
    ticket: ask.ticket,
    symbol: ask.symbol,
    requested_at_utc: ask.requested_at_utc,
    expires_at_utc: ask.expires_at_utc,
    requested_by: ask.requested_by,
    account: ask.account
  };
  const act = takeTicketOut({
    options,
    record,
    statePath,
    spawn,
    now,
    ticket: ask.ticket,
    comment: `${COMMENT_PREFIX}asked`,
    request: ask
  });
  const after = injectedState || readState(statePath);
  after.close_requests = (after.close_requests || []).concat([closeRequests.answerFor(ask, {
    answeredAtUtc: new Date(now()).toISOString(),
    outcome: act.outcome,
    source: read.source,
    action: record.hand?.action ?? null,
    done: record.hand?.done === true,
    reason: act.reason
  })]);
  writeState(statePath, after);
  record.close_requests.taken = {
    request_id: ask.request_id,
    ticket: ask.ticket,
    action: record.hand?.action ?? null,
    outcome: act.outcome,
    done: record.hand?.done === true,
    code: act.exitCode,
    reason: act.reason
  };
  return act;
}


function signalKey(symbol, timeUtc) {
  return `${symbol}|${timeUtc || "unknown"}`;
}

function takenSignals(state) {
  const taken = new Set();
  state.placements.forEach(row => taken.add(signalKey(row?.symbol, row?.signal_time_utc)));
  return taken;
}

// A price out of a row this lane wrote down, or NaN: a null is a price that was never stated rather than zero, and
// `Number(null)` is zero - the one reading that would match an empty level against a real one.
function readNumber(value) {
  if (value === null || value === undefined || value === "") return Number.NaN;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

// The last limit this lane left at a level and took back out unfilled because the call it waited on ended. It is
// the event the owner drew apart from an exit on 2026-11-12: nothing filled, so no position was stopped out, but
// the set-up ended and the level's next ticket needs a crossing under whatever call is published after it. A
// placement that follows it at the same level is a *replacement* of that limit rather than a fresh entry, and the
// log says so, because the two are different events even though the same gate authorises both.
function withdrawnUnfilledAt(state, symbol, level) {
  const rows = (Array.isArray(state?.cancellations) ? state.cancellations : [])
    .filter(row => row && row.call_ended === true && row.symbol === symbol && row.cancelled !== false);
  if (!rows.length) return null;
  const stamp = row => Date.parse(row?.cancelled_at_utc || row?.decided_at_utc || "") || 0;
  const newest = rows.reduce((latest, row) => (latest === null || stamp(row) >= stamp(latest) ? row : latest), null);
  if (!newest) return null;
  const entry = readNumber(level);
  const price = readNumber(newest.entry);
  // Same level, to the instrument's own precision: a limit replaced at a different line is a fresh ticket, not
  // this one put back.
  if (!Number.isFinite(entry) || !Number.isFinite(price) || Math.abs(entry - price) > 1e-9) return null;
  return {
    ticket: newest.ticket ?? null,
    level: price,
    cancelled_at_utc: newest.cancelled_at_utc ?? null,
    reason: typeof newest.reason === "string" ? newest.reason : null
  };
}

// Placements, not attempts: a ticket the tool refused never became a trade and does not spend the day's cap. A
// re-entry does not spend it either: it is the same trade put back at the level it was triggered on rather than a
// second trade, and the user's rule is that the level is re-entered until the call changes or the target is taken,
// which is not something a daily count of trades should be able to stop.
function placementsToday(state, nowMs) {
  return todayPlacements(state, nowMs).filter(row => row?.reentry !== true).length;
}

// The re-entries a day carries, stated beside the trades it opened so a reader can tell the two apart in the log.
function reentriesToday(state, nowMs) {
  return todayPlacements(state, nowMs).filter(row => row?.reentry === true).length;
}

// The day `--max-per-day` counts in, and the day every other reading counts in: **the strategy's own session,
// 05:00 to 05:00 in London on the next local date** (owner, 2026-12-06). It used to be the calendar day the FTMO
// account's own limits roll on - `Europe/Prague`, whose midnight is 23:00 in London - which was a reading of the
// broker's clock rather than an instruction. The count is now the same window the levels are judged in, so the
// number a reader sees beside a run and the session a target retires a set-up in can never be two different days.
// The zone is named rather than expressed as an offset, so both clock changes are the platform's arithmetic and
// not a table kept here. This is a placement counter, not a loss-limit guard.
const TRADE_DAY_TIMEZONE = strategy.SESSION_TIMEZONE;
const TRADE_DAY_START_HOUR = strategy.SESSION_START_HOUR;

// A session in the trading zone, as YYYY-MM-DD, from an instant or an ISO string. The answer is the module's own
// `tradingSessionKey`, so there is one boundary in the live path rather than two. A stamp that cannot be read is
// `null` rather than today: a placement whose time is broken must never be counted as one of today's.
function tradeDayKey(value) {
  const ms = typeof value === "number" ? value : Date.parse(String(value ?? ""));
  if (!Number.isFinite(ms)) return null;
  return strategy.tradingSessionKey(ms);
}

function todayPlacements(state, nowMs) {
  const day = tradeDayKey(nowMs);
  if (!day) return [];
  return (Array.isArray(state?.placements) ? state.placements : []).filter(
    row => row?.placed === true && tradeDayKey(row?.placed_at_utc) === day
  );
}

// The pair the blind lane is watching on each instrument, and why it is the pair it is. The owner's rule of
// 2026-11-14: "At startup and after a trade exits, select the nearest original full L2L above price and the nearest
// below. Keep those two levels fixed while waiting." So the pair is state, selected once and written down, and it is
// replaced on exactly the events he named: a run that finds no pair, a pair whose rung has left the marked set (its
// entry line is removed), and a pair whose trade has ended - by its target, its stop or a confirmed cancellation.
// Everything else keeps the rungs where they are, including price walking away from them, which is the whole point
// of fixing them.
//
// A pair selected before a restart is read back rather than re-selected: the state file is the memory, and a working
// limit placed against those two lines stays the ticket the account holds. `events` is what the log states, one row
// per instrument, so a reader can tell a pair that is still the first one from a pair that has just been replaced.
function blindWatchPairs({ state, joined, cycles = new Map(), nowMs = null } = {}) {
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const stored = state?.blind && typeof state.blind === "object" ? state.blind : {};
  const pairs = {};
  const events = [];
  instruments.forEach(instrument => {
    const symbol = instrument?.symbol || null;
    if (!symbol || instrument?.available === false) return;
    const marked = Array.isArray(instrument?.levels) ? instrument.levels : [];
    // A line whose set-up this session has already answered is not a line this lane may select its pair on: the
    // target that follows from it has been reached, so a ticket left there would be waiting on a move that has
    // already happened. The other side of the same line is a different set-up and keeps its own reading, so a line
    // is dropped only when both sides are retired; every other line, and the opposite direction everywhere else,
    // is left exactly as it was.
    const session = instantMs(nowMs) === null ? null : strategy.tradingSessionKey(instantMs(nowMs));
    // The whole window, not only its key: a retirement row written before the definition changed is read by the
    // instant it carries rather than by a key that means a different day now.
    const sessionWindow = instantMs(nowMs) === null ? null : strategy.sessionWindow(instantMs(nowMs));
    const retired = Array.isArray(state?.retired) ? state.retired : [];
    const levels = session === null ? marked : marked.filter(level => {
      const price = Number(level?.price);
      const long = retiredSetup({ state: { retired }, symbol, side: "long", level: price, target: null, session, sessionWindow });
      const short = retiredSetup({ state: { retired }, symbol, side: "short", level: price, target: null, session, sessionWindow });
      return !(long && short);
    });
    if (!levels.length) return;
    const point = Number(instrument?.point);
    const previous = stored[symbol] && typeof stored[symbol] === "object" ? stored[symbol] : null;
    const standing = previous ? strategy.pairStanding({ pair: previous, levels: marked, point }) : { ok: false, missing: [] };
    const cycle = cycles instanceof Map ? cycles.get(symbol) || null : null;
    // When the pair's trade ended, by either of the two endings that are an event on this lane: the account's own
    // close of the position (its stop or its target) and the withdrawal of a limit that never filled. A hand close
    // lands in the same record, and it is an exit the owner named too, so it re-selects as well.
    const endedAt = cycle ? (cycle.last_exit_utc || cycle.withdrawn?.cancelled_at_utc || cycle.withdrawn?.decided_at_utc || null) : null;
    const endedMs = endedAt ? Date.parse(endedAt) : Number.NaN;
    const selectedMs = previous?.selected_at_utc ? Date.parse(previous.selected_at_utc) : Number.NaN;
    const exitedSince = Number.isFinite(endedMs) && (!Number.isFinite(selectedMs) || endedMs >= selectedMs);
    // Both sides of the pair this lane is watching can be answered by the session itself: its long line's target
    // reached and its short line's target reached. The pair is then watching two moves that have already happened,
    // so it is re-selected out to the next lines rather than held for the rest of the day. One side alone is not
    // enough: that side is refused and the other one still trades.
    const lowerRetired = previous && session !== null
      && retiredSetup({ state: { retired }, symbol, side: "long", level: Number(previous.lower?.price), target: null, session, sessionWindow });
    const upperRetired = previous && session !== null
      && retiredSetup({ state: { retired }, symbol, side: "short", level: Number(previous.upper?.price), target: null, session, sessionWindow });
    const pairRetired = Boolean(lowerRetired && upperRetired);
    // The first run of a new session is the lane's startup: the pair is re-selected around the price the new session
    // opens at rather than carried over from the last one. Inside the session it stands, which is what "fixed while
    // it waits" means - a restart between two ticks reads the pair back instead of moving it under a working limit.
    const selectedDay = previous?.selected_at_utc ? tradeDayKey(previous.selected_at_utc) : null;
    const today = tradeDayKey(nowMs);
    const newDay = Boolean(previous) && selectedDay !== null && today !== null && selectedDay !== today;
    const reason = !previous
      ? "no pair was written down for this instrument, so this run selects one"
      : !standing.ok
        ? `the pair's rung${standing.missing.length === 1 ? "" : "s"} ${standing.missing.join(", ")} left the marked set, so the pair is re-selected`
        : pairRetired
          ? `both set-ups on the pair have had their target reached in this session (${previous.lower?.price} long, ${previous.upper?.price} short), so the next two lines are selected`
          : exitedSince
            ? `the pair's trade ended at ${endedAt}, so the next two lines are selected again`
            : newDay
              ? `the pair was selected on ${selectedDay} and this is the first run of ${today}, so the two lines are selected again`
              : null;
    if (!reason) {
      pairs[symbol] = previous;
      events.push({ symbol, action: "kept", lower: previous.lower?.price ?? null, upper: previous.upper?.price ?? null, selected_at_utc: previous.selected_at_utc ?? null, reason: "the pair is still the one this lane selected, and its two levels stay fixed while it waits" });
      return;
    }
    const bars = Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [];
    const newestClose = bars.length ? Number(bars[bars.length - 1]?.close) : Number.NaN;
    const price = Number.isFinite(newestClose) ? newestClose : null;
    const pair = strategy.watchPair({ levels, price });
    if (!pair) {
      events.push({ symbol, action: "none", reason: `${reason}, and no original L2L line stands on either side of ${price ?? "an unreadable price"}, so no pair can be selected` });
      return;
    }
    const selectedAt = Number.isFinite(Number(nowMs)) ? new Date(Number(nowMs)).toISOString() : new Date().toISOString();
    pairs[symbol] = {
      price: pair.price,
      lower: pair.lower,
      upper: pair.upper,
      selected_at_utc: selectedAt,
      reason
    };
    events.push({
      symbol,
      action: previous ? "reselect" : "select",
      price: pair.price,
      lower: pair.lower?.price ?? null,
      upper: pair.upper?.price ?? null,
      selected_at_utc: selectedAt,
      replacing: previous
        ? { lower: previous.lower?.price ?? null, upper: previous.upper?.price ?? null, selected_at_utc: previous.selected_at_utc ?? null }
        : null,
      reason
    });
  });
  return { pairs, events };
}


// ---- FTMO 2's morning boundary: the one range a replaced set-up may sit in (owner, 2026-12-08) ----------------
//
// The instruction, in the owner's own terms: FTMO 2 must not reserve a pair indefinitely, but it must not chase
// either. Its fixed morning reference is the main L2L line nearest the price the session opened at (05:00 London),
// and the morning full-level spacing around that line, both frozen for the whole session including across restarts.
// Entry levels within one full spacing either side are permitted, the boundary levels themselves included. That
// definition is about *where a ticket may sit*. It forces no close and locks nothing out for the day: a set-up the
// candles confirm outside the range simply does not take the pair, and the level the pair already carries keeps it.
//
// The pieces below are the reading, the store and the one predicate `decide()` asks. Nothing here sends anything.

// The bar a session opened on: the M5 candle that starts at the session's own first instant, and, when the
// snapshot does not carry that candle - a market that opened late, or a history whose window begins after the
// boundary - the first candle it does carry at or after it. Which of the two it was travels with the price,
// because a reference taken from the second candle of the session is a different fact from the opening candle's.
function sessionOpeningBar({ instrument, sessionStartMs } = {}) {
  const start = instantMs(sessionStartMs);
  if (start === null) return null;
  const bars = (Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [])
    .map(row => ({ at: instantMs(row?.time_utc), open: readNumber(row?.open) }))
    .filter(row => row.at !== null && Number.isFinite(row.open))
    .sort((a, b) => a.at - b.at);
  const opening = bars.find(row => row.at === start) || null;
  if (opening) return { price: opening.open, at: opening.at, basis: "opening-bar" };
  const later = bars.find(row => row.at > start) || null;
  if (later) return { price: later.open, at: later.at, basis: "first-bar" };
  return null;
}

// The boundary one instrument's replacements are judged against: the main L2L line nearest that opening price, and
// one full main-line spacing either side of it. `missing` is a stated reason rather than a default, because a
// boundary this run cannot read must not become a boundary it invents - a pair whose reference cannot be read
// keeps the level it stands on, exactly as it does when the candles confirm nothing inside the range.
//
// What "one full spacing" is, when a ladder is not perfectly even: the gap on the price's own side of the reference
// line - the interval the opening price actually sits in - and the smaller of the two gaps when the price opened
// exactly on the line. Both are read off the ladder itself rather than from a stated step, so a ladder that has
// been extended by hand is measured where the price is.
function morningBoundary({ symbol, instrument, sessionStartMs } = {}) {
  const bar = sessionOpeningBar({ instrument, sessionStartMs });
  const opening = bar ? priceOnDigits(instrument, bar.price) ?? bar.price : null;
  if (!bar) {
    return {
      symbol,
      missing: `this snapshot carries no M5 candle at or after the session's first instant, so the price ${symbol} opened the session at cannot be read, and neither the main line nearest it nor the spacing around that line can be stated`
    };
  }
  const ladder = strategy.gridLevels(instrument?.levels, "full");
  if (ladder.length < 2) {
    return {
      symbol,
      missing: `the ladder carries ${ladder.length} main line(s) for ${symbol}, and a range needs two: the line nearest the opening price ${opening} and the spacing around it cannot be stated`
    };
  }
  const distance = level => Math.abs(Number(level.price) - bar.price);
  const reference = ladder.reduce((best, level) => {
    if (best === null) return level;
    const closer = distance(level) < distance(best);
    // An exact tie is not a reading, so it is broken towards the lower line and the tie is stated beside the
    // numbers rather than left for a reader to recompute.
    const tieBelow = distance(level) === distance(best) && Number(level.price) < Number(best.price);
    return closer || tieBelow ? level : best;
  }, null);
  const referencePrice = Number(reference.price);
  const above = ladder
    .filter(level => Number(level.price) > referencePrice)
    .sort((a, b) => Number(a.price) - Number(b.price))[0] || null;
  const below = ladder
    .filter(level => Number(level.price) < referencePrice)
    .sort((a, b) => Number(b.price) - Number(a.price))[0] || null;
  const upGap = above ? Number(above.price) - referencePrice : null;
  const downGap = below ? referencePrice - Number(below.price) : null;
  const gaps = [upGap, downGap].filter(gap => Number.isFinite(gap) && gap > 0);
  if (!gaps.length) {
    return {
      symbol,
      missing: `the main line nearest ${symbol}'s opening price ${opening} has no line beside it, so the full spacing around ${referencePrice} cannot be read`
    };
  }
  const sideGap = bar.price > referencePrice ? upGap : bar.price < referencePrice ? downGap : null;
  const spacing = Number.isFinite(sideGap) && sideGap > 0 ? sideGap : Math.min(...gaps);
  const round = value => priceOnDigits(instrument, value) ?? value;
  return {
    symbol,
    reference_price: round(bar.price),
    reference_bar_utc: new Date(bar.at).toISOString(),
    reference_basis: bar.basis,
    reference_level: round(referencePrice),
    reference_side: bar.price === referencePrice ? "on-the-line" : bar.price > referencePrice ? "line-below-price" : "line-above-price",
    spacing: round(spacing),
    lower: round(referencePrice - spacing),
    upper: round(referencePrice + spacing),
    bound: above ? { price: round(Number(above.price)), role: above.role ?? null } : null,
    opposite: below ? { price: round(Number(below.price)), role: below.role ?? null } : null,
    ladder_lines: ladder.length,
    reason: `the main L2L line nearest the price ${symbol} opened the session at (${opening}, the ${bar.basis === "opening-bar" ? "opening bar" : "first bar of the session"}) is ${round(referencePrice)}, and one full main-line spacing either side of it is ${round(spacing)}: entries from ${round(referencePrice - spacing)} to ${round(referencePrice + spacing)} are inside the morning range, both ends included`
  };
}

// The boundaries a run prices inside, read back from the state file when this session already has them and written
// down the first time each one can be read. That is what "frozen for the session, including across restarts" means
// here: a later tick that reads a different ladder or a different opening price does not move a line the morning
// fixed, and the row carries the bar, the spacing and both ends so a reader can check the arithmetic without
// recomputing it. A boundary this run cannot read is stated to the record and *not* written down, so a later tick
// can read it once the snapshot carries the candle rather than inheriting an absence for the rest of the day.
function frozenBoundaries({ state, joined, sessionWindow = null, nowMs = null } = {}) {
  const session = sessionWindow ? sessionWindow.key : null;
  const rows = {};
  const events = [];
  const written = [];
  if (!session) return { rows, events, written };
  const stored = Array.isArray(state?.boundaries) ? state.boundaries : [];
  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  instruments.forEach(instrument => {
    const symbol = instrument?.symbol || null;
    if (!symbol) return;
    const known = stored.find(row => row
      && row.symbol === symbol
      && String(row.session ?? "") === String(session)
      && row.session_basis === strategy.SESSION_BASIS) || null;
    if (known) {
      rows[symbol] = known;
      events.push({
        symbol,
        action: "kept",
        reference_level: known.reference_level ?? null,
        lower: known.lower ?? null,
        upper: known.upper ?? null,
        reason: `this session's morning reference for ${symbol} was fixed at ${known.reference_level} when it was first read, so this run prices inside the same range rather than re-selecting a line at whatever price the day has since reached`
      });
      return;
    }
    const read = morningBoundary({ symbol, instrument, sessionStartMs: sessionWindow.start_ms });
    if (!read || read.missing) {
      rows[symbol] = read || { symbol, missing: `no boundary could be read for ${symbol}` };
      events.push({ symbol, action: "none", reason: read?.missing ?? `no boundary could be read for ${symbol}` });
      return;
    }
    const row = {
      ...read,
      session,
      session_basis: strategy.SESSION_BASIS,
      session_start_utc: sessionWindow.start_utc,
      session_end_utc: sessionWindow.end_utc,
      written_at_utc: new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()).toISOString()
    };
    rows[symbol] = row;
    written.push(row);
    events.push({
      symbol,
      action: "written",
      reference_price: row.reference_price,
      reference_level: row.reference_level,
      spacing: row.spacing,
      lower: row.lower,
      upper: row.upper,
      reason: row.reason
    });
  });
  return { rows, events, written };
}

// The one question `decide()` asks before it writes a put-back row on a `bounded` lane: may a set-up the candles
// have just confirmed take this pair instead of the level its standing trade was triggered at? Every part of the
// answer is a reading the caller already has - the level the market has left, the tickets the account does not
// carry, the line the candles confirmed, and the morning boundary.
//
// Which set-up it is asked about is the live planner's own answer, not a shape of this file's invention. `buildPlan()`
// returns one *reading* - `{stage, level, confirmation, deviation, plan, reason}` - so the stage and the evidence that
// earned it sit **beside** the ticket and never on it: the confirmed branch writes `stage: "confirmed"` and a `plan`
// of `{side, entry, stop, target, target_level, risk, reward, r_multiple, ...}` with no stage of its own. Asking the
// ticket for the stage (`plan.stage === "confirmed"`) was therefore a question no live reading could answer, which
// left the approved replacement rule of 2026-12-08 unreachable on FTMO 2 in production while every fixture that put a
// stage on the plan said it worked - the gap recorded in `docs/live-trading/SESSION_SELECTION_DEPLOY_20261209.md` §6.
function confirmedSetUp(reading, plan = null) {
  if (!reading || reading.stage !== "confirmed") return null;
  const ticket = reading.plan || plan || null;
  if (!ticket) return null;
  // A plan that states a stage of its own has to agree with the reading: `confirmed` beside `waiting` is not one
  // set-up. The live planner states none, which is the shape this reads.
  if (ticket.stage && ticket.stage !== "confirmed") return null;
  if (plan && plan !== ticket && plan.stage && plan.stage !== "confirmed") return null;
  // The three legs the owner's rule of 2026-11-13 is judged on, read where `buildPlan()` states them: the close that
  // held the level (`deviation.bar`), the excursion that left it (`deviation.excursion`), and the newest close back
  // across it, which is the candle the ticket is authorised on (`confirmation.time_utc`). All three are required, so
  // a reading that arrives `confirmed` without them - the deviated-reclaim lane answering with no deviation asked
  // for, a hand-built reading, a half-read set-up - prices nothing. This is a tightening, never a loosening: nothing
  // that was refused before is placed now, and the one thing that changes is that a real live confirmation is read.
  const deviation = reading.deviation || null;
  if (!deviation || deviation.left !== true) return null;
  if (!deviation.bar || !deviation.bar.time_utc) return null;
  if (!deviation.excursion || !deviation.excursion.time_utc) return null;
  if (!reading.confirmation || !reading.confirmation.time_utc) return null;
  return ticket;
}

// `ok: false` with no note is the reference model's own behaviour: nothing is being refused, the level simply holds
// the pair, so lane 1's rows read exactly as they read before this reading existed. A note is written only where
// the lane asked the question and the answer is worth stating in front of the ticket - and a set-up the candles have
// not confirmed to `confirmedSetUp`'s three legs is one of the silent refusals, so an unconfirmed reading leaves the
// standing level in place without a note about a replacement that was never available.
function standingReplacement({ reading, trade, plan = null, boundary = null, options = {} } = {}) {
  if (options?.standing !== "bounded") return { ok: false, note: null };
  if (!trade || trade.resting !== false) return { ok: false, note: null };
  const confirmed = confirmedSetUp(reading, plan);
  if (!confirmed) return { ok: false, note: null };
  const level = readNumber(reading?.level?.price ?? confirmed.entry);
  const standing = readNumber(trade.trigger_level);
  if (!Number.isFinite(level) || !Number.isFinite(standing)) return { ok: false, note: null };
  // The same line is the put-back this lane has always made, priced from the trade's own level; a replacement is
  // about a *different* line or it is not a replacement at all.
  if (Math.abs(level - standing) < 1e-9) return { ok: false, note: null };
  const lower = readNumber(boundary?.lower);
  const upper = readNumber(boundary?.upper);
  if (!boundary || boundary.missing || !Number.isFinite(lower) || !Number.isFinite(upper)) {
    const why = boundary?.missing
      || `neither end of this session's morning range can be read${boundary ? "" : ", and no boundary was taken for this pair"}`;
    return {
      ok: false,
      note: `No replacement was priced either: ${why}. The level ${standing} keeps the pair, because a set-up may only be replaced inside the morning range this lane fixed when the session opened.`
    };
  }
  if (level < lower || level > upper) {
    return {
      ok: false,
      note: `No replacement was sent at ${level}: this session's morning range runs from ${lower} to ${upper} - the main line nearest the 05:00 London price, ${boundary.reference_level}, and one full spacing ${boundary.spacing} either side of it - and a set-up outside that range does not take a pair this lane has already priced. The level ${standing} keeps the pair, and the range is not moved towards the market.`
    };
  }
  return {
    ok: true,
    level,
    boundary: {
      reference_price: boundary.reference_price ?? null,
      reference_level: boundary.reference_level ?? null,
      spacing: boundary.spacing ?? null,
      lower,
      upper
    },
    note: `the set-up at ${level} sits inside this session's morning range ${lower} to ${upper}, so it takes the pair from the level ${standing} the market has already left`
  };
}

// A set-up's identity inside one trading session: the pair, the direction, the level the entry sits on, and the
// target it aims at. Two tickets on the same pair at the same level aiming at the same target are one set-up, and
// a target the session has reached answers both of them; another level, the opposite direction or a different
// target is a different set-up and is not retired by that touch. A blind pair's target follows from its line and
// the lattice, so a row written there states the line and the direction and leaves the target open, which matches
// only rows that state none - a row that states a target matches only that target.
function setupIdentity({ symbol, side, level, target } = {}) {
  const price = value => (Number.isFinite(Number(value)) ? Number(value).toFixed(8) : "*");
  return [String(symbol ?? ""), String(side ?? ""), price(level), price(target)].join("|");
}

// Whether this set-up is already retired for the session the run is in, by a row written earlier - before a
// restart, or by a run that saw the touch first. The comparison is the identity above and the session, so a row
// from an earlier session retires nothing in this one.
//
// Two definitions have been in force, and the rows now say which one wrote them. A row carrying
// `session_basis: "london-05:00"` is this definition's own and matches on its key. A row without one was written
// under the broker-midnight definition (`Europe/Prague`, which is 23:00 in London) that ran until 2026-12-06, and
// its key is *not* this definition's key: 23:30Z on 6 December was session `2026-12-07` then and `2026-12-06` now.
// Such a row is therefore migrated by the instant it was written at - it retires a set-up while that instant is
// still inside the run's own session window - so a retirement already in force keeps its force for the rest of the
// session it belongs to and lapses at the new boundary, instead of being read against a key that no longer means
// the day it says. Neither reused blindly nor discarded: a legacy row outside the window retires nothing, exactly
// as a row from an earlier session does. `sessionWindow` is that window (`{start_ms, end_ms}`); a caller that does
// not have it falls back to the old key comparison rather than silently dropping the row.
function retiredSetup({ state, symbol, side, level, target, session, sessionWindow = null } = {}) {
  const rows = Array.isArray(state?.retired) ? state.retired : [];
  if (!session) return null;
  const key = setupIdentity({ symbol, side, level, target });
  const open = setupIdentity({ symbol, side, level, target: null });
  const start = Number(sessionWindow?.start_ms);
  const end = Number(sessionWindow?.end_ms);
  const window = Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
  return rows.find(row => {
    if (!row) return false;
    const stated = setupIdentity({ symbol: row.symbol, side: row.side, level: row.level, target: row.target });
    const sameSetup = stated === key
      // A row that states no target - the blind lane's, where the target follows from the line - matches the same
      // line and direction whatever target this run's own plan worked out.
      || ((row.target === null || row.target === undefined)
        && stated.split("|").slice(0, 3).join("|") === open.split("|").slice(0, 3).join("|"));
    if (!sameSetup) return false;
    const basis = row.session_basis === null || row.session_basis === undefined ? null : String(row.session_basis);
    if (basis === strategy.SESSION_BASIS) return String(row.session ?? "") === String(session);
    // Written under another definition: its key is not this session's key, so the instant it carries is the reading.
    // A row that carries no instant at all has nothing to migrate by, and falls back to the old key comparison rather
    // than being dropped - dropping a retirement is the one outcome that would revive a set-up the rule had answered.
    const instants = [row?.retired_at_utc, row?.first_touch_utc]
      .map(value => (value === null || value === undefined || value === "" ? Number.NaN : Date.parse(String(value))))
      .filter(Number.isFinite);
    if (window && instants.length) return instants.some(at => at >= window.start && at < window.end);
    return String(row.session ?? "") === String(session);
  }) || null;
}

// Whether a session window's silence is the market being shut or this pair's own history going missing, because
// an absence of bars is not by itself proof of either. The snapshot is the evidence: a bar printed on another pair
// inside the same stretch means the market was open, so a pair with none has a hole in its own history; no bar
// anywhere in the stretch means the market itself printed nothing - a weekend or an exchange holiday - and a target
// cannot have been reached in a stretch in which nothing traded. `state` is `traded` (this pair printed), `pair-missing`
// (the market printed, this pair did not) or `market-shut` (nothing printed anywhere). `others` names the pairs whose
// bars are the evidence, so a reader can check the reading rather than take it.
function windowSilence({ instruments = [], instrument = null, fromMs = null, toMs = null } = {}) {
  const start = instantMs(fromMs);
  const end = instantMs(toMs);
  if (start === null || end === null || end <= start) return null;
  const printed = candidate => {
    const bars = Array.isArray(candidate?.m5?.bars) ? candidate.m5.bars : [];
    return bars.some(bar => {
      const at = Date.parse(bar?.time_utc || "");
      return Number.isFinite(at) && at >= start && at < end;
    });
  };
  const mine = instrument && printed(instrument) ? "traded" : null;
  if (mine) return { state: "traded", others: [], from_utc: new Date(start).toISOString(), to_utc: new Date(end).toISOString() };
  const others = (Array.isArray(instruments) ? instruments : [])
    .filter(candidate => candidate && candidate.symbol !== instrument?.symbol && printed(candidate))
    .map(candidate => candidate.symbol);
  return {
    state: others.length ? "pair-missing" : "market-shut",
    others,
    from_utc: new Date(start).toISOString(),
    to_utc: new Date(end).toISOString()
  };
}

// reading is session history rather than the position's own: a touch that happened before the signal formed, or
// while the order was still unfilled, has answered the move the set-up was left for just the same, which is the
// owner's rule of 2026-12-05. A long's target is reached at a bar's high and a short's at its low - the side a
// take-profit is taken on - and the window opens at the session's own first instant rather than at midnight UTC.
// `touched` is null when the session cannot be dated or the pair carries no bars, which is not a reading that may
// retire anything.
//
// `status` says whether the answer is a reading at all, because an absence of evidence is not evidence of absence: a
// snapshot whose own history begins after the session opened has a hole in it, and a target that may have been reached
// inside that hole leaves the session's answer unknown rather than "not reached". `covered` means the snapshot's oldest
// bar starts at or before the session's first instant, so the session's whole history is in it - including a session
// that has only just begun and whose first bar has not closed yet, because the history reaching back past its start is
// what carries that fact. `partial` means the history starts later, and the stretch before its first bar cannot be read.
// The earliest bar the snapshot carries travels with the reading, so the caller can state the hole rather than only its
// own conclusion.
function targetTouchedInSession({ side, target, instrument, sessionStartMs: startMs = null, nowMs = null } = {}) {
  const unread = (status, extra = {}) => ({ touched: null, first_utc: null, bars: 0, status, earliest_utc: null, session_start_utc: null, ...extra });
  if (target === null || target === undefined || target === "") return unread("no-target");
  const price = Number(target);
  if (!Number.isFinite(price) || price <= 0) return unread("no-target");
  const start = instantMs(startMs);
  if (start === null) return unread("no-session");
  const until = instantMs(nowMs);
  const dated = (Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [])
    .map(bar => {
      const at = Date.parse(bar?.time_utc || "");
      return Number.isFinite(at) ? { bar, at } : null;
    })
    .filter(Boolean)
    .sort((left, right) => left.at - right.at);
  const sessionStartIso = new Date(start).toISOString();
  if (!dated.length) return unread("no-bars", { session_start_utc: sessionStartIso });
  const earliest = dated[0].at;
  const status = earliest <= start ? "covered" : "partial";
  const earliestUtc = new Date(earliest).toISOString();
  const window = barsSince(instrument, start).filter(bar => {
    const at = Date.parse(bar?.time_utc || "");
    return Number.isFinite(at) && (until === null || at <= until);
  });
  if (!window.length) {
    return { touched: null, first_utc: null, bars: 0, status, earliest_utc: earliestUtc, session_start_utc: sessionStartIso };
  }
  const reaches = bar => {
    const extreme = Number(side === "long" ? bar?.high : bar?.low);
    return Number.isFinite(extreme) && (side === "long" ? extreme >= price : extreme <= price);
  };
  const first = window.find(reaches) || null;
  return {
    touched: Boolean(first),
    first_utc: first ? new Date(Date.parse(first.time_utc)).toISOString() : null,
    bars: window.length,
    status,
    earliest_utc: earliestUtc,
    session_start_utc: sessionStartIso
  };
}

// ---- The race between a cancellation and a fill ---------------------------------------------------
// A working limit's set-up can end between the run that reads the market and the cancellation that follows
// it: the tick is five minutes, a limit is a standing instruction, and a fill inside that window is a real
// event rather than a hypothetical one. The owner's ruling of 2026-12-06 is that such a position is **closed
// at the market** - the set-up it filled on had already been answered before the position existed - and the
// ruling comes with three distinctions, each kept apart so nothing here presents a guess as a fact:
//
//   1. Why the set-up ended. A reached target, a call that ended or turned, and a line that left the marked
//      set are different readings, and `reviewPendings` writes which one it used on every row it drops.
//   2. Whether the reason predates the fill. For a reached target this is a question about *event ordering*
//      with two ordinary answers: the target was reached while the limit waited (the set-up was answered
//      without the entry, so the fill is invalid), or the position filled first and then reached its target
//      (the ordinary way a trade wins, and nothing may close it as though it were invalid).
//   3. What the account itself shows. A ticket the terminal still reports as a working order, as a position,
//      or as neither is the broker's own statement, and it is the only thing acted on.
//
// An ordering this run cannot establish is **not** an invalidation. The row names the hole, the account is
// left alone, and the position keeps the stop and target it was placed with - the ending a late fill had
// before the ruling. Only a confirmed invalidation is closed.
//
// The rows live in the state file and are written *before* the cancellation is sent, so a run that dies
// between the send and the reconciliation leaves a record the next tick reads back. Nothing here is a second
// strategy: the reasons come from `reviewPendings`, the prices from `fillReading` and
// `targetTouchedInSession`, and the ownership from the magic every other send in this file already uses.
function targetOrdering({ side, target, instrument, sessionStartMs = null, fillMs = null, placedMs = null, reachedAtUtc = null } = {}) {
  const unread = reason => ({
    ordering: null,
    basis: "unreadable",
    first_utc: null,
    until_utc: null,
    status: "unknown",
    reason
  });
  const fill = instantMs(fillMs);
  const placed = instantMs(placedMs);
  // The instant the "before" question is asked up to: the fill when it is known, and the moment the set-up
  // was decided when it is not, because a fill cannot precede the decision and a touch before the decision is
  // therefore before any fill of it.
  const until = fill !== null ? fill : placed;
  if (until === null) {
    return unread("neither the fill instant nor the instant the set-up was decided can be read, so a touch before the fill cannot be told from one after it");
  }
  const reading = targetTouchedInSession({ side, target, instrument, sessionStartMs, nowMs: until });
  const untilUtc = new Date(until).toISOString();
  if (reading.touched === true) {
    return {
      ordering: "before-fill",
      basis: `the first bar in the window that reached the target (${reading.first_utc}) is at or before ${untilUtc}`,
      first_utc: reading.first_utc,
      until_utc: untilUtc,
      status: reading.status,
      reason: null
    };
  }
  if (reading.touched === false) {
    if (fill === null) {
      return unread(`the fill instant is not stated and the target was not reached by ${untilUtc}, the instant the set-up was decided, so a touch between the two cannot be ruled out`);
    }
    if (reading.status !== "covered") {
      return unread(`the snapshot's history begins at ${reading.earliest_utc}, after the session opened at ${reading.session_start_utc}, so the stretch before that cannot be read`);
    }
    return {
      ordering: "after-fill",
      basis: `no bar in the session before the fill at ${untilUtc} reached the target, and the history covers the whole session from ${reading.session_start_utc}`,
      first_utc: null,
      until_utc: untilUtc,
      status: reading.status,
      reason: null
    };
  }
  // No reading at all from the bars. The account's own record of the target trade is the fallback the
  // target-taken rows carry: a target that trade closed at before this fill is still a touch before it.
  const stated = instantMs(reachedAtUtc);
  if (stated !== null && fill !== null && stated < fill) {
    return {
      ordering: "before-fill",
      basis: `the account's own record closes the target trade at ${new Date(stated).toISOString()}, before this position filled at ${untilUtc}`,
      first_utc: new Date(stated).toISOString(),
      until_utc: untilUtc,
      status: "stated",
      reason: null
    };
  }
  return unread(`${reading.status === "no-bars" ? "the snapshot carries no bars for this pair" : `the session's window cannot be read (${reading.status})`}, so a touch before the fill at ${untilUtc} cannot be told from one after it`);
}

// One row of the reconciliation, written before the cancellation is sent. It states the set-up and the
// reading that ended it, and nothing it does not know: the level, the target and the reach instant are the
// ones `reviewPendings` measured, and each can be null when that reading had none.
function invalidationRow({ row, nowMs, session = null } = {}) {
  const at = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()).toISOString();
  const number = value => (value === null || value === undefined || value === "" ? null : Number(value));
  return {
    ticket: number(row?.ticket),
    symbol: row?.symbol ?? null,
    asset: row?.asset ?? null,
    side: row?.side ?? null,
    level: number(row?.entry),
    target: number(row?.target),
    basis: row?.basis ?? "unknown",
    event: row?.event ?? null,
    session: session ?? null,
    comment: row?.comment ?? null,
    decided_at_utc: at,
    reached_at_utc: row?.reached_at_utc ?? null,
    cancel: null,
    close: null,
    attempts: 0,
    last_attempt_at_utc: null,
    state: "waiting",
    outcome: null,
    reason: null,
    done_at_utc: null
  };
}

// The rows still owed an answer: written before a cancellation and not yet settled as cancelled, closed,
// validly filled or unreadable. A row that is `done` is history, and history is not re-sent.
function openInvalidations(state) {
  const rows = Array.isArray(state?.invalidation) ? state.invalidation : [];
  return rows.filter(row => row && Number.isFinite(Number(row.ticket)) && row.state !== "done");
}

// The reconciliation itself. One read of the account decides, per outstanding ticket, which of the three
// shapes it has, and only a confirmed invalidation that lost the race to a fill is closed.
function reconcileInvalidations({
  options,
  joined = null,
  feed = null,
  state = null,
  spawn,
  now = () => Date.now(),
  sessionStartMs = null,
  nowMs = null
} = {}) {
  const outstanding = openInvalidations(state);
  const result = { reviewed: outstanding.length, rows: [], closes: [], resolved: [], account: null, error: null, verify: null };
  if (!outstanding.length) return result;

  const nowValue = Number.isFinite(Number(nowMs)) ? Number(nowMs) : now();
  const atUtc = new Date(nowValue).toISOString();
  const read = runTool(spawn, options, toolArgs("status", options));
  const live = liveFromStatus(read.record, options.magic);
  result.account = live?.account?.login_masked ?? null;
  if (!live) {
    result.error = read.error || `the order tool exited ${read.exitCode}`;
    result.rows = outstanding.map(row => ({
      ...row,
      checked_at_utc: atUtc,
      outcome: "account-unreadable",
      reason: `the terminal could not be read, so ticket ${row.ticket}'s reconciliation waits for the next run: ${result.error}`
    }));
    return result;
  }

  const instruments = Array.isArray(joined?.instruments) ? joined.instruments : [];
  const closedTrades = Array.isArray(feed?.closed_trades) ? feed.closed_trades : [];
  const closesByTicket = new Set(
    (Array.isArray(state?.closes) ? state.closes : []).map(row => Number(row?.ticket)).filter(Number.isFinite)
  );
  const closing = [];

  for (const row of outstanding) {
    const ticket = Number(row.ticket);
    const position = live.positions.find(candidate => Number(candidate?.ticket) === ticket) || null;
    const order = live.orders.find(candidate => Number(candidate?.ticket) === ticket) || null;
    const ours = live.ours.find(candidate => Number(candidate?.ticket) === ticket) || null;
    const base = { ...row, checked_at_utc: atUtc, account: live.account?.login_masked ?? null };
    // The account is the authority on which ticket this is. A ticket on another lane's magic, another symbol
    // or the other side is not the set-up this row was written for, and nothing here may touch it: the row
    // says so and waits rather than taking out a stranger.
    const foreign = (candidate, kind) => {
      if (!ours) {
        return `ticket ${ticket} is a ${candidate.symbol} ${kind} on this account that does not carry this lane's own magic, so it is not this set-up's to take out`;
      }
      if (String(candidate.symbol) !== String(row.symbol)) {
        return `ticket ${ticket} is a ${candidate.symbol} ${kind} and this row was written for ${row.symbol}`;
      }
      if (row.side && rowDirection(candidate) !== row.side) {
        return `ticket ${ticket} is a ${rowDirection(candidate)} ${kind} and this row was written for a ${row.side} set-up`;
      }
      return null;
    };

    // (1) The cancellation lost the race: the ticket is now a position.
    if (position) {
      const why = foreign(position, "position");
      if (why) {
        result.rows.push({ ...base, outcome: "not-ours", reason: `${why}; nothing was closed and the row waits.` });
        continue;
      }
      const instrument = instruments.find(candidate => candidate?.symbol === position.symbol) || null;
      const fill = fillReading({ position, feed, state, nowMs: nowValue });
      const placedMs = Date.parse(String(row.decided_at_utc || ""));
      const targetBased = row.basis === "target-reached" || row.basis === "target-taken";
      const ordering = targetBased
        ? targetOrdering({
          side: row.side,
          target: row.target,
          instrument,
          sessionStartMs,
          fillMs: fill.at_ms,
          placedMs,
          reachedAtUtc: row.reached_at_utc
        })
        : {
          ordering: "set-up",
          basis: `the set-up ended by ${row.basis}, which is a reading about the set-up rather than about the fill`,
          first_utc: null,
          until_utc: fill.at_utc ?? null,
          status: "not-target",
          reason: null
        };
      const evidence = {
        fill_at_utc: fill.at_utc ?? null,
        fill_basis: fill.basis ?? null,
        ordering: ordering.ordering,
        ordering_basis: ordering.basis,
        ordering_first_utc: ordering.first_utc,
        ordered_until_utc: ordering.until_utc,
        ordering_reading: ordering.status,
        target_reading: targetBased && instrument
          ? targetTouchedInSession({ side: row.side, target: row.target, instrument, sessionStartMs, nowMs: nowValue })
          : null
      };
      if (ordering.ordering === null) {
        result.rows.push({
          ...base,
          ...evidence,
          state: "done",
          outcome: "ordering-unknown",
          done_at_utc: atUtc,
          reason: `ticket ${ticket} filled after the set-up had ended (${row.basis}), but this run cannot establish whether the target was reached before the fill: ${ordering.reason}. Nothing was closed - an ordering that cannot be read is not an invalidation - and the position keeps the stop and target it was placed with.`
        });
        continue;
      }
      if (ordering.ordering === "after-fill") {
        result.rows.push({
          ...base,
          ...evidence,
          state: "done",
          outcome: "target-after-fill",
          done_at_utc: atUtc,
          reason: `ticket ${ticket} filled at ${fill.at_utc ?? "an unstated instant"} and the target was first reached after that fill (${ordering.basis}), so this is a valid fill attaining its own target rather than an invalid one. Nothing was closed: the position is left to its own stop and target.`
        });
        continue;
      }
      closing.push({ row, base, evidence });
      continue;
    }

    // (2) Still a working order: the cancellation did not land. The next run's review asks again on the same
    // reading, and this row waits rather than sending a second removal from here.
    if (order) {
      const why = foreign(order, "order");
      if (why) {
        result.rows.push({ ...base, outcome: "not-ours", reason: `${why}; nothing was cancelled and the row waits.` });
        continue;
      }
      result.rows.push({
        ...base,
        outcome: "cancel-unconfirmed",
        reason: `ticket ${ticket} is still a working ${row.symbol} order on the account, so the cancellation has not landed: the review asks again on the next run, and nothing else was sent for it.`
      });
      continue;
    }

    // (3) Neither: the cancellation landed, or the ticket filled and has already finished. The account's own
    // closed trades, and this lane's own record of its closes, say which.
    const closedTrade = closedTrades.find(candidate => Number(candidate?.position_id) === ticket || Number(candidate?.ticket) === ticket) || null;
    if (closedTrade) {
      result.rows.push({
        ...base,
        state: "done",
        outcome: "filled-and-closed",
        done_at_utc: atUtc,
        closed_at_utc: closedTrade?.closed?.time_utc ?? closedTrade?.closed_at_utc ?? null,
        exit_price: Number.isFinite(Number(closedTrade?.price_close)) ? Number(closedTrade.price_close) : null,
        reason: `ticket ${ticket} is neither a working order nor a position now, and the account's own closed trades carry it: it filled inside the race and has already finished at ${closedTrade?.closed?.time_utc ?? "an instant the record does not state"}, so there is nothing left to close and nothing was sent.`
      });
      continue;
    }
    if (closesByTicket.has(ticket)) {
      result.rows.push({
        ...base,
        state: "done",
        outcome: "closed-by-this-lane",
        done_at_utc: atUtc,
        reason: `ticket ${ticket} is gone from the account and this lane's own close record already carries it, so the invalidation was completed by an earlier run and nothing was sent again.`
      });
      continue;
    }
    result.rows.push({
      ...base,
      state: "done",
      outcome: "cancel-confirmed",
      done_at_utc: atUtc,
      reason: `ticket ${ticket} is neither a working order nor a position on the account, and no closed trade or close record carries it: the cancellation landed before it filled, which is the ordinary ending for an invalidated set-up.`
    });
  }

  // The confirmed invalidation that lost the race, closed at the market. One attempt per ticket per run, so a
  // rejection or a terminal that does not answer is retried on the next tick rather than hammered here, and a
  // close already booked for the ticket is never sent twice.
  for (const entry of closing) {
    const ticket = Number(entry.row.ticket);
    const comment = String(entry.row.comment || `${COMMENT_PREFIX}invalid`);
    if (!options.confirmLive) {
      result.rows.push({
        ...entry.base,
        ...entry.evidence,
        outcome: "planned",
        reason: `not armed: --confirm-live was not passed, so ticket ${ticket} would have been closed at the market as an invalid late fill and nothing was sent.`
      });
      result.closes.push({ ticket, symbol: entry.row.symbol, side: entry.row.side, comment, sent: false, closed: false, planned: true, verified: false });
      continue;
    }
    const sent = runTool(spawn, options, toolArgs("close", options, ["--ticket", String(ticket), "--comment", comment, "--confirm-live"]));
    const answer = sent.record?.answer || null;
    const done = answer?.done === true;
    const closeRow = {
      ticket,
      symbol: entry.row.symbol,
      asset: entry.row.asset ?? null,
      side: entry.row.side,
      comment,
      event: "closed-invalid-late-fill",
      basis: entry.row.basis,
      sent: true,
      closed: done,
      planned: false,
      refused: sent.record?.refused === true,
      verified: false,
      retcode_name: answer?.retcode_name ?? null,
      tool_exit: sent.exitCode,
      closed_at_utc: done ? new Date(nowValue).toISOString() : null,
      reason: done ? null : (sent.record?.message ? String(sent.record.message).slice(0, 300) : sent.error)
    };
    result.closes.push(closeRow);
    result.rows.push({
      ...entry.base,
      ...entry.evidence,
      close: closeRow,
      attempts: Number(entry.base.attempts || 0) + 1,
      last_attempt_at_utc: new Date(nowValue).toISOString(),
      outcome: done ? "closed-sent" : "close-unconfirmed",
      reason: done
        ? `ticket ${ticket} filled after the set-up had ended (${entry.row.basis}) and the market was the exit: the close was sent, and the account's own statement is what confirms it.`
        : `ticket ${ticket} filled after the set-up had ended (${entry.row.basis}) and the close did not land: ${closeRow.reason}. The position keeps the stop and target it was placed with, and the next run asks again.`
    });
  }

  // The closes are verified against the account rather than against the tool's answer: a ticket the terminal
  // still shows is not closed, whatever the retcode said.
  const sentCloses = result.closes.filter(row => row.sent && row.closed);
  if (sentCloses.length) {
    const verify = runTool(spawn, options, toolArgs("status", options));
    const after = liveFromStatus(verify.record, options.magic);
    result.verify = { read: Boolean(after), account: after?.account?.login_masked ?? null, error: after ? null : (verify.error || `the order tool exited ${verify.exitCode}`) };
    const stillThere = new Set(
      (after ? after.positions.concat(after.orders) : []).map(candidate => Number(candidate?.ticket)).filter(Number.isFinite)
    );
    for (const close of sentCloses) {
      const ticket = Number(close.ticket);
      const gone = Boolean(after) && !stillThere.has(ticket);
      close.verified = gone;
      const row = result.rows.find(candidate => Number(candidate.ticket) === ticket && candidate.close);
      if (!row) continue;
      if (gone) {
        row.state = "done";
        row.outcome = "closed";
        row.done_at_utc = new Date(nowValue).toISOString();
        row.reason = `ticket ${ticket} filled after the set-up had ended (${row.basis}) and was closed at the market: the close landed and the account no longer carries the ticket. This is an invalid late fill closed under the owner's ruling of 2026-12-06, not a trade of the model's own.`;
        result.resolved.push(ticket);
      } else {
        row.state = "waiting";
        row.outcome = "close-unconfirmed";
        row.reason = `the tool answered that ticket ${ticket} was closed, but the account still shows it${after ? "" : ` (the confirming read failed: ${result.verify.error})`}: the closure is not confirmed, nothing is written as closed, and the next run asks again.`;
      }
    }
  }

  result.resolved = Array.from(new Set(result.resolved));
  return result;
}

// What the state file keeps of the reconciliation: one row per ticket, the newest statement of it replacing the
// older one. A row that is done stays as history - it is what a later run reads to know not to send the same
// close again - and a row still waiting is the record that survives a restart.
function applyInvalidationRows(state, rows = []) {
  const byTicket = new Map();
  (Array.isArray(state?.invalidation) ? state.invalidation : []).forEach(row => {
    if (row && Number.isFinite(Number(row.ticket))) byTicket.set(Number(row.ticket), row);
  });
  rows.forEach(row => {
    if (row && Number.isFinite(Number(row.ticket))) byTicket.set(Number(row.ticket), row);
  });
  state.invalidation = Array.from(byTicket.values());
  return state.invalidation;
}

// ---- FTMO 1's morning selection, and the instrument its target locks ------------------------------------
// The owner's correction of 2026-12-09, in two parts, both scoped to the lane that states them
// (`strategy.session_selection` and `strategy.instrument_lock` on lane 1's row):
//
//   1. **An earlier session's placement does not own the instrument in the new one.** The 05:00 London boundary is
//      where the pair's set-up is established for the session the run is in, by the same level-selection method the
//      lane has always used - the three-leg M5 deviation in the Layer 1 call's direction. Once this session has a
//      selection it is frozen for the whole session, including across restarts, and price moving away from it is not
//      a reason to move it towards price. The same numeric level may be selected again, but only because this
//      session's own evidence selects it rather than because a ticket from yesterday sits on it.
//   2. **A reached target locks the instrument, not only that set-up.** When the morning set-up's target is reached -
//      before an entry filled or after it - the instrument takes no further entry on this lane for the rest of the
//      London session. Another line, another set-up identifier, a refreshed call or a restart does not bypass it.
//      The lock is per lane, per instrument and per session: the other pairs stay eligible, nothing already open is
//      closed, and no stop, target or rung is loosened by it.
//
// Neither reading invents a rule. The selection source is the lane's own approved method, the freeze is what the
// owner asked for in his own words, and the lock only widens the retirement the lane already made from one set-up
// identity (`retiredSetup`) to the instrument it belongs to. Selection is a statement about the *set-up* rather than
// about exposure: a pair can carry yesterday's working limit or open position, be selected freshly for today, and
// still take no second ticket while the one-trade-per-instrument rule holds.

// Whether a placement was written inside the session the run is in. An instant that cannot be read is not this
// session's: a placement nobody can date cannot be proved to be today's, and treating it as today's is exactly the
// inheritance the owner removed.
function placedInSession(row, sessionWindow = null) {
  const start = Number(sessionWindow?.start_ms);
  const end = Number(sessionWindow?.end_ms);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  const placedAt = instantMs(row?.placed_at_utc ?? row?.placedAtUtc ?? row);
  if (placedAt === null) return false;
  return placedAt >= start && placedAt < end;
}

// This session's own selection of a pair, read back from the state file: the newest row a previous tick of the same
// session wrote, and nothing from a session that has rolled. The newest row wins because a call that turned inside the
// session supersedes the side the earlier row was selected under, and both rows stay in the file as history.
function frozenSelection({ state, symbol, session } = {}) {
  const rows = Array.isArray(state?.selection) ? state.selection : [];
  if (!session) return null;
  const mine = rows.filter(row => row
    && row.symbol === symbol
    && String(row.session ?? "") === String(session)
    && row.session_basis === strategy.SESSION_BASIS);
  return mine.length ? mine[mine.length - 1] : null;
}

// The lock an instrument carries for one London session, read back the same way. It is deliberately keyed on the
// instrument and the session rather than on a set-up identity: that is what makes a different level, a different side
// or a refreshed call unable to bypass it.
function instrumentLock({ state, symbol, session } = {}) {
  const rows = Array.isArray(state?.locks) ? state.locks : [];
  if (!session) return null;
  return rows.find(row => row
    && row.symbol === symbol
    && String(row.session ?? "") === String(session)
    && row.session_basis === strategy.SESSION_BASIS) || null;
}

// The pair's set-up for the session the run is in - the selection the freeze and the lock are both read from. Three
// sources, in the order the rule itself answers them: the row this session already wrote (frozen, and the only reason
// a restart changes nothing), the pair's own placement when that placement was made inside this session, and the
// set-up this run's candles confirm. A placement from an earlier session is not a source at all.
//
// A call that has turned is the one thing that supersedes a frozen row: the turned call is one of the endings the SOP
// already states, so the new side selects its own line rather than trading the old level against a direction it was
// never chosen for. The replacement is written as a new row that names the row it replaces, so the file keeps both.
function sessionSetupFor({ stored = null, cycle = null, reading = null, symbol = null, lane = null, session = null, sessionWindow = null, nowMs = null } = {}) {
  if (!session) return null;
  const at = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()).toISOString();
  const callSide = reading?.stage === "no-call" || !reading?.side ? null : String(reading.side);
  const turned = stored && callSide && String(stored.side ?? "") !== callSide
    ? { level: stored.level ?? null, side: stored.side ?? null, ticket: stored.ticket ?? null, selected_at_utc: stored.selected_at_utc ?? null }
    : null;
  if (stored && !turned) return { row: stored, fresh: false, basis: String(stored.basis ?? "state") };
  const replaces = turned
    ? ` It replaces the ${turned.side} selection at ${turned.level ?? "an unstated level"} made at ${turned.selected_at_utc ?? "an instant this file cannot read"}, because the call this pair is read under has turned to ${callSide} and a turned call is one of the endings the rule already states.`
    : "";
  // The pair's own placement, when this session wrote it: the set-up the lane selected when it placed that ticket.
  if (cycle && placedInSession({ placed_at_utc: cycle.placed_at_utc }, sessionWindow) && (!callSide || String(cycle.side ?? "") === callSide)) {
    const row = {
      symbol,
      side: cycle.side ?? null,
      level: cycle.trigger_level ?? null,
      target: cycle.target ?? null,
      ticket: cycle.order_ticket ?? null,
      session,
      session_basis: strategy.SESSION_BASIS,
      session_start_utc: sessionWindow?.start_utc ?? null,
      session_end_utc: sessionWindow?.end_utc ?? null,
      basis: "placement",
      lane: lane ?? null,
      placed_at_utc: cycle.placed_at_utc ?? null,
      selected_at_utc: at,
      reason: `this session's set-up for ${symbol} is the ${cycle.side} entry at ${cycle.trigger_level ?? "an unstated level"} aiming at ${cycle.target ?? "an unstated target"}: the ticket ${cycle.order_ticket ?? "this pair carries"} was placed at ${cycle.placed_at_utc} inside the session that opened at ${sessionWindow?.start_utc ?? "its first instant"}, so the line the lane selected when it placed it is the line it holds for the rest of the session.${replaces}`
    };
    if (turned) row.replaces = turned;
    return { row, fresh: true, basis: "placement" };
  }
  // The set-up this run's own candles confirm: the lane's approved method, read once the session has rolled.
  if (reading?.stage === "confirmed" && reading?.plan) {
    const side = reading.side ?? reading.plan.side ?? null;
    const level = reading.level?.price ?? reading.plan.entry ?? null;
    const row = {
      symbol,
      side,
      level,
      target: reading.plan.target ?? null,
      ticket: null,
      session,
      session_basis: strategy.SESSION_BASIS,
      session_start_utc: sessionWindow?.start_utc ?? null,
      session_end_utc: sessionWindow?.end_utc ?? null,
      basis: "confirmation",
      lane: lane ?? null,
      confirmation_time_utc: reading.confirmation?.time_utc ?? null,
      selected_at_utc: at,
      reason: `this session's set-up for ${symbol} is the ${side} entry at ${level} aiming at ${reading.plan.target}: the ${reading.confirmation?.time_utc ?? "newest closed"} candle completed the three legs at that line under the call now published, so that line is what the session selected and it is fixed for the rest of the session.${replaces}`
    };
    if (turned) row.replaces = turned;
    return { row, fresh: true, basis: "confirmation" };
  }
  return null;
}

// Whether a row and a reading name the same line, to the tolerance `standingReplacement` already uses to tell one
// ladder price from another: a selection is about the level, not about how a number survived two modules.
function sameSessionLevel(row, level) {
  const left = Number(row?.level);
  const right = Number(level);
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-9;
}

// One row of the instrument lock: the session's set-up, the target that was reached and the bar that reached it. It is
// written the first time the session's own candles answer the target, so a later run - or a restart - reads the lock
// back rather than re-deciding it against a snapshot that may have rolled.
function instrumentLockRow({ symbol, lane = null, session, sessionWindow = null, setup = null, touch = null, nowMs = null } = {}) {
  const at = new Date(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()).toISOString();
  return {
    symbol,
    lane: lane ?? null,
    session,
    session_basis: strategy.SESSION_BASIS,
    session_start_utc: sessionWindow?.start_utc ?? null,
    session_end_utc: sessionWindow?.end_utc ?? null,
    side: setup?.side ?? null,
    level: setup?.level ?? null,
    target: setup?.target ?? null,
    ticket: setup?.ticket ?? null,
    first_touch_utc: touch?.first_utc ?? null,
    locked_at_utc: at,
    bars_read: touch?.bars ?? null,
    reason: `the ${setup?.side ?? "session"} set-up at ${setup?.level ?? "an unstated level"} had its target ${setup?.target ?? "unstated"} reached at ${touch?.first_utc ?? "an instant this run could not date"}, so ${symbol} takes no further entry on this lane for the rest of the session that opened at ${sessionWindow?.start_utc ?? "its first instant"}: the move the set-up was left for has been made, and another line, another set-up, a refreshed call or a restart does not reopen it. The lock is this lane's, this instrument's and this session's.`
  };
}

// One reading per pair, and for a confirmed row one decision. The module's stages come back unchanged -
// `blocked` is its one-trade-per-pair, `no-call` a call with no live direction, `waiting` a live reading that
// has crossed nothing - and only `confirmed` can become a ticket. Every other row is kept with the reason it
// is not one, so the log says what the loop saw rather than only what it did.
//
// A pair that already has a trade on is the one exception, and it is the user's correction of 2026-10-05: the
// level that trade was triggered on is its entry level, so a fresh crossing is not what is waited for. `cycles`
// carries what each pair's trade is - already read from the account and the artifacts - and a pair whose trade is
// still its own states that trade's own ticket whatever the candles are doing. The day's cap counts trades opened,
// so a ticket put back at that level is not one of those; the module's stage and close stay on the row beside it,
// because they are what the page says about the pair and a reader comparing the two should see both.
function decide({ readings, state, live, options, nowMs, cycles = new Map(), callSealedMs = {}, instruments = [], boundaries = null }) {
  const taken = takenSignals(state);
  const oursBySymbol = new Set((live?.ours || []).map(row => row?.symbol).filter(Boolean));
  const openTickets = (live?.ours || []).length;
  const placedToday = placementsToday(state, nowMs);
  const reentries = reentriesToday(state, nowMs);
  let working = openTickets;
  let used = placedToday;
  // The morning range each pair prices inside, on the lane that prices one at all: the rows this run froze for the
  // session (or read back from the state file), keyed by symbol. A lane that trades the reference model is handed
  // no rows and asks nothing - which is why lane 1's rows are unchanged by the reading below.
  const boundaryFor = symbol => (boundaries && typeof boundaries === "object" ? boundaries[symbol] ?? null : null);
  // The session this run is in, and the set-ups its own history has already answered: a target the session has
  // reached retires that level, direction and target for the rest of it, whether or not a trade was taken when it
  // was reached. The rows are the state file's, so a restart reads them back, and a row from an earlier session
  // retires nothing in this one. The window is the module's: 05:00 to 05:00 London, resolved from the calendar, so
  // a run that starts a minute late still reads the whole session - the opening bar included.
  const sessionWindow = instantMs(nowMs) === null ? null : strategy.sessionWindow(instantMs(nowMs));
  const sessionStartMs = sessionWindow ? sessionWindow.start_ms : null;
  const sessionKey = sessionWindow ? sessionWindow.key : null;
  const knownRetired = Array.isArray(state?.retired) ? state.retired : [];
  const retirements = [];
  const retiredAt = instantMs(nowMs);
  // The session's own selection of each pair, and the instrument locks that selection has armed (owner, 2026-12-09).
  // Both are the state file's rows for this session, both are read back before anything is decided, and both are only
  // asked for on a lane whose own row states them - which is why the two lanes that state neither are untouched here.
  const selectionRows = Array.isArray(state?.selection) ? state.selection : [];
  const lockRows = Array.isArray(state?.locks) ? state.locks : [];
  const selectionsWritten = [];
  const locksWritten = [];
  const carryForward = [];
  const instrumentBySymbol = new Map((Array.isArray(instruments) ? instruments : [])
    .filter(instrument => instrument?.symbol)
    .map(instrument => [instrument.symbol, instrument]));
  // Asked at the one point a ticket would otherwise be built, so a row the reading itself refused keeps its own
  // reason. A set-up the session has already answered is retired here, and a touch this run is the first to see is
  // written down so the next run - or a restart - reads it back rather than putting the same ticket out again.
  // The set-ups this session's own candles cannot answer for. `covered` is the snapshot whose M5 history reaches back
  // past the session's first instant; a snapshot whose oldest bar comes later has a hole in it, and a target that may
  // have been reached inside that hole leaves the session's answer unknown rather than "not reached". Unknown is not a
  // reading, and it is not a retirement either: the hole travels back with the decision so this run's own record and the
  // page can state it, and the set-up is judged exactly as it was before the distinction existed. Refusing the ticket
  // instead would turn "this history cannot answer" into "no trade today", which is a different rule from the owner's -
  // only a target the session is known to have reached retires a level.
  const targetHoles = [];
  const holeFor = (row, touch) => {
    const instrument = instrumentBySymbol.get(row.symbol) || null;
    // What the snapshot's silence means, from the snapshot itself: a bar on another pair in the same stretch is the
    // market being open, so this pair's own history is the hole; no bar anywhere is the market being shut, and a
    // target cannot have been reached in a stretch in which nothing traded. Neither reading is "untouched".
    const silence = touch.status === "partial"
      ? windowSilence({
        instruments,
        instrument,
        fromMs: sessionStartMs,
        toMs: touch.earliest_utc ? Date.parse(touch.earliest_utc) : null
      })
      : windowSilence({ instruments, instrument, fromMs: sessionStartMs, toMs: nowMs });
    // Three answers, kept apart. `pair-missing` is a hole in this pair's own history - the market printed on another
    // pair and this one did not. `market-shut` is a closure, and it is only stated when the pair printed nothing at
    // all inside a window the snapshot otherwise covers, so the feed is demonstrably alive and simply had no bars for
    // anyone. `unexplained` is the honest third answer: the snapshot begins after the session opened and carries no
    // evidence either way, which is not the same thing as the market having been shut.
    const state = !silence
      ? null
      : silence.state === "pair-missing"
        ? "pair-missing"
        : silence.state === "market-shut" && touch.bars === 0 ? "market-shut" : "unexplained";
    const entry = {
      symbol: row.symbol,
      side: row.side ?? null,
      level: row.level ?? null,
      target: row.target ?? null,
      session: sessionKey,
      session_basis: strategy.SESSION_BASIS,
      status: touch.status,
      state,
      evidence: silence
        ? state === "market-shut"
          ? `no bar printed on any watched pair between ${silence.from_utc} and ${silence.to_utc}, so the market itself was shut and nothing could have reached a target there`
          : state === "pair-missing"
            ? `${silence.others.join(", ")} printed bars between ${silence.from_utc} and ${silence.to_utc} and ${row.symbol} did not, so the market was open and this pair's own history is the hole`
            : `no watched pair printed a bar between ${silence.from_utc} and ${silence.to_utc} and the snapshot begins after the session opened, so neither a market closure nor a data hole can be shown from it`
        : null,
      session_start_utc: touch.session_start_utc ?? null,
      earliest_bar_utc: touch.earliest_utc ?? null,
      reason: touch.status === "no-bars"
        ? `this snapshot carries no M5 bars for ${row.symbol}, so whether this session has reached the target ${row.target ?? "unstated"} cannot be read at all`
        : touch.bars === 0
          ? `this snapshot carries no ${row.symbol} bar at or after the session that opened at ${touch.session_start_utc}, while other pairs printed bars inside it: whether this session has reached the target ${row.target ?? "unstated"} cannot be read, and that is not a statement that it was untouched`
          : `this snapshot's M5 history for ${row.symbol} begins at ${touch.earliest_utc}, after the session opened at ${touch.session_start_utc}: a target reached in the stretch before that bar cannot be ruled out, and this is not a statement that the target was untouched`
    };
    targetHoles.push(entry);
    return entry;
  };
  const retirementFor = row => {
    if (!sessionKey || !row?.side) return null;
    const already = retiredSetup({
      state: { retired: knownRetired },
      symbol: row.symbol,
      side: row.side,
      level: row.level,
      target: row.target,
      session: sessionKey,
      sessionWindow
    });
    if (already) return { row: already, first_utc: already.first_touch_utc ?? null, fresh: false };
    const touch = targetTouchedInSession({
      side: row.side,
      target: row.target,
      instrument: instrumentBySymbol.get(row.symbol) || null,
      sessionStartMs,
      nowMs
    });
    if (touch.touched !== true) {
      // A snapshot that cannot see the whole session leaves the question open, and an open question never retires a
      // level: the hole is stated on the decision so the run's record says what it could not read, and the set-up goes
      // on to be judged as it was judged before this distinction existed. Everything else that is not a touch - no
      // session to measure in, no target stated - writes nothing at all. An empty window is only a hole when the
      // market was demonstrably open (another pair printed bars in the same stretch); a stretch in which nothing
      // traded anywhere is a closure, not missing history, and retires nothing either.
      if (touch.status === "partial" || touch.status === "no-bars") {
        holeFor(row, touch);
      } else if (touch.bars === 0) {
        const silence = windowSilence({
          instruments,
          instrument: instrumentBySymbol.get(row.symbol) || null,
          fromMs: sessionStartMs,
          toMs: nowMs
        });
        if (silence?.state === "pair-missing") holeFor(row, touch);
      }
      return null;
    }
    const written = {
      symbol: row.symbol,
      side: row.side,
      level: row.level ?? null,
      target: row.target ?? null,
      session: sessionKey,
      // The definition this row was written under, and both ends of the window it belonged to: a row is a reading of
      // one session of one definition, and a later one can migrate it by these rather than by its key alone.
      session_basis: strategy.SESSION_BASIS,
      session_start_utc: new Date(sessionStartMs).toISOString(),
      session_end_utc: sessionWindow ? sessionWindow.end_utc : null,
      first_touch_utc: touch.first_utc,
      retired_at_utc: new Date(retiredAt === null ? Date.now() : retiredAt).toISOString(),
      bars_in_session: touch.bars,
      reason: `the ${row.side} set-up at ${row.level ?? "an unstated level"} aimed at ${row.target ?? "an unstated target"}, and this session's own candles reached that target at ${touch.first_utc}`
    };
    retirements.push(written);
    knownRetired.push(written);
    return { row: written, first_utc: touch.first_utc, fresh: true };
  };
  const retiredSkip = (row, retirement) => ({
    ...row,
    decision: "skip",
    retired: true,
    retirement: retirement.row,
    reason: `the set-up is retired for this session: ${retirement.row?.reason ?? `its target was reached at ${retirement.first_utc}`}. A ${row.side} entry or re-entry at ${row.level ?? "this level"} aiming at ${row.target ?? "this target"} is not put out again until the session rolls, because the move it was left for has already been made - even though no trade was taken on it at the time.`
  });

  const rows = readings.map(reading => {
    const cycle = cycles instanceof Map ? cycles.get(reading.symbol) || null : null;
    const instrument = instrumentBySymbol.get(reading.symbol) || null;
    // The pair's standing trade - unless the placement behind it was written in an earlier session. The owner's
    // correction of 2026-12-09: an earlier session's placement does not automatically own the instrument in the new
    // one, so what it was triggered at is not this pair's entry level today. Nothing about the trade itself changes:
    // a position is still reviewed and keeps its stop, its target and its R, a working limit is still reviewed on its
    // own readings and against the account, and the one-trade-per-instrument rule still holds - only the put-back at
    // its level stops being this run's answer for the pair.
    let trade = cycle && !cycle.ended ? cycle : null;
    if (trade && options.sessionSelection === true && !placedInSession({ placed_at_utc: trade.placed_at_utc }, sessionWindow)) {
      carryForward.push({
        symbol: reading.symbol,
        side: trade.side ?? null,
        level: trade.trigger_level ?? null,
        target: trade.target ?? null,
        ticket: trade.order_ticket ?? null,
        placed_at_utc: trade.placed_at_utc ?? null,
        session: sessionKey,
        reason: `the ${trade.side} ticket ${trade.order_ticket ?? "this pair carries"} was placed at ${trade.placed_at_utc ?? "an instant this file cannot read"}, before this session opened at ${sessionWindow?.start_utc ?? "its first instant"}: a placement from an earlier session does not own ${reading.symbol} in this one, so the level it was triggered at, ${trade.trigger_level ?? "unstated"}, is not this session's entry level and is not put back as one.`
      });
      trade = null;
    }
    const ticket = trade ? trade.ticket : reading.stage === "confirmed" ? reading.plan : null;
    // The candle a put-back is made on is the re-arming one rather than the bar that opened the trade: it is what
    // the owner reads in front of a ticket, and it is the bar this loop writes down as spent, so one confirming bar
    // can leave one ticket per pair. A lane with no crossing gate states the trade's own bar, as it always has.
    const confirmingBar = trade?.crossing?.crossed === true ? trade.crossing.bar_time_utc : null;
    const signalTime = trade ? confirmingBar || trade.signal_time_utc : reading.confirmation?.time_utc || null;
    const base = {
      symbol: reading.symbol,
      asset: reading.asset ?? null,
      stage: reading.stage,
      side: trade ? trade.side : reading.side,
      level: trade ? trade.trigger_level : reading.level?.price ?? reading.watch?.level?.price ?? null,
      confirmation_time_utc: signalTime,
      close: reading.confirmation?.close ?? null,
      beyond_points: reading.confirmation?.beyond?.points ?? null,
      entry: ticket?.entry ?? null,
      stop: ticket?.stop ?? null,
      target: ticket?.target ?? null,
      risk: ticket?.risk ?? null,
      r_multiple: ticket?.r_multiple ?? null,
      trade: cycle ? tradeSummary(cycle) : null,
      // The lines this pair is watching, on the lane that watches two of them: the pair is what the row is about,
      // and a reader comparing a ticket to the lines it came from should not have to open the state file.
      pair: reading.pair ?? null,
      probes: Array.isArray(reading.probes) ? reading.probes : [],
      blind: reading.blind === true,
      decision: "none",
      reason: reading.reason
    };
    // This session's own set-up for the pair, and the instrument lock it arms (owner, 2026-12-09). Both are settled
    // here, before the row is judged, because both are facts about the session rather than about this tick: a lock
    // outlives the run that wrote it, and a selection is not re-made because a later tick reads a different price. The
    // rows this run establishes are kept in their own list rather than appended to the state's, because `runOnce` is the
    // one place that writes them down - a row pushed onto both lists is a row the file would carry twice.
    const setup = options.sessionSelection === true
      ? sessionSetupFor({
        stored: frozenSelection({ state: { selection: selectionRows.concat(selectionsWritten) }, symbol: reading.symbol, session: sessionKey }),
        cycle,
        reading,
        symbol: reading.symbol,
        lane: options.lane ?? null,
        session: sessionKey,
        sessionWindow,
        nowMs
      })
      : null;
    if (setup && setup.fresh) {
      selectionsWritten.push(setup.row);
    }
    // The instrument lock, asked before anything else about the pair: a target this session's set-up has already
    // reached answers the instrument for the rest of the session, whatever line, side, set-up identifier or restart
    // the row would otherwise be priced from. Nothing is closed, nothing is loosened and no other pair is affected.
    if (options.instrumentLock === true && sessionKey) {
      const known = instrumentLock({ state: { locks: lockRows.concat(locksWritten) }, symbol: reading.symbol, session: sessionKey });
      if (known) {
        return {
          ...base,
          decision: "skip",
          instrument_locked: true,
          lock: known,
          reason: `${reading.symbol} takes no entry on this lane for the rest of session ${sessionKey}: ${known.reason} A different line, a changed set-up identifier, a refreshed call and a restart are all the same instrument in the same session, so none of them reopens it, and the pairing the row was about - ${base.level ?? "no level"} - is not priced here.`
        };
      }
      const lockTarget = setup?.row?.target ?? null;
      if (lockTarget !== null && Number.isFinite(Number(lockTarget))) {
        const touch = targetTouchedInSession({
          side: setup?.row?.side ?? null,
          target: lockTarget,
          instrument,
          sessionStartMs,
          nowMs
        });
        if (touch.touched === true) {
          const written = instrumentLockRow({
            symbol: reading.symbol,
            lane: options.lane ?? null,
            session: sessionKey,
            sessionWindow,
            setup: setup.row,
            touch,
            nowMs
          });
          locksWritten.push(written);
          return {
            ...base,
            decision: "skip",
            instrument_locked: true,
            lock: written,
            reason: `${reading.symbol} takes no further entry on this lane for the rest of session ${sessionKey}: ${written.reason}`
          };
        }
      }
    }
    // The trade this pair is in, put back at the level it was triggered on - or, on a lane that prices inside the
    // morning range, the row in which the reading the candles have just confirmed takes the pair instead
    // (owner, 2026-12-08). `swap` is that second reading and it is the only way past this block: everything the
    // put-back answers is asked first, so a row that refuses still says why.
    let swap = null;
    if (trade) {
      // The trade this pair is in, put back at the level it was triggered on. None of the reading's own gates are
      // asked: the crossing that opened this trade has already happened, so there is no bar left to spend, and a
      // ticket put back at that level is the same trade rather than a second one, so it does not spend the day's
      // count of trades. What can still refuse it is the account and the market: a pair already carrying a ticket,
      // a hand cap --max-open when a run asked for one, a ladder with no line past the level to aim the target at,
      // or a market on the far side of it.
      const row = { ...base, reentry: true, reason: trade.ticket_reason || trade.reason };
      // The candle that re-arms a put-back is spent by it: one confirming bar authorises one placement per symbol,
      // so the bar that already left a limit at this level cannot leave a second one. This is the same guard the
      // fresh path answers to, stated here because a put-back does not go through that path.
      if (trade.ticket && confirmingBar && taken.has(signalKey(reading.symbol, confirmingBar))) {
        return {
          ...row,
          decision: "skip",
          reason: `the M5 candle at ${confirmingBar} has already authorised a placement on ${reading.symbol}: one confirming bar authorises one ticket per pair, so the level this trade was triggered at, ${trade.trigger_level}, waits for the next crossing.`
        };
      }
      if (trade.resting === false) {
        // The market has left the level, so there is no retrace left to wait for there - and, because a working
        // ticket cannot be far-sided without having filled, nothing of this trade is on the account either. This is
        // the only point at which a replacement can be priced, and the lane's own reading decides whether one is:
        // `held` keeps the pair on the level (lane 1, unchanged), `bounded` lets a confirmed set-up inside the
        // session's morning range take it (lane 2). A range that refuses closes nothing and locks nothing out; the
        // standing level simply keeps the pair. Asked before the put-back's own ticket is looked at, because a level
        // this lane can no longer price is exactly the reservation the owner's instruction of 2026-12-08 removed.
        const attempt = standingReplacement({
          reading,
          trade,
          // The reading *is* the confirmation, so no plan is handed in: `buildPlan()` keeps the stage and its three
          // legs beside the ticket rather than on it, and `confirmedSetUp` reads them there. Handing in
          // `reading.plan` alone was how this asked a question only a fixture could answer.
          boundary: boundaryFor(reading.symbol),
          options
        });
        if (!attempt.ok) {
          return {
            ...row,
            decision: "skip",
            reason: attempt.note
              ? `${trade.resting_reason || trade.ticket_reason || row.reason} ${attempt.note}`
              : trade.resting_reason || row.reason
          };
        }
        swap = attempt;
      } else {
        if (!trade.ticket) return { ...row, decision: "skip" };
        if (oursBySymbol.has(reading.symbol)) {
          return {
            ...row,
            decision: "skip",
            reason: `${reading.symbol} already carries a ticket from this loop, and the rule holds one trade at a time on a pair.`
          };
        }
        if (options.maxOpen !== null && working >= options.maxOpen) {
          return {
            ...row,
            decision: "skip",
            reason: `${openTickets} ticket(s) from this loop are already working and the hand cap --max-open is ${options.maxOpen}.`
          };
        }
        const retirement = retirementFor(row);
        if (retirement) return retiredSkip(row, retirement);
        working += 1;
        return {
          ...row,
          decision: "place",
          // The two kinds of put-back are kept apart in the log, as the owner asked: one follows a position that
          // exited, the other replaces a limit that never filled and whose level therefore carries no exit at all.
          event: cycle.last_exit_utc ? "re-entry-after-exit" : "replacement-of-unfilled-limit",
          replacement_of: cycle.last_exit_utc ? null : { level: trade.trigger_level, ticket: trade.order_ticket ?? null }
        };
      }
    }
    // A replacement is priced from the reading the candles have just confirmed, so its row and the bar that
    // authorises it are the reading's own; a fresh entry is the same thing, and the base row already is it. `fresh`
    // is therefore what the rest of this function writes, whichever way the pair arrived here.
    const plan = swap ? reading.plan : ticket;
    const freshSignal = swap ? reading.confirmation?.time_utc || null : signalTime;
    const fresh = swap
      ? {
          ...base,
          side: reading.side,
          level: swap.level,
          confirmation_time_utc: freshSignal,
          entry: plan?.entry ?? null,
          stop: plan?.stop ?? null,
          target: plan?.target ?? null,
          risk: plan?.risk ?? null,
          r_multiple: plan?.r_multiple ?? null,
          reason: reading.reason
        }
      : base;
    if (!plan) return fresh;
    // The session's selection is frozen (owner, 2026-12-09): once this session has a set-up for the pair, a line the
    // market crosses later in the same session does not take it, and price moving away from the selection is not a
    // reason to move the selection towards price. Only a call that has turned supersedes one, and that is
    // `sessionSetupFor`'s own reading - the row would be this run's fresh one, with the new side, if it had.
    if (setup && setup.fresh === false
      && String(setup.row?.side ?? "") === String(fresh.side ?? "")
      && !sameSessionLevel(setup.row, fresh.level)) {
      return {
        ...fresh,
        decision: "skip",
        selection_frozen: true,
        selection: setup.row,
        reason: `this session's set-up for ${reading.symbol} is the ${setup.row.side} entry at ${setup.row.level}, selected at ${setup.row.selected_at_utc ?? setup.row.placed_at_utc ?? "the session's own first reading"} and fixed for the session: the ${fresh.side} set-up at ${fresh.level} the candles have since confirmed does not take the pair, because the selection is not moved as price moves.`
      };
    }
    // The fresh path's half of the owner's ruling of 2026-11-12: a crossing belongs to the call that was standing
    // when it closed. A call is sealed between two closes often - the 06:11Z pair of the day before was exactly
    // that, a new call read eleven minutes after the newest candle had finished - so a confirming candle that
    // closed before the seal is the *previous* call's crossing, and this call waits for one of its own. A lane that
    // names no crossing gate and no deviation rule is not asked; the instant is only read on a lane that asks.
    const sealMs = options.blind === true
      ? Number.NaN
      : options.reentryCrossing === true || options.requireDeviation === true
        ? readNumber(callSealedMs?.[reading.asset])
        : Number.NaN;
    const confirmedCloseMs = freshSignal ? Date.parse(freshSignal) + 5 * 60 * 1000 : Number.NaN;
    if (Number.isFinite(sealMs) && !(confirmedCloseMs > sealMs)) {
      return {
        ...fresh,
        decision: "skip",
        reason: `the confirming candle at ${freshSignal} closed at ${
          Number.isFinite(confirmedCloseMs) ? new Date(confirmedCloseMs).toISOString() : "an instant that cannot be read"
        }, which is not after the call now published for ${reading.asset || reading.symbol} was sealed at ${new Date(
          sealMs
        ).toISOString()}: the crossing under this call has not happened yet, and it waits for the next close rather than taking the last call's crossing.`
      };
    }
    if (taken.has(signalKey(reading.symbol, freshSignal))) {
      return {
        ...fresh,
        decision: "skip",
        reason: `the M5 candle at ${freshSignal} has already been taken on ${reading.symbol}: a signal bar is spent once, whether or not that ticket filled.`
      };
    }
    if (oursBySymbol.has(reading.symbol)) {
      return {
        ...fresh,
        decision: "skip",
        reason: `${reading.symbol} already carries a ticket from this loop, and the rule holds one trade at a time on a pair.`
      };
    }
    if (options.maxOpen !== null && working >= options.maxOpen) {
      return {
        ...fresh,
        decision: "skip",
        reason: `${openTickets} ticket(s) from this loop are already working and the hand cap --max-open is ${options.maxOpen}.`
      };
    }
    if (options.maxPerDay !== null && used >= options.maxPerDay) {
      return {
        ...fresh,
        decision: "skip",
        reason: `${placedToday} trade(s) have already been opened today and --max-per-day is ${options.maxPerDay}.`
      };
    }
    const retirement = retirementFor(fresh);
    if (retirement) return retiredSkip(fresh, retirement);
    working += 1;
    used += 1;
    // A fresh crossing is normally a fresh entry. It is a replacement when this lane already withdrew a limit
    // unfilled at this same level and the call it waited on ended - the 06:11Z pair of 2026-11-12 - because the
    // owner asked for that boundary to be a separate event in the log rather than a silent second ticket. Both are
    // placed on a crossing this call's own window authorises; only the name differs. The third name is the
    // owner's change of 2026-12-08: a set-up inside the morning range taking a pair whose level the market has
    // already left, which is neither a put-back nor a fresh entry on an empty pair.
    const replacement = withdrawnUnfilledAt(state, reading.symbol, plan?.entry);
    return {
      ...fresh,
      decision: "place",
      event: swap ? "replacement-of-standing-level" : replacement ? "replacement-of-unfilled-limit" : "fresh-entry",
      replacement_of: swap ? null : replacement,
      ...(swap
        ? {
            replaced_standing: {
              level: trade.trigger_level,
              side: trade.side,
              ticket: trade.order_ticket ?? null,
              placed_at_utc: trade.placed_at_utc ?? null,
              boundary: swap.boundary,
              reason: swap.note
            }
          }
        : {})
    };
  });

  // Paused entries: the two decisions above that would leave a limit - a fresh crossing and a put-back at the
  // level a standing trade was triggered on - become stated skips, and nothing else about the run changes. The
  // review of what is already working, the exits a turned call asks for and the breakeven/trail rungs all run
  // exactly as they would unpaused, because pausing entries is a pause on new tickets rather than on the account.
  // A working limit can still fill while this is on: the broker holds it, not this loop.
  const settled = options.pauseEntries === true
    ? rows.map(row => (row.decision === "place"
      ? {
          ...row,
          decision: "skip",
          entries_paused: true,
          reason: `entries are paused on this lane (--pause-entries), so ${row.symbol} was read and left alone: ${row.reentry === true ? "the trade's own level is not put back" : "no new limit is left"}. A ticket already working can still fill, and every exit and stop rung still runs.`
        }
      : row))
    : rows;

  return {
    rows: settled,
    candidates: settled.filter(row => row.decision === "place"),
    taken_today: placedToday,
    reentries_today: reentries,
    open_tickets: openTickets,
    entries_paused: options.pauseEntries === true,
    retirements,
    // The set-ups whose session answer this run could not read. Stated rather than dropped: a skip that is not a
    // reading has to be visible as one on the page, or a hole in the history would read as a quiet session.
    target_coverage: targetHoles,
    session: sessionKey,
    // The session's own selection of each pair and the instrument locks it has armed, on the lanes whose rows state
    // them (owner, 2026-12-09). `written` is what this run added to the state file and `rows` is everything in force
    // for the session, so a reader of the record can see both the fact and the act. `carry_forward` is the correction
    // stated rather than implied: the placements from an earlier session that were not allowed to own their pair.
    selection: {
      session: sessionKey,
      asked: options.sessionSelection === true,
      rows: selectionRows.filter(row => row && String(row.session ?? "") === String(sessionKey)),
      written: selectionsWritten,
      carry_forward: carryForward
    },
    locks: {
      session: sessionKey,
      asked: options.instrumentLock === true,
      rows: lockRows.filter(row => row && String(row.session ?? "") === String(sessionKey)),
      written: locksWritten
    },
    ours: (live?.ours || []).map(row => ({ ticket: row?.ticket ?? null, symbol: row?.symbol ?? null, type: row?.type ?? null }))
  };
}

// The instant a run should start: the next bar close plus the settle window, strictly after `fromMs`, so a run
// that has just finished inside the settle window waits for the following bar instead of running twice.
function nextRunAt(fromMs, intervalSeconds = DEFAULT_INTERVAL_SECONDS, settleSeconds = DEFAULT_SETTLE_SECONDS) {
  const stepMs = intervalSeconds * 1000;
  const boundaryMs = Math.floor(fromMs / stepMs) * stepMs;
  const target = boundaryMs + settleSeconds * 1000;
  return target > fromMs ? target : target + stepMs;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

// The heartbeat the page reads for one lane: the smallest set of facts that says whether a loop is alive
// behind a snapshot, whether that loop may send, and what it last did. It is derived from the run's own
// record rather than gathered here, so the page and the log cannot disagree about a run.
function traderStatus(record, { nowMs } = {}) {
  const at = record?.at_utc ?? null;
  const closeRequests = record?.close_requests && typeof record.close_requests === "object"
    ? record.close_requests
    : null;
  return {
    schema_version: STATUS_SCHEMA_VERSION,
    lane: record?.lane ?? null,
    // The machine that wrote this heartbeat, and the cadence it sits on, so a page can say whether the loop is
    // fresh and on which host - two hosts can hold the same lane during a migration, and the older heartbeat
    // must never be read as the newer one running.
    host: HOST_IDENTITY,
    // The code that wrote this run: the loop's own digests, so a daily check can say which build is on the host
    // rather than inferring it from a file's timestamp.
    code: CODE_IDENTITY,
    expected_interval_seconds: record?.interval_seconds ?? null,
    at_utc: at,
    written_at_utc: new Date(Number.isFinite(nowMs) ? nowMs : Date.now()).toISOString(),
    armed: record?.armed === true,
    status: record?.status ?? "unknown",
    reason: record?.reason ? String(record.reason).slice(0, 400) : null,
    account: {
      login_masked: record?.terminal?.account ?? null,
      server: record?.terminal?.server ?? null
    },
    terminal: record?.terminal
      ? {
          positions_open: record.terminal.positions_open ?? null,
          orders_open: record.terminal.orders_open ?? null,
          ours: record.terminal.ours ?? null
        }
      : null,
    close_requests: closeRequests
      ? {
          enabled: closeRequests.enabled === true,
          error: closeRequests.error ?? null,
          taken: closeRequests.taken
            ? {
                request_id: closeRequests.taken.request_id ?? null,
                ticket: closeRequests.taken.ticket ?? null,
                outcome: closeRequests.taken.outcome ?? null
              }
            : null
        }
      : null,
    // The rule the run trades and its two switches a reader has to know about: a paused lane still manages what
    // it already holds, and an identity-checked lane refuses to send from a terminal it cannot prove.
    strategy: record?.strategy ?? null,
    // What the reconciliation of invalidated set-ups did this run, in one line: how many rows it looked at, how
    // many tickets it closed at the market, and how many it left waiting. A row still waiting is a set-up whose
    // closure is outstanding, which is the one thing a reader of the page has to be able to see.
    invalidations: record?.invalidations
      ? {
          reviewed: record.invalidations.reviewed ?? 0,
          closed: record.invalidations.closed ?? 0,
          outcomes: record.invalidations.outcomes ?? {},
          unresolved: Array.isArray(record.invalidations.unresolved) ? record.invalidations.unresolved : [],
          error: record.invalidations.error ?? null
        }
      : null,
    entries_paused: record?.strategy?.entries_paused === true,
    // The caps this run actually carried, so the page can print the cap in force rather than one it keeps for
    // itself. `max_per_day` is the number the operator set on the registration; the trade day beside it says
    // which day that count belongs to and on whose clock.
    caps: record?.caps
      ? {
        ...record.caps,
        // How many entries the day has carried, whether or not a cap is in force: the owner removed the limit and
        // kept the count as reporting, so the page can print "5 today" beside "no cap".
        entries_today: record?.rule?.taken_today ?? null,
        // And whether a number is a cap at all. `max_per_day: null` is no cap; reading it as zero would print
        // "0 a day - entries stop at the cap", which is the opposite of what the run was told.
        capped: record?.caps?.max_per_day !== null && record?.caps?.max_per_day !== undefined
      }
      : null,
    // The ladder's coverage as this run read it, per instrument: whether the floor held, what was extended, and -
    // when it did not hold - the asset, the lane and the reason. The page states this beside the lane so a missing
    // next target is reported as a ladder fact rather than read as an absence of signals.
    coverage: record?.coverage
      ? {
          status: record.coverage.status ?? null,
          checked_at_utc: record.coverage.checked_at_utc ?? null,
          extended: record.coverage.extended === true,
          levels_available_at_utc: record.coverage.levels_available_at_utc ?? null,
          min_per_side: record.coverage.min_per_side ?? null,
          // A row is "short" when it has lines and still does not reach the floor. An instrument with no marked lines
          // at all is a different fact, stated by the pair's own reading, and is not reported here as a short ladder.
          short: (Array.isArray(record.coverage.rows) ? record.coverage.rows : [])
            .filter(row => row.covered === false && ((row.above ?? 0) + (row.below ?? 0)) > 0)
            .map(row => ({
              symbol: row.symbol ?? null,
              asset: row.asset ?? null,
              above: row.above ?? null,
              below: row.below ?? null,
              next_above: row.next_above ?? null,
              next_below: row.next_below ?? null,
              reason: row.reason ?? null
            })),
          failures: Array.isArray(record.coverage.failures) ? record.coverage.failures : [],
          entries_withheld: Array.isArray(record.coverage.entries_withheld) ? record.coverage.entries_withheld : []
        }
      : null,
    duration_seconds: record?.duration_seconds ?? null
  };
}

// One line, always: the log is read by eye and by grep, and a run with nothing to say still has to say when.
function formatRunRecord(record) {
  return JSON.stringify(record);
}

function appendLog(logPath, record) {
  const resolved = path.resolve(logPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.appendFileSync(resolved, `${formatRunRecord(record)}\n`, "utf8");
  return resolved;
}

// Two processes must not read the terminal and decide from the same state at once. The lock is a file, so the
// guard also holds between a foreground run and the scheduled task.
function acquireLock(lockPath, nowMs) {
  const resolved = path.resolve(lockPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const payload = `${JSON.stringify({ pid: process.pid, at_utc: new Date(nowMs).toISOString() })}\n`;
  try {
    fs.writeFileSync(resolved, payload, { flag: "wx" });
    return { acquired: true, path: resolved, stoleStaleLock: false, ageMs: 0 };
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }

  let ageMs = null;
  try {
    ageMs = nowMs - fs.statSync(resolved).mtimeMs;
  } catch {
    ageMs = null;
  }
  if (ageMs !== null && ageMs > LOCK_STALE_MS) {
    fs.writeFileSync(resolved, payload);
    return { acquired: true, path: resolved, stoleStaleLock: true, ageMs };
  }
  return { acquired: false, path: resolved, ageMs };
}

function releaseLock(lock) {
  // Only ever remove the lock this run took: a run that stepped aside must not delete the other run's guard.
  if (!lock?.acquired) return;
  try {
    fs.unlinkSync(lock.path);
  } catch {
    // A lock already gone is the state we want; nothing to report.
  }
}


// One run: guard, read the artifacts, read the terminal, decide, place, log. Returns the exit code the
// scheduled task will record and the record itself, so a caller - or a test - can see what was written.
//
// Every path is resolved against the repository root rather than the process working directory: a scheduled
// task starts in C:\Windows\System32, where a relative lock path made an earlier run of the feed try to create
// C:\Windows\System32\tmp, throw EPERM, and exit without a log line at all.
function runOnce(options, deps = {}) {
  const spawn = deps.spawn || spawnSync;
  const now = deps.now || (() => Date.now());
  const writeLog = deps.writeLog || appendLog;
  const startedMs = now();
  const logPath = path.resolve(REPO_ROOT, options.log);
  const lockPath = path.resolve(REPO_ROOT, options.lock);
  const statePath = path.resolve(REPO_ROOT, options.state);
  const published = options.published ? path.resolve(options.published) : resolvePublishedDir(deps.exec || spawnSync);
  const callsPath = resolveInside(published, options.calls || CALLS_RELATIVE);
  const levelsPath = resolveInside(published, options.levels || LEVELS_RELATIVE);
  const feedPath = path.resolve(REPO_ROOT, options.feed);
  const record = {
    at_utc: new Date(startedMs).toISOString(),
    status: "unknown",
    // The lane this checkout trades, as the lanes file names it. It is what makes a close request on this
    // account this loop's to answer, and it is in every line of the log so a reader with two lanes open
    // cannot mistake one log for the other.
    lane: options.lane ?? null,
    armed: options.confirmLive === true,
    // Entries paused is a fact about what this run was allowed to do, stated at the top of the record the way
    // `armed` is, so a reader of a log line does not have to reach inside the strategy block for it.
    entries_paused: options.pauseEntries === true,
    // The bar width this run aligns to, carried into the heartbeat so the page judges staleness on the cadence
    // the loop actually keeps rather than a number it keeps for itself.
    interval_seconds: options.intervalSeconds,
    // Which rule this lane trades: the grid, the multiple, the ownership number, whether new entries are paused,
    // and whether the account is identity-checked before every send. Lane 1's block states its own defaults, so a
    // reader of the heartbeat can tell the two lanes apart without opening a config file.
    strategy: {
      grid: options.grid,
      r_multiple: options.rMultiple,
      magic: options.magic,
      entries_paused: options.pauseEntries === true,
      identity_checked: Boolean(options.expectIdentity),
      // Which rule the put-back follows: `crossed` when the level has to be crossed afresh before a ticket
      // goes back on it, `sequence` when the three legs have to be complete on this session's candles but the dip
      // may have begun before the exit, `level` when the level itself is the entry until the call or the
      // take-profit ends the trade. Stated here so the page and the log can tell which rule ran without the
      // task's command line.
      reentry: options.reentrySequence === true && options.reentryCrossing !== true
        ? "sequence"
        : options.reentryCrossing === true ? "crossed" : "level",
      // And whether that crossing, and a fresh entry alike, has to be a reclaim of a level price had already
      // left rather than the first crossing of it. That signature is the rule on every lane since 2026-11-24, so
      // the record states it as on, and `deviation_guard` states the part that is still a lane's own choice: a
      // put-back waits for a fresh reclaim.
      require_deviation: true,
      deviation_guard: options.reentryCrossing === true || options.requireDeviation === true || options.reentrySequence === true,
      // Where that guard's window opens: at the previous exit on the lanes that ask for a fresh crossing, at the
      // first candle of the session on the lane that asks for the sequence. Null on a lane that asks for neither.
      deviation_guard_window: options.reentrySequence === true && options.reentryCrossing !== true
        ? "session"
        : options.reentryCrossing === true || options.requireDeviation === true ? "exit" : null,
      // And whether a reading expires with the session it was made in: a decision about the account's close,
      // stated apart from the signature so the page can tell which lane carries the guard.
      session_expiry: options.sessionExpiry === true,
      // And which of the three rules this lane trades. `blind` is the lane that reads no call at all: the page
      // prints it, so an account whose strip says Blind cannot be one whose heartbeat ran the called rule.
      rule: options.blind === true
        ? "blind"
        : options.requireDeviation === true
          ? "deviation"
          : options.reentryCrossing === true ? "crossing" : "call",
      blind: options.blind === true,
      call_read: options.blind === true ? "none" : "layer1"
    },
    sources: {
      published: relativePath(published),
      calls: relativePath(callsPath),
      levels: relativePath(levelsPath),
      feed: relativePath(feedPath)
    },
    caps: {
      expire_minutes: options.expireMinutes,
      max_open: options.maxOpen,
      max_per_day: options.maxPerDay,
      // Which session the count above belongs to, and on whose clock: the strategy's own window, 05:00 to 05:00
      // London, with both ends stated so a reader of the log can check the boundary rather than infer it. `trade_day`
      // is the date that window opened on.
      trade_day: tradeDayKey(startedMs),
      trade_day_timezone: TRADE_DAY_TIMEZONE,
      trade_day_start_hour: TRADE_DAY_START_HOUR,
      trade_day_basis: strategy.SESSION_BASIS,
      trade_day_window: (window => (window
        ? { start_utc: window.start_utc, end_utc: window.end_utc }
        : null))(strategy.sessionWindow(startedMs))
    }
  };
  let lock = null;

  // The document the page reads to tell a live lane from a snapshot with nothing behind it. It is written on
  // every run that reaches the log - a refusal included, because "the loop ran and refused" is a heartbeat -
  // and a write that fails is noted in the run rather than failing a run that has already done its work.
  const writeStatus = deps.writeStatus
    || ((statusPath, payload) => {
      const resolved = path.resolve(REPO_ROOT, statusPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      const temporary = `${resolved}.tmp`;
      fs.writeFileSync(temporary, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
      fs.renameSync(temporary, resolved);
      return resolved;
    });

  const finish = (code) => {
    record.duration_seconds = round2((now() - startedMs) / 1000);
    writeLog(logPath, record);
    try {
      writeStatus(options.statusOut, traderStatus(record, { nowMs: now() }));
    } catch (error) {
      record.status_write_error = String(error.message || error).slice(0, 200);
    }
    return { code, record };
  };
  // A gate that refused: nothing could be read, so nothing was sent. The run fails loudly, because a loop
  // that cannot see the market is the one thing a reader has to be told about.
  const refuse = (status, reason) => {
    record.status = status;
    record.reason = reason;
    record.placements = [];
    return finish(1);
  };

  try {
    lock = acquireLock(lockPath, startedMs);
    if (!lock.acquired) {
      record.status = "skipped";
      record.reason = "another run holds the lock";
      record.lock_age_seconds = lock.ageMs === null ? null : Math.round(lock.ageMs / 1000);
      return finish(0);
    }
    record.stole_stale_lock = lock.stoleStaleLock === true;

    // A close is its own act, taken before the three artifacts and before the snapshot's freshness gate: the
    // instruction is to be out of a named ticket rather than to read the market, so a Layer 1 file that has
    // not refreshed or a snapshot a few minutes old is not a reason to refuse it. What is read either way is
    // the terminal's own account, and the ticket still has to be one of this loop's own: a working limit is
    // cancelled and a position is exited at the market, whichever the ticket turns out to be. Nothing else
    // happens this run - no review, no removal, no ticket - and --confirm-live still decides whether anything
    // is sent, so a run without it states the act and leaves the account alone.
    //
    // Two ways a person asks for that act. --close-ticket names the ticket on the command line; a row in the
    // dashboard's close-request log names it from the page's Open positions table. A run told which ticket to
    // take does not read the log, because it was given its instruction already; a run asked for neither reads
    // the log, and when a request is waiting it is answered instead of the market being judged.
    if (options.closeTicket !== null) {
      record.close_requests = {
        enabled: false,
        reason: "a hand run takes the ticket it names and reads no request log"
      };
      const act = takeTicketOut({
        options,
        record,
        statePath,
        state: deps.state,
        spawn,
        now,
        ticket: options.closeTicket,
        comment: `${COMMENT_PREFIX}hand`,
        request: null
      });
      // An unreadable terminal is the one outcome that fails the run loudly, the way it always has: a loop
      // that cannot see the account must not be quiet about it.
      if (act.outcome === "terminal_unreadable") return refuse("refused", act.reason);
      return finish(act.exitCode);
    }
    const asked = closeRequestStep({
      options,
      record,
      published,
      statePath,
      state: deps.state,
      spawn,
      now,
      exec: deps.exec || spawnSync
    });
    if (asked) {
      if (asked.outcome === "terminal_unreadable") return refuse("refused", asked.reason);
      return finish(asked.exitCode);
    }



    // Gate 1: the three artifacts, each read by name. A file that is not there or does not parse is a
    // refusal, and the reason names the path rather than saying "an artifact". The blind lane reads two of them:
    // its rule takes no Layer 1 direction at all, so the calls artifact is not opened and nothing in the run can
    // depend on it - a lane that stated a call in its heartbeat while claiming to be blind would be the exact
    // confusion this build exists to avoid.
    let callsJson = null;
    let levelsJson = null;
    let feed = null;
    if (!options.blind) {
      try {
        callsJson = readJson(callsPath);
      } catch (error) {
        return refuse("refused", `the Layer 1 calls could not be read from ${relativePath(callsPath)}: ${error.message}`);
      }
    }
    try {
      levelsJson = readJson(levelsPath);
    } catch (error) {
      return refuse("refused", `the marked ladder could not be read from ${relativePath(levelsPath)}: ${error.message}`);
    }
    try {
      feed = readJson(feedPath);
    } catch (error) {
      return refuse("refused", `the snapshot could not be read from ${relativePath(feedPath)}: ${error.message}`);
    }

    // Gate 2: the snapshot has to be inside the freshness window it declares - the publisher's own gate, read
    // from the publisher rather than restated here. A stale snapshot is not a reading of the market, so
    // nothing is placed from it.
    const freshness = feedPublisher.feedFreshnessOk(feed, startedMs);
    // The blind lane has no call, so the artifact it would have read is stated as absent rather than read: an
    // empty directions map is what every reading downstream already answers safely, and `calls_generated_at_utc`
    // says null so the heartbeat cannot claim a call the rule never consulted.
    const calls = options.blind
      ? { directions: {}, rows: [], generated_at_utc: null }
      : readCalls(callsJson, startedMs);
    const joinedRaw = joinLevels(feed, levelsJson);
    record.snapshot = {
      generated_at_utc: feed?.generated_at_utc ?? null,
      age_seconds: freshness.ageSeconds,
      stale_after_seconds: feed?.stale_after_seconds ?? null,
      instruments: joinedRaw.instruments.length
    };
    record.calls_generated_at_utc = calls.generated_at_utc;
    // `null` on the blind lane rather than an empty list: the artifact was not opened, and a log line that said
    // "no calls" would be a different fact from "this lane reads no calls".
    record.calls = options.blind ? null : calls.rows;
    if (!freshness.ok) return refuse("refused", `the snapshot is not fresh: ${freshness.reason}`);

    // Coverage, before anything is evaluated: every instrument is planned up to at least ten full lines above the
    // price and ten below, from its own anchors and spacing, at this lane's own snapshot price. The plan is the same
    // arithmetic the publisher runs before it publishes, applied in memory: deterministic, so every lane and retry
    // arrives at the same prices, and additive, so an existing line is never moved - a working order, a position or a
    // recorded signal keeps the level it was placed from. Nothing is written here; the publisher stays the one writer.
    const coverageAt = new Date(startedMs).toISOString();
    let coveragePlan;
    try {
      coveragePlan = (deps.coveragePlan || coverage.planCoverage)({
        state: levelsJson,
        feed,
        lane: options.lane ?? null,
        nowUtc: coverageAt
      });
    } catch (error) {
      return refuse("refused", `the ladder's coverage could not be planned: ${error.message}`);
    }
    // How many full lines the file marks per instrument. An instrument the ladder says nothing about is not a coverage
    // shortfall - "no line is marked" is the reading's own answer, and the page already states it per pair - so the
    // distinction is made once here and used for both the status and the withholding below.
    const markedCount = new Map();
    (Array.isArray(levelsJson?.instruments) ? levelsJson.instruments : []).forEach(entry => {
      if (!entry || typeof entry.symbol !== "string") return;
      const lines = (Array.isArray(entry.levels) ? entry.levels : [])
        .filter(level => Number.isFinite(Number(level?.price)) && Number(level.price) > 0)
        .filter(level => level?.role !== "midpoint");
      markedCount.set(entry.symbol, lines.length);
    });
    const coverageFailures = (Array.isArray(coveragePlan.failures) ? coveragePlan.failures : [])
      .filter(failure => !failure.symbol || (markedCount.get(failure.symbol) || 0) > 0);
    record.coverage = {
      checked_at_utc: coverageAt,
      lane: options.lane ?? null,
      status: coverageFailures.length ? "failed" : (coveragePlan.changed ? "extended" : "covered"),
      extended: coveragePlan.changed === true,
      // When the lines this run planned became available. A confirmation from before this instant cannot be a
      // crossing of one of them, which is the freshness rule the readings below apply.
      levels_available_at_utc: coveragePlan.changed ? coverageAt : null,
      min_per_side: coverage.MIN_LEVELS_PER_SIDE,
      rows: coveragePlan.rows,
      failures: coverageFailures
    };
    // A ladder that cannot be brought to the floor - a sixty-step cap, an unreadable measurement - withholds that
    // asset's entries rather than letting a lane read a grid that stops short of its own price. Existing positions,
    // stops and targets are managed either way this run: a coverage problem must never be a reason to stop protecting
    // an account.
    const uncoveredSymbols = new Set(
      coverageFailures
        .map(failure => failure.symbol)
        .filter(symbol => typeof symbol === "string" && symbol)
    );
    record.coverage.entries_withheld = Array.from(uncoveredSymbols);
    const joined = joinLevels(feed, coveragePlan.state);
    // The instant the published ladder this run read was generated. The plan's own extension is a memory fact and is
    // stated in the coverage block above, so this stamp stays the file's: a reader can still tell which commit of the
    // ladder the lane saw.
    record.levels_generated_at_utc = joinedRaw.levels_generated_at_utc;

    // Gate 3: the terminal itself, read read-only through the tool before anything is decided. This is where
    // the one-trade-per-pair and one-ticket-per-pair facts come from, read live rather than from a snapshot
    // that may be minutes old.
    const read = runTool(spawn, options, toolArgs("status", options));
    const live = liveFromStatus(read.record, options.magic);
    // A status the tool refused is not a reading of the account. The identity gate refusing to attach, or a
    // terminal that will not answer, leaves the record stating a refusal rather than an account, and a loop that
    // cannot see the account must not be quiet about it: without this the run would report "nothing to place"
    // against an account it never proved, which reads as a lane that simply had no setup.
    if (!live || read.record?.refused === true) {
      record.terminal_read = {
        exit_code: read.exitCode,
        refused: read.record?.refused === true,
        message: read.record?.message ? String(read.record.message).slice(0, 300) : null,
        error: read.error
      };
      return refuse(
        "refused",
        `the terminal could not be read, so the account is unknown and nothing was sent: ${read.error || record.terminal_read.message || `the order tool exited ${read.exitCode}`}`
      );
    }
    record.terminal = {
      account: live.account?.login_masked ?? null,
      server: live.account?.server ?? null,
      positions_open: live.positions.length,
      orders_open: live.orders.length,
      ours: live.ours.length
    };

    // The rule, on the joined artifacts, with one instant handed to every pair so a bar that is still forming
    // is still forming for all four: the reading the page prints, from the module the page loads.
    const assetBySymbol = {};
    joined.instruments.forEach(instrument => {
      if (instrument?.symbol) assetBySymbol[instrument.symbol] = instrument.dashboard_asset || null;
    });
    // The state is read before the readings, because the blind lane's pair of watched lines lives in it: the lines
    // a run arms on are the lines an earlier run wrote down, not the ones this run's price would choose.
    const state = deps.state || readState(statePath);

    // The instant each pair's call was sealed, keyed by the dashboard's asset code. A lane that asks the candles
    // for a crossing opens its window on the later of two instants, and this is the second of them: a call
    // published after an exit means the crossing that re-arms the level has to be a crossing under *that* call,
    // which is the owner's ruling of 2026-11-12 on the two 06:11Z replacements.
    const callSealedMs = {};
    (Array.isArray(calls?.rows) ? calls.rows : []).forEach(row => {
      const sealedAt = Date.parse(row?.sealed_at || "");
      if (row?.asset && Number.isFinite(sealedAt)) callSealedMs[row.asset] = sealedAt;
    });

    // The trade each pair already has on, read before anything is reviewed or placed: a working limit is judged
    // against the trade it was left for, and a trade still standing is what a ticket is put back at the level of,
    // rather than found by a fresh crossing. The account's own record of its closed trades is part of the read,
    // because a take-profit the market only had to touch is a fact no candle in this snapshot can state.
    const cycles = tradeCycles({
      state,
      directions: calls.directions,
      joined,
      closedTrades: Array.isArray(feed?.closed_trades) ? feed.closed_trades : [],
      magic: options.magic,
      // The lane's own rule, so a ticket put back at the level a standing trade was triggered on is priced
      // exactly as this run prices a fresh one. Lane 1 passes neither flag and keeps five to one on the
      // marked ladder, and puts its level back without asking the candles anything.
      grid: options.grid,
      rMultiple: options.rMultiple,
      reentryCrossing: options.reentryCrossing === true,
      reentrySequence: options.reentrySequence === true,
      requireDeviation: options.requireDeviation === true,
      // The blind lane's trades end where its own rule says they do, never on a call it does not read.
      blind: options.blind === true,
      // And, on that lane, where the account says they ended: the positions and working orders are already read for
      // this run, and a ticket missing from both is the account's own statement that nothing of that trade stands.
      accountRows: (Array.isArray(live.positions) ? live.positions : []).concat(Array.isArray(live.orders) ? live.orders : []),
      callSealedMs,
      nowMs: startedMs
    });

    // The blind lane's two watched lines per instrument, selected at startup and after a trade ends, kept while it
    // waits. They are written back into the state before anything is placed, so a restart reads the same pair and a
    // limit already working against those lines is never left on a pair the state file no longer states.
    let watch = null;
    if (options.blind) {
      watch = blindWatchPairs({ state, joined, cycles, nowMs: startedMs });
      state.blind = watch.pairs;
      record.blind = { pairs: watch.pairs, events: watch.events };
    }

    // The reading this lane takes: two watched lines and both sides of each on the blind lane, and the Layer 1
    // call's direction on the two lanes that trade one. Only the instruments whose ladder the plan brought to the
    // floor are evaluated: a symbol that is short a side is stated in the heartbeat's coverage block and takes no new
    // entry this run, while everything already working on the account is still reviewed and managed below.
    const evaluable = joined.instruments
      .filter(instrument => instrument?.available === true && !uncoveredSymbols.has(instrument.symbol))
      .map(instrument => ({
        symbol: instrument.symbol,
        dashboard_asset: instrument.dashboard_asset,
        levels: instrument.levels,
        m5: instrument.m5,
        point: instrument.point
      }));
    const readings = (options.blind
      ? strategy.blindReadings({
        instruments: evaluable,
        positions: live.positions,
        pairs: watch?.pairs || state.blind,
        nowMs: startedMs,
        rMultiple: options.rMultiple
      })
      : strategy.strategyReadings({
        instruments: evaluable,
        positions: live.positions,
        calls: calls.directions,
        nowMs: startedMs,
        rMultiple: options.rMultiple,
        grid: options.grid,
        // The three-leg signature is the rule on every lane, so it is stated here rather than asked for; the
        // session guard is the lane's separate close policy.
        requireDeviation: true,
        sessionExpiry: options.sessionExpiry === true
      }))
      .map(row => ({ ...row, asset: assetBySymbol[row.symbol] ?? null }));

    // What this loop already has working, judged before anything new is placed: the entry stands while the call it
    // was left for stands and its target is still in front of the market, and a call that has ended or turned, a
    // target the account has answered, or a target the market has already reached with the entry still working are
    // the reasons to take it back out rather than leave it waiting on something that is gone. A plan-only run
    // reviews them too and sends nothing, so looking still cannot spend a signal bar.
    const pendings = reviewPendings({ live, joined, calls, cycles, magic: options.magic, blind: options.blind === true, nowMs: startedMs });
    // The session every set-up this run retires belongs to, stated once: the ordering question a lost
    // cancellation raises is measured inside a window, and the window opens at the session's own first instant -
    // 05:00 London, resolved from the calendar so a run that starts late reads the whole session.
    const sessionWindow = instantMs(startedMs) === null ? null : strategy.sessionWindow(instantMs(startedMs));
    const sessionStartMs = sessionWindow ? sessionWindow.start_ms : null;
    const sessionKey = sessionWindow ? sessionWindow.key : null;
    // The morning range a lane that prices inside one trades today (owner, 2026-12-08): the main L2L line nearest
    // the price the session opened at, and one full spacing either side of it. Each pair's row is read back from the
    // state file when this session already has one and written down the first time it can be read, so the arithmetic
    // is frozen for the session - a restart, or a later tick reading a different price, cannot move it. Nothing is
    // written by a plan-only run, and a lane that holds its level asks no question and grows no block.
    let boundaries = null;
    if (options.standing === "bounded") {
      const frozen = frozenBoundaries({ state, joined, sessionWindow, nowMs: startedMs });
      boundaries = frozen.rows;
      if (options.confirmLive && frozen.written.length) {
        state.boundaries = (state.boundaries || []).concat(frozen.written).slice(-STATE_HISTORY);
        // Written now rather than at the end of the run: the reference is the session's, and a run that sends
        // nothing - or dies before it finishes - must still leave the fixed line behind for the next tick.
        writeState(statePath, state);
      }
      record.boundaries = {
        session: sessionKey,
        rows: Object.values(frozen.rows),
        events: frozen.events
      };
    }
    const cancellations = [];
    // The set-ups this run's own review has just invalidated, one row each. Every row is written into the state
    // *before* its cancellation is sent, so a run that dies between the two leaves the reconciliation for the
    // next tick rather than a race nobody is watching. A plan-only run writes nothing and states only what it
    // would have done.
    const decidedInvalidations = pendings
      .filter(entry => entry.decision === "cancel")
      .map(row => invalidationRow({
        row: { ...row, comment: `${COMMENT_PREFIX}${String(row.asset || row.symbol).toLowerCase()}` },
        nowMs: startedMs,
        session: sessionKey
      }));
    if (options.confirmLive && decidedInvalidations.length) {
      state.invalidation = (state.invalidation || []).concat(decidedInvalidations);
      writeState(statePath, state);
    }
    for (const row of pendings.filter(entry => entry.decision === "cancel")) {
      const comment = `${COMMENT_PREFIX}${String(row.asset || row.symbol).toLowerCase()}`;
      const pendingRow = decidedInvalidations.find(entry => Number(entry.ticket) === Number(row.ticket)) || null;
      if (!options.confirmLive) {
        cancellations.push({
          ...row,
          sent: false,
          cancelled: false,
          refused: false,
          planned: true,
          retcode_name: null,
          tool_exit: null,
          cancelled_at_utc: null,
          tool_reason: null
        });
        continue;
      }
      const args = toolArgs("cancel", options, [
        "--ticket", String(row.ticket),
        "--comment", comment,
        "--confirm-live"
      ]);
      const result = runTool(spawn, options, args);
      const answer = result.record?.answer || null;
      const cancelled = answer?.done === true;
      const toolReason = cancelled ? null : (result.record?.message ? String(result.record.message).slice(0, 300) : result.error);
      if (pendingRow) {
        pendingRow.cancel = {
          sent: true,
          done: cancelled,
          refused: result.record?.refused === true,
          retcode_name: answer?.retcode_name ?? null,
          tool_exit: result.exitCode,
          at_utc: new Date(now()).toISOString(),
          reason: toolReason
        };
      }
      cancellations.push({
        ...row,
        sent: true,
        cancelled,
        refused: result.record?.refused === true,
        planned: false,
        retcode_name: answer?.retcode_name ?? null,
        tool_exit: result.exitCode,
        cancelled_at_utc: cancelled ? new Date(now()).toISOString() : null,
        tool_reason: toolReason
      });
    }
    // The reconciliation of every set-up this lane has invalidated and not yet settled, this run's own included:
    // the account is read again, a ticket that filled inside the race is closed at the market when the ordering
    // confirms the set-up was answered before the fill, and everything else is reported as what it turned out to
    // be. An ordering the bars cannot establish closes nothing.
    const invalidation = reconcileInvalidations({
      options,
      joined,
      feed,
      state,
      spawn,
      now,
      sessionStartMs,
      nowMs: startedMs
    });
    if (invalidation.reviewed) {
      applyInvalidationRows(state, invalidation.rows);
      invalidation.closes
        .filter(entry => entry.sent && entry.closed && entry.verified)
        .forEach(entry => {
          state.closes = (state.closes || []).concat([entry]);
        });
      if (options.confirmLive) writeState(statePath, state);
    }
    // The tickets this reconciliation has closed, and the ones it is still trying to close: a position on its way
    // out is left to that exit rather than reviewed for a second one or amended on the way.
    const invalidationClosed = new Set(
      invalidation.closes.filter(entry => entry.sent && entry.verified).map(entry => Number(entry.ticket))
    );
    const invalidationExiting = new Set(openInvalidations(state).map(entry => Number(entry.ticket)));
    const alreadyExiting = new Set([...invalidationClosed, ...invalidationExiting]);

    // The positions this loop holds, judged on the same artifact and before anything new is placed: a position
    // whose pair's call has turned against it is exited at the market rather than left waiting on a direction
    // that is gone, which is the user's own instruction of 2026-10-06. This is the second kind of send this file
    // makes, and it goes through the tool's `close` with the same gates, the same journal and the same "only what
    // was sent is written down" rule as the removals above.
    const positionReview = reviewPositions({ live, joined, calls, magic: options.magic });
    const closes = [];
    // A position the reconciliation has just closed, or is still trying to close, is not judged again here: one
    // exit per ticket is the rule every review in this file follows.
    for (const row of positionReview.filter(entry => entry.decision === "close" && !alreadyExiting.has(Number(entry.ticket)))) {
      const comment = `${COMMENT_PREFIX}${String(row.asset || row.symbol).toLowerCase()}`;
      if (!options.confirmLive) {
        closes.push({
          ...row,
          sent: false,
          closed: false,
          refused: false,
          planned: true,
          retcode_name: null,
          tool_exit: null,
          closed_at_utc: null,
          tool_reason: null
        });
        continue;
      }
      const args = toolArgs("close", options, [
        "--ticket", String(row.ticket),
        "--comment", comment,
        "--confirm-live"
      ]);
      const result = runTool(spawn, options, args);
      const answer = result.record?.answer || null;
      const closed = answer?.done === true;
      closes.push({
        ...row,
        sent: true,
        closed,
        refused: result.record?.refused === true,
        planned: false,
        retcode_name: answer?.retcode_name ?? null,
        tool_exit: result.exitCode,
        closed_at_utc: closed ? new Date(now()).toISOString() : null,
        tool_reason: closed ? null : (result.record?.message ? String(result.record.message).slice(0, 300) : result.error)
      });
    }
    // The two amendments this loop makes to an open position, reviewed after the exits and before anything new
    // is placed: a trade that has run the lane's breakeven multiple of the risk it was placed with has its stop taken
    // to breakeven, and one that has run the lane's trail-from multiple has the stop follow the market - staying the
    // lane's trail-behind multiple of that risk behind the furthest price it has reached, never behind the stop already
    // placed and never past the target. The three numbers are the lane's own, from `strategy.rungs` in
    // config/live-trading-lanes.json, and they travel with the call rather than being read here, so the review and the
    // record it writes cannot disagree about which lattice's "twice the risk" they measured. A position this
    // same run is
    // already exiting is left to that exit rather than having its stop moved on the way out, which is why the
    // closing tickets are handed to the review rather than left to the market to settle. This is the third kind of
    // send this file makes, and it goes through the tool's `modify` with the same gates, the same journal and the
    // same "only what was sent is written down" rule as the two above. A plan-only run states the move it would
    // send and leaves the account and the state file alone.
    const stops = stopReview({
      live,
      joined,
      state,
      closing: positionReview.filter(row => row.decision === "close").map(row => row.ticket).concat(Array.from(alreadyExiting)),
      magic: options.magic,
      // The lane's rungs, resolved once when the command line named the lane: the same three numbers the record
      // states above, so what the review measured against and what the run says it traded are one thing.
      rungs: options.rungs,
      // The account's own closed trades, which is where the commission a round trip costs is read from: the
      // breakeven floor is the trade's fill plus what its exit costs, and the snapshot's own records are the only
      // place this loop can see that fee rather than assume it. The feed travels too, because the fill instant a
      // terminal open time is converted from is the feed's own stated offset, and `nowMs` is the instant a first
      // sighting of a position is written at.
      closedTrades: Array.isArray(feed?.closed_trades) ? feed.closed_trades : [],
      feed,
      nowMs: startedMs
    });
    const moves = [];
    for (const row of stops.filter(entry => entry.decision === "move")) {
      const comment = `${COMMENT_PREFIX}${String(row.asset || row.symbol).toLowerCase()}`;
      if (!options.confirmLive) {
        moves.push({
          ...row,
          comment,
          sent: false,
          moved: false,
          refused: false,
          planned: true,
          retcode_name: null,
          tool_exit: null,
          moved_at_utc: null,
          tool_reason: null
        });
        continue;
      }
      const args = toolArgs("modify", options, [
        "--ticket", String(row.ticket),
        "--stop-loss", String(row.new_stop),
        "--comment", comment,
        "--confirm-live"
      ]);
      const result = runTool(spawn, options, args);
      const answer = result.record?.answer || null;
      const moved = answer?.done === true;
      moves.push({
        ...row,
        comment,
        sent: true,
        moved,
        refused: result.record?.refused === true,
        planned: false,
        retcode_name: answer?.retcode_name ?? null,
        tool_exit: result.exitCode,
        moved_at_utc: moved ? new Date(now()).toISOString() : null,
        tool_reason: moved ? null : (result.record?.message ? String(result.record.message).slice(0, 300) : result.error)
      });
    }

    // A ticket just taken out of the market is not working any more, so the caps and the one-ticket-per-pair
    // hold are judged on the account without it - in this same run, so the slot it held is free for a fresh
    // signal rather than a bar later. A position being exited is left in that read on purpose: the pair's own
    // trade has ended on the call reading, so nothing is put back at its level, and the account itself is what
    // says the position has gone on the next run rather than a send this run that may not have landed yet.
    const removed = new Set(cancellations.filter(row => row.cancelled).map(row => row.ticket));
    // A ticket the reconciliation closed is no longer on the account either, so it frees its slot in this same
    // run for the same reason a removal does.
    invalidationClosed.forEach(ticket => removed.add(ticket));
    const liveAfterReview = { ...live, ours: live.ours.filter(row => !removed.has(row?.ticket)) };
    const decision = decide({ readings, state, live: liveAfterReview, options, nowMs: startedMs, cycles, callSealedMs, instruments: joined.instruments, boundaries });
    record.rule = {
      ...strategy.strategySummary(readings),
      grid: options.grid,
      r_multiple: options.rMultiple,
      blind: options.blind === true,
      // What a level does to its pair once the market has left it, on this run's own reading: the row a reader
      // compares between two lanes rather than a default they have to know.
      standing: options.standing,
      entries_paused: decision.entries_paused === true,
      // The count is kept either way. The owner removed the limit, not the record: a reader can still see how many
      // entries a day carried without the number being able to refuse the fifth valid one.
      taken_today: decision.taken_today,
      max_per_day: options.maxPerDay,
      reentries_today: decision.reentries_today,
      open_tickets: decision.open_tickets,
      // The session this run counted its day in, and the set-ups its own candles have already answered: a target
      // the session reached retires that level, direction and target until the session rolls.
      session: decision.session ?? null,
      retired: Array.isArray(decision.retirements) ? decision.retirements.length : 0,
      // The rungs the stops were measured with, and where each number came from - the lane's own row or this file's
      // defaults - because a reader comparing two lanes' records should see the rule each one traded rather than
      // assume the same "twice the risk" on both.
      rungs: options.rungs,
      // The set-ups this run could not answer for: a snapshot whose history begins after the session opened leaves a
      // target-touch question open, and the set-up is skipped as unknown rather than retired as reached. Stated here so
      // a hole in the history reads as a hole rather than as a quiet session with nothing to do.
      target_coverage: decision.target_coverage,
      // The two rules the owner corrected on 2026-12-09, stated on the run's own record: the set-up this session
      // selected for each pair (frozen until the session rolls), the placements from an earlier session that were not
      // allowed to own their pair, and the instruments a reached target has locked for the rest of the session. On a
      // lane whose row states neither, both blocks are empty rather than absent, so a reader can tell "asked and none"
      // from "not asked".
      selection: decision.selection,
      locks: decision.locks,
      ours: decision.ours,
      rows: decision.rows
    };
    // The trades themselves, stated once per pair rather than only inside the rows: what each pair was triggered
    // at, what it is aiming at, and which of the endings the user stated has answered it or not.
    record.trades = {
      count: cycles.size,
      rows: Array.from(cycles.values()).map(tradeSummary)
    };

    // The review of what was already working, stated in the log rather than left as only an effect: every
    // working limit this loop owns carries the decision it got and the reason for it, and every removal carries
    // the tool's own answer. The positions it holds are stated the same way beside them.
    record.pendings = {
      reviewed: pendings.length,
      rows: pendings,
      cancellations
    };
    record.positions = {
      reviewed: positionReview.length,
      rows: positionReview,
      closes
    };
    // The stop adjustments this same review produced: every open position this loop holds carries the decision it
    // got, the rung it is on and the reason for it, and every move carries the tool's own answer beside the level it
    // asked for.
    record.stops = {
      reviewed: stops.length,
      rows: stops,
      moves
    };
    // The reconciliation of invalidated set-ups, stated as its own block rather than folded into the removals above:
    // what each row turned out to be - a cancellation that landed, a fill that came after the target, a fill that
    // came before it and was closed at the market, or an ordering this run could not read and therefore did not act
    // on - and what the account itself said when the close was verified.
    record.invalidations = {
      reviewed: invalidation.reviewed,
      account: invalidation.account,
      error: invalidation.error,
      verify: invalidation.verify,
      rows: invalidation.rows,
      closes: invalidation.closes,
      closed: invalidation.closes.filter(entry => entry.sent && entry.verified).length,
      unresolved: (Array.isArray(invalidation.rows) ? invalidation.rows : []).filter(entry => entry.state !== "done").map(entry => entry.ticket),
      outcomes: (Array.isArray(invalidation.rows) ? invalidation.rows : []).reduce((counts, entry) => {
        const key = String(entry.outcome ?? "unknown");
        counts[key] = (counts[key] || 0) + 1;
        return counts;
      }, {})
    };



    // One ticket per candidate, in the order the page lists the pairs, and nothing else. A plan-only run
    // states the ticket it would send and leaves the state file untouched, so that looking cannot spend a
    // signal bar.
    const placements = [];
    const attempted = [];

    for (const row of decision.candidates) {
      const comment = `${COMMENT_PREFIX}${String(row.asset || row.symbol).toLowerCase()}`;
      const ticket = {
        symbol: row.symbol,
        asset: row.asset,
        side: row.side,
        signal_time_utc: row.confirmation_time_utc,
        level: row.level,
        entry: row.entry,
        stop: row.stop,
        target: row.target,
        risk: row.risk,
        r_multiple: row.r_multiple,
        expire_minutes: options.expireMinutes,
        comment
      };
      // A re-entry is the same trade put back at the level it was triggered on rather than a trade of its own, so
      // it is written down as one: the day's count of trades leaves it out, and a reader of the state file can tell
      // the two apart. Nothing is written when it is not one, the way this file writes only what is new. The exit
      // the level was measured from and the candle that re-armed it travel on the placement too, so the row that
      // sends a re-entry states the previous exit, the crossing, the fixed level and the three prices in one place.
      // Both of the first two are written as null rather than left out when the level never left - a trade still
      // the pair's own whose ticket simply went back - so that row says which kind of re-entry it is.
      if (row.reentry === true) {
        ticket.reentry = true;
        ticket.last_exit_utc = row.trade?.last_exit_utc ?? null;
        ticket.crossing = row.trade?.crossing ?? null;
      }
      // Which event this ticket is, in the owner's own two-way split of 2026-11-12: a fresh entry at a line no
      // limit rested on, a re-entry after a filled position exited, or the replacement of a limit that never filled
      // and whose set-up ended when its call did. The withdrawn ticket the last one replaces travels with it, so the
      // log states the event and its previous limit in one row.
      if (row.event) ticket.event = row.event;
      if (row.replacement_of) ticket.replacement_of = row.replacement_of;
      // The level a set-up inside the morning range took the pair from (owner, 2026-12-08): the standing trade's
      // level, its ticket and the range the new ticket was judged against, so the state file states why a pair is
      // no longer waiting at the level its last ticket was placed at.
      if (row.replaced_standing) ticket.replaced_standing = row.replaced_standing;
      if (!options.confirmLive) {
        placements.push({ ...ticket, sent: false, placed: false, refused: false, planned: true });
        continue;
      }
      // No --lots and no --max-lots: the tool's own default is the symbol's volume_min, so the smallest size
      // the instrument accepts is what is placed. No --expire-minutes either unless a hand run asked for one:
      // the level is permanent, so the entry stands until its take-profit is taken or the call changes
      // direction, and the review above is what removes it on those readings.
      const openArgs = [
        "--symbol", row.symbol,
        "--side", row.side === "short" ? "sell" : "buy",
        "--entry-price", String(row.entry),
        "--stop-loss", String(row.stop),
        "--take-profit", String(row.target)
      ];
      if (options.expireMinutes) openArgs.push("--expire-minutes", String(options.expireMinutes));
      openArgs.push("--comment", comment, "--confirm-live");
      const args = toolArgs("open", options, openArgs);
      const result = runTool(spawn, options, args);
      const answer = result.record?.answer || null;
      const placed = answer?.done === true;
      const attempt = {
        ...ticket,
        sent: true,
        placed,
        refused: result.record?.refused === true,
        retcode_name: answer?.retcode_name ?? null,
        order_ticket: answer?.order ?? null,
        deal: answer?.deal ?? null,
        tool_exit: result.exitCode,
        placed_at_utc: placed ? new Date(now()).toISOString() : null,
        reason: placed ? null : (result.record?.message ? String(result.record.message).slice(0, 300) : result.error)
      };
      placements.push(attempt);
      // Every attempt is written down, placed or not, so that the signal bar is spent once and the next run
      // cannot place the same ticket a second time.
      attempted.push(attempt);
    }

    // Only a removal or an exit that was actually sent is written down: a plan-only run's review is a statement
    // about what it would do, and looking must not leave a mark on the state any more than it spends a signal bar.
    // A stop move is written down on a stricter rule again - only when the terminal answered that it landed - because
    // that row is what the next run reads to know which rung the trade is on: a request the terminal rejected must
    // not read on the next run as a stop that has already been taken to breakeven, or the trade would keep the stop
    // it was placed with for good, and a trail step that never landed must not read as one the stop already holds.
    const sentCancellations = cancellations.filter(row => row.sent);
    const sentCloses = closes.filter(row => row.sent);
    const landedMoves = moves.filter(row => row.moved);
    // Two things are written down that were never sent, and the difference matters: a fill this run saw and the
    // set-ups this session had already answered are readings about the account and the market rather than requests.
    // The first is what the next run's window opens at, and the second is what stops a restarted loop from putting
    // the same retired ticket back. Both are held to the same rule as everything else: a plan-only run writes
    // nothing at all.
    const observedFills = options.confirmLive
      ? stops.map(row => row.fill_record).filter(record => record && Number.isFinite(Number(record.ticket)) && record.seen_at_utc)
      : [];
    // The prices this run read for a position that is already open, written down so a later run can still measure the
    // rungs from a high this snapshot's own bars no longer reach. A sighting taken inside the fill candle is the case
    // that matters, because that candle is the one the reading may not use once it is behind the window; without this
    // the stop would fall back to a rung it has already left, which is the one move the post-fill rule forbids. Only the
    // price and its instant are remembered, never the rung: a later run still has to find the market there first.
    const observedSightings = options.confirmLive
      ? stops.map(row => row.observation).filter(record => record && Number.isFinite(Number(record.ticket)) && Number.isFinite(Number(record.price)) && record.at_utc)
      : [];
    const newRetirements = options.confirmLive && Array.isArray(decision.retirements) ? decision.retirements : [];
    if (observedFills.length) {
      state.fills = { ...(state.fills || {}) };
      // A fill record and a sighting are about the same ticket and live in its one row, so a fill this run saw fills
      // that ticket's own columns in without dropping the sighting an earlier run wrote beside them.
      observedFills.forEach(record => {
        const key = String(record.ticket);
        state.fills[key] = { ...(state.fills[key] && typeof state.fills[key] === "object" ? state.fills[key] : {}), ...record };
      });
    }
    // Only a sighting further out than the one already recorded replaces it, so a run that sees less of the market than
    // an earlier one cannot walk the record back, for the same reason the stop itself is never walked back.
    const writtenSightings = [];
    observedSightings.forEach(sighting => {
      const key = String(sighting.ticket);
      const held = state.fills && typeof state.fills === "object" && state.fills[key] && typeof state.fills[key] === "object" ? state.fills[key] : {};
      const previous = held.best && typeof held.best === "object" ? held.best : null;
      const further = previous === null
        || !Number.isFinite(Number(previous.price))
        || (sighting.side === "long" ? Number(sighting.price) > Number(previous.price) : Number(sighting.price) < Number(previous.price));
      if (!further) return;
      state.fills = state.fills && typeof state.fills === "object" ? state.fills : {};
      state.fills[key] = { ...held, best: sighting };
      writtenSightings.push(sighting);
    });
    if (newRetirements.length) {
      state.retired = (state.retired || []).concat(newRetirements);
    }
    // The session's own selection of each pair, and the locks its reached targets armed (owner, 2026-12-09). Both are
    // written on the same rule as a retirement: they are readings about the market this run has taken, not requests,
    // so a run that sent nothing still writes them - a restart has to read the same selection and the same lock back,
    // and a plan-only run writes neither.
    const newSelections = options.confirmLive && Array.isArray(decision.selection?.written) ? decision.selection.written : [];
    const newLocks = options.confirmLive && Array.isArray(decision.locks?.written) ? decision.locks.written : [];
    if (newSelections.length) {
      state.selection = (state.selection || []).concat(newSelections);
    }
    if (newLocks.length) {
      state.locks = (state.locks || []).concat(newLocks);
    }
    if (attempted.length || sentCancellations.length || sentCloses.length || landedMoves.length || observedFills.length || writtenSightings.length || newRetirements.length || newSelections.length || newLocks.length) {
      state.placements = state.placements.concat(attempted);
      state.cancellations = (state.cancellations || []).concat(sentCancellations);
      state.closes = (state.closes || []).concat(sentCloses);
      state.moves = (state.moves || []).concat(landedMoves);
      writeState(statePath, state);
    }
    record.state = {
      path: relativePath(statePath),
      written: attempted.length > 0 || sentCancellations.length > 0 || sentCloses.length > 0 || landedMoves.length > 0
        || observedFills.length > 0 || writtenSightings.length > 0 || newRetirements.length > 0
        || newSelections.length > 0 || newLocks.length > 0
        || invalidation.reviewed > 0,
      held: state.placements.length,
      cancellations_held: (state.cancellations || []).length,
      closes_held: (state.closes || []).length,
      moves_held: (state.moves || []).length,
      fills_held: Object.keys(state.fills || {}).length,
      retired_held: (state.retired || []).length,
      selection_held: (state.selection || []).length,
      locks_held: (state.locks || []).length,
      invalidations_held: (state.invalidation || []).length,
      invalidations_open: openInvalidations(state).length
    };
    record.fills = observedFills;
    record.sightings = writtenSightings;
    record.retired = newRetirements;
    record.selection_written = newSelections;
    record.locks_written = newLocks;
    record.placements = placements;

    const sent = attempted.filter(row => row.sent);
    const landed = sent.filter(row => row.placed);
    const failed = sent.filter(row => !row.placed && !row.refused);
    const removedNow = cancellations.filter(row => row.cancelled);
    // A removal that was sent and did not land leaves the limit working on nothing, which is worth failing
    // loudly for rather than reporting as a quiet no-op - unless the reconciliation settled that same ticket. A
    // cancellation that lost the race to a fill and was answered by the closure beside it did its job, and a
    // cancellation the account confirms as landed is confirmed whatever the send's own answer said.
    const settledByReconciliation = new Set(
      (Array.isArray(invalidation.rows) ? invalidation.rows : [])
        .filter(entry => entry.state === "done")
        .map(entry => Number(entry.ticket))
    );
    const removeFailed = cancellations.filter(
      row => row.sent && !row.cancelled && !row.refused && !settledByReconciliation.has(Number(row.ticket))
    );
    const closedNow = closes.filter(row => row.closed);
    // An exit that was sent and did not land leaves a position this loop meant to be out of, which is worth
    // failing as loudly for as a removal that did not land. The same holds for a close sent by the invalidation
    // reconciliation: one that the account still shows, or whose confirming read failed, is not a closed position
    // and must not be reported as one.
    const closeFailed = closes.filter(row => row.sent && !row.closed && !row.refused);
    const invalidationFailed = invalidation.closes.filter(entry => entry.sent && !entry.verified);
    const invalidationClosedNow = invalidation.closes.filter(entry => entry.sent && entry.verified);
    // A stop move that was sent and did not land leaves a trade carrying the stop it was placed with after this
    // loop told the terminal to move it, which is the same kind of silence and fails the same way.
    const moveFailed = moves.filter(row => row.sent && !row.moved && !row.refused);
    const movedNow = moves.filter(row => row.moved);
    // A move the tool refused is the market saying no rather than a cadence that has broken, the way a refused
    // placement is: the row states the tool's own reason, nothing was changed on the account, and the rung is not
    // spent - the trade keeps the stop it was placed with and the next run asks again.
    const refusedMoves = moves.filter(row => row.refused);

    if (!options.confirmLive) {
      record.status = "planned";
      record.reason = "not armed: --confirm-live was not passed, so nothing was sent and no signal bar was spent.";
      return finish(0);
    }
    if (failed.length || removeFailed.length || closeFailed.length || moveFailed.length || invalidationFailed.length) {
      record.status = "send_failed";
      record.reason = `${failed.length} ticket(s) were sent and did not land, ${removeFailed.length} removal(s) did not land, ${closeFailed.length} exit(s) did not land, ${moveFailed.length} stop move(s) did not land and ${invalidationFailed.length} invalid-late-fill close(s) could not be confirmed against the account; the order tool's own journal holds the terminal's answers.`;
      return finish(1);
    }
    if (landed.length) {
      record.status = "placed";
      return finish(0);
    }
    if (removedNow.length) {
      record.status = "cancelled";
      record.reason = `${removedNow.length} working limit(s) were taken back out because the reason for them had gone, and nothing was placed this run.`;
      return finish(0);
    }
    if (invalidationClosedNow.length) {
      record.status = "closed";
      record.reason = `${invalidationClosedNow.length} position(s) were closed at the market because the set-up they filled on had been invalidated before the fill - a target the session reached while the limit was still working - and the account no longer carries ${invalidationClosedNow.length === 1 ? "it" : "them"}; nothing was placed this run.`;
      return finish(0);
    }
    if (closedNow.length) {
      record.status = "closed";
      record.reason = `${closedNow.length} position(s) were exited because the call they were opened for had turned against them, and nothing was placed this run.`;
      return finish(0);
    }
    if (movedNow.length) {
      record.status = "stop_moved";
      record.reason = `${movedNow.length} position(s) had their stop moved - to breakeven, meaning the level past their own fill that still leaves +${MIN_BREAKEVEN_NET} after the round-trip commission the account's own records state and any swap already paid, or to the trade's own risk behind the furthest price it has reached - and nothing was placed or taken out this run.`;
      return finish(0);
    }
    if (refusedMoves.length) {
      record.status = "refused";
      record.reason = `${refusedMoves.length} stop move(s) were refused before anything was sent, so no stop was moved and no rung was spent; the row states the tool's own reason, and nothing was placed or taken out this run.`;
      return finish(0);
    }
    if (attempted.length) {
      // A guard's refusal is the market saying no rather than a broken cadence: each row carries the tool's
      // own reason, and reading the market and refusing to trade it is the loop doing its job.
      record.status = "refused";
      record.reason = "every ticket this run would have placed was refused before anything was sent.";
      return finish(0);
    }
    record.status = "nothing_to_place";
    record.reason = "no pair was left a ticket this run: every row states why, whether that is the rule, the account or the market.";
    return finish(0);
  } catch (error) {
    // Whatever went wrong, the log is the evidence: a run that dies quietly is worse than a run that fails
    // loudly.
    record.status = "error";
    record.error = String(error?.message || error).slice(0, 200);
    return finish(1);
  } finally {
    releaseLock(lock);
  }
}

async function runLoop(options, deps = {}) {
  const now = deps.now || (() => Date.now());
  const wait = deps.sleep || sleep;
  // One run now, then one per bar close: a cadence that starts by waiting five minutes is a cadence nobody
  // sees working on the day it is switched on.
  for (;;) {
    const { record } = runOnce(options, deps);
    if (!options.quiet) process.stdout.write(`${formatRunRecord(record)}\n`);
    const target = nextRunAt(now(), options.intervalSeconds, options.settleSeconds);
    if (!options.quiet) process.stdout.write(`${JSON.stringify({ next_run_at_utc: new Date(target).toISOString() })}\n`);
    await wait(target - now());
  }
}

async function main(argv = process.argv.slice(2), deps = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n\n${USAGE}\n`);
      return 2;
    }
    throw error;
  }

  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }

  if (options.mode === "loop") return runLoop(options, deps);

  if (options.align) {
    const now = deps.now || (() => Date.now());
    const wait = deps.sleep || sleep;
    await wait(nextRunAt(now(), options.intervalSeconds, options.settleSeconds) - now());
  }

  const { code, record } = runOnce(options, deps);
  if (!options.quiet) process.stdout.write(`${formatRunRecord(record)}\n`);
  return code;
}

module.exports = {
  REPO_ROOT,
  ORDER_TOOL_RELATIVE,
  CALLS_RELATIVE,
  LEVELS_RELATIVE,
  FEED_RELATIVE,
  DEFAULT_LOG,
  DEFAULT_LOCK,
  DEFAULT_STATE,
  DEFAULT_JOURNAL,
  DEFAULT_INTERVAL_SECONDS,
  DEFAULT_SETTLE_SECONDS,
  DEFAULT_EXPIRE_MINUTES,
  DEFAULT_MAX_OPEN,
  DEFAULT_MAX_PER_DAY,
  NO_CAP_WORDS,
  perDayCap,
  BREAKEVEN_R_MULTIPLE,
  TRAIL_FROM_R_MULTIPLE,
  TRAIL_BEHIND_R,
  DEFAULT_RUNGS,
  laneRungs,
  runRungs,
  fillCandle,
  storedSighting,
  bestOfReadings,
  MIN_BREAKEVEN_NET,
  ORDER_MAGIC,
  HALF_LANE_MAGIC,
  DEFAULT_R_MULTIPLE,
  DEFAULT_GRID,
  COMMENT_PREFIX,
  CODE_SCRIPT_RELATIVE,
  codeIdentity,
  USAGE,
  UsageError,
  parseArgs,
  nextRunAt,
  resolvePublishedDir,
  layer1Validity,
  layer1Call,
  readCalls,
  levelsFor,
  joinLevels,
  pendingDirection,
  rowDirection,
  exitPriceFor,
  instantMs,
  barsSince,
  marketHasReached,
  marketExtreme,
  priceOnDigits,
  priceStep,
  roundTripCommission,
  stopClearsMarket,
  breakevenFloor,
  closedAtItsTarget,
  exitEnding,
  traderStatus,
  tradeCycles,
  reviewPendings,
  reviewPositions,
  movedTickets,
  placementRisk,
  fillRisk,
  serverOffsetSeconds,
  fillReading,
  setupIdentity,
  retiredSetup,
  placedInSession,
  frozenSelection,
  instrumentLock,
  sessionSetupFor,
  sameSessionLevel,
  instrumentLockRow,
  targetTouchedInSession,
  windowSilence,
  targetOrdering,
  invalidationRow,
  openInvalidations,
  reconcileInvalidations,
  applyInvalidationRows,
  stopReview,
  parseToolRecord,
  liveFromStatus,
  readState,
  writeState,
  signalKey,
  takenSignals,
  TRADE_DAY_TIMEZONE,
  TRADE_DAY_START_HOUR,
  tradeDayKey,
  placementsToday,
  reentriesToday,
  blindWatchPairs,
  sessionOpeningBar,
  morningBoundary,
  frozenBoundaries,
  standingReplacement,
  confirmedSetUp,
  decide,
  formatRunRecord,
  appendLog,
  acquireLock,
  runOnce,
  main
};

if (require.main === module) {
  main().then(
    (code) => {
      process.exit(code);
    },
    (error) => {
      process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
      process.exit(1);
    }
  );
}
