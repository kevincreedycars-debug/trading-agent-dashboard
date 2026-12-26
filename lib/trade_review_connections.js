// The connections behind the daily trade review: whether each account's terminal was connected, and whether the record
// was being published at all, over the reporting period.
//
// The review is built from what the accounts published, so a stretch in which nothing was published is a stretch the
// review cannot speak for - and a reader of a quiet day has no way to tell a quiet account from an unread one. This file
// decides which stretches are a connection failure and which are not, from two kinds of evidence and nothing else:
//
//   * what the published snapshots themselves say - `terminal.connected` for a lane, `connection.connected` and the
//     copier's own heartbeat for the cTrader relay - read out of the publisher's own commit history, one sample per
//     published commit (`scripts/recover-connection-history.js` writes them; nothing here reads a file);
//   * whether the account's own record holds a trade inside a stretch. A terminal that filled and closed a position was
//     connected, whatever the publication did, so a publication gap with a trade inside it is the publisher falling
//     behind and never a disconnection of the account. That distinction is the whole reason this is not a "no data" alarm.
//
// Three verdicts are deliberately not alerts. A deliberate kill switch is an owner's decision and not a failure. A
// publication gap the copier's own `last_success_utc` shows it polled straight through is the dashboard falling behind.
// And a stretch the account's own record traded through is, by that fact alone, not a connection failure.
//
// Nothing here writes a word of prose or formats a time: an episode states instants and counts, and the page and the mail
// set the sentence from it, so the two documents cannot describe one outage in two different ways.
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
// A lane publishes on the publisher's own cadence - twenty minutes on the measured archive - and a missed cycle is not an
// outage. The tolerance is 2.5 cadences with a 45-minute floor: two missed publishes in a row with nothing in between.
const LANE_TOLERANCE_FLOOR_MS = 45 * MINUTE_MS;
const CADENCE_FACTOR = 2.5;
// The copier's own definition of a stale heartbeat, used when the document does not state one.
const RELAY_STALE_FALLBACK_SECONDS = 1500;
const RELAY_TOLERANCE_FLOOR_MS = 25 * MINUTE_MS;

// What each kind of episode is called, and whether it raises the banner. `data_outdated` and `paused` are stated in the
// case JSON as what they are - a fact about the publication, a decision by the owner - and never as a connection alert.
const KIND_LABEL = {
  disconnected: "terminal not connected",
  record_dark: "no published read",
  relay_disconnected: "destination read did not connect",
  relay_poll_failed: "the copier's poll reported an error",
  relay_stalled: "the copier stopped polling",
  data_outdated: "publication lag, not a disconnection",
  paused: "the copier's kill switch was present"
};
const ALERT_KINDS = ["disconnected", "record_dark", "relay_disconnected", "relay_poll_failed", "relay_stalled"];

function isAlertKind(kind) {
  return ALERT_KINDS.includes(kind);
}

function iso(ms) {
  return Number.isFinite(Number(ms)) ? new Date(Number(ms)).toISOString() : null;
}

function hoursOf(ms) {
  return Number.isFinite(Number(ms)) ? Math.round((Number(ms) / HOUR_MS) * 100) / 100 : null;
}

// The cadence the samples themselves were published on: the median gap between consecutive reads, which one late
// publish or one skipped cycle cannot move. A median rather than a mean, because the mean of a cadence with a two-hour
// hole in it is a number no sample was published on.
function medianCadenceMs(samples) {
  const times = (Array.isArray(samples) ? samples : [])
    .map(sample => Date.parse(sample?.read_at_utc || sample?.generated_at_utc || ""))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const gaps = [];
  for (let index = 1; index < times.length; index += 1) gaps.push(times[index] - times[index - 1]);
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  return gaps.length % 2 ? gaps[middle] : Math.round((gaps[middle - 1] + gaps[middle]) / 2);
}

// How long a stretch with no published read may run before it is a statement rather than a cadence. A lane is judged on
// its own measured cadence; the relay on the copier's own `stale_after_seconds`, because the copier polls every minute and
// the document says for itself how long a silence is stale.
function toleranceMsOf({ accountKind, cadenceMs, staleAfterSeconds }) {
  const stated = Number(staleAfterSeconds) > 0 ? Number(staleAfterSeconds) * 1000 : RELAY_STALE_FALLBACK_SECONDS * 1000;
  if (accountKind === "relay") return Math.max(stated, RELAY_TOLERANCE_FLOOR_MS);
  const floor = Math.max(LANE_TOLERANCE_FLOOR_MS, Number(staleAfterSeconds) > 0 ? Number(staleAfterSeconds) * 1000 : 0);
  return Number(cadenceMs) > 0 ? Math.max(Math.round(Number(cadenceMs) * CADENCE_FACTOR), floor) : floor;
}

// Whether the account's own record shows the terminal doing something inside a stretch: a fill or a close at an instant
// inside it. That instant is proof the terminal was connected then, so a stretch it falls in is the publisher falling
// behind and not the account being disconnected. A position merely held through the stretch proves nothing of the kind -
// it was filled before the stretch and a close after it has not happened yet - so its life is deliberately not an
// interval here, and a long-held position cannot mask a dark stretch.
function tradedThrough(tradeInstants, fromMs, toMs) {
  return (Array.isArray(tradeInstants) ? tradeInstants : []).some(instant => {
    const ms = Number(instant);
    return Number.isFinite(ms) && ms >= fromMs && ms <= toMs;
  });
}

// The episodes the samples prove, over the walk's own window - which begins before the period, so a stretch that
// straddles the period's first instant keeps the start it really had.
//
// `samples`: `{ read_at_utc, connected, heartbeat_state?, last_success_utc? }`, one per published commit. `tradeInstants`:
// every fill and close instant the account's own record holds over the walk. `walkUntilMs` is the instant the walk
// was bounded by - the newest instant a read could have been published at - and is what makes a record that went dark and
// stayed dark a statement rather than the simple absence of a later sample.
function episodesOf({ samples, accountKind, cadenceMs, staleAfterSeconds, tradeInstants = [], walkUntilMs }) {
  const rows = (Array.isArray(samples) ? samples : [])
    .map(sample => ({ ...sample, ms: Date.parse(sample?.read_at_utc || sample?.generated_at_utc || "") }))
    .filter(row => Number.isFinite(row.ms))
    .sort((a, b) => a.ms - b.ms);
  const toleranceMs = toleranceMsOf({ accountKind, cadenceMs, staleAfterSeconds });
  const episodes = [];
  if (rows.length < 2) return { episodes, tolerance_ms: toleranceMs, reads: rows.length };
  const downKind = accountKind === "relay" ? "relay_disconnected" : "disconnected";

  // Pass one: the reads that state the connection themselves. A disconnection begins somewhere between the last read
  // that said connected and the first that said it was not, so the episode is stated from the last good read - the
  // newest instant the account is *proved* to have been connected - to the first read that says it is back. Both bounds
  // are therefore true statements about the record rather than an interpolation between them.
  let open = null;
  let pollFailed = null;
  for (let index = 1; index < rows.length; index += 1) {
    const prev = rows[index - 1];
    const cur = rows[index];
    if (cur.connected === false) {
      if (open) open.last_down_ms = cur.ms;
      else open = { kind: downKind, from_ms: prev.ms, last_down_ms: cur.ms, to_ms: null, restored: false };
    } else if (cur.connected === true && open) {
      open.to_ms = cur.ms;
      open.restored = true;
      episodes.push(open);
      open = null;
    }
    // The relay's own heartbeat can report a failure while the destination still answers: a source read that failed, or a
    // poll that could not copy. That is a failure of the copying and not of the read, and it is stated as its own kind -
    // `error` where the poll said it failed, `stale` where it stopped polling, which is what the copier's own last
    // successful poll dates. Where it stopped, the stretch begins at that last success rather than at the last good read:
    // the copier says for itself when it last worked, and that is later than the read that preceded the silence.
    const beat = accountKind === "relay" ? String(cur.heartbeat_state || "").toLowerCase() : "";
    const beatKind = beat === "error" ? "relay_poll_failed" : beat === "stale" ? "relay_stalled" : null;
    if (beatKind) {
      if (pollFailed) {
        pollFailed.last_down_ms = cur.ms;
        if (beatKind === "relay_poll_failed") pollFailed.kind = "relay_poll_failed";
      } else {
        const successMs = Date.parse(cur.last_success_utc || "");
        const fromMs = Number.isFinite(successMs) && successMs > prev.ms && successMs < cur.ms ? successMs : prev.ms;
        pollFailed = { kind: beatKind, from_ms: fromMs, last_down_ms: cur.ms, to_ms: null, restored: false };
      }
    } else if (pollFailed && beat === "ok") {
      pollFailed.to_ms = cur.ms;
      pollFailed.restored = true;
      episodes.push(pollFailed);
      pollFailed = null;
    }
  }
  // Still down at the last read: the stretch runs to the period's end, and the sentence says the account was not
  // connected at the last read rather than claiming an unbroken outage to the cutoff.
  if (open) {
    open.still_down = true;
    episodes.push(open);
  }
  if (pollFailed) {
    pollFailed.still_down = true;
    episodes.push(pollFailed);
  }

  // Pass two: the stretches with no read at all. Each one is decided by what else is known - whether the copier kept
  // polling through it, whether the account traded through it - and a stretch with any part already stated by a read's
  // own connection is cut to the part that is not: a heartbeat's error over the last half hour of a two-hour silence
  // states that half hour and not the ninety minutes before it.
  const unstated = (fromMs, toMs) => {
    let pieces = [{ from: fromMs, to: toMs }];
    for (const episode of episodes) {
      const end = episode.to_ms === null || episode.to_ms === undefined ? Infinity : episode.to_ms;
      const next = [];
      for (const piece of pieces) {
        if (end <= piece.from || episode.from_ms >= piece.to) { next.push(piece); continue; }
        if (episode.from_ms > piece.from) next.push({ from: piece.from, to: episode.from_ms });
        if (end < piece.to) next.push({ from: end, to: piece.to });
      }
      pieces = next;
    }
    return pieces.filter(piece => piece.to > piece.from);
  };
  const gapOf = (fromMs, toMs, closing) => {
    if (accountKind === "relay") {
      // The copier's own last success dates the gap. A success at or after the point where the gap became longer than
      // the stale threshold means it never stopped polling: the dashboard simply did not publish while it worked. A gap
      // inside a kill switch is the owner's own pause - the copier stops polling because it was told to - and is neither.
      const successMs = Date.parse(closing?.last_success_utc || "");
      const polling = Number.isFinite(successMs) && successMs >= fromMs + toleranceMs;
      const paused = closing?.killed === true || String(closing?.heartbeat_state || "").toLowerCase() === "killed";
      episodes.push({
        kind: paused ? "paused" : polling ? "data_outdated" : "relay_stalled",
        from_ms: fromMs,
        last_down_ms: toMs,
        to_ms: toMs,
        restored: true,
        last_success_utc: Number.isFinite(successMs) ? iso(successMs) : null
      });
      return;
    }
    const traded = tradedThrough(tradeInstants, fromMs, toMs);
    episodes.push({
      kind: traded ? "data_outdated" : "record_dark",
      from_ms: fromMs,
      last_down_ms: toMs,
      to_ms: toMs,
      restored: true,
      traded_inside: traded
    });
  };
  for (let index = 1; index < rows.length; index += 1) {
    const prev = rows[index - 1];
    const cur = rows[index];
    if (cur.ms - prev.ms <= toleranceMs) continue;
    for (const piece of unstated(prev.ms, cur.ms)) {
      if (piece.to - piece.from <= toleranceMs) continue;
      gapOf(piece.from, piece.to, cur);
    }
  }

  // A record that stopped being published and never came back. The walk's own end is the newest instant a read could have
  // been published at, so a newest sample further behind it than the tolerance is a stretch with no read that nothing
  // closes - which is the shape a publisher that died leaves, and the one the passes above cannot see because it has no
  // later sample to sit between. It is the same verdict as a gap, and is left to the same question of whether the
  // account traded through it.
  const last = rows[rows.length - 1];
  const bound = Number(walkUntilMs);
  if (Number.isFinite(bound) && bound - last.ms > toleranceMs) {
    for (const piece of unstated(last.ms, bound)) {
      if (piece.to - piece.from <= toleranceMs) continue;
      if (accountKind === "relay") {
        episodes.push({ kind: "record_dark", from_ms: piece.from, last_down_ms: piece.to, to_ms: piece.to, restored: false, still_dark: true, traded_inside: false });
        continue;
      }
      const traded = tradedThrough(tradeInstants, piece.from, piece.to);
      episodes.push({
        kind: traded ? "data_outdated" : "record_dark",
        from_ms: piece.from,
        last_down_ms: piece.to,
        to_ms: piece.to,
        restored: false,
        still_dark: true,
        traded_inside: traded
      });
    }
  }
  episodes.sort((a, b) => a.from_ms - b.from_ms || String(a.kind).localeCompare(String(b.kind)));
  return { episodes, tolerance_ms: toleranceMs, reads: rows.length };
}

// The trader state's own placement rows, in the shape `missedTradesOf` reads: which signals were sent and never
// answered, which were refused because the terminal was not connected, and how far back the store reaches at all. The
// store keeps the newest 200 rows, so its oldest row is the limit of what silence in it can prove; a row is dated by
// its own `placed_at_utc`, the instant the attempt was stamped, and a row with no date cannot be placed inside or
// outside a stretch and is left out of both the count and the store's own reach.
function connectionStateOf(state) {
  const rows = Array.isArray(state?.placements) ? state.placements : [];
  if (!state) return { supplied: false, store_from_ms: null, missed: [] };
  const stamped = rows
    .map(row => ({ row, ms: Date.parse(row?.placed_at_utc || "") }))
    .filter(entry => Number.isFinite(entry.ms))
    .sort((a, b) => a.ms - b.ms);
  const missed = [];
  for (const { row, ms } of stamped) {
    const reason = String(row?.reason || "");
    const retcode = String(row?.retcode_name || "");
    // The order tool refuses on `identity_disconnected` before it sends anything, so that refusal is the outage's own
    // and would not have been made connected; a refusal for a market reason would have been made either way and is not.
    const refusedDisconnected = row?.refused === true && /disconnect/i.test(`${reason} ${retcode}`);
    const unanswered = row?.sent === true && row?.placed !== true && row?.refused !== true;
    if (!refusedDisconnected && !unanswered) continue;
    missed.push({
      at_ms: ms,
      at_utc: iso(ms),
      symbol: row?.symbol || null,
      side: row?.side || null,
      level: row?.level ?? row?.entry ?? null,
      order_ticket: row?.order_ticket ?? null,
      retcode_name: retcode || null,
      reason: reason || null,
      what: refusedDisconnected ? "refused: the terminal was not connected" : "sent and never answered"
    });
  }
  return { supplied: true, store_from_ms: stamped.length ? stamped[0].ms : null, missed };
}

// The confirmed missed trades inside a stretch, and whether the store can prove it.
//
// The lane's trader state is the only record of a signal that was seen and not placed, and it keeps the newest 200 rows:
// where its oldest row is later than the stretch began, a row may simply have been dropped, so silence there is not
// evidence of no trade and the answer is `unverified` rather than zero. Two shapes of row are an outage's own doing and
// are counted: a refusal whose reason names a disconnected terminal (the order tool refuses on `identity_disconnected`
// before it sends anything), and a request that was sent with no answer at all - `sent` and not `placed`, with no refusal
// to account for it. A refusal for a market reason is not counted: it would have been refused connected too.
function missedTradesOf({ accountKind, episode, state }) {
  if (accountKind === "relay") {
    // The copier's store holds mapping rows for what it copied and nothing for what it did not, so a gap in its polls
    // cannot be counted into copies: this is the store's own stated limit, and it is stated rather than guessed at.
    return { value: "unverified", rows: [], basis: "the copier keeps a mapping row for each copy and no row for anything else, so a poll it never made leaves nothing to count" };
  }
  if (!state || state.supplied !== true) {
    return { value: "unverified", rows: [], basis: "no trader state was among the files this review was built from, so whether a signal went unplaced inside the stretch is not recorded" };
  }
  const storeFrom = Number(state.store_from_ms);
  if (!Number.isFinite(storeFrom)) {
    return { value: "unverified", rows: [], basis: "the trader state holds no placement row to date itself by" };
  }
  if (storeFrom > episode.from_ms) {
    return {
      value: "unverified",
      rows: [],
      basis: `the trader state's oldest placement row is ${iso(storeFrom)}, later than the stretch began, and the store keeps only the newest 200 rows, so it cannot say the stretch held none`
    };
  }
  const until = episode.to_ms === null || episode.to_ms === undefined ? Infinity : Number(episode.to_ms);
  const rows = (Array.isArray(state.missed) ? state.missed : [])
    .filter(row => Number.isFinite(Number(row?.at_ms)) && Number(row.at_ms) >= episode.from_ms && Number(row.at_ms) <= until);
  return {
    value: rows.length,
    rows,
    basis: rows.length
      ? "counted from the trader's own placement rows inside the stretch that name a disconnected terminal or went unanswered"
      : `counted from the trader's own placement rows, whose oldest is ${iso(storeFrom)}, before the stretch began; none inside it went unanswered or was refused for a disconnected terminal`
  };
}

// One episode, with everything the page, the mail and the case JSON state about it.
function alertOf({ account, episode, period, state }) {
  const missed = isAlertKind(episode.kind)
    ? missedTradesOf({ accountKind: account.kind, episode, state })
    : { value: null, rows: [], basis: null };
  const fromMs = Number(episode.from_ms);
  const open = episode.still_down === true || episode.still_dark === true;
  const toMs = open ? Number(period.to_ms) : Number(episode.to_ms);
  const duration = Number.isFinite(fromMs) && Number.isFinite(toMs) ? Math.max(0, toMs - fromMs) : null;
  return {
    account: account.id,
    account_name: account.name || account.id,
    kind: episode.kind,
    kind_label: KIND_LABEL[episode.kind] || episode.kind,
    from_utc: iso(fromMs),
    last_down_utc: iso(episode.last_down_ms),
    to_utc: open ? null : iso(episode.to_ms),
    still_down: episode.still_down === true,
    still_dark: episode.still_dark === true,
    restored: episode.restored === true,
    began_before_period: Number.isFinite(fromMs) && Number.isFinite(Number(period.from_ms)) && fromMs < Number(period.from_ms),
    duration_ms: duration,
    duration_hours: hoursOf(duration),
    missed_trades: missed.value,
    missed_rows: missed.rows,
    missed_basis: missed.basis,
    traded_inside: episode.traded_inside === true
  };
}

// What a snapshot that says it is not connected right now is worth when no archived read was supplied: a failure, with no
// start and no end to it. Kept apart from the archived path because a duration is a fact about a record and there is no
// record here to date one from - and the page states it as "no start is dated" rather than inventing an hour.
function currentStateAlert(account) {
  const atMs = Date.parse(account.snapshot_utc || "");
  const kind = account.kind === "relay" ? "relay_disconnected" : "disconnected";
  return {
    account: account.id,
    account_name: account.name || account.id,
    kind,
    kind_label: KIND_LABEL[kind],
    from_utc: null,
    last_down_utc: Number.isFinite(atMs) ? iso(atMs) : null,
    to_utc: null,
    still_down: true,
    still_dark: false,
    restored: false,
    began_before_period: false,
    duration_ms: null,
    duration_hours: null,
    missed_trades: "unverified",
    missed_rows: [],
    missed_basis: "no archived read was supplied, so the stretch has no start and no end to count inside",
    traded_inside: false
  };
}

// The whole report: every account's episodes, the alerts among them, and how the answer was reached.
//
// `history`: the document `scripts/recover-connection-history.js` writes, or null. `accounts`: one row per account whose
// record the builder holds - `{ id, name, kind: "lane" | "relay", connected (the current snapshot's own statement),
// snapshot_utc, trade_instants, state }`.
function connectionAlerts({ history, accounts, period, nowMs = Date.now() }) {
  const fromMs = Number(period?.from_ms);
  const toMs = Number(period?.to_ms);
  const out = {
    checked_at_utc: iso(nowMs),
    period: { from_utc: iso(fromMs), to_utc: iso(toMs) },
    source: "none",
    method: null,
    accounts: [],
    alerts: [],
    count: 0
  };
  const walked = history && Array.isArray(history.accounts) ? history.accounts : null;
  const walkFrom = Date.parse(history?.period?.from_utc || "");
  const walkUntilMs = Date.parse(history?.period?.to_utc || "");
  for (const account of Array.isArray(accounts) ? accounts : []) {
    const row = {
      id: account.id,
      name: account.name || account.id,
      kind: account.kind === "relay" ? "relay" : "lane",
      reads: 0,
      median_cadence_minutes: null,
      tolerance_minutes: null,
      walk_from_utc: null,
      episodes: [],
      alerts: []
    };
    const entry = walked ? walked.find(item => String(item?.id) === String(account.id)) || null : null;
    if (entry && Array.isArray(entry.samples) && entry.samples.length >= 2) {
      out.source = "history";
      const cadenceMs = medianCadenceMs(entry.samples);
      const derived = episodesOf({
        samples: entry.samples,
        accountKind: row.kind,
        cadenceMs,
        staleAfterSeconds: entry.stale_after_seconds,
        tradeInstants: account.trade_instants,
        walkUntilMs
      });
      row.reads = derived.reads;
      row.median_cadence_minutes = Number.isFinite(cadenceMs) ? Math.round(cadenceMs / MINUTE_MS) : null;
      row.tolerance_minutes = Math.round(derived.tolerance_ms / MINUTE_MS);
      row.walk_from_utc = Number.isFinite(walkFrom) ? iso(walkFrom) : null;
      // An episode that ended before the period opened, or begins after it closed, is not this report's to state.
      row.episodes = derived.episodes
        .filter(episode => episode.to_ms === null || episode.to_ms >= fromMs)
        .filter(episode => episode.from_ms <= toMs)
        .map(episode => alertOf({ account: row, episode, period, state: account.state }));
      row.alerts = row.episodes.filter(episode => isAlertKind(episode.kind));
    } else if (account.connected === false) {
      // No archived read for this account: the snapshot in hand is the only evidence, and a snapshot that says it is not
      // connected right now is still a failure even when nothing dates the start of it.
      if (out.source !== "history") out.source = "current";
      const episode = currentStateAlert(account);
      row.episodes.push(episode);
      row.alerts.push(episode);
    }
    out.accounts.push(row);
    out.alerts.push(...row.alerts);
  }
  out.method = out.source === "history"
    ? "one sample per published commit in the publisher's own archive: the connection each read states, and the stretches with no read, decided by the publication cadence, the copier's own last successful poll and the trades the account's own record holds inside them"
    : out.source === "current"
      ? "the snapshot in hand states its own connection; no archived read was supplied, so no stretch is dated and none is counted into missed trades"
      : "no archived read was supplied and every snapshot in hand states a connection, so no stretch was read at all";
  out.alerts.sort((a, b) => String(a.from_utc || "").localeCompare(String(b.from_utc || "")) || String(a.account).localeCompare(String(b.account)));
  out.count = out.alerts.length;
  return out;
}

module.exports = {
  KIND_LABEL,
  ALERT_KINDS,
  LANE_TOLERANCE_FLOOR_MS,
  CADENCE_FACTOR,
  RELAY_STALE_FALLBACK_SECONDS,
  isAlertKind,
  medianCadenceMs,
  toleranceMsOf,
  tradedThrough,
  episodesOf,
  connectionStateOf,
  missedTradesOf,
  alertOf,
  currentStateAlert,
  connectionAlerts
};
