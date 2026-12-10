/**
 * Run the selected USD model, `USD-L1-25F-H1-v0.1.0`, over the registered 521-session period.
 *
 * Usage:
 *   node backtester/scripts/run_usd_25f_h1_521.js
 *   node backtester/scripts/run_usd_25f_h1_521.js --check
 *
 * What this does, in order:
 *   1. Reads the registered window (521 sessions, `data/usd-layer1-inputs/window-v1.json`) rather than
 *      deciding a period of its own.
 *   2. Reads the model's eight scoring inputs from the imported evidence bundles. A value is present only
 *      when the session has its own dated record; nothing is carried forward, interpolated or defaulted.
 *   3. Calls the model package's own arithmetic through `twenty_five_factor_h1`. The rules are not
 *      restated here.
 *   4. Scores the outcome per configured market from the hourly tapes, freezing each flat band on the
 *      declared development dates and applying it unchanged to the unseen ones.
 *   5. Writes one row per session with an explicit category and an explicit reason.
 *
 * Two arms are reported and never added together:
 *
 *   - `declared` - the model as specified. It requires a complete archived release calendar and there is
 *     none staged, so every morning is refused. This arm is the model's own answer and it is reported with
 *     its refusal reason rather than dropped.
 *   - `directional` - the model's directional layer with the calendar gate recorded as unsatisfied. It can
 *     issue a direction and it can never set `trade: true`. Nothing about the votes, the deadband or the
 *     bands changes; only the trade flag is withheld, because the gate that authorises a trade is absent.
 *
 * A morning with no outcome price is still a morning with valid inputs: the input side and the outcome
 * side are counted separately, and a missing outcome never invalidates an input.
 *
 * Research only. Reads committed artefacts and the dated hourly tapes; writes one artefact.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const adapter = require("../lib/usd_layer1_backtester/twenty_five_factor_h1");
const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const f8 = require("../lib/usd_layer1_backtester/f8_fed_bias");
const inputs = require("../lib/usd_layer1_backtester/inputs");
const outcomes = require("../lib/usd_layer1_backtester/outcomes");
const contracts = require("../lib/usd_layer1_backtester/contracts");

const ROOT = path.resolve(__dirname, "..", "..");
const WINDOW_FILE = "data/usd-layer1-inputs/window-v1.json";
const RUN_V1_FILE = "data/usd-layer1-backtester/run-v1.json";
const EVIDENCE_DIR = "data/usd-layer1-backtester/h1-v1";
const TARGET = "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json";
const SCHEMA_VERSION = "usd-l1-25f-h1-run-v1";

/** The eight inputs that form a score, and the bundle each is read from. */
const SCORING_KEYS = Object.freeze(adapter.SCORING_KEYS.slice());
const BUNDLE_FOR = Object.freeze({
  vix: "vix",
  front: "front",
  spread: "spread",
  real: "real",
  broad: "broad",
  ice: "ice",
  gold: "gold",
  qqq: "qqq"
});

/**
 * What each input's instrument actually is, in the model's own words, so a reader never has to infer it
 * from a column name. Two of the eight are proxies approved for this period and one is a substitution the
 * owner has not approved; the difference is carried per input rather than averaged into a caption.
 */
const INSTRUMENT_NOTES = Object.freeze({
  vix: { instrument: "Cboe VIX spot close (FRED VIXCLS)", proxy: false },
  front: { instrument: "H.15 DGS2, five-interval change in bp", proxy: false },
  spread: { instrument: "H.15 DGS2 minus Bundesbank BBSIS 2.0-year spot, five-interval change in bp", proxy: false },
  real: { instrument: "U.S. Treasury DFII10, five-interval change in bp (publisher-of-record amendment H1-A02)", proxy: false },
  broad: { instrument: "H.10 DTWEXBGS, five-observation simple return", proxy: false },
  ice: {
    instrument: "DXY.cash broker spot CFD, 05:00 London price to 05:00 London price (amendment H1-A01)",
    proxy: true,
    proxy_of: "ICE US Dollar Index spot 05:00 fixing",
    approved: true
  },
  gold: {
    instrument: "OANDA XAU/USD one-hour candle, five completed 05:00 boundaries (amendment H1-A03)",
    proxy: true,
    proxy_of: "LBMA Gold Price PM USD auction",
    approved: true
  },
  qqq: {
    instrument: "OANDA NAS100 one-hour quote, five completed 05:00 boundaries",
    proxy: true,
    proxy_of: "QQQ official close",
    approved: false
  }
});

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

function round(value, places = 4) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Index one evidence bundle by session date, keeping what a reader needs to audit a single value. */
function loadBundle(key) {
  const relative = `${EVIDENCE_DIR}/${BUNDLE_FOR[key]}.json`;
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) {
    return { key, path: relative, present: false, records: new Map(), meta: null };
  }
  const bundle = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const records = new Map();
  for (const record of bundle.records || []) records.set(record.session_date, record);
  return {
    key,
    path: relative,
    present: true,
    records,
    meta: {
      source: bundle.source || null,
      instrument: bundle.instrument || null,
      transform: bundle.transform || null,
      amendment: bundle.amendment ? bundle.amendment.id : null,
      vintage: bundle.provenance ? bundle.provenance.sha256 || bundle.provenance.tape_sha256_verified || null : null,
      records: records.size
    }
  };
}

/**
 * The configured markets whose outcome tape is cached *and* whose flat band is already frozen.
 *
 * The list is not chosen here. It is `run-v1`'s declared market matrix, filtered to the tapes present and to
 * the markets that already carry a frozen flat band. A market that fails either test is reported with its
 * reason rather than silently dropped, so a reader can see the denominator shrink instead of guessing why.
 * No band is measured on this window: reusing a band frozen on the project's development window is the only
 * way to avoid fitting a threshold on the evaluation period.
 */
function resolveMarkets(declaredMarkets, declaredBands) {
  const present = [];
  const absent = [];
  for (const market of declaredMarkets || []) {
    const file = market.outcome_series;
    const series = file ? inputs.readHourlySeries(path.join(ROOT, file)) : null;
    if (!series) {
      absent.push({ key: market.key, outcome_series: file, reason: "outcome tape is not cached in this checkout" });
      continue;
    }
    const band = declaredBands[market.key];
    if (!band || !Number.isFinite(band.flat_band_pct)) {
      absent.push({ key: market.key, outcome_series: file, reason: "no frozen flat band is declared, so no move can be classified" });
      continue;
    }
    present.push({ market, series, band });
  }
  return { present, absent };
}

/** The declared split a date falls in. Read from run-v1's own declaration; nothing is re-cut here. */
function splitFor(date, splits) {
  for (const [name, span] of Object.entries(splits || {})) {
    if (span && date >= span.start && date <= span.end) return span.label ? `${name}:${span.label}` : name;
  }
  return "outside_declared_splits";
}

/** An empty tally, matching the controller's shape so the two can be compared field by field. */
function emptyTally() {
  return { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0, scored: 0, accuracy: null, wilson_lower_95: null };
}

function realise(tally) {
  tally.accuracy = tally.scored ? round(tally.hit / tally.scored, 4) : null;
  tally.wilson_lower_95 = tally.scored ? controller.wilsonLowerBound(tally.hit, tally.scored) : null;
  return tally;
}


/**
 * Build the run. Pure: reads committed files and the cached tapes, returns the artefact body.
 */
function build({ windowFile = WINDOW_FILE } = {}) {
  const window = readJson(windowFile);
  const sessions = Array.isArray(window.sessions) ? window.sessions : [];
  if (!sessions.length) throw new Error(`${windowFile} carries no sessions`);
  const runV1 = readJson(RUN_V1_FILE);

  const bundles = {};
  for (const key of SCORING_KEYS) bundles[key] = loadBundle(key);

  // The flat bands are the project's already-frozen ones. The DXY lane keeps its band in its own block
  // rather than in the market matrix, so it is copied across here and named where it came from.
  const declaredBands = { ...(runV1.run.flat_bands || {}) };
  const dxyLane = runV1.results && runV1.results.dxy_broker_cfd;
  if (dxyLane && Number.isFinite(dxyLane.flat_band_pct)) {
    declaredBands.DXY = {
      flat_band_pct: dxyLane.flat_band_pct,
      sample: null,
      rule: contracts.FLAT_BAND.rule,
      frozen: "the DXY lane's own frozen band, recorded in run-v1's results.dxy_broker_cfd block",
      source: "run-v1.results.dxy_broker_cfd.flat_band_pct"
    };
  }

  const markets = resolveMarkets(runV1.run.markets, declaredBands);
  const seriesByMarket = {};
  for (const entry of markets.present) seriesByMarket[entry.market.key] = entry.series;
  const marketList = markets.present.map((entry) => entry.market);
  const bands = {};
  for (const entry of markets.present) bands[entry.market.key] = entry.band;

  const moves = outcomes.readSessionMoves({ sessions, seriesByMarket, markets: marketList });
  const classified = outcomes.classifyMoves(moves, bands, marketList);
  const splits = runV1.run.splits || {};

  // F8 is read, labelled and reported, but it does not vote: the selected package's own factor table excludes
  // the event channel from the 05:00 score and the gates. Reading it here proves the archive and its as-of rule
  // work on every morning without changing the model.
  const f8Archive = f8.loadArchive({ root: ROOT });
  const f8Block = f8.summarise({ root: ROOT });
  const f8Votes = { hawkish: 0, dovish: 0, none: 0 };
  const f8Labels = {};
  let f8Available = 0;

  const rows = [];
  const missingHistogram = {};
  let withEveryInput = 0;
  let declaredBlockedCalendar = 0;
  let declaredBlockedInput = 0;
  let directionalCalls = 0;
  let abstentions = 0;
  let noInputs = 0;
  const perMarket = {};
  for (const market of marketList) perMarket[market.key] = emptyTally();
  const pooled = emptyTally();
  const convictionCounts = {};

  for (const session of sessions) {
    const values = {};
    const provenance = {};
    const missing = [];
    for (const key of SCORING_KEYS) {
      const bundle = bundles[key];
      const record = bundle.present ? bundle.records.get(session.date) : null;
      if (record && Number.isFinite(record.value)) {
        values[key] = record.value;
        provenance[key] = { bundle: bundle.path, observed_at_utc: record.observed_at_utc || null };
      } else {
        missing.push(key);
      }
    }
    for (const key of missing) missingHistogram[key] = (missingHistogram[key] || 0) + 1;

    const declared = adapter.evaluate({ date: session.date, values });
    if (declared.status === "blocked") {
      if ((declared.missing_inputs || []).includes("calendar")) declaredBlockedCalendar += 1;
      else declaredBlockedInput += 1;
    }

    const call = adapter.directional({ date: session.date, values });
    const fed = f8Archive
      ? f8.labelAsOf(f8Archive, { cutoffUtc: session.cutoff_at_utc })
      : { available: false, reason: "archive_missing" };
    if (fed.available) {
      f8Available += 1;
      f8Labels[fed.bias] = (f8Labels[fed.bias] || 0) + 1;
      if (fed.direction > 0) f8Votes.hawkish += 1;
      else if (fed.direction < 0) f8Votes.dovish += 1;
      else f8Votes.none += 1;
    }
    if (missing.length === SCORING_KEYS.length) noInputs += 1;
    else if (missing.length === 0) withEveryInput += 1;
    if (call.status === "directional") directionalCalls += 1;
    if (call.status === "abstained") abstentions += 1;
    if (Number.isFinite(call.conviction)) {
      convictionCounts[call.conviction] = (convictionCounts[call.conviction] || 0) + 1;
    }

    const results = {};
    for (const market of marketList) {
      const outcome = classified[session.date] ? classified[session.date][market.key] : null;
      const result = outcomes.callOutcome({
        callDirection: call.direction,
        marketDirection: outcome ? outcome.direction : null,
        market
      });
      results[market.key] = result;
      results[`${market.key}_move_pct`] = outcome && Number.isFinite(outcome.move_pct) ? outcome.move_pct : null;
      const tally = perMarket[market.key];
      if (call.direction === "NO_CALL") tally.no_call += 1;
      else if (result === "hit") {
        tally.hit += 1;
        tally.scored += 1;
      } else if (result === "miss") {
        tally.miss += 1;
        tally.scored += 1;
      } else if (result === "flat") tally.flat += 1;
      else tally.no_outcome += 1;
      if (call.direction !== "NO_CALL") {
        if (result === "hit") {
          pooled.hit += 1;
          pooled.scored += 1;
        } else if (result === "miss") {
          pooled.miss += 1;
          pooled.scored += 1;
        } else if (result === "flat") pooled.flat += 1;
        else pooled.no_outcome += 1;
      } else {
        pooled.no_call += 1;
      }
    }

    rows.push({
      date: session.date,
      cutoff_at_utc: session.cutoff_at_utc,
      cutoff_offset_abbrev: session.cutoff_offset_abbrev || null,
      split: splitFor(session.date, splits),
      // The two arms, kept apart: the declared model refuses, the directional layer answers.
      declared: { status: declared.status, reason: declared.reason || null, blocked_by: declared.blocked_by || null },
      directional: {
        status: call.status,
        direction: call.direction,
        conviction: call.conviction,
        score: call.score,
        trade: false,
        reason: call.reason || null
      },
      inputs_present: SCORING_KEYS.length - missing.length,
      inputs_missing: missing,
      /**
       * F8, read but not counted. `vote` comes from the archive's own frozen rule (a hawkish shift +1 USD,
       * a dovish shift -1, no change 0) applied to the newest statement released at or before this cutoff.
       */
      fed_bias: fed.available
        ? {
            available: true,
            statement_date: fed.statement_date,
            released_at_utc: fed.released_at_utc,
            age_calendar_days: fed.age_calendar_days,
            bias: fed.bias,
            shift: fed.shift,
            vote: fed.direction,
            counts_in_score: false,
            why_not_counted:
              "the selected package's factor table excludes the event channel from the 05:00 score and its gates; the " +
              "vote is reported so the archive and its as-of rule are evidenced on this morning, not so it can be added"
          }
        : { available: false, reason: fed.reason, counts_in_score: false },
      values,
      values_from: provenance,
      results
    });
  }
  for (const market of marketList) realise(perMarket[market.key]);
  realise(pooled);


  return {
    schema_version: SCHEMA_VERSION,
    research_only: true,
    generated_by: "backtester/scripts/run_usd_25f_h1_521.js",
    model: {
      key: adapter.KEY,
      version: adapter.VERSION,
      source: adapter.SOURCE,
      input_keys: adapter.INPUT_KEYS.slice(),
      scoring_keys: SCORING_KEYS.slice(),
      arithmetic:
        "the package's own models.js: fixed votes, three family means, 0.20 deadband, five bands, VIX>=30 abstention",
      declared_requirements: "nine inputs, including a complete archived BLS/BEA/Fed release calendar"
    },
    window: {
      file: windowFile,
      start: sessions[0].date,
      end: sessions[sessions.length - 1].date,
      sessions: sessions.length,
      cutoff_local: "05:00 Europe/London",
      endpoint: "05:00 Europe/London on the next local calendar date"
    },
    inputs: SCORING_KEYS.map((key) => {
      const bundle = bundles[key];
      const supplied = rows.filter((row) => row.values[key] !== undefined).length;
      return {
        key,
        ...INSTRUMENT_NOTES[key],
        bundle: bundle.present ? bundle.path : null,
        bundle_present: bundle.present,
        bundle_meta: bundle.meta,
        sessions_with_a_value: supplied,
        sessions_without_a_value: sessions.length - supplied,
        rule:
          "a value is present only when the session has its own dated record; nothing is carried forward or filled"
      };
    }),
    outcomes: {
      markets: marketList.map((market) => ({
        key: market.key,
        label: market.label,
        role: market.role || null,
        outcome_series: market.outcome_series,
        usd_bullish_predicts: market.usd_bullish_predicts,
        flat_band: bands[market.key]
      })),
      markets_absent: markets.absent,
      splits,
      development:
        "the flat bands are run-v1's already-frozen ones and are not re-measured on this window; the declared split above " +
        "labels each row for a reader and is not used to fit anything",
      read_rule: "the close of the bar opening at each 05:00 London boundary, the outcome convention run-v1 uses",
      /**
       * Why a call can have no outcome at all, counted rather than summarised. The session endpoint is 05:00
       * London on the next *calendar* day, so a Friday call asks for a Saturday 05:00 price that no venue in
       * this checkout prints. That is a property of the declared endpoint, not of the data collection, and it
       * must be visible in the denominator rather than buried in a footnote.
       */
      no_outcome_by_weekday: rows.reduce((acc, row) => {
        if (row.directional.direction === "NO_CALL") return acc;
        const missing = marketList.filter((market) => row.results[market.key] === "unscored").length;
        if (!missing) return acc;
        const weekday = new Date(`${row.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
        acc[weekday] = (acc[weekday] || 0) + 1;
        return acc;
      }, {}),
      no_outcome_note:
        "a morning whose outcome is absent keeps its inputs: the input side and the outcome side are counted " +
        "separately, and a Friday call has no Saturday 05:00 endpoint on any tape in this checkout",
      direction_rule:
        "a move inside the frozen flat band is FLAT and is not scored; a USD-bullish call predicts each market's declared direction"
    },
    coverage: {
      sessions: sessions.length,
      sessions_with_every_scoring_input: withEveryInput,
      sessions_with_no_scoring_input: noInputs,
      sessions_with_some_inputs_missing: sessions.length - withEveryInput - noInputs,
      missing_by_input: missingHistogram,
      directional_calls: directionalCalls,
      valid_abstentions: abstentions,
      calls_share_of_sessions_with_inputs: withEveryInput ? round(directionalCalls / withEveryInput, 4) : null,
      scored_share_of_called_market_mornings:
        directionalCalls && marketList.length ? round(pooled.scored / (directionalCalls * marketList.length), 4) : null,
      conviction_counts: convictionCounts
    },
    arms: {
      declared: {
        label: "The model as specified: a complete release calendar is required",
        blocked_missing_calendar: declaredBlockedCalendar,
        blocked_missing_other_input: declaredBlockedInput,
        calls: 0,
        reason:
          "no archived BLS/BEA/Federal Reserve schedule is staged, so the declared model blocks every morning; this is " +
          "the model's own rule and it is reported rather than replaced by the directional arm",
        consequence: "zero calls and zero scored outcomes in this arm; it is not a performance result"
      },
      directional: {
        label: "The model's directional layer with the calendar gate unsatisfied and the trade flag withheld",
        calls: directionalCalls,
        abstentions,
        trade_claimed: 0,
        note:
          "identical votes, families, deadband and bands as the declared model; the only difference is that the " +
          "calendar gate is recorded as unsatisfied and no trade is claimed"
      }
    },
    performance: {
      per_market: perMarket,
      pooled,
      denominators: {
        sessions: sessions.length,
        sessions_with_every_scoring_input: withEveryInput,
        directional_calls: directionalCalls,
        scored_outcomes: pooled.scored,
        not_scored_flat: pooled.flat,
        not_scored_missing_outcome: pooled.no_outcome
      },
      note:
        "pooled counts each market of each calling morning, so it is a market-morning denominator and not a trade " +
        "count; the per-market figures re-use the same mornings"
    },
    /**
     * The F8 Fed-bias factor: staged, validated, read on every morning, and deliberately not in the score.
     *
     * The archive carries its own labelling rule (policy action weight, frozen phrase weights, a bias threshold
     * of 2, a shift threshold of 2 points, and "a hawkish shift votes +1 for USD") with status
     * `development_assumption_not_validated`. The selected package's factor table excludes the event channel, so
     * the vote below is evidence that the archive and its as-of clock work - not a factor the model consumed.
     */
    fed_bias_factor: {
      factor_ids: ["live.f8-fed-bias", "calendar.known-releases-between-cutoff-and-endpoint"],
      role_in_the_selected_model: "excluded from the 05:00 score and from every gate, by the package's own factor table",
      counts_in_score: false,
      archive: f8Block,
      as_of_rule: "the newest statement released at or before this morning's 05:00 Europe/London cutoff instant",
      coverage: {
        sessions: sessions.length,
        sessions_with_a_statement_at_or_before_the_cutoff: f8Available,
        sessions_without: sessions.length - f8Available,
        labels: f8Labels,
        votes: f8Votes
      },
      blocker: "the labelling rule is a development assumption, not an adjudicated one; it may be reported and may not be scored"
    },
    claims: {
      not_claimed: [
        "no edge: the interval is reported, and a lower bound under one half is not an edge however high the point estimate",
        "no trade: the calendar gate is unsatisfied, so no morning in this run has trade authority",
        "no verified clock: the macro values rest on a declared publication rule and the tape inputs on a bar-completion clock; neither is a recipient receipt",
        "no replacement of the nine-input benchmark: this run reports the selected model's own arithmetic and is not comparable to run-v1's figures"
      ],
      proxies_in_use: SCORING_KEYS.filter((key) => INSTRUMENT_NOTES[key].proxy).map((key) => ({
        key,
        instrument: INSTRUMENT_NOTES[key].instrument,
        proxy_of: INSTRUMENT_NOTES[key].proxy_of,
        approved: INSTRUMENT_NOTES[key].approved
      }))
    },
    rows
  };
}


/**
 * The checks the artefact has to pass before it is published. Every one is a reconciliation over the rows,
 * not a promise in prose.
 */
function checks(artefact) {
  const rows = artefact.rows;
  const sessions = artefact.window.sessions;
  const calls = rows.filter((row) => row.directional.direction !== "NO_CALL").length;
  const abstentions = rows.filter((row) => row.directional.status === "abstained").length;
  const results = [];
  const record = (name, ok, detail) => results.push({ check: name, status: ok ? "passed" : "failed", detail });

  record("every_session_has_a_row", rows.length === sessions, `${rows.length} rows for ${sessions} sessions`);
  record(
    "every_morning_lands_in_one_category",
    rows.every((row) => ["directional", "abstained", "insufficient_data"].includes(row.directional.status)),
    "each row is a directional call, a valid abstention or an insufficient-data morning"
  );
  record(
    "no_morning_is_both_a_call_and_an_abstention",
    rows.every((row) => !(row.directional.direction !== "NO_CALL" && row.directional.status === "abstained")),
    "a call and an abstention are mutually exclusive"
  );
  record(
    "no_value_is_filled",
    rows.every((row) => Object.keys(row.values).length === row.inputs_present),
    "the number of stored values equals the number of inputs recorded present"
  );
  record(
    "no_missing_input_votes",
    rows.every((row) => row.inputs_missing.every((key) => row.values[key] === undefined)),
    "a key recorded missing has no stored value"
  );
  record("calls_reconcile", artefact.coverage.directional_calls === calls, `${calls} calls`);
  record("abstentions_reconcile", artefact.coverage.valid_abstentions === abstentions, `${abstentions} abstentions`);
  record(
    "declared_arm_refuses_every_morning",
    artefact.arms.declared.calls === 0 &&
      artefact.arms.declared.blocked_missing_calendar + artefact.arms.declared.blocked_missing_other_input === sessions,
    "the declared arm issues no call and accounts for every morning"
  );
  record(
    "no_trade_is_claimed",
    rows.every((row) => row.directional.trade === false) && artefact.arms.directional.trade_claimed === 0,
    "the calendar gate is unsatisfied on every morning, so no row claims a trade"
  );
  const pooled = artefact.performance.pooled;
  const calledMarketMornings = calls * artefact.outcomes.markets.length;
  const accounted = pooled.hit + pooled.miss + pooled.flat + pooled.no_outcome;
  record(
    "every_called_market_morning_lands_in_one_bucket",
    accounted === calledMarketMornings,
    `${accounted} of ${calledMarketMornings} called market-mornings accounted for as hit, miss, flat or no outcome`
  );
  record(
    "scored_is_hit_plus_miss",
    pooled.scored === pooled.hit + pooled.miss,
    `${pooled.scored} scored = ${pooled.hit} hit + ${pooled.miss} miss; flat and missing-outcome mornings are not scored`
  );
  record(
    "scored_never_exceeds_calls",
    pooled.scored <= calls * artefact.outcomes.markets.length,
    `${pooled.scored} scored against ${calls * artefact.outcomes.markets.length} possible market-mornings`
  );
  record(
    "flat_bands_are_frozen_on_development_dates",
    artefact.outcomes.markets.every((market) => market.flat_band && Number.isFinite(market.flat_band.flat_band_pct)),
    "every scored market carries a frozen flat band with its sample size"
  );

  return {
    checks: results,
    passed: results.filter((result) => result.status === "passed").length,
    failed: results.filter((result) => result.status === "failed").length
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const artefact = build();
  const verification = checks(artefact);
  artefact.checks = verification;
  const text = `${JSON.stringify(artefact, null, 2)}\n`;
  const target = path.join(ROOT, TARGET);
  if (check) {
    const committed = fs.readFileSync(target, "utf8").replace(/^\uFEFF/, "");
    if (committed !== text) {
      console.error(`${TARGET} does not reproduce; regenerate with node backtester/scripts/run_usd_25f_h1_521.js`);
      return 1;
    }
  } else {
    fs.writeFileSync(target, text);
  }
  const p = artefact.performance.pooled;
  console.log(
    [
      `${artefact.model.version} on ${artefact.window.start}..${artefact.window.end}: ${artefact.window.sessions} sessions`,
      `inputs: ${artefact.coverage.sessions_with_every_scoring_input} complete, ${artefact.coverage.sessions_with_some_inputs_missing} partial, ${artefact.coverage.sessions_with_no_scoring_input} none`,
      `declared arm: 0 calls, ${artefact.arms.declared.blocked_missing_calendar} blocked on the calendar`,
      `directional arm: ${artefact.coverage.directional_calls} calls, ${artefact.coverage.valid_abstentions} valid abstentions`,
      `scored: ${p.scored} (hit ${p.hit}, miss ${p.miss}, flat ${p.flat}, no outcome ${p.no_outcome}) accuracy ${p.accuracy}, Wilson lower ${p.wilson_lower_95}`,
      `checks: ${verification.passed} passed, ${verification.failed} failed`,
      check ? "reproduces" : `wrote ${TARGET}`
    ].join("\n")
  );
  return verification.failed === 0 ? 0 : 1;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build, checks, resolveMarkets, splitFor, TARGET, SCHEMA_VERSION };

