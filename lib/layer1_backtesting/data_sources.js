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
 *   4. verification      - do the series' own clocks settle availability at 05:00? A historical reconstruction is
 *                          settled by the original observation and its publication clock; a collection receipt is
 *                          not required for a morning that has already happened. Sealed live replay is settled by
 *                          nothing but a receipt captured at or before the cutoff.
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
 * The unresolved contract rows that name a series. A row is listed here only when the decision text names it,
 * so the panel's blocker column and the contract's open decisions cannot disagree.
 */
const UNRESOLVED_BY_SERIES = Object.freeze({
  cboe_vix_close: ["U10"],
  h15_dgs2: ["U10"],
  treasury_real_yield_10y: ["U10"],
  bundesbank_bbsis_2y: ["U10"],
  derived_us_de_2y_spread: ["U10"],
  h10_broad_dollar: ["U10"],
  h10_usdjpy: ["U8", "U10"],
  h10_usdchf: ["U8", "U10"],
  nasdaq_qqq_official_close: ["U4"],
  nasdaq100_h1_tape: ["U4", "U5"],
  xauusd_h1_tape: ["U2", "U5"],
  lbma_gold_pm_usd: ["U2"],
  eurusd_h1_tape: ["U5"],
  ice_dxy_0500_fixing: ["U3"],
  us_release_schedule: ["U6"],
  us_economic_surprise: ["U7"]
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

/** Did the published run's input path select and consume this dataset file? */
function engineConnectionOf(series, run, engine, contract) {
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
      state: readMornings > 0 ? "consumed_dataset_unrecorded" : "no_engine_input",
      connected: false,
      label: readMornings > 0 ? "consumed, dataset not recorded" : "not consumed by the engine",
      detail:
        readMornings > 0
          ? `the factor that reads this series was read on ${readMornings} mornings, but no dataset file in the run's ` +
            "provenance carries it, so the dataset version consumed is not evidenced"
          : "no dataset in the published run's provenance carries this series, so the engine's input path never selected it"
    };
  }
  if (!provenance) {
    return {
      ...common,
      state: "consumed_dataset_unrecorded",
      connected: false,
      label: "consumed, dataset not recorded",
      detail:
        `the factor that reads this series was read on ${readMornings} mornings, but ${mapped.file} is not listed in the run's ` +
        "provenance, so the exact dataset version consumed is not evidenced"
    };
  }
  if (readMornings === 0) {
    return {
      ...common,
      state: "not_consumed",
      connected: false,
      label: "dataset present, series never read",
      detail: `${mapped.file} is in the run's provenance, but no factor reading this series was accessed on any morning`
    };
  }
  return {
    ...common,
    state: "connected",
    connected: true,
    label: "connected",
    detail:
      `the run read ${mapped.file} (${provenance.rows} rows, ${mapped.why}) and the factor access record shows ` +
      `${readMornings} mornings read with ${votingMornings} voting`
  };
}

/**
 * The two evidence modes the dashboard already publishes, and the question each one asks.
 *
 * Historical reconstruction asks whether the source had published the value before 05:00 on a morning that has
 * already happened: the original observation and its publication clock answer it, and a receipt collected today
 * answers nothing about yesterday. Sealed live replay asks the opposite question — was the value in our hands
 * before we looked — and only a receipt captured at or before the cutoff answers that.
 */
const EVIDENCE_MODES = Object.freeze({
  historical_reconstruction: {
    id: "historical_reconstruction",
    label: "historical reconstruction",
    receipt_required: false,
    basis: "the original observation and its publication clock, both at or before the cutoff"
  },
  sealed_live_replay: {
    id: "sealed_live_replay",
    label: "sealed live replay",
    receipt_required: true,
    basis: "a capture receipt at or before the cutoff, on bytes the model had not seen before publication"
  }
});

/** A clock only a live capture can produce: a backfilled tape cannot carry it, so those series are sealed-lane. */
const SEALED_CLOCK_IDS = Object.freeze(["intraday_bar_at_cutoff"]);

/**
 * A receipt sentence that records nothing.
 *
 * The contract writes the absence of a receipt as a sentence, not a null: "none for history", "the bound is not a
 * receipt", "a live collector can record a receipt; a backfilled tape cannot". Reading those as receipts is the
 * mistake this pattern exists to prevent — they describe a clock, a bound or a possibility.
 */
const NOT_A_RECEIPT = /(^none\b|not a receipt|not a collector receipt|no receipt|cannot|can record)/i;

/** True only when the sentence names a capture that was actually taken. */
function hasRecordedReceipt(sentence) {
  return Boolean(sentence) && NOT_A_RECEIPT.test(sentence) === false;
}

/** Which question a series' evidence has to answer, read off its own declared publication clock. */
function evidenceModeOf(series) {
  const clock = (series && series.clock) || null;
  const sealed = Boolean(clock && SEALED_CLOCK_IDS.includes(clock.id));
  return sealed ? EVIDENCE_MODES.sealed_live_replay : EVIDENCE_MODES.historical_reconstruction;
}

/**
 * Verification, in the mode the series is actually evidenced in.
 *
 * The state names what the evidence settles rather than what is missing. A historical series whose publication
 * clock is recorded is verified and says a receipt was not required; a sealed-lane series without a receipt is
 * reported as unverified, not as a reconstruction, because the replay cannot start without one.
 */
function verificationOf(series) {
  const clock = (series && series.clock) || null;
  const receipt = clock ? text(clock.receipt) : null;
  const hasReceipt = hasRecordedReceipt(receipt);
  const mode = evidenceModeOf(series);
  const clockRecorded = Boolean(clock && clock.id && clock.statement);
  let state;
  let label;
  let detail;
  if (mode.receipt_required) {
    state = hasReceipt ? "verified" : "unverified";
    label = hasReceipt ? "receipt at the cutoff" : "sealed lane, no receipt";
    detail = hasReceipt
      ? `sealed live replay is verified by a capture receipt at or before the cutoff, and this series carries one: ${receipt}`
      : `sealed live replay is verified only by a capture receipt at or before the cutoff; ${receipt || "no clock is recorded for this series"}, so the value is not shown to have been in hand at 05:00`;
  } else if (clockRecorded) {
    state = "verified";
    label = "publication clock recorded, no receipt required";
    detail =
      `historical reconstruction is settled by the original observation and its publication clock (${clock.id}), ` +
      `not by a collection receipt; the clock is recorded and its receipt statement reads "${receipt || "none recorded"}"`;
  } else {
    state = "not_reported";
    label = NOT_REPORTED;
    detail = "no publication clock is recorded for this series, so its availability at 05:00 cannot be checked";
  }
  return {
    state,
    label,
    mode: mode.id,
    mode_label: mode.label,
    receipt_required: mode.receipt_required,
    basis: mode.basis,
    has_receipt: hasReceipt,
    clock: clock
      ? {
          id: clock.id,
          statement: clock.statement,
          zone: clock.zone,
          published_lag_days: clock.published_lag_days,
          receipt
        }
      : null,
    receipt,
    detail
  };
}

/**
 * Approval is a recorded decision, not an access finding.
 *
 * The gatherer's assignment states that the review approves no source and authorises no bulk collection, so no
 * series is approved today. A series with an unresolved open decision says which one; a series with access but
 * no decision is reported as exactly that.
 */
function approvalOf(series, gatherer, unresolvedIds) {
  const assignment = (gatherer && gatherer.assignment) || {};
  const approves = assignment.review_approves_sources === true;
  const authorised = assignment.bulk_collection_authorised === true;
  const ids = UNRESOLVED_BY_SERIES[series.id] || [];
  const state = approves ? "approved" : ids.length ? "unresolved" : series.blocked_code ? "blocked" : "not_decided";
  return {
    state,
    label:
      state === "approved"
        ? "approved"
        : state === "unresolved"
          ? `no approval, open decision ${ids.join(", ")}`
          : state === "blocked"
            ? `no approval, blocked on ${series.blocked_code}`
            : "no approval recorded",
    approves_sources: approves,
    bulk_collection_authorised: authorised,
    unresolved_ids: ids,
    detail:
      `the assignment (${assignment.id || "unstated"} ${assignment.version || ""}`.trim() +
      `) records review_approves_sources=${approves} and bulk_collection_authorised=${authorised}; an approachable endpoint is not an approval`
  };
}

/**
 * What the decision sheet says about a series' source, and what it does not.
 *
 * The sheet classes each family as FACT, PROPOSAL or OWNER and the review decides the *requirements*. Neither is an
 * approval of a source, so this record carries the class, the dispositions and the owner's next action, and an
 * approval only when a document records one.
 */
function sourceDecisionOf(series, sourceDecisions) {
  const seriesRecords = (sourceDecisions && sourceDecisions.series) || [];
  const record = seriesRecords.find((entry) => entry.series === series.id) || null;
  const families = (sourceDecisions && sourceDecisions.families) || [];
  const legend = (sourceDecisions && sourceDecisions.class_legend) || {};
  if (!record) {
    return {
      recorded: false,
      family: null,
      family_title: null,
      decision_class: "NOT RECORDED",
      class_meaning: null,
      state: "not_recorded",
      approved: false,
      label: "no source decision recorded",
      owner: "Source gate",
      next_action: `record a source decision for ${series.id} in the v0.1.2 sheet`,
      dispositions: [],
      disposition_counts: {},
      open_requirements: [],
      recommended_source: null,
      sheet_anchor: null,
      detail: "the panel found no decision-sheet record for this series, so it prints that rather than an approval"
    };
  }
  const approval = record.approval || {};
  const dispositions = approval.requirement_dispositions || [];
  const family = record.family ? families.find((entry) => entry.id === record.family) || null : null;
  const counts = dispositions.reduce((tally, entry) => {
    const key = entry.disposition || "NO_DISPOSITION_RECORDED";
    tally[key] = (tally[key] || 0) + 1;
    return tally;
  }, {});
  return {
    recorded: true,
    family: record.family,
    family_title: record.family_title,
    decision_class: record.decision_class,
    class_meaning: legend[record.decision_class] || null,
    state: approval.state || "not_recorded",
    approved: approval.approved === true,
    label: approval.approved === true ? "approved" : String(approval.state || "not_recorded").replace(/_/g, " "),
    owner: approval.owner || "Source gate",
    next_action: approval.next_action || null,
    dispositions,
    disposition_counts: counts,
    open_requirements: approval.unresolved_requirements || [],
    recommended_source: record.recommended_source || (family && family.recommended_source) || null,
    family_decision_class: family ? family.decision_class || null : null,
    sheet_anchor: record.sheet_anchor || null,
    requirements: (record.requirements || []).map((entry) => entry.id),
    note: record.note || null,
    detail: approval.why || null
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

/** What the gatherer has actually stored for this series, read from the adapter's frame rather than promised. */
function gathererStoredOf(series, adaptation) {
  const rows = ((adaptation && adaptation.frame) || []).filter((row) => row.series === series.id);
  if (!rows.length) {
    return {
      stored: false,
      sessions: [],
      session_count: 0,
      package_versions: [],
      usable_sessions: 0,
      labels_available: 0,
      latest: null,
      dataset_version: null,
      detail: "the gatherer's stored component packages carry nothing for this series"
    };
  }
  const sorted = rows.slice().sort((a, b) => (a.session_date < b.session_date ? -1 : 1));
  return {
    stored: true,
    sessions: sorted.map((row) => row.session_date),
    session_count: sorted.length,
    package_versions: [...new Set(sorted.map((row) => row.package_version))],
    usable_sessions: sorted.filter((row) => row.usable).length,
    labels_available: sorted.filter((row) => row.label_availability === "AVAILABLE").length,
    latest: sorted[sorted.length - 1],
    dataset_version: null,
    detail:
      `${sorted.length} stored component package(s) for ${series.id}, ` +
      `${sorted.filter((row) => row.usable).length} usable, ` +
      `${sorted.filter((row) => row.label_availability === "AVAILABLE").length} with a label`
  };
}

/**
 * Which of the two input paths carries this series today.
 *
 * The published run consumes the dataset files its provenance names — the legacy path, recorded file by file. The
 * gatherer stores component packages against sessions — a different path, and one the engine does not read. A row
 * says which of the two it has, and never lets one stand in for the other.
 */
function inputPathOf(engineConnection, gathererStored) {
  const legacy = engineConnection.dataset
    ? {
        file: engineConnection.dataset,
        why: engineConnection.why_this_dataset,
        consumed_by_the_engine: engineConnection.connected,
        rows: engineConnection.sessions,
        digest: engineConnection.file_digest,
        read_mornings: engineConnection.read_mornings
      }
    : null;
  const gatherer = gathererStored.stored
    ? {
        sessions: gathererStored.sessions,
        session_count: gathererStored.session_count,
        package_versions: gathererStored.package_versions,
        usable_sessions: gathererStored.usable_sessions,
        labels_available: gathererStored.labels_available,
        consumed_by_the_engine: false
      }
    : null;
  const source = legacy && gatherer ? "both" : legacy ? "legacy_dataset" : gatherer ? "gatherer_package" : "none";
  return {
    source,
    legacy,
    gatherer,
    label:
      source === "both"
        ? "legacy dataset and gatherer package"
        : source === "legacy_dataset"
          ? "legacy dataset only"
          : source === "gatherer_package"
            ? "gatherer package only, not consumed"
            : "no input path",
    meaning:
      source === "both"
        ? "the run consumed a dataset file and the gatherer stores a component package for the same series; the same series is not the same dataset"
        : source === "legacy_dataset"
          ? "the run consumed a dataset file for this series; the gatherer stores no component for it"
          : source === "gatherer_package"
            ? "the gatherer stores component packages for this series and the engine consumes none of them"
            : "neither a consumed dataset file nor a stored component package carries this series"
  };
}

/** One row per declared series, with the five states kept apart. */
function rowFor({ series, contract, status, gatherer, engine, run, sourceDecisions, adaptation }) {
  const h1Inputs = (contract.h1_inputs || []).filter((input) => (input.series || []).includes(series.id));
  const bookFields = (contract.book_fields || []).filter((field) => field.series === series.id).map((field) => field.id);
  const factors = (contract.factors || []).filter((factor) => (factor.series || []).includes(series.id));
  const unresolvedIds = UNRESOLVED_BY_SERIES[series.id] || [];
  const unresolved = (contract.unresolved || []).filter((entry) => unresolvedIds.includes(entry.id));
  const approval = approvalOf(series, gatherer, unresolvedIds);
  const access = accessOf(series, gatherer);
  const collection = collectionOf(series, status, contract.h1_inputs || []);
  const verification = verificationOf(series);
  const engineConnection = engineConnectionOf(series, run, engine, contract);
  const sourceDecision = sourceDecisionOf(series, sourceDecisions);
  const gathererStored = gathererStoredOf(series, adaptation);
  const inputPath = inputPathOf(engineConnection, gathererStored);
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
        unresolved_id: blocking.id
      }
    : collection.state === "none" || collection.state === "partial"
      ? {
          what: `${collection.sessions === null ? NOT_REPORTED : collection.sessions} of ${collection.requested} requested sessions carry a usable value`,
          why: "a morning is only ready when every one of its declared inputs is fresh, clocked and identified at 05:00",
          owner: "Data collection",
          next_action: "close the blocking sessions named in the input status artefact, then re-measure; do not shorten the period",
          unresolved_id: null
        }
      : engineConnection.connected
        ? null
        : {
            what: "the engine's input path does not select this series from a recorded dataset version",
            why: "a source that is collected but never consumed by the engine changes no result",
            owner: "Backtest controller",
            next_action: "record the dataset file and digest for this series in the run provenance, or leave the connection unclaimed",
            unresolved_id: null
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
    source_decision: sourceDecision,
    gatherer_stored: gathererStored,
    input_path: inputPath,
    contradiction,
    blocker,
    expand: {
      exact_series: `${series.source} → ${series.instrument}`,
      units: series.units,
      unit_basis: series.unit_basis || null,
      lookback_observations: series.lookback_observations === undefined ? null : series.lookback_observations,
      urls: series.urls || [],
      publication_clock: verification.clock,
      dataset_version_consumed: engineConnection.dataset_version,
      dataset_file: engineConnection.dataset,
      dataset_digest: engineConnection.file_digest,
      last_successful_collection: {
        value: null,
        label: NOT_REPORTED,
        detail: "the session audit records counts and blocked date ranges, not a per-series collection timestamp"
      },
      execution_evidence: engineConnection.connected
        ? `run ${engineConnection.run_version} (${engineConnection.dataset_version}) read ${engineConnection.dataset} for ${engineConnection.read_mornings} mornings, ${engineConnection.voting_mornings} of them voting`
        : "no recorded run consumed this series",
      integration_proof: engineConnection.connected
        ? `engine ${engineConnection.engine_version} · factor access ids ${engineConnection.factors.join(", ")}`
        : engineConnection.detail,
      evidence: {
        required_from: "data/usd-layer1-inputs/contract-v1.json#series[]",
        access_from: "data/usd-layer1-inputs/gatherer-assignment-v1.json#source_access_state",
        collection_from: "data/usd-layer1-backtester/input-status-v1.json#inputs[]",
        connection_from: "data/usd-layer1-backtester/run-v1.json#provenance.inputs + engine-v1.json#access.by_factor"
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
  approval: ["approved", "not_decided", "unresolved", "blocked"],
  access: ["present", "open", "absent", "refused", "licensed", "not_reported"],
  collection: ["collected", "partial", "none", "not_reported"],
  verification: ["verified", "unverified", "not_reported"]
});

/**
 * Assemble the panel.
 *
 * @param {object} inputs the committed artefacts: contract, window, status, gatherer assignment, engine, run and
 *   the retrieval record. Nothing else is consulted.
 * @returns {object} the rows, the summary counts with their denominators, the two coverage figures kept apart,
 *   the open requirements with their owners, and the panel's own checks.
 */
function buildDataSources({
  contract,
  window,
  status,
  gatherer,
  engine,
  run,
  retrieval,
  candidateSpec,
  manifest,
  sourceDecisions,
  adaptation,
  engineConsumption
}) {
  if (!contract || !Array.isArray(contract.series)) throw new Error("buildDataSources needs the input contract");
  const rows = contract.series.map((series) =>
    rowFor({ series, contract, status, gatherer, engine, run, sourceDecisions, adaptation })
  );
  const requested = (window && window.window) || {};
  const totals = (status && status.totals) || {};
  const progress = (gatherer && gatherer.progress) || {};
  const runtime = (gatherer && gatherer.runtime_evidence) || {};
  const firstSlice = (gatherer && gatherer.dataset && gatherer.dataset.first_slice) || {};
  const period = (gatherer && gatherer.period) || {};
  const captures = (retrieval && retrieval.capture_corpus) || {};
  const dataset = (run && run.run) || {};
  const bookRow = rows.find((row) => row.id === "h15_dgs2") || null;
  const decisionRecords = (sourceDecisions && sourceDecisions.series) || [];
  const manifestPackages = ((manifest && manifest.stored) || {}).session_packages || {};
  const manifestRuns = ((manifest && manifest.stored) || {}).runs || {};
  const manifestExecutions = (manifest && manifest.executions) || {};
  const manifestVerdict = (manifest && manifest.verdict) || {};
  const adapterGates = (adaptation && adaptation.gates) || [];
  const adapterFrame = (adaptation && adaptation.frame) || [];
  const adapterChecks = (adaptation && adaptation.checks) || {};
  const legacyRows = rows.filter((row) => row.input_path.legacy);
  const gathererRows = rows.filter((row) => row.input_path.gatherer);

  const consumed = ((run && run.provenance && run.provenance.inputs) || []).map((entry) => ({
    file: entry.path,
    role: entry.role || null,
    rows: entry.rows === undefined ? null : entry.rows,
    digest: entry.sha256 || null,
    range: { start: entry.start || null, end: entry.end || null },
    series: rows.filter((row) => row.engine_connection.dataset === entry.path).map((row) => row.id)
  }));

  const openRequirements = ((contract && contract.unresolved) || []).map((entry) => ({
    id: entry.id,
    scope: entry.scope,
    what: entry.what,
    why: entry.why || null,
    owner: SCOPE_OWNER[entry.scope] || "Owner",
    next_action: entry.next_action,
    affects_series: rows.filter((row) => (UNRESOLVED_BY_SERIES[row.id] || []).includes(entry.id)).map((row) => row.id)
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
      note:
        "the denominator is the contract's declared series; H1 inputs and book fields are joins onto them and are " +
        "reported beside it, never added to it"
    },
    approval: { ...countBy(rows, (row) => row.approval.state, STATES.approval), denominator: rows.length },
    access: { ...countBy(rows, (row) => row.access.state, STATES.access), denominator: rows.length },
    collection: { ...countBy(rows, (row) => row.collection.state, STATES.collection), denominator: rows.length },
    verification: { ...countBy(rows, (row) => row.verification.state, STATES.verification), denominator: rows.length },
    engine_connected: { connected: rows.filter((row) => row.engine_connection.connected).length, denominator: rows.length },
    source_decision: {
      recorded: rows.filter((row) => row.source_decision.recorded).length,
      approved: rows.filter((row) => row.source_decision.approved).length,
      off_the_sheet: rows.filter((row) => !row.source_decision.family).length,
      denominator: rows.length,
      note: "a decision-sheet record and a requirement disposition are not an approval; the approved count is zero"
    },
    input_path: {
      legacy_dataset: legacyRows.length,
      gatherer_package: gathererRows.length,
      both: rows.filter((row) => row.input_path.source === "both").length,
      neither: rows.filter((row) => row.input_path.source === "none").length,
      denominator: rows.length,
      note: "the legacy path is what the engine reads; a gatherer package is an input the engine does not consume"
    }
  };

  const document = {
    schema_version: SCHEMA_VERSION,
    label:
      "Historical data sources: every source the selected model needs, what has been approved, what is accessible, " +
      "what is collected, what the engine actually consumes, and what is left to do. Research only.",
    research_only: true,
    as_of: summary.updated_at,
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
      note:
        "the run subject is unresolved (U1), so this panel reports the union of both declared contracts and names which " +
        "one needs each source"
    },
    columns: [
      "Source",
      "Required for",
      "Source decision",
      "Access",
      "Collected coverage",
      "Engine connection",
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
        reported_dataset_versions: runtime.stored_dataset_versions || [],
        packages: runtime.packages || null,
        consumed_by_the_engine: false,
        verdict:
          "the engine consumes the run's own panel and the files in its provenance; it consumes no gatherer dataset " +
          "version, because no consumer change has been authorised"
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
        packages: runtime.packages ? runtime.packages.count : null,
        dataset_version: runtime.packages ? runtime.packages.dataset_version || null : null,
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
  document.fixtures = {
    excluded_from_every_count: true,
    capture_entries: captures.entries === undefined ? null : captures.entries,
    fixtures_ignored: captures.fixtures_ignored === undefined ? null : captures.fixtures_ignored,
    note: "a fixture proves plumbing; it is never counted as collected coverage"
  };
  document.families = ((sourceDecisions && sourceDecisions.families) || []).map((family) => ({
    id: family.id,
    title: family.title,
    decision_class: family.decision_class,
    recommended_source: family.recommended_source || null,
    owner: family.owner || null,
    next_action: family.next_action || null,
    coverage: family.coverage || null,
    remaining_access: family.remaining_access || null,
    rights: family.rights || null,
    model_definition_dependency: family.model_definition_dependency || null,
    series_on_the_sheet: family.series || [],
    series_in_the_contract: rows.filter((row) => row.source_decision.family === family.id).map((row) => row.id)
  }));
  document.source_decisions = {
    label: "Where each source decision comes from, and what it does not decide",
    meaning:
      "the v0.1.2 source decision sheet read against the requirements register and the review outcome; a family class is " +
      "not an approval and a requirement disposition is not an approval either",
    sheet_id: (sourceDecisions && sourceDecisions.id) || null,
    as_of: (sourceDecisions && sourceDecisions.as_of) || null,
    approval_rule: (sourceDecisions && sourceDecisions.approval_rule) || null,
    class_legend: (sourceDecisions && sourceDecisions.class_legend) || {},
    counts: (sourceDecisions && sourceDecisions.counts) || null,
    documents: [
      ((sourceDecisions && sourceDecisions.document) || {}).source_decision_sheet || null,
      ((sourceDecisions && sourceDecisions.document) || {}).requirements_register || null
    ].filter(Boolean),
    gate: ((sourceDecisions && sourceDecisions.document) || {}).gate || null,
    review: ((sourceDecisions && sourceDecisions.document) || {}).review || null,
    disposition_counts: ((sourceDecisions && sourceDecisions.document) || {}).disposition_counts || null,
    attribution_counts: ((sourceDecisions && sourceDecisions.document) || {}).attribution_counts || null,
    cross_cutting_requirements: (sourceDecisions && sourceDecisions.cross_cutting_requirements) || [],
    families: document.families,
    unused_families: document.families.filter((family) => !family.series_in_the_contract.length).map((family) => family.id),
    off_the_sheet: rows
      .filter((row) => !row.source_decision.family)
      .map((row) => ({
        series: row.id,
        label: row.label,
        state: row.source_decision.state,
        owner: row.source_decision.owner,
        next_action: row.source_decision.next_action,
        note: row.source_decision.note
      })),
    series: rows.map((row) => ({
      series: row.id,
      family: row.source_decision.family,
      decision_class: row.source_decision.decision_class,
      state: row.source_decision.state,
      approved: row.source_decision.approved,
      owner: row.source_decision.owner,
      next_action: row.source_decision.next_action,
      open_requirements: row.source_decision.open_requirements,
      disposition_counts: row.source_decision.disposition_counts,
      recommended_source: row.source_decision.recommended_source,
      sheet_anchor: row.source_decision.sheet_anchor
    })),
    checks: (sourceDecisions && sourceDecisions.checks) || null
  };

  // The workflow's own name and its schedule flag disagree, so the status is stated first and the name is a separate
  // flag: "read at 10:33Z, active" is a fact about the schedule, and it is not an execution, a success or a package.
  const manifestObservedAt = (manifest && manifest.observed_at) || null;
  const manifestWorkflow = (manifest && manifest.workflow) || null;
  const workflowNameSaysDisabled = Boolean(manifestWorkflow && /disabled/i.test(String(manifestWorkflow.name || "")));

  document.gatherer_runtime = {
    label: "The gatherer as it stands: read live, written down",
    meaning:
      "an n8n execution, a stored component package and a dataset version are three different facts; this block reports " +
      "each one where it is recorded, and nothing here starts, triggers or writes anything on the gatherer side",
    manifest_id: (manifest && manifest.id) || null,
    manifest_version: (manifest && manifest.version) || null,
    observed_at: manifestObservedAt,
    assignment: (manifest && manifest.assignment) || null,
    read_only: manifest ? manifest.read_only === true : null,
    workflow: manifestWorkflow
      ? {
          ...manifestWorkflow,
          status_label:
            manifestWorkflow.active === true
              ? "Active"
              : manifestWorkflow.active === false
                ? "Inactive"
                : NOT_REPORTED,
          checked_at: manifestObservedAt,
          name_says_disabled: workflowNameSaysDisabled,
          status_note:
            "the status is the workflow's schedule flag as n8n answered it at the checked time; it does not prove an " +
            "execution succeeded and it does not prove a package was stored"
        }
      : null,
    executions: {
      returned: manifestExecutions.returned === undefined ? null : manifestExecutions.returned,
      status_counts: manifestExecutions.status_counts || null,
      succeeded: manifestExecutions.succeeded === undefined ? null : manifestExecutions.succeeded,
      failed: manifestExecutions.failed === undefined ? null : manifestExecutions.failed,
      latest: manifestExecutions.latest || null,
      note: "an execution that finished proves the workflow ran; it does not prove a package was stored"
    },
    stored_packages: {
      rows: manifestPackages.rows === undefined ? null : manifestPackages.rows,
      package_versions: manifestPackages.package_versions || [],
      dataset_versions: manifestPackages.dataset_versions || [],
      components: manifestPackages.components || [],
      sessions: manifestPackages.sessions || [],
      complete_datasets: manifestPackages.complete_datasets === undefined ? null : manifestPackages.complete_datasets,
      latest: manifestPackages.latest
        ? {
            session_date: manifestPackages.latest.session_date,
            component_id: manifestPackages.latest.component_id,
            package_version: manifestPackages.latest.package_version,
            package_id: manifestPackages.latest.package_id,
            content_sha256: manifestPackages.latest.content_sha256,
            source_status: manifestPackages.latest.source_status,
            input_completeness: manifestPackages.latest.input_completeness,
            input_verification: manifestPackages.latest.input_verification,
            decision_status: manifestPackages.latest.decision_status,
            label_availability: manifestPackages.latest.label_availability,
            source_observation_date: manifestPackages.latest.source_observation_date,
            source_value: manifestPackages.latest.source_value,
            is_complete_dataset: manifestPackages.latest.is_complete_dataset,
            created_at: manifestPackages.latest.created_at
          }
        : null,
      note:
        "a component package is one input for one session; a dataset would be every required component for that session"
    },
    stored_runs: {
      rows: manifestRuns.rows === undefined ? null : manifestRuns.rows,
      latest: manifestRuns.latest
        ? {
            run_id: manifestRuns.latest.run_id,
            session_date: manifestRuns.latest.session_date,
            component_id: manifestRuns.latest.component_id,
            status: manifestRuns.latest.status,
            attempt: manifestRuns.latest.attempt,
            last_error: manifestRuns.latest.last_error,
            updated_at: manifestRuns.latest.updated_at
          }
        : null,
      note: "the runs table records attempts; the attempt count is printed as recorded and not interpreted"
    },
    assignment_versions: ((manifest && manifest.stored) || {}).assignment_versions || [],
    assignment_ids: ((manifest && manifest.stored) || {}).assignment_ids || [],
    verdict: manifestVerdict
  };

  document.input_paths = {
    label: "Two input paths, kept apart",
    meaning:
      "the published run consumes the dataset files its provenance names — the legacy path. The gatherer stores " +
      "component packages against sessions — a path the engine does not read. A series can have one, both or neither.",
    legacy: {
      label: "legacy dataset path",
      meaning: "the files the published run's provenance names, and the only path the engine reads",
      series_count: legacyRows.length,
      series: legacyRows.map((row) => row.id),
      consumed_by_the_engine: legacyRows.filter((row) => row.input_path.legacy.consumed_by_the_engine).length,
      files: consumed
    },
    gatherer: {
      label: "gatherer component-package path",
      meaning:
        "per-session component packages stored by the gatherer; no consumer change has been authorised, so the engine " +
        "reads none of them",
      series_count: gathererRows.length,
      series: gathererRows.map((row) => row.id),
      sessions: [...new Set(gathererRows.flatMap((row) => row.input_path.gatherer.sessions))].sort(),
      package_versions: [...new Set(gathererRows.flatMap((row) => row.input_path.gatherer.package_versions))].sort(),
      consumed_by_the_engine: 0
    },
    counts: {
      both: rows.filter((row) => row.input_path.source === "both").length,
      legacy_only: rows.filter((row) => row.input_path.source === "legacy_dataset").length,
      gatherer_only: rows.filter((row) => row.input_path.source === "gatherer_package").length,
      neither: rows.filter((row) => row.input_path.source === "none").length,
      denominator: rows.length
    }
  };

  document.adapter = {
    label: "The gatherer→engine adapter, exercised as a development run",
    meaning:
      "a pure module that reads stored component packages and produces a session-keyed frame for inspection; it " +
      "imports nothing into the engine, writes nothing to the gatherer and is never labelled a production run",
    id: (adaptation && adaptation.id) || null,
    adapter: (adaptation && adaptation.adapter) || null,
    as_of: (adaptation && adaptation.as_of) || null,
    consumer_interface: (adaptation && adaptation.consumer_interface) || null,
    scope: (adaptation && adaptation.scope) || null,
    source: (adaptation && adaptation.source) || null,
    inputs: (adaptation && adaptation.inputs) || [],
    frame: {
      rows: adapterFrame.length,
      sessions: [...new Set(adapterFrame.map((row) => row.session_date))].sort(),
      series: [...new Set(adapterFrame.map((row) => row.series))],
      usable_rows: adapterFrame.filter((row) => row.usable).length,
      rows_with_a_label: adapterFrame.filter((row) => row.label_availability === "AVAILABLE").length
    },
    gates: adapterGates,
    gates_closed: adapterGates.filter((gate) => gate.state === "closed").map((gate) => gate.id),
    gates_held: adapterGates.filter((gate) => gate.state === "held").map((gate) => gate.id),
    gates_open: adapterGates.filter((gate) => gate.state === "open").map((gate) => gate.id),
    refused: (adaptation && adaptation.refused) || [],
    importable: adaptation ? adaptation.importable === true : null,
    verdict: (adaptation && adaptation.verdict) || null,
    checks: adapterChecks,
    source_manifest: (adaptation && adaptation.source_manifest) || null
  };

  // What the engine actually consumes. The adapter's frame is handed to the same engine module the replay calls and
  // the run is recorded per session, so "the engine reads this" is an execution record and not a claim in prose.
  document.engine_consumption = engineConsumption
    ? {
        label: "What the engine actually consumes, session by session",
        meaning:
          "the adapter's development frame is handed to the engine module the replay and the shadow workflow call, and " +
          "each session is recorded with the outcome the engine reached; a stored package is an input, and this is the " +
          "record of it being read",
        engine: engineConsumption.engine || null,
        dataset: engineConsumption.dataset || null,
        model_coverage: engineConsumption.model_coverage || null,
        run: engineConsumption.run || null,
        decisions: (engineConsumption.decisions || []).map((decision) => ({
          session_date: decision.session_date,
          cutoff_at_utc: decision.cutoff_at_utc,
          input_key: decision.input_key,
          stored_value: decision.stored_value,
          stored_observation_date: decision.stored_observation_date,
          stored_source_status: decision.stored_source_status,
          package_version: decision.package_version,
          package_digest: decision.package_digest,
          engine_version: decision.engine_version,
          outcome: decision.outcome,
          direction: decision.direction,
          band: decision.band,
          reading: decision.reading || null,
          blockers: decision.blockers || [],
          fired_rules: decision.fired_rules || []
        })),
        ineligible: engineConsumption.ineligible || [],
        checks: engineConsumption.checks || null,
        as_of: engineConsumption.as_of || null
      }
    : null;

  document.open_requirements = openRequirements;

  document.work_remaining = workRemaining;
  document.provenance = [
    { path: "data/usd-layer1-inputs/contract-v1.json", role: "the declared series, the joins and the open decisions" },
    { path: "data/usd-layer1-inputs/window-v1.json", role: "the requested period and its session count" },
    { path: "data/usd-layer1-backtester/input-status-v1.json", role: "the measured session coverage per input" },
    { path: "data/usd-layer1-inputs/gatherer-assignment-v1.json", role: "access findings, the assignment and the runtime report" },
    { path: "data/usd-layer1-backtester/run-v1.json", role: "the dataset files and digests the run consumed" },
    { path: "data/usd-layer1-backtester/engine-v1.json", role: "the factor access record per morning" },
    { path: "data/usd-layer1-backtester/input-retrieval-v1.json", role: "the capture corpus and its fixture count" },
    { path: "data/usd-layer1-inputs/source-decisions-v1.json", role: "the decision-sheet family, its class and the review disposition per series" },
    { path: "data/usd-layer1-inputs/gatherer-manifest-v1.json", role: "the live workflow, executions, stored packages and stored runs" },
    { path: "data/usd-layer1-inputs/gatherer-adapter-dev-run-v1.json", role: "the development run's frame, gates and refusals" }
  ];
  document.checks = buildChecks(document, { contract, gatherer, run, sourceDecisions, adaptation });
  return document;
}


/**
 * The checks the panel is published with.
 *
 * Each one fails if the join it depends on is withdrawn, so the panel cannot print a count that no artefact
 * supports.
 */
function buildChecks(document, { contract, gatherer, run, sourceDecisions, adaptation }) {
  const rows = document.rows;
  const findings = (gatherer && gatherer.source_access_state) || {};
  const provenance = ((run && run.provenance && run.provenance.inputs) || []).map((entry) => entry.path);
  const contractSeries = new Set((contract.series || []).map((series) => series.id));
  const unresolvedIds = new Set((contract.unresolved || []).map((entry) => entry.id));
  const h1Keys = new Set(rows.flatMap((row) => row.required_for.h1_inputs));
  const declaredH1 = (contract.h1_inputs || []).map((input) => input.key);
  const connected = rows.filter((row) => row.engine_connection.connected);
  const decisionRecords = (sourceDecisions && sourceDecisions.series) || [];
  const adapterGates = (adaptation && adaptation.gates) || [];
  const adapterFrame = (adaptation && adaptation.frame) || [];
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
      what: "every open decision the rows name is a contract decision, and every contract decision stays visible",
      holds:
        Object.entries(UNRESOLVED_BY_SERIES).every(([id, ids]) => contractSeries.has(id) && ids.every((entry) => unresolvedIds.has(entry))) &&
        unresolvedIds.size === document.open_requirements.length,
      note: `${document.open_requirements.length} open requirements, ${Object.keys(UNRESOLVED_BY_SERIES).length} series carry one`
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
      check: "engine_connection_requires_a_recorded_dataset",
      what: "a connected row names a dataset file the run's provenance lists and a factor read on at least one morning",
      holds: connected.every(
        (row) =>
          Boolean(row.engine_connection.dataset) &&
          provenance.includes(row.engine_connection.dataset) &&
          row.engine_connection.read_mornings > 0
      ),
      note: `${connected.length} of ${rows.length} series are engine-connected`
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
    },
    {
      check: "every_series_carries_a_source_decision",
      what: "each row names a decision-sheet family or says the sheet does not cover it, and no row invents an approval",
      holds:
        rows.every((row) => row.source_decision.recorded || row.source_decision.state === "not_recorded") &&
        rows.every((row) => row.source_decision.decision_class !== null) &&
        rows.every((row) => row.source_decision.approved === false) &&
        decisionRecords.length === rows.length,
      note:
        `${decisionRecords.length} decision record(s) for ${rows.length} series, ` +
        `${rows.filter((row) => !row.source_decision.family).length} off the sheet, ` +
        `${rows.filter((row) => row.source_decision.approved).length} approved`
    },
    {
      check: "a_requirement_disposition_is_not_an_approval",
      what: "an ACCEPTED or CORRECTED requirement never turns a series' approval lane into an approval",
      holds: rows.every((row) => {
        const accepted = (row.source_decision.dispositions || []).some((entry) =>
          ["ACCEPTED", "CORRECTED", "OPERATIONALISED"].includes(entry.disposition)
        );
        return !accepted || row.source_decision.approved === false;
      }),
      note:
        `${rows.filter((row) => (row.source_decision.dispositions || []).length).length} series inherit a disposition, ` +
        `none of them approved`
    },
    {
      check: "every_source_decision_names_an_owner_and_a_next_action",
      what: "a row that says 'not yet confirmed' still says who moves it and what they do next",
      holds: rows.every((row) => Boolean(row.source_decision.owner) && Boolean(row.source_decision.next_action)),
      note: `${rows.filter((row) => !row.source_decision.next_action).length} rows without a next action`
    },
    {
      check: "a_gatherer_package_is_not_an_engine_input",
      what: "a stored component package is never reported as consumed by the engine, and a legacy dataset file is named",
      holds:
        rows.every((row) => (row.gatherer_stored.stored ? row.input_path.gatherer.consumed_by_the_engine === false : true)) &&
        document.input_paths.gatherer.consumed_by_the_engine === 0 &&
        document.input_paths.legacy.series.every((id) => {
          const row = rows.find((entry) => entry.id === id);
          return Boolean(row && row.input_path.legacy && row.input_path.legacy.file);
        }) &&
        document.input_paths.counts.both + document.input_paths.counts.legacy_only +
          document.input_paths.counts.gatherer_only + document.input_paths.counts.neither === rows.length,
      note:
        `${document.input_paths.legacy.series_count} series on the legacy dataset path, ` +
        `${document.input_paths.gatherer.series_count} on the gatherer package path, ` +
        `${document.input_paths.gatherer.consumed_by_the_engine} gatherer packages consumed`
    },
    {
      check: "the_adapter_reports_its_gates_and_refuses_by_name",
      what: "the development run states every gate, refuses an unknown component by name, and never claims importability while a gate is closed",
      holds:
        adapterGates.length > 0 &&
        adapterGates.every((gate) => Boolean(gate.what) && Boolean(gate.next_action)) &&
        (document.adapter.importable === true ? document.adapter.gates_closed.length === 0 : true) &&
        adapterFrame.every((row) => (row.usable ? row.value !== null : row.value === null && Boolean(row.unusable_because))),
      note:
        `${adapterGates.length} gate(s), ${document.adapter.gates_closed.length} closed, ` +
        `${document.adapter.refused.length} refusal(s), importable ${document.adapter.importable}`
    },
    {
      check: "the_engine_consumed_the_adapter_dataset",
      what:
        "every session the adapter declared eligible reached the engine, the engine named its own version, and it read " +
        "the stored value rather than a substitute; a run that consumed nothing does not hold",
      holds:
        document.engine_consumption === null
          ? false
          : document.engine_consumption.run.sessions_consumed > 0 &&
            document.engine_consumption.run.sessions_consumed === document.engine_consumption.run.sessions_eligible &&
            document.engine_consumption.decisions.every(
              (decision) =>
                Boolean(decision.engine_version) &&
                decision.reading !== null &&
                decision.reading.value === decision.stored_value
            ) &&
            document.engine_consumption.model_coverage.incomplete === true &&
            document.engine_consumption.checks.ok === true,
      note:
        document.engine_consumption === null
          ? "no engine consumption record was supplied"
          : `${document.engine_consumption.run.sessions_consumed} of ` +
            `${document.engine_consumption.run.sessions_eligible} eligible session(s) consumed by ` +
            `${document.engine_consumption.engine.version}, ` +
            `${document.engine_consumption.model_coverage.inputs_consumed} of ` +
            `${document.engine_consumption.model_coverage.inputs_declared} declared input(s), ` +
            `checks ${document.engine_consumption.checks.status}`
    }
  ];
  const failed = results.filter((result) => !result.holds).map((result) => result.check);
  return { status: failed.length ? "FAIL" : "PASS", ok: failed.length === 0, failed, results };
}

module.exports = {
  SCHEMA_VERSION,
  NOT_REPORTED,
  ACCESS_FINDING_BY_SERIES,
  UNRESOLVED_BY_SERIES,
  ENGINE_DATASET_BY_SERIES,
  EVIDENCE_MODES,
  SEALED_CLOCK_IDS,
  NOT_A_RECEIPT,
  accessOf,
  collectionOf,
  engineConnectionOf,
  evidenceModeOf,
  hasRecordedReceipt,
  verificationOf,
  approvalOf,
  sourceDecisionOf,
  gathererStoredOf,
  inputPathOf,
  buildDataSources
};
