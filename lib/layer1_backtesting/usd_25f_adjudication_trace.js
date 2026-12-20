/**
 * G8/G9 trace: the ten unmapped factors joined to the existing adjudication passages.
 *
 * This module records what the existing decisions say. It does not approve a rule, sign PA-1, promote a draft,
 * invent a mapping or change the request. The final adjudication rows are read from the local binding in
 * backtester/lib/usd_layer1_backtester/adjudication_review.js, which is joined to the registered manifest by
 * sha256; a passage is quoted only after it is found in its source file, and a missing passage is an error.
 *
 * Research only. Pure definitions and a join; no network, no storage write and no model change.
 */
"use strict";

const TRACE_SCHEMA = "usd-l1-25f-adjudication-trace-v1";

const DOC = Object.freeze({
  resolution: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/04_RESOLUTION_LOG.md",
  expansion: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/09_COLLECTION_EXPANSION_DECISIONS.md",
  ruleGaps: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/28_SELECTED_MODEL_RUN_AND_RULE_GAPS_20261210.md",
  remaining: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/34_EXACT_REMAINING_REQUIREMENTS_FOR_ASTRA_AND_DATA_GATHERER_20261215.md",
  collection: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/24_COLLECTION_AND_IMPORT_STATUS_20261210.md",
  pa1: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/32_PA1_DECISION_AND_CALENDAR_NEXT_20261215.md",
  rulebookV1: "config/usd_l1_factor_rulebook_v1.json",
  rulebookV2: "config/usd_l1_factor_rulebook_v2_draft.json",
  adjudication: "backtester/lib/usd_layer1_backtester/adjudication_review.js",
  manifest: "data/research/usd-session/final-adjudication-manifest.json",
});

const UNMAPPED_DECISIONS = Object.freeze([
  {
    factor_id: "F7",
    chain_id: "live.f7-economic-surprise",
    requirement_id: "CH-F7",
    classification: "missing_source_data",
    remaining_ambiguity:
      "No pre-release consensus archive or first-print archive exists at the cutoff, the stored usd_signal is excluded, and the surprise standardisation scale is undefined.",
    smallest_decision:
      "Owner: authorise or refuse a licensed historical consensus archive with an as-of timestamp; coordinator: state the standardisation scale. Until then F7 stays absent, not zero.",
    owner: "Owner (consensus rights) with Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 17", needle: "17. **F7/F25 consensus" },
      { path: DOC.expansion, label: "pre-release consensus row", needle: "**Pre-release consensus**" },
    ],
  },
  {
    factor_id: "F8",
    chain_id: "live.f8-fed-bias",
    requirement_id: "CH-F8",
    classification: "internal_rule_with_staged_archive",
    remaining_ambiguity:
      "The 2026-11-04 adjudication records no statement archive at the cutoff, while a 23-statement FOMC archive is now staged and f8_fed_bias.js applies a labelling rule that is a development assumption, excluded from the score and gates. Comparator and model-information boundary remain A-04/OJ-2.",
    smallest_decision:
      "Ratify or replace the Fed-bias labelling rule, prior comparator and model-information boundary; report the factor only and do not score it.",
    owner: "Research owner / coordinator",
    later: [
      { path: DOC.remaining, label: "section 1 item 6", needle: "6. **F8 labelling assumption" },
      { path: DOC.ruleGaps, label: "section 3.4", needle: "### 3.4 F8" },
      { path: DOC.expansion, label: "FOMC text row", needle: "**FOMC text** — F8" },
    ],
    conflicts: [
      "The adjudication passage says no statement archive exists at the cutoff; doc 28 section 3.4 records that the archive is staged and the calculation exists. The archive does not ratify the rule.",
    ],
  },
  {
    factor_id: "F9",
    chain_id: "live.f9-dollar-smile",
    requirement_id: "CH-F9",
    classification: "internal_rule",
    remaining_ambiguity:
      "No independent raw series is accepted. The adjudication counts the smile elsewhere inside F1's VIX mechanisms; membership, signs and coefficients remain coordinator-owned (A-15).",
    smallest_decision:
      "Confirm F9 carries no separate vote and is read only through F1's VIX coordinates; if a separate rule is wanted, name membership, signs and coefficients.",
    owner: "Coordinator / Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 7", needle: "7. **F9 dollar smile" },
    ],
  },
  {
    factor_id: "F12",
    chain_id: "fx.usd-overnight-range-position",
    requirement_id: "CH-F12",
    classification: "internal_rule_and_missing_source",
    remaining_ambiguity:
      "The adjudication says the range needs a same-source intraday dollar path and an admissible cutoff quote and neither exists. The v2 draft writes the window and formula, RG-3 fixes 0.70/0.30 and 10 pips, and the frozen row text says 'no band, no threshold'; CH-F12 names DXY observations while the rulebook row names the cached EURUSD tape.",
    smallest_decision:
      "Confirm the instrument (DXY, not EURUSD), the window and cutoff quote, and ratify or replace the 0.70/0.30 and 10-pip thresholds while resolving the row-text contradiction.",
    owner: "Research owner / coordinator; Data Gatherer for the DXY path",
    later: [
      { path: DOC.remaining, label: "section 1 item 9", needle: "9. **F12 overnight range position" },
      { path: DOC.ruleGaps, label: "section 3.2", needle: "### 3.2 F12" },
    ],
    conflicts: [
      "The frozen row says 'no band, no threshold and no size weighting' while RG-3 sets 0.70/0.30 and a 10-pip floor; doc 28 section 3.2 says the contradiction must be resolved on the record.",
      "CH-F12 names DXY observations in the frozen window; the rulebook v1 row names the cached EURUSD tape.",
    ],
  },
  {
    factor_id: "F13",
    chain_id: "fx.usd-session-volatility-regime",
    requirement_id: "CH-F13",
    classification: "internal_rule_inactive",
    remaining_ambiguity:
      "The frozen rulebook row is inactive with no signals. The adjudication says same-source intraday DXY returns are absent; the 1.0 gate floor still reaches the decision through RG-4 although its input has never been present.",
    smallest_decision:
      "Confirm the row stays inactive and ratify or withdraw the 1.0 gate floor; no acquisition until a signal is attached.",
    owner: "Research owner / coordinator",
    later: [
      { path: DOC.remaining, label: "section 1 item 10", needle: "10. **F13 session volatility regime" },
      { path: DOC.ruleGaps, label: "section 3.3", needle: "### 3.3 F13" },
    ],
    conflicts: [
      "CH-F13 is 'Accepted and prioritised' while the frozen row is inactive and imposes no requirement on this model.",
    ],
  },
  {
    factor_id: "F16",
    chain_id: "risk.usd-safe-haven-demand",
    requirement_id: "CH-F16",
    classification: "internal_rule_and_missing_source",
    remaining_ambiguity:
      "The research candidate is a funding basis, option-skew or timestamped positioning series and none is named; the implemented RG-5 rule uses gold, USDJPY and USDCHF one-session legs already held, declared proxies. CH-F16 still asks for a basis, skew or flow source.",
    smallest_decision:
      "Name a positioning, skew or flow source and its access terms, or record F16 as dropped or as a declared proxy; no proxy may vote until an approved amendment exists.",
    owner: "Owner / Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 12", needle: "12. **F16 safe-haven demand" },
      { path: DOC.expansion, label: "positioning row", needle: "**Positioning / safe-haven flow**" },
    ],
    conflicts: [
      "CH-F16 and doc 09 name positioning/skew/flow with no source selected, while the rulebook row defines a gold/JPY/CHF composite. Putting a different instrument set under the same factor is a declared proxy, not an approved mapping.",
    ],
  },
  {
    factor_id: "F17",
    chain_id: "data.quality-gate-for-abstention",
    requirement_id: "CH-F17",
    classification: "internal_rule",
    remaining_ambiguity:
      "The adjudication rates F17 'Addressed' and is the only factor it certifies as required: a per-source timing, identity and completeness ledger with declared criticality that decides whether a morning produces a call at all. It is a non-voting gate, not a market source; the seven-clock mapping remains A-14 and the rulebook row's volatility-ratio input has never been present.",
    smallest_decision:
      "Confirm the seven-clock to F17 state mapping (A-14) and the declared model criticality; build the ledger as code rather than acquiring a new feed.",
    owner: "Coordinator / Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 13", needle: "13. **F17 quality gate" },
      { path: DOC.expansion, label: "data-quality gate row", needle: "**Data-quality gate** — F17" },
    ],
  },
  {
    factor_id: "F21",
    chain_id: "rates.term-premium-and-curve",
    requirement_id: "CH-F21",
    classification: "internal_rule",
    remaining_ambiguity:
      "The 2026-11-04 adjudication excludes the curve: slope is already read by F2 and F4 and a term-premium model cannot be backdated with full-sample estimates. CH-F21 is accepted unchanged (matched DGS10/DGS2 slope plus an optional term-premium model with period-available parameters) and the rulebook v1 row is excluded. D4 proved ten same-date identity matches against the NY Fed ACMTP10 file; 498 in-window rows exist, the publisher re-estimates monthly with no clock, and nothing was stored.",
    smallest_decision:
      "State F21's role (excluded or slope-only, or a term-premium component or slope input) and the admissible historical vintage rule for the ACM series; if a component, name ACMTP10 and its clock. No premium is stored until that record exists.",
    owner: "Research owner / coordinator",
    later: [
      { path: DOC.remaining, label: "section 1 item 5", needle: "5. **F21 term premium" },
      { path: DOC.remaining, label: "section 2 item D4", needle: "4. **D4 — F21 ACM" },
      { path: DOC.collection, label: "S8 NY Fed row", needle: "| S8 NY Fed |" },
    ],
    conflicts: [
      "The adjudication treatment is excluded and the rulebook v1 row role is excluded, while CH-F21 is accepted unchanged and the request carries F21 as one of the 25 required factors with no approved mapping.",
    ],
  },
  {
    factor_id: "F22",
    chain_id: "rates.credit-spread-delta",
    requirement_id: "CH-F22",
    classification: "missing_source_data",
    remaining_ambiguity:
      "The adjudication excludes the credit channel (gap code, sign unresolved, no pre-registered coefficient) yet says the HY OAS series 'is present at the cutoff', so the data gap is closed. Later records say there is no entitlement, the values are withheld, four FRED GETs returned zero bytes, and storage/derived reuse needs written permission. CH-F22 keeps HY OAS as a candidate with rights and index composition unresolved.",
    smallest_decision:
      "Record whether F22 is excluded from the 25-factor book (as the adjudication treatment and rulebook row say) or pursue written storage/derived-reuse permission for BAMLH0A0HYM2 plus the index composition version; no value is stored before that.",
    owner: "Owner / Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 16", needle: "16. **F22 credit-spread rights" },
      { path: DOC.collection, label: "S9 ICE BofA via FRED row", needle: "| S9 ICE BofA via FRED |" },
    ],
    conflicts: [
      "The adjudication says the HY OAS series is present at the cutoff and the data gap is closed; doc 24 records no entitlement and values withheld. Presence in a source and permission to store are different facts.",
      "The adjudication and rulebook v1 exclude the credit channel, while CH-F22 remains accepted as a candidate in the research register.",
    ],
  },
  {
    factor_id: "F25",
    chain_id: "macro.release-surprise-at-first-print",
    requirement_id: "CH-F25",
    classification: "missing_source_data",
    remaining_ambiguity:
      "The adjudication keeps the surprise definition and records the same missing archive as F7: no pre-release consensus and no first-print archive, with the exact-session effect unmeasured. D5 (first-print archive check for the 46 stored releases) is outstanding and consensus is null on all of them.",
    smallest_decision:
      "Owner: authorise or refuse a licensed pre-release consensus archive with an as-of timestamp and a first-print archive; coordinator: confirm the component, unit and period mapping. F25 is not a second dataset.",
    owner: "Owner (consensus rights) / Research owner",
    later: [
      { path: DOC.remaining, label: "section 1 item 17", needle: "17. **F7/F25 consensus" },
      { path: DOC.remaining, label: "section 2 item D5", needle: "5. **D5 — F25 first-print archive check" },
      { path: DOC.expansion, label: "pre-release consensus row", needle: "**Pre-release consensus**" },
    ],
  },
]);


const APPROVED_MAPPINGS = Object.freeze([
  {
    factor_id: "F5",
    requirement_id: "CH-F5",
    path: DOC.resolution,
    needle: "| CH-F5 |",
    mapping: "DTWEXBGS accepted as a broad dollar index, explicitly not DXY",
    scope: "requirement adjudication in the resolution log; not a model approval and not a licence for retention",
  },
  {
    factor_id: "F6",
    requirement_id: "CH-F6",
    path: DOC.ruleGaps,
    needle: "`H1-A03` (contract v0.1.3, decided 2026-12-10)",
    mapping: "OANDA XAU/USD one-hour proxy approved as the H1 gold input under amendment H1-A03",
    scope: "owner-approved input amendment; the factor stays NOT ACCEPTED because permission and vintage remain open",
  },
]);

function findLine(text, needle, label) {
  const lines = String(text || "").split(/\r?\n/);
  const index = lines.findIndex((line) => line.includes(needle));
  if (index < 0) throw new Error(`passage not found for ${label}: ${needle}`);
  return { line: index + 1, text: lines[index].trim() };
}

function tableCells(line) {
  return String(line)
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

function buildAdjudicationTrace({ sourceTexts, rulebookV1, rulebookV2, reviewRows, manifestRows }) {
  const resolutionText = sourceTexts[DOC.resolution];
  const adjudicationText = sourceTexts[DOC.adjudication];
  if (!resolutionText || !adjudicationText) {
    throw new Error("buildAdjudicationTrace needs the resolution log and adjudication review text");
  }
  const rows = UNMAPPED_DECISIONS.map((decision) => {
    const adjudication = reviewRows.find((row) => row.factor_id === decision.chain_id);
    if (!adjudication) throw new Error(`final adjudication row is missing for ${decision.chain_id}`);
    const adjudicationLine = findLine(adjudicationText, `factor_id: "${decision.chain_id}"`, decision.chain_id);
    const resolutionLine = findLine(resolutionText, `| ${decision.requirement_id} |`, decision.requirement_id);
    const cells = tableCells(resolutionLine.text);
    const rulebookV1Row = (rulebookV1.rows || []).find((row) => row.id === decision.chain_id) || null;
    const rulebookV2Row = (rulebookV2.rows || []).find((row) => row.id === decision.chain_id) || null;
    const registered = (manifestRows || []).find((row) => row.factor_id === decision.chain_id) || null;
    const later = (decision.later || []).map((passage) => ({
      path: passage.path,
      label: passage.label,
      ...findLine(sourceTexts[passage.path], passage.needle, `${decision.factor_id} ${passage.label}`),
    }));
    return {
      factor_id: decision.factor_id,
      chain_id: decision.chain_id,
      requirement_id: decision.requirement_id,
      classification: decision.classification,
      rulebook_v1: rulebookV1Row
        ? {
            path: DOC.rulebookV1,
            version: rulebookV1.version,
            status: rulebookV1.status,
            role: rulebookV1Row.role,
            signals: rulebookV1Row.signals || [],
            inputs: rulebookV1Row.inputs || [],
            open_judgement: rulebookV1Row.open_judgement || null,
            approved: false,
          }
        : null,
      rulebook_v2_draft: rulebookV2Row
        ? {
            path: DOC.rulebookV2,
            version: rulebookV2.version,
            status: rulebookV2.status,
            engine_consumable: rulebookV2.engine_consumable === true,
            role: rulebookV2Row.role,
            inputs: rulebookV2Row.inputs || [],
            approved: false,
          }
        : null,
      final_adjudication: {
        path: DOC.adjudication,
        line: adjudicationLine.line,
        passage: adjudicationLine.text,
        document: DOC.manifest,
        document_id: registered ? registered.document_id || null : null,
        registered_sha256: registered ? registered.sha256 || null : null,
        adjudication_date: "2026-11-04",
        disposition: adjudication.disposition,
        treatment: adjudication.treatment,
        gap: adjudication.gap,
        data_class: adjudication.data_class,
        verdict: adjudication.verdict,
        candidate: adjudication.candidate,
        reason: adjudication.reason,
        approved: false,
      },
      requirement_resolution: {
        path: DOC.resolution,
        line: resolutionLine.line,
        passage: resolutionLine.text,
        disposition: cells[1] || null,
        attribution: cells[2] || null,
        resolution: cells[3] || null,
      },
      later_passages: later,
      approved_mapping: null,
      remaining_ambiguity: decision.remaining_ambiguity,
      smallest_decision: decision.smallest_decision,
      owner: decision.owner,
      conflicts: decision.conflicts || [],
    };
  });

  const crypto = require("node:crypto");
  const sourceHashes = Object.fromEntries(
    Object.entries(sourceTexts).map(([relative, text]) => [relative, crypto.createHash("sha256").update(text).digest("hex")])
  );
  const f21 = rows.find((row) => row.factor_id === "F21");
  return {
    schema_version: TRACE_SCHEMA,
    as_of: "2026-12-20",
    research_only: true,
    authority: "trace_only_no_rule_approved_no_pa1_signed",
    request_unchanged: true,
    model_approval: "separate from this trace; PA-1 remains unsigned and no draft is promoted",
    source_hashes: sourceHashes,
    final_adjudication_registration: {
      manifest: DOC.manifest,
      source_document: "docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md",
      note: "the joined verdict, treatment, gap, candidate and reason are bound to the registered manifest hash; the adjudication output document is not in this checkout",
    },
    unmapped_factors: rows,
    f21_role_and_vintage: f21
      ? {
          factor_id: "F21",
          requirement_id: "CH-F21",
          adjudication_treatment: f21.final_adjudication.treatment,
          rulebook_v1_role: f21.rulebook_v1 ? f21.rulebook_v1.role : null,
          requirement_disposition: f21.requirement_resolution.disposition,
          role_options: ["excluded or slope-only", "term-premium component", "input to the slope"],
          historical_vintage: {
            candidate_series: "NY Fed ACM term premium, sheet ACM Daily, column ACMTP10",
            in_window_rows: 498,
            published_cadence: "daily series; publisher re-estimates once a month with no release clock",
            d4_receipt: "ten same-date identity matches, 2024-12-02..2024-12-06 and 2026-11-23..2026-11-30, premium not stored",
            unresolved: "whether the admissible value is the vintage known at the cutoff or the latest revised series",
          },
          smallest_decision: f21.smallest_decision,
          approved: false,
        }
      : null,
    approved_mappings_supported: APPROVED_MAPPINGS.map((entry) => ({
      factor_id: entry.factor_id,
      requirement_id: entry.requirement_id,
      mapping: entry.mapping,
      scope: entry.scope,
      approved_for_model: false,
      source: { path: entry.path, ...findLine(sourceTexts[entry.path], entry.needle, entry.factor_id) },
    })),
    count: {
      unmapped_factors: rows.length,
      with_approved_mapping: rows.filter((row) => row.approved_mapping !== null).length,
      internal_rule: rows.filter((row) => /^internal_rule/.test(row.classification) && row.classification !== "internal_rule_and_missing_source").length,
      missing_source_data: rows.filter((row) => row.classification === "missing_source_data").length,
      mixed: rows.filter((row) => row.classification === "internal_rule_and_missing_source").length,
    },
    what_this_does_not_establish: [
      "that any of the ten unmapped factors has an approved model mapping: none does",
      "that the experimental rulebook or the unapproved v2 draft is an approved rule",
      "that PA-1 is signed, a model is selected or a factor rule is ratified",
      "that any evidence is stored, imported or collected",
    ],
  };
}

module.exports = {
  TRACE_SCHEMA,
  DOC,
  UNMAPPED_DECISIONS,
  APPROVED_MAPPINGS,
  findLine,
  buildAdjudicationTrace,
};
