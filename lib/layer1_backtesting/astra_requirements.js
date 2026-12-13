/**
 * The Astra requirements export: one self-contained, machine-readable file.
 *
 * The USD 25-factor research backtest cannot start from a conversation. Astra holds the source
 * entitlements, the publication clocks and the licence terms; the assignment register holds 62 requirement
 * rows and 13 unresolved questions; the collection feed holds what each of the 25 factors has actually
 * reached. Those are separate files in separate formats, and reconciling them by hand is how a question gets
 * asked twice and an answer gets applied to the wrong factor.
 *
 * This module assembles them into a single export, grouped by shared source route, addressed to whoever
 * actually owns each question, with one stable ask id per factor. Nothing here is retyped: every sentence in
 * the export is read from the artefact that already carries it - the register supplies the requirement
 * statement, its fields, clock and question; the feed supplies the access verdict, the storage position and
 * the recorded next action; the proxy binding and the amendment record supply the owner's approvals. The
 * build refuses when an artefact has moved underneath it.
 *
 * Four kinds of question are kept apart on purpose, because conflating them is what blocks a run:
 *
 *   - an Astra question is about a source, a clock, a licence or an instrument identity;
 *   - a coordinator decision is a rule the assignment document never defined;
 *   - a model question is a construction the model owner must declare before anything is collected;
 *   - an owner decision is a substitution or a policy the decision owner has already answered, and its
 *     record states exactly how far the answer reaches.
 *
 * There is no Astra transport in this checkout: no mailbox, no API, no shared store. The export is written
 * for the owner to relay by hand, and it says so in its own header rather than implying a delivery that did
 * not happen.
 *
 * Research only. Reads committed artefacts, writes nothing.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { ownerDecisions } = require("./owner_decisions");
const amendments = require("./h1_source_amendments");

const SCHEMA_VERSION = "usd-l1-astra-requirements-export-v1";
const EXPORT_ID = "ASTRA-REQ-USD-25F-20261211";
const EXPORT_VERSION = 1;
const CREATED_ON = "2026-12-11";
const ASSIGNMENT = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";

const PATHS = Object.freeze({
  feed: "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json",
  window: "data/usd-layer1-inputs/window-v1.json",
  register: `${ASSIGNMENT}/requirements.register.json`,
  inventory: `${ASSIGNMENT}/inventory/usd-25f-central-inventory.json`,
  binding: "data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json",
  run: "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json",
  ice: "data/usd-layer1-backtester/h1-v1/ice.json",
  gold: "data/usd-layer1-backtester/h1-v1/gold.json",
  rights: `${ASSIGNMENT}/acquisition/samples/rights-lane-matrix.json`,
});

/**
 * One topic per factor, and what that topic asks. The topic is fixed here rather than derived from prose, so
 * an ask id cannot silently change meaning when a sentence is edited. `F3-CLOCK` is the id the collection
 * feed already records ("Astra answers F3-CLOCK"), and it is the same id this export emits.
 */
const ASK_TOPIC = Object.freeze({
  F1: "IDENTITY",
  F2: "IDENTITY",
  F3: "CLOCK",
  F4: "IDENTITY",
  F5: "IDENTITY",
  F6: "RIGHTS",
  F7: "CLOCK",
  F8: "LABEL",
  F9: "IDENTITY",
  F10: "IDENTITY",
  F11: "LABEL",
  F12: "QUOTE",
  F13: "LABEL",
  F14: "CLOCK",
  F15: "STATE_SET",
  F16: "IDENTITY",
  F17: "GATE",
  F18: "IDENTITY",
  F19: "IDENTITY",
  F20: "IDENTITY",
  F21: "IDENTITY",
  F22: "RIGHTS",
  F23: "CALENDAR",
  F24: "CALENDAR",
  F25: "CLOCK",
});

const TOPICS = Object.freeze({
  IDENTITY: "Which named source, publisher and instrument define this input, and what identifies a revision of it.",
  CLOCK:
    "When the value becomes available to a reader at the 05:00 London cutoff, and how a vintage or a revision " +
    "is retrieved after the fact.",
  LABEL: "What this series may be called in a published result, and what may not stand in for it.",
  QUOTE: "The exact stamp, tolerance or declared window that makes a cutoff quote admissible.",
  RIGHTS:
    "The licence, the access route, the cost and the four usage lanes - retrieval and private research, " +
    "storage, public raw redistribution, public derived results - stated for this source.",
  CALENDAR:
    "The event universe: release families, components, importance classes, package ids, phase boundaries and " +
    "the reschedule records that make a changed schedule detectable.",
  STATE_SET: "The states a cross-asset measure takes, and the thresholds that separate them.",
  GATE: "Which state abstains, at what criticality, and what the run does with the abstention.",
});

const STATUS_VOCABULARY = Object.freeze({
  UNRESOLVED:
    "No authorised source, instrument or rule is established. The factor can be collected against nothing " +
    "and scored under nothing.",
  CONDITIONAL:
    "A source is established, but whether the run reads it is a decision that has not been taken.",
  FIXED: "The requirement is fixed by the assignment document; it needs no further source answer.",
});

/**
 * Who answers, read from the feed rather than assigned here. The feed records two things: the `owner` array -
 * who owes the next move - and a `next_action` sentence that usually opens with the party who speaks first
 * ("Astra answers F3-CLOCK", "Coordinator: ratify the window"). Both are read; neither is invented. A factor is
 * added to the Astra bucket when either the owner array or the next action names Astra, because a question that
 * mentions Astra is a question Astra has to answer even when the gatherer writes it down.
 */
const SPEAKS_FIRST = Object.freeze([
  { pattern: /^Owner and Astra\b/, to: ["owner", "astra"] },
  { pattern: /^Astra\b/, to: ["astra"] },
  { pattern: /^Coordinator\b/, to: ["coordinator"] },
  { pattern: /^Owner\b/, to: ["owner"] },
]);

function addressedTo(owner, nextAction) {
  const text = String(nextAction || "").trim();
  const matched = SPEAKS_FIRST.find((rule) => rule.pattern.test(text));
  const to = [];
  const add = (who) => {
    if (!who) return;
    if (!Object.prototype.hasOwnProperty.call(KIND_LEGEND, who)) {
      throw new Error(`the feed addresses ${JSON.stringify(who)}, which has no legend entry in this export`);
    }
    if (!to.includes(who)) to.push(who);
  };
  for (const who of owner || []) add(who);
  for (const who of matched ? matched.to : []) add(who);
  if (/\bAstra\b/.test(text)) add("astra");
  if (to.length === 0) throw new Error(`a factor names nobody: owner ${JSON.stringify(owner)}, next action "${text}"`);
  return to;
}

function readJson(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
}

function sha256(root, relative) {
  return crypto.createHash("sha256").update(fs.readFileSync(path.join(root, relative))).digest("hex");
}

function addresseeOf(nextAction) {
  const text = String(nextAction || "").trim();
  const matched = ADDRESSEE.find((rule) => rule.pattern.test(text));
  const to = matched ? matched.to.slice() : [];
  if (!to.includes("astra") && /\bAstra\b/.test(text)) to.push("astra");
  return to.length === 0 ? ["data-gatherer"] : to;
}

function requirementIndex(register) {
  const byId = new Map();
  for (const requirement of register.requirements) byId.set(requirement.id, requirement);
  return byId;
}

function questionIndex(register) {
  const byId = new Map();
  for (const question of register.unresolved_questions) byId.set(question.id, question);
  return byId;
}

/** The register row behind each factor, in the register's own words. No requirement is summarised here. */
function requirementRow(requirement) {
  return {
    id: requirement.id,
    category: requirement.category,
    status: requirement.status,
    question: requirement.question || null,
    statement: requirement.statement,
    fields: requirement.fields || [],
    frequency: requirement.frequency || null,
    clock: requirement.clock || null,
    revisions: requirement.revisions || null,
  };
}
/** One factor row: what the run needs, what state it is in, whose move it is, and where the words came from. */
function factorRow(factor, { requirements, questions }) {
  const requirementIds = (factor.evidence && factor.evidence.inventory_requirements) || [];
  if (requirementIds.length === 0) {
    throw new Error(`factor ${factor.code} names no register requirement; the export cannot cite a row it was not given`);
  }
  const rows = requirementIds.map((id) => {
    const requirement = requirements.get(id);
    if (!requirement) throw new Error(`factor ${factor.code} cites ${id}, which the register does not carry`);
    return requirementRow(requirement);
  });
  const questionId = factor.evidence ? factor.evidence.open_question : null;
  let question = null;
  if (questionId) {
    const found = questions.get(questionId);
    if (!found) throw new Error(`factor ${factor.code} cites question ${questionId}, which the register does not carry`);
    question = { id: found.id, text: found.question, source_refs: found.source_refs || [] };
  }
  const topic = ASK_TOPIC[factor.code];
  if (!topic) {
    throw new Error(
      `factor ${factor.code} has no ask topic; add it to ASK_TOPIC with the question the topic stands for ` +
        "rather than letting the id change meaning"
    );
  }
  if (!TOPICS[topic]) throw new Error(`factor ${factor.code}: topic ${topic} has no definition in TOPICS`);
  return {
    code: factor.code,
    name: factor.name,
    ask_id: `${factor.code}-${topic}`,
    topic,
    topic_question: TOPICS[topic],
    addressed_to: addressedTo(factor.owner, factor.next_action),
    register_question: question,
    requirements: rows,
    required_input: factor.required_input,
    declared_source: factor.declared_source,
    routes: factor.evidence.source_routes || [],
    access: { state: factor.access.state, rag: factor.access.rag, word: factor.access.word },
    storage: {
      state: factor.collection.state,
      stored_observations: factor.collection.stored_observations,
      packaged_sessions: factor.collection.packaged_sessions,
      requested_sessions: factor.collection.requested_sessions,
      dataset_version: factor.collection.dataset_version,
      words: factor.collection.words,
    },
    engine_input: { state: factor.engine_input.state, word: factor.engine_input.word },
    research_stage: factor.research_stage,
    model_decision_open: Boolean(factor.open_model_decision),
    recorded_owner: factor.owner,
    recorded_next_action: factor.next_action,
    evidence: factor.evidence,
  };
}

/** One route row: the shared source, its access verdict, and every factor that reads it. */
function routeRow(route, { factorsByCode, rights }) {
  const asks = route.factors.map((code) => {
    const factor = factorsByCode.get(code);
    if (!factor) throw new Error(`route ${route.id} names factor ${code}, which the feed does not carry`);
    return {
      ask_id: factor.ask_id,
      factor: code,
      topic: factor.topic,
      addressed_to: factor.addressed_to,
      requirement_status: factor.requirements[0].status,
    };
  });
  return {
    route_id: route.id,
    title: route.title,
    provider: route.provider,
    access: {
      checked: route.access.checked,
      verdict: route.access.verdict,
      evidence: route.access.evidence,
      tested: route.access.tested,
      answered: route.access.answered,
      requested_sample_returned: route.access.requested_sample_returned,
      test_evidence: route.access.test_evidence || null,
      source_accepted: route.access.source_accepted,
      source_words: route.access.source_words,
      stage: route.access.stage,
    },
    factors: route.factors.slice(),
    requirements: (route.requirements || []).slice(),
    asks,
    rights_question: {
      question_id: "Q-11",
      question:
        "What are the licence, access route, cost and redistribution terms for this source, and which rows may be " +
        "committed versus kept outside Git?",
      lanes: rights.lanes.slice(),
      policy: rights.policy,
      owner_approval_is_not_third_party_permission: rights.owner_approval_is_not_third_party_permission,
    },
    collection: route.collection,
    engine_input: route.engine_input,
    research_stage: route.research_stage,
    recorded_owner: route.owner,
    recorded_next_action: route.next_action,
  };
}


/**
 * The owner answers in force, each projected from the record that granted it. OD-6 and OD-7 come from
 * `owner_decisions.js`, H1-A03 from the amendment module, and the DXY reach from the version binding, so this
 * export cannot state an approval more broadly than the record that carries it.
 */
function ownerApprovals(binding) {
  const decisions = ownerDecisions({});
  const byId = new Map(decisions.map((decision) => [decision.id, decision]));
  const od6 = byId.get("OD-6");
  const od7 = byId.get("OD-7");
  const gold = amendments.describe().find((amendment) => amendment.id === "H1-A03");
  if (!od6 || !od7) throw new Error("owner_decisions.js no longer carries OD-6 and OD-7; re-read it before exporting");
  if (!gold) throw new Error("h1_source_amendments.js no longer carries H1-A03; re-read it before exporting");
  return [
    {
      id: od6.id,
      kind: "instrument_substitution",
      dated_on: "2026-12-10",
      status: od6.status,
      covers_factor_inputs: ["PROXY_BROKER_DXY"],
      version: binding.version,
      variant: binding.variant,
      label: binding.label,
      lineage: binding.lineage,
      preserves: binding.preserves.slice(),
      decision: od6.decision,
      quoted: od6.quoted.slice(),
      scope: binding.owner_decision.scope,
      does_not_license: binding.owner_decision.does_not_license.slice(),
      effect: od6.effect.slice(),
      record: od6.records_in,
      evidence: od6.evidence.map((row) => ({ ...row })),
    },
    {
      id: gold.id,
      kind: gold.kind,
      dated_on: gold.decided_on,
      status: gold.status,
      covers_factor_inputs: [gold.input],
      version: gold.version,
      preserves: gold.preserves,
      decision: gold.decision,
      replaces: { ...gold.replaces },
      amended_to: { ...gold.amended_to },
      instrument: { ...gold.instrument },
      differences: gold.differences.slice(),
      limitations: gold.limitations.slice(),
      record: "lib/layer1_backtesting/h1_source_amendments.js",
      evidence: [
        { path: "data/usd-layer1-backtester/h1-v1/gold.json", field: "report" },
        { path: "data/usd-layer1-backtester/h1-v1/gold.json", field: "amendment" },
      ],
    },
    {
      id: od7.id,
      kind: "retention_policy",
      dated_on: "2026-12-11",
      status: od7.status,
      covers_factor_inputs: [],
      decision: od7.decision,
      effect: od7.effect.slice(),
      does_not_license: od7.does_not_license,
      record: "lib/layer1_backtesting/owner_decisions.js",
      evidence: od7.evidence.map((row) => ({ ...row })),
    },
  ];
}

/**
 * What the two source approvals do *not* reach. Both are scoped to one variant, and the export states that
 * scope beside them so a reader cannot apply either to the official requirement or to a second instrument.
 */
function nonBlockingStatements({ binding, factorsByCode, requirements }) {
  const dxyRows = binding.requirements_binding.rows;
  for (const row of dxyRows) {
    const requirement = requirements.get(row.requirement);
    if (!requirement) throw new Error(`the proxy binding cites ${row.requirement}, which the register does not carry`);
    if (requirement.status !== row.register_status) {
      throw new Error(
        `the proxy binding records ${row.requirement} as ${row.register_status}; the register now reads ` +
          `${requirement.status}. An approval that moved a requirement row has to be re-read, not exported`
      );
    }
    if (row.closes_requirement !== false) throw new Error(`${row.requirement} is now closed by the proxy; re-read the binding`);
  }
  const goldRequirements = factorsByCode.get("F6").requirements.map((requirement) => requirement.id);
  return [
    {
      statement: "An ICE cash DXY licence is non-blocking for this variant only.",
      applies_to: binding.variant,
      because: `OD-6 binds the labelled ${binding.label} lane and states that no ICE purchase or enquiry is needed for this variant.`,
      official_requirements_stay: dxyRows.map((row) => ({ id: row.requirement, status: row.register_status })),
      does_not_extend_to: [
        "the official variant, test 1 or its published history",
        "any ICE dividend, futures or index series other than the cash dollar index",
        "reporting a broker figure as the ICE cash index",
      ],
    },
    {
      statement: "An LBMA Gold Price licence is non-blocking for this variant only.",
      applies_to: binding.variant,
      because:
        "H1-A03 binds the owner-approved OANDA XAU_USD one-hour candle as the gold input and names it a broker " +
        "quote everywhere it is used.",
      official_requirements_stay: goldRequirements.map((id) => ({ id, status: requirements.get(id).status })),
      does_not_extend_to: [
        "an auction print, a COMEX settlement or any other bullion instrument",
        "any other licensed benchmark, including the credit index behind F22",
      ],
    },
  ];
}
/** The report a bundle carries about itself, read from the path the run records for it. */
function bundleReport(root, input) {
  if (!input.bundle) {
    if (input.bundle_present) throw new Error(`input ${input.key} claims a bundle but records no path`);
    return null;
  }
  const exists = fs.existsSync(path.join(root, input.bundle));
  if (Boolean(input.bundle_present) !== exists) {
    throw new Error(
      `input ${input.key}: the run records bundle_present ${input.bundle_present} but ${input.bundle} ` +
        `${exists ? "exists" : "does not exist"}`
    );
  }
  if (!exists) return null;
  const document = readJson(root, input.bundle);
  if (!document.report) throw new Error(`input ${input.key}: ${input.bundle} carries no report block`);
  return { path: input.bundle, report: document.report };
}

/**
 * The days the run keeps without a value. OD-7 requires the incomplete session to stay in the run, so the export
 * publishes why each input is short, per input, rather than as one total. Every count is read from the run's own
 * coverage block and cross-checked against the bundle each input points at. Where a bundle records no reason at
 * all, the export says so and lists the input: a reader needs to know that the reason requirement is only met for
 * part of the run, and the build must not invent the missing reasons to look complete.
 */
function incompleteDays({ root, run }) {
  const coverage = run.coverage;
  const missing = coverage.missing_by_input || {};
  const rows = run.inputs.map((input) => {
    const without = input.sessions_without_a_value;
    if (input.sessions_with_a_value + without !== coverage.sessions) {
      throw new Error(
        `input ${input.key} accounts for ${input.sessions_with_a_value} + ${without} sessions, not the run's ` +
          `${coverage.sessions}; a day has been lost or counted twice`
      );
    }
    if (missing[input.key] !== without) {
      throw new Error(
        `input ${input.key} reports ${without} sessions without a value but coverage.missing_by_input records ` +
          `${missing[input.key]}; the two disagree`
      );
    }
    const bundled = bundleReport(root, input);
    const report = bundled ? bundled.report : null;
    const windowScoped = Boolean(report) && report.sessions === coverage.sessions;
    const reasonKind = report && Object.keys(report.excluded_by_reason || {}).length > 0 ? "excluded_by_reason" : null;
    const blockedKind =
      !reasonKind && report && Object.keys(report.blocked_by_reason || {}).length > 0 ? "blocked_by_reason" : null;
    const kind = reasonKind || blockedKind;
    const reasonCodes = kind ? report[kind] : null;
    const reasonTotal = reasonCodes
      ? Object.values(reasonCodes).reduce((sum, count) => sum + count, 0)
      : null;
    const reasonSample = report && Array.isArray(report.excluded_sample) ? report.excluded_sample.slice(0, 3) : null;
    if (report) {
      if (report.excluded !== undefined && report.sessions - report.excluded !== report.records) {
        throw new Error(
          `the ${input.key} bundle's own count does not reconcile: ${report.sessions} - ${report.excluded} != ` +
            `${report.records}`
        );
      }
      if (windowScoped) {
        // A window-scoped bundle must hold exactly the sessions the run credits it with, and its reasons must be the
        // window's reasons.
        if (report.records !== input.sessions_with_a_value) {
          throw new Error(
            `input ${input.key} carries ${input.sessions_with_a_value} sessions but its bundle holds ${report.records}`
          );
        }
        if (reasonCodes && reasonTotal !== without) {
          throw new Error(
            `the ${input.key} bundle is scoped to the run's window but its reasons cover ${reasonTotal} sessions, ` +
              `not the ${without} the run misses`
          );
        }
      } else if (input.sessions_with_a_value > report.records) {
        throw new Error(
          `input ${input.key} is credited with ${input.sessions_with_a_value} sessions but its bundle holds only ` +
            `${report.records} records`
        );
      }
    }
    const scope = kind ? (windowScoped ? "run_window" : "bundle_tape") : null;
    let reasonNote = null;
    if (!kind) {
      reasonNote =
        "the bundle counts its own sessions but records no exclusion or block reason, so the shortfall is not " +
        "itemised per session anywhere in this checkout; OD-7 asks for a per-input reason and none is recorded";
    } else if (scope === "bundle_tape") {
      reasonNote =
        `the ${input.key} bundle's reasons cover its own ${report.sessions}-session tape, on which ${report.excluded} ` +
        `sessions were excluded; the run's window misses ${without} sessions and no window-scoped breakdown is ` +
        "recorded, so these codes name the causes but do not tally to the window in which the run is short";
    }
    return {
      key: input.key,
      instrument: input.instrument,
      proxy: input.proxy,
      bundle: input.bundle,
      bundle_present: input.bundle_present,
      sessions_with_a_value: input.sessions_with_a_value,
      sessions_without_a_value: without,
      share_without_a_value: Number((without / coverage.sessions).toFixed(4)),
      rule: input.rule,
      bundle_meta: input.bundle_meta || null,
      bundle_report: report
        ? {
            path: bundled.path,
            sessions: report.sessions,
            records: report.records,
            excluded: report.excluded === undefined ? null : report.excluded,
            blocked: report.blocked === undefined ? null : report.blocked,
          }
        : null,
      reason_kind: kind,
      reason_scope: scope,
      reason_recorded: Boolean(kind),
      reason_codes: reasonCodes,
      reason_counts_total: reasonTotal,
      reason_tallies_to_window: scope === "run_window",
      reason_sample: reasonSample,
      reason_sample_size: reasonSample ? reasonSample.length : null,
      reason_note: reasonNote,
    };
  });
  for (const [key, count] of Object.entries(missing)) {
    if (!rows.some((row) => row.key === key)) {
      throw new Error(`coverage.missing_by_input names input ${key}, which the run's input list does not carry`);
    }
    if (!Number.isInteger(count)) throw new Error(`coverage.missing_by_input.${key} is not a whole number of sessions`);
  }
  const total = rows.reduce((sum, row) => sum + row.sessions_without_a_value, 0);
  const short = rows.filter((row) => row.sessions_without_a_value > 0);
  const tallied = short.filter((row) => row.reason_tallies_to_window);
  const tapeScoped = short.filter((row) => row.reason_scope === "bundle_tape");
  const unexplained = short.filter((row) => !row.reason_recorded);
  const coverageSentence = (() => {
    if (short.length === tallied.length) return "every short input records why it is short, in the run's own window";
    const parts = [];
    if (tallied.length) parts.push(`${tallied.length} record reasons that tally to the window`);
    if (tapeScoped.length) {
      parts.push(`${tapeScoped.length} record reasons over a wider tape than the window (${tapeScoped.map((r) => r.key).join(", ")})`);
    }
    if (unexplained.length) parts.push(`${unexplained.length} record no reason at all (${unexplained.map((r) => r.key).join(", ")})`);
    return `${short.length} of ${rows.length} inputs are short: ${parts.join("; ")}`;
  })();
  return {
    policy: "OD-7",
    policy_statement:
      "Incomplete sessions stay in the run. No gap is filled, no session is dropped from a denominator, and every " +
      "input publishes how many sessions it lacks and why.",
    unit:
      "one row per input series the run bundles, not one row per factor: several factors read the same series, so " +
      "a short series shortens every factor built on it",
    sessions: coverage.sessions,
    inputs: rows.length,
    inputs_with_missing_sessions: short.length,
    inputs_with_recorded_reasons: short.filter((row) => row.reason_recorded).map((row) => row.key),
    inputs_with_window_scoped_reasons: tallied.map((row) => row.key),
    inputs_with_tape_scoped_reasons: tapeScoped.map((row) => row.key),
    inputs_without_recorded_reasons: unexplained.map((row) => row.key),
    reason_coverage: coverageSentence,
    total_sessions_without_a_value: total,
    rows,
  };
}

const ARTEFACT_NOTES = Object.freeze({
  feed: "the collection feed: per-factor access, storage and next action",
  window: "the window the run measures over, with its calendar",
  register: "the assignment register: its requirement rows and open questions",
  inventory: "the central inventory: which artefact carries which factor",
  binding: "the labelled DXY proxy version and its owner decision",
  run: "the executed H1 run: coverage, inputs and per-input missing-session counts",
  ice: "the DXY bundle report: records, exclusions and exclusion reasons",
  gold: "the gold bundle report: records, exclusions and the H1-A03 amendment",
  rights: "the rights lane matrix recorded for the feeds already assessed",
});

/** Every artefact the export rests on, digested once even when two keys name the same file. */
function supportingArtefacts(root, run) {
  const rows = [];
  const seen = new Map();
  const push = (key, relative, what) => {
    if (seen.has(relative)) {
      seen.get(relative).also_known_as.push(key);
      return;
    }
    const row = { key, path: relative, what, sha256: sha256(root, relative), also_known_as: [] };
    seen.set(relative, row);
    rows.push(row);
  };
  for (const key of Object.keys(PATHS)) push(key, PATHS[key], ARTEFACT_NOTES[key]);
  for (const input of run.inputs || []) {
    if (!input.bundle) continue;
    push(`input:${input.key}`, input.bundle, `the ${input.key} bundle: ${input.instrument}`);
  }
  return rows;
}
const KIND_LEGEND = Object.freeze({
  astra: "A source, clock, licence or instrument-identity question only Astra can answer.",
  coordinator: "A rule the assignment document never defined; the coordinator decides it.",
  owner: "A substitution or policy the decision owner has already answered; the record states its reach.",
  model: "A construction the model owner must declare before anything is collected.",
  "data-gatherer": "A step this checkout performs itself; no external answer is needed.",
});

/** Every register row, verbatim, with a count per status. Nothing is filtered: a reader can see what is fixed. */
function requirementSummary(register) {
  const rows = register.requirements.map((requirement) => ({
    id: requirement.id,
    category: requirement.category,
    status: requirement.status,
    question: requirement.question || null,
    statement: requirement.statement,
    chains: requirement.chains || [],
  }));
  const byStatus = {};
  for (const row of rows) byStatus[row.status] = (byStatus[row.status] || 0) + 1;
  return {
    count: rows.length,
    by_status: byStatus,
    open_questions: register.unresolved_questions.map((question) => ({
      id: question.id,
      question: question.question,
      blocks: question.blocks || [],
      source_refs: question.source_refs || [],
    })),
    rows,
  };
}

function buildExport(options = {}) {
  const root = options.root || path.resolve(__dirname, "..", "..");
  const feed = readJson(root, PATHS.feed);
  const register = readJson(root, PATHS.register);
  const binding = readJson(root, PATHS.binding);
  const run = readJson(root, PATHS.run);

  const requirements = requirementIndex(register);
  const questions = questionIndex(register);

  if (feed.factors.length !== 25) throw new Error(`the feed carries ${feed.factors.length} factors, not 25`);
  if (typeof feed.backtest.requirements === "number" && feed.backtest.requirements !== register.requirements.length) {
    throw new Error(
      `the feed counts ${feed.backtest.requirements} requirements; the register carries ` +
        `${register.requirements.length}. Re-read the register before exporting`
    );
  }
  if (typeof feed.backtest.window === "object" && feed.backtest.window.sessions !== run.window.sessions) {
    throw new Error(`the feed measures ${feed.backtest.window.sessions} sessions; the run measures ${run.window.sessions}`);
  }

  const factors = feed.factors.map((factor) => factorRow(factor, { requirements, questions }));
  const codes = factors.map((factor) => factor.code);
  if (new Set(codes).size !== codes.length) throw new Error("the feed carries a factor code twice");
  const askIds = factors.map((factor) => factor.ask_id);
  if (new Set(askIds).size !== askIds.length) throw new Error("two factors resolved to the same ask id");
  const factorsByCode = new Map(factors.map((factor) => [factor.code, factor]));

  const routes = feed.routes.map((route) => routeRow(route, { factorsByCode, rights: binding.rights }));
  const routesById = new Map(routes.map((route) => [route.route_id, route]));
  for (const factor of factors) {
    for (const routeId of factor.routes) {
      const route = routesById.get(routeId);
      if (!route) throw new Error(`factor ${factor.code} cites route ${routeId}, which the feed does not list`);
      if (!route.factors.includes(factor.code)) {
        throw new Error(`factor ${factor.code} cites route ${routeId}, which does not cite it back; the feed disagrees with itself`);
      }
    }
  }
  for (const route of routes) {
    if (route.factors.length === 0) throw new Error(`route ${route.route_id} names no factor; it has nothing to answer`);
    if (route.asks.length !== route.factors.length) throw new Error(`route ${route.route_id} lost an ask while grouping`);
    for (const code of route.factors) {
      if (!factorsByCode.get(code).routes.includes(route.route_id)) {
        throw new Error(`route ${route.route_id} lists ${code}, which does not cite it back`);
      }
    }
  }

  const byAddressee = {};
  for (const factor of factors) {
    for (const who of factor.addressed_to) (byAddressee[who] = byAddressee[who] || []).push(factor.ask_id);
  }


  const exported = {
    header: {
      schema_version: SCHEMA_VERSION,
      export_id: EXPORT_ID,
      export_version: EXPORT_VERSION,
      created_on: CREATED_ON,
      title: "USD 25-factor research backtest - source requirements for Astra",
      research_only: true,
      target_file: "data/usd-layer1-inputs/astra-requirements-export-v1.json",
      relay: "the owner, by hand",
      transport:
        "none in this checkout: no mailbox, API or shared store is configured, so this file is relayed by the " +
        "owner and nothing here claims a delivery",
      scope: {
        backtest: feed.backtest.id,
        variant: binding.variant,
        binding_version: binding.version,
        factors: factors.length,
        routes: routes.length,
        requirements: register.requirements.length,
        open_questions: register.unresolved_questions.length,
        sessions: run.window.sessions,
        window: run.window,
      },
      how_to_answer: [
        "Quote the ask_id you are answering, e.g. F3-CLOCK, so the answer lands on one factor and not on a paragraph.",
        "Answer every part of the register statement: a source, a clock and a licence are three separate answers.",
        "State the route you would authorise, and whether the cost and the redistribution terms are already held.",
        "Say plainly what you cannot answer, or which answer needs a licence or a package this checkout does not have.",
      ],
    },
    kind_legend: KIND_LEGEND,
    vocabulary: { statuses: STATUS_VOCABULARY, topics: TOPICS },
    selected_run_status: {
      exported_for: binding.variant,
      binding_version: binding.version,
      executed_run: { path: PATHS.run, model: run.model, window: run.window },
      engine_handoff: binding.engine_handoff,
      variant_performance_run_executed:
        typeof binding.engine_handoff.full_performance_backtest_run === "boolean"
          ? binding.engine_handoff.full_performance_backtest_run
          : null,
    },
    owner_approvals: ownerApprovals(binding),
    non_blocking: nonBlockingStatements({ binding, factorsByCode, requirements }),
    incomplete_days: incompleteDays({ root, run }),
    requirements: requirementSummary(register),
    factors,
    routes,
    grouped: {
      by_addressee: byAddressee,
      open_model_decisions: factors
        .filter((factor) => factor.model_decision_open)
        .map((factor) => ({ ask_id: factor.ask_id, recorded_owner: factor.recorded_owner })),
      no_astra_action: factors.filter((factor) => !factor.addressed_to.includes("astra")).map((factor) => factor.ask_id),
    },
    supporting_artefacts: supportingArtefacts(root, run),
  };
  exported.validation = validateExport(exported);
  return exported;
}


const ASK_ID = /^F\d{1,2}-[A-Z_]+$/;

/**
 * The export is only useful if a reader can act on every row. This refuses to hand back a file with a factor
 * that names nobody, a route with no rights lanes, an approval that does not say how far it reaches, or an
 * input whose missing sessions do not add up to the window. It returns its checks so a caller can print them
 * rather than trusting a silent pass.
 */
function validateExport(exported) {
  const problems = [];
  const checks = [];
  const note = (name, detail) => checks.push({ check: name, result: "pass", detail });
  const record = (name, result, detail) => checks.push({ check: name, result, detail });

  if (!exported.header || exported.header.schema_version !== SCHEMA_VERSION) {
    problems.push("header.schema_version is missing or wrong");
  }
  if (!exported.header.how_to_answer || exported.header.how_to_answer.length < 4) {
    problems.push("header.how_to_answer is too short to be usable");
  }
  note("header", `${exported.header.export_id} v${exported.header.export_version} dated ${exported.header.created_on}`);

  if (exported.factors.length !== 25) problems.push(`the export carries ${exported.factors.length} factors, not 25`);
  for (const factor of exported.factors) {
    if (!ASK_ID.test(factor.ask_id)) problems.push(`${factor.code}: ask id ${factor.ask_id} is not of the form F<n>-TOPIC`);
    if (!TOPICS[factor.topic]) problems.push(`${factor.code}: topic ${factor.topic} has no definition`);
    if (!factor.addressed_to || factor.addressed_to.length === 0) problems.push(`${factor.code}: nobody is addressed`);
    for (const who of factor.addressed_to) if (!KIND_LEGEND[who]) problems.push(`${factor.code}: addressee ${who} has no legend entry`);
    if (factor.requirements.length === 0) problems.push(`${factor.code}: no register requirement is cited`);
    if (!factor.recorded_next_action) problems.push(`${factor.code}: no recorded next action`);
    if (!factor.storage || !factor.storage.state) problems.push(`${factor.code}: no storage state`);
    if (!STATUS_VOCABULARY[factor.requirements[0].status]) {
      problems.push(`${factor.code}: requirement status ${factor.requirements[0].status} is outside the vocabulary`);
    }
  }
  note("factors", `${exported.factors.length} factors, ${new Set(exported.factors.map((f) => f.ask_id)).size} distinct ask ids`);

  for (const route of exported.routes) {
    if (!route.access || !route.access.verdict) problems.push(`route ${route.route_id}: no access verdict`);
    if (route.asks.length === 0) problems.push(`route ${route.route_id}: no ask`);
    if (!route.rights_question || route.rights_question.lanes.length === 0) {
      problems.push(`route ${route.route_id}: no rights lanes recorded`);
    }
    if (!route.recorded_next_action) problems.push(`route ${route.route_id}: no recorded next action`);
  }
  note("routes", `${exported.routes.length} routes carrying ${exported.routes.reduce((sum, r) => sum + r.asks.length, 0)} asks`);

  if (exported.requirements.count !== exported.requirements.rows.length) {
    problems.push("the requirement count does not match the rows carried");
  }
  note("requirements", `${exported.requirements.count} rows: ${JSON.stringify(exported.requirements.by_status)}`);

  const approved = exported.owner_approvals.map((approval) => approval.id);
  for (const id of ["OD-6", "OD-7", "H1-A03"]) if (!approved.includes(id)) problems.push(`owner approval ${id} is missing from the export`);
  for (const approval of exported.owner_approvals) {
    if (!approval.record) problems.push(`owner approval ${approval.id}: no record path`);
    const says = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value && Object.keys(value).length > 0));
    if (!says(approval.effect) && !says(approval.differences)) {
      problems.push(`owner approval ${approval.id}: no stated effect`);
    }
  }
  note("owner_approvals", approved.join(", "));

  const days = exported.incomplete_days;
  if (days.rows.length !== days.inputs) problems.push("the incomplete-day rows do not match the input count");
  for (const row of days.rows) {
    if (row.sessions_with_a_value + row.sessions_without_a_value !== days.sessions) {
      problems.push(`input ${row.key}: the session counts do not add up to ${days.sessions}`);
    }
    if (!row.rule) problems.push(`input ${row.key}: no rule for what the run does with a missing session`);
    if (typeof row.reason_recorded !== "boolean") problems.push(`input ${row.key}: no statement of whether its reasons are recorded`);
    if (row.reason_recorded && (!row.reason_codes || Object.keys(row.reason_codes).length === 0)) {
      problems.push(`input ${row.key}: claims recorded reasons but carries no reason codes`);
    }
    if (!row.reason_recorded && (!row.reason_note || row.reason_scope !== null)) {
      problems.push(`input ${row.key}: no recorded reason, so it must carry a note and no claimed scope`);
    }
    if (row.reason_recorded && !row.reason_note && !row.reason_tallies_to_window) {
      problems.push(`input ${row.key}: its reasons do not tally to the window and it does not say so`);
    }
    if (row.reason_tallies_to_window && row.reason_counts_total !== row.sessions_without_a_value) {
      problems.push(`input ${row.key}: claims window-scoped reasons that do not add up to the sessions it misses`);
    }
  }
  if (days.policy !== "OD-7") problems.push("the incomplete-day policy does not cite OD-7");
  note(
    "incomplete_days",
    `${days.inputs_with_missing_sessions} of ${days.inputs} inputs short, ${days.total_sessions_without_a_value} ` +
      `session-slots without a value over ${days.sessions} sessions`
  );
  const bucketed = new Set([
    ...days.inputs_with_window_scoped_reasons,
    ...days.inputs_with_tape_scoped_reasons,
    ...days.inputs_without_recorded_reasons,
  ]);
  if (bucketed.size !== days.inputs_with_missing_sessions) {
    problems.push("the reason coverage does not account for every short input exactly once");
  }
  if (days.inputs_with_recorded_reasons.length !== days.inputs_with_window_scoped_reasons.length + days.inputs_with_tape_scoped_reasons.length) {
    problems.push("the inputs said to record reasons are not the inputs said to record window- or tape-scoped reasons");
  }
  const reasonsWhole =
    days.inputs_without_recorded_reasons.length === 0 && days.inputs_with_tape_scoped_reasons.length === 0;
  record("incomplete_day_reasons", reasonsWhole ? "pass" : "open", days.reason_coverage);

  for (const artefact of exported.supporting_artefacts) {
    if (!/^[0-9a-f]{64}$/.test(artefact.sha256)) problems.push(`artefact ${artefact.path}: no sha256 digest`);
  }
  note("supporting_artefacts", `${exported.supporting_artefacts.length} artefacts digested`);

  if (!exported.non_blocking || exported.non_blocking.length === 0) problems.push("no non-blocking statement is recorded");
  for (const statement of exported.non_blocking || []) {
    if (!statement.applies_to) problems.push(`non-blocking statement "${statement.statement}" names no variant`);
    if (!statement.official_requirements_stay || statement.official_requirements_stay.length === 0) {
      problems.push(`non-blocking statement "${statement.statement}" does not say which requirement rows stay open`);
    }
  }
  note("non_blocking", `${(exported.non_blocking || []).length} statements, each scoped to ${exported.header.scope.variant}`);

  if (problems.length > 0) throw new Error(`the export is not complete:\n - ${problems.join("\n - ")}`);
  return { ok: true, checks };
}

module.exports = {
  buildExport,
  validateExport,
  PATHS,
  ASK_TOPIC,
  TOPICS,
  STATUS_VOCABULARY,
  KIND_LEGEND,
  SCHEMA_VERSION,
  EXPORT_ID,
};
