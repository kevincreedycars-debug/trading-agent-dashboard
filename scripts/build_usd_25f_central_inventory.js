#!/usr/bin/env node
"use strict";

/**
 * Build the central inventory for the USD 25-factor backtest.
 *
 *   node scripts/build_usd_25f_central_inventory.js           write the inventory and its matrix
 *   node scripts/build_usd_25f_central_inventory.js --check    rebuild and compare, read-only
 *   node scripts/build_usd_25f_central_inventory.js --print    print the summary only
 *
 * The inventory answers one question per declared input and per adjudicated factor: what the contract
 * requires, what the repository already holds, what is reusable as original point-in-time evidence, what
 * is only a proxy or an incomplete archive, and which named decision gates the rest. It is a derived
 * artefact: every number is copied from a committed file and the build fails rather than inventing one.
 *
 * Sources, all committed:
 *   backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json   the nine declared feature contracts
 *   backtester/packages/USD-L1-25F-H1-v0.1.0/rows.json     the 25 adjudicated factors and their roles
 *   data/usd-layer1-backtester/backtesting-screen-v1.json  h1.coverage: the measured coverage
 *   .../v0.1.2/confirmed.spec.json                         the requested period and the gate
 *   datasets/front.v3.seal.json                            what the gatherer actually stored
 *   datasets/front.retrieval-attempts.json                 every retrieval attempt behind that seal
 *
 * Research only. Reads committed files; no network, no database, no workflow, no package edit.
 */

const fs = require("node:fs");
const path = require("node:path");
const { canonicalText, sha256, stableStringify } = require("../lib/layer1_backtesting/engine");

const ROOT = path.resolve(__dirname, "..");

const PACKAGE_DIR = "backtester/packages/USD-L1-25F-H1-v0.1.0";
const INPUTS_PATH = `${PACKAGE_DIR}/inputs.json`;
const ROWS_PATH = `${PACKAGE_DIR}/rows.json`;
const SCREEN_PATH = "data/usd-layer1-backtester/backtesting-screen-v1.json";
const SPEC_PATH = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json";
const SEAL_PATH = "datasets/front.v3.seal.json";
const ATTEMPTS_PATH = "datasets/front.retrieval-attempts.json";
const ASSIGNMENT_DIR = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const OUT_JSON = `${ASSIGNMENT_DIR}/inventory/usd-25f-central-inventory.json`;
const OUT_MD = `${ASSIGNMENT_DIR}/10_CENTRAL_INVENTORY_MATRIX.md`;

// The nine declared inputs, in the order the package declares them. A session is ready only when all
// nine satisfy the amended contract, so the order is presentation only and never a priority.
const INPUT_ORDER = Object.freeze(["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]);

// The decisions the assignment already names, one row per input. Nothing here is approved: `status` is
// the recommendation in 09_COLLECTION_EXPANSION_DECISIONS.md and `owner_decision` stays null until the
// owner answers. This file proposes no decision and approves none.
const INPUT_DECISIONS = Object.freeze({
  vix: [{ id: "D11", recommendation: "collect with D5", status: "recommended_not_approved" }],
  front: [{ id: "D1", recommendation: "approve now", status: "recommended_not_approved" }],
  spread: [
    { id: "D6", recommendation: "confirm the Bundesbank ZAR leg", status: "recommended_not_approved" },
    { id: "D1", recommendation: "the US leg is the DGS2 component", status: "recommended_not_approved" }
  ],
  real: [{ id: "D5", recommendation: "extend D1 to the remaining FRED series", status: "recommended_not_approved" }],
  broad: [{ id: "D5", recommendation: "extend D1 to the remaining FRED series", status: "recommended_not_approved" }],
  ice: [{ id: "D2", recommendation: "a written ICE enquiry only", status: "recommended_not_approved" }],
  gold: [{ id: "D7", recommendation: "defer until the model names the instrument", status: "recommended_not_approved" }],
  qqq: [{ id: "D8", recommendation: "keep absent this cycle", status: "recommended_not_approved" }],
  calendar: [{ id: "D4", recommendation: "approve the dated-capture schedule", status: "recommended_not_approved" }]
});

const REUSE = Object.freeze({
  reusable_eligible_original: {
    label: "reusable: original evidence",
    note: "Every scheduled morning satisfies the contract, so no fallback and no substitution is needed."
  },
  reusable_original_pending_amendment: {
    label: "reusable only if the amendment is accepted",
    note: "The values satisfy the contract as amended; the amendment is proposed and the owner has not accepted it."
  },
  reusable_partial: {
    label: "partly reusable",
    note: "The imported values are usable; the named mornings still need the missing evidence before the model can score them."
  },
  not_reusable_identity_mismatch: {
    label: "not reusable: different instrument",
    note: "The held values measure something other than the declared instrument, so they are not evidence for it."
  },
  not_reusable_incomplete_calendar: {
    label: "not reusable: incomplete archive",
    note: "No archived schedule carries a publication timestamp, so the gate cannot be satisfied on any morning."
  }
});

function readJson(relative) {
  const bytes = fs.readFileSync(path.join(ROOT, relative));
  return { bytes, value: JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")) };
}

function digestOf(relative) {
  const bytes = fs.readFileSync(path.join(ROOT, relative));
  const text = canonicalText(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  return { sha256: sha256(text), bytes: Buffer.byteLength(text, "utf8") };
}

/**
 * Every weekday in [start, end]. The H1 schedule is the weekday calendar: the coverage audit schedules a
 * morning for each weekday and lets a missing holiday observation block on its own terms, so a holiday is
 * never silently dropped from the requested count.
 */
function weekdaysBetween(start, end) {
  const days = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function reuseOf(input) {
  const amendment = input.amended ? input.amended.status : null;
  if (input.code === "evidence_satisfied") {
    if (amendment === "proposed_pending_owner") return "reusable_original_pending_amendment";
    return "reusable_eligible_original";
  }
  if (input.code === "partial_evidence") return "reusable_partial";
  if (input.code === "identity_mismatch") return "not_reusable_identity_mismatch";
  if (input.code === "incomplete_calendar") return "not_reusable_incomplete_calendar";
  throw new Error(`input ${input.key} carries an unhandled coverage code ${input.code}`);
}

/** The declared contract fields the coverage entry changes, when an amendment is in force. */
function contractDelta(input, declared) {
  const fields = [["source", "source"], ["instrument", "instrument"], ["transform", "transform"], ["hours", "hours"]];
  return fields
    .filter(([coverageField, declaredField]) => input[coverageField] !== declared[declaredField])
    .map(([coverageField, declaredField]) => ({
      field: coverageField,
      declared: declared[declaredField],
      effective: input[coverageField]
    }));
}

function build() {
  const inputsFile = readJson(INPUTS_PATH);
  const rowsFile = readJson(ROWS_PATH);
  const screenFile = readJson(SCREEN_PATH);
  const specFile = readJson(SPEC_PATH);
  const sealFile = readJson(SEAL_PATH);
  const attemptsFile = readJson(ATTEMPTS_PATH);

  const coverage = screenFile.value.h1 && screenFile.value.h1.coverage;
  if (!coverage) throw new Error("backtesting-screen-v1.json carries no h1.coverage block");
  const spec = specFile.value.confirmed;
  const rows = rowsFile.value.rows;
  const contracts = inputsFile.value;

  // The requested window is the confirmed spec's, not this file's choice. The weekday walk has to
  // reproduce the declared 521 starts exactly, or the wire that carries the number is wrong.
  const start = spec.first_eligible_session;
  const end = spec.last_completed_session;
  const allStarts = weekdaysBetween(start, end);
  if (allStarts.length !== spec.session_starts) {
    throw new Error(`weekdays ${start}..${end} give ${allStarts.length} starts; the confirmed spec declares ${spec.session_starts}`);
  }

  const measuredDates = new Set((coverage.mornings || []).map((morning) => morning.date));
  const measuredStarts = allStarts.filter((date) => measuredDates.has(date));
  const unmeasuredStarts = allStarts.filter((date) => !measuredDates.has(date));
  if (measuredStarts.length + unmeasuredStarts.length !== spec.session_starts) {
    throw new Error("the measured and unmeasured session starts do not add up to the requested count");
  }
  const measuredSet = new Set(measuredStarts);
  const inWindow = (coverage.mornings || []).filter((morning) => measuredSet.has(morning.date));
  const warmup = (coverage.mornings || []).filter((morning) => morning.date < start);
  const mornings = coverage.mornings || [];
  const lastMorning = mornings[mornings.length - 1].date;

  const gapByInput = {};
  for (const gap of coverage.gaps || []) gapByInput[gap.input] = gap;

  const perInput = {};
  for (const key of INPUT_ORDER) perInput[key] = { blocked: [], valued: [] };
  for (const morning of inWindow) {
    const blockedKeys = new Set((morning.blockers || []).map((blocker) => blocker.input));
    for (const key of INPUT_ORDER) {
      if (blockedKeys.has(key)) perInput[key].blocked.push(morning.date);
      const value = morning.values ? morning.values[key] : null;
      if (value !== null && value !== undefined) perInput[key].valued.push(morning.date);
    }
  }

  const inputs = INPUT_ORDER.map((key) => {
    const measured = (coverage.inputs || []).find((entry) => entry.key === key);
    if (!measured) throw new Error(`h1.coverage carries no entry for the declared input ${key}`);
    const declared = contracts[key];
    if (!Array.isArray(declared)) throw new Error(`inputs.json carries no contract for ${key}`);
    const [source, instrument, transform, hours] = declared;
    const slot = perInput[key];
    const gap = gapByInput[key] || null;
    const reuse = reuseOf(measured);
    const delta = contractDelta(measured, { source, instrument, transform, hours });
    if (delta.length && !measured.amended) {
      throw new Error(`${key} differs from inputs.json without a recorded amendment`);
    }
    return {
      key,
      display_name: measured.label,
      contract: {
        declared: { source, instrument, transform, max_age_hours: hours },
        effective: {
          source: measured.source,
          instrument: measured.instrument,
          transform: measured.transform,
          max_age_hours: measured.hours
        },
        amended: Boolean(measured.amended),
        delta,
        alignment: delta.length ? "amended" : "matches_declared_inputs_json"
      },
      amendment: measured.amended || null,
      legacy_field: measured.legacy_field,
      factors: (measured.factors || []).map((factor) => ({ id: factor.id, name: factor.name, role: factor.role })),
      factor_count: measured.factor_count,
      measured: {
        code: measured.code,
        identity_state: measured.identity_state,
        identity_note: measured.identity_note,
        scheduled: coverage.scheduled,
        present: measured.present,
        original: measured.original,
        lookback: measured.lookback,
        fresh: measured.fresh,
        clocked: measured.clocked,
        receipt: measured.receipt,
        schedule_complete: measured.schedule_complete,
        eligible: measured.eligible,
        sealed_eligible: measured.sealed_eligible,
        missing: measured.missing,
        incomplete: measured.incomplete,
        blocked: measured.blocked,
        evidence: {
          mode: measured.evidence.mode,
          file: measured.evidence.file,
          present: measured.evidence.present,
          valid: measured.evidence.valid,
          records: measured.evidence.records
        }
      },
      requested_window: {
        measured_sessions: inWindow.length,
        blocked_sessions: slot.blocked.length,
        valued_sessions: slot.valued.length,
        first_blocked: slot.blocked[0] || null,
        last_blocked: slot.blocked[slot.blocked.length - 1] || null,
        blocked_share: `${((slot.blocked.length / inWindow.length) * 100).toFixed(1)}%`
      },
      reuse: {
        classification: reuse,
        label: REUSE[reuse].label,
        note: REUSE[reuse].note,
        basis: measured.reusable_evidence
      },
      remaining_requirement: measured.remaining_requirement,
      gap: gap
        ? {
            code: gap.code,
            affected_sessions: gap.affected.sessions,
            first: gap.affected.first,
            last: gap.affected.last,
            missing_evidence: gap.missing_evidence,
            obtain: gap.obtain,
            target_file: gap.import.target_file
          }
        : null,
      decisions: INPUT_DECISIONS[key].map((decision) => ({ ...decision, owner_decision: null }))
    };
  });

  const factors = rows.map((row, index) => {
    const input = row.source_key ? inputs.find((entry) => entry.key === row.source_key) : null;
    if (row.source_key && !input) throw new Error(`factor ${row.id} names an undeclared input ${row.source_key}`);
    return {
      ordinal: index + 1,
      id: row.id,
      display_name: row.name,
      prescribed_role: row.prescribed_role,
      registered_verdict: row.registered_verdict,
      input_key: row.source_key,
      input_display_name: input ? input.display_name : null,
      input_reuse: input ? input.reuse.classification : "no_separate_input",
      data_requirement: input
        ? `${input.contract.effective.source} ${input.contract.effective.instrument} - ${input.contract.effective.transform}`
        : "no separate input is declared for this factor"
    };
  });
  const undeclaredFactors = factors.filter((factor) => !factor.input_key);

  const blockersByInput = {};
  for (const morning of inWindow) {
    for (const blocker of morning.blockers || []) {
      blockersByInput[blocker.input] = (blockersByInput[blocker.input] || 0) + 1;
    }
  }
  const readyInWindow = inWindow.filter((morning) => morning.ready === true).length;
  const sealedReadyInWindow = inWindow.filter((morning) => morning.sealed_ready === true).length;

  const reuseCounts = {};
  for (const key of Object.keys(REUSE)) reuseCounts[key] = inputs.filter((input) => input.reuse.classification === key).length;

  const seal = sealFile.value;
  const attempts = attemptsFile.value.attempts || { counts: {}, rows: [] };
  const storedSessions = seal.identity.packages.map((entry) => entry.session_date);
  const gathererStored = {
    input: seal.input,
    component_id: seal.component_id,
    series_key: seal.manifest.series_key,
    source_vendor: seal.manifest.source_vendor,
    retrieval_mode: seal.manifest.retrieval_mode,
    dataset_version: seal.dataset_version,
    seal: {
      file: SEAL_PATH,
      sealed_at_utc: seal.sealed_at_utc,
      manifest_sha256: seal.identity.manifest_sha256,
      identity_sha256: seal.identity.identity_sha256,
      package_count: seal.identity.package_count
    },
    ingestion_run: {
      run_key: seal.manifest.run_key,
      ingestion_run_id: seal.manifest.ingestion_run_id,
      bundle_sha256: seal.manifest.bundle_sha256,
      observations_seen: seal.manifest.observations_seen,
      packages_written: seal.manifest.packages_written,
      executions: seal.manifest.executions.map((execution) => ({
        execution_id: execution.execution_id,
        label: execution.label,
        packages_inserted: execution.packages_inserted,
        packages_skipped: execution.packages_skipped
      }))
    },
    sessions: storedSessions,
    session_count: storedSessions.length,
    session_first: storedSessions[0],
    session_last: storedSessions[storedSessions.length - 1],
    inside_requested_window: storedSessions.every((date) => measuredSet.has(date) || unmeasuredStarts.includes(date)),
    counted_as_requested_sessions: storedSessions.filter((date) => measuredSet.has(date) || unmeasuredStarts.includes(date)).length,
    attempts: {
      total: attempts.counts.total,
      failed: attempts.counts.FAILED,
      wrote_packages: attempts.counts.WROTE_PACKAGES,
      built_not_stored: attempts.counts.BUILT_NOT_STORED,
      file: ATTEMPTS_PATH
    },
    measured_as_h1_input: false,
    measured_as_h1_input_basis: `the coverage audit measured ${coverage.measured_on} and its last morning is ${lastMorning}; the stored sessions start after that, so they are storage, not yet scored H1 mornings`
  };

  const body = {
    schema_version: "usd-25f-central-inventory-v1",
    title: "USD 25-factor backtest - central data inventory",
    assignment: {
      id: specFile.value.assignment_id,
      version: specFile.value.assignment_version,
      model: rowsFile.value.candidate,
      model_status: rowsFile.value.status,
      gate: specFile.value.gate.status,
      next_gate: specFile.value.gate.next_gate,
      cohort_type: spec.cohort_type,
      period_mode: spec.period_mode,
      period: { start: spec.period_start, end: spec.period_end, calendar_days: spec.calendar_days },
      requirements: spec.requirements,
      questions: spec.questions,
      ambiguities: spec.ambiguities,
      source_plan: specFile.value.not_confirmed.source_plan,
      review_source_approval: specFile.value.not_confirmed.review_source_approval,
      bulk_collection_authorised: specFile.value.not_confirmed.bulk_collection_authorised,
      licence_lanes: specFile.value.not_confirmed.licence_lanes
    },
    statement:
      "This inventory is derived. It copies the measured coverage the H1 screen published, the nine declared feature contracts and the 25 adjudicated factors, and it adds no measurement of its own. A session is ready only when all nine declared inputs satisfy the amended contract on that morning; nothing here claims a factor is predictive, weighted or approved.",
    requested_window: {
      start,
      end,
      declared_session_starts: spec.session_starts,
      measured_session_starts: measuredStarts.length,
      unmeasured_session_starts: unmeasuredStarts.length,
      first_measured: measuredStarts[0],
      last_measured: measuredStarts[measuredStarts.length - 1],
      unmeasured_range: unmeasuredStarts.length
        ? { first: unmeasuredStarts[0], last: unmeasuredStarts[unmeasuredStarts.length - 1] }
        : null,
      measured_share: `${((measuredStarts.length / spec.session_starts) * 100).toFixed(1)}%`,
      measured_mornings: { count: mornings.length, first: mornings[0].date, last: lastMorning },
      measured_basis: `h1.coverage measured ${coverage.measured_on} over ${coverage.scheduled} scheduled weekday mornings`
    },
    warm_up: {
      mornings_before_first_session: warmup.length,
      first: warmup.length ? warmup[0].date : null,
      last: warmup.length ? warmup[warmup.length - 1].date : null,
      note: "Warm-up mornings are operands, never scored sessions: they are already measured, they are not counted in the 521 requested starts, and they supply the six-observation lookback the first requested session needs."
    },
    coverage_wording: {
      component: `DGS2: ${gathererStored.session_count} sessions packaged out of ${spec.session_starts} requested.`,
      model: `Complete-model coverage ${readyInWindow} of ${spec.session_starts} sessions ready.`,
      separation:
        "The first is one component's packaging progress. The second is the model's coverage over the measured mornings. Neither is a readiness claim about a factor."
    },
    inputs,
    inputs_summary: {
      declared: inputs.length,
      ...reuseCounts,
      with_gap: inputs.filter((input) => input.gap).length,
      without_gap: inputs.filter((input) => !input.gap).length,
      amended: inputs.filter((input) => input.contract.amended).length
    },
    factors,
    factors_summary: {
      adjudicated: factors.length,
      with_declared_input: factors.length - undeclaredFactors.length,
      without_declared_input: undeclaredFactors.length,
      undeclared_ids: undeclaredFactors.map((factor) => factor.id),
      by_input: Object.fromEntries(INPUT_ORDER.map((key) => [key, factors.filter((factor) => factor.input_key === key).length])),
      note: "A factor without a declared input is a hypothesis the model excludes, uses as context, or scores without a separate feature; the inventory records that state instead of inventing a data requirement for it."
    },
    session_readiness: {
      measured_sessions: inWindow.length,
      ready: readyInWindow,
      sealed_ready: sealedReadyInWindow,
      blocked: inWindow.length - readyInWindow,
      blockers_by_input: Object.fromEntries(INPUT_ORDER.map((key) => [key, blockersByInput[key] || 0])),
      published: {
        scheduled: coverage.counts.scheduled,
        ready: coverage.counts.ready,
        blocked: coverage.counts.blocked,
        sealed_ready: coverage.counts.sealed_ready,
        sealed_blocked: coverage.counts.sealed_blocked,
        earliest_eligible: coverage.counts.earliest_eligible
      },
      note: "Ready means all nine declared inputs satisfied the amended contract on that morning. The screen reports 0 of 725 measured mornings ready and no earliest eligible morning, so no morning of the requested window can be scored with the complete model yet."
    },
    gatherer_stored: gathererStored,
    open_decisions: inputs.flatMap((input) =>
      input.decisions.map((decision) => ({
        decision: decision.id,
        input: input.key,
        display_name: input.display_name,
        recommendation: decision.recommendation,
        status: decision.status,
        owner_decision: decision.owner_decision
      }))
    ),
    not_proven: [
      `${readyInWindow} of ${measuredStarts.length} measured session starts satisfy all nine declared inputs, so no session of the window is ready for the complete model`,
      `${unmeasuredStarts.length} requested session starts (${unmeasuredStarts[0]} to ${unmeasuredStarts[unmeasuredStarts.length - 1]}) carry no H1 evidence at all: the audit's last morning is ${lastMorning}`,
      `the gatherer stores ${gathererStored.session_count} ${gathererStored.series_key} sessions for one component (${gathererStored.input}); the model needs nine inputs over ${spec.session_starts} sessions`,
      "no imported morning carries a received clock, and a receipt is what a sealed live replay additionally requires",
      "no factor has a measured exact-session sign, weight or edge; this inventory reports coverage, not prediction",
      "no source, licence, sample or redistribution right is approved; the source plan is still proposed and source review is not approved"
    ],
    refresh: {
      build: "npm run build:usd-25f-inventory",
      check: "npm run check:usd-25f-inventory",
      inputs: [INPUTS_PATH, ROWS_PATH, SCREEN_PATH, SPEC_PATH, SEAL_PATH, ATTEMPTS_PATH],
      contract:
        "A rebuild regenerates the JSON and the matrix from the committed files; --check fails on any difference, and neither file may carry a measured source value."
    },
    provenance: {
      package_inputs: digestOf(INPUTS_PATH),
      package_rows: digestOf(ROWS_PATH),
      confirmed_spec: digestOf(SPEC_PATH),
      dataset_seal: digestOf(SEAL_PATH),
      retrieval_attempts: digestOf(ATTEMPTS_PATH),
      coverage_sha256: sha256(stableStringify(coverage)),
      screen_path: SCREEN_PATH,
      note: "The coverage digest covers the h1.coverage block the numbers were copied from; the screen itself is never republished here."
    },
    display_names: {
      schema_version: "usd-25f-display-names-v1",
      note:
        "One name per technical key, taken from the committed contracts and the adjudicated rowbook rather than invented here. Documents, handoffs and page labels use these names; code keeps the keys.",
      inputs: Object.fromEntries(inputs.map((input) => [input.key, input.display_name])),
      factors: Object.fromEntries(factors.map((factor) => [factor.id, factor.display_name]))
    }
  };
  body.inventory_sha256 = sha256(stableStringify(body));
  return { record: body, matrix: matrix(body) };
}

function cell(value) {
  if (value === null || value === undefined) return "-";
  return String(value).replace(/\|/g, "\\|");
}

function table(headers, rows) {
  const head = `| ${headers.map(cell).join(" | ")} |`;
  const rule = `| ${headers.map(() => "---").join(" | ")} |`;
  return [head, rule, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)].join("\n");
}

/**
 * The matrix is generated, never written by hand: it lists the same facts as the JSON in the order a
 * reader needs them - window, inputs, sessions, factors, gaps, storage - and it carries no number the
 * JSON does not carry.
 */
function matrix(record) {
  const window = record.requested_window;
  const inputs = record.inputs;
  const readiness = record.session_readiness;
  const stored = record.gatherer_stored;
  const out = [];

  out.push("# 10 - Central inventory matrix", "");
  out.push("<!-- generated by node scripts/build_usd_25f_central_inventory.js; do not edit by hand -->");
  out.push(`<!-- inventory sha256 ${record.inventory_sha256} -->`, "");
  out.push(`Assignment \`${record.assignment.id}\` ${record.assignment.version}, model \`${record.assignment.model}\` (${record.assignment.model_status}).`);
  out.push(`Gate \`${record.assignment.gate}\`, next gate \`${record.assignment.next_gate}\`. Source plan \`${record.assignment.source_plan}\`, source review approved \`${record.assignment.review_source_approval}\`, bulk collection authorised \`${record.assignment.bulk_collection_authorised}\`.`, "");
  out.push(`> ${record.statement}`, "");

  out.push("## 1. The requested window, measured", "");
  out.push(
    table(
      ["field", "value"],
      [
        ["period", `${record.assignment.period.start} to ${record.assignment.period.end} (${record.assignment.period.calendar_days} calendar days, ${record.assignment.period_mode})`],
        ["requested session starts", window.declared_session_starts],
        ["measured session starts", `${window.measured_session_starts} (${window.first_measured} to ${window.last_measured}), ${window.measured_share}`],
        ["unmeasured session starts", `${window.unmeasured_session_starts} (${window.unmeasured_range.first} to ${window.unmeasured_range.last})`],
        ["measured mornings in total", `${window.measured_mornings.count} weekdays, ${window.measured_mornings.first} to ${window.measured_mornings.last}`],
        ["warm-up mornings before the first session", `${record.warm_up.mornings_before_first_session} (${record.warm_up.first} to ${record.warm_up.last})`],
        ["ready / blocked in the measured window", `${readiness.ready} / ${readiness.blocked}`]
      ]
    ),
    ""
  );
  out.push(`${window.measured_basis}. ${record.warm_up.note}`, "");
  out.push(`- ${record.coverage_wording.component}`, `- ${record.coverage_wording.model}`, `- ${record.coverage_wording.separation}`, "");

  out.push("## 2. The nine declared inputs", "");
  out.push(
    table(
      ["input", "key", "contract in force", "eligible / scheduled", "blocked in window", "reuse", "gap", "decision"],
      inputs.map((input) => [
        input.display_name,
        `\`${input.key}\``,
        `${input.contract.effective.source} \`${input.contract.effective.instrument}\` - ${input.contract.effective.transform}; max age ${input.contract.effective.max_age_hours}h${input.amendment ? ` (${input.amendment.id} ${input.amendment.status})` : ""}`,
        `${input.measured.eligible} / ${input.measured.scheduled}`,
        `${input.requested_window.blocked_sessions} of ${input.requested_window.measured_sessions} (${input.requested_window.blocked_share})`,
        input.reuse.label,
        input.gap ? `${input.gap.code}: ${input.gap.affected_sessions} session(s), ${input.gap.first} to ${input.gap.last}` : "none",
        input.decisions.map((decision) => decision.id).join(", ")
      ])
    ),
    ""
  );
  out.push(
    `Declared ${record.inputs_summary.declared} inputs: ${record.inputs_summary.reusable_eligible_original} reusable as original evidence, ${record.inputs_summary.reusable_original_pending_amendment} reusable only if a proposed amendment is accepted, ${record.inputs_summary.reusable_partial} partly reusable, ${record.inputs_summary.not_reusable_identity_mismatch} not reusable because the instrument differs, ${record.inputs_summary.not_reusable_incomplete_calendar} not reusable because the archive is incomplete. ${record.inputs_summary.amended} of 9 carry a recorded amendment.`,
    ""
  );

  out.push("## 3. Session readiness", "");
  out.push(
    table(
      ["input", "key", "blocked in measured window", "blocked over 725 mornings", "first blocked", "last blocked", "mornings with a value"],
      inputs.map((input) => [
        input.display_name,
        `\`${input.key}\``,
        input.requested_window.blocked_sessions,
        input.measured.blocked,
        input.requested_window.first_blocked,
        input.requested_window.last_blocked,
        input.requested_window.valued_sessions
      ])
    ),
    ""
  );
  out.push(
    `${readiness.ready} of the ${readiness.measured_sessions} measured session starts satisfy all nine declared inputs; ${readiness.blocked} are blocked. ${readiness.note}`,
    ""
  );
  out.push(
    "A morning can carry a value and still be ineligible: the gold column holds legacy OANDA-proxy values and the calendar column holds a placeholder count, and neither satisfies its contract, so neither is evidence.",
    ""
  );

  out.push("## 4. The 25 adjudicated factors", "");
  out.push(
    table(
      ["#", "factor", "prescribed role", "input", "data requirement", "reuse"],
      record.factors.map((factor) => [
        factor.ordinal,
        factor.display_name,
        factor.prescribed_role,
        factor.input_key ? `\`${factor.input_key}\` (${factor.input_display_name})` : "none",
        factor.data_requirement,
        factor.input_reuse === "no_separate_input" ? "not applicable" : REUSE[factor.input_reuse].label
      ])
    ),
    ""
  );
  out.push(
    `${record.factors_summary.adjudicated} factors: ${record.factors_summary.with_declared_input} name one of the nine declared inputs and ${record.factors_summary.without_declared_input} name none. ${record.factors_summary.note}`,
    ""
  );
  out.push(
    `Factor-to-input counts: ${Object.entries(record.factors_summary.by_input).map(([key, count]) => `${key} ${count}`).join(", ")}.`,
    ""
  );
  out.push(`No factor without an input (${record.factors_summary.without_declared_input}) is a data gap: ${record.factors_summary.undeclared_ids.map((id) => `\`${id}\``).join(", ")}.`, "");

  out.push("## 5. Gap register", "");
  out.push("One row per input that still needs evidence: what is missing, how it would be obtained, and which decision gates it.", "");
  out.push(
    table(
      ["input", "code", "sessions", "first", "last", "missing evidence", "how it would be obtained", "target file", "decision"],
      inputs
        .filter((input) => input.gap)
        .map((input) => [
          `${input.display_name} (\`${input.key}\`)`,
          input.gap.code,
          input.gap.affected_sessions,
          input.gap.first,
          input.gap.last,
          input.gap.missing_evidence,
          input.gap.obtain,
          `\`${input.gap.target_file}\``,
          input.decisions.map((decision) => decision.id).join(", ")
        ])
    ),
    ""
  );
  out.push(
    `${record.inputs_summary.with_gap} of ${record.inputs_summary.declared} inputs carry a gap; ${record.inputs_summary.without_gap} do not. A gap is a statement about evidence, not about any factor's value.`,
    ""
  );

  out.push("## 6. What the gatherer already stores", "");
  out.push(
    table(
      ["field", "value"],
      [
        ["input / component", `\`${stored.input}\` / \`${stored.component_id}\``],
        ["series", `\`${stored.series_key}\`, ${stored.source_vendor}`],
        ["dataset version", `${stored.dataset_version} (sealed ${stored.seal.sealed_at_utc})`],
        ["packages", `${stored.session_count} sessions, ${stored.session_first} to ${stored.session_last}`],
        ["sessions", stored.sessions.join(", ")],
        ["inside the requested window", `${stored.inside_requested_window} (${stored.counted_as_requested_sessions} of ${stored.session_count} counted)`],
        ["ingestion run", `\`${stored.ingestion_run.ingestion_run_id}\`, ${stored.ingestion_run.packages_written} packages written`],
        ["retrieval attempts", `${stored.attempts.total}: ${stored.attempts.failed} failed, ${stored.attempts.wrote_packages} wrote packages, ${stored.attempts.built_not_stored} built but not stored`],
        ["identity sha256", `\`${stored.seal.identity_sha256}\``]
      ]
    ),
    ""
  );
  out.push(`Not yet an H1 input: ${stored.measured_as_h1_input_basis}.`, "");

  out.push("## 7. Open decisions", "");
  out.push(
    table(
      ["decision", "input", "recommendation", "status", "owner decision"],
      record.open_decisions.map((decision) => [
        decision.decision,
        `${decision.display_name} (\`${decision.input}\`)`,
        decision.recommendation,
        decision.status,
        decision.owner_decision === null ? "not recorded" : decision.owner_decision
      ])
    ),
    ""
  );
  out.push(
    `${record.open_decisions.length} decision rows over ${new Set(record.open_decisions.map((decision) => decision.decision)).size} named decisions. Every one is a recommendation: this inventory approves no source, sample, licence or collection.`,
    ""
  );

  out.push("## 8. Display names", "");
  out.push("The names the registry documents and handoffs use. Code keeps the keys, so a rename never moves a file or a field.", "");
  out.push(
    table(
      ["key", "display name"],
      Object.entries(record.display_names.inputs).map(([key, name]) => [`\`${key}\``, name])
    ),
    ""
  );
  out.push(
    `The ${record.display_names.factors ? Object.keys(record.display_names.factors).length : 0} factor names live in \`display_names.factors\` of the JSON and in section 4 above; both come from the committed rowbook, so the registry cannot drift from the model.`,
    ""
  );

  out.push("## 9. Not proven", "");
  for (const item of record.not_proven) out.push(`- ${item}`);
  out.push("");

  out.push("## 10. Refresh and provenance", "");
  out.push(
    table(
      ["field", "value"],
      [
        ["build", `\`${record.refresh.build}\``],
        ["check", `\`${record.refresh.check}\``],
        ["inputs", record.refresh.inputs.map((entry) => `\`${entry}\``).join(", ")],
        ["package inputs sha256", `\`${record.provenance.package_inputs.sha256}\``],
        ["package rows sha256", `\`${record.provenance.package_rows.sha256}\``],
        ["confirmed spec sha256", `\`${record.provenance.confirmed_spec.sha256}\``],
        ["dataset seal sha256", `\`${record.provenance.dataset_seal.sha256}\``],
        ["retrieval ledger sha256", `\`${record.provenance.retrieval_attempts.sha256}\``],
        ["coverage sha256", `\`${record.provenance.coverage_sha256}\``],
        ["inventory sha256", `\`${record.inventory_sha256}\``]
      ]
    ),
    ""
  );
  out.push(`${record.refresh.contract}`, "", `${record.provenance.note}`, "");

  return out.join("\n");
}

function summary(record) {
  const window = record.requested_window;
  return (
    [
      `${record.title} (${record.schema_version})`,
      `${record.assignment.id} ${record.assignment.version}, model ${record.assignment.model}, gate ${record.assignment.gate} -> ${record.assignment.next_gate}`,
      `requested ${window.declared_session_starts} session starts: ${window.measured_session_starts} measured (${window.first_measured}..${window.last_measured}), ${window.unmeasured_session_starts} unmeasured (${window.unmeasured_range.first}..${window.unmeasured_range.last})`,
      `ready ${record.session_readiness.ready} of ${window.measured_session_starts} measured starts; warm-up ${record.warm_up.mornings_before_first_session} mornings`,
      `inputs: ${record.inputs_summary.reusable_eligible_original} reusable, ${record.inputs_summary.reusable_original_pending_amendment} pending amendment, ${record.inputs_summary.reusable_partial} partial, ${record.inputs_summary.not_reusable_identity_mismatch} identity mismatch, ${record.inputs_summary.not_reusable_incomplete_calendar} incomplete`,
      `factors: ${record.factors_summary.adjudicated} adjudicated, ${record.factors_summary.with_declared_input} with a declared input`,
      `decisions: ${record.open_decisions.length} rows, 0 owner decisions recorded`
    ].join("\n") + "\n"
  );
}

function main(argv) {
  const { record, matrix: markdown } = build();
  const jsonText = `${JSON.stringify(record, null, 2)}\n`;
  const mdText = `${markdown}\n`;
  const jsonTarget = path.join(ROOT, OUT_JSON);
  const mdTarget = path.join(ROOT, OUT_MD);

  if (argv.includes("--print")) {
    process.stdout.write(summary(record));
    return 0;
  }
  if (argv.includes("--check")) {
    for (const [target, text, label] of [
      [jsonTarget, jsonText, OUT_JSON],
      [mdTarget, mdText, OUT_MD]
    ]) {
      if (!fs.existsSync(target)) {
        process.stderr.write(`missing ${label}; run node scripts/build_usd_25f_central_inventory.js\n`);
        return 1;
      }
      if (canonicalText(fs.readFileSync(target, "utf8")) !== canonicalText(text)) {
        process.stderr.write(`${label} differs from a fresh build; rerun the builder\n`);
        return 1;
      }
    }
    process.stdout.write(`central inventory reproduces: ${record.inventory_sha256}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(jsonTarget), { recursive: true });
  fs.writeFileSync(jsonTarget, jsonText, "utf8");
  fs.writeFileSync(mdTarget, mdText, "utf8");
  process.stdout.write(summary(record));
  process.stdout.write(`wrote ${OUT_JSON} and ${OUT_MD} (${record.inventory_sha256})\n`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { build, summary, OUT_JSON, OUT_MD };
