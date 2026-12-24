/**
 * Build the committed dashboard table of the USD 25 factors: per factor the required data, the source on
 * record, the historical coverage over the 521 trading sessions and the remaining gap, with the collection
 * task each row's outstanding action is issued under.
 *
 * Usage:
 *   node scripts/build_usd_25f_factor_collection_table.js
 *   node scripts/build_usd_25f_factor_collection_table.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json.
 *
 * Every count is tallied from the committed records it names: the final requirements of 2026-12-21, the collection
 * feed, the dataset version 9 seal record the assignment was issued against and — since 2026-12-24 — the dataset
 * version 10 seal record that carries the six accepted filings. Nothing is typed in except the task list and the
 * factor-to-task routing, which are this assignment's own decisions. It claims no factor ready, no requirement
 * satisfied, no clock receipted and no model approved, and it stores no observation.
 *
 * Research only. Writes nothing else and runs no engine.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const REQUIREMENTS = "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json";
const FEED = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const SEAL_RECORD = "data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json";
const PHASE_10_SEAL_RECORD = "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json";
const RESOLUTIONS = "data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json";
const TARGET = "data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-factor-collection-table-v1";
/** The table is rebuilt on the day the six filings were accepted; the assignment itself was published the day before. */
const BUILT_ON = "2026-12-24";
const ASSIGNMENT_PUBLISHED_ON = "2026-12-23";
const ASSIGNMENT_ID = "usd-25f-collection-002";
const ASSIGNMENT_NOTE = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/38_COLLECTION_PHASE10_ASSIGNMENT_20261223.md";

/** The requirements record is pinned; the other two are re-hashed and recorded. */
const PINNED = Object.freeze({
  [REQUIREMENTS]: "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347",
});

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readText(relative) {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

function readJson(relative) {
  return JSON.parse(readText(relative));
}

function hashSource(relative, role) {
  const buffer = fs.readFileSync(path.join(ROOT, relative));
  const digest = sha256(buffer);
  if (PINNED[relative] && PINNED[relative] !== digest) {
    throw new Error(`${relative} is ${digest}, not the pinned ${PINNED[relative]}`);
  }
  return { path: relative, bytes: buffer.length, sha256: digest, role };
}

/**
 * The outstanding collection work, issued to the existing Data Gatherer window under assignment
 * usd-25f-collection-002. Five of these tasks are the lanes published on 2026-12-11 that no worker window has
 * picked up; their own register rows are left as published. No task buys, subscribes, opens an account, sends
 * an enquiry, approves a rule or signs a PA-1.
 */
function taskList(packaged, feed) {
  const sealedFor = (input) => `${packaged[input].packaged} of ${packaged[input].sessions}`;
  const shortOf = (input) => `${packaged[input].sessions - packaged[input].packaged} of ${packaged[input].sessions} sessions are not in the sealed dataset`;
  const f10 = feed.factors.find((factor) => factor.code === "F10");
  if (!f10 || !f10.collection || !f10.collection.series) {
    throw new Error("the collection feed carries no stored series for F10 and the QQQ task cannot name the instrument identity it records");
  }
  return [
  {
    task_id: "DQ-09",
    lane: "usd-25f-tail",
    title: "the tail of the two composite inputs, from the legs already sealed",
    factors: ["F3", "F19", "F5"],
    collects_values: true,
    gap: `input:spread is sealed for ${sealedFor("spread")} sessions and input:broad for ${sealedFor("broad")}: ${shortOf("spread")} on spread and ${shortOf("broad")} on broad`,
    work: [
      "take the dates from the coordinator's accepted DQ-04 section B gap ledger, which lists the missing and stale dates per observation; work them one date at a time",
      "for each date, decide from the legs already sealed and the public files already routed (Board H.15 DGS2, Bundesbank BBSIS, Board H.10 DTWEXBGS) whether the session can be computed, and record the leg values with their bundle digests, the arithmetic and the result",
      "the requirements record's own next_action for F3 states that part of the spread tail can be computed from the stored US and German legs and part cannot; confirm or contradict that count date by date rather than repeating it",
      "record every date the publisher did not print as missing with the publisher's own reason; no fill, default, interpolation or carry-forward",
      "name the source file actually extended by byte count and sha256, and carry the ledger's stale rows forward as stale rather than re-deriving them",
    ],
    acceptance:
      "one row per date per observation for every date the ledger names, each with a state, a reason code and the digests of the legs read; staged under .local/usd25f for the coordinator's seal, dataset version 9 left byte-unchanged",
  },
  {
    task_id: "DQ-10",
    lane: "usd-25f-gold",
    title: `the ${packaged.gold.sessions - packaged.gold.packaged} gold sessions, a bar or a recorded absence`,
    factors: ["F6"],
    collects_values: true,
    gap: `input:gold is sealed for ${sealedFor("gold")} sessions; ${shortOf("gold")} and have no cutoff bar on record`,
    work: [
      `read the OANDA v20 XAU_USD one-hour history already subscribed, for the ${packaged.gold.sessions - packaged.gold.packaged} sessions the seal leaves open, at the 05:00 Europe/London cutoff`,
      "where a bar exists at the cutoff record it with the instrument, the instant and the response digest; where none exists record the absence and do not fill it",
      "record the instrument as the H1-A03 one-hour proxy and keep the LBMA/IBA benchmark and the CME contract as the named competing instruments",
    ],
    acceptance: `${packaged.gold.sessions - packaged.gold.packaged} rows, each a value with its capture or an absence with its reason; nothing substituted for gold and no second instrument read`,
  },
  {
    task_id: "DQ-11",
    lane: "usd-25f-calendar-vintage",
    title: `the ${packaged.calendar.sessions - packaged.calendar.packaged} sessions CAL-RULE-2 leaves unknown`,
    factors: ["F23", "F24"],
    collects_values: true,
    gap: `calendar is sealed for ${sealedFor("calendar")} sessions; ${shortOf("calendar")} and the unverified family outcomes are listed in this record's calendar block`,
    work: [
      `re-read the archived official schedule pages the D1 archive already names, for the ${packaged.calendar.sessions - packaged.calendar.packaged} unknown sessions, family by family, and record what the page states`,
      "keep a session unknown where any clause of CAL-RULE-2 still fails, naming the family and the clause",
      "infer no release date from a stated cadence and put no zero or infinity in place of a distance",
    ],
    acceptance: `a per-session row for all ${packaged.calendar.sessions - packaged.calendar.packaged} unknown sessions under CAL-RULE-2 with the family read, the clause outcome and the page digest; any session that clears every clause is staged for the coordinator's seal and the rest stay unknown`,
  },
  {
    task_id: "DQ-12",
    lane: "usd-25f-equity",
    title: "the F10 official QQQ close route, tested and nothing stored",
    factors: ["F10"],
    collects_values: false,
    gap: `input:qqq is sealed for ${sealedFor("qqq")} sessions and stays quarantined: the instrument is undecided between the Invesco QQQ official close and a separately registered Nasdaq-100 series`,
    work: [
      "the only registered route S6b is already rejected on evidence (100 raw rows only, outputsize=full premium on this key, the adjusted endpoint premium) - do not re-run it as new; test the routes that already exist (the existing subscriptions, the free official files, the stored history) for the Invesco QQQ official close over the 521 sessions and record what each answers: sessions covered inside the window, whether corporate-action treatment can be established, any row cap or premium field, and the response digest",
      `record which of the two instrument identities the ${f10.collection.stored_observations} stored ${f10.collection.series} observations carry, and keep the Invesco QQQ official close apart from the separately registered Nasdaq-100 series`,
      "store nothing: the index lane holds no storage right, no proxy (NAS100, NQ futures, broker quote) is substituted, and the instrument decision stays with the owner",
    ],
    acceptance:
      "a session-level coverage record for the official-close route with the instrument tested, the coverage and its digests, and an explicit statement that no value was stored; the instrument decision stays with the owner",
  },
  {
    task_id: "DQ-13",
    lane: "usd-25f-f7consensus",
    title: "the F7 and F25 consensus and first-print audit from captures already held",
    factors: ["F7", "F25"],
    collects_values: false,
    gap: "F7 and F25 are absent rather than approximated: nothing in the checkout carries a first print, the consensus as known before it, or a release clock at the cutoff",
    work: [
      "audit the captures already in the checkout (the existing calendar subscription, the release-vintage captures, the limited calendar product, the stored history) for a pre-release consensus carrying a known-at timestamp",
      "read the official release documents and archives already reachable for a separable first print distinct from a restatement",
      "record an explicit absence where no capture carries it; the missing archive is one dataset for F7 and F25 and not two",
    ],
    acceptance:
      "a per-source finding with the capture path, the digest and what the capture does or does not carry; the factor stays absent, not zero, and the owner decision on a licensed archive is not pre-empted",
  },
  {
    task_id: "DQ-14",
    lane: "usd-25f-rights",
    title: "the F1, F6 and F22 rights clauses and the draft request",
    factors: ["F1", "F6", "F22"],
    collects_values: false,
    gap: "no route reaches source_accepted on rights: the storage and derived-reuse wording for the VIX close, for XAU_USD and for the ICE BofA US High Yield OAS is not on record",
    work: [
      "quote the storage, derived-reuse and publication clause with its date from each publisher's own terms page: Cboe for the VIX close, OANDA for XAU_USD, ICE Data Indices for the BofA US High Yield OAS",
      "draft the ICE permission request for the owner to send",
      "send no enquiry, open no account or trial, delete no capture, and store no value under an open entitlement",
    ],
    acceptance:
      "three quotations with source URL, the fetch instant and the digest, plus the request draft as a draft; F22 stays excluded and its entitlement stays open",
  },
  ];
}

/** Which task carries each factor's outstanding work. A factor with no entry has no collection open. */
const FACTOR_TASKS = Object.freeze({
  F1: ["DQ-14"],
  F3: ["DQ-09"],
  F5: ["DQ-09"],
  F6: ["DQ-10", "DQ-14"],
  F7: ["DQ-13"],
  F10: ["DQ-12"],
  F19: ["DQ-09"],
  F22: ["DQ-14"],
  F23: ["DQ-11"],
  F24: ["DQ-11"],
  F25: ["DQ-13"],
});

/** The nine declared inputs of the frozen contract, in contract order. */
const INPUTS = Object.freeze(["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]);

/** The sealed coverage of each declared input, read from a seal record's own shortfall list (version 9 or 10). */
function packagedFromSeal(seal) {
  const sessions = seal.dataset.window.sessions;
  const byInput = {};
  for (const input of INPUTS) byInput[input] = { sessions, packaged: sessions, missing: 0 };
  for (const row of seal.dataset.inputs_short) {
    if (!byInput[row.input]) throw new Error(`the seal names an input outside the contract: ${row.input}`);
    byInput[row.input] = { sessions, packaged: sessions - row.missing, missing: row.missing };
  }
  const total = Object.values(byInput).reduce((sum, row) => sum + row.packaged, 0);
  if (Object.keys(byInput).length !== INPUTS.length || total !== seal.dataset.input_sessions_total) {
    throw new Error(`the seal's shortfall list does not tally: ${total} records against ${seal.dataset.input_sessions_total}`);
  }
  for (const input of seal.dataset.inputs_covering_every_session) {
    if (byInput[input].missing !== 0) throw new Error(`${input} is listed as covering every session and as short`);
  }
  return byInput;
}

const NOT_CLAIMED = Object.freeze([
  "that any factor is ready, any requirement satisfied or any model approved: every row keeps its own factor_ready false from the requirements record",
  "that a source is accepted: no route reaches source_accepted and every row keeps the requirements record's own access state",
  "that a clock is receipted: every clock stays reconstructed, so a complete input is complete in observations and not in provenance",
  "that an open gap is closed by being assigned: the assignment issues work and records no result",
  "that a missing value is zero: a session without a print stays absent",
  "that the six tasks have closed a gap because they were accepted: five of the six staged no value at all, and the one that did moved two inputs' coverage without making any factor ready",
  "that this table reads dataset version 10: the coverage rows are the version 9 coverage the tasks were issued against, and the phase_10 block is the only place the acceptance is read",
]);

/** One row per factor: the required data, the source on record, the coverage and the remaining gap. */
function rowOf(factor, feedFactor, packaged, tasks) {
  const inputs = factor.observations.filter((id) => id.startsWith("input:")).map((id) => id.slice("input:".length));
  for (const input of inputs) {
    if (!packaged[input]) throw new Error(`${factor.factor_id} reads input:${input}, which is not one of the nine declared inputs`);
  }

  const coverage = inputs.map((input) => ({
    declared_input: input,
    sessions_requested: packaged[input].sessions,
    packaged_sessions: packaged[input].packaged,
    missing_sessions: packaged[input].missing,
  }));
  const taskIds = FACTOR_TASKS[factor.factor_id] || [];
  return {
    factor_id: factor.factor_id,
    name: factor.name,
    chain_id: factor.chain_id,
    reconciled_role: factor.reconciled_role,
    requirement: {
      ids: factor.requirement.ids,
      state: factor.requirement.state,
      register_status: factor.requirement.register_status,
      collection_permitted: factor.requirement.collection_permitted,
      blocked_by: factor.requirement.blocked_by,
    },
    required_data: {
      observation_ids: factor.observations,
      declared_inputs: inputs,
      model_inputs_read: factor.model_inputs_read,
      shared_with_factors: factor.shared.with_factors,
    },
    definition_state: factor.definition_state,
    adjudication: {
      disposition: factor.adjudication.disposition,
      verdict: factor.adjudication.verdict,
      reason: factor.adjudication.reason,
    },
    source: {
      declared_label: feedFactor.declared_source ? feedFactor.declared_source.label : null,
      declared_source_confirmed: feedFactor.declared_source ? feedFactor.declared_source.confirmed === true : false,
      candidate: feedFactor.investigation.candidate,
      investigation_state: feedFactor.investigation.state,
      access_state: feedFactor.access.state,
      access_word: feedFactor.access.word,
      storage_state: feedFactor.storage_state,
      identity_established: feedFactor.identity_established,
      blocker: feedFactor.investigation.blocker,
    },
    coverage: {
      sessions_requested: packaged[INPUTS[0]].sessions,
      declared_inputs: coverage,
      stored_observations: feedFactor.collection.stored_observations,
      stored_series: feedFactor.collection.series,
      legs: (feedFactor.legs || []).map((leg) => ({
        series_key: leg.series_key,
        relationship: leg.relationship,
        rows: leg.stored.rows,
        inside_window: leg.stored.inside_window,
        first: leg.stored.first,
        last: leg.stored.last,
        note: leg.note,
      })),
    },
    gap: {
      reason_codes: factor.data_state.reason_codes,
      source_access_state: factor.data_state.source_access_state,
      blocked_by: factor.requirement.blocked_by,
      next_action: factor.requirement.next_action,
    },
    readiness: { factor_ready: factor.factor_ready, approved: factor.approved, v8_missing_sessions: factor.data_state.v8_missing_sessions },
    assigned: taskIds.map((taskId) => ({
      task_id: taskId,
      lane: tasks.find((task) => task.task_id === taskId).lane,
      assignment_id: ASSIGNMENT_ID,
    })),
    collection_open: taskIds.length > 0,
  };
}

/** The blockers the requirements record raises, grouped by the line it raises, with the factors it blocks. */
function blockersOf(rows) {
  const grouped = new Map();
  for (const row of rows) {
    for (const line of row.requirement.blocked_by) {
      if (!grouped.has(line)) grouped.set(line, []);
      grouped.get(line).push(row.factor_id);
    }
  }
  return [...grouped.entries()]
    .map(([blocker, factors]) => ({ blocked_by: blocker, factors }))
    .sort((a, b) => a.blocked_by.localeCompare(b.blocked_by));
}

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}

function build() {
  const requirements = readJson(REQUIREMENTS);
  const feed = readJson(FEED);
  const seal = readJson(SEAL_RECORD);
  const seal10 = readJson(PHASE_10_SEAL_RECORD);
  const resolutions = readJson(RESOLUTIONS);
  const sources = [
    hashSource(REQUIREMENTS, "the final requirements of 2026-12-21: what each factor requires and its state"),
    hashSource(FEED, "the collection feed: the source on record for each factor and what is stored"),
    hashSource(SEAL_RECORD, "the dataset version 9 seal record: the packaged coverage of each declared input, the basis the six tasks were issued against"),
    hashSource(PHASE_10_SEAL_RECORD, "the dataset version 10 seal record: the six filings accepted on 2026-12-24 and the coverage after the DQ-09 tail merge"),
    hashSource(RESOLUTIONS, "the factor resolutions: which disposition each acceptance leaves a factor in and the wording H1-A04 supersedes"),
  ];
  const packaged = packagedFromSeal(seal);
  const tasks = taskList(packaged, feed);
  const packaged10 = packagedFromSeal(seal10);
  const issuedIds = tasks.map((task) => task.task_id);
  if (JSON.stringify(issuedIds) !== JSON.stringify(seal10.acceptance.closed_tasks)) {
    throw new Error(
      `the acceptance of 2026-12-24 closes ${seal10.acceptance.closed_tasks.join(", ")} against the ${issuedIds.join(", ")} this table issued`
    );
  }
  const feedByCode = new Map(feed.factors.map((factor) => [factor.code, factor]));

  const rows = requirements.factors.map((factor) => {
    const feedFactor = feedByCode.get(factor.factor_id);
    if (!feedFactor) throw new Error(`${factor.factor_id} is required and the collection feed has no row for it`);
    return rowOf(factor, feedFactor, packaged, tasks);
  });
  if (rows.length !== requirements.counts.factors || feedByCode.size !== rows.length) {
    throw new Error(`the three records disagree on the factor count: ${rows.length} rows, ${feedByCode.size} feed rows, ${requirements.counts.factors} counted`);
  }

  const byState = {};
  for (const row of rows) byState[row.requirement.state] = (byState[row.requirement.state] || 0) + 1;
  for (const [state, count] of Object.entries(requirements.counts.requirement_states)) {
    if (byState[state] !== count) throw new Error(`${state}: ${byState[state]} factors against the ${count} the requirements record counts`);
  }
  const permitted = rows.filter((row) => row.requirement.collection_permitted).map((row) => row.factor_id);
  if (permitted.length !== requirements.counts.collection_permitted_factors) {
    throw new Error(`${permitted.length} collection-permitted factors against the ${requirements.counts.collection_permitted_factors} counted`);
  }

  const rowById = new Map(rows.map((row) => [row.factor_id, row]));
  const taskById = new Map(tasks.map((task) => [task.task_id, task]));
  if (taskById.size !== tasks.length) throw new Error("two tasks share an id");
  for (const [factorId, taskIds] of Object.entries(FACTOR_TASKS)) {
    if (!rowById.has(factorId)) throw new Error(`${factorId} is routed to ${taskIds.join(", ")} and is not a factor of the requirements record`);
    for (const taskId of taskIds) {
      if (!taskById.has(taskId)) throw new Error(`${factorId} is routed to ${taskId}, which is not issued here`);
      const task = taskById.get(taskId);
      if (!task.factors.includes(factorId)) throw new Error(`${factorId} is routed to ${taskId}, whose own factor list omits it`);
    }
  }
  for (const task of tasks) {
    for (const factorId of task.factors) {
      if (!(FACTOR_TASKS[factorId] || []).includes(task.task_id)) throw new Error(`${task.task_id} names ${factorId}, which is not routed back to it`);
      if (task.collects_values) {
        const row = rowById.get(factorId);
        if (!row || !row.requirement.collection_permitted) {
          throw new Error(`${task.task_id} collects values for ${factorId}, whose requirement does not permit collection`);
        }
      }
    }
  }

  const requested = seal.dataset.window.sessions;
  const packagedRecords = Object.values(packaged).reduce((sum, row) => sum + row.packaged, 0);
  const requested10 = seal10.dataset.window.sessions;
  const packagedRecords10 = Object.values(packaged10).reduce((sum, row) => sum + row.packaged, 0);
  const readingShort = rows.filter((row) => row.coverage.declared_inputs.some((c) => c.missing_sessions > 0)).map((row) => row.factor_id);
  const completeOnPackaged = rows
    .filter((row) => row.coverage.declared_inputs.length > 0 && row.coverage.declared_inputs.every((c) => c.missing_sessions === 0))
    .map((row) => row.factor_id);
  const noDeclaredInput = rows.filter((row) => row.coverage.declared_inputs.length === 0).map((row) => row.factor_id);
  const withStoredSeries = rows.filter((row) => row.coverage.stored_observations > 0).map((row) => row.factor_id);
  const collectionOpen = rows.filter((row) => row.collection_open).map((row) => row.factor_id);
  const permittedWithTask = permitted.filter((factorId) => rowById.get(factorId).collection_open);
  const permittedWithoutTask = permitted.filter((factorId) => !rowById.get(factorId).collection_open);
  const valuesTasks = tasks.filter((task) => task.collects_values).map((task) => task.task_id);
  const permittedWithValuesTask = permittedWithTask.filter((factorId) =>
    rowById.get(factorId).assigned.some((task) => taskById.get(task.task_id).collects_values)
  );

  const record = {
    schema_version: SCHEMA_VERSION,
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_factor_collection_table.js",
    purpose:
      "The dashboard's own table of the USD 25 factors: per factor the required data, the source on record, the historical coverage over the 521 trading sessions of 2024-12-02..2026-11-30 and the remaining gap, with the collection task each outstanding action is issued under.",
    authority: "research_only_no_rule_approved_no_pa1_signed_no_dataset_edited",
    sources,
    assignment: {
      id: ASSIGNMENT_ID,
      published_on: ASSIGNMENT_PUBLISHED_ON,
      note: ASSIGNMENT_NOTE,
      worker: "usd-25f-collection",
      tasks: tasks.map((task) => task.task_id),
      basis:
        "issued to the existing Data Gatherer window under the standing grants of data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json: existing subscriptions, free sources and stored history only, no purchase, no new account, no enquiry sent",
      prior_tasks: {
        register: "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json",
        register_note:
          "the register's own per-task status is as published on 2026-12-21 and is not rewritten here; the tasks below were accepted and closed on the seal record's own acceptance block",
        accepted_and_closed: seal.acceptance.closed_tasks,
        accepted_on: seal.acceptance.accepted_on,
        open_after_acceptance: seal.acceptance.open_after_acceptance,
      },
    },
    dataset_v9: {
      version: seal.dataset.version,
      seal_id: seal.dataset.seal_id,
      sealed_on: seal.dataset.sealed_on,
      readback_result: seal.dataset.readback_result,
      set_sha256: seal.dataset.set_sha256,
      inputs_declared: seal.dataset.inputs_declared,
      inputs_present: seal.dataset.inputs_present,
      inputs_absent: seal.dataset.inputs_absent,
      inputs_reproducing: seal.dataset.inputs_reproducing,
      inputs_covering_every_session: seal.dataset.inputs_covering_every_session,
      window: seal.dataset.window,
      records_requested: seal.dataset.inputs_declared * requested,
      records_packaged: packagedRecords,
      records_absent: seal.dataset.inputs_declared * requested - packagedRecords,
    },
    phase_10: {
      seal_record: PHASE_10_SEAL_RECORD,
      dataset_version: seal10.dataset.version,
      seal_id: seal10.dataset.seal_id,
      sealed_on: seal10.dataset.sealed_on,
      accepted_on: seal10.acceptance.accepted_on,
      set_sha256: seal10.dataset.set_sha256,
      readback_result: seal10.dataset.readback_result,
      inputs_declared: seal10.dataset.inputs_declared,
      inputs_present: seal10.dataset.inputs_present,
      inputs_absent: seal10.dataset.inputs_absent,
      inputs_reproducing: seal10.dataset.inputs_reproducing,
      inputs_covering_every_session: seal10.dataset.inputs_covering_every_session,
      inputs: packaged10,
      records_requested: seal10.dataset.inputs_declared * requested10,
      records_packaged: packagedRecords10,
      records_absent: seal10.dataset.inputs_declared * requested10 - packagedRecords10,
      closed_tasks: seal10.acceptance.closed_tasks,
      staged_into_v10: seal10.acceptance.staged_into_v10,
      filings: seal10.acceptance.filings.map((row) => ({
        task_id: row.task_id,
        lane: row.lane,
        factors: row.factors,
        submission_id: row.submission_id,
        decision: row.decision,
        counts: row.counts === undefined ? null : row.counts,
        finding: row.states,
      })),
      open_after_acceptance: seal10.acceptance.open_after_acceptance,
      coverage_after_filings: {
        extended: seal10.dataset.changes_from_v9 ? seal10.dataset.changes_from_v9.extended.map((row) => row.input) : [],
        carried_byte_for_byte: seal10.dataset.changes_from_v9 ? seal10.dataset.changes_from_v9.carried_byte_for_byte : [],
        note: seal10.dataset.changes_from_v9 ? seal10.dataset.changes_from_v9.note : null,
      },
      note:
        `the six tasks this table issued were filed under assignment ${ASSIGNMENT_ID} and accepted on ${seal10.acceptance.accepted_on} into dataset version ${seal10.dataset.version}; ` +
        `the tasks, the per-factor coverage rows, the dataset_v9 block and the blockers list above stay as issued against version 9 and are not rewritten, ` +
        "so this block is where the coverage after the acceptance is read from; only DQ-09 staged values and only spread and broad moved, and a factor that reads them is no more ready than it was",
    },
    calendar_sessions: {
      sessions: seal.calendar_sessions.sessions,
      by_state: seal.calendar_sessions.by_state,
      unknown_sessions: seal.calendar_sessions.unknown_dates.length,
      unknown_family_reasons: seal.calendar_sessions.unknown_family_reasons,
      note: seal.calendar_sessions.note,
      dates: "the 49 unknown dates are listed in the seal record's calendar_sessions.unknown_dates and are not repeated here",
    },
    inputs: packaged,
    tasks: tasks.map((task) => ({ ...task, assignment_id: ASSIGNMENT_ID })),
    factors: rows,
    summary: {
      factors: rows.length,
      sessions_requested: requested,
      by_requirement_state: byState,
      collection_permitted_factors: permitted,
      collection_permitted_with_a_task: permittedWithTask,
      collection_permitted_with_a_values_task: permittedWithValuesTask,
      collection_permitted_without_a_task: permittedWithoutTask,
      factors_reading_an_input_the_seal_leaves_short: readingShort,
      factors_whose_declared_inputs_cover_every_session: completeOnPackaged,
      factors_with_no_declared_input: noDeclaredInput,
      factors_with_a_stored_series: withStoredSeries,
      factors_without_a_stored_series: rows.filter((row) => row.coverage.stored_observations === 0).map((row) => row.factor_id),
      factors_with_collection_open: collectionOpen,
      factors_without_collection_open: rows.filter((row) => !row.collection_open).map((row) => row.factor_id),
      tasks_issued: tasks.length,
      tasks_that_collect_values: valuesTasks,
      tasks_that_collect_no_value: tasks.filter((task) => !task.collects_values).map((task) => task.task_id),
      no_task_note:
        "a factor with no task either reads an input the seal covers for every session, or its gap is a right, a licence, a clock, a research binding or an owner model decision that the requirements record raises rather than a collection this assignment may run; each row's gap.blocked_by names which",
      denominators:
        "a factor, a declared input, a session and a task are different denominators: they are never added together and no total across them is offered here",
    },
    blockers: blockersOf(rows),
    register_wording_superseded: {
      superseded_by: "H1-A04",
      read_from: RESOLUTIONS,
      rows: (resolutions.collection_requirements.factors || [])
        .filter((row) => row.register_wording_superseded)
        .map((row) => ({ factor_id: row.factor_id, wording: row.register_wording_superseded })),
      note:
        "the blockers list above is the final requirements record of 2026-12-21 reproduced, and that record is pinned by digest and was issued to the Data Gatherer; " +
        "its CAL-RULE-2 blocker line was written before amendment H1-A04 and is superseded in the resolutions record rather than edited in either place",
    },
    not_claimed: NOT_CLAIMED,
  };
  return record;
}

function main(argv) {
  const check = argv.includes("--check");
  const record = build();
  const text = `${JSON.stringify(record, null, 2)}\n`;
  const file = path.join(ROOT, TARGET);
  if (check) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      console.error(`drift: ${TARGET} is not what a fresh build produces`);
      return 1;
    }
    console.log(
      `${TARGET} is current (${record.summary.factors} factors, ${record.summary.tasks_issued} tasks, ` +
        `${record.dataset_v9.inputs_present}/${record.dataset_v9.inputs_declared} inputs, ${record.dataset_v9.records_packaged} of ${record.dataset_v9.records_requested} input records)`
    );
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    `wrote ${TARGET} ${Buffer.byteLength(text)} B sha256 ${sha256(Buffer.from(text, "utf8"))} — ${record.summary.factors} factors, ` +
      `${record.summary.tasks_issued} tasks (${record.summary.tasks_that_collect_values.join(", ")} collect values), ` +
      `${record.summary.factors_with_collection_open.length} factors with collection open, ` +
      `${record.dataset_v9.records_packaged} of ${record.dataset_v9.records_requested} input records sealed in dataset version ${record.dataset_v9.version}`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, taskList, FACTOR_TASKS, TARGET, SCHEMA_VERSION };
