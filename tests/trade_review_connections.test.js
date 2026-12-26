// The connection verdict behind the daily trade review: the stretches the period's own record proves, and the ones it
// cannot prove.
//
// The banner exists because a quiet day and an unread day print the same page. What these tests hold is therefore the
// lib's own judgement rather than the page's: a stretch of silence with a fill inside it is the publisher falling behind
// and never a disconnect; a heartbeat's error states only the part of a longer silence the copier itself reported; and
// the trader's own placement rows are the only count of the signals an outage cost, so a store that keeps only its
// newest rows says `unverified` rather than zero.
const test = require("node:test");
const assert = require("node:assert/strict");

const conn = require("../lib/trade_review_connections.js");

const at = iso => Date.parse(iso);
const MINUTE = 60 * 1000;
const LANE_CADENCE = 20 * MINUTE;

// One read as the archive stores it. A lane states its terminal's connection; the copier states its own heartbeat and
// when it last polled successfully, which is what a gap between its published copies is judged by.
const laneRead = (iso, connected = true) => ({ read_at_utc: iso, connected, trade_allowed: connected, stale_after_seconds: 900 });
const relayRead = (iso, over = {}) => ({ read_at_utc: iso, connected: true, heartbeat_state: "ok", last_success_utc: iso, ...over });

test("the tolerance is the lane's own cadence or the copier's stated staleness, never one number for both", () => {
  const samples = [laneRead("2026-12-09T10:00:00Z"), laneRead("2026-12-09T10:20:00Z"), laneRead("2026-12-09T10:40:00Z"), laneRead("2026-12-09T12:00:00Z")];
  assert.equal(conn.medianCadenceMs(samples), LANE_CADENCE, "the two-hour hole does not move the cadence the reads were published on");
  assert.equal(conn.toleranceMsOf({ accountKind: "lane", cadenceMs: LANE_CADENCE, staleAfterSeconds: 900 }), 50 * MINUTE, "2.5 cadences over the 45-minute floor");
  assert.equal(conn.toleranceMsOf({ accountKind: "lane", cadenceMs: 5 * MINUTE, staleAfterSeconds: 900 }), 45 * MINUTE, "the floor holds under a fast cadence");
  assert.equal(conn.toleranceMsOf({ accountKind: "lane", cadenceMs: LANE_CADENCE, staleAfterSeconds: 3600 }), 60 * MINUTE, "and the account's own stated staleness beats both");
  assert.equal(conn.toleranceMsOf({ accountKind: "relay", cadenceMs: 8 * MINUTE, staleAfterSeconds: 1500 }), 25 * MINUTE);
  assert.equal(conn.toleranceMsOf({ accountKind: "relay", cadenceMs: 8 * MINUTE }), conn.RELAY_STALE_FALLBACK_SECONDS * 1000, "the document's own default where it states none");
});

test("a gap the account traded inside is a lag, and a position merely held through it leaves the record dark", () => {
  const samples = [
    laneRead("2026-12-09T10:00:00Z"),
    laneRead("2026-12-09T10:20:00Z"),
    laneRead("2026-12-09T10:40:00Z"),
    laneRead("2026-12-09T12:00:00Z")
  ];
  const walk = extra => conn.episodesOf({ samples, accountKind: "lane", cadenceMs: LANE_CADENCE, walkUntilMs: at("2026-12-09T12:00:00Z"), ...extra });
  const traded = walk({ tradeInstants: [at("2026-12-09T10:50:00Z")] });
  assert.equal(traded.episodes.length, 1, "the eighty minutes with no read are the one stretch the samples state");
  assert.equal(traded.tolerance_ms, 50 * MINUTE);
  assert.equal(traded.episodes[0].from_ms, at("2026-12-09T10:40:00Z"), "dated from the last read that preceded the silence");
  assert.equal(traded.episodes[0].to_ms, at("2026-12-09T12:00:00Z"));
  assert.equal(traded.episodes[0].kind, "data_outdated", "a fill inside the stretch is proof the terminal was connected");
  assert.equal(traded.episodes[0].traded_inside, true);
  assert.equal(traded.episodes[0].restored, true, "a later read closed it");
  assert.equal(conn.isAlertKind("data_outdated"), false, "and the publication's lag raises no banner");
  // A position opened before the stretch and closed after it was held through it and nothing more: the fill and the
  // close are both outside it, so the record stays dark. That is the rule that keeps a long-held position from masking
  // an outage.
  const held = walk({ tradeInstants: [at("2026-12-09T09:00:00Z"), at("2026-12-09T13:00:00Z")] });
  assert.equal(held.episodes.length, 1);
  assert.equal(held.episodes[0].kind, "record_dark");
  assert.equal(held.episodes[0].traded_inside, false);
  assert.equal(held.episodes[0].restored, true);
  assert.equal(conn.isAlertKind("record_dark"), true);
  assert.equal(conn.tradedThrough([at("2026-12-09T09:00:00Z"), at("2026-12-09T13:00:00Z")], at("2026-12-09T10:40:00Z"), at("2026-12-09T12:00:00Z")), false);
  assert.equal(conn.tradedThrough([at("2026-12-09T10:50:00Z")], at("2026-12-09T10:40:00Z"), at("2026-12-09T12:00:00Z")), true);
  // A gap shorter than the tolerance is the cadence and not a stretch at all.
  assert.deepEqual(conn.episodesOf({ samples: samples.slice(0, 3), accountKind: "lane", cadenceMs: LANE_CADENCE, walkUntilMs: at("2026-12-09T10:40:00Z") }).episodes, []);
});

test("a heartbeat error inside a longer silence states only the part the copier itself reported", () => {
  const samples = [
    relayRead("2026-12-09T10:00:00Z"),
    relayRead("2026-12-09T12:00:00Z", { heartbeat_state: "error", last_success_utc: "2026-12-09T11:00:00Z" })
  ];
  const walk = conn.episodesOf({ samples, accountKind: "relay", cadenceMs: 8 * MINUTE, staleAfterSeconds: 1500, walkUntilMs: at("2026-12-09T12:00:00Z") });
  assert.equal(walk.tolerance_ms, 25 * MINUTE, "the copier's own staleness, over the relay's floor");
  assert.deepEqual(walk.episodes.map(episode => episode.kind), ["data_outdated", "relay_poll_failed"], "the silent hour first, then the half hour the heartbeat reported");
  const [lag, failed] = walk.episodes;
  assert.equal(lag.from_ms, at("2026-12-09T10:00:00Z"));
  assert.equal(lag.to_ms, failed.from_ms, "the two meet and do not overlap: no minute of the silence is counted twice");
  assert.equal(failed.from_ms, at("2026-12-09T11:00:00Z"), "from the last poll the copier says succeeded");
  assert.equal(failed.still_down, true, "and no read after it states the poll recovered");
  assert.equal(conn.isAlertKind("data_outdated"), false);
  // Only the poll failure raises the banner, and it is the relay's own account that carries it. The copier keeps a row
  // for each copy and none for what it did not copy, so the missed trades are unverified rather than zero.
  const report = conn.connectionAlerts({
    history: { period: { from_utc: "2026-12-09T10:00:00Z", to_utc: "2026-12-09T12:00:00Z" }, accounts: [{ id: "relay", kind: "relay", stale_after_seconds: 1500, samples }] },
    accounts: [{ id: "relay", name: "cTrader relay", kind: "relay", connected: true, snapshot_utc: "2026-12-09T12:00:00Z", trade_instants: [], state: { supplied: false, store_from_ms: null, missed: [] } }],
    period: { from_ms: at("2026-12-09T10:00:00Z"), to_ms: at("2026-12-09T12:00:00Z") },
    nowMs: at("2026-12-09T21:05:00Z")
  });
  assert.equal(report.source, "history");
  assert.equal(report.count, 1);
  assert.equal(report.accounts[0].episodes.length, 2, "both stretches are stated in the case, and only one of them is an alert");
  assert.equal(report.alerts[0].kind, "relay_poll_failed");
  assert.equal(report.alerts[0].account, "relay");
  assert.equal(report.alerts[0].account_name, "cTrader relay");
  assert.equal(report.alerts[0].missed_trades, "unverified");
  assert.equal(report.alerts[0].still_down, true);
  assert.equal(report.alerts[0].to_utc, null, "an open stretch states no end");
  assert.equal(report.alerts[0].duration_ms, 60 * MINUTE, "and runs to the period's own cutoff");
});

test("a copier that stopped polling is a stall, and a gap inside its kill switch is the owner's own pause", () => {
  const stalled = conn.episodesOf({
    samples: [
      relayRead("2026-12-09T10:00:00Z"),
      relayRead("2026-12-09T10:08:00Z"),
      relayRead("2026-12-09T11:00:00Z", { heartbeat_state: "stale", last_success_utc: "2026-12-09T10:08:00Z" }),
      relayRead("2026-12-09T11:10:00Z")
    ],
    accountKind: "relay",
    cadenceMs: 8 * MINUTE,
    staleAfterSeconds: 1500,
    walkUntilMs: at("2026-12-09T11:10:00Z")
  });
  assert.equal(stalled.episodes.length, 1, "the fifty-two minutes without a copy are one stretch, and the stale heartbeat is the same stretch");
  assert.equal(stalled.episodes[0].kind, "relay_stalled");
  assert.equal(stalled.episodes[0].from_ms, at("2026-12-09T10:08:00Z"), "dated by the copier's own last successful poll");
  assert.equal(stalled.episodes[0].to_ms, at("2026-12-09T11:10:00Z"));
  assert.equal(stalled.episodes[0].restored, true);
  assert.equal(conn.isAlertKind("relay_stalled"), true);
  // The copier's last success inside the gap says it polled straight through and only the dashboard fell behind.
  const behind = conn.episodesOf({
    samples: [relayRead("2026-12-09T10:00:00Z"), relayRead("2026-12-09T11:00:00Z")],
    accountKind: "relay",
    cadenceMs: 8 * MINUTE,
    staleAfterSeconds: 1500,
    walkUntilMs: at("2026-12-09T11:00:00Z")
  });
  assert.equal(behind.episodes.length, 1);
  assert.equal(behind.episodes[0].kind, "data_outdated");
  assert.equal(conn.isAlertKind("data_outdated"), false);
  // A kill switch is the owner's decision: the copier stopped polling because it was told to, which is stated and not
  // alarmed.
  const paused = conn.episodesOf({
    samples: [relayRead("2026-12-09T10:00:00Z"), relayRead("2026-12-09T11:00:00Z", { heartbeat_state: "killed", killed: true, last_success_utc: "2026-12-09T10:00:00Z" })],
    accountKind: "relay",
    cadenceMs: 8 * MINUTE,
    staleAfterSeconds: 1500,
    walkUntilMs: at("2026-12-09T11:00:00Z")
  });
  assert.equal(paused.episodes.length, 1);
  assert.equal(paused.episodes[0].kind, "paused");
  assert.equal(paused.episodes[0].restored, true);
  assert.equal(conn.isAlertKind("paused"), false);
});

test("the trader's own placement rows count a missed trade, and a store that starts after the stretch says unverified", () => {
  const state = conn.connectionStateOf({
    placements: [
      { placed_at_utc: "2026-12-09T10:30:00Z", symbol: "EURUSD", side: "buy", refused: true, reason: "identity_disconnected" },
      { placed_at_utc: "2026-12-09T10:35:00Z", symbol: "GBPUSD", side: "sell", refused: true, reason: "market_closed", retcode_name: "TRADE_RETCODE_MARKET_CLOSED" },
      { placed_at_utc: "2026-12-09T10:40:00Z", symbol: "XAUUSD", side: "buy", sent: true, placed: false },
      { placed_at_utc: "2026-12-09T10:45:00Z", symbol: "USDJPY", side: "sell", sent: true, placed: true },
      { symbol: "NZDUSD", sent: true, placed: false }
    ]
  });
  assert.equal(state.supplied, true);
  assert.equal(state.store_from_ms, at("2026-12-09T10:30:00Z"), "the oldest row's own stamp, with the undated row left out of the store's reach");
  assert.deepEqual(state.missed.map(row => row.symbol), ["EURUSD", "XAUUSD"], "a refusal for a disconnected terminal and a signal that was sent and never answered");
  assert.equal(state.missed[0].what, "refused: the terminal was not connected");
  assert.equal(state.missed[1].what, "sent and never answered");
  const episode = { from_ms: at("2026-12-09T10:30:00Z"), to_ms: at("2026-12-09T11:00:00Z") };
  const counted = conn.missedTradesOf({ accountKind: "lane", episode, state });
  assert.equal(counted.value, 2, "the market refusal was one a connected terminal would have made too, and is not counted");
  assert.equal(counted.rows.length, 2);
  // The same stretch beginning before the store's own oldest row cannot be counted: the store keeps the newest 200 rows
  // and a silence older than it may simply have been dropped.
  const beyond = conn.missedTradesOf({ accountKind: "lane", episode: { from_ms: at("2026-12-09T10:00:00Z"), to_ms: at("2026-12-09T11:00:00Z") }, state });
  assert.equal(beyond.value, "unverified");
  assert.match(beyond.basis, /oldest placement row is 2026-12-09T10:30:00\.000Z, later than the stretch began/);
  // A stretch after the store's reach with no such row inside it is a confirmed zero, which is not the same claim.
  const quiet = conn.missedTradesOf({ accountKind: "lane", episode: { from_ms: at("2026-12-09T12:00:00Z"), to_ms: at("2026-12-09T13:00:00Z") }, state });
  assert.equal(quiet.value, 0);
  assert.deepEqual(quiet.rows, []);
  // The relay has no such record at all, and a build with no trader state is not a quiet store.
  assert.equal(conn.missedTradesOf({ accountKind: "relay", episode, state }).value, "unverified");
  assert.equal(conn.missedTradesOf({ accountKind: "lane", episode, state: conn.connectionStateOf(null) }).value, "unverified");
  assert.equal(conn.connectionStateOf(null).supplied, false);
});

test("a snapshot that says it is not connected states a failure of its own only where no archive was walked", () => {
  const account = {
    id: "ftmo-1",
    name: "FTMO 1",
    kind: "lane",
    connected: false,
    snapshot_utc: "2026-12-09T20:40:00Z",
    trade_instants: [],
    state: { supplied: false, store_from_ms: null, missed: [] }
  };
  const period = { from_ms: at("2026-12-08T21:00:00Z"), to_ms: at("2026-12-09T21:00:00Z") };
  const alone = conn.connectionAlerts({ history: null, accounts: [account], period, nowMs: at("2026-12-09T21:05:00Z") });
  assert.equal(alone.source, "current");
  assert.equal(alone.count, 1);
  assert.equal(alone.alerts[0].kind, "disconnected");
  assert.equal(alone.alerts[0].from_utc, null, "no read dates the start, and none is invented");
  assert.equal(alone.alerts[0].duration_ms, null, "and no stretch is stated without two ends to it");
  assert.equal(alone.alerts[0].last_down_utc, "2026-12-09T20:40:00.000Z");
  assert.equal(alone.alerts[0].missed_trades, "unverified");
  // Where the archive was walked it is the evidence: the same snapshot's statement is read out of it and the stretch is
  // dated, from the last read that said connected and through the period's cutoff.
  const walked = conn.connectionAlerts({
    history: {
      period: { from_utc: "2026-12-08T20:00:00Z", to_utc: "2026-12-09T21:00:00Z" },
      accounts: [{ id: "ftmo-1", kind: "lane", stale_after_seconds: 900, samples: [laneRead("2026-12-08T20:00:00Z"), laneRead("2026-12-08T20:20:00Z"), laneRead("2026-12-08T20:40:00Z", false), laneRead("2026-12-08T21:00:00Z", false)] }]
    },
    accounts: [account],
    period,
    nowMs: at("2026-12-09T21:05:00Z")
  });
  assert.equal(walked.source, "history");
  assert.equal(walked.count, 1);
  assert.equal(walked.alerts[0].kind, "disconnected");
  assert.equal(walked.alerts[0].from_utc, "2026-12-08T20:20:00.000Z");
  assert.equal(walked.alerts[0].began_before_period, true, "already down when the period opened, which is stated on the page");
  assert.equal(walked.alerts[0].still_down, true);
  assert.equal(walked.alerts[0].to_utc, null);
  assert.equal(walked.alerts[0].duration_ms, at("2026-12-09T21:00:00Z") - at("2026-12-08T20:20:00Z"));
});

test("a stretch that ended before the period opened is not this report's to state, and one that straddles it keeps its own start", () => {
  const samples = [
    laneRead("2026-12-08T19:00:00Z"),
    laneRead("2026-12-08T19:20:00Z", false),
    laneRead("2026-12-08T19:40:00Z"),
    laneRead("2026-12-08T20:00:00Z"),
    laneRead("2026-12-08T20:20:00Z"),
    laneRead("2026-12-08T20:40:00Z", false),
    laneRead("2026-12-08T21:00:00Z"),
    laneRead("2026-12-08T21:20:00Z")
  ];
  const report = conn.connectionAlerts({
    history: { period: { from_utc: "2026-12-08T19:00:00Z", to_utc: "2026-12-08T21:20:00Z" }, accounts: [{ id: "ftmo-1", kind: "lane", stale_after_seconds: 900, samples }] },
    accounts: [{ id: "ftmo-1", name: "FTMO 1", kind: "lane", connected: true, snapshot_utc: "2026-12-08T21:20:00Z", trade_instants: [], state: { supplied: false, store_from_ms: null, missed: [] } }],
    period: { from_ms: at("2026-12-08T21:00:00Z"), to_ms: at("2026-12-08T21:20:00Z") },
    nowMs: at("2026-12-08T21:25:00Z")
  });
  assert.equal(report.count, 1, "the twenty minutes that ended at 19:40 are before the period and are not stated");
  assert.equal(report.accounts[0].episodes.length, 1);
  assert.equal(report.alerts[0].from_utc, "2026-12-08T20:20:00.000Z", "the last read that said connected, kept as the stretch's own start");
  assert.equal(report.alerts[0].to_utc, "2026-12-08T21:00:00.000Z");
  assert.equal(report.alerts[0].restored, true, "the read at the period's first instant had it back");
  assert.equal(report.alerts[0].began_before_period, true);
  assert.equal(report.alerts[0].duration_ms, 40 * MINUTE);
});
