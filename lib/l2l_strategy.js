// The L2L deviation rule, shared by the live dashboard and the tests that hold it.
//
// The rule, in the user's own words, is four steps: take the direction Layer 1 published for the asset,
// wait for a five-minute candle to *close* beyond a marked L2L level, put a limit order back at that level,
// and aim the 5R target at the *next* marked level, with the stop then set to match that target at five to
// one - one fifth of that distance behind the entry. The user corrected the last two steps on 2026-10-05: the
// target is a line he marked on the chart, so it comes off the ladder rather than out of a multiple, and the
// stop follows the target rather than the target following a stop, on every pair. "Close beyond" means the crossing candle itself: the newest closed M5 bar
// has to finish past a level that the bar before it did not finish past, because a price that has simply
// been sitting above a line for hours has crossed nothing. Everything here is arithmetic over the artifacts
// that already exist - the sealed calls in `data/layer1.json`, the marked ladder in
// `data/l2l-levels.json` and the M5 bars in `data/live-trading.json` - and, for a pair the lane already has a
// trade on, one more that says which trade that is: the feed's own `orders` and `positions` blocks, filtered
// to this lane's magic. That fourth artifact is what lets a live trade be read at the level it was triggered
// on - the `in-trade` stage - rather than at a fresh crossing elsewhere on the ladder, which is the reading
// the user corrected on 2026-10-05. Nothing here places, sizes,
// modifies or sends an order. It answers one question: given what is published now, what would the rule be
// watching, and what would the ticket be if it fired.
//
// Two things it deliberately does not decide, because the artifacts it reads do not carry the answer: when
// a call expires (it reads the newest call it is handed, and the caller decides what to hand it), and how
// much money is at risk (size stays where it already is, at the instrument's own minimum, until the user
// scales it - the rule states prices only).
//
// Loaded as a plain script by index.html (the global `L2LStrategy`) and required by the tests, so the page
// and the checker cannot drift on what "confirmed", "waiting" and "blocked" mean.
(function initL2lStrategy(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  const globalRoot = root || (typeof globalThis !== "undefined" ? globalThis : this);
  globalRoot.L2LStrategy = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function createL2lStrategy() {
  // The timeframe the entry is confirmed on: a five-minute close beyond the level, never a wick and never a
  // faster timeframe.
  const DEVIATION_TIMEFRAME = "M5";
  // The stop matches the target at five to one: one fifth of the entry-to-target distance, the number the
  // user set. It scales the target down into the risk rather than the risk up into a target, because the
  // target is a price the user marked on the chart and the stop is the distance that makes it worth five.
  const REWARD_R_MULTIPLE = 5;
  // The second account's lane trades the same rule on a half grid - one midpoint inserted between every pair of
  // adjacent marked levels - and takes its stop at a third of the entry-to-target distance rather than a fifth.
  // So three to one, not five: the numbers are this rule's own two knobs, and the default above is what lane 1
  // passes by passing nothing at all.
  const HALF_LANE_R_MULTIPLE = 3;
  // The blind lane's ownership number, beside the two lane numbers above. It is stated here rather than only in
  // the lanes file because the module is what the tests and the tools read, and a lane whose tickets cannot be
  // named in one place is a lane that can be mixed up with the two that already run.
  const BLIND_MAGIC = 20261006;
  // Where a ladder can stand. `full` is the marked ladder itself; `half` is that ladder with every midpoint
  // inserted, which is the grid the second account trades. The arithmetic does not change with the grid - the
  // target is still the next line past the entry and the stop is still a fraction of that distance - only what
  // counts as a line does.
  const GRIDS = Object.freeze(["full", "half"]);
  // Fewer bars than this and no close can be judged at all: the rule refuses rather than reading one bar.
  const MIN_BARS = 3;
  // The coverage floor the ladder is held to: ten full lines above the price and ten below, the number the user set
  // on 2026-11-21. lib/l2l_coverage.js carries the same number as the generator's own constant and the tests pin the
  // two together; this copy is what lets a reading state whether its own ladder is covered.
  const MIN_LEVELS_PER_SIDE = 10;
  // Where a reading can stand. `confirmed` is the only stage that carries a ticket; `waiting` is a live
  // reading, not a refusal; `blocked` is the one-trade-per-pair cap doing its work.
  const STAGES = Object.freeze(["unavailable", "no-call", "no-levels", "waiting", "confirmed", "in-trade", "blocked"]);
  const SIDES = Object.freeze(["long", "short"]);

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function roundPrice(value) {
    return Number(Number(value).toFixed(6));
  }

  function positiveNumber(value) {
    const numeric = toNumber(value);
    return isFiniteNumber(numeric) && numeric > 0 ? numeric : null;
  }

  // How much ladder is on each side of a price, stated beside a reading so the page and the loop can say "this
  // asset is short on this side" rather than only "no ticket". Counts are of full lines: the midpoint grid FTMO 2
  // trades is derived from them and is not counted, so its floor is the same as the other accounts'.
  function ladderCoverage(levels, price) {
    const list = readLevels(levels).filter(level => level.role !== "midpoint");
    const at = positiveNumber(price);
    const above = at === null ? [] : list.filter(level => level.price > at);
    const below = at === null ? [] : list.filter(level => level.price < at);
    return {
      price: at === null ? null : roundPrice(at),
      levels: list.length,
      above: above.length,
      below: below.length,
      min_per_side: MIN_LEVELS_PER_SIDE,
      covered: at !== null && above.length >= MIN_LEVELS_PER_SIDE && below.length >= MIN_LEVELS_PER_SIDE,
      next_above: above.length ? roundPrice(above[above.length - 1].price) : null,
      next_below: below.length ? roundPrice(below[0].price) : null
    };
  }

  // When a line became usable, as an instant. A line generated to cover a price gap carries the instant it was
  // written; a hand-marked or older generated line carries its marking time, which is the same fact. A line with no
  // readable stamp is treated as always having been there: only a stamp can prove a line is newer than a candle.
  function levelAvailableMs(level) {
    const stamp = level?.available_at_utc || level?.marked_at_utc || null;
    const ms = stamp ? Date.parse(stamp) : Number.NaN;
    return Number.isFinite(ms) ? ms : null;
  }

  // Whether the confirming candle closed before the line it is said to have crossed existed. That case is a reclaim
  // from before the line was generated, so it states no ticket: the line has to be crossed by a bar closed while it
  // was available, which is the freshness rule that came with the automatic ladder.
  function crossedBeforeLevel(level, confirmation) {
    const availableMs = levelAvailableMs(level);
    const barMs = confirmation?.time_utc ? Date.parse(confirmation.time_utc) : Number.NaN;
    if (availableMs === null || !Number.isFinite(barMs)) return false;
    return barMs < availableMs;
  }

  // A missing number is not zero: a row carrying `null` for a price must be dropped rather than read as a
  // price of nothing, which is the one reading that would silently invent a level.
  function toNumber(value) {
    if (value === null || value === undefined || value === "") return Number.NaN;
    return Number(value);
  }

  // The dashboard's own words for a direction. A call the artifacts do not carry, or one that says the
  // asset is flat, is no direction: this rule takes no trade from a missing call.
  function normaliseDirection(value) {
    const normalised = String(value === null || value === undefined ? "" : value).trim().toUpperCase();
    if (normalised.startsWith("BULLISH")) return "BULLISH";
    if (normalised.startsWith("BEARISH")) return "BEARISH";
    return null;
  }

  function sideForDirection(value) {
    const direction = normaliseDirection(value);
    if (direction === "BULLISH") return "long";
    if (direction === "BEARISH") return "short";
    return null;
  }


  // A level list as the marked file describes it: the price, who it belongs to (a seed marked by hand, a line a
  // duplication generated, or a midpoint this module inserted for the half grid), and what it was called.
  // Anything without a positive price is dropped rather than repaired, which is the same rule the chart applies.
  function readLevels(levels) {
    return (Array.isArray(levels) ? levels : [])
      .map(level => ({
        role: level?.role === "derived" ? "derived" : level?.role === "midpoint" ? "midpoint" : "seed",
        price: toNumber(level?.price),
        kind: typeof level?.kind === "string" ? level.kind : null,
        timeframe: typeof level?.timeframe === "string" ? level.timeframe : null,
        label: String(level?.label || level?.name || ""),
        // When the line became usable. A line generated to cover a price gap carries the instant it was written; a
        // hand-marked or older generated line carries its marking time, which is the same fact.
        marked_at_utc: typeof level?.marked_at_utc === "string" ? level.marked_at_utc : null,
        available_at_utc: typeof level?.available_at_utc === "string" ? level.available_at_utc : null
      }))
      .filter(level => isFiniteNumber(level.price) && level.price > 0)
      .sort((a, b) => b.price - a.price);
  }

  function normaliseGrid(value) {
    const normalised = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    return GRIDS.includes(normalised) ? normalised : "full";
  }

  // The marked ladder plus one midpoint between every adjacent pair, highest first - the grid the second account
  // trades. Every original level and every midpoint is a line for both entries and targets: a crossing can clear a
  // midpoint, the limit goes back at whichever line was crossed, and the target is the next line past it in the
  // trade's direction, which may be an original or another midpoint. Nothing else about the ladder changes.
  //
  // A midpoint that lands exactly on the instrument's grid is kept; one that rounds onto a neighbour is dropped,
  // because a line that is not between the two it came from would put a target where the user did not mark one.
  function halfGrid(levels) {
    const marked = readLevels(levels);
    if (marked.length < 2) return marked;
    const withMidpoints = [];
    for (let index = 0; index < marked.length; index += 1) {
      const level = marked[index];
      withMidpoints.push(level);
      const next = marked[index + 1];
      if (!next) continue;
      const midpoint = roundPrice((level.price + next.price) / 2);
      if (!(midpoint > next.price) || !(midpoint < level.price)) continue;
      withMidpoints.push({
        role: "midpoint",
        price: midpoint,
        kind: level.kind || next.kind || null,
        timeframe: level.timeframe || next.timeframe || null,
        label: `midpoint ${midpoint} between ${roundPrice(level.price)} and ${roundPrice(next.price)}`
      });
    }
    return withMidpoints;
  }

  // The ladder a reading is taken against: the marked one, or the marked one with its midpoints. One place decides
  // that, so the page's overlay and the loop's ticket cannot be a different grid from each other.
  function gridLevels(levels, grid) {
    return normaliseGrid(grid) === "half" ? halfGrid(levels) : readLevels(levels);
  }

  // "one third" and "one fifth" rather than a bare 3 or 5, because the sentences around a ticket are read aloud as
  // much as scanned, and "three to one" beside them is the other half of the same statement.
  function fractionWords(multiple) {
    if (multiple === 2) return "one half";
    if (multiple === 3) return "one third";
    if (multiple === 4) return "one quarter";
    if (multiple === 5) return "one fifth";
    return `one ${multiple}th`;
  }

  function ratioWords(multiple) {
    const names = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten" };
    return `${names[multiple] || multiple} to one`;
  }

  // The bars the rule reads, oldest first, with only the fields it needs and only the rows that could be a
  // candle. Bars are ordered by their own clock when the clocks are readable, so a block published in any
  // order still ends at the newest bar rather than at whichever row happened to be last.
  function readBars(bars) {
    const rows = (Array.isArray(bars) ? bars : [])
      .map(bar => ({
        time_utc: typeof bar?.time_utc === "string" ? bar.time_utc : null,
        // A bar that names its own instrument, when the feed states one: the deviation rule refuses a reading
        // whose legs name different pairs, so the name travels with the bar instead of being assumed.
        symbol: typeof bar?.symbol === "string" && bar.symbol ? bar.symbol : null,
        open: toNumber(bar?.open),
        high: toNumber(bar?.high),
        low: toNumber(bar?.low),
        close: toNumber(bar?.close)
      }))
      .filter(bar => isFiniteNumber(bar.open) && isFiniteNumber(bar.high) && isFiniteNumber(bar.low) && isFiniteNumber(bar.close));
    const stamp = bar => (bar.time_utc ? Date.parse(bar.time_utc) : Number.NaN);
    if (rows.every(bar => Number.isFinite(stamp(bar)))) rows.sort((a, b) => stamp(a) - stamp(b));
    return rows;
  }

  // The two lines a price sits between, which is all this rule ever needs from the ladder: the highest
  // marked price under it and the lowest marked price over it.
  function nearestBelow(levels, price) {
    const under = levels.filter(level => level.price < price);
    return under.length ? under[0] : null;
  }

  function nearestAbove(levels, price) {
    const over = levels.filter(level => level.price > price);
    return over.length ? over[over.length - 1] : null;
  }

  function priceDelta(from, to, point) {
    const delta = Math.abs(to - from);
    return {
      price: roundPrice(delta),
      points: point ? Math.round(delta / point) : null
    };
  }

  // A bar whose own five minutes have not elapsed has not closed, and a rule that fires on a close must not
  // read one: the forming candle's close is the price now, not the price at the close. The instant is handed
  // in rather than read from the clock, so the same input always gives the same answer.
  const MINUTE_MS = 60000;
  const DEVIATION_BAR_MS = 5 * MINUTE_MS;

  function closedBars(bars, nowMs) {
    const rows = readBars(bars);
    const now = Number(nowMs);
    if (!rows.length || !isFiniteNumber(now)) return rows;
    const newest = rows[rows.length - 1];
    const opened = newest.time_utc ? Date.parse(newest.time_utc) : Number.NaN;
    if (!Number.isFinite(opened)) return rows;
    return opened + DEVIATION_BAR_MS <= now ? rows : rows.slice(0, -1);
  }

  // The three prices of one ticket, from one entry price and the marked ladder: the target is the next marked
  // line past the entry in the trade's own direction, and the stop is the distance that makes that target worth
  // five times the risk - one fifth of the entry-to-target distance, behind the entry. The ladder sets the target
  // and the target sets the stop, which is the order the user stated, and it is the same arithmetic on all four
  // pairs: no leg, no swing and no multiple of the instrument's own range enters it.
  //
  // Two callers state a ticket - the reading below, whose entry is a line a fresh candle crossed, and the trade's
  // own re-entry, whose entry is the level that trade was triggered on - so the arithmetic is stated once here and
  // each caller writes its own words around it. The two refusals it can reach are named rather than worded, so a
  // caller says which one it met in the terms of its own reading.
  function ticketGeometry({ entry, side, levels, point, rMultiple, minBreak }) {
    const targetLevel = side === "long" ? nearestAbove(levels, entry) : nearestBelow(levels, entry);
    const reward = targetLevel ? (side === "long" ? targetLevel.price - entry : entry - targetLevel.price) : null;
    if (!targetLevel || !(reward > 0)) {
      return { ok: false, cause: "no-target", target_level: targetLevel ? { ...targetLevel } : null, reward: null };
    }
    const risk = reward / rMultiple;
    if (!(risk > 0) || risk < minBreak) {
      return { ok: false, cause: "stop-inside-grid", target_level: { ...targetLevel }, reward: roundPrice(reward) };
    }
    return {
      ok: true,
      target_level: { ...targetLevel },
      target: roundPrice(targetLevel.price),
      stop: roundPrice(side === "long" ? entry - risk : entry + risk),
      risk: roundPrice(risk),
      reward: roundPrice(reward)
    };
  }

  // The trading session a bar belongs to: **05:00 to 05:00 in London on the next local date** (owner, 2026-12-06).
  // One definition, three consequences - the closes a reclaim is judged on have to be one session's, the put-back
  // gate of 2026-12-01 opens at the session's first instant, and a target the session has reached retires its
  // set-up until the session rolls.
  //
  // Where the earlier `Europe/Prague` reading came from, stated so it is not mistaken for an instruction: the
  // module's first session code (commit 97e37e70, 2026-11-13) read the owner's sentence "one session" as the
  // calendar day the FTMO account's own daily limits roll on, because that is the day the loop's placement counter
  // had been counting in since 2026-11-14. It was a build reading of a broker clock, and it is superseded here by
  // the owner's own window. Nothing converts broker timestamps with it any more: the feed's `server_offset_seconds`
  // dates bars, which is a separate question from where the strategy's day begins.
  //
  // The zone is named and resolved per instant rather than stored as an offset, so both clock changes are the
  // platform's arithmetic: a winter session opens at 05:00Z, a summer one at 04:00Z, and the two changeover
  // weekends are 23 and 25 hours long. An instant that cannot be read belongs to no session, and evidence that
  // belongs to no session is not evidence.
  const SESSION_TIMEZONE = "Europe/London";
  const SESSION_START_HOUR = 5;
  // The definition's own name, written beside every retirement row. A row recorded under a different definition
  // must not be read as if it were this one's, and must not be dropped either: the trader migrates it by the
  // instant it was written at rather than by its key (`retiredSetup` in scripts/run-live-trading-trader.js).
  const SESSION_BASIS = "london-05:00";
  const SESSION_FORMAT = new Intl.DateTimeFormat("en-CA", {
    timeZone: SESSION_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    // h23 rather than h12/h24: midnight reads 00:00 locally, never 24:00, so an hour comparison is an hour.
    hourCycle: "h23"
  });

  // The London wall clock at an instant, as numbers, or null when the platform cannot read it. `null`, `undefined` and
  // the empty string are refused before `Number` is asked, because `Number(null)` is 0 and 0 is 1970 rather than "no
  // instant": an unreadable stamp belongs to no session.
  function sessionLocalStamp(instantMs) {
    if (instantMs === null || instantMs === undefined || instantMs === "") return null;
    const at = Number(instantMs);
    if (!isFiniteNumber(at)) return null;
    const parts = {};
    SESSION_FORMAT.formatToParts(new Date(at)).forEach(part => {
      if (part.type !== "literal") parts[part.type] = part.value;
    });
    const numbers = {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: Number(parts.hour),
      minute: Number(parts.minute),
      second: Number(parts.second)
    };
    return Object.values(numbers).every(value => Number.isFinite(value)) ? numbers : null;
  }

  function calendarDateAfter({ year, month, day }, days) {
    const at = Date.UTC(year, month - 1, day) + days * 24 * 60 * MINUTE_MS;
    const date = new Date(at);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }

  // The local date a session opened on. Before 05:00 local a run is still inside the session that opened yesterday
  // at 05:00, and that is the whole of the boundary: no walk back, no rounding, nothing that depends on the minute
  // the run happens at.
  function sessionOpeningDate(instantMs) {
    const local = sessionLocalStamp(instantMs);
    if (!local) return null;
    const date = { year: local.year, month: local.month, day: local.day };
    return local.hour < SESSION_START_HOUR ? calendarDateAfter(date, -1) : date;
  }

  // The session an instant belongs to, as the date its 05:00 boundary fell on: `2026-12-06` is the session that
  // opened at 05:00 London on 6 December and closed at 05:00 on the 7th. Two instants with the same key are one
  // session's evidence; a key that cannot be read is not a session at all.
  function tradingSessionKey(instantMs) {
    const opening = sessionOpeningDate(instantMs);
    if (!opening) return null;
    const pad = value => String(value).padStart(2, "0");
    return `${opening.year}-${pad(opening.month)}-${pad(opening.day)}`;
  }

  // A London wall-clock time as an instant. The offset is read from the zone itself rather than assumed, and the
  // corrected answer is verified back through the same formatter, so a wall time that does not exist or is
  // ambiguous returns null instead of a guess. 05:00 London is never inside a clock change - both of London's
  // transitions happen between 01:00 and 02:00 local - which is why a session boundary can be resolved exactly.
  function wallTimeToUtcMs({ year, month, day, hour, minute }) {
    const wanted = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    let guess = wanted;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const local = sessionLocalStamp(guess);
      if (!local) return null;
      const offset = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second, 0) - guess;
      const corrected = wanted - offset;
      if (corrected === guess) break;
      guess = corrected;
    }
    const check = sessionLocalStamp(guess);
    if (!check) return null;
    const same = check.year === year && check.month === month && check.day === day
      && check.hour === hour && check.minute === minute;
    return same ? guess : null;
  }

  // The session's own first instant: 05:00 London on the date its key names, computed from the calendar rather
  // than walked back from the caller. A run that starts a minute or an hour after the boundary is given the same
  // window as one that starts on it, so the opening bar - the session's first five minutes - is always inside it.
  // 05:00 London is already on the five-minute grid the candles are published on in both offsets, so the flooring
  // below is a guard rather than a correction.
  function sessionStartMs(instantMs) {
    const opening = sessionOpeningDate(instantMs);
    if (!opening) return null;
    const start = wallTimeToUtcMs({ ...opening, hour: SESSION_START_HOUR, minute: 0 });
    if (start === null) return null;
    return Math.floor(start / DEVIATION_BAR_MS) * DEVIATION_BAR_MS;
  }

  // The instant the same session ends: 05:00 London on the next local date, resolved on the calendar so a
  // changeover weekend measures 23 or 25 hours rather than a nominal 24.
  function sessionEndMs(instantMs) {
    const opening = sessionOpeningDate(instantMs);
    if (!opening) return null;
    const next = calendarDateAfter(opening, 1);
    const end = wallTimeToUtcMs({ ...next, hour: SESSION_START_HOUR, minute: 0 });
    if (end === null) return null;
    return Math.floor(end / DEVIATION_BAR_MS) * DEVIATION_BAR_MS;
  }

  // Both ends and the key together, for the callers that state a window rather than a date: the retirement check
  // reads it, and the trader stamps every row it writes with the definition the row was written under.
  function sessionWindow(instantMs) {
    const key = tradingSessionKey(instantMs);
    const start = sessionStartMs(instantMs);
    const end = sessionEndMs(instantMs);
    if (!key || start === null || end === null) return null;
    return {
      key,
      basis: SESSION_BASIS,
      start_ms: start,
      end_ms: end,
      start_utc: new Date(start).toISOString(),
      end_utc: new Date(end).toISOString()
    };
  }

  // Whether a level had already been left on *both* sides before the candle now being judged. Two of the owner's
  // sentences of 2026-11-13 are read together here:
  //
  //   "with no earlier evidence of price above 100 in that session, 99 -> 98 -> 101 must produce no order" - the
  //   level has to have been held on the trade's own side first, so a first approach from the far side is the
  //   first crossing of the line rather than a reclaim of it;
  //
  //   "102 -> 100 -> 101 must produce no buy" - holding is not enough. Price has to have *left* the level as well,
  //   by finishing at least one point past it on the far side, because a candle that closed exactly on the line
  //   touched it and left nothing behind. 102 -> 99 -> 100 -> 101 is the valid one: 99 established the excursion,
  //   100 on the line established nothing, and 101 reclaimed the level.
  //
  // Three legs, one level, in that order: a close on the trade's own side (the level was held), a close the same
  // one-point margin beyond the far side *after* it (the excursion), and the newest close back across the level
  // (the reclaim, judged by the caller). The order is part of the rule and not an accident of the search: the
  // level has to have been held before it was left, so a close on the held side that only follows the excursion is
  // the reclaim's own side and never the hold. All three have to be closes - a wick is not a close anywhere in
  // this module - all three have to be in the same trading session as the candle being judged, and a block of bars
  // that names a symbol has to name the same one for every leg, or the reading is refused rather than stitched
  // together from two pairs or two days.
  //
  // `beforeIndex` is the index of the candle being judged; every candle strictly before it is evidence. It is
  // stated rather than inferred so the fresh path (the newest close against the one before it) and a windowed
  // re-entry (the newest close against the window it has to close after) ask about the same instant. `missing`
  // says which leg refused the reading, so each caller can put it in its own words.
  function levelWasLeft({ side, level, bars, beforeIndex, point, minBreakPoints, sessionKey, symbol } = {}) {
    const chosen = side === "long" || side === "short" ? side : null;
    const price = toNumber(level);
    const grid = positiveNumber(point);
    const margin = grid ? (positiveNumber(minBreakPoints) || 1) * grid : 0;
    const rows = readBars(bars);
    const limit = Number.isFinite(Number(beforeIndex)) ? Math.max(0, Number(beforeIndex)) : rows.length - 1;
    const session = typeof sessionKey === "string" && sessionKey ? sessionKey : null;
    const named = typeof symbol === "string" && symbol ? symbol : null;
    const empty = {
      left: false,
      bar: null,
      close: null,
      beyond_points: null,
      excursion: null,
      excursion_points: null,
      session,
      missing: null
    };
    if (!chosen || !isFiniteNumber(price)) return { ...empty, missing: "unreadable" };
    if (!session) return { ...empty, missing: "session" };
    // Before the candle being judged, in the session it is judged in, and naming this pair if the bars name one.
    const legs = rows.slice(0, limit);
    if (legs.some(bar => bar.symbol && bar.symbol !== named)) return { ...empty, missing: "symbol" };
    const inSession = legs.filter(bar => tradingSessionKey(bar.time_utc ? Date.parse(bar.time_utc) : Number.NaN) === session);
    if (!inSession.length) return { ...empty, missing: "session" };
    // The trade's own side of the level and its far side. A buy limit at 100 was approached from above, so the
    // line it reclaims is one price came down through and its excursion is a close below it; a sell limit's
    // excursion is a close above it.
    const heldSide = bar => (chosen === "long" ? bar.close - price : price - bar.close);
    const farSide = bar => -heldSide(bar);
    // The legs are ordered, not merely both present: the level is held, *then* left, and the newest close is the
    // reclaim. Reading the two legs without their order turns `99 -> 101 -> 101` into a reclaim by pairing the
    // newest close above the line with the approach from below that preceded it - which is the first crossing of
    // the line, the shape the ruleset refuses - so the last excursion is the one the reading is judged on and the
    // held leg has to be strictly before it. A held close after the excursion is the reclaim's own side, not the
    // hold that the excursion left.
    const indexed = inSession.map((bar, index) => ({ bar, index }));
    const excursions = indexed.filter(row => farSide(row.bar) >= margin);
    if (!excursions.length) return { ...empty, missing: "excursion" };
    const excursionRow = excursions[excursions.length - 1];
    const held = indexed.filter(row => row.index < excursionRow.index && heldSide(row.bar) >= margin);
    if (!held.length) return { ...empty, missing: "held" };
    const bar = held[held.length - 1].bar;
    const excursion = excursionRow.bar;
    return {
      left: true,
      bar: { time_utc: bar.time_utc, close: roundPrice(bar.close) },
      close: roundPrice(bar.close),
      beyond_points: grid ? Math.round(heldSide(bar) / grid) : null,
      excursion: { time_utc: excursion.time_utc, close: roundPrice(excursion.close) },
      excursion_points: grid ? Math.round(farSide(excursion) / grid) : null,
      session,
      missing: null
    };
  }

  // The refusal in words, shared by both paths so a fresh reading and a put-back say the same thing about the same
  // missing leg. `reading` is `levelWasLeft`'s answer and `level` is the line being reclaimed.
  function deviationWords({ side, symbol, level, reading, timeframe = DEVIATION_TIMEFRAME }) {
    const sideWord = side === "long" ? "above" : "below";
    const farWord = side === "long" ? "below" : "above";
    const pair = symbol || "this pair";
    const missing = reading?.missing || null;
    if (missing === "symbol") {
      return `the ${timeframe} bars this reading is judged on do not all name ${pair}: the three closes a reclaim is judged on have to be one instrument's own, so nothing is read across two symbols and no ticket is stated.`;
    }
    if (missing === "session") {
      return `the ${timeframe} candles this reading is judged on cannot all be placed in one trading session (${SESSION_TIMEZONE}), so the closes either side of ${level} are not evidence about this session and no ticket is stated.`;
    }
    if (missing === "unreadable") {
      return `the ${sideWord} side of ${level} cannot be read, so no reclaim of it can be stated.`;
    }
    if (missing === "excursion") {
      return `no ${timeframe} candle in this session finished at least a point ${farWord} ${level} before the newest close came back: the level was approached and touched but never left, and a close exactly on the line neither establishes an excursion nor confirms a reclaim, so ${pair} states no ticket at ${level}.`;
    }
    return `no earlier ${timeframe} candle in this session had finished ${sideWord} ${level} first: price has only approached the level from the other side, so the newest close is the first crossing of it rather than a reclaim of it, and ${pair} states no ticket at ${level} until price has been ${sideWord} that line and come back to it.`;
  }

  // The two lines the blind lane watches: the nearest original full L2L above a price and the nearest below it.
  // "Original" means the marked ladder itself - a seed, or a line a duplication generated - never a midpoint the
  // half grid inserts, because this lane trades the full ladder and a line it cannot aim at cannot be a line it
  // arms on. The selection is stated at the price it was made from, so a pair read back out of the state file is
  // the pair this function would select again.
  function watchPair({ levels, price } = {}) {
    // Original lines only. A caller can hand the half grid by mistake or by design; the blind lane trades the marked
    // ladder, so a midpoint is filtered out here rather than trusted not to arrive.
    const ladder = readLevels(levels).filter(level => level.role !== "midpoint");
    const at = toNumber(price);
    if (!ladder.length || !isFiniteNumber(at) || at <= 0) return null;
    const lower = nearestBelow(ladder, at);
    const upper = nearestAbove(ladder, at);
    if (!lower && !upper) return null;
    return {
      price: roundPrice(at),
      lower: lower ? { ...lower } : null,
      upper: upper ? { ...upper } : null
    };
  }

  // Whether a pair selected on an earlier run is still a pair on this ladder: both of its rungs still marked. A
  // rung that has left the marked set is the owner's "entry line is removed", and the lane re-selects rather than
  // trading from a line nobody can see any more. It prices nothing and decides nothing else.
  function pairStanding({ pair, levels, point } = {}) {
    const ladder = readLevels(levels);
    const decimals = decimalsFor(positiveNumber(point) || 0.00001);
    const rungs = [pair?.lower?.price ?? pair?.lower, pair?.upper?.price ?? pair?.upper]
      .map(price => toNumber(price))
      .filter(price => isFiniteNumber(price) && price > 0);
    const missing = rungs.filter(price => !ladder.some(level => sameToGrid(price, level.price, decimals)));
    return {
      ok: rungs.length > 0 && missing.length === 0,
      rungs: rungs.map(roundPrice),
      missing: missing.map(roundPrice),
      lines: ladder.length
    };
  }

  // One probe, reduced to what a reader needs in order to see which of the four sides of a watched pair was
  // refused: the line it asked about, the side it asked for, the stage the module reached and the module's own
  // words for it.
  function probeSummary(reading) {
    return {
      level: reading?.armed_level ?? reading?.level?.price ?? reading?.watch?.level?.price ?? null,
      side: reading?.side ?? null,
      stage: reading?.stage ?? null,
      reason: reading?.reason ?? ""
    };
  }


  // The reading for one instrument. The stages, in the order they are checked:
  //
  //   blocked      an open position already sits on this pair, and the rule holds one at a time;
  //   no-call      Layer 1 published no direction for the asset, so there is nothing to trade with;
  //   no-levels    no L2L price is marked for the symbol, so there is nothing to deviate from;
  //   unavailable  too few M5 bars are published to judge a close;
  //   waiting      a live reading: the newest close has not cleared a marked level in the call's direction;
  //   confirmed    the newest close is beyond a level, and the ticket is the limit back at that level.
  function buildPlan(options = {}) {
    const symbol = String(options.symbol || "").trim() || null;
    const direction = normaliseDirection(options.direction);
    const side = sideForDirection(options.direction);
    const levels = gridLevels(options.levels, options.grid);
    // The confirming candle is the newest *closed* five-minute bar: with an instant handed in, a bar whose
    // own five minutes have not elapsed is dropped, so the rule never fires on a close that is still moving.
    const bars = isFiniteNumber(Number(options.nowMs)) ? closedBars(options.bars, Number(options.nowMs)) : readBars(options.bars);
    const point = positiveNumber(options.point);
    const rMultiple = positiveNumber(options.rMultiple) || REWARD_R_MULTIPLE;
    // The margin a close must clear a level by before it counts as having closed beyond it: one point of
    // the instrument's own grid by default, the smallest distance that is a price at all.
    const minBreak = positiveNumber(options.minBreakPoints) || 1;
    // The owner's requirement of 2026-11-13: a close back across a level is a reclaim only if price had already
    // both held that level and left it earlier in the snapshot. It is this rule's entry signature - the same three
    // legs on both called lanes and on the blind one - so it is on unless a caller says `requireDeviation: false`,
    // which only an audit that wants the older two-candle reading to compare against should state.
    const requireDeviation = options.requireDeviation !== false;
    // The session a reading has to land in is a *separate policy*, not part of the signature: the guard below says
    // a deviation does not carry across a market close. It keeps a switch of its own so the signature can be
    // corrected without moving the expiry rule on a lane, which is a change the owner has not yet approved.
    const sessionExpiry = options.sessionExpiry === true;
    // The lines a caller will let this reading arm on, when it names any. The blind lane watches exactly two
    // original rungs - the nearest above and the nearest below the price it selected them at - and only those two
    // may produce a ticket; every other marked line is read for the target and for nothing else. An empty or
    // absent list leaves the whole ladder armed, which is what the two live lanes do.
    const armed = (Array.isArray(options.watch) ? options.watch : [])
      .map(price => toNumber(price))
      .filter(price => isFiniteNumber(price) && price > 0);

    const base = {
      available: false,
      stage: "unavailable",
      symbol,
      side,
      direction,
      timeframe: DEVIATION_TIMEFRAME,
      grid: normaliseGrid(options.grid),
      r_multiple: rMultiple,
      level: null,
      watch: null,
      confirmation: null,
      // The line this reading was allowed to arm on, when its caller named one: `watch` states the nearest line in
      // the direction the rule is waiting for, which on a restricted read can be a line the reading may not trade.
      // The two answer different questions and a reader of a probe wants the second one.
      armed_level: armed.length ? armed[0] : null,
      // The three legs the deviation rule is judged on, when a lane asks for it: the close that held the level,
      // the close that left it, and the session all of them belong to. Null when the rule is not asked for.
      deviation: null,
      // The ladder's own coverage of the newest close, carried on every stage: the page and the log state "ten above,
      // ten below" per asset and lane rather than leaving a missing target as a silent refusal.
      ladder: ladderCoverage(levels, bars.length ? bars[bars.length - 1].close : null),
      plan: null,
      reason: ""
    };

    if (options.position) {
      return {
        ...base,
        stage: "blocked",
        reason: `${symbol || "This pair"} already holds an open position, and the rule keeps one trade at a time on a pair.`
      };
    }
    if (!side) {
      return {
        ...base,
        stage: "no-call",
        reason: `Layer 1 published ${direction || "no"} direction for this asset, and the rule takes no trade without one.`
      };
    }
    if (!levels.length) {
      return {
        ...base,
        stage: "no-levels",
        reason: "No L2L level is marked for this pair, so there is no line for price to deviate from."
      };
    }
    if (bars.length < MIN_BARS) {
      return {
        ...base,
        stage: "unavailable",
        reason: `Fewer than ${MIN_BARS} ${DEVIATION_TIMEFRAME} bars are published for this pair, so no close can be judged.`
      };
    }

    const confirming = bars[bars.length - 1];
    // A reading expires with the session it was made in, and this is the check that says so. The three legs are
    // already held to one another's session a few lines below - all of them have to belong to the session of the
    // candle being judged - but that check alone still lets Friday's last close be judged on the Sunday after it:
    // the *judged* candle is Friday's, so Friday's legs agree with it, and the deviation is stated as if the session
    // had never broken. On an account whose market closes, the owner's rule that a reclaim needs the level held and
    // left "in one session" means the session the run is in, so a setup that was never placed before the close has
    // expired across it and only a crossing completed after the open may state a limit. Asked only when the caller
    // states the instant, and only under its own switch: whether a reading expires with its session is a decision
    // about the market's close, not part of the entry signature, so a lane is free to state one without the other.
    if (sessionExpiry && isFiniteNumber(Number(options.nowMs))) {
      const nowMs = Number(options.nowMs);
      const nowSession = tradingSessionKey(nowMs);
      const confirmingSession = tradingSessionKey(confirming.time_utc ? Date.parse(confirming.time_utc) : Number.NaN);
      if (!nowSession || !confirmingSession || confirmingSession !== nowSession) {
        return {
          ...base,
          stage: "waiting",
          watch: null,
          confirmation: {
            time_utc: confirming.time_utc || null,
            close: roundPrice(confirming.close),
            beyond: null
          },
          deviation: { left: false, session: confirmingSession, required_session: nowSession, missing: "expired" },
          reason: `The newest closed ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc || "an unstated instant"} belongs to the ${confirmingSession || "unreadable"} trading session and this run is in ${nowSession || "an unreadable"} (${SESSION_TIMEZONE}): a deviation does not carry across a session break, so the reading has expired and the rule states no limit until a fresh crossing completes inside this session.`
        };
      }
    }
    const previous = bars.length > 1 ? bars[bars.length - 2] : null;
    const breakMargin = point ? minBreak * point : 0;
    // What the rule is waiting for is a *crossing*, not a position: the newest closed candle has to finish
    // beyond a level that the candle before it had not finished beyond. A price that has simply been sitting
    // above a line for hours has crossed nothing, and firing there would put a limit on a stale distance.
    // The line a long crossed is the highest one below the confirming close, a short the lowest one above it.
    // That is a tie-break and not a reading of the rule: the user ruled the case out on 2026-10-05 - a five-minute
    // candle is never wide enough to finish past two marked lines at once - so it stands only as a guard against a
    // ladder marked tighter than one M5 candle can travel, not as the rule's own choice of entry.
    const crossed = levels.filter(level => {
      // A watched line and nothing else, when the caller named the lines it may arm on: the blind lane's two
      // rungs are the only entries it takes, and a close that also cleared a third marked line cannot open one.
      if (armed.length && !armed.some(price => sameToGrid(price, level.price, decimalsFor(point)))) return false;
      if (side === "long") return confirming.close > level.price && (!previous || previous.close <= level.price);
      return confirming.close < level.price && (!previous || previous.close >= level.price);
    });
    const cleared = crossed.length ? (side === "long" ? crossed[0] : crossed[crossed.length - 1]) : null;
    const beyond = cleared
      ? (side === "long" ? confirming.close - cleared.price : cleared.price - confirming.close)
      : null;

    if (!cleared || !(beyond > 0) || beyond < breakMargin) {
      const next = side === "long" ? nearestAbove(levels, confirming.close) : nearestBelow(levels, confirming.close);
      const distance = next ? priceDelta(confirming.close, next.price, point) : null;
      const words = distance
        ? ` the nearest line is ${next.price}${distance.points === null ? "" : ` (${distance.points} points)`} away`
        : " no marked line is left in that direction";
      return {
        ...base,
        stage: "waiting",
        watch: next ? { level: { ...next }, distance } : null,
        confirmation: {
          time_utc: confirming.time_utc,
          close: roundPrice(confirming.close),
          beyond: null
        },
        reason: `Waiting for a ${DEVIATION_TIMEFRAME} close ${side === "long" ? "above" : "below"} a marked level: the newest closed candle at ${confirming.close} has not crossed one, and${words}.`
      };
    }

    // The ticket, in the user's own four steps, and none of it is invented here. The entry is the line the
    // candle deviated - the limit that is left at it, because the rule buys the retrace back to that line rather
    // than the breakout candle - and the three prices below it are `ticketGeometry`'s, stated once for both this
    // reading and the trade's own re-entry.
    const entry = roundPrice(cleared.price);
    const geometry = ticketGeometry({ entry, side, levels, point, rMultiple, minBreak: breakMargin });
    const confirmation = {
      time_utc: confirming.time_utc,
      close: roundPrice(confirming.close),
      beyond: priceDelta(cleared.price, confirming.close, point)
    };

    // The line's own availability, before anything is priced from it: a line generated to cover a price gap records
    // the instant it became usable, and a close from before that instant is not a crossing of it. Refusing here rather
    // than after the geometry keeps the refusal about the evidence, not about the target. A line with no stamp cannot
    // be proved newer than the candle, so it is read as always having been there.
    if (crossedBeforeLevel(cleared, confirmation)) {
      return {
        ...base,
        stage: "waiting",
        level: { ...cleared },
        confirmation,
        retrospective: true,
        reason: `The newest ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc || "an unstated instant"} closed ${
          side === "long" ? "above" : "below"
        } ${entry}, but that line only became available at ${
          cleared.available_at_utc || cleared.marked_at_utc
        }: a crossing that happened before the line existed states no ticket, and the rule waits for a close made while it was there.`
      };
    }

    // The owner's rule of 2026-11-13, in three legs that all belong to this one candle's symbol, level and
    // session: the level was held on the trade's own side, it was left on the far side, and this close is the
    // newest one back across it. A close exactly on the line is neither the excursion nor the reclaim, and a leg
    // from another session or another pair is not this reading's evidence.
    const session = requireDeviation
      ? tradingSessionKey(confirming.time_utc ? Date.parse(confirming.time_utc) : Number.NaN)
      : null;
    const previousSession = requireDeviation && previous
      ? tradingSessionKey(previous.time_utc ? Date.parse(previous.time_utc) : Number.NaN)
      : null;
    if (requireDeviation && (!session || (previous && previousSession !== session))) {
      return {
        ...base,
        stage: "waiting",
        level: { ...cleared },
        confirmation,
        deviation: { left: false, session, missing: "session" },
        reason: `The newest ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc || "an unstated instant"} and the one before it cannot both be placed in one trading session (${SESSION_TIMEZONE}): the two closes that make a crossing have to be the same session's, so the rule leaves no limit at ${entry} until a crossing completes inside one session.`
      };
    }
    const leftEarlier = requireDeviation
      ? levelWasLeft({
        side,
        level: cleared.price,
        bars,
        beforeIndex: bars.length - 1,
        point,
        minBreakPoints: minBreak,
        sessionKey: session,
        symbol
      })
      : null;
    if (leftEarlier && !leftEarlier.left) {
      return {
        ...base,
        stage: "waiting",
        level: { ...cleared },
        confirmation,
        deviation: leftEarlier,
        reason: `The newest ${DEVIATION_TIMEFRAME} candle closed ${side === "long" ? "above" : "below"} ${entry} at ${roundPrice(
          confirming.close
        )}, but ${deviationWords({ side, symbol, level: entry, reading: leftEarlier })}`
      };
    }

    if (!geometry.ok && geometry.cause === "no-target") {
      return {
        ...base,
        stage: "waiting",
        level: { ...cleared },
        confirmation,
        reason: `${entry} is the last marked line on that side: no L2L line is marked ${side === "long" ? "above" : "below"} the level that was deviated, so there is no next line for the ${rMultiple}R target to sit at and the rule states no ticket.`
      };
    }

    if (!geometry.ok) {
      return {
        ...base,
        stage: "waiting",
        level: { ...cleared },
        confirmation,
        reason: `The next marked line at ${roundPrice(geometry.target_level.price)} is ${geometry.reward} from the level, so ${ratioWords(rMultiple)} puts the stop inside the level's own tick: the rule states no ticket rather than a stop the instrument's grid cannot express.`
      };
    }

    const { stop, target } = geometry;
    return {
      ...base,
      available: true,
      stage: "confirmed",
      level: { ...cleared },
      watch: null,
      confirmation,
      deviation: leftEarlier,
      plan: {
        side,
        entry,
        stop,
        target,
        target_level: geometry.target_level,
        risk: geometry.risk,
        reward: geometry.reward,
        r_multiple: rMultiple,
        risk_points: point ? Math.round(geometry.risk / point) : null,
        reward_points: point ? Math.round(geometry.reward / point) : null,
        // Where the ticket goes first: back to the level, which is why the entry is a limit rather than a
        // market order - the rule buys the retrace, not the breakout candle.
        entry_type: "limit"
      },
      reason: `${symbol || "The instrument"} closed ${side === "long" ? "above" : "below"} ${entry} on the newest ${DEVIATION_TIMEFRAME} candle, so the rule sits a limit at that line and aims the ${rMultiple}R target at the next marked line ${target}: the stop is ${fractionWords(rMultiple)} of that distance behind the entry, at ${stop}.`
    };
  }

  // The ticket for a trade the pair already has on, priced from the level that trade was triggered on rather
  // than from a fresh crossing. The user corrected this on 2026-10-05, in his own words: "It should have re-entered
  // at the same level it originally was triggered on until price crosses the next level. Until the next level as
  // crossed the trigger level is the main entry level and you re-enter on that level until either the direction
  // changes or TP is hit". So the entry is handed in, the target and the stop are `ticketGeometry`'s same
  // arithmetic on the same ladder - the next marked line past that level and a fifth of the distance behind it -
  // and no candle is asked for a crossing at all: the crossing that opened this trade has already happened, and
  // this is still that same trade.
  //
  // It answers the arithmetic and nothing else. Whether the trade is still the pair's own - the call it was left
  // for, and whether its target has been reached - is a question about the account and the account's history, and
  // it is decided where those are read.
  function reentryPlan(options = {}) {
    const symbol = String(options.symbol || "").trim() || null;
    const side = options.side === "long" || options.side === "short" ? options.side : null;
    const entry = positiveNumber(options.entry);
    const levels = gridLevels(options.levels, options.grid);
    const point = positiveNumber(options.point);
    const rMultiple = positiveNumber(options.rMultiple) || REWARD_R_MULTIPLE;
    const minBreak = positiveNumber(options.minBreakPoints) || 1;
    const base = {
      available: false,
      stage: "unavailable",
      symbol,
      side,
      direction: side === "long" ? "BULLISH" : side === "short" ? "BEARISH" : null,
      timeframe: DEVIATION_TIMEFRAME,
      grid: normaliseGrid(options.grid),
      r_multiple: rMultiple,
      level: entry === null ? null : { price: entry, role: "trade", label: `trade entry ${entry}` },
      watch: null,
      confirmation: null,
      plan: null,
      reason: ""
    };

    if (!side) {
      return {
        ...base,
        stage: "no-call",
        reason: `${symbol || "This pair"} carries a trade whose own side cannot be read, so the level it was triggered on states no ticket.`
      };
    }
    if (entry === null) {
      return {
        ...base,
        stage: "unavailable",
        reason: `The level ${symbol || "this pair"} was triggered on is not a price, so the entry it goes back to cannot be stated.`
      };
    }
    if (!levels.length) {
      return {
        ...base,
        stage: "no-levels",
        reason: `No L2L line is marked for ${symbol || "this pair"}, so the next marked line the ${rMultiple}R target sits on cannot be read for the trade at ${entry}.`
      };
    }

    const geometry = ticketGeometry({
      entry,
      side,
      levels,
      point,
      rMultiple,
      minBreak: point ? minBreak * point : 0
    });

    if (!geometry.ok && geometry.cause === "no-target") {
      return {
        ...base,
        stage: "waiting",
        reason: `${entry} is the last marked line on that side: no L2L line is marked ${side === "long" ? "above" : "below"} the level this trade was triggered on, so there is no next line for the ${rMultiple}R target to sit at and the trade states no ticket to put back.`
      };
    }
    if (!geometry.ok) {
      return {
        ...base,
        stage: "waiting",
        reason: `The next marked line at ${roundPrice(geometry.target_level.price)} is ${geometry.reward} from the level this trade was triggered on, so ${ratioWords(rMultiple)} puts the stop inside the level's own tick: the trade states no ticket to put back rather than a stop the instrument's grid cannot express.`
      };
    }

    return {
      ...base,
      available: true,
      stage: "confirmed",
      plan: {
        side,
        entry,
        stop: geometry.stop,
        target: geometry.target,
        target_level: geometry.target_level,
        risk: geometry.risk,
        reward: geometry.reward,
        r_multiple: rMultiple,
        risk_points: point ? Math.round(geometry.risk / point) : null,
        reward_points: point ? Math.round(geometry.reward / point) : null,
        // The same limit as any other ticket: the rule buys the retrace back to the line, so the entry is a
        // limit at the level the trade was triggered on rather than a market order at the price now.
        entry_type: "limit"
      },
      reason: `${symbol || "This pair"} is still in the trade it was triggered at ${entry}: the limit goes back to that same level, the ${rMultiple}R target stays on the next marked line ${geometry.target} and the stop ${fractionWords(rMultiple)} of that distance behind the entry, at ${geometry.stop}.`
    };
  }

  // Whether the level's whole three-leg sequence has *finished* - not whether the newest two closes are the leg
  // that crossed it. `--reentry-crossing` asks `crossedSince`, which arms a put-back only on the candle that comes
  // back across the line: two closes in a row beyond the level have crossed nothing, so a reclaim price walked up
  // to over three candles leaves that gate refusing a sequence that has in fact completed. The owner's ruling of
  // 2026-12-01 states the requirement differently, in his own words: "the full M5 leave-and-reclaim sequence must
  // be complete before entry, but its dip need not start after the previous exit". So the test here is the three
  // legs themselves, in order, inside one trading session - a close on the trade's own side of the line, a later
  // close at least a point beyond it, and a later close back beyond it again - and the instant the sequence
  // completed is the reclaim's own close. On 2026-11-30 this is the reading that refuses the 13:24Z fill, whose
  // newest close before it was the excursion itself, and states the 15:10Z and 18:01Z fills, whose reclaims had
  // both finished before their fills even though their dips had begun before the previous exits.
  //
  // `sinceMs` is the session's first candle rather than an exit: the caller states the window it wants, and the
  // legs are additionally tied to one session by `levelWasLeft`, so a sequence cannot be stitched across a market
  // close. The reclaim has to be the newest completed close, because the question is whether the sequence is
  // complete *now* - a reclaim that happened and then gave the level back is a level price is on the wrong side of,
  // and a limit there could not rest.
  function reclaimSequence({ side, level, bars, sinceMs, point, minBreakPoints, nowMs, symbol } = {}) {
    const chosen = side === "long" || side === "short" ? side : null;
    const price = toNumber(level);
    const named = typeof symbol === "string" && symbol ? symbol : null;
    const grid = positiveNumber(point);
    const margin = grid ? (positiveNumber(minBreakPoints) || 1) * grid : 0;
    const since = toNumber(sinceMs);
    const at = toNumber(nowMs);
    const rows = isFiniteNumber(at) ? closedBars(bars, at) : readBars(bars);
    const base = {
      crossed: false,
      side: chosen,
      level: isFiniteNumber(price) ? roundPrice(price) : null,
      since_utc: Number.isFinite(since) ? new Date(since).toISOString() : null,
      bar: null,
      close: null,
      previous_bar: null,
      previous_close: null,
      beyond_points: null,
      deviation: null,
      session: null,
      symbol: named,
      reason: ""
    };
    const sideWord = chosen === "long" ? "above" : "below";
    if (!chosen || !isFiniteNumber(price)) {
      return {
        ...base,
        reason: `The level ${level} ${chosen ? "or the side it was traded on" : "is not a price"} is not readable, so no sequence of closes at it can be stated.`
      };
    }
    if (!rows.length) {
      return {
        ...base,
        reason: `No completed ${DEVIATION_TIMEFRAME} candle is published for ${named || "this pair"}, so no close can be read as the reclaim that would complete the sequence at ${base.level}.`
      };
    }
    const reclaim = rows[rows.length - 1];
    const reclaimBar = { time_utc: reclaim.time_utc, close: roundPrice(reclaim.close) };
    const session = tradingSessionKey(reclaim.time_utc ? Date.parse(reclaim.time_utc) : Number.NaN);
    const closedAtMs = reclaim.time_utc ? Date.parse(reclaim.time_utc) + DEVIATION_BAR_MS : Number.NaN;
    const beyond = chosen === "long" ? reclaim.close - price : price - reclaim.close;
    if (Number.isFinite(since) && (!Number.isFinite(closedAtMs) || !(closedAtMs > since))) {
      return {
        ...base,
        bar: reclaimBar,
        close: reclaimBar.close,
        beyond_points: grid && beyond > 0 ? Math.round(beyond / grid) : null,
        session,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle at ${reclaim.time_utc} finished ${
          Number.isFinite(closedAtMs) ? `at ${new Date(closedAtMs).toISOString()}` : "at an instant that cannot be read"
        }, before the window this reading opens at ${base.since_utc}: no sequence has completed inside it, so ${base.level} is not put back.`
      };
    }
    if (!(beyond >= margin)) {
      return {
        ...base,
        bar: reclaimBar,
        close: reclaimBar.close,
        beyond_points: grid && beyond > 0 ? Math.round(beyond / grid) : null,
        session,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle at ${reclaim.time_utc} finished at ${roundPrice(
          reclaim.close
        )}, ${
          beyond > 0
            ? `${roundPrice(beyond)} ${sideWord} ${base.level}, short of the one point of the instrument's own grid a close has to clear`
            : `not ${sideWord} ${base.level}`
        }: the three legs end with a close back ${sideWord} the level, and that close has not happened yet, so the sequence at ${base.level} is not complete.`
      };
    }
    const leftEarlier = levelWasLeft({
      side: chosen,
      level: price,
      bars: rows,
      beforeIndex: rows.length - 1,
      point: grid,
      minBreakPoints,
      sessionKey: session,
      symbol: named
    });
    if (!leftEarlier.left) {
      return {
        ...base,
        bar: reclaimBar,
        close: reclaimBar.close,
        beyond_points: grid ? Math.round(beyond / grid) : null,
        deviation: leftEarlier,
        session,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle closed at ${roundPrice(reclaim.close)}, ${sideWord} ${base.level}: ${deviationWords({
          side: chosen,
          symbol: named,
          level: base.level,
          reading: leftEarlier
        })} The sequence at ${base.level} is therefore not complete, so the level is not put back on it.`
      };
    }
    return {
      ...base,
      crossed: true,
      bar: reclaimBar,
      close: reclaimBar.close,
      // The leg before the reclaim, which is the excursion the level was left by: a reader of a log line wants the
      // two closes that bracket the reclaim, and the held close travels in `deviation`.
      previous_bar: leftEarlier.excursion ? { time_utc: leftEarlier.excursion.time_utc, close: leftEarlier.excursion.close } : null,
      previous_close: leftEarlier.excursion ? leftEarlier.excursion.close : null,
      beyond_points: grid ? Math.round(beyond / grid) : null,
      deviation: leftEarlier,
      session,
      reason: `${symbol || "The instrument"} held ${base.level} at ${leftEarlier.bar?.time_utc}, left it at ${
        leftEarlier.excursion?.time_utc
      } and closed back ${sideWord} it at ${reclaim.time_utc} (${roundPrice(reclaim.close)}): the three legs are complete inside the ${
        session || "session"
      } session, so the level is put back and the ticket waits with a limit for the retrace.`
    };
  }

  // Whether a level has been crossed afresh since an instant: the reading a lane asks for when it will not put a
  // ticket back on a level no candle has re-crossed. The event is the fresh path's own, judged on the same two
  // candles: the one before the newest has to finish at or on the near side of the level, and the newest has to
  // finish beyond it by at least one point of the instrument's own grid. A level that two closes in a row have
  // finished beyond has crossed nothing, which the owner ruled on 2026-11-12 after the 14:01Z gold put-back of the
  // day before rested on a close that had already come back to the near side.
  //
  // Two things are the window's rather than the event's, and the owner stated both on 2026-11-12:
  //
  //   - the newest candle has to *close* after the instant the window opens - the exit that ended the previous
  //     attempt, or the seal of the call the level is being re-armed under, whichever is later - because a candle
  //     that was already running when the window opened cannot confirm a crossing that came before it ("the
  //     confirming candle must close after the exit");
  //   - both candles have to be in the snapshot. One of them missing is a wait, not a crossing: an absent candle
  //     is not a close on the near side of the level.
  //
  // It is the permanence ruling read whole. The levels are "still active after a stop is hit and re-armed when a
  // 5m candle deviates at them again" (2026-10-05), and on 2026-11-11 the user drew the consequence for the
  // second account: a ticket put back after an exit that no candle has re-crossed since is new exposure rather
  // than the same trade put back, so that lane asks this before it places one.
  //
  // A window that cannot be stated - no readable side, level or instant - reads nothing rather than everything,
  // so a caller is told it cannot place a crossing in time instead of being handed one.
  function crossedSince({ side, level, bars, sinceMs, point, minBreakPoints, nowMs, requireDeviation: requireDeviationOption, symbol } = {}) {
    const chosen = side === "long" || side === "short" ? side : null;
    // The crossing that re-arms a level is judged by the same signature as a fresh entry: the level has to have
    // been held on the trade's side and left before this candle closed back across it. A caller states `false` only
    // to read the older two-candle crossing for comparison; no lane trades that reading any more.
    const requireDeviation = requireDeviationOption !== false;
    const price = toNumber(level);
    const named = typeof symbol === "string" && symbol ? symbol : null;
    // `toNumber` rather than `Number`: a null instant is an instant a caller did not state, and `Number(null)`
    // is the epoch - a window that would silently start before every candle and call the level crossed.
    const since = toNumber(sinceMs);
    const grid = positiveNumber(point);
    const margin = grid ? (positiveNumber(minBreakPoints) || 1) * grid : 0;
    const readable = Number.isFinite(since);
    const base = {
      crossed: false,
      side: chosen,
      level: isFiniteNumber(price) ? roundPrice(price) : null,
      since_utc: readable ? new Date(since).toISOString() : null,
      bar: null,
      close: null,
      previous_bar: null,
      previous_close: null,
      beyond_points: null,
      // The legs the deviation rule is judged on, and the session and symbol they belong to, when a lane asks for
      // the rule: null otherwise, so a lane that does not ask sees the reading it has always seen.
      deviation: null,
      session: null,
      symbol: named,
      reason: ""
    };
    if (!chosen || !isFiniteNumber(price)) {
      return {
        ...base,
        reason: `The level ${level} ${chosen ? "or the side it was traded on" : "is not a price"} is not readable, so no crossing of it can be stated.`
      };
    }
    if (!readable) {
      return {
        ...base,
        reason: `The instant the previous attempt on ${base.level} ended is not a time, so no crossing since it can be stated and the level is not put back.`
      };
    }
    const at = toNumber(nowMs);
    const rows = isFiniteNumber(at) ? closedBars(bars, at) : readBars(bars);
    // The two newest *completed* candles and nothing else: the newer one is the confirming candle, and the one
    // before it is what makes that confirming close a crossing rather than a price that has simply been sitting
    // beyond the level. Either of them missing is a wait: an absent candle is not a close on the near side.
    const confirming = rows.length >= 2 ? rows[rows.length - 1] : null;
    const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
    if (!confirming || !previous) {
      return {
        ...base,
        reason: `Only ${rows.length} completed ${DEVIATION_TIMEFRAME} candle(s) are published, so the two newest consecutive closes ${base.level} would be judged on are not both here: the level waits for the next completed candle rather than being put back on a reading that is missing one.`
      };
    }
    const previousBar = { time_utc: previous.time_utc, close: roundPrice(previous.close) };
    const confirmingBar = { time_utc: confirming.time_utc, close: roundPrice(confirming.close) };
    // When the confirming candle finished. A close is the end of its own five minutes, so a candle that closed
    // before the window opened cannot confirm a crossing after it: the walk back to the level that the exit
    // interrupted is not a re-crossing of it.
    const closedAtMs = confirming.time_utc ? Date.parse(confirming.time_utc) + DEVIATION_BAR_MS : Number.NaN;
    if (!Number.isFinite(closedAtMs) || !(closedAtMs > since)) {
      return {
        ...base,
        bar: confirmingBar,
        close: confirmingBar.close,
        previous_bar: previousBar,
        previous_close: previousBar.close,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc} closed ${
          Number.isFinite(closedAtMs) ? `at ${new Date(closedAtMs).toISOString()}` : "at an instant that cannot be read"
        }, which is not after ${base.since_utc}: a candle that finished before the window opened cannot confirm a crossing that came after it, so the level has not been crossed afresh and is not put back.`
      };
    }
    const beyond = chosen === "long" ? confirming.close - price : price - confirming.close;
    const previousNearSide = chosen === "long" ? previous.close <= price : previous.close >= price;
    if (!previousNearSide) {
      const bothBeyond = beyond > 0;
      const sideWord = chosen === "long" ? "above" : "below";
      return {
        ...base,
        bar: confirmingBar,
        close: confirmingBar.close,
        previous_bar: previousBar,
        previous_close: previousBar.close,
        beyond: priceDelta(base.level, confirming.close, grid),
        beyond_points: grid && bothBeyond ? Math.round(beyond / grid) : null,
        reason: `The two newest completed ${DEVIATION_TIMEFRAME} candles do not cross ${base.level}: the one before the newest at ${previous.time_utc} finished at ${roundPrice(
          previous.close
        )}, already ${sideWord} the level, and the newest at ${confirming.time_utc} finished at ${roundPrice(
          confirming.close
        )}, ${bothBeyond ? `also ${sideWord} it` : "back on the near side of it"} - nothing was crossed at the level, and it has not been crossed afresh since ${base.since_utc}.`
      };
    }
    if (!(beyond > 0) || beyond < margin) {
      return {
        ...base,
        bar: confirmingBar,
        close: confirmingBar.close,
        previous_bar: previousBar,
        previous_close: previousBar.close,
        beyond_points: grid && beyond > 0 ? Math.round(beyond / grid) : null,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc} finished at ${roundPrice(
          confirming.close
        )}, ${
          beyond > 0
            ? `${roundPrice(beyond)} past ${base.level}, short of the one point of the instrument's own grid a cross has to clear`
            : `not ${chosen === "long" ? "above" : "below"} ${base.level}`
        }: the level has not been crossed afresh since ${base.since_utc} and is not put back.`
      };
    }
    // The owner's requirement of 2026-11-13, when the lane asks for it: the crossing has to be a *reclaim*, so the
    // level must already have been held on the trade's side and left on the far side earlier in the published
    // bars - not necessarily inside the window, because the departure from the level is what the previous attempt
    // was, and the window only says which crossing re-arms it. All three legs have to be this candle's own session
    // and this pair's own closes, so a leg from before the session opened or from another symbol refuses the
    // reading instead of confirming it.
    const sideWord = chosen === "long" ? "above" : "below";
    const session = requireDeviation === true
      ? tradingSessionKey(confirming.time_utc ? Date.parse(confirming.time_utc) : Number.NaN)
      : null;
    const previousSession = requireDeviation === true
      ? tradingSessionKey(previous.time_utc ? Date.parse(previous.time_utc) : Number.NaN)
      : null;
    if (requireDeviation === true && (!session || previousSession !== session)) {
      return {
        ...base,
        bar: confirmingBar,
        close: confirmingBar.close,
        previous_bar: previousBar,
        previous_close: previousBar.close,
        beyond: priceDelta(base.level, confirming.close, grid),
        beyond_points: grid ? Math.round(beyond / grid) : null,
        deviation: { left: false, session, missing: "session" },
        session,
        reason: `The two newest completed ${DEVIATION_TIMEFRAME} candles at ${previous.time_utc} and ${confirming.time_utc} cannot both be placed in one trading session (${SESSION_TIMEZONE}): a crossing is one session's two closes, so ${base.level} is not put back on them.`
      };
    }
    const leftEarlier = requireDeviation === true
      ? levelWasLeft({
        side: chosen,
        level: price,
        bars,
        beforeIndex: rows.length - 1,
        point: grid,
        minBreakPoints,
        sessionKey: session,
        symbol: named
      })
      : null;
    if (leftEarlier && !leftEarlier.left) {
      return {
        ...base,
        bar: confirmingBar,
        close: confirmingBar.close,
        previous_bar: previousBar,
        previous_close: previousBar.close,
        beyond: priceDelta(base.level, confirming.close, grid),
        beyond_points: grid ? Math.round(beyond / grid) : null,
        deviation: leftEarlier,
        session,
        reason: `The newest completed ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc} finished ${roundPrice(
          confirming.close
        )} ${sideWord} ${base.level} after the one before it finished on the near side, but ${deviationWords({
          side: chosen,
          symbol: named,
          level: base.level,
          reading: leftEarlier
        })}, so the level is not put back on it.`
      };
    }
    return {
      ...base,
      crossed: true,
      bar: confirmingBar,
      close: confirmingBar.close,
      previous_bar: previousBar,
      previous_close: previousBar.close,
      beyond: priceDelta(base.level, confirming.close, grid),
      beyond_points: grid ? Math.round(beyond / grid) : null,
      deviation: leftEarlier,
      session,
      symbol: named,
      reason: `The ${DEVIATION_TIMEFRAME} candle at ${confirming.time_utc} finished ${
        chosen === "long" ? "above" : "below"
      } ${base.level} at ${roundPrice(confirming.close)}, ${roundPrice(beyond)} past it, after the candle before it at ${
        previous.time_utc
      } finished at ${roundPrice(previous.close)} on the near side: the level has been crossed afresh since ${base.since_utc}.`
    };
  }

  // The magic number every ticket this lane places carries: `ORDER_MAGIC` in
  // scripts/run-live-trading-trader.js and `MAGIC` in tools/mt5-bridge/live-trading-order.py, held to the
  // same number by the tests. A pending order or an open position carrying it is a trade this lane is in;
  // a row carrying anything else was placed by another path, and is not read here as this lane's trade.
  const LANE_MAGIC = 20261004;
  // The second account's own ownership number. A magic is not an identity check - it says which path placed a
  // ticket, not which account the terminal is logged into - so the second lane has both: this number for
  // ownership, and `--expect-identity` in the order tool for the account itself.
  const HALF_LANE_MAGIC = 20261005;

  // The instant a holding was placed on, as an epoch, so one pair's rows can be ordered newest-last
  // whichever of the two shapes they came from: an order carries `placed`, a position `opened`.
  function holdingStampMs(holding) {
    const value = holding?.placed?.time_utc ?? holding?.opened?.time_utc ?? holding?.placed ?? holding?.opened;
    const parsed = typeof value === "string" ? Date.parse(value) : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // The account's own trades, one per pair: every pending order and open position the feed publishes that
  // carries this lane's magic, reduced to the fields a reading is about - which ticket, which side, the
  // level it sits at or was filled at, and the stop and the target it carries. Rows of another magic are
  // dropped rather than shown as this lane's, and a row with no readable level is dropped whole: a ticket
  // whose price cannot be read states no level to trade back to.
  function laneHoldings(input = {}) {
    const magic = positiveNumber(input.magic) ?? LANE_MAGIC;
    const rows = [];
    const collect = (source, kind) => {
      (Array.isArray(source) ? source : []).forEach(row => {
        if (!row || typeof row !== "object") return;
        if (Number(row.magic) !== magic) return;
        const entry = positiveNumber(row.price_open);
        if (!entry) return;
        rows.push({
          symbol: typeof row.symbol === "string" ? row.symbol : null,
          dashboard_asset: typeof row.dashboard_asset === "string" ? row.dashboard_asset : null,
          ticket: toNumber(row.ticket),
          kind,
          side: row.side ?? null,
          type: typeof row.type === "string" ? row.type : null,
          entry,
          stop: positiveNumber(row.stop_loss),
          target: positiveNumber(row.take_profit),
          volume: positiveNumber(row.volume),
          comment: typeof row.comment === "string" ? row.comment : "",
          magic: Number(row.magic),
          placed: row.placed ?? row.opened ?? null,
          stamp: holdingStampMs(row)
        });
      });
    };
    // A position and a leftover order can both exist on one pair after a fill; the newest row is the trade.
    collect(input.positions, "position");
    collect(input.orders, "order");
    const newest = new Map();
    rows.forEach(row => {
      if (!row.symbol) return;
      const seen = newest.get(row.symbol);
      const better = !seen
        || (row.stamp ?? -1) > (seen.stamp ?? -1)
        || ((row.stamp ?? -1) === (seen.stamp ?? -1) && row.ticket > seen.ticket);
      if (better) newest.set(row.symbol, row);
    });
    return [...newest.values()].sort((a, b) => a.ticket - b.ticket);
  }

  // The price a holding's own level, stop and target are compared on: the instrument's own precision,
  // because the terminal stores the level it was sent rounded to the symbol's digits while the arithmetic
  // here is stated to six. A ticket that agrees to the grid it was sent on is the rule's ticket; one that
  // disagrees is stated as what the account carries rather than quietly read as the rule's.
  function decimalsFor(point) {
    const numeric = positiveNumber(point);
    if (!numeric) return 6;
    return Math.max(0, Math.min(8, Math.round(-Math.log10(numeric))));
  }

  function sameToGrid(value, expected, decimals) {
    if (!isFiniteNumber(value) || !isFiniteNumber(expected)) return null;
    return Number(value.toFixed(decimals)) === Number(expected.toFixed(decimals));
  }

  // The reading for a pair this lane already has a trade on - the correction the user made on 2026-10-05,
  // stated on the page: the trade's own level is the entry until the call for the asset changes or the
  // target is taken, not a fresh crossing somewhere else on the ladder. The ticket is priced by the same
  // `reentryPlan` arithmetic the loop places from - the next marked line past that level and a fifth of
  // that distance behind it - and the account's own copy of the ticket is stated beside it, compared at the
  // instrument's own precision, so a reader can see whether what is working is what the rule reads.
  //
  // It decides nothing: whether the trade is still the pair's own is the loop's, decided where the account
  // and its history are read. This states what the published artifacts say about a ticket already there.
  function holdingPlan(options = {}) {
    const symbol = String(options.symbol || "").trim() || null;
    const holding = options.holding && typeof options.holding === "object" ? options.holding : null;
    const kind = holding?.kind === "position" ? "position" : "order";
    const side = holding?.side === "long" || holding?.side === "buy"
      ? "long"
      : holding?.side === "short" || holding?.side === "sell" ? "short" : null;
    const entry = positiveNumber(holding?.entry ?? holding?.price_open);
    // The ladder is handed on ungridded: `reentryPlan` is the one place that turns the marked ladder into the
    // grid this lane trades, so a midpoint cannot be inserted between two midpoints here.
    const levels = Array.isArray(options.levels) ? options.levels : [];
    const point = positiveNumber(options.point);
    const rMultiple = positiveNumber(options.rMultiple) || REWARD_R_MULTIPLE;
    const minBreak = positiveNumber(options.minBreakPoints) || 1;
    const ticket = toNumber(holding?.ticket);
    const ownStop = positiveNumber(holding?.stop);
    const ownTarget = positiveNumber(holding?.target);
    const base = {
      available: true,
      stage: "in-trade",
      symbol,
      side,
      direction: side === "long" ? "BULLISH" : side === "short" ? "BEARISH" : null,
      timeframe: DEVIATION_TIMEFRAME,
      grid: normaliseGrid(options.grid),
      r_multiple: rMultiple,
      level: entry === null ? null : { price: entry, role: "trade", label: `trade entry ${entry}` },
      watch: null,
      confirmation: null,
      plan: null,
      holding: null,
      reason: ""
    };
    if (!holding || entry === null) {
      return {
        ...base,
        available: false,
        stage: "unavailable",
        reason: `${symbol || "This pair"} has no readable ticket on the account, so no trade's own level can be stated.`
      };
    }

    // The newest closed five-minute bar, stated beside the trade rather than as a crossing: the crossing
    // that opened this trade has already happened, and what the bar says now is the market it is in. It is
    // also what the panel's "newest closed M5" column reads, so the row is not blank where the trade is on.
    const bars = isFiniteNumber(Number(options.nowMs))
      ? closedBars(options.bars, Number(options.nowMs))
      : readBars(options.bars);
    const newest = bars.length ? bars[bars.length - 1] : null;
    const confirmation = newest ? { time_utc: newest.time_utc, close: roundPrice(newest.close), beyond: null } : null;
    const placed = holding?.placed ?? holding?.opened ?? null;
    const accountRow = (stopMatches, targetMatches) => ({
      ticket,
      kind,
      entry,
      stop: ownStop,
      target: ownTarget,
      placed,
      magic: Number.isFinite(Number(holding?.magic)) ? Number(holding.magic) : null,
      comment: typeof holding?.comment === "string" ? holding.comment : "",
      type: typeof holding?.type === "string" ? holding.type : null,
      volume: positiveNumber(holding?.volume),
      stop_matches: stopMatches,
      target_matches: targetMatches
    });
    const placedText = placed?.time_utc ? ` placed ${String(placed.time_utc)}` : "";
    const ticketText = `${Number.isFinite(ticket) ? `ticket ${ticket}` : "ticket unstated"}, ${
      kind === "position"
        ? "filled position"
        : `working ${String(holding?.type || "pending order").replace(/^ORDER_TYPE_/, "").toLowerCase().replace(/_/g, " ")}`
    }`;
    const ownLevels = ownStop === null && ownTarget === null
      ? " The account's own copy of it carries no stop and no target."
      : ` The account's own copy of it carries stop ${ownStop === null ? "unstated" : ownStop} and target ${ownTarget === null ? "unstated" : ownTarget}.`;
    const endings = `${symbol || "This pair"} stays in the trade it was triggered on at ${entry}${placedText} (${ticketText}): ${
      kind === "position" ? "the position it was filled into sits there" : "the limit still sits at that level"
    }, and that level is its entry until the call for ${holding?.dashboard_asset || symbol || "the asset"} changes or the target is taken - not a fresh crossing elsewhere on the ladder.`;

    if (!side) {
      return {
        ...base,
        confirmation,
        holding: accountRow(null, null),
        reason: `${endings} The side the ticket faces cannot be read from the feed, so no ticket arithmetic is stated with it.${ownLevels}`
      };
    }

    const inner = reentryPlan({ symbol, side, entry, levels, point, rMultiple, grid: options.grid, minBreakPoints: minBreak });
    const plan = inner?.plan || null;
    if (!plan) {
      return {
        ...base,
        confirmation,
        holding: accountRow(null, null),
        reason: `${endings} The ladder states no ticket back at that level: ${inner?.reason || "no next marked line is readable"}.${ownLevels}`
      };
    }

    const decimals = decimalsFor(point);
    const stopMatches = sameToGrid(ownStop, plan.stop, decimals);
    const targetMatches = sameToGrid(ownTarget, plan.target, decimals);
    const agreement = stopMatches === true && targetMatches === true
      ? ` The account's own copy agrees with that arithmetic at the instrument's own precision: stop ${plan.stop} and target ${plan.target}.`
      : ` The account's own copy carries stop ${ownStop === null ? "unstated" : ownStop} and target ${ownTarget === null ? "unstated" : ownTarget} against that arithmetic, which reads ${plan.stop} and ${plan.target}.`;
    return {
      ...base,
      level: { price: plan.entry, role: "trade", label: `trade entry ${plan.entry}` },
      watch: plan.target_level
        ? { level: { ...plan.target_level }, distance: { price: plan.reward, points: plan.reward_points } }
        : null,
      confirmation,
      plan,
      holding: accountRow(stopMatches, targetMatches),
      reason: `${endings} The next marked line past it is ${plan.target}, held as ${plan.reward} (${
        plan.reward_points
      } points) away, and the stop is ${fractionWords(rMultiple)} of that distance behind the entry, at ${plan.stop} - the same arithmetic the loop itself places from, so the ticket is a limit back at ${plan.entry}.${agreement}`
    };
  }

  // One reading per instrument, in the order the caller gives them, so the dashboard can state every pair's
  // stage rather than only the pair on screen. `calls` is keyed by the dashboard's asset code (EUR, GOLD,
  // NQ, BTC), which is the same code the marked file and the feed both carry. An instant handed in as
  // `nowMs` is handed straight through to every reading, so a caller that knows the clock gets one answer
  // to "has this five-minute bar closed yet" for all four pairs rather than one answer per pair.
  // One instrument's blind reading. The lane watches two original lines and nothing else, either line may produce
  // either side, and the first deviation that qualifies decides the direction - no Layer 1 call is read anywhere
  // in it. The four probes are `buildPlan`'s own arithmetic restricted to one watched line each, so the entry, the
  // target and the stop are the arithmetic the two live lanes place from rather than a second reading of the rule.
  // The target is the next original L2L in the trade's direction, which for a reclaim of the nearer line is the
  // other watched line and for the far line is the line past it.
  //
  // Two probes can only confirm together in one direction, when a single close cleared both watched lines: the
  // nearer line wins, because it is the last line price came back through, the same tie-break the live lanes read.
  // A close cannot confirm both directions at once - a long needs the candle before it at or below a line and a
  // short needs it at or above one - so a direction is never settled from a draw.
  function blindPlan(options = {}) {
    const symbol = String(options.symbol || "").trim() || null;
    const levels = readLevels(options.levels);
    const bars = isFiniteNumber(Number(options.nowMs))
      ? closedBars(options.bars, Number(options.nowMs))
      : readBars(options.bars);
    const point = positiveNumber(options.point);
    const rMultiple = positiveNumber(options.rMultiple) || REWARD_R_MULTIPLE;
    const newest = bars.length ? bars[bars.length - 1] : null;
    // The pair is state on this lane and is handed in rather than selected here: a run that re-selected on every
    // tick would move its own rungs under a working limit. A caller with no pair yet is handed the selection the
    // newest close would make, so its first read states the pair it is about to keep.
    const stored = options.pair && typeof options.pair === "object" ? options.pair : null;
    const storedLower = stored ? toNumber(stored.lower?.price ?? stored.lower) : Number.NaN;
    const storedUpper = stored ? toNumber(stored.upper?.price ?? stored.upper) : Number.NaN;
    const pair = isFiniteNumber(storedLower) || isFiniteNumber(storedUpper)
      ? {
        price: toNumber(stored.price),
        lower: isFiniteNumber(storedLower)
          ? { ...(stored.lower && typeof stored.lower === "object" ? stored.lower : {}), price: storedLower }
          : null,
        upper: isFiniteNumber(storedUpper)
          ? { ...(stored.upper && typeof stored.upper === "object" ? stored.upper : {}), price: storedUpper }
          : null
      }
      : watchPair({ levels, price: newest?.close });
    const base = {
      available: false,
      stage: "unavailable",
      symbol,
      side: null,
      direction: null,
      timeframe: DEVIATION_TIMEFRAME,
      grid: "full",
      r_multiple: rMultiple,
      level: null,
      watch: null,
      confirmation: null,
      deviation: null,
      ladder: ladderCoverage(levels, newest ? newest.close : null),
      plan: null,
      pair: pair || null,
      probes: [],
      blind: true,
      reason: ""
    };
    if (options.position) {
      return {
        ...base,
        stage: "blocked",
        reason: `${symbol || "This pair"} already holds an open position, and the rule keeps one trade at a time on a pair.`
      };
    }
    if (levels.length < 2) {
      return {
        ...base,
        stage: "no-levels",
        reason: `${symbol || "This pair"} carries fewer than two original L2L lines, and this lane watches the nearest one above price and the nearest one below it: there is no pair to watch.`
      };
    }
    if (bars.length < MIN_BARS) {
      return {
        ...base,
        stage: "unavailable",
        reason: `Fewer than ${MIN_BARS} ${DEVIATION_TIMEFRAME} bars are published for this pair, so no close can be judged.`
      };
    }
    if (!pair || (!pair.lower && !pair.upper)) {
      return {
        ...base,
        stage: "no-levels",
        reason: `No original L2L line stands on either side of the newest close at ${roundPrice(newest.close)} for ${symbol || "this pair"}, so there is no pair to watch.`
      };
    }


    const rungs = [pair.lower, pair.upper].filter(Boolean);
    const probes = [];
    rungs.forEach(rung => {
      ["BULLISH", "BEARISH"].forEach(direction => {
        probes.push(buildPlan({
          symbol,
          direction,
          levels,
          bars,
          point,
          rMultiple,
          nowMs: options.nowMs,
          minBreakPoints: options.minBreakPoints,
          // This lane always asks for the three-leg deviation: it is the rule it was approved to trade, and a
          // caller cannot switch it off by omission. `sessionExpiry` is the lane's separate close policy: a blind
          // reading does not carry across the day boundary it was made in, and a caller has to say otherwise.
          requireDeviation: options.requireDeviation !== false,
          sessionExpiry: options.sessionExpiry !== false,
          // And only the watched line may produce the ticket; every other line is read for the target.
          watch: [rung.price]
        }));
      });
    });

    const confirmed = probes
      .filter(probe => probe.stage === "confirmed")
      .sort((a, b) => Math.abs(a.confirmation?.close - a.plan.entry) - Math.abs(b.confirmation?.close - b.plan.entry));
    const pairWords = ` The pair in force is ${pair.lower ? pair.lower.price : "no lower line"} below and ${
      pair.upper ? pair.upper.price : "no upper line"
    } above the price it was selected at${isFiniteNumber(pair.price) ? ` (${pair.price})` : ""}.`;
    if (confirmed.length) {
      const winner = confirmed[0];
      return {
        ...winner,
        // The confirmed branch spreads `buildPlan`'s own reading, which knows nothing of this lane: the flag is
        // restated here so every consumer can tell a blind row from a called one.
        blind: true,
        pair,
        probes: probes.map(probeSummary),
        reason: `${winner.reason} No Layer 1 call was read: on this lane the first qualifying deviation on the pair sets the direction.${pairWords}`
      };
    }

    // Nothing confirmed: the row still states what each of the four sides was waiting for, so a reader can tell a
    // pair that has not been left yet from one that has been left and not yet reclaimed. The probe that got furthest
    // is the one quoted - a probe that crossed a line and was refused on a leg says more than one that never crossed.
    const refusedLeg = probes.find(probe => probe.stage === "waiting" && probe.deviation);
    const waiting = refusedLeg || probes.find(probe => probe.stage === "waiting") || probes[0] || null;
    const refused = probes
      .filter(probe => probe.stage !== "waiting")
      .map(probe => `a ${probe.side} entry at ${probe.level?.price ?? "an unstated line"} is ${probe.stage}`);
    return {
      ...base,
      stage: waiting?.stage === "waiting" ? "waiting" : (waiting?.stage || "waiting"),
      watch: waiting?.watch ?? null,
      confirmation: waiting?.confirmation
        ?? (newest ? { time_utc: newest.time_utc, close: roundPrice(newest.close), beyond: null } : null),
      probes: probes.map(probeSummary),
      reason: refusedLeg
        ? `${refusedLeg.reason}${pairWords}`
        : `Watching ${rungs.map(rung => rung.price).join(" and ")} on ${symbol || "this pair"}: the newest closed ${
          DEVIATION_TIMEFRAME
        } candle at ${newest ? roundPrice(newest.close) : "an unstated close"} has not completed a reclaim of either watched line, so no side is set.${
          refused.length ? ` ${refused.join("; ")}.` : ""
        }${pairWords}`
    };
  }

  // Every pair the blind lane reads, in one pass: a pair carrying a working ticket is stated as the trade it is in
  // - the same `holdingPlan` the live lanes read - and every other pair is read for a fresh deviation against the
  // pair it is watching.
  function blindReadings(input = {}) {
    const instruments = Array.isArray(input.instruments) ? input.instruments : [];
    const positions = Array.isArray(input.positions) ? input.positions : [];
    const holdings = Array.isArray(input.holdings) ? input.holdings : [];
    const pairs = input.pairs && typeof input.pairs === "object" ? input.pairs : {};
    return instruments.map(instrument => {
      const symbol = String(instrument?.symbol || "").trim() || null;
      const holding = holdings.find(row => row?.symbol && row.symbol === symbol) || null;
      if (holding) {
        return {
          ...holdingPlan({
            symbol,
            holding,
            levels: instrument?.levels,
            bars: instrument?.m5?.bars,
            point: instrument?.point,
            nowMs: input.nowMs,
            rMultiple: input.rMultiple,
            grid: "full",
            minBreakPoints: input.minBreakPoints
          }),
          blind: true,
          pair: pairs[symbol] || null
        };
      }
      return blindPlan({
        symbol,
        levels: instrument?.levels,
        bars: instrument?.m5?.bars,
        point: instrument?.point,
        nowMs: input.nowMs,
        rMultiple: input.rMultiple,
        minBreakPoints: input.minBreakPoints,
        position: positions.find(position => position?.symbol === symbol) || null,
        pair: pairs[symbol] || null
      });
    });
  }


  function strategyReadings(input = {}) {
    const instruments = Array.isArray(input.instruments) ? input.instruments : [];
    const positions = Array.isArray(input.positions) ? input.positions : [];
    // The account's own tickets for this lane, already reduced to one row per pair: a pair carrying one is
    // read as the trade it is in rather than as a fresh crossing, which is the reading the user corrected.
    const holdings = Array.isArray(input.holdings) ? input.holdings : [];
    const calls = input.calls && typeof input.calls === "object" ? input.calls : {};
    return instruments.map(instrument => {
      const holding = holdings.find(row => row?.symbol && row.symbol === instrument?.symbol) || null;
      if (holding) {
        return holdingPlan({
          symbol: instrument?.symbol,
          holding,
          levels: instrument?.levels,
          bars: instrument?.m5?.bars,
          point: instrument?.point,
          nowMs: input.nowMs,
          rMultiple: input.rMultiple,
          grid: input.grid,
          minBreakPoints: input.minBreakPoints
        });
      }
      return buildPlan({
        symbol: instrument?.symbol,
        direction: calls[instrument?.dashboard_asset],
        levels: instrument?.levels,
        bars: instrument?.m5?.bars,
        point: instrument?.point,
        nowMs: input.nowMs,
        position: positions.find(position => position?.symbol === instrument?.symbol) || null,
        rMultiple: input.rMultiple,
        grid: input.grid,
        minBreakPoints: input.minBreakPoints,
        // The three-leg signature is this rule's entry, on every lane: a caller cannot switch it off by omission.
        requireDeviation: input.requireDeviation !== false,
        // And whether the reading expires with its session is the lane's own closer policy, stated separately so
        // one can be decided without the other.
        sessionExpiry: input.sessionExpiry === true
      });
    });
  }

  // How many of the readings carry a ticket, how many are live readings rather than refusals, and how many
  // pairs are already in a trade of this lane's: the numbers the section states above the list.
  function strategySummary(readings) {
    const rows = Array.isArray(readings) ? readings : [];
    return {
      instruments: rows.length,
      confirmed: rows.filter(row => row.stage === "confirmed").length,
      waiting: rows.filter(row => row.stage === "waiting").length,
      inTrade: rows.filter(row => row.stage === "in-trade").length,
      blocked: rows.filter(row => row.stage === "blocked").length,
      noCall: rows.filter(row => row.stage === "no-call").length,
      noLevels: rows.filter(row => row.stage === "no-levels").length,
      unavailable: rows.filter(row => row.stage === "unavailable").length
    };
  }

  // The three prices a ticket is drawn from, in the order a chart stacks them, so the page draws the lines
  // without working any of them out itself. A pair already in a trade carries a ticket too - the trade's
  // own level and the stop and target that follow from it - and it is drawn the same way, with the entry
  // labelled as the trade's own rather than as a fresh L2L crossing.
  function planMarkerPrices(plan) {
    if (!plan || !plan.plan) return [];
    if (plan.stage !== "confirmed" && plan.stage !== "in-trade") return [];
    const ticket = plan.plan;
    const own = plan.stage === "in-trade";
    return [
      { key: "entry", price: ticket.entry, label: own ? `trade entry ${ticket.entry}` : `limit at L2L ${ticket.entry}` },
      { key: "stop", price: ticket.stop, label: `stop ${ticket.stop}` },
      { key: "target", price: ticket.target, label: `${ticket.r_multiple}R target ${ticket.target}` }
    ];
  }

  return {
    DEVIATION_TIMEFRAME,
    REWARD_R_MULTIPLE,
    HALF_LANE_R_MULTIPLE,
    MIN_BARS,
    MIN_LEVELS_PER_SIDE,
    LANE_MAGIC,
    HALF_LANE_MAGIC,
    BLIND_MAGIC,
    GRIDS,
    STAGES,
    SIDES,
    normaliseDirection,
    sideForDirection,
    normaliseGrid,
    readLevels,
    ladderCoverage,
    halfGrid,
    gridLevels,
    fractionWords,
    ratioWords,
    readBars,
    closedBars,
    nearestBelow,
    nearestAbove,
    levelWasLeft,
    deviationWords,
    tradingSessionKey,
    sessionStartMs,
    sessionEndMs,
    sessionWindow,
    SESSION_TIMEZONE,
    SESSION_START_HOUR,
    SESSION_BASIS,
    watchPair,
    pairStanding,
    blindPlan,
    blindReadings,
    buildPlan,
    reentryPlan,
    reclaimSequence,
    crossedSince,
    laneHoldings,
    holdingPlan,
    strategyReadings,
    strategySummary,
    planMarkerPrices
  };
});


