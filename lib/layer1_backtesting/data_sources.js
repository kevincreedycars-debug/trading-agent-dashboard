"use strict";

/**
 * Historical data sources: one row per source the selected model needs, built from the artefacts that already
 * record it.
 *
 * This module is the panel behind Backtest Engine v2 · configurable inputs · historical data. It does not own a
 * list of sources: the rows are the contract's declared series, the required-for column is the contract's own
 * factor and input joins, the access column is the gatherer's access findings, the collection column is the
 * measured session coverage, and the engine-connection column is the engine's own access record joined to the
 * dataset files the published run says it consumed. A source the artefacts do not describe is published as
 * "Not yet reported" with a null count, never as zero collected.
 *
 * Five things are kept apart on purpose, because collapsing any two of them overstates what is known:
 *
 *   1. source approval   - has anyone approved this source for this use? The gatherer records access findings,
 *                          not approvals, so an approachable endpoint is not an approved source.
 *   2. access            - can it be reached at all, and under what licence or failure.
 *   3. collection        - how many of the requested sessions carry a fresh, clocked value.
 *   4. verification      - is there a receipt proving the value was in hand at 05:00, or only a reconstruction.
 *   5. engine connection - did the published run's own input path select and consume this dataset version?
 *                          A deployed workflow, a Supabase view or a read-back test is not this evidence.
 *
 * Research only. Nothing here reads the network, a warehouse or a production path.
 */

const SCHEMA_VERSION = "usd-l1-data-sources-v1";

/** The words a missing measurement is reported with. It is never a zero. */
const NOT_REPORTED = "Not yet reported";

/**
 * The join between the gatherer's access findings and this repository's series ids.
 *
 * The gatherer records findings per approach ("public macro on FRED/ALFRED/Treasury"), the contract records
 * series. This table is the join key and nothing else: a series absent from it is reported as an unreported
 * finding rather than inheriting somebody else's answer, and `buildChecks` fails if a key here does not exist
 * in the gatherer artefact.
 */
const ACCESS_FINDING_BY_SERIES = Object.freeze({
  cboe_vix_close: "cboe_vix_public",
  h15_dgs2: "public_macro_fred_alfred_treasury",
  treasury_real_yield_10y: "public_macro_fred_alfred_treasury",
  derived_us_de_2y_spread: "public_macro_fred_alfred_treasury",
  h10_broad_dollar: "public_macro_fred_alfred_treasury",
  h10_usdjpy: "public_macro_fred_alfred_treasury",
  h10_usdchf: "public_macro_fred_alfred_treasury",
  ice_dxy_0500_fixing: "official_dxy_cash",
  lbma_gold_pm_usd: "gold",
  nasdaq_qqq_official_close: "qqq",
  us_release_schedule: "schedule_vintages",
  us_economic_surprise: "historical_consensus"
});

/**
 * The open decisions that are about a source: its identity, its reachability, its collection or its parsing.
 *
 * A model-rule decision is not in this table. U10 asks for a unit and an operand depth per book field, and U6 asks
 * for a calendar freshness rule measured on the schedule vintage: both change what the model may do with a value,
 * not whether the source may be used. They travel on the row's `model_decisions` and never on its approval, so no
 * row can read "no approval, open decision U10" when nobody was asked to approve anything.
 */
const SOURCE_DECISION_BY_SERIES = Object.freeze({
  h10_usdjpy: ["U8"],
  h10_usdchf: ["U8"],
  nasdaq_qqq_official_close: ["U4"],
  nasdaq100_h1_tape: ["U4", "U5"],
  xauusd_h1_tape: ["U5"],
  lbma_gold_pm_usd: ["U2"],
  eurusd_h1_tape: ["U5"],
  ice_dxy_0500_fixing: ["U3"],
  us_economic_surprise: ["U7"]
});

/**
 * The decisions that constrain the model rather than the source.
 *
 * U10 is one decision with one meaning — a unit and an operand depth per field — so it is published once, on the
 * rows that feed a book field, and never repeated as if each series had its own approval question.
 */
const MODEL_RULE_DECISIONS = Object.freeze({
  U10: {
    what: "the book declares an age profile per input but no unit per input, and no operand depth for the transforms",
    owner: "Model definition",
    next_action: "add unit and operand_depth to config/usd_l1_factor_rulebook_v1.json in a versioned change",
    affects: "every series a book field reads; it decides whether the checker can reject a wrong-instrument or short-lookback record, not whether the source may be used"
  },
  U6: {
    what: "the calendar freshness rule is measured on the observation clock, and a release schedule is published before the window it describes",
    owner: "Model definition",
    next_action: "version a candidate that measures calendar freshness on the schedule vintage, then acquire the complete BLS and BEA schedules",
    affects: "the release schedule only; the rule, not the source, is what blocks the calendar series"
  }
});

/**
 * The dataset file each series is read from by the published run, and why.
 *
 * This is checked against `run.provenance.inputs`: a series mapped to a file the run does not list is reported
 * as consumed with an unrecorded dataset, and it does not count as engine-connected.
 */
const ENGINE_DATASET_BY_SERIES = Object.freeze({
  cboe_vix_close: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the VIX columns of the 05:00 macro as-of frame" },
  h15_dgs2: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the 2-year columns of the 05:00 macro as-of frame" },
  treasury_real_yield_10y: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the 10-year real yield columns of the 05:00 macro as-of frame" },
  bundesbank_bbsis_2y: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the German 2-year leg of the frame's spread columns" },
  derived_us_de_2y_spread: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the derived spread columns of the 05:00 macro as-of frame" },
  h10_broad_dollar: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the broad dollar columns of the 05:00 macro as-of frame" },
  h10_usdjpy: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the USD/JPY columns the H.10 parser cannot build (U8)" },
  h10_usdchf: { file: "backtester/tmp/usdsession-macro-asof-frame.json", why: "the USD/CHF columns the H.10 parser cannot build (U8)" },
  xauusd_h1_tape: { file: "backtester/tmp/oanda_xau_usd_h1.csv", why: "the cached XAU/USD one-hour closes used for the session outcome" },
  nasdaq100_h1_tape: { file: "backtester/tmp/oanda_nas100_usd_h1.csv", why: "the cached NAS100 one-hour closes used for the session outcome" },
  eurusd_h1_tape: { file: "backtester/tmp/oanda_eur_usd_h1.csv", why: "the cached EUR/USD one-hour closes used for the session outcome" }
});

function text(value) {
  return value === undefined || value === null || value === "" ? null : value;
}

/** The latest date among the evidence the panel quotes, so a reader can see when it was last updated. */
function latestDate(values) {
  const dates = values.filter((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)).sort();
  return dates.length ? dates[dates.length - 1] : null;
}

function share(part, whole) {
  if (part === null || part === undefined || !whole) return null;
  return Math.round((part / whole) * 10000) / 100;
}

function round(value) {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

/** Read the gatherer's finding for one series, or say that no finding was reported for it. */
function accessOf(series, gatherer) {
  const findings = (gatherer && gatherer.source_access_state) || {};
  const key = ACCESS_FINDING_BY_SERIES[series.id] || null;
  const finding = key && findings[key] ? String(findings[key]) : null;
  const consequence = text(findings.meaning);
  if (!finding) {
    return {
      state: "not_reported",
      label: NOT_REPORTED,
      finding: null,
      join_key: key,
      is_an_approval: false,
      detail: key
        ? `the gatherer records no access finding under ${key}`
        : "no access finding in the gatherer artefact maps to this series"
    };
  }
  const state = finding === "PRESENT"
    ? "present"
    : finding.includes("403")
      ? "refused"
      : finding.includes("LICENCE")
        ? "licensed"
        : finding.startsWith("ABSENT")
          ? "absent"
          : /OPEN|PARTIAL|IDENTIFIED/.test(finding)
            ? "open"
            : "reported";
  return {
    state,
    label: finding.replace(/_/g, " ").toLowerCase(),
    finding,
    join_key: key,
    // An access finding is not an approval. The gatherer says so itself, and the panel repeats it per row.
    is_an_approval: false,
    detail: consequence
  };
}

/** The measured coverage of one series, from the input status artefact, keyed through its H1 input. */
function collectionOf(series, status, h1Inputs) {
  const inputs = (status && status.inputs) || [];
  const keys = h1Inputs.filter((input) => (input.series || []).includes(series.id)).map((input) => input.key);
  const measured = inputs.filter((row) => keys.includes(row.key));
  if (!measured.length) {
    const bookOnly = (series.fields || []).length > 0;
    return {
      state: "not_reported",
      label: NOT_REPORTED,
      sessions: null,
      requested: (status && status.totals && status.totals.sessions) || null,
      share_pct: null,
      code: null,
      first_blocked: null,
      last_blocked: null,
      h1_inputs: keys,
      detail: bookOnly
        ? "this series feeds the frozen book only; the session-by-session audit measures the nine H1 inputs, so no count is reported here rather than a zero"
        : "the audit carries no measurement for this series"
    };
  }
  const sessions = measured[0].sessions;
  const eligible = Math.max(...measured.map((row) => row.eligible || 0));
  const blocked = measured.reduce((total, row) => total + (row.blocked || 0), 0);
  const codes = [...new Set(measured.map((row) => row.code).filter(Boolean))];
  const state = eligible === 0 ? "none" : eligible >= sessions ? "collected" : "partial";
  return {
    state,
    label: state === "collected" ? "collected" : state === "none" ? "none collected" : `partial ${eligible}/${sessions}`,
    sessions: eligible,
    requested: sessions,
    share_pct: share(eligible, sessions),
    code: codes.join(", ") || null,
    first_blocked: measured[0].first_blocked || null,
    last_blocked: measured[0].last_blocked || null,
    measured_inputs: keys,
    detail:
      state === "none"
        ? `0 of ${sessions} requested sessions carry a usable value`
        : `${eligible} of ${sessions} requested sessions carry a value; ${blocked} session-inputs are blocked (${codes.join(", ") || "no code"})`
  };
}

/** What the recorded legacy run consumed for this series, kept as its own labelled fact. */
function legacyConnectionOf(series, run, engine, contract) {
  const mapped = ENGINE_DATASET_BY_SERIES[series.id] || null;
  const provenance = ((run && run.provenance && run.provenance.inputs) || []).find((entry) => entry.path === (mapped && mapped.file));
  const factors = (contract.factors || []).filter((factor) => (factor.series || []).includes(series.id));
  const access = (((engine && engine.access) || {}).by_factor || []).filter((row) => factors.some((factor) => factor.id === row.id));
  const readMornings = access.reduce(
    (max, row) => Math.max(max, row.states ? (row.states.valid_unchanged || 0) + (row.states.missing_or_stale || 0) : 0),
    0
  );
  const votingMornings = access.reduce((max, row) => Math.max(max, row.voting_mornings || 0), 0);
  const dataset = (run && run.run) || {};
  const common = {
    contract: "the legacy book (usd_candidate_25f_v1), not the selected model",
    dataset: mapped ? mapped.file : null,
    why_this_dataset: mapped ? mapped.why : null,
    dataset_version: dataset.artefact_version || null,
    run_version: dataset.run_version || null,
    engine_version: (engine && engine.engine_version) || null,
    model_version: (engine && engine.book_version) || null,
    sessions: provenance ? provenance.rows : null,
    range: provenance ? { start: provenance.start || null, end: provenance.end || null } : null,
    file_digest: provenance ? provenance.sha256 : null,
    read_mornings: readMornings,
    voting_mornings: votingMornings,
    factors: access.map((row) => row.id)
  };
  if (!mapped) {
    return {
      ...common,
      state: readMornings > 0 ? "consumed_dataset_unrecorded" : "no_legacy_input",
      connected: false,
      label: readMornings > 0 ? "consumed, dataset not recorded" : "not consumed by the legacy run",
      detail:
        readMornings > 0
          ? `the legacy book's factor that reads this series was read on ${readMornings} mornings, but no dataset file in the run's ` +
            "provenance carries it, so the dataset version consumed is not evidenced"
          : "no dataset in the recorded run's provenance carries this series, so its input path never selected it"
    };
  }
  if (!provenance) {
    return {
      ...common,
      state: "consumed_dataset_unrecorded",
      connected: false,
      label: "consumed, dataset not recorded",
      detail:
        `the legacy book's factor that reads this series was read on ${readMornings} mornings, but ${mapped.file} is not listed in the run's ` +
        "provenance, so the exact dataset version consumed is not evidenced"
    };
  }
  if (readMornings === 0) {
    return {
      ...common,
      state: "not_consumed",
      connected: false,
      label: "dataset present, series never read",
      detail: `${mapped.file} is in the legacy run's provenance, but no factor reading this series was accessed on any morning`
    };
  }
  return {
    ...common,
    state: "legacy_consumed",
    connected: true,
    label: "consumed by the legacy run",
    detail:
      `the legacy run read ${mapped.file} (${provenance.rows} rows, ${mapped.why}) and its factor access record shows ` +
      `${readMornings} mornings read with ${votingMornings} voting. This is the legacy book's input path, not the selected model's`
  };
}

/**
 * Did the selected model's own input path select and consume this series?
 *
 * Nothing in this repository has: no run has been executed against the selected model's contract, so every series
 * it requires reports "Not yet consumed" with what would be needed to claim otherwise. The legacy run's consumption
 * is reported on its own field and is never counted here.
 */
function selectedConnectionOf(series, scope, legacy) {
  const required = scope.selected.series_ids.includes(series.id);
  if (!required) {
    return {
      state: "not_required",
      connected: false,
      label: "not required by the selected model",
      model: scope.selected.key,
      model_state: scope.selected.state,
      dataset: null,
      dataset_version: null,
      read_mornings: 0,
      voting_mornings: 0,
      legacy_state: legacy.state,
      detail:
        `the selected model (${scope.selected.key}, ${scope.selected.state}) declares ${scope.selected.series} series and this is ` +
        "not one of them; its use by another contract is recorded as legacy consumption, not as a connection to this model",
      requires: null
    };
  }
  return {
    state: "not_yet_consumed",
    connected: false,
    label: "Not yet consumed",
    model: scope.selected.key,
    model_state: scope.selected.state,
    required: true,
    dataset: legacy.dataset,
    dataset_version: null,
    read_mornings: 0,
    voting_mornings: 0,
    legacy_state: legacy.state,
    detail:
      `no recorded run has selected ${series.id} from a dataset version and read it on a morning for ${scope.selected.key}; ` +
      (legacy.connected
        ? `the legacy book's run read ${legacy.dataset} on ${legacy.read_mornings} mornings, which is a different contract's consumption`
        : "the legacy run does not read it either"),
    requires:
      "a run whose input path selected this dataset version, with the file and digest in its provenance and a factor access record for the same mornings"
  };
}

/** Verification is about the clock: a receipt proves the value was in hand at 05:00, a reconstruction does not. */
function verificationOf(series) {
  const clock = series.clock || null;
  const receipt = clock ? text(clock.receipt) : null;
  const hasReceipt = Boolean(receipt) && receipt.toLowerCase().startsWith("none") === false;
  return {
    state: hasReceipt ? "verified" : clock ? "reconstructed" : "not_reported",
    label: hasReceipt ? "receipt at the cutoff" : clock ? "clock known, no receipt" : NOT_REPORTED,
    clock: clock ? { id: clock.id, statement: clock.statement, zone: clock.zone, published_lag_days: clock.published_lag_days } : null,
    receipt,
    detail: hasReceipt
      ? `a receipt exists for this series: ${receipt}`
      : clock
        ? `the publication clock is known but no capture proves the value was in hand at 05:00 on a historical morning: ${receipt}`
        : "no publication clock is recorded for this series, so its availability at 05:00 cannot be checked"
  };
}

/**
 * Approval is a recorded decision, not an access finding and not a model rule.
 *
 * The gatherer's review accepted the requirements extraction and approved no source, quoted no licence and
 * authorised no bulk collection, so the honest answer for every series is "Not yet confirmed" — with the owner, the
 * next action and the evidence that was looked for. A source decision (U2, U3, U4, U5, U7, U8) is named beside it
 * because it is the question that has to be answered first; U6 and U10 are not, because they constrain the model.
 */
function approvalOf(series, gatherer, sourceDecisions) {
  const assignment = (gatherer && gatherer.assignment) || {};
  const licence = (gatherer && gatherer.licence_lanes) || {};
  const approves = assignment.review_approves_sources === true;
  const authorised = assignment.bulk_collection_authorised === true;
  const state = approves ? "approved" : "not_confirmed";
  return {
    state,
    label: approves ? "approved" : "Not yet confirmed",
    approves_sources: approves,
    bulk_collection_authorised: authorised,
    source_decisions: sourceDecisions,
    owner: "Source gate",
    next_action: approves
      ? "nothing: the register records an approval for this source"
      : "record a decision for this source in the requirements register: who approves it, on what date, and for which licence lane. An approachable endpoint is not an approval",
    evidence: {
      register: `${(gatherer && gatherer.source_repository && gatherer.source_repository.name) || "data-gatherer"} ${assignment.id || "unstated"} ${assignment.version || ""}`.trim(),
      register_gate: (assignment.gate && assignment.gate.status) || null,
      review_outcome: assignment.review_outcome || null,
      review_approves_sources: approves,
      bulk_collection_authorised: authorised,
      licence_lanes: Array.isArray(licence.lanes) ? licence.lanes : [],
      approval_evidence_present: false,
      note: "the review at v0.1.2 accepted the requirements extraction; it approved no source and authorised no collection"
    },
    detail:
      `${((gatherer && gatherer.source_repository && gatherer.source_repository.name) || "data-gatherer")} ` +
      `${assignment.id || "unstated"} ${assignment.version || ""}`.trim() +
      ` records review_approves_sources=${approves} and bulk_collection_authorised=${authorised}; ` +
      (sourceDecisions.length
        ? `the source question is ${sourceDecisions.join(", ")}; `
        : "no source decision names it; ") +
      "an access finding is not an approval"
  };
}

/** Who owns the next move for a requirement, by the scope the contract gives it. */
const SCOPE_OWNER = Object.freeze({
  contract: "Owner",
  series: "Source gate",
  collection: "Data collection",
  rule: "Model definition",
  source: "Source gate",
  code: "Code",
  calendar: "Owner",
  window: "Owner",
  storage: "Data platform"
});

/** Unique values, in the order first seen. */
function unique(values) {
  return [...new Set(values)];
}

/**
 * The series each declared contract actually requires, and which contract is the run subject.
 *
 * The panel's rows stay the union of both contracts — that is the honest cross-model inventory — but every summary
 * is computed twice: once over the union, and once over the selected model's own series. Until U1 is decided the
 * selection is a proposal, so the selected-model figures carry `provisional: true` and the panel says so.
 */
function modelScope(contract, candidateSpec) {
  const models = contract.models || [];
  const h1Series = unique((contract.h1_inputs || []).flatMap((input) => input.series || []));
  const bookSeries = unique((contract.book_fields || []).map((field) => field.series).filter(Boolean));
  const described = models.map((model) => ({
    key: model.key,
    role: model.role,
    version: model.version || null,
    status: model.status || null,
    series: model.key === "usd_l1_25f_h1" ? h1Series.length : model.role === "intended_book" ? bookSeries.length : null,
    series_ids: model.key === "usd_l1_25f_h1" ? h1Series : model.role === "intended_book" ? bookSeries : []
  }));
  const subject = (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.proposed_until_decided) || null;
  const state = (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.state) || "UNDECIDED";
  const model = described.find((entry) => entry.key === subject) || described.find((entry) => entry.key === "usd_l1_25f_h1") || null;
  // The inventory is the contract's declared series, which is wider than either contract's requirement list: it also
  // carries the outcome tapes that the factors read. That width is why it is an inventory and not a denominator.
  const inventory = (contract.series || []).map((series) => series.id);
  return {
    selected: model
      ? {
          key: model.key,
          role: model.role,
          version: model.version,
          status: model.status,
          series: model.series,
          series_ids: model.series_ids,
          subject_state: state,
          provisional: state !== "DECIDED",
          basis:
            model.key === "usd_l1_25f_h1"
              ? "contract.h1_inputs[].series: the nine audited source series"
              : "contract.book_fields[].series: the book's prepared fields"
        }
      : null,
    models: described,
    union: inventory,
    overlap: {
      shared: unique(h1Series.filter((id) => bookSeries.includes(id))),
      only_h1: unique(h1Series.filter((id) => !bookSeries.includes(id))),
      only_book: unique(bookSeries.filter((id) => !h1Series.includes(id))),
      neither: inventory.filter((id) => !h1Series.includes(id) && !bookSeries.includes(id))
    }
  };
}

/** The model-rule decisions a row carries, kept apart from the source decisions that gate approval. */
function modelRuleDecisions(series, contract) {
  const decisions = [];
  const bookSeries = new Set((contract.book_fields || []).map((field) => field.series));
  if (bookSeries.has(series.id)) decisions.push(Object.assign({ id: "U10" }, MODEL_RULE_DECISIONS.U10));
  if (series.id === "us_release_schedule") decisions.push(Object.assign({ id: "U6" }, MODEL_RULE_DECISIONS.U6));
  return decisions;
}

/** One row per declared series, with the states kept apart and the scope of each one named. */
function rowFor({ series, contract, status, gatherer, engine, run, scope }) {
  const h1Inputs = (contract.h1_inputs || []).filter((input) => (input.series || []).includes(series.id));
  const bookFields = (contract.book_fields || []).filter((field) => field.series === series.id).map((field) => field.id);
  const factors = (contract.factors || []).filter((factor) => (factor.series || []).includes(series.id));
  const sourceDecisions = SOURCE_DECISION_BY_SERIES[series.id] || [];
  const unresolved = (contract.unresolved || []).filter((entry) => sourceDecisions.includes(entry.id));
  const modelDecisions = modelRuleDecisions(series, contract);
  const approval = approvalOf(series, gatherer, sourceDecisions);
  const access = accessOf(series, gatherer);
  const collection = collectionOf(series, status, contract.h1_inputs || []);
  const verification = verificationOf(series);
  const legacy = legacyConnectionOf(series, run, engine, contract);
  const engineConnection = selectedConnectionOf(series, scope, legacy);
  const requiredBySelected = Boolean(scope.selected && scope.selected.series_ids.includes(series.id));
  // A licensed or absent series that nonetheless reports eligible sessions is a substitution signal, not coverage.
  const contradiction =
    ["absent", "licensed", "refused"].includes(access.state) && (collection.sessions || 0) > 0
      ? {
          what:
            `the session audit measures a value under this series on ${collection.sessions} of ${collection.requested} sessions, ` +
            "but the series the contract names is not available; the measured value cannot be that series",
          verdict: "a substitution or a mis-keyed measurement: read collection and access together, never one alone"
        }
      : null;

  const blocking = unresolved[0] || null;
  const blocker = blocking
    ? {
        what: blocking.what,
        why: blocking.why || null,
        owner: SCOPE_OWNER[blocking.scope] || "Owner",
        next_action: blocking.next_action,
        unresolved_id: blocking.id,
        kind: "source"
      }
    : collection.state === "none" || collection.state === "partial"
      ? {
          what: `${collection.sessions === null ? NOT_REPORTED : collection.sessions} of ${collection.requested} requested sessions carry a usable value`,
          why: "a morning is only ready when every one of its declared inputs is fresh, clocked and identified at 05:00",
          owner: "Data collection",
          next_action: "close the blocking sessions named in the input status artefact, then re-measure; do not shorten the period",
          unresolved_id: null,
          kind: "collection"
        }
      : requiredBySelected && modelDecisions.length
        ? {
            what: modelDecisions[0].what,
            why: "the source may be collected, but the model cannot use a value until its rule declares what the value is",
            owner: modelDecisions[0].owner,
            next_action: modelDecisions[0].next_action,
            unresolved_id: modelDecisions[0].id,
            kind: "model_rule"
          }
        : engineConnection.connected
          ? null
          : {
              what: "the selected model's input path has not selected this series from a recorded dataset version",
              why: "a source that is collected but never consumed by the selected model changes no result",
              owner: "Backtest controller",
              next_action: "run the selected model with this series in its input path and record the dataset file and digest in the run provenance",
              unresolved_id: null,
              kind: "connection"
            };

  return {
    id: series.id,
    label: series.label,
    provider: series.source,
    instrument: series.instrument,
    units: series.units,
    unit_basis: series.unit_basis || null,
    frequency: series.frequency,
    reachability: series.reachability,
    reachability_meaning: series.reachability_meaning || null,
    blocked_code: series.blocked_code || null,
    urls: series.urls || [],
    required_for: {
      by_selected_model: requiredBySelected,
      by_h1_candidate: h1Inputs.length > 0,
      by_the_book: bookFields.length > 0,
      h1_inputs: h1Inputs.map((input) => input.key),
      book_fields: bookFields,
      factors: factors.map((factor) => factor.id),
      contracts: [
        ...(h1Inputs.length ? ["the H1 candidate contract"] : []),
        ...(bookFields.length ? ["the frozen book contract"] : [])
      ]
    },
    approval,
    access,
    collection,
    verification,
    engine_connection: engineConnection,
    legacy_connection: legacy,
    model_decisions: modelDecisions,
    contradiction,
    blocker,
    expand: {
      exact_series: `${series.source} → ${series.instrument}`,
      units: series.units,
      unit_basis: series.unit_basis || null,
      lookback_observations: series.lookback_observations === undefined ? null : series.lookback_observations,
      urls: series.urls || [],
      publication_clock: verification.clock,
      approval_decision: approval.state === "approved" ? "approved" : "not yet confirmed",
      approval_next_action: approval.next_action,
      approval_evidence: approval.evidence,
      model_decisions: modelDecisions.map((decision) => `${decision.id}: ${decision.what}`),
      dataset_version_consumed: engineConnection.dataset_version,
      dataset_file: engineConnection.dataset,
      dataset_digest: legacy.file_digest,
      last_successful_collection: {
        value: null,
        label: NOT_REPORTED,
        detail: "the session audit records counts and blocked date ranges, not a per-series collection timestamp"
      },
      execution_evidence: engineConnection.connected
        ? `the selected model's run ${legacy.run_version} (${engineConnection.dataset_version}) read ${engineConnection.dataset} for ${engineConnection.read_mornings} mornings`
        : legacy.connected
          ? `the legacy run ${legacy.run_version} read ${legacy.dataset} on ${legacy.read_mornings} mornings, ${legacy.voting_mornings} of them voting; no run has consumed this series for the selected model`
          : "no recorded run consumed this series for either contract",
      integration_proof: engineConnection.connected
        ? `engine ${legacy.engine_version} · factor access ids ${engineConnection.factors.join(", ")}`
        : engineConnection.detail,
      evidence: {
        required_from: "data/usd-layer1-inputs/contract-v1.json#series[] + h1_inputs[] + book_fields[]",
        access_from: "data/usd-layer1-inputs/gatherer-assignment-v1.json#source_access_state",
        approval_from: "data/usd-layer1-inputs/gatherer-assignment-v1.json#assignment + licence_lanes: no source is approved",
        collection_from: "data/usd-layer1-backtester/input-status-v1.json#inputs[]",
        connection_from: "a run whose provenance names the file and whose factor access record shows the mornings; none exists for the selected model"
      }
    }
  };
}

function countBy(rows, pick, states) {
  const counts = {};
  for (const state of states || []) counts[state] = 0;
  for (const row of rows) {
    const key = pick(row);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/** The states each axis can publish, so a count of zero is printed as zero rather than omitted. */
const STATES = Object.freeze({
  approval: ["approved", "not_confirmed"],
  access: ["present", "open", "absent", "refused", "licensed", "not_reported"],
  collection: ["collected", "partial", "none", "not_reported"],
  verification: ["verified", "reconstructed", "not_reported"]
});

/**
 * Assemble the panel.
 *
 * @param {object} inputs the committed artefacts: contract, window, status, gatherer assignment, engine, run and
 *   the retrieval record. Nothing else is consulted.
 * @returns {object} the rows, the summary counts with their denominators, the two coverage figures kept apart,
 *   the open requirements with their owners, and the panel's own checks.
 */
function buildDataSources({ contract, window, status, gatherer, engine, run, retrieval, candidateSpec, adapter }) {
  if (!contract || !Array.isArray(contract.series)) throw new Error("buildDataSources needs the input contract");
  const scope = modelScope(contract, candidateSpec);
  const rows = contract.series.map((series) => rowFor({ series, contract, status, gatherer, engine, run, scope }));
  const requested = (window && window.window) || {};
  const totals = (status && status.totals) || {};
  const progress = (gatherer && gatherer.progress) || {};
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const manifest = runtime.manifest || null;
  const firstSlice = (gatherer && gatherer.dataset && gatherer.dataset.first_slice) || {};
  const period = (gatherer && gatherer.period) || {};
  const captures = (retrieval && retrieval.capture_corpus) || {};
  const dataset = (run && run.run) || {};
  const bookRow = rows.find((row) => row.id === "h15_dgs2") || null;
  const selectedRows = rows.filter((row) => row.required_for.by_selected_model);

  const consumed = ((run && run.provenance && run.provenance.inputs) || []).map((entry) => ({
    file: entry.path,
    role: entry.role || null,
    rows: entry.rows === undefined ? null : entry.rows,
    digest: entry.sha256 || null,
    range: { start: entry.start || null, end: entry.end || null },
    series: rows.filter((row) => row.legacy_connection.dataset === entry.path).map((row) => row.id)
  }));

  const openRequirements = ((contract && contract.unresolved) || []).map((entry) => ({
    id: entry.id,
    scope: entry.scope,
    what: entry.what,
    why: entry.why || null,
    owner: SCOPE_OWNER[entry.scope] || "Owner",
    next_action: entry.next_action,
    affects_series: rows.filter((row) => (SOURCE_DECISION_BY_SERIES[row.id] || []).includes(entry.id)).map((row) => row.id)
  }));

  const workRemaining = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row.blocker) continue;
    const key = `${row.blocker.owner}|${row.blocker.unresolved_id || row.blocker.what}`;
    if (seen.has(key)) continue;
    seen.add(key);
    workRemaining.push({
      owner: row.blocker.owner,
      what: row.blocker.what,
      next_action: row.blocker.next_action,
      unresolved_id: row.blocker.unresolved_id,
      sources: rows
        .filter((entry) => entry.blocker && entry.blocker.owner === row.blocker.owner && entry.blocker.what === row.blocker.what)
        .map((entry) => entry.id)
    });
  }

  const summary = {
    updated_at: latestDate([
      contract.as_of,
      (window && window.as_of) || null,
      (status && status.as_of) || null,
      (gatherer && gatherer.recorded_at) || null,
      runtime.reported_at || null,
      (run && run.generated_at) || null
    ]),
    required: {
      series: rows.length,
      h1_inputs: (contract.h1_inputs || []).length,
      book_fields: (contract.book_fields || []).length,
      factors: (contract.factors || []).length,
      denominator: rows.length,
      scope: "the union of both declared contracts: a cross-model inventory, not the selected model's requirement list",
      selected_model:
        scope.selected === null
          ? null
          : {
              key: scope.selected.key,
              version: scope.selected.version,
              series: scope.selected.series,
              provisional: scope.selected.provisional,
              subject_state: scope.selected.subject_state
            },
      note:
        "the denominator is the cross-model inventory; H1 inputs and book fields are joins onto it and are never added " +
        "to it. The selected model's own denominator is summary.selected_model"
    },
    inventory: {
      series: rows.length,
      label: "every series either declared contract names",
      overlap: scope.overlap,
      models: scope.models.map((model) => ({ key: model.key, role: model.role, series: model.series }))
    },
    selected_model:
      scope.selected === null
        ? null
        : {
            key: scope.selected.key,
            version: scope.selected.version,
            series: scope.selected.series,
            provisional: scope.selected.provisional,
            subject_state: scope.selected.subject_state,
            basis: scope.selected.basis,
            approval: { ...countBy(selectedRows, (row) => row.approval.state, STATES.approval), denominator: selectedRows.length },
            access: { ...countBy(selectedRows, (row) => row.access.state, STATES.access), denominator: selectedRows.length },
            collection: { ...countBy(selectedRows, (row) => row.collection.state, STATES.collection), denominator: selectedRows.length },
            verification: { ...countBy(selectedRows, (row) => row.verification.state, STATES.verification), denominator: selectedRows.length },
            connected: { connected: selectedRows.filter((row) => row.engine_connection.connected).length, denominator: selectedRows.length },
            note: scope.selected.provisional
              ? "provisional: the run subject is unresolved (U1), so these counts are the proposed subject's and are labelled as a proposal"
              : "the run subject is decided, so these counts are the subject's own"
          },
    approval: {
      ...countBy(rows, (row) => row.approval.state, STATES.approval),
      denominator: rows.length,
      scope: "inventory",
      note: "the inventory count. An approval is a recorded decision; an access finding is not one"
    },
    access: { ...countBy(rows, (row) => row.access.state, STATES.access), denominator: rows.length, scope: "inventory" },
    collection: { ...countBy(rows, (row) => row.collection.state, STATES.collection), denominator: rows.length, scope: "inventory" },
    verification: { ...countBy(rows, (row) => row.verification.state, STATES.verification), denominator: rows.length, scope: "inventory" },
    engine_connected: {
      selected_model: {
        connected: selectedRows.filter((row) => row.engine_connection.connected).length,
        denominator: selectedRows.length,
        label: "a recorded run of the selected model that selected this dataset version"
      },
      legacy_run: {
        consumed: rows.filter((row) => row.legacy_connection.connected).length,
        denominator: rows.length,
        run_version: dataset.run_version || null,
        label: "the legacy book's recorded run, shown for evidence and never counted as the selected model's connection"
      }
    }
  };

  const document = {
    schema_version: SCHEMA_VERSION,
    label:
      "Historical data sources: the series the selected model requires, the legacy evidence beside them, what has been " +
      "approved, what is accessible, what is collected, what each contract actually consumes, and what is left to do. Research only.",
    research_only: true,
    as_of: summary.updated_at,
    scope: {
      selected_model: summary.selected_model && summary.selected_model.key,
      selected_model_state: summary.selected_model && summary.selected_model.subject_state,
      provisional: summary.selected_model ? summary.selected_model.provisional : null,
      selected_series: selectedRows.map((row) => row.id),
      inventory_series: rows.map((row) => row.id),
      rule:
        "the rows are the cross-model inventory, so every source either contract names stays visible; every count is " +
        "published twice, once for the inventory and once for the selected model, and the two are never added together"
    },
    period: {
      start: requested.start || null,
      end: requested.end || null,
      first_session: requested.first_session || null,
      last_session: requested.last_session || null,
      sessions: requested.session_count || null,
      calendar_days: requested.calendar_days || null,
      label: "the agreed 1 December 2024 to 30 November 2026 window; the session count is its own denominator",
      source: "data/usd-layer1-inputs/window-v1.json"
    },
    model: {
      subject: (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.proposed_until_decided) || null,
      subject_state: (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.state) || null,
      version:
        ((contract.models || []).find(
          (model) => model.key === (candidateSpec && candidateSpec.run_subject && candidateSpec.run_subject.proposed_until_decided)
        ) || {}).version || null,
      provisional: Boolean(scope.selected && scope.selected.provisional),
      note:
        "the run subject is unresolved (U1), so the selected model is a proposal; its counts are published as the " +
        "proposed subject's and the 17-series union stays visible as an inventory rather than as its requirements"
    },
    columns: [
      "Source",
      "Required for",
      "Source approval",
      "Access",
      "Collected coverage",
      "Engine connection (selected model)",
      "Legacy run consumption",
      "Blocker / next action"
    ],
    dataset_versions: {
      consumed_by_the_engine: consumed,
      run_identity: {
        run_version: dataset.run_version || null,
        artefact_version: dataset.artefact_version || null,
        engine_version: (engine && engine.engine_version) || null,
        model_version: (engine && engine.book_version) || null,
        decision_version: (engine && engine.decision_version) || null,
        sessions: ((run && run.sessions) || []).length,
        generated_at: (run && run.generated_at) || null
      },
      gatherer_stored: {
        reported_dataset_versions: (manifest && manifest.stored_dataset_versions) || runtime.stored_dataset_versions || [],
        packages: manifest ? manifest.packages : runtime.packages || null,
        run_identity: manifest ? manifest.run_identity || null : null,
        executions: manifest ? manifest.executions || null : null,
        bundle: manifest ? manifest.bundle || null : null,
        consumed_by_the_engine: false,
        consumed_by_the_adapter: adapter
          ? {
              run_id: adapter.run_id,
              development_run: adapter.development_run === true,
              packages: adapter.consumed_packages.length,
              dataset_versions: [...new Set(adapter.consumed_packages.map((entry) => entry.dataset_version))],
            }
          : null,
        verdict:
          "the engine consumes the run's own panel and the files in its provenance; it consumes no gatherer dataset " +
          "version, because no consumer change has been authorised. The adapter run below records what a consumer would " +
          "receive, and it is a development run, not the engine's input path"
      }
    },
    rows,
    summary
  };


  document.components = {
    dgs2: {
      series: "h15_dgs2",
      component: firstSlice.component || "us_2y_yield from FRED DGS2 (H.15 release 18)",
      requested_sessions: period.session_starts === undefined ? null : period.session_starts,
      snapshot: {
        sessions_with_a_package: progress.sessions_with_a_package === undefined ? null : progress.sessions_with_a_package,
        runs_recorded: progress.runs_recorded === undefined ? null : progress.runs_recorded,
        recorded_at: (gatherer && gatherer.recorded_at) || null,
        source: "the gatherer assignment snapshot in this checkout"
      },
      runtime_reported: {
        packages: manifest && manifest.packages ? manifest.packages.count : runtime.packages ? runtime.packages.count : null,
        dataset_version: manifest
          ? manifest.packages.dataset_version || null
          : runtime.packages
            ? runtime.packages.dataset_version || null
            : null,
        sessions_covered: manifest && manifest.packages ? manifest.packages.sessions_covered : null,
        identities_published: manifest && manifest.packages ? manifest.packages.identities_published : null,
        run_id: manifest ? manifest.run_id : null,
        execution_ids: manifest && manifest.executions ? manifest.executions.successful : null,
        refusals: manifest && manifest.executions ? manifest.executions.refused : null,
        reported_at: runtime.reported_at || null,
        reported_by: runtime.reported_by || null
      },
      committed_panel_front_input: bookRow
        ? {
            eligible: bookRow.collection.sessions,
            sessions: bookRow.collection.requested,
            source: "input-status-v1.json#inputs[front]"
          }
        : null,
      label: "one series of nine: this is component coverage, not model-input coverage"
    },
    complete_model_input: {
      ready: totals.ready === undefined ? null : totals.ready,
      sessions: totals.sessions === undefined ? null : totals.sessions,
      blocked: totals.blocked === undefined ? null : totals.blocked,
      label: "a morning is ready only when all nine declared H1 inputs are eligible together",
      source: "data/usd-layer1-backtester/input-status-v1.json#totals"
    }
  };
  document.adapter_run = adapter || null;
  document.fixtures = {
    excluded_from_every_count: true,
    capture_entries: captures.entries === undefined ? null : captures.entries,
    fixtures_ignored: captures.fixtures_ignored === undefined ? null : captures.fixtures_ignored,
    note: "a fixture proves plumbing; it is never counted as collected coverage"
  };
  document.open_requirements = openRequirements;
  document.work_remaining = workRemaining;
  document.provenance = [
    { path: "data/usd-layer1-inputs/contract-v1.json", role: "the declared series, the joins and the open decisions" },
    { path: "data/usd-layer1-inputs/window-v1.json", role: "the requested period and its session count" },
    { path: "data/usd-layer1-backtester/input-status-v1.json", role: "the measured session coverage per input" },
    { path: "data/usd-layer1-inputs/gatherer-assignment-v1.json", role: "access findings, the assignment and the runtime report" },
    { path: "data/usd-layer1-backtester/run-v1.json", role: "the dataset files and digests the run consumed" },
    { path: "data/usd-layer1-backtester/engine-v1.json", role: "the factor access record per morning" },
    { path: "data/usd-layer1-backtester/input-retrieval-v1.json", role: "the capture corpus and its fixture count" }
  ];
  document.checks = buildChecks(document, { contract, gatherer, run, adapter });
  return document;
}


/**
 * The checks the panel is published with.
 *
 * Each one fails if the join it depends on is withdrawn, so the panel cannot print a count that no artefact
 * supports.
 */
function buildChecks(document, { contract, gatherer, run, adapter }) {
  const rows = document.rows;
  const findings = (gatherer && gatherer.source_access_state) || {};
  const provenance = ((run && run.provenance && run.provenance.inputs) || []).map((entry) => entry.path);
  const contractSeries = new Set((contract.series || []).map((series) => series.id));
  const unresolvedIds = new Set((contract.unresolved || []).map((entry) => entry.id));
  const h1Keys = new Set(rows.flatMap((row) => row.required_for.h1_inputs));
  const declaredH1 = (contract.h1_inputs || []).map((input) => input.key);
  const legacyConsumed = rows.filter((row) => row.legacy_connection.connected);
  const selectedConnected = rows.filter((row) => row.engine_connection.connected);
  const selectedRows = rows.filter((row) => row.required_for.by_selected_model);
  const manifest = (gatherer && gatherer.runtime_evidence && gatherer.runtime_evidence.manifest) || null;
  const manifestTotals = (manifest && manifest.totals) || (gatherer && gatherer.runtime_evidence && gatherer.runtime_evidence.totals) || {};
  const modelRuleIds = new Set(Object.keys(MODEL_RULE_DECISIONS));
  const results = [
    {
      check: "every_declared_series_has_a_row",
      what: "the rows are the contract's declared series, one each, with no row added by hand",
      holds:
        rows.length === (contract.series || []).length &&
        new Set(rows.map((row) => row.id)).size === rows.length &&
        rows.every((row) => contractSeries.has(row.id)),
      note: `${rows.length} rows for ${(contract.series || []).length} declared series`
    },
    {
      check: "required_for_joins_the_contract",
      what: "every H1 input the contract declares is named by at least one row, and every row names a real factor",
      holds:
        declaredH1.every((key) => h1Keys.has(key)) &&
        rows.every((row) => row.required_for.factors.every((id) => (contract.factors || []).some((factor) => factor.id === id))),
      note: `${h1Keys.size} of ${declaredH1.length} H1 inputs are named by a row`
    },
    {
      check: "access_join_keys_exist",
      what: "every access finding key the panel joins on exists in the gatherer artefact",
      holds:
        Object.values(ACCESS_FINDING_BY_SERIES).every((key) => Boolean(findings[key])) &&
        Object.keys(ACCESS_FINDING_BY_SERIES).every((id) => contractSeries.has(id)),
      note: `${Object.keys(ACCESS_FINDING_BY_SERIES).length} join keys against ${Object.keys(findings).length} recorded findings`
    },
    {
      check: "unresolved_join_is_valid",
      what: "every open decision the rows name is a contract decision, every contract decision stays visible, and no model rule is filed as a source question",
      holds:
        Object.entries(SOURCE_DECISION_BY_SERIES).every(([id, ids]) => contractSeries.has(id) && ids.every((entry) => unresolvedIds.has(entry))) &&
        Object.values(SOURCE_DECISION_BY_SERIES).every((ids) => ids.every((id) => !modelRuleIds.has(id))) &&
        unresolvedIds.size === document.open_requirements.length,
      note: `${document.open_requirements.length} open requirements, ${Object.keys(SOURCE_DECISION_BY_SERIES).length} series carry a source decision, ${modelRuleIds.size} decisions are model rules`
    },
    {
      check: "approval_is_not_a_model_rule",
      what: "no row's approval names U10 or U6, every unconfirmed row carries an owner and a next action, and the approval count is a decision count",
      holds:
        rows.every((row) => row.approval.source_decisions.every((id) => !modelRuleIds.has(id))) &&
        rows.every((row) => ["approved", "not_confirmed"].includes(row.approval.state)) &&
        rows.every((row) => row.approval.state === "approved" || (Boolean(row.approval.owner) && row.approval.next_action.length > 30)) &&
        rows.every((row) => row.approval.evidence.review_approves_sources === false),
      note: `${rows.filter((row) => row.approval.state === "not_confirmed").length} rows report Not yet confirmed, ${rows.filter((row) => row.model_decisions.length > 0).length} carry a model-rule decision`
    },
    {
      check: "no_silent_substitution",
      what: "a series the contract records as absent or licensed is never reported as collected without saying so",
      holds: rows.every((row) => (row.contradiction ? row.collection.sessions > 0 : true)) &&
        rows.filter((row) => row.contradiction).length ===
          rows.filter((row) => ["absent", "licensed", "refused"].includes(row.access.state) && (row.collection.sessions || 0) > 0).length,
      note: `${rows.filter((row) => row.contradiction).length} rows carry a substitution warning`
    },
    {
      check: "missing_is_not_zero",
      what: "a source with no measurement reports no count, rather than a zero that reads as a measured failure",
      holds: rows.every((row) => (row.collection.state === "not_reported" ? row.collection.sessions === null : true)),
      note: `${rows.filter((row) => row.collection.state === "not_reported").length} rows report ${NOT_REPORTED}`
    },
    {
      check: "legacy_connection_requires_a_recorded_dataset",
      what: "a legacy-consumed row names a dataset file the run's provenance lists and a factor read on at least one morning",
      holds: legacyConsumed.every(
        (row) =>
          Boolean(row.legacy_connection.dataset) &&
          provenance.includes(row.legacy_connection.dataset) &&
          row.legacy_connection.read_mornings > 0
      ),
      note: `${legacyConsumed.length} of ${rows.length} series carry legacy-run consumption, labelled as the legacy book's`
    },
    {
      check: "selected_model_connection_is_unclaimed",
      what: "no row claims the selected model consumed it, and every selected-model row says what a claim would require",
      holds:
        selectedConnected.length === 0 &&
        selectedRows.every(
          (row) => row.engine_connection.state === "not_yet_consumed" && Boolean(row.engine_connection.requires)
        ),
      note: `${selectedConnected.length} of ${selectedRows.length} selected-model series are connected; ${selectedRows.length} report Not yet consumed`
    },
    {
      check: "selected_model_scope_is_published",
      what: "the selected model's own denominator is published beside the inventory, and the two are never merged",
      holds:
        Boolean(document.scope.selected_model) &&
        selectedRows.length === document.summary.selected_model.series &&
        document.scope.inventory_series.length === rows.length &&
        document.summary.selected_model.collection.denominator === selectedRows.length &&
        document.summary.selected_model.connected.denominator === selectedRows.length,
      note: `${selectedRows.length} selected-model series of ${rows.length} in the cross-model inventory`
    },
    {
      check: "gatherer_packages_are_identified",
      what: "a reported package count is matched by that many package identities with a digest, and never rounds up to coverage",
      holds:
        manifest === null ||
        (manifest.packages.rows.length === manifest.packages.count &&
          manifest.packages.rows.every((row) => Boolean(row.package_id) && /^[0-9a-f]{64}$/.test(row.sha256 || "")) &&
          manifest.packages.count <= manifestTotals.requested &&
          document.components.dgs2.runtime_reported.sessions_covered === manifest.packages.count),
      note: manifest
        ? `${manifest.packages.count} identified package(s) of ${manifestTotals.requested} requested sessions under dataset version ${manifest.dataset_version}`
        : "the gatherer has reported no package identities"
    },
    {
      check: "adapter_run_is_a_development_run",
      what: "the adapter's run is labelled a development run, names the dataset versions it consumed, and produces no call",
      holds:
        adapter === null ||
        (adapter.label.toLowerCase().includes("development") &&
          adapter.cannot_produce_a_call === true &&
          adapter.consumed_packages.every((entry) => Boolean(entry.dataset_version) && Boolean(entry.package_id)) &&
          adapter.gates.length >= 2),
      note: adapter
        ? `${adapter.consumed_packages.length} package(s) consumed by ${adapter.run_id}; ${adapter.gates.filter((gate) => gate.holds).length} of ${adapter.gates.length} gates hold`
        : "no adapter run is published"
    },
    {
      check: "component_coverage_is_not_model_coverage",
      what: "the DGS2 component and the complete model-input coverage keep separate counts and denominators",
      holds:
        document.components.dgs2.requested_sessions !== null &&
        document.components.complete_model_input.sessions !== null &&
        document.components.dgs2.requested_sessions === document.components.complete_model_input.sessions &&
        document.components.complete_model_input.ready !== document.components.dgs2.runtime_reported.packages,
      note:
        `${document.components.dgs2.runtime_reported.packages === null ? NOT_REPORTED : document.components.dgs2.runtime_reported.packages} ` +
        `reported DGS2 packages vs ${document.components.complete_model_input.ready} of ` +
        `${document.components.complete_model_input.sessions} ready mornings`
    },
    {
      check: "fixtures_are_excluded",
      what: "no fixture is counted as collected coverage, and the capture corpus reports its own fixture count",
      holds:
        document.fixtures.excluded_from_every_count === true &&
        (document.fixtures.fixtures_ignored === null || document.fixtures.fixtures_ignored >= 0),
      note:
        `${document.fixtures.capture_entries === null ? NOT_REPORTED : document.fixtures.capture_entries} capture entries, ` +
        `${document.fixtures.fixtures_ignored === null ? NOT_REPORTED : document.fixtures.fixtures_ignored} fixtures ignored`
    }
  ];
  const failed = results.filter((result) => !result.holds).map((result) => result.check);
  return { status: failed.length ? "FAIL" : "PASS", ok: failed.length === 0, failed, results };
}

module.exports = {
  SCHEMA_VERSION,
  NOT_REPORTED,
  ACCESS_FINDING_BY_SERIES,
  SOURCE_DECISION_BY_SERIES,
  MODEL_RULE_DECISIONS,
  ENGINE_DATASET_BY_SERIES,
  accessOf,
  collectionOf,
  modelScope,
  modelRuleDecisions,
  legacyConnectionOf,
  selectedConnectionOf,
  verificationOf,
  approvalOf,
  buildDataSources
};
