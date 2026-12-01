/**
 * Build the Layer 1 input status contract.
 *
 * Usage:
 *   node scripts/build_input_status.js
 *   node scripts/build_input_status.js --check
 *
 * This is the V2 input-preparation path, published as committed evidence instead of a console log. It
 * reads the model's declared contract, the committed run-v1 window and the imported evidence bundles,
 * then states for every morning and every declared input whether the evidence was in hand at the
 * 05:00 Europe/London cutoff. Nothing is gap-filled: a blocked morning keeps a null value and the
 * first failed rung.
 *
 * Two demonstrations ride with the payload so a reader can see the validator is not an always-blocking
 * machine: one real morning blocked by missing evidence, and the same machinery run over the one input
 * whose evidence is complete. The second is a control, not H1 coverage, and is labelled as such.
 *
 * It also reads the published screen and compares this path with the H1 audit the screen republishes —
 * a different implementation over the same bundles — and fails on any disagreement, so the repository
 * never carries two versions of the ladder that quietly diverge.
 *
 * `--check` rebuilds in memory and compares byte for byte with the committed artefact.
 *
 * Research only. Writes only data/usd-layer1-backtester/input-status-v1.json.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const {
  CONTRACTS,
  INPUT_ORDER,
  REQUIRED_TYPES,
  TYPE_EQUIVALENTS,
  SUPPLIED_CONTRACTS,
  LABELS,
} = require("../lib/layer1_backtesting/h1_coverage");
const { MIN_OPERANDS } = require("../lib/layer1_backtesting/h1_evidence");
const { hashTextFile } = require("../lib/layer1_backtesting/engine");
const {
  DEFAULT_EVIDENCE_DIR,
  ZONE,
  CUTOFF_HOUR,
  sessionWindow,
  prepareInputs,
  cutoffFor,
  shiftDays,
} = require("../lib/layer1_backtesting/input_preparation");
const {
  RUNGS,
  RUNG_MEANING,
  CODE_MEANING,
  validateInputs,
} = require("../lib/layer1_backtesting/input_validation");

const ROOT = path.resolve(__dirname, "..");
const RUN_FILE = "data/usd-layer1-backtester/run-v1.json";
const SCREEN_FILE = "data/usd-layer1-backtester/backtesting-screen-v1.json";
const COVERAGE_FILE = "data/usd-layer1-backtester/coverage-v1.json";
const PACKAGE_DIR = "backtester/packages/USD-L1-25F-H1-v0.1.0";
const TARGET = "data/usd-layer1-backtester/input-status-v1.json";
const SCHEMA_VERSION = "usd-l1-input-status-v1";
const MODEL = { id: "usd_l1_25f_h1", version: "USD-L1-25F-H1-v0.1.0" };
/** Only two inputs are not the default: VIX is a latest-close feature, the calendar is a schedule. */
const LOOKBACK_RULE = { vix: "present", calendar: "schedule" };
const KIND = { calendar: "schedule" };

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
}

function parseArgs(argv) {
  const args = { check: false };
  for (const value of argv) {
    if (value === "--check") args.check = true;
    else if (value === "--help" || value === "-h") args.help = true;
    else throw new Error(`unknown argument ${value}`);
  }
  return args;
}

function usage() {
  return [
    "node scripts/build_input_status.js",
    "node scripts/build_input_status.js --check",
    "",
    `writes ${TARGET}`,
    `reads ${RUN_FILE}, ${PACKAGE_DIR}/{inputs,rows}.json, ${DEFAULT_EVIDENCE_DIR}/<input>.json`,
    `cross-checks ${SCREEN_FILE} (h1.coverage) and names ${COVERAGE_FILE} only to say what it is not`,
  ].join("\n");
}

/**
 * The contract the model declares, as data.
 *
 * The identity of each input is the amended contract the audit evaluates (H1-A01, H1-A02), because a
 * bundle names the source it was taken from and an unamended identity would reject verified evidence.
 * The supplied package is read only to prove the amendment still describes what it replaces.
 */
function declaredContract({ packageInputs, rows }) {
  const declaredKeys = Object.keys(packageInputs);
  const missing = INPUT_ORDER.filter((key) => !declaredKeys.includes(key));
  const extra = declaredKeys.filter((key) => !INPUT_ORDER.includes(key));
  if (missing.length || extra.length) {
    throw new Error(
      `input status: inputs.json does not declare the audited input set (missing ${JSON.stringify(missing)}, extra ${JSON.stringify(extra)})`
    );
  }
  for (const key of INPUT_ORDER) {
    const row = packageInputs[key];
    const supplied = SUPPLIED_CONTRACTS[key];
    if (row[0] !== supplied.source || row[1] !== supplied.instrument || row[2] !== supplied.transform || row[3] !== supplied.hours) {
      throw new Error(`input status: inputs.json ${key} no longer matches the supplied row the amendment replaces`);
    }
    if (!MIN_OPERANDS[key]) throw new Error(`input status: no operand depth is declared for ${key}`);
  }

  const inputs = INPUT_ORDER.map((key) => {
    const contract = CONTRACTS[key];
    const kind = KIND[key] || "series";
    return {
      key,
      label: LABELS[key],
      source: contract.source,
      instrument: contract.instrument,
      transform: contract.transform,
      max_age_hours: contract.hours,
      min_operands: MIN_OPERANDS[key],
      kind,
      lookback_rule: LOOKBACK_RULE[key] || "operands",
      required_types: kind === "schedule" ? REQUIRED_TYPES : [],
      type_equivalents: kind === "schedule" ? TYPE_EQUIVALENTS : {},
      amended: contract.amended || null,
      supplied: {
        source: suppliedOf(key).source,
        instrument: suppliedOf(key).instrument,
        transform: suppliedOf(key).transform,
        hours: suppliedOf(key).hours,
      },
    };
  });
  const factors = [];
  const undeclared = [];
  for (const row of rows.rows || []) {
    if (!row.source_key) {
      undeclared.push({ id: row.id, name: row.name, reason: "the row names no input, so its coverage cannot be measured from this contract" });
      continue;
    }
    factors.push({
      id: row.id,
      name: row.name,
      role: String(row.prescribed_role || "").replace(/^HYPOTHESIS:\s*/, "") || null,
      input: row.source_key,
    });
  }
  return { inputs, factors, undeclared_factors: undeclared };
}

function suppliedOf(key) {
  return SUPPLIED_CONTRACTS[key];
}

/* ------------------------------------------------------------------------------------------------
 * Cross-checks: the payload has to prove itself, not assert itself
 * ---------------------------------------------------------------------------------------------- */

/**
 * Recompute the 05:00 cutoff from the tz database for every committed session and compare it with the
 * instant run-v1 published. A DST boundary is exactly where a fixed offset would diverge, so this is
 * the check that the session clock is real.
 */
function cutoffReproduction(run) {
  const mismatches = [];
  const seasons = {};
  for (const session of run.sessions) {
    const cutoff = cutoffFor(session.date);
    const endpoint = cutoffFor(shiftDays(session.date, 1));
    seasons[cutoff.offset_abbrev] = (seasons[cutoff.offset_abbrev] || 0) + 1;
    if (cutoff.at_utc !== session.cutoff_at_utc) {
      mismatches.push({ date: session.date, field: "cutoff_at_utc", computed: cutoff.at_utc, committed: session.cutoff_at_utc });
    }
    if (cutoff.offset_abbrev !== session.cutoff_offset_abbrev) {
      mismatches.push({
        date: session.date,
        field: "cutoff_offset_abbrev",
        computed: cutoff.offset_abbrev,
        committed: session.cutoff_offset_abbrev,
      });
    }
    if (endpoint.at_utc !== session.endpoint_at_utc) {
      mismatches.push({ date: session.date, field: "endpoint_at_utc", computed: endpoint.at_utc, committed: session.endpoint_at_utc });
    }
  }
  return {
    check: "cutoff_reproduces_run",
    status: mismatches.length ? "failed" : "passed",
    compared: run.sessions.length,
    mismatch_count: mismatches.length,
    mismatches: mismatches.slice(0, 10),
    seasons,
    note:
      "05:00 Europe/London on every published date, solved from the tz database through Intl, equals the " +
      "cutoff and endpoint run-v1 committed; the offset abbreviation is part of the comparison",
  };
}

/**
 * No cell may carry a value the evidence does not contain, and a ready morning may carry no blocker.
 *
 * The value on a cell is the original observation, so it may exist beside a blocking code (a stale
 * observation is real, it is simply unusable). What must never happen is a value with no observation
 * behind it: that is the forward-fill, interpolation or proxy this path exists to refuse.
 */
function noGapFill(validation) {
  const violations = [];
  let unbacked = 0;
  let readyWithBlocked = 0;
  let usableWhenBlocked = 0;
  for (const date of validation.dates) {
    for (const [key, cell] of Object.entries(date.cells)) {
      if (cell.value !== null && cell.present !== true) {
        unbacked += 1;
        if (violations.length < 10) violations.push({ date: date.date, input: key, code: cell.code, value: cell.value, kind: "value_without_observation" });
      }
      if (cell.value !== null && cell.eligible !== true && cell.code !== "stale_or_unproven") {
        usableWhenBlocked += 1;
        if (violations.length < 10) violations.push({ date: date.date, input: key, code: cell.code, value: cell.value, kind: "value_on_an_unusable_cell" });
      }
    }
    if (date.ready && date.blocked.length) readyWithBlocked += 1;
  }
  return {
    check: "no_gap_fill",
    status: unbacked === 0 && readyWithBlocked === 0 && usableWhenBlocked === 0 ? "passed" : "failed",
    values_without_observation: unbacked,
    values_usably_emitted_while_blocked: usableWhenBlocked,
    ready_dates_with_a_blocker: readyWithBlocked,
    violations,
    note:
      "a cell publishes a value only when the record for that exact morning carries it, and a value is usable " +
      "only on an eligible cell; nothing is carried forward, interpolated or proxied, and a morning is ready " +
      "only when no input is blocked",
  };
}

/** The roll-ups and the date evidence must agree, or one of them is lying about coverage. */
function totalsReconcile(validation) {
  const byDate = validation.dates.reduce((sum, date) => sum + date.eligible, 0);
  const byInput = validation.inputs.reduce((sum, input) => sum + input.eligible, 0);
  const byBlocked = validation.inputs.reduce((sum, input) => sum + input.blocked, 0);
  const cells = validation.inputs.length * validation.sessions;
  const mismatches = [];
  if (validation.ready + validation.blocked !== validation.sessions) mismatches.push("ready + blocked != sessions");
  if (byDate !== validation.eligible_cells) mismatches.push("date total != eligible_cells");
  if (byInput !== validation.eligible_cells) mismatches.push("input total != eligible_cells");
  if (byBlocked + byInput !== cells) mismatches.push("eligible + blocked != cells");
  if (validation.cells !== cells) mismatches.push("declared cell count != sessions x inputs");
  return {
    check: "totals_reconcile",
    status: mismatches.length ? "failed" : "passed",
    sessions: validation.sessions,
    ready: validation.ready,
    blocked: validation.blocked,
    cells,
    eligible_cells: validation.eligible_cells,
    mismatches,
  };
}

/**
 * Date-by-factor coverage.
 *
 * A factor is readable on a morning only when the input it declares reached that morning. A row that
 * declares no input cannot be measured here at all, and is published as `unmeasurable` rather than
 * being quietly counted as covered.
 */
function factorCoverage({ factors, undeclared, validation }) {
  const byInput = new Map(validation.inputs.map((input) => [input.key, input]));
  const measurable = factors.map((factor) => {
    const input = byInput.get(factor.input) || null;
    const readable = input ? input.eligible : 0;
    const share = validation.sessions ? Math.round((readable / validation.sessions) * 10000) / 100 : 0;
    return {
      id: factor.id,
      name: factor.name,
      role: factor.role,
      input: factor.input,
      sessions_readable: readable,
      share_readable: share,
      status: readable === validation.sessions ? "readable" : readable > 0 ? "partially_readable" : "never_readable",
      blocked_by: input ? input.codes : [],
    };
  });
  const unmeasurable = undeclared.map((factor) => ({
    id: factor.id,
    name: factor.name,
    role: null,
    input: null,
    sessions_readable: 0,
    share_readable: 0,
    status: "unmeasurable",
    reason: factor.reason,
  }));
  const rows = [...measurable, ...unmeasurable];
  return {
    declared_rows: rows.length,
    measurable_rows: measurable.length,
    unmeasurable_rows: unmeasurable.length,
    readable_rows: measurable.filter((factor) => factor.status === "readable").length,
    note:
      "a factor row is readable on a morning only when the input it names reached that morning; a row that " +
      "names no input is unmeasurable from this contract and is not counted as covered",
    rows,
  };
}

/** Group the mornings by the exact set of blocked inputs, so a reader sees the shape of the gap. */
function signatures(validation) {
  const groups = new Map();
  for (const date of validation.dates) {
    const signature = date.ready ? "ready" : date.blocked.map((blocked) => `${blocked.input}:${blocked.code}`).join("|");
    if (!groups.has(signature)) groups.set(signature, { signature, ready: date.ready, sessions: 0, dates: [] });
    const group = groups.get(signature);
    group.sessions += 1;
    group.dates.push(date.date);
  }
  return [...groups.values()]
    .map((group) => ({
      signature: group.signature,
      ready: group.ready,
      sessions: group.sessions,
      first: group.dates[0],
      last: group.dates[group.dates.length - 1],
      sample: group.dates.slice(0, 8),
      blocked: group.ready ? [] : group.signature.split("|").map((entry) => {
        const [input, code] = entry.split(":");
        return { input, code };
      }),
    }))
    .sort((a, b) => b.sessions - a.sessions || a.signature.localeCompare(b.signature));
}

/**
 * One real morning, blocked.
 *
 * The morning is taken from the published evidence rather than hand-written, so the demonstration cannot
 * drift away from the numbers beside it.
 */
function blockedDemonstration({ validation, prepared, factors }) {
  const date = validation.dates.find((entry) => !entry.ready) || null;
  if (!date) {
    return { available: false, note: "every morning is ready, so the contract has no blocked case to show" };
  }
  const byKey = new Map(prepared.inputs.map((input) => [input.key, input]));
  return {
    available: true,
    date: date.date,
    cutoff_at_utc: date.cutoff_at_utc,
    offset_abbrev: date.offset_abbrev,
    eligible_inputs: date.eligible,
    blocked: date.blocked.map((entry) => {
      const input = byKey.get(entry.input);
      const cell = date.cells[entry.input];
      return {
        input: entry.input,
        label: input ? input.label : entry.input,
        code: entry.code,
        meaning: CODE_MEANING[entry.code] || null,
        failed_rungs: cell.failed,
        value: cell.value,
        operands: cell.operands,
        requirement: CONTRACTS[entry.input] ? CONTRACTS[entry.input].availability : null,
        next_action: CONTRACTS[entry.input] ? CONTRACTS[entry.input].acquisition : null,
        factors: input ? input.factors.map((factor) => factor.id) : [],
      };
    }),
    blocked_factors: factors.rows
      .filter((factor) => factor.input && date.blocked.some((entry) => entry.input === factor.input))
      .map((factor) => factor.id),
    teaches:
      "a morning with one missing input is blocked as a whole, with a null value and the first failed rung " +
      "named; the engine is never handed a substitute for the bar it did not receive",
  };
}

/**
 * The same machinery over the one input whose evidence is complete.
 *
 * This is a control, not a claim about H1: it proves the validator returns ready when the evidence is
 * there, and it is labelled so nobody can quote it as H1 coverage.
 */
function validDemonstration({ run, window }) {
  const vix = CONTRACTS.vix;
  const control = {
    inputs: [
      {
        key: "vix",
        label: LABELS.vix,
        source: vix.source,
        instrument: vix.instrument,
        transform: vix.transform,
        max_age_hours: vix.hours,
        min_operands: MIN_OPERANDS.vix,
        kind: "series",
        lookback_rule: "present",
      },
    ],
    factors: [{ id: "control.vix-close-only", name: "VIX close only (validator control)", role: "control", input: "vix" }],
  };
  const prepared = prepareInputs({ contract: control, window, root: ROOT, dir: DEFAULT_EVIDENCE_DIR, sessions: run.sessions });
  const validation = validateInputs({ prepared });
  const first = validation.dates[0];
  const last = validation.dates[validation.dates.length - 1];
  return {
    available: true,
    control_contract: control.inputs[0],
    sessions: validation.sessions,
    ready: validation.ready,
    blocked: validation.blocked,
    first_date: first.date,
    first_cell: first.cells.vix,
    last_date: last.date,
    proves:
      "with a complete original evidence set the same rungs return ready on every morning, so the blocked " +
      "result on the full contract is caused by the evidence and not by the validator",
    limit:
      "one input is not the H1 contract. This control is published to show the pass case and must never be " +
      "read, labelled or plotted as H1 coverage",
  };
}

/** A record that carries its declared operand history must not be blocked on lookback. */
function lookbackRespected(validation, prepared) {
  const violations = [];
  for (const date of validation.dates) {
    for (const input of prepared.inputs) {
      if (input.lookback_rule !== "operands") continue;
      const cell = date.cells[input.key];
      if (cell && cell.operands >= input.min_operands && cell.failed.includes("lookback")) {
        if (violations.length < 10) violations.push({ date: date.date, input: input.key, operands: cell.operands });
      }
    }
  }
  return {
    check: "lookback_respected",
    status: violations.length ? "failed" : "passed",
    violations,
    note: "an operand list at or above the declared depth never fails the lookback rung",
  };
}

/** Per-rung pass totals over every cell, in the shape the H1 audit publishes (`eligible` included). */
function rungTotals(validation) {
  const totals = Object.fromEntries([...RUNGS, "eligible"].map((rung) => [rung, 0]));
  for (const date of validation.dates) {
    for (const cell of Object.values(date.cells)) {
      for (const rung of RUNGS) if (!cell.failed.includes(rung)) totals[rung] += 1;
      if (cell.eligible) totals.eligible += 1;
    }
  }
  return totals;
}

/**
 * Compare this path with the H1 audit the screen already publishes.
 *
 * These are two independent implementations of the same ladder over the same bundles, so they must agree
 * on every rung, every input, and the ready/blocked totals. Where they do not agree the artefact fails
 * rather than reporting two truths.
 *
 * `present` is the one rung that is expected to differ, and the difference is published rather than
 * hidden: the audit counts a presence for `gold` and `calendar` from the package rows although neither
 * has a bundle, while this path counts only a record a bundle actually carries.
 */
function screenAgreement({ validation, rungs }) {
  const screen = readJson(SCREEN_FILE);
  const coverage = screen && screen.h1 ? screen.h1.coverage : null;
  if (!coverage || !Array.isArray(coverage.inputs) || !coverage.rungs) {
    return { check: "audit_agreement", status: "skipped", note: `the published screen carries no h1.coverage to compare against` };
  }
  const published = new Map(coverage.inputs.map((input) => [input.key, input]));
  const inputs = validation.inputs.map((input) => {
    const row = published.get(input.key);
    if (!row) return { input: input.key, status: "absent_from_screen", ours: { eligible: input.eligible, blocked: input.blocked } };
    return {
      input: input.key,
      status: row.eligible === input.eligible && row.blocked === input.blocked ? "agrees" : "differs",
      ours: { eligible: input.eligible, blocked: input.blocked },
      published: { eligible: row.eligible, blocked: row.blocked },
    };
  });
  const rungRows = [...RUNGS, "eligible"]
    .filter((rung) => rung !== "present")
    .map((rung) => ({
      rung,
      ours: rungs[rung],
      published: coverage.rungs[rung],
      status: rungs[rung] === coverage.rungs[rung] ? "agrees" : "differs",
    }));
  const totals = [
    { field: "ready", ours: validation.ready, published: coverage.ready },
    { field: "blocked", ours: validation.blocked, published: coverage.blocked },
    { field: "earliest_eligible", ours: validation.first_ready_date, published: coverage.earliest_eligible },
  ].map((row) => ({ ...row, status: row.ours === row.published ? "agrees" : "differs" }));
  const differences = [...inputs, ...rungRows, ...totals].filter((row) => row.status !== "agrees").length;
  return {
    check: "audit_agreement",
    status: differences ? "failed" : "passed",
    source: SCREEN_FILE,
    compared: [...inputs, ...rungRows, ...totals],
    differences,
    present_rung: {
      ours: rungs.present,
      published: coverage.rungs.present,
      status: "by_design",
      note:
        "the audit counts a presence for gold and calendar from the package rows although neither has a " +
        "bundle; this path counts only a record a bundle carries, so its total is lower by exactly those mornings",
    },
    note:
      "two independent implementations of the same ladder over the same bundles agree on every rung, every " +
      "input and the ready/blocked totals; a disagreement fails the build",
  };
}

/* ------------------------------------------------------------------------------------------------
 * Assembly
 * ---------------------------------------------------------------------------------------------- */

function fingerprint(relative) {
  const digest = hashTextFile(fs.readFileSync(path.join(ROOT, relative)));
  return { file: relative, sha256: digest.sha256, bytes: digest.bytes };
}

function build() {
  const run = readJson(RUN_FILE);
  const packageInputs = readJson(`${PACKAGE_DIR}/inputs.json`);
  const rows = readJson(`${PACKAGE_DIR}/rows.json`);
  const contract = declaredContract({ packageInputs, rows });
  const window = sessionWindow({ sessions: run.sessions });
  const prepared = prepareInputs({
    contract: { inputs: contract.inputs, factors: contract.factors },
    window,
    root: ROOT,
    dir: DEFAULT_EVIDENCE_DIR,
    sessions: run.sessions,
  });
  const validation = validateInputs({ prepared });
  const factors = factorCoverage({ factors: contract.factors, undeclared: contract.undeclared_factors, validation });
  const profiles = signatures(validation);
  const rungs = rungTotals(validation);

  const bundles = prepared.inputs.map((input) => ({
    input: input.key,
    file: input.bundle.path,
    sha256: input.bundle.sha256,
    bytes: input.bundle.bytes,
    present: input.bundle.present,
    valid: input.bundle.valid,
    records: input.bundle.records,
    errors: input.bundle.errors,
  }));
  const invalid = bundles.filter((bundle) => bundle.present && !bundle.valid);
  const checks = [
    cutoffReproduction(run),
    noGapFill(validation),
    totalsReconcile(validation),
    lookbackRespected(validation, prepared),
    {
      check: "evidence_identity",
      status: invalid.length ? "reported" : "passed",
      bundles_present: bundles.filter((bundle) => bundle.present).length,
      bundles_valid: bundles.filter((bundle) => bundle.valid).length,
      bundles_missing: bundles.filter((bundle) => !bundle.present).map((bundle) => bundle.input),
      invalid: invalid.map((bundle) => ({ input: bundle.input, errors: bundle.errors.slice(0, 5) })),
      note:
        "a bundle whose records do not name the declared source, instrument and transform is reported and " +
        "every one of its mornings stays blocked; nothing is repaired here",
    },
    screenAgreement({ validation, rungs }),
  ];
  const failedChecks = checks.filter((check) => check.status === "failed");
  const status = failedChecks.length ? "failed" : validation.blocked > 0 ? "blocked" : "ready";

  return {
    schema_version: SCHEMA_VERSION,
    generated_by: "scripts/build_input_status.js",
    research_only: true,
    model: MODEL,
    status,
    label:
      `Input status: ${validation.ready} of ${validation.sessions} mornings ready, ${validation.blocked} blocked; ` +
      `${validation.eligible_cells} of ${validation.cells} input-mornings carry verified original evidence`,
    basis:
      "the model's declared input contract, evaluated per morning against the 05:00 Europe/London cutoff with the " +
      "rung ladder the H1 audit publishes; a missing input blocks the morning and is never filled",
    evidence_dir: DEFAULT_EVIDENCE_DIR,
    sources: {
      run: {
        ...fingerprint(RUN_FILE),
        sessions: run.sessions.length,
        first_session: run.sessions[0].date,
        last_session: run.sessions[run.sessions.length - 1].date,
        generated_at: run.generated_at || null,
        run_version: (run.run && run.run.run_version) || null,
      },
      package: {
        dir: PACKAGE_DIR,
        inputs: fingerprint(`${PACKAGE_DIR}/inputs.json`),
        rows: fingerprint(`${PACKAGE_DIR}/rows.json`),
      },
      screen: fingerprint(SCREEN_FILE),
      evidence: bundles,
    },
    related: [
      {
        path: COVERAGE_FILE,
        relationship:
          "a different measure, neither superseding the other: that artefact counts the L2L simulation sweep's " +
          "model coverage over its own mornings, whereas this one evaluates the H1 model's declared input " +
          "contract morning by morning",
      },
      {
        path: SCREEN_FILE,
        relationship:
          "the screen republishes the H1 audit; the audit_agreement check compares this artefact with it and " +
          "fails on any disagreement",
      },
    ],
    window,
    cutoff: {
      zone: ZONE,
      local_time: `${String(CUTOFF_HOUR).padStart(2, "0")}:00`,
      committed_session_clock:
        "run-v1 cutoff_at_utc and endpoint_at_utc are authoritative; a date outside the run is built from the session contract",
      daylight_saving: "the offset is solved per date from the tz database through Intl, never assumed",
    },
    contract: {
      model: MODEL,
      inputs: contract.inputs.map((input) => {
        const preparedInput = prepared.inputs.find((entry) => entry.key === input.key);
        return {
          ...input,
          factors: preparedInput ? preparedInput.factors : [],
          factor_count: preparedInput ? preparedInput.factor_count : 0,
          bundle: preparedInput ? preparedInput.bundle : null,
          lookback: preparedInput ? preparedInput.lookback : null,
        };
      }),
      factors: contract.factors,
      undeclared_factors: contract.undeclared_factors,
      counts: {
        inputs: contract.inputs.length,
        factors: contract.factors.length,
        undeclared_factors: contract.undeclared_factors.length,
      },
    },
    rules: {
      rungs: RUNGS,
      rung_meaning: RUNG_MEANING,
      code_meaning: CODE_MEANING,
      eligibility: "a morning is ready only when every declared input passes every rung; otherwise it is blocked",
      gap_fill:
        "none: a cell carries a value only when that morning's record carries it, and the value is usable only " +
        "when the cell is eligible; nothing is carried forward, interpolated or proxied",
      lookback:
        "the operand history is part of the input; a transform that needs five intervals is unverified without them",
    },
    totals: {
      sessions: validation.sessions,
      ready: validation.ready,
      blocked: validation.blocked,
      cells: validation.cells,
      eligible_cells: validation.eligible_cells,
      inputs: validation.inputs.length,
      bundles_present: bundles.filter((bundle) => bundle.present).length,
      bundles_valid: bundles.filter((bundle) => bundle.valid).length,
      bundles_missing: bundles.filter((bundle) => !bundle.present).length,
      first_ready_date: validation.first_ready_date,
      first_blocked_date: validation.first_blocked_date,
    },
    rungs,
    codes: validation.codes,
    inputs: validation.inputs,
    factors,
    profiles,
    dates: validation.dates,
    demonstration: {
      blocked: blockedDemonstration({ validation, prepared, factors }),
      valid: validDemonstration({ run, window }),
    },
    checks: { status: failedChecks.length ? "failed" : "passed", failed: failedChecks.length, results: checks },
  };
}

function serialise(payload) {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    // A mistyped flag is an operator error, so the usage is printed with it.
    console.error(error.message);
    console.error(`\n${usage()}`);
    return 2;
  }
  if (args.help) {
    console.log(usage());
    return 0;
  }
  const payload = build();
  const text = serialise(payload);
  const target = path.join(ROOT, TARGET);
  if (args.check) {
    if (!fs.existsSync(target)) {
      console.error(`${TARGET} is missing. Run node scripts/build_input_status.js.`);
      return 1;
    }
    if (fs.readFileSync(target, "utf8") !== text) {
      console.error(`${TARGET} does not match a rebuild. Run node scripts/build_input_status.js.`);
      return 1;
    }
    console.log(`${TARGET} matches a rebuild (${payload.status}, ${payload.totals.ready}/${payload.totals.sessions} ready).`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
  console.log(payload.label);
  console.log(
    `Wrote ${TARGET}: ${payload.totals.sessions} sessions, ${payload.totals.inputs} inputs, ` +
      `${payload.factors.measurable_rows}/${payload.factors.declared_rows} factor rows measurable, ` +
      `${payload.checks.results.length} checks (${payload.checks.failed} failed).`
  );
  for (const check of payload.checks.results) console.log(`  ${check.status.toUpperCase().padEnd(8)} ${check.check}`);
  for (const input of payload.inputs) {
    const codes = input.codes.map((entry) => `${entry.code} x${entry.sessions}`).join(", ");
    console.log(
      `  ${input.key.padEnd(9)} ${String(input.eligible).padStart(3)}/${input.sessions} eligible · ${input.code}` +
        (codes ? ` (${codes})` : "")
    );
  }
  return payload.status === "failed" ? 1 : 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  parseArgs,
  declaredContract,
  cutoffReproduction,
  serialise,
  rungTotals,
  screenAgreement,
  noGapFill,
  totalsReconcile,
  factorCoverage,
  signatures,
  lookbackRespected,
  blockedDemonstration,
  validDemonstration,
  build,
};

