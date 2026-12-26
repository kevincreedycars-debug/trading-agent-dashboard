"use strict";

/**
 * The Phase 12 intake: the Data Gatherer's 2026-12-26 gap ledger and the final implementation requirements.
 *
 * Two records are built from the gatherer's own bytes:
 *
 *   1. `usd-l1-usd-25f-phase12-gap-ledger-v1` - the gap ledger of the nine declared inputs recomputed from
 *      sealed dataset version 10, accepted on its own checks, with the eleven collection-open factors and the
 *      next action each one names. The ledger is embedded whole so the record reads on its own.
 *   2. `usd-l1-usd-25f-implementation-requirements-v1` - the final Required Inputs manifest: the intended model
 *      definition, the eight MD answers the owner accepted on 2026-12-26, the 24-field vocabulary, the 18
 *      series, the 12 reconciliations, the 11 escalations and the closing counts, each bound to the sha256 of
 *      the part it came from.
 *
 * Neither builder approves a rule, signs a PA-1, collects a value, edits a sealed dataset or starts a worker.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const GATHERER = "D:/trading-agent-data-gatherer";
const PRIVATE_OUT = `${GATHERER}/.local/usd25f/out`;

const DOC = Object.freeze({
  gapLedger: `${PRIVATE_OUT}/usd-25f-phase12-gap-ledger-20261226.json`,
  manifest: `${PRIVATE_OUT}/usd-25f-implementation-requirements-20261226-manifest.json`,
  filingReceipt: `${PRIVATE_OUT}/usd-25f-implementation-requirements-20261226-filing-receipt.json`,
  parts: [1, 2, 3, 4, 5].map((n) => `${PRIVATE_OUT}/usd-25f-implementation-requirements-20261226-p${n}.json`),
  decisionRules: "config/usd_l1_decision_rules_v1.json",
  rulebook: "config/usd_l1_factor_rulebook_v1.json",
  engineConnection: "data/usd-layer1-inputs/usd-25f-v10-engine-connection-v1.json",
  sealRecord: "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json"
});

const GAP_LEDGER_SCHEMA = "usd-l1-usd-25f-phase12-gap-ledger-v1";
const REQUIREMENTS_SCHEMA = "usd-l1-usd-25f-implementation-requirements-v1";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

const countKeys = (rows, key) =>
  rows.reduce((counts, row) => {
    counts[row[key]] = (counts[row[key]] || 0) + 1;
    return counts;
  }, {});

/**
 * Record 1: the Phase 12 gap ledger, accepted.
 *
 * @param {object} options
 * @param {object} options.ledger the gatherer's ledger document, parsed
 * @param {{path: string, bytes: number, sha256: string}} options.source where it was read from
 * @param {object} options.connection the committed v10 engine connection record, to reconcile eligible counts
 */
function buildGapLedgerRecord({ ledger, source, connection }) {
  const totals = ledger.totals;
  const openRows = ledger.factors.filter((factor) => factor.collection_open === true);
  const calendarInput = ledger.inputs.calendar || {};
  const calendarRule = calendarInput.cal_rule_2 || {};
  const calendarVerified = (calendarRule.by_state && calendarRule.by_state.verified) || 0;
  const connectionByInput = Object.fromEntries((connection.inputs || []).map((row) => [row.key, row]));
  const reconciliation = Object.keys(totals.stale_by_input || {})
    .sort()
    .map((input) => {
      const stale = totals.stale_by_input[input] || 0;
      const missing = Math.max(0, totals.sessions_requested_per_input - (ledger.inputs[input] || {}).records);
      const fromLedger = totals.sessions_requested_per_input - missing - stale;
      const fromConnection = connectionByInput[input] ? connectionByInput[input].eligible : null;
      return {
        input,
        missing,
        stale,
        eligible_from_the_ledger: fromLedger,
        eligible_from_the_v10_connection: fromConnection,
        agrees: fromConnection === null || fromConnection === fromLedger
      };
    });
  const checks = [
    {
      id: "A1",
      holds: Boolean(ledger.verification) && ledger.verification.all_true === true,
      detail: `the ledger's own ${ledger.verification ? ledger.verification.checks : 0} verification checks are all true`
    },
    {
      id: "A2",
      holds: totals.inputs_declared === 9 && totals.sessions_requested_per_input === 521 && totals.records_requested === 4689,
      detail: `${totals.inputs_declared} declared inputs x ${totals.sessions_requested_per_input} sessions = ${totals.records_requested} requested records`
    },
    {
      id: "A3",
      holds:
        totals.records_present === 4554 &&
        totals.records_absent === 135 &&
        totals.records_present + totals.records_absent === totals.records_requested,
      detail: `${totals.records_present} present, ${totals.records_absent} absent of ${totals.records_requested}`
    },
    {
      id: "A4",
      holds:
        JSON.stringify(totals.inputs_covering_every_session) === JSON.stringify(["vix", "front", "spread", "real", "broad"]) &&
        totals.inputs_short.length === 4,
      detail: `${totals.inputs_covering_every_session.length} inputs cover every session; ${totals.inputs_short.length} are short`
    },
    {
      id: "A5",
      holds: totals.stale_by_input.spread === 20 && totals.stale_by_input.broad === 115 && totals.records_stale_across_inputs === 135,
      detail: `stale records: spread ${totals.stale_by_input.spread}, broad ${totals.stale_by_input.broad}, every other input 0`
    },
    {
      id: "A6",
      holds: totals.records_stale_reconciliation.every((row) => row.reconciles === true),
      detail: totals.records_stale_reconciliation
        .map((row) => `${row.input}: ${row.blocker_line_missing_and_stale} missing+stale = ${row.tail_dates_staged_by_dq09} tail + ${row.stale_in_the_tail_dq09} tail stale + ${row.stale_before_the_tail} earlier stale`)
        .join("; ")
    },
    {
      id: "A7",
      holds: calendarRule.rule_id === "CAL-RULE-2" && calendarVerified === 472 && totals.absent_by_input.calendar === 49,
      detail: `calendar: ${calendarVerified} verified under ${calendarRule.rule_id}, ${totals.absent_by_input.calendar} unknown`
    },
    {
      id: "A8",
      holds: ledger.factors.length === 25 && openRows.length === 11 && openRows.every((row) => typeof row.next_action === "string"),
      detail: `${ledger.factors.length} factors, ${openRows.length} collection-open, each with a next action`
    },
    {
      id: "A9",
      holds: reconciliation.every((row) => row.agrees),
      detail: `per-input eligible counts implied by the ledger equal the v10 connection record on ${reconciliation.filter((row) => row.agrees).length} of ${reconciliation.length} inputs`
    },
    {
      id: "A10",
      holds: ledger.factors.every((factor) => factor.factor_ready === false && factor.approved === false),
      detail: "every factor row keeps factor_ready false and approved false: the acceptance makes no factor ready and approves nothing"
    }
  ];
  return {
    schema_version: GAP_LEDGER_SCHEMA,
    built_on: "2026-12-26",
    research_only: true,
    builder: "scripts/build_usd_25f_phase12_intake.js [--check]",
    purpose:
      "the Phase 12 gap ledger of the nine declared inputs, recomputed by the Data Gatherer from sealed dataset version 10, accepted on its own checks with the eleven collection-open factors and the next action each names",
    authority: "accepted_no_rule_approved_no_pa1_signed_no_value_collected_no_worker_started",
    source: {
      path: source.path,
      bytes: source.bytes,
      sha256: source.sha256,
      schema_version: ledger.schema_version,
      built_on: ledger.built_on,
      built_by: ledger.built_by
    },
    acceptance: {
      accepted_on: "2026-12-26",
      accepted_by: "coordinator",
      basis:
        "the ledger's own 86 checks, re-read here against the committed v10 connection record: every per-input eligible count it implies equals the connection record's own figure",
      what_it_accepts: [
        "the gap counts of the nine declared inputs at sealed dataset version 10: 4554 of 4689 records present, 135 absent",
        "the five inputs that cover every session (vix, front, spread, real, broad) and the four that are short (ice 44, gold 7, qqq 35, calendar 49)",
        "the stale counts under each input's own freshness rule: spread 20 and broad 115, every other input 0",
        "the two stale reconciliations against the register's blocker lines, which state missing and stale together",
        "the calendar under CAL-RULE-2: 472 verified, 49 unknown",
        "the eleven collection-open factors and the next action each names"
      ],
      what_it_does_not_establish: [
        "that any factor is ready, any requirement satisfied or any rule approved",
        "that a source is accepted or any right is held",
        "that an absent session can be filled, interpolated or carried forward",
        "that a stale record is missing: a stale record is present and older at the cutoff than its input's declared bound",
        "any collection beyond the register's own collection_permitted flags"
      ]
    },
    summary: {
      inputs: totals.inputs_declared,
      sessions: totals.sessions_requested_per_input,
      records_requested: totals.records_requested,
      records_present: totals.records_present,
      records_absent: totals.records_absent,
      records_absent_pct: totals.records_absent_pct,
      inputs_covering_every_session: [...totals.inputs_covering_every_session],
      inputs_short: totals.inputs_short.map((row) => ({ ...row })),
      stale_by_input: { ...totals.stale_by_input },
      records_stale: totals.records_stale_across_inputs,
      absent_by_input: { ...totals.absent_by_input },
      absent_by_reason: { ...totals.absent_by_reason },
      stale_reconciliation: totals.records_stale_reconciliation.map((row) => ({ ...row })),
      calendar: {
        rule_id: calendarRule.rule_id || null,
        verified: calendarVerified,
        unknown: totals.absent_by_input.calendar
      },
      factors: {
        total: ledger.factors.length,
        collection_open: openRows.length,
        open_factor_ids: openRows.map((row) => row.factor_id),
        open: openRows.map((row) => ({
          factor_id: row.factor_id,
          chain_id: row.chain_id,
          collection_permitted: row.collection_permitted === true,
          next_action: row.next_action
        }))
      },
      eligibility_reconciliation_with_v10_connection: reconciliation
    },
    checks,
    ok: checks.every((check) => check.holds === true),
    ledger,
    what_this_acceptance_does_not_establish:
      "no factor ready, no requirement satisfied, no rule approved, no PA-1 signed, no source accepted, no value collected, no absent session filled and no worker started"
  };

}

/**
 * Record 2: the final implementation requirements, incorporated.
 *
 * @param {object} options
 * @param {object} options.manifest the gatherer's manifest document
 * @param {Array<{part: number, file: string, bytes: number, sha256: string, document: object}>} options.parts
 * @param {object} options.decisionRules `config/usd_l1_decision_rules_v1.json`
 * @param {object} options.rulebook `config/usd_l1_factor_rulebook_v1.json`
 * @param {object} options.sealRecord the committed v10 seal record
 * @param {object} [options.receipt] the gatherer's filing receipt for the five parts, if filed
 */
function buildRequirementsRecord({ manifest, parts, decisionRules, rulebook, sealRecord, receipt = null }) {
  const body = (n) => parts.find((entry) => entry.part === n).document.body;
  const p1 = body(1);
  const p2 = body(2);
  const p5 = body(5);
  const model = p1.model;
  const mdRows = p1.acceptance.rows.map((row) => ({
    id: row.id,
    question: row.question,
    signals: [...(row.signals || [])],
    recommended_option: row.recommended_option,
    accepted_option: row.accepted_option,
    accepted_is_recommended: row.accepted_is_recommended === true,
    source_status: row.source_status,
    record_text: row.record_text,
    changes: [...(row.changes || [])]
  }));
  const vocabulary = p1.field_vocabulary;
  const factorRows = [3, 4, 5].flatMap((n) => body(n).factors.rows).map((row) => ({
    factor_id: row.factor_id,
    chain_id: row.chain_id,
    name: row.name,
    role: row.role && row.role.reconciled ? row.role.reconciled : null,
    casts_signal: row.casts_signal || null,
    family: row.family || null,
    shares_print_with: [...(row.shares_print_with || [])],
    book_fields: [...(row.book_fields || [])],
    h1_input: row.h1_input || null,
    series: [...(row.series || [])],
    accepted_decisions: (row.accepted_decisions || []).map((entry) => ({
      decision: entry.decision,
      accepted_option: entry.accepted_option
    })),
    open_judgement: row.open_judgement || null,
    interactions: [...(row.interactions || [])],
    vote: row.vote || null,
    definition_state: row.definition_state || null,
    requirement_state: row.requirement ? row.requirement.state : null,
    next_action: row.requirement ? row.requirement.next_action : null,
    factor_ready: row.factor_ready === true,
    approved: row.approved === true
  }));
  const filingFamilies = model.families.map((family) => ({
    id: family.id,
    label: family.label,
    weight: family.weight,
    signals: family.signals.map((signal) => signal.id)
  }));
  const configFamilies = decisionRules.families.map((family) => ({
    id: family.id,
    label: family.label,
    weight: family.weight,
    signals: family.signals.map((signal) => signal.id)
  }));
  const partsMatch = manifest.parts.every((row) => {
    const got = parts.find((entry) => entry.part === row.part);
    return Boolean(got) && got.bytes === row.bytes && got.sha256 === row.sha256 && got.file === row.file;
  });
  const expectedFactorIds = Array.from({ length: 25 }, (_, index) => `F${index + 1}`);
  const expectedDecisionIds = Array.from({ length: 8 }, (_, index) => `MD-${index + 1}`);
  const seriesRows = p2.series_requirements.rows || [];
  const addedSeries = p2.series_requirements.added_by_md_2_rows || [];
  const namedSeries = seriesRows.filter((row) => row.named_by_a_row === true).length + addedSeries.length;
  const filingSignals = model.families.flatMap((family) =>
    family.signals.map((signal) => ({ id: signal.id, factor_id: signal.factor_id, family: family.id }))
  );
  const chainIds = new Set(factorRows.map((row) => row.chain_id));
  const closingCounts = (p5.closing && p5.closing.counts) || {};
  const filingSeal = p1.dataset_v10 || {};
  const committedSeal = (sealRecord && sealRecord.dataset) || {};
  const bandsOf = (list) =>
    list.map((band) => ({
      band: band.band,
      label: band.label,
      min_agreement: band.min_agreement,
      min_participation: band.min_participation
    }));
  const capsOf = (list) => list.map((cap) => ({ when: cap.when, max_band: cap.max_band }));
  const checks = [
    {
      id: "B1",
      holds: parts.length === 5 && partsMatch,
      detail: `all ${parts.length} parts read back: bytes and sha256 equal the manifest on every part`
    },
    {
      id: "B2",
      holds: manifest.parts.every((row) => {
        const got = parts.find((entry) => entry.part === row.part);
        return Boolean(got) && got.document.submission_id === row.submission_id && got.document.part === row.part;
      }),
      detail: "every part is a submission envelope carrying its own submission_id and part number"
    },
    {
      id: "B3",
      holds:
        factorRows.length === 25 &&
        JSON.stringify(factorRows.map((row) => row.factor_id)) === JSON.stringify(expectedFactorIds),
      detail: `${factorRows.length} factor rows in register order`
    },
    {
      id: "B4",
      holds:
        mdRows.length === 8 &&
        JSON.stringify(mdRows.map((row) => row.id)) === JSON.stringify(expectedDecisionIds) &&
        mdRows.every((row) => row.accepted_is_recommended && row.accepted_option === row.recommended_option),
      detail: "8 decisions MD-1..MD-8, every one accepted as its recommended option"
    },
    {
      id: "B5",
      holds:
        vocabulary.declared_in_the_book === 23 &&
        vocabulary.added_by_md_2 === 1 &&
        vocabulary.total_after_md_2 === 24 &&
        vocabulary.rows.length === 24 &&
        vocabulary.rows.some((row) => row.id === "fx_usdjpy_momentum_1s_pct"),
      detail: `${vocabulary.declared_in_the_book} declared fields plus ${vocabulary.added_by_md_2} added by MD-2 = ${vocabulary.total_after_md_2}`
    },
    {
      id: "B6",
      holds:
        p2.series_requirements.count === 17 &&
        p2.series_requirements.added_by_md_2 === 1 &&
        seriesRows.length === 17 &&
        addedSeries.length === 1 &&
        namedSeries === 14,
      detail: `${p2.series_requirements.count} series plus ${p2.series_requirements.added_by_md_2} added by MD-2 = ${seriesRows.length + addedSeries.length}; ${namedSeries} are named by a row`
    },
    {
      id: "B7",
      holds: (p5.reconciliations.rows || []).length === 12 && (p5.escalations.rows || []).length === 11,
      detail: `${(p5.reconciliations.rows || []).length} reconciliations and ${(p5.escalations.rows || []).length} escalations carried`
    },
    {
      id: "B8",
      holds: JSON.stringify(filingFamilies) === JSON.stringify(configFamilies),
      detail: `the filing's ${filingFamilies.length} families and their ${filingSignals.length} signals equal config/usd_l1_decision_rules_v1.json`
    },
    {
      id: "B9",
      holds:
        JSON.stringify(bandsOf(model.bands)) === JSON.stringify(bandsOf(decisionRules.bands)) &&
        JSON.stringify(capsOf(model.caps)) === JSON.stringify(capsOf(decisionRules.caps)) &&
        model.eligibility.min_usable_signals === decisionRules.eligibility.min_usable_signals &&
        model.eligibility.min_usable_families === decisionRules.eligibility.min_usable_families,
      detail: `bands (${model.bands.length}), caps (${model.caps.length}) and eligibility (${model.eligibility.min_usable_signals} signals, ${model.eligibility.min_usable_families} families) equal the committed decision rules`
    },
    {
      id: "B10",
      holds:
        filingSignals.length === 12 &&
        new Set(filingSignals.map((signal) => signal.id)).size === 12 &&
        filingSignals.every((signal) => chainIds.has(signal.factor_id)),
      detail: "12 distinct signals, each naming one of the 25 factor rows as its owner"
    },
    {
      id: "B11",
      holds:
        filingSeal.version === 10 &&
        Boolean(filingSeal.seal) &&
        filingSeal.seal.sha256 === committedSeal.seal_sha256 &&
        filingSeal.set_sha256 === committedSeal.set_sha256,
      detail: `the dataset version 10 the filing reads is the committed seal record's: seal ${filingSeal.seal ? filingSeal.seal.sha256 : null}, set ${filingSeal.set_sha256}`
    },
    {
      id: "B12",
      holds:
        closingCounts.factors === 25 &&
        closingCounts.approved_model_mappings === 0 &&
        closingCounts.approved_definitions === 0 &&
        closingCounts.observations === 80,
      detail: `${closingCounts.factors} factors, ${closingCounts.observations} observations, ${closingCounts.approved_model_mappings} approved model mappings, ${closingCounts.approved_definitions} approved definitions`
    }
  ];
  if (receipt) {
    const receiptParts = receipt.parts || [];
    checks.push({
      id: "B13",
      holds:
        receipt.all_parts_byte_identical_in_inbox === true &&
        receiptParts.length === 5 &&
        receiptParts.every((row) => {
          const part = manifest.parts.find((entry) => entry.part === row.part);
          return Boolean(part) && row.local_sha256 === part.sha256 && row.inbox_sha256 === part.sha256;
        }),
      detail: `the gatherer's filing receipt records the five parts filed in part order with inbox bytes identical to the local bytes and matching the manifest on all ${receiptParts.length} parts`
    });
  }
  return {
    schema_version: REQUIREMENTS_SCHEMA,
    built_on: "2026-12-26",
    research_only: true,
    builder: "scripts/build_usd_25f_phase12_intake.js [--check]",
    purpose:
      "the final implementation requirements for the intended 25-factor USD Layer 1 model: the model definition the frozen decision rules and rulebook give, the eight MD answers the owner accepted on 2026-12-26, the 24-field vocabulary, the 18 series, 25 factor rows, 12 reconciliations, 11 escalations and the closing counts, each bound to the sha256 of the part it came from",
    authority: "incorporated_no_rule_approved_no_pa1_signed_no_factor_ready_no_value_collected",
    label: manifest.label,
    as_of: manifest.as_of,
    submission: { ...manifest.submission },
    envelope_order: manifest.envelope_order,
    parts: manifest.parts.map((row) => ({
      part: row.part,
      file: row.file,
      bytes: row.bytes,
      sha256: row.sha256,
      submission_id: row.submission_id,
      contains: [...row.contains]
    })),
    total_bytes: manifest.total_bytes,
    manifest_checks: { ...manifest.checks },
    model: {
      identity: {
        label: model.identity.label,
        title: model.identity.title,
        status: model.identity.status,
        proposed_on: model.identity.proposed_on,
        documents: { ...model.identity.documents },
        proposes: { ...model.identity.proposes },
        why_this_file_exists: model.identity.why_this_file_exists
      },
      key: model.model.key,
      version: model.model.version,
      status: model.model.status,
      frozen_on: model.model.frozen_on,
      rulebook: { ...model.model.rulebook },
      cutoff: model.model.cutoff,
      shape: model.model.shape,
      what_it_is_not: model.model.what_it_is_not,
      where_it_runs_today: model.model.where_it_runs_today,
      families: model.families.map((family) => ({
        id: family.id,
        label: family.label,
        weight: family.weight,
        signals: family.signals.map((signal) => ({
          id: signal.id,
          label: signal.label,
          factor_id: signal.factor_id,
          source: signal.source,
          vote_rule: signal.vote_rule,
          threshold_state: signal.threshold.threshold_state,
          decision: signal.threshold.decision
        }))
      })),
      direction: { ...model.direction },
      eligibility: { ...model.eligibility },
      gate: { ...model.gate },
      bands: model.bands.map((band) => ({ ...band })),
      caps: model.caps.map((cap) => ({ ...cap })),
      trade_rule: { ...model.trade_rule },
      non_voting_gate: { ...model.non_voting_gate },
      event_family: {
        family: model.event_family.family,
        signal: model.event_family.signal,
        factor_id: model.event_family.factor_id,
        rule: model.event_family.rule,
        clock: model.event_family.clock,
        carried: model.event_family.carried,
        absent: model.event_family.absent,
        calendar: { ...model.event_family.calendar }
      },
      safeguards: model.safeguards.map((entry) => ({ id: entry.id, rule: entry.rule })),
      roles: { counts: { ...model.roles.counts } },
      series_summary: { ...model.series_summary }
    },
    decisions_accepted: mdRows,
    field_vocabulary: {
      declared_in_the_book: vocabulary.declared_in_the_book,
      added_by_md_2: vocabulary.added_by_md_2,
      total_after_md_2: vocabulary.total_after_md_2,
      counted_against: vocabulary.counted_against,
      note: vocabulary.note,
      rows: vocabulary.rows.map((row) => ({
        id: row.id,
        series: row.series,
        unit: row.unit,
        form: row.form,
        observations_required: row.observations_required,
        age_profile: row.age_profile,
        max_age_business_days: row.max_age_business_days,
        required_by: [...row.required_by]
      }))
    },
    series: {
      count: p2.series_requirements.count,
      added_by_md_2: p2.series_requirements.added_by_md_2,
      note: p2.series_requirements.note,
      ids: [...seriesRows.map((row) => row.id), ...addedSeries.map((row) => row.id || row.id)],
      named_by_a_row: namedSeries,
      calendar_amendment: { ...p2.calendar }
    },
    factors: factorRows,
    reconciliations: p5.reconciliations.rows.map((row) => ({ ...row })),
    escalations: p5.escalations.rows.map((row) => ({ ...row })),
    closing: {
      counts: { ...closingCounts },
      contract_unresolved_addressed: p5.closing.contract_unresolved_addressed,
      what_this_does_not_establish: [...p5.closing.what_this_does_not_establish]
    },
    md_acceptance_note: p1.acceptance.what_the_acceptance_does,
    filing_receipt: receipt
      ? {
          kind: receipt.kind,
          filed_by: receipt.filed_by,
          assignment_id: receipt.assignment_id,
          transport: receipt.transport,
          order: receipt.order,
          manifest: { ...receipt.manifest },
          all_parts_byte_identical_in_inbox: receipt.all_parts_byte_identical_in_inbox === true,
          parts: (receipt.parts || []).map((row) => ({
            part: row.part,
            submission_id: row.submission_id,
            local_bytes: row.local_bytes,
            local_sha256: row.local_sha256,
            inbox_bytes: row.inbox_bytes,
            inbox_sha256: row.inbox_sha256
          }))
        }
      : null,
    checks,
    ok: checks.every((check) => check.holds === true),
    not_claimed:
      "no rule approved, no PA-1 signed, no factor ready, no requirement satisfied, no source accepted, no value collected, no model bound: every factor row keeps factor_ready false and approved false"
  };
}

module.exports = {
  ROOT,
  GATHERER,
  DOC,
  GAP_LEDGER_SCHEMA,
  REQUIREMENTS_SCHEMA,
  sha256,
  countKeys,
  buildGapLedgerRecord,
  buildRequirementsRecord
};



