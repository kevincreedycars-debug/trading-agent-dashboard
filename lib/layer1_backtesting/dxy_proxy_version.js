"use strict";

/**
 * `USD-L1-25F-PROXY-DXY-v1.0.0` - the versioned binding that lets the USD 25-factor research backtest read
 * the FTMO `DXY.cash` tape as a *named proxy*.
 *
 * The owner approved the proxy for this variant on 2026-12-10 (recorded as `OD-6` in
 * `lib/layer1_backtesting/owner_decisions.js`). That approval does three things and nothing more:
 *
 *   1. it names the instrument this variant reads - a broker spot CFD on the dollar index basket, labelled
 *      `PROXY_BROKER_DXY` in every field - instead of the licensed ICE US Dollar Index spot print;
 *   2. it fixes the read rule at the 05:00 London cutoff to the close of the bar that *ends* there, so no
 *      boundary price completes after the boundary it is used at;
 *   3. it leaves the official requirement exactly where it was. `CH-F11` stays `UNRESOLVED`, the ICE lane
 *      stays blocked with no entitlement, and the historical results produced against the official
 *      requirement are preserved byte for byte rather than recomputed or withdrawn.
 *
 * Two things this file deliberately refuses to do. It does not relabel a proxy: `official_cash_dxy` is
 * `false` here, and a figure produced under this version may not be reported as test 1's ICE answer. And it
 * does not manufacture permission: the owner's source approval is not a third-party right to redistribute a
 * broker feed, so the rights position is recorded as *not held* rather than implied.
 *
 * The numbers in the artefact are derived, never typed: the tape digest, bar count, window, priced sessions,
 * gap causes and the DST hour mix are computed from the tape and the committed run-v1 panel every time it is
 * built, and the build throws if the tape no longer hashes to the digest the H1 amendment pins.
 *
 * Research only. It reads committed artefacts and the git-ignored tape; it reads no network and writes
 * nothing.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const inputs = require("../../backtester/lib/usd_layer1_backtester/inputs");
const dxy = require("../../backtester/lib/usd_layer1_backtester/dxy_series");

const VERSION = "USD-L1-25F-PROXY-DXY-v1.0.0";
const VARIANT = "usd_25f_research_backtest__proxy_broker_dxy";
const LABEL = "PROXY_BROKER_DXY";
const DECLARED_ON = "2026-12-10";
/** The contract the amendment set reaches; this version adds a substitution lane and changes no threshold. */
const LINEAGE = "USD-L1-25F-H1-v0.1.2";
const PRESERVES = Object.freeze([
  "USD-L1-25F-H1-v0.1.0",
  "USD-L1-25F-H1-v0.1.1-dxy-cash",
  "USD-L1-25F-H1-v0.1.2"
]);
const PINNED_TAPE_SHA256 = "c68757cbbfb202c35cc477e71a22cb7649b54758321cd9aa138e4231bde40d5f";

const RUN_PATH = "data/usd-layer1-backtester/run-v1.json";
const ICE_PATH = "data/usd-layer1-backtester/h1-v1/ice.json";
const CANDIDATE_PATH = "data/usd-layer1-backtester/h1-v1/candidate-dxy-cash.json";
const REGISTER_PATH = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json";
const AUDIT_PATH =
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/dxy-existing-data-audit-20261210.json";
const RIGHTS_PATH = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/rights-lane-matrix.json";
const SEALED_UNTOUCHED = Object.freeze(["datasets/front.v6.seal.json", RUN_PATH, ICE_PATH, CANDIDATE_PATH]);


/** The owner's words, quoted so the binding cannot drift from what was actually approved. */
const OWNER_DECISION = Object.freeze({
  id: "OD-6",
  dated_on: DECLARED_ON,
  quoted: Object.freeze([
    "FTMO DXY is approved as the labelled PROXY_BROKER_DXY input for this backtest variant.",
    "Record this decision and coordinate the versioned model/requirements binding.",
    "Preserve the original official-ICE requirement and its historical results.",
    "No ICE purchase or enquiry is needed for this variant.",
    "This is not blanket approval to substitute other instruments."
  ]),
  scope: "the USD 25-factor research backtest variant named by VARIANT, and no other model, lane or instrument",
  does_not_license: Object.freeze([
    "reporting a PROXY_BROKER_DXY figure as the ICE cash index, or as test 1's official answer",
    "moving CH-F5, CH-F11, CH-F12 or CH-F13 off UNRESOLVED for the official variant",
    "substituting any other instrument, ETF or index (gold, a QQQ proxy for a cash index, or another broker feed)",
    "treating this approval as a redistribution or storage right granted by the broker",
    "dropping a factor, or turning historical consensus into actuals only"
  ])
});

const LABEL_POLICY = Object.freeze({
  label: LABEL,
  applies_to: "every field, record, document, table cell and screen tile that carries a DXY value under this version",
  forbidden:
    "the bare name 'DXY', 'the dollar index' or 'ICE' as the value's own name; those may appear only as what this input is not",
  reason:
    "the register states that momentum must be measured on the same official source as the label and that a proxy may be " +
    "named but cannot become the label, so the proxy is named in full wherever it is used",
  test_1_effect:
    "test 1 keeps the official requirement and its published history; this variant's figure is a separate, labelled lane"
});

function sha256File(absolute) {
  return crypto.createHash("sha256").update(fs.readFileSync(absolute)).digest("hex");
}

function readJson(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
}

/**
 * Group unpriced sessions into consecutive runs, so a hole is reported as a window with a cause rather than as
 * a list of dates a reader has to reassemble.
 */
function gapRuns(unpriced) {
  const runs = [];
  let current = null;
  for (const item of unpriced) {
    const ms = Date.parse(`${item.date}T00:00:00Z`);
    if (current && ms - current.lastMs === 86400000) {
      current.dates.push(item.date);
      current.causes.add(item.cause);
      current.lastMs = ms;
    } else {
      if (current) runs.push(current);
      current = { dates: [item.date], causes: new Set([item.cause]), lastMs: ms };
    }
  }
  if (current) runs.push(current);
  return runs.map((run) => ({
    from: run.dates[0],
    to: run.dates[run.dates.length - 1],
    sessions: run.dates.length,
    causes: Array.from(run.causes).sort()
  }));
}

/** Why a session has no price, in the tape's own terms rather than in prose. */
function causeOf(session, price, firstBarDate) {
  if (!price || price.present) return null;
  if (firstBarDate && session.date < firstBarDate) return "before_the_instruments_first_bar";
  const weekday = new Date(`${session.date}T00:00:00Z`).getUTCDay();
  if (weekday === 5) return "friday_endpoint_is_saturday_05:00Z_when_the_broker_is_shut";
  if (price.reason && /no closing bar/.test(price.reason)) return "no_completed_bar_at_the_endpoint";
  return "no_completed_bar_at_the_cutoff";
}


/**
 * Derive the version binding.
 *
 * @param {object} [options]
 * @param {string} [options.root] repository root.
 * @param {string} [options.tapeFile] absolute path to the tape; defaults to the exporter's cache path.
 * @returns {object} the binding artefact, ready to be written by `scripts/build_dxy_proxy_version.js`.
 */
function buildProxyVersion({ root = path.resolve(__dirname, "../.."), tapeFile } = {}) {
  const tapePath = tapeFile || path.join(root, "backtester", "tmp", "ftmo_dxy_cash_h1.csv");
  const tapeAbsent = !fs.existsSync(tapePath);
  const run = readJson(root, RUN_PATH);
  const register = readJson(root, REGISTER_PATH);
  const audit = readJson(root, AUDIT_PATH);
  const rights = readJson(root, RIGHTS_PATH);
  const ice = readJson(root, ICE_PATH);

  const series = tapeAbsent ? null : dxy.loadSeries(tapePath);
  if (!tapeAbsent) {
    const digest = sha256File(tapePath);
    if (digest !== PINNED_TAPE_SHA256) {
      throw new Error(
        `${VERSION}: the tape at ${path.relative(root, tapePath)} hashes to ${digest}, not the ${PINNED_TAPE_SHA256} ` +
          "that H1-A01 pins; a changed export needs a higher version and must not overwrite this one"
      );
    }
  }

  const sessions = run.sessions;
  const firstBarDate = series && series.first ? series.first.slice(0, 10) : null;
  const admissible = dxy.buildSessionPrices({ sessions, series });
  const asPublished = dxy.buildSessionPrices({ sessions, series, readRule: "as_published" });

  const unpriced = [];
  const cutoffHours = {};
  let priced = 0;
  let movedBoundaries = 0;
  let firstPriced = null;
  let lastPriced = null;
  for (const session of sessions) {
    const price = admissible[session.date];
    if (price && price.present) {
      priced += 1;
      if (!firstPriced) firstPriced = session.date;
      lastPriced = session.date;
      const hour = session.cutoff_at_utc.slice(11, 16);
      cutoffHours[`${hour}Z`] = (cutoffHours[`${hour}Z`] || 0) + 1;
      const other = asPublished[session.date];
      if (other && other.present && (other.open !== price.open || other.close !== price.close)) movedBoundaries += 1;
    } else {
      unpriced.push({ date: session.date, cause: causeOf(session, price, firstBarDate) });
    }
  }
  const structural = new Set(["before_the_instruments_first_bar", "friday_endpoint_is_saturday_05:00Z_when_the_broker_is_shut"]);
  const unpricedByCause = {};
  for (const item of unpriced) unpricedByCause[item.cause] = (unpricedByCause[item.cause] || 0) + 1;
  const genuineGaps = unpriced.filter((item) => !structural.has(item.cause));
  const inWindow = firstBarDate ? sessions.filter((session) => session.date >= firstBarDate).length : 0;

  const transitions = [];
  let previousHour = null;
  for (const session of sessions) {
    const price = admissible[session.date];
    if (!price || !price.present) continue;
    const hour = session.cutoff_at_utc.slice(11, 16);
    if (previousHour !== null && previousHour !== hour) {
      transitions.push({ date: session.date, from_utc_hour: previousHour, to_utc_hour: hour });
    }
    previousHour = hour;
  }

  const tapeRelative = path.relative(root, tapePath).replace(/\\/g, "/");
  const bindingRows = ["CH-F5", "CH-F11", "CH-F12", "CH-F13"].map((id) => {
    const row = register.requirements.find((entry) => entry.id === id);
    if (!row) throw new Error(`${VERSION}: the requirements register has no ${id} row to bind`);
    return {
      requirement: id,
      register_status: row.status,
      register_statement: row.statement,
      variant_use: "read as the PROXY_BROKER_DXY input lane; the register row is not edited by this version",
      official_status_unchanged: true,
      closes_requirement: false
    };
  });
  const brokerLaneRecorded = Object.keys(rights.sources || {}).some((key) => /ftmo|broker/i.test(key));

  return {
    schema_version: "usd-l1-proxy-dxy-version-v1",
    research_only: true,
    version: VERSION,
    variant: VARIANT,
    label: LABEL,
    declared_on: DECLARED_ON,
    lineage: LINEAGE,
    preserves: PRESERVES,
    package_unchanged: PRESERVES[0],
    owner_decision: OWNER_DECISION,
    label_policy: LABEL_POLICY,
    instrument: tapeAbsent
      ? {
          available: false,
          symbol: dxy.INSTRUMENT.symbol,
          provider: dxy.INSTRUMENT.provider,
          kind: dxy.INSTRUMENT.kind,
          is_official_cash_dxy: false,
          reason: `the git-ignored tape is not present at ${tapeRelative}; place the exporter's output there, then rebuild`,
          what_it_is_not: dxy.INSTRUMENT.what_it_is_not
        }
      : {
          available: true,
          id: dxy.INSTRUMENT.id,
          symbol: dxy.INSTRUMENT.symbol,
          label: dxy.INSTRUMENT.label,
          provider: dxy.INSTRUMENT.provider,
          kind: dxy.INSTRUMENT.kind,
          is_official_cash_dxy: false,
          file: tapeRelative,
          sha256: sha256File(tapePath),
          bars: series.bars,
          first_bar_utc: series.first,
          last_bar_utc: series.last,
          what_it_is_not: dxy.INSTRUMENT.what_it_is_not,
          why_it_cannot_be_reported_as_test_1: dxy.INSTRUMENT.why_it_cannot_replace_the_official_series
        },
    read_rule: {
      adopted: dxy.READ_RULES.admissible,
      tolerance_minutes: 60,
      reproduced_for_sealed_history: dxy.READ_RULES.as_published,
      assertion: tapeAbsent ? null : dxy.assertNoLookahead(admissible),
      dst: {
        rule:
          "the cutoff is an absolute UTC instant resolved per date from Europe/London; the bar grid is UTC, so the " +
          "read is always one hour before the cutoff",
        cutoff_utc_hour_mix_over_priced_sessions: cutoffHours,
        transitions,
        note:
          "a 04:00Z cutoff is the 05:00 London cutoff under BST and reads the 03:00Z bar; a 05:00Z cutoff is the same " +
          "local time under GMT and reads the 04:00Z bar, so the rule is unchanged across both switches"
      }
    },
    coverage: tapeAbsent
      ? { available: false, reason: "the tape is not present in this checkout" }
      : {
          available: true,
          population: `run-v1's ${sessions.length} declared sessions (${sessions[0].date}..${sessions[sessions.length - 1].date})`,
          sessions: sessions.length,
          sessions_inside_the_tape_window: inWindow,
          sessions_before_the_tape: sessions.length - inWindow,
          priced,
          unpriced: unpriced.length,
          unpriced_by_cause: unpricedByCause,
          structural_absences: {
            before_the_instruments_first_bar:
              "the broker serves no bars before 2024-12-10, so these sessions cannot be priced by any re-export",
            friday_endpoint: "a Friday session ends at Saturday 05:00 London, when the venue is shut"
          },
          genuine_gap_runs: gapRuns(genuineGaps),
          gap_note:
            "a dated hole is reported as runs of non-Friday sessions; a Friday inside a hole is counted once under the " +
            "Friday cause because it is unpriced in every month on this contract, so the June-2025 hole is 13 reported " +
            "sessions plus its 3 Fridays = the 16 sessions a re-export would close",
          first_priced: firstPriced,
          last_priced: lastPriced,
          boundaries_moved_by_the_correction: movedBoundaries,
          unpriced_runs: gapRuns(unpriced),
          population_note:
            "the panel's population ends before the tape's last bar, so the tape's own tail is available for the next " +
            "run but is not part of this coverage figure"
        },
    recovery_requests: {
      source: `${AUDIT_PATH} exact_gaps.genuine_data_gaps_on_the_broker_tape`,
      route: "existing authorised broker access only (a re-export from the same terminal account); no purchase, no trial, no enquiry",
      windows: audit.exact_gaps.genuine_data_gaps_on_the_broker_tape,
      not_attempted_here:
        "the MT5 python package is installed in this window but no terminal session connects (terminal_info() is None), " +
        "so recovery is routed to the credential-equipped collector with the exact windows above"
    },
    requirements_binding: {
      register: REGISTER_PATH,
      register_assignment_version: register.assignment_version,
      register_updated_at: register.updated_at,
      rows: bindingRows,
      summary:
        "this version adds a labelled proxy lane beside the register; it moves no requirement off UNRESOLVED and closes none"
    },
    rights: {
      lane_recorded: brokerLaneRecorded,
      matrix: RIGHTS_PATH,
      lanes: rights.lanes,
      policy: rights.policy,
      position: brokerLaneRecorded
        ? "a broker lane is recorded in the rights matrix; read it there"
        : "no broker lane is recorded in the rights matrix, so the tape has no recorded usage right for any of the four lanes",
      owner_approval_is_not_third_party_permission: true,
      terms_document_held: false
    },
    evidence: {
      sealed_untouched: SEALED_UNTOUCHED,
      digests: {
        [RUN_PATH]: sha256File(path.join(root, RUN_PATH)),
        [ICE_PATH]: sha256File(path.join(root, ICE_PATH)),
        [CANDIDATE_PATH]: sha256File(path.join(root, CANDIDATE_PATH)),
        [REGISTER_PATH]: sha256File(path.join(root, REGISTER_PATH)),
        [AUDIT_PATH]: sha256File(path.join(root, AUDIT_PATH)),
        [RIGHTS_PATH]: sha256File(path.join(root, RIGHTS_PATH))
      },
      ice_report: ice.report
        ? { records: ice.report.records, sessions: ice.report.sessions, excluded: ice.report.excluded, vintage: ice.report.vintage }
        : null
    },
    storage: {
      dataset_version: 1,
      policy: "additive; a changed package needs a higher version and never overwrites a sealed dataset",
      overwrites: null,
      sealed_untouched: SEALED_UNTOUCHED
    },
    engine_handoff: {
      input_validation_only: true,
      full_performance_backtest_run: false,
      why:
        "the read rule, the tape and the binding are provable from this checkout; a performance figure needs the sealed " +
        "dataset imported and read back, which this window cannot do without storage credentials"
    }
  };
}

module.exports = {
  VERSION,
  VARIANT,
  LABEL,
  DECLARED_ON,
  LINEAGE,
  PRESERVES,
  PINNED_TAPE_SHA256,
  OWNER_DECISION,
  LABEL_POLICY,
  RUN_PATH,
  ICE_PATH,
  CANDIDATE_PATH,
  REGISTER_PATH,
  AUDIT_PATH,
  RIGHTS_PATH,
  SEALED_UNTOUCHED,
  buildProxyVersion,
  gapRuns
};
