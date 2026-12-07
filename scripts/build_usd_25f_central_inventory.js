#!/usr/bin/env node
"use strict";

/**
 * Build the central inventory for the USD 25-factor backtest - what the assignment's own requirements
 * need, what the warehouse actually holds for it, and what is still blocked.
 *
 *   node scripts/build_usd_25f_central_inventory.js           write the inventory and its matrix
 *   node scripts/build_usd_25f_central_inventory.js --check    rebuild and compare, read-only
 *   node scripts/build_usd_25f_central_inventory.js --print    print the summary only
 *
 * The required variables come from this assignment's requirements register, and from nothing else.
 * The H1 model package, the H1 coverage screen and the legacy nine-input bundles are refused by
 * `lib/data_gatherer_identity` as requirement or input sources: they describe a different model, and a
 * missing H1 file must not be able to change what this backtest says it needs.
 *
 * Inputs, all committed, none of them an H1 artefact:
 *   .../v0.1.2/requirements.register.json        25 chains, 62 requirements, two-year window
 *   .../v0.1.2/assignment.config.json            the recorded window, warm-up and gate flags
 *   .../v0.1.2/confirmed.spec.json               what the review confirmed and left open
 *   .../v0.1.2/09_COLLECTION_EXPANSION_DECISIONS.md   the named decisions, by id
 *   .../v0.1.2/inventory/usd-25f-storage-snapshot.json  what storage holds, measured without values
 *   datasets/front.v3.seal.json                  the sealed gatherer package set
 *   datasets/front.retrieval-attempts.json       every retrieval attempt behind that seal
 *
 * Research only. Reads committed files; no network, no database, no workflow, no package edit.
 */

const fs = require("node:fs");
const path = require("node:path");
const { canonicalText, sha256, stableStringify } = require("../lib/layer1_backtesting/engine");
const identity = require("../lib/data_gatherer_identity");

const ROOT = path.resolve(__dirname, "..");

const ASSIGNMENT_DIR = identity.ASSIGNMENT_DIR;
const REGISTER_PATH = identity.EXPECTED.requirements_register;
const CONFIG_PATH = identity.EXPECTED.assignment_config;
const SPEC_PATH = identity.EXPECTED.confirmed_spec;
const SNAPSHOT_PATH = `${ASSIGNMENT_DIR}/inventory/usd-25f-storage-snapshot.json`;
const DECISIONS_PATH = `${ASSIGNMENT_DIR}/09_COLLECTION_EXPANSION_DECISIONS.md`;
// Where source research stands, factor by factor. Read for stage and blocking action only: a research
// stage is not a permission, not a licence and not a collected row.
const RESEARCH_PATH = `${ASSIGNMENT_DIR}/inventory/usd-25f-source-research-20261207.json`;
const SEAL_PATH = "datasets/front.v3.seal.json";
const ATTEMPTS_PATH = "datasets/front.retrieval-attempts.json";
const OUT_JSON = `${ASSIGNMENT_DIR}/inventory/usd-25f-central-inventory.json`;
const OUT_MD = `${ASSIGNMENT_DIR}/10_CENTRAL_INVENTORY_MATRIX.md`;

// Listed only so the refusal is visible: not one of these is read as a requirement source.
const REFUSED_INPUTS = Object.freeze([
  "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
  "backtester/packages/USD-L1-25F-H1-v0.1.0/rows.json",
  "data/usd-layer1-backtester/backtesting-screen-v1.json",
  "data/usd-layer1-backtester/h1-v1/",
  "h1.coverage"
]);


/**
 * What each stored series can serve, judged against the register's own wording. This is a reading of
 * committed text plus a measured key list, not a measurement of fitness: identity, unit, revision and
 * publication timing still have to be verified per series before any of it is usable.
 *
 * Relationships, strongest first:
 *   identity_match     the register names this instrument/series for this requirement
 *   partial            same family, but a leg, convention, source or coverage is still unresolved
 *   identity_mismatch  a different instrument; the register forbids it for this use
 */
const SERIES_ROLE = {
  vix_level: {
    table: "historical_macro_series",
    covers: [
      { requirement: "CH-F1", relationship: "identity_match", note: "Cboe VIX daily close is what CH-F1 names; the stored vendor symbol is VIXCLS." },
      { requirement: "CH-F14", relationship: "partial", note: "Level is stored; the change at the cutoff needs the aligned clock and lookback, which no receipt records." },
      { requirement: "CH-F15", relationship: "partial", note: "VIX is one named component of the cross-asset state, not the state." }
    ]
  },
  us_2y_yield: {
    table: "historical_macro_series",
    covers: [
      { requirement: "CH-F2", relationship: "identity_match", note: "DGS2 is the named lineage; the sealed first slice carries the same series." },
      { requirement: "CH-F3", relationship: "partial", note: "US leg only; the German leg is a separate unresolved instrument." },
      { requirement: "CH-F18", relationship: "partial", note: "DGS2 is named, the 3M bill series is absent." },
      { requirement: "CH-F19", relationship: "partial", note: "US leg only; no foreign series and no country weights." },
      { requirement: "CH-F21", relationship: "partial", note: "One curve leg; no term-premium model output or parameters." }
    ]
  },
  de_2y_yield: {
    table: "historical_macro_series",
    covers: [
      {
        requirement: "CH-F3",
        relationship: "partial",
        note:
          "Two vendor symbols share one key (a Bundesbank ZAR identifier and DE2Y_PLACEHOLDER) and 21 dates are duplicated, so the German leg is not convention-verified."
      }
    ]
  },
  us_10y_real_yield: {
    table: "historical_macro_series",
    covers: [
      { requirement: "CH-F4", relationship: "identity_match", note: "DFII10 is named; the optional 5Y leg is absent." },
      { requirement: "CH-F20", relationship: "partial", note: "10Y stored, 5Y absent, nominal legs not joined." },
      { requirement: "CH-F21", relationship: "partial", note: "One real leg of a curve and term-premium requirement." }
    ]
  },
  us_10y_yield: {
    table: "historical_macro_series",
    covers: [
      { requirement: "CH-F21", relationship: "partial", note: "Nominal 10Y stored; term-premium output and parameters are not data." },
      { requirement: "CH-F4", relationship: "partial", note: "Nominal leg only; CH-F4 requires the real yield." }
    ]
  },
  dxy_level: {
    table: "historical_macro_series",
    covers: [
      { requirement: "CH-F5", relationship: "identity_match", note: "CH-F5 names DTWEXBGS as its own series and DTWEXBGS is what is stored; the register notes its availability follows the H.10 release rather than the row date, and no release instant is recorded." },
      { requirement: "TGT-01", relationship: "identity_mismatch", note: "A broad trade-weighted index may not stand in for the ICE DXY cash index the label needs." },
      { requirement: "CH-F11", relationship: "identity_mismatch", note: "Momentum needs same-source DXY observations, not a broad index." },
      { requirement: "CH-F12", relationship: "identity_mismatch", note: "Range position needs same-source DXY observations." },
      { requirement: "CH-F13", relationship: "identity_mismatch", note: "Realised volatility needs same-source DXY returns on a frozen grid." }
    ]
  },
  crypto_fear_greed: {
    table: "historical_macro_series",
    covers: [
      {
        requirement: "CH-F15",
        relationship: "partial",
        note: "A sentiment index is not one of the named VIX/equity/gold/credit components, and it is not venue-verified BTC."
      }
    ]
  }
};

Object.assign(SERIES_ROLE, {
  qqq_nq_proxy: {
    table: "historical_price_series",
    covers: [
      {
        requirement: "CH-F10",
        relationship: "partial",
        note: "The stored symbol is QQQ, which CH-F10 names, but the archive is a proxy bundle with no entitlement or fund-NAV provenance recorded."
      }
    ]
  },
  btc_usd_spot: {
    table: "historical_price_series",
    covers: [
      {
        requirement: "CH-F15",
        relationship: "partial",
        note: "BTC is optional for CH-F15 and must be venue-verified; a single aggregated spot symbol with no venue is not that."
      }
    ]
  },
  gold_spot_usd: {
    table: "historical_price_series",
    covers: [
      {
        requirement: "CH-F6",
        relationship: "identity_mismatch",
        note: "The stored symbol is GLD, an ETF; CH-F6 needs the LBMA Gold Price at the London session or a separately specified CME contract."
      }
    ]
  },
  xauusd_spot: {
    table: "historical_price_series",
    covers: [
      {
        requirement: "CH-F6",
        relationship: "identity_mismatch",
        note: "An OANDA XAU/USD quote is a broker spot price, not the LBMA Gold Price auction."
      }
    ]
  },
  eurusd: {
    table: "historical_price_series",
    covers: [
      {
        requirement: "TGT-01",
        relationship: "identity_mismatch",
        note: "A bilateral pair is one of the substitutes the assignment explicitly prohibits for the dollar label."
      }
    ]
  }
});

Object.freeze(SERIES_ROLE);

/**
 * Chains that need no series of their own. Both codes are FIXED in the register, so there is nothing
 * to collect for them and nothing here may be read as a collection gap for the chain itself.
 */
const CHAIN_STATE_OVERRIDES = Object.freeze({
  "live.f9-dollar-smile":
    "no_own_series: F9 is a fixed regime transform over the VIX, rates and broad-dollar lineage; CH-F9 declares no field of its own.",
  "data.quality-gate-for-abstention":
    "metadata_ledger_present: CH-F17 is FIXED and its inputs are the gatherer's own clock and completeness states, which exist as data_gatherer_source_observations and data_gatherer_availability_evidence rows, not as a market series."
});

/**
 * A chain whose table has rows but nothing eligible for it. Kept separate from the state overrides so
 * that "absent" always means "no eligible stored series", never "no row anywhere in the warehouse",
 * and the reason a row is ineligible is stated next to it.
 */
const CHAIN_STORAGE_NOTES = Object.freeze({
  "calendar.known-releases-between-cutoff-and-endpoint":
    "253 event rows fall inside the window, but every one of them comes from a commercial calendar feed; no dated official capture, schedule vintage or IANA offset is recorded, so none of them is eligible for CH-F23 and the state stays absent.",
  "calendar.days-since-and-until-high-impact-events":
    "The only in-window event material is those same commercial feed rows and no importance classification is recorded, so the distance requirement cannot be computed from them."
});

/**
 * The decisions 09_COLLECTION_EXPANSION_DECISIONS.md names, with the requirements each one gates.
 * `recommendation` quotes the document; `owner_decision` stays null until the owner answers, and no row
 * authorises collection.
 */
const DECISIONS = Object.freeze([
  { id: "D1", subject: "FRED/ALFRED DGS2 for the sealed first slice", recommendation: "approve now", gates: ["CH-F2"] },
  { id: "D2", subject: "official ICE DXY cash index terms and a 05:00 London sample", recommendation: "authorise the written enquiry only", gates: ["TGT-01", "TGT-02", "TGT-05", "CH-F11", "CH-F12", "CH-F13"] },
  { id: "D3", subject: "point-in-time pre-release consensus", recommendation: "authorise the question; park the factor if the answer is no", gates: ["CH-F7", "CH-F25", "EV-05", "LED-04"] },
  { id: "D4", subject: "dated official release-calendar captures", recommendation: "authorise the capture schedule", gates: ["CH-F23", "CH-F24", "EV-01", "EV-03"] },
  { id: "D5", subject: "the remaining FRED series on a storage-only basis", recommendation: "approve D5 with D1", gates: ["CH-F4", "CH-F5", "CH-F18", "CH-F21", "CH-F22"] },
  { id: "D6", subject: "Bundesbank ZAR rather than ZST as the German 2Y leg", recommendation: "confirm ZAR", gates: ["CH-F3"] },
  { id: "D7", subject: "LBMA Gold Price or a separately specified CME contract", recommendation: "defer until the model names which one it reads", gates: ["CH-F6"] },
  { id: "D8", subject: "QQQ official fund data export", recommendation: "keep absent this cycle", gates: ["CH-F10"] },
  { id: "D9", subject: "FOMC text extractor and prior comparator", recommendation: "defer", gates: ["CH-F8", "LED-10"] },
  { id: "D10", subject: "a positioning or safe-haven flow source", recommendation: "drop for this cycle", gates: ["CH-F16", "EV-07"] },
  { id: "D11", subject: "Cboe VIX with D5", recommendation: "include in D5", gates: ["CH-F1", "CH-F14"] }
]);

/**
 * Owner instructions that were recorded outside the reviewed configuration.
 *
 * The gate flags in assignment.config.json are the reviewed state of 2026-12-01 and they are not edited
 * here. Three later instructions exist. On 2026-12-05 the owner authorised the DGS2 component's full
 * 521-session collection, and it was carried out as version 4. On 2026-12-06 the owner directed the
 * warm-up repair of the same window (seven days, read floor 2024-11-25), carried out as version 5, and
 * then authorised lowering that read floor to 2024-11-21 for a corrected version 6, which is what
 * storage holds now. Reporting any of them as "no authorisation" because the decision table's
 * `owner_decision` is null would be false; reporting any as source approval would also be false. Each
 * is recorded as what it is, with its citation and its limits, and none confers anything on any other
 * series.
 *
 * They are separate rows rather than one amended row on purpose: versions 5 and 6 re-read the same
 * window under different bounds, so folding either into D1 would have changed what D1 says it
 * authorised after the fact.
 */
const RECORDED_AUTHORISATIONS = Object.freeze([
  {
    decision: "D1",
    attribution: "OWNER_INSTRUCTION",
    recorded_at: "2026-12-05",
    subject: "the DGS2 component, full 521-session window, collected with existing access only",
    authorises: [
      "deployment of the collection workflow",
      "network collection from FRED/ALFRED already in use for the six stored sessions",
      "the full 2024-12-01..2026-11-30 window rather than the six-session slice",
      "storage of the result as dataset version 4"
    ],
    carried_out: {
      dataset_version: 4,
      sessions: 521,
      ingestion_run_id: "23402d5c-e217-4721-ac1d-fc66b167b34b",
      seal: "datasets/front.v4.seal.json",
      observed_in: "inventory/usd-25f-storage-after-v4.json"
    },
    does_not_authorise: [
      "any series other than DGS2",
      "a purchase, subscription, trial or API-credit spend",
      "public redistribution of raw values",
      "source approval, readiness or any model decision"
    ],
    citation: {
      committed_path: null,
      present_in_this_checkout: false,
      cited_by: "docs/data-gatherer/DGS2_FULL_WINDOW_COLLECTION_20261206.md",
      cited_path: "data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json",
      note:
        "the cited file is not in the committed tree, so this row records the instruction as relayed and names the gap rather than promoting an uncommitted file to authority"
    }
  },
  {
    decision: "D1-WARMUP",
    attribution: "OWNER_INSTRUCTION",
    recorded_at: "2026-12-06",
    subject:
      "the DGS2 component's warm-up repair: the same 521-session window re-collected as dataset version 5, existing access only",
    authorises: [
      "one re-collection of the same 2024-12-01..2026-11-30 window from FRED/ALFRED already in use for it",
      "a seven-day warm-up counted back from the first session rather than from the window start, so the read floor is 2024-11-25 and no earlier date is read",
      "storage of the result as dataset version 5, leaving versions 1 to 4 readable"
    ],
    carried_out: {
      dataset_version: 5,
      sessions: 521,
      ingestion_run_id: "a586f1f2-bc6d-47ed-9aae-95a61f5404ac",
      seal: "datasets/front.v5.seal.json",
      observed_in: "docs/data-gatherer/DGS2_WARM_UP_REPAIR_V5_20261206.md, section 3"
    },
    does_not_authorise: [
      "any series other than DGS2",
      "any date before 2024-11-25, so the first window session still carries five operands where six are declared",
      "a change to the packages versions 1 to 4 hold, a source approval, a readiness claim or a redistribution right",
      "a purchase, subscription, trial or API-credit spend"
    ],
    citation: {
      committed_path: null,
      present_in_this_checkout: false,
      cited_by: "docs/data-gatherer/DGS2_WARM_UP_REPAIR_V5_20261206.md",
      cited_path: null,
      note:
        "this instruction reached the repository as a working-session direction on 2026-12-06 rather than as a committed file, so it is recorded as relayed for the same reason D1 is; it does not widen D1's bounds and it does not restate D1's version number"
    }
  },
  {
    decision: "D1-WARMUP-FLOOR",
    attribution: "OWNER_INSTRUCTION",
    recorded_at: "2026-12-06",
    subject:
      "the DGS2 component's read-floor correction: the same 521-session window re-collected as dataset version 6, existing access and private storage only",
    authorises: [
      "lowering the DGS2 observation read floor from 2024-11-25 to 2024-11-21, for version 6 only",
      "one re-collection of the same 2024-12-01..2026-11-30 window from the FRED/ALFRED access already in use",
      "storage of the result as dataset version 6, leaving versions 1 to 5 readable"
    ],
    carried_out: {
      dataset_version: 6,
      sessions: 521,
      ingestion_run_id: "74fe6daa-7371-4ef5-8a8b-1c148d3ae72d",
      seal: "datasets/front.v6.seal.json",
      records_with_a_computed_change: 521,
      observed_in: "docs/data-gatherer/DGS2_WARM_UP_COLLECTION_V6_20261206.md"
    },
    does_not_authorise: [
      "any series other than DGS2",
      "a read floor earlier than 2024-11-21, or any change to the bounds versions 4 and 5 were collected under",
      "a change to the scored period, to a model calculation, to a source approval, to a readiness claim or to any redistribution right",
      "a purchase, subscription, trial or API-credit spend"
    ],
    citation: {
      committed_path: null,
      present_in_this_checkout: false,
      cited_by: "docs/data-gatherer/DGS2_WARM_UP_COLLECTION_V6_20261206.md",
      cited_path: null,
      note:
        "relayed in the working session of 2026-12-06 and recorded here as relayed, for the same reason D1 and D1-WARMUP are; it widens D1's read bound by four calendar days and authorises no new series"
    }
  }
]);




function readText(root, relative) {
  identity.assertOwnRequirementSource(relative);
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) throw new Error(`missing committed input ${relative}`);
  const text = fs.readFileSync(file, "utf8");
  // Hash the checkout-independent text, so a CRLF working tree and an LF clone agree on the digest.
  return { path: relative, text, sha256: sha256(canonicalText(text).replace(/^\uFEFF/, "")) };
}

function readJson(root, relative) {
  const { text, sha256: digest } = readText(root, relative);
  return { path: relative, value: JSON.parse(text), sha256: digest };
}

function countBy(list, keyFn) {
  const counts = {};
  for (const item of list) {
    const key = keyFn(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([left], [right]) => (left < right ? -1 : 1)));
}

function table(headers, rows) {
  const escape = (cell) => String(cell === null || cell === undefined ? "" : cell).replace(/\|/g, "\\|");
  const lines = [`| ${headers.map(escape).join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`];
  for (const row of rows) lines.push(`| ${row.map(escape).join(" | ")} |`);
  return lines.join("\n");
}

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/** Every distinct variable the chain-bound requirements name, with the chains that need it. */
function requiredVariables(register) {
  const byVariable = new Map();
  for (const requirement of register.requirements) {
    if (!Array.isArray(requirement.chains) || requirement.chains.length === 0) continue;
    const codes = requirement.chains.map((id) => (register.chains.find((chain) => chain.id === id) || {}).label).filter(Boolean);
    for (const field of requirement.fields || []) {
      let entry = byVariable.get(field);
      if (!entry) {
        entry = { variable: field, chains: new Set(), requirement_ids: new Set(), categories: new Set() };
        byVariable.set(field, entry);
      }
      for (const code of codes) entry.chains.add(code);
      entry.requirement_ids.add(requirement.id);
      entry.categories.add(requirement.category);
    }
  }
  const order = (code) => Number(String(code).slice(1));
  const variables = [...byVariable.values()]
    .map((entry) => ({
      variable: entry.variable,
      chains: [...entry.chains].sort((left, right) => order(left) - order(right)),
      requirement_ids: [...entry.requirement_ids].sort(),
      categories: [...entry.categories].sort()
    }))
    .sort((left, right) => (left.chains[0] === right.chains[0] ? (left.variable < right.variable ? -1 : 1) : order(left.chains[0]) - order(right.chains[0])));
  const perChain = {};
  for (const chain of register.chains) {
    perChain[chain.label] = variables.filter((entry) => entry.chains.includes(chain.label)).length;
  }
  return { variables, perChain };
}

/** Which stored series the register's own wording lets each chain use, and with what confidence. */
function chainLinks(register, chain) {
  const requirementIds = register.requirements
    .filter((requirement) => requirement.chains.includes(chain.id))
    .map((requirement) => requirement.id);
  const links = [];
  for (const [seriesKey, role] of Object.entries(SERIES_ROLE)) {
    for (const cover of role.covers) {
      if (!requirementIds.includes(cover.requirement)) continue;
      links.push({ series_key: seriesKey, table: role.table, requirement: cover.requirement, relationship: cover.relationship, note: cover.note });
    }
  }
  return { requirementIds, links };
}

function chainState(chain, links) {
  if (CHAIN_STATE_OVERRIDES[chain.id]) return CHAIN_STATE_OVERRIDES[chain.id].split(":")[0];
  if (links.length === 0) return "absent";
  const relationships = links.map((link) => link.relationship);
  if (relationships.every((relationship) => relationship === "identity_mismatch")) return "stored_substitute_only";
  if (relationships.includes("identity_mismatch")) return "stored_with_identity_mismatch";
  if (relationships.includes("partial")) return "stored_partial";
  return "stored_identity_match";
}

/** The reason behind a chain's state, without the state prefix the override strings carry. */
function chainNote(chain) {
  if (CHAIN_STATE_OVERRIDES[chain.id]) return CHAIN_STATE_OVERRIDES[chain.id].split(":").slice(1).join(":").trim();
  return CHAIN_STORAGE_NOTES[chain.id] || null;
}

/** Counts, keys and date ranges only - the snapshot carries no value and this view adds none. */
function compactSeries(section) {
  const series = {};
  for (const [key, entry] of Object.entries(section.series)) {
    const facets = {};
    for (const [field, values] of Object.entries(entry)) if (Array.isArray(values)) facets[field] = values;
    series[key] = {
      rows: entry.rows,
      distinct_dates: entry.distinct_dates,
      duplicate_dates: entry.duplicate_dates,
      first: entry.first,
      last: entry.last,
      inside_window: entry.inside_window,
      outside_window: entry.outside_window,
      facets
    };
  }
  return {
    rows: section.rows,
    distinct_keys: section.distinct_keys,
    first: section.first,
    last: section.last,
    inside_window: section.inside_window,
    outside_window: section.outside_window,
    duplicate_dates: Object.values(series).reduce((total, entry) => total + entry.duplicate_dates, 0),
    series
  };
}

const STORAGE_STATES = Object.freeze([
  "stored_identity_match",
  "stored_partial",
  "stored_with_identity_mismatch",
  "stored_substitute_only",
  "absent",
  "no_own_series",
  "metadata_ledger_present"
]);

function build({ root = ROOT } = {}) {
  const resolved = identity.resolveAssignment({ root });
  const { config, register, spec } = resolved;

  const snapshot = readJson(root, SNAPSHOT_PATH);
  const sealFile = readJson(root, SEAL_PATH);
  const attemptsFile = readJson(root, ATTEMPTS_PATH);
  const decisionsText = readText(root, DECISIONS_PATH).text;
  // The source-research register. It is read for one thing only: how far the evidence for each factor
  // reaches, so the checklist can paint amber "in progress" instead of red "not started" where research
  // is genuinely under way. It cannot green anything, authorise anything or change a storage state.
  const research = readJson(root, RESEARCH_PATH).value;
  const researchDigest = readJson(root, RESEARCH_PATH).sha256;
  const RESEARCH_STAGES = Object.keys(research.stage_vocabulary || {});
  if (research.schema_version !== "usd-25f-source-research-v1") {
    throw new Error(`${RESEARCH_PATH} has an unexpected schema ${research.schema_version}`);
  }
  if (research.assignment_id !== identity.EXPECTED.assignment_id || research.assignment_version !== identity.EXPECTED.assignment_version) {
    throw new Error(`${RESEARCH_PATH} belongs to ${research.assignment_id} ${research.assignment_version}, not this assignment`);
  }
  if (research.approval_state !== "NOT_APPROVED") {
    throw new Error(`${RESEARCH_PATH} claims approval state ${research.approval_state}; a research return may only be NOT_APPROVED`);
  }
  if (!RESEARCH_STAGES.length || !RESEARCH_STAGES.every((stage) => typeof research.stage_vocabulary[stage].rag === "string")) {
    throw new Error(`${RESEARCH_PATH} has no usable stage vocabulary`);
  }
  const researchByCode = new Map((research.factors || []).map((factor) => [factor.code, factor]));
  const researchRoutes = new Map((research.routes || []).map((route) => [route.id, route]));
  const missingResearch = register.chains.map((chain) => chain.label).filter((code) => !researchByCode.has(code));
  const strayResearch = [...researchByCode.keys()].filter((code) => !register.chains.some((chain) => chain.label === code));
  if (missingResearch.length || strayResearch.length) {
    throw new Error(
      `${RESEARCH_PATH} does not match the register's 25 chains (missing ${missingResearch.join(", ") || "none"}; unknown ${strayResearch.join(", ") || "none"})`
    );
  }
  for (const factor of research.factors) {
    if (!RESEARCH_STAGES.includes(factor.stage)) throw new Error(`${RESEARCH_PATH} gives ${factor.code} an unknown stage ${factor.stage}`);
    for (const id of factor.route_ids || []) {
      if (!researchRoutes.has(id)) throw new Error(`${RESEARCH_PATH} points ${factor.code} at route ${id}, which it does not describe`);
    }
    if (!factor.blocking_action) throw new Error(`${RESEARCH_PATH} gives ${factor.code} no blocking action`);
  }
  if (!Array.isArray(research.clocks) || !research.clocks.every((clock) => clock.state === "open")) {
    throw new Error(`${RESEARCH_PATH} must list the open model decisions, each with state open`);
  }

  const window = { start: config.period.start, end: config.period.end };
  if (snapshot.value.assignment.model !== identity.EXPECTED.model) {
    throw new Error(`the storage snapshot describes a different model (${snapshot.value.assignment.model}); re-measure it with scripts/inspect_data_gatherer_storage.js`);
  }
  if (snapshot.value.window.start !== window.start || snapshot.value.window.end !== window.end) {
    throw new Error(`the storage snapshot covers ${snapshot.value.window.start}..${snapshot.value.window.end}, not ${window.start}..${window.end}`);
  }
  const unrecorded = [...DECISIONS, ...RECORDED_AUTHORISATIONS].filter(
    (decision) => !new RegExp(`\\b${decision.decision || decision.id}\\b`).test(decisionsText)
  );
  if (unrecorded.length) {
    throw new Error(`no row for ${unrecorded.map((decision) => decision.decision || decision.id).join(", ")} in 09_COLLECTION_EXPANSION_DECISIONS.md`);
  }

  const macro = compactSeries(snapshot.value.macro_series);
  const price = compactSeries(snapshot.value.price_series);
  const gatherer = snapshot.value.gatherer;
  const storageOf = (key) => (macro.series[key] ? { ...macro.series[key], table: "historical_macro_series" } : price.series[key] ? { ...price.series[key], table: "historical_price_series" } : null);

  const { variables, perChain } = requiredVariables(register);
  const requirementById = new Map(register.requirements.map((requirement) => [requirement.id, requirement]));

  const factors = register.chains.map((chain) => {
    const { requirementIds, links } = chainLinks(register, chain);
    const state = chainState(chain, links);
    const linked = links.map((link) => {
      const stored = storageOf(link.series_key);
      return {
        ...link,
        stored: stored
          ? {
              rows: stored.rows,
              distinct_dates: stored.distinct_dates,
              duplicate_dates: stored.duplicate_dates,
              first: stored.first,
              last: stored.last,
              inside_window: stored.inside_window
            }
          : null,
        covers_window_end: Boolean(stored && stored.last && stored.last >= window.end)
      };
    });
    const eligible = linked.filter((link) => link.relationship !== "identity_mismatch" && link.stored);
    const first = eligible.map((link) => link.stored.first).filter(Boolean).sort()[0] || null;
    const last = eligible.map((link) => link.stored.last).filter(Boolean).sort().slice(-1)[0] || null;
    const unresolved = requirementIds.map((id) => requirementById.get(id)).filter((requirement) => requirement && requirement.status === "UNRESOLVED");
    return {
      code: chain.label,
      id: chain.id,
      name: chain.name,
      independent_series: chain.independent_series,
      shared_with: chain.shared_with || [],
      requirement_ids: requirementIds,
      required_variables: requirementIds.flatMap((id) => (requirementById.get(id) || {}).fields || []),
      requirement_status: requirementIds.map((id) => `${id}:${(requirementById.get(id) || {}).status}`).join(", "),
      storage_state: state,
      storage_note: chainNote(chain),
      linked_series: linked,
      coverage: { first, last, covers_window_end: Boolean(last && last >= window.end) },
      open_question: unresolved.length ? unresolved[0].question || null : null,
      gating_decisions: DECISIONS.filter((decision) => decision.gates.some((gate) => requirementIds.includes(gate))).map((decision) => decision.id)
    };
  });

  const factorSummary = {
    factors: factors.length,
    independent_series: factors.filter((factor) => factor.independent_series).length,
    shared_lineage: factors.filter((factor) => !factor.independent_series).length,
    required_variable_pairs: factors.reduce((total, factor) => total + factor.required_variables.length, 0),
    distinct_required_variables: variables.length,
    by_storage_state: Object.fromEntries(STORAGE_STATES.map((state) => [state, factors.filter((factor) => factor.storage_state === state).length])),
    with_any_stored_series: factors.filter((factor) => factor.linked_series.length > 0).length,
    covers_window_end: factors.filter((factor) => factor.coverage.covers_window_end).length
  };

  const labelRequirements = register.requirements.filter((requirement) => requirement.category === "target" || requirement.category === "label");
  const forbiddenLabelSeries = Object.entries(SERIES_ROLE)
    .flatMap(([seriesKey, role]) =>
      role.covers
        .filter((cover) => labelRequirements.some((requirement) => requirement.id === cover.requirement) && cover.relationship === "identity_mismatch")
        .map((cover) => ({ series_key: seriesKey, requirement: cover.requirement, note: cover.note }))
    );

  const storage = {
    snapshot: {
      path: SNAPSHOT_PATH,
      sha256: snapshot.sha256,
      observed_at_utc: snapshot.value.observed_at_utc,
      content_sha256: snapshot.value.content_sha256,
      project_host: snapshot.value.storage.project_host
    },
    tables: snapshot.value.tables,
    macro,
    price,
    events: {
      historical_economic_events: {
        rows: snapshot.value.events.historical_economic_events.rows,
        first: snapshot.value.events.historical_economic_events.first,
        last: snapshot.value.events.historical_economic_events.last
      },
      economic_events: {
        rows: snapshot.value.events.economic_events.rows,
        first: snapshot.value.events.economic_events.first,
        last: snapshot.value.events.economic_events.last,
        inside_window: snapshot.value.events.economic_events.inside_window,
        sources: [...new Set(Object.values(snapshot.value.events.economic_events.series).flatMap((entry) => entry.source || []))].sort()
      }
    },
    manifests: { rows: snapshot.value.source_manifests.rows },
    source_snapshots: { historical_usd_market_snapshots: snapshot.value.source_snapshots.historical_usd_market_snapshots.rows },
    gatherer: {
      session_packages: {
        rows: gatherer.session_packages.rows,
        distinct_sessions: gatherer.session_packages.distinct_sessions,
        first_session: gatherer.session_packages.first_session,
        last_session: gatherer.session_packages.last_session,
        versions: Object.fromEntries(
          Object.entries(gatherer.session_packages.versions).map(([label, entry]) => [
            label,
            { rows: entry.rows, sessions: entry.sessions.length, source_status: entry.source_status }
          ])
        )
      },
      source_observations: {
        rows: gatherer.source_observations.rows,
        first: gatherer.source_observations.first,
        last: gatherer.source_observations.last,
        series_keys: [...new Set(Object.values(gatherer.source_observations.series).flatMap((entry) => entry.series_key || []))].sort(),
        clock_verified: Object.values(gatherer.source_observations.series).flatMap((entry) => entry.clock_verified || [])
      },
      availability_evidence: {
        rows: gatherer.availability_evidence.rows,
        kinds: [...new Set(Object.values(gatherer.availability_evidence.series).flatMap((entry) => entry.evidence_kind || []))].sort()
      },
      ingestion_runs: { rows: gatherer.ingestion_runs.rows }
    },
    supersession: {
      archive_versions: Object.keys(gatherer.session_packages.versions).map((label) => ({
        label,
        rows: gatherer.session_packages.versions[label].rows,
        sessions: gatherer.session_packages.versions[label].sessions.length
      })),
      current_versions: Object.keys(gatherer.current_session_packages.versions),
      note:
        "The archive table holds three versions of the same six sessions and the current table holds the third. A later analysis must name the version it read; the inventory counts the sessions once and does not treat the superseded rows as extra coverage."
    }
  };

  const unmappedSeries = [
    ...Object.keys(macro.series).map((key) => ["historical_macro_series", key]),
    ...Object.keys(price.series).map((key) => ["historical_price_series", key])
  ]
    .filter(([, key]) => !SERIES_ROLE[key])
    .map(([tableName, key]) => ({
      table: tableName,
      series_key: key,
      note: "No requirement in the register names this instrument, so nothing here counts as evidence for a factor."
    }));

  const coverageGaps = [
    ...Object.entries(macro.series).map(([key, entry]) => ["historical_macro_series", key, entry]),
    ...Object.entries(price.series).map(([key, entry]) => ["historical_price_series", key, entry])
  ]
    .filter(([, , entry]) => entry.last && entry.last < window.end)
    .map(([tableName, key, entry]) => ({
      table: tableName,
      series_key: key,
      last_observation: entry.last,
      window_end: window.end,
      calendar_days_missing: daysBetween(entry.last, window.end)
    }));

  const coverage = {
    requested: {
      start: window.start,
      end: window.end,
      session_starts: config.period.session_starts,
      first_eligible_session: config.period.first_eligible_session,
      last_session: config.period.last_session,
      recorded: config.period.requested.recorded,
      requested_source: config.period.requested.source
    },
    session_grade: {
      sessions_with_a_stored_package: gatherer.session_packages.distinct_sessions,
      current_sessions: gatherer.current_session_packages.distinct_sessions,
      measured: false,
      measured_at_utc: snapshot.value.observed_at_utc,
      measured_from: SNAPSHOT_PATH,
      why:
        "Session-grade coverage of the requested window is not measurable for the model. These two counts are what `inventory/usd-25f-storage-snapshot.json` held at the observation time recorded beside them, not what storage holds now: packages stored after that observation are measured separately in `inventory/usd-25f-storage-after-v4.json` and are deliberately not folded back into this file's per-factor classification, which is a property of the stored series rather than of a package count. The 725-morning reconstruction panel the register lists as D-01 is not read as evidence here, because a reconstructed panel is not a receipted availability record."
    },
    warehouse: {
      macro: { keys: macro.distinct_keys, rows: macro.rows, inside_window: macro.inside_window, first: macro.first, last: macro.last },
      price: { keys: price.distinct_keys, rows: price.rows, inside_window: price.inside_window, first: price.first, last: price.last }
    },
    gaps: coverageGaps
  };

  const collectionGaps = factors
    .filter((factor) => ["absent", "stored_substitute_only", "stored_with_identity_mismatch"].includes(factor.storage_state))
    .map((factor) => ({
      chain: factor.code,
      chain_id: factor.id,
      name: factor.name,
      storage_state: factor.storage_state,
      what_is_missing: factor.requirement_ids
        .map((id) => requirementById.get(id))
        .filter(Boolean)
        .map((requirement) => requirement.statement)
        .join(" "),
      requirement_ids: factor.requirement_ids,
      blocking_decisions: factor.gating_decisions,
      owner_decision: null,
      authorised_to_collect: false
    }));


  // The checklist feed. One row per factor with the colour a dashboard can paint, derived from the
  // stored-series classification above and the sealed DGS2 collection record - never from prose. A
  // factor is not marked ready because one of its inputs is collected: readiness needs every variable
  // the factor declares, collected and verified over all 521 session starts, and none of the 25 has that.
  const DGS2_REQUIREMENTS = ["CH-F2", "CH-F3", "CH-F18", "CH-F21"];
  // Stages that mean an evidenced task is active for the factor. "not_started" and "confirmed" are the
  // two that do not: one has no route, and the other cannot be reached by a research return at all.
  const RESEARCH_ACTIVE_STAGES = ["partial", "checking_access", "source_candidate_found", "collecting"];
  const missingDgs2 = DGS2_REQUIREMENTS.filter((id) => !requirementById.has(id));
  if (missingDgs2.length) {
    throw new Error(`the register no longer names ${missingDgs2.join(", ")}, so the DGS2 component's checklist rows cannot be derived`);
  }
  const dgs2Collected = {
    component_id: "us_2y_yield",
    series_key: "DGS2",
    source: "FRED DGS2 with ALFRED vintage evidence",
    dataset_version: 6,
    seal: "datasets/front.v6.seal.json",
    sessions_requested: config.period.session_starts,
    sessions_stored: 521,
    sessions_with_a_computed_change: 521,
    record: "docs/data-gatherer/DGS2_WARM_UP_COLLECTION_V6_20261206.md",
    collects_for: DGS2_REQUIREMENTS,
    status: "collected",
    rag: "green"
  };
  const progressOf = (factor) => {
    const servesDgs2 = factor.requirement_ids.filter((id) => DGS2_REQUIREMENTS.includes(id));
    const collected = servesDgs2.length > 0;
    const status = factor.storage_state === "absent" && !collected ? "not_started" : "in_progress";
    const source = researchByCode.get(factor.code);
    const researchStage = source.stage;
    const researchActive = RESEARCH_ACTIVE_STAGES.includes(researchStage);
    // The colour a dashboard paints. Amber covers two different facts and says which: something is
    // collected and something is not, or nothing is collected but source research is under way. Neither
    // is readiness, and only a fully collected factor could ever be green.
    const rag = status === "collected" ? "green" : status === "in_progress" || researchActive ? "amber" : "red";
    return {
      code: factor.code,
      id: factor.id,
      name: factor.name,
      status,
      rag,
      rag_reason:
        status === "in_progress"
          ? "a component is collected and the factor's other declared variables are not"
          : researchActive
            ? `no declared variable is collected and source research is at ${researchStage}`
            : "no declared variable is collected and no source route is under research",
      ready: false,
      why_not_ready:
        "readiness needs every variable this factor declares, collected and verified for all " +
        `${config.period.session_starts} session starts; ` +
        (collected
          ? "the DGS2 component is collected for its requirement and the factor's other declared variables are not"
          : "none of its declared variables is collected for the window"),
      dgs2_component: collected ? "collected (version 6, 521 of 521 sessions)" : "not used by this factor",
      research_stage: researchStage,
      research_rag: research.stage_vocabulary[researchStage].rag,
      source_route_ids: source.route_ids,
      internal_source: Boolean(source.internal_source),
      blocking_action: source.blocking_action,
      next_step_owner: source.next_step_owner,
      model_decision_open: Boolean(source.model_decision_open),
      checklist_rows: [...new Set(source.route_ids.flatMap((id) => researchRoutes.get(id).checklist_rows || []))],
      requirement_ids: factor.requirement_ids,
      required_variables: factor.required_variables,
      stored_series: factor.linked_series.length,
      storage_state: factor.storage_state
    };
  };
  const progressRows = factors.map(progressOf);
  const researchRoutesOf = (codes) =>
    [...new Set(codes.flatMap((code) => researchByCode.get(code).route_ids))].sort().map((id) => {
      const route = researchRoutes.get(id);
      return {
        id,
        title: route.title,
        stage: route.stage,
        needs_owner_permission: route.needs_owner_permission,
        spends_credits: route.spends_credits
      };
    });
  const collectionProgress = {
    schema_version: "usd-25f-collection-progress-v2",
    note:
      "The checklist a dashboard paints: status and rag per component and per factor, derived from stored counts, sealed dataset versions and the committed source-research register, never from a sentence. A collected component is not a ready factor, and a source-research stage is not a permission.",
    status_vocabulary: {
      collected: { rag: "green", meaning: "every variable the factor declares is collected for the requested window" },
      in_progress: { rag: "amber", meaning: "at least one of the factor's inputs is collected and at least one is not" },
      not_started: {
        rag: "red",
        meaning:
          "none of the factor's declared variables is collected for the window; painted amber while a source route for it is under research, which changes no storage state and authorises nothing"
      }
    },
    paint_rule: {
      red: "nothing collected and no source route under research for the factor",
      amber: "something collected and something missing, or a source route under research (partial, checking_access, source_candidate_found, collecting)",
      green: "every declared variable collected and verified for the window; no factor reaches it",
      never: "a research stage, a document proposal or a named publisher never makes a factor ready, and amber never authorises a fetch"
    },
    components: [dgs2Collected],
    factors: progressRows,
    source_research: {
      register: RESEARCH_PATH,
      research_date: research.research_date,
      approval_state: research.approval_state,
      approval_statement: research.approval_statement,
      route_stages: countBy(research.routes, (route) => route.stage),
      factor_stages: countBy(research.factors, (factor) => factor.stage),
      stage_vocabulary: research.stage_vocabulary,
      open_model_decisions: research.clocks.map((clock) => ({ id: clock.id, factor: clock.factor, state: clock.state })),
      corrections_recorded: (research.corrections || []).map((correction) => correction.id),
      permissions: {
        fred_api_state: research.permissions.fred_api.state,
        read_at_utc: research.permissions.fred_api.read_at_utc,
        note: "A recorded reading of two published pages, not a permission. Nothing in it authorises a fetch, a stored copy or a redistribution."
      },
      note:
        "One row per factor, quoted from the source-research register of 2026-12-07 and never rewritten here. A stage describes how far the evidence goes: no route is approved, licensed or sampled end to end, and no factor is confirmed."
    },
    collection_gaps: collectionGaps.map((gap) => ({
      chain: gap.chain,
      status: "not_started",
      rag: "red",
      rag_reason: "no collection is authorised for this chain, whatever stage its research has reached",
      research_stage: researchByCode.get(gap.chain).stage,
      source_routes: researchRoutesOf([gap.chain]),
      authorised_to_collect: gap.authorised_to_collect,
      blocking_decisions: gap.blocking_decisions
    })),
    summary: {
      factors: progressRows.length,
      collected: progressRows.filter((row) => row.status === "collected").length,
      in_progress: progressRows.filter((row) => row.status === "in_progress").length,
      not_started: progressRows.filter((row) => row.status === "not_started").length,
      painted_amber: progressRows.filter((row) => row.rag === "amber").length,
      painted_red: progressRows.filter((row) => row.rag === "red").length,
      ready: 0,
      note:
        "0 of 25 factors are ready. The DGS2 component is collected for the four requirements that name it; every other declared variable of every factor is uncollected, and the amber painted on 2026-12-07 means source research, not collection."
    },
    rules: [
      "a factor is ready only when every variable it declares is collected and verified for all 521 session starts",
      "one collected component never marks a factor ready",
      "a research stage never changes a storage state, a gate flag, a recorded decision or a readiness tick",
      "a gap is in_progress only while a collection that covers it is running, and this file is written when none is",
      "a copyrighted series, a licensed archive and a third-party owner keep their own permission question open whatever stage the route has reached"
    ]
  };

  const authorisation = {
    bulk_collection_authorised: config.gate.bulk_collection_authorised,
    source_plan_finalisation_authorised: config.gate.source_plan_finalisation_authorised,
    live_workflow_change_authorised: config.gate.live_workflow_change_authorised,
    supabase_schema_change_authorised: config.gate.supabase_schema_change_authorised,
    first_slice_preparation_authorised: config.gate.first_slice_preparation_authorised,
    first_slice_network_collection_authorised: config.gate.first_slice_network_collection_authorised,
    first_slice_supabase_write_authorised: config.gate.first_slice_supabase_write_authorised,
    first_slice_deployment_authorised: config.gate.first_slice_deployment_authorised,
    source_approval: config.review.source_approval,
    source_status: config.sources.status,
    owner_decisions_recorded: DECISIONS.filter((decision) => decision.owner_decision).length,
    authorised_collections: [],
    statement:
      "No gap in the reviewed configuration is authorised: the gate flags in assignment.config.json record the 2026-12-01 review, none of them grants a fetch or a write, and every owner_decision above is null. Three owner instructions are recorded separately. D1, 2026-12-05, authorised the DGS2 component's 521-session collection, which storage held as version 4. D1-WARMUP, 2026-12-06, authorised re-collecting that same window with a seven-day warm-up, which storage held as version 5. D1-WARMUP-FLOOR, also 2026-12-06, lowered that read floor to 2024-11-21 and authorised the corrected version 6, which is what storage holds now: 521 of 521 sessions carry a computed change. None of the three is source approval and none confers anything on any other series, so the authorised gap list stays empty and 11 gaps remain uncollected."
  };

  const sealed = sealFile.value;
  const attemptsDoc = attemptsFile.value;
  const attemptDocument = attemptsDoc.attempts || {};
  const attemptRows = Array.isArray(attemptDocument.rows) ? attemptDocument.rows : [];
  const writes = Array.isArray(attemptsDoc.writes) ? attemptsDoc.writes : [];
  const declaredVersions = Array.isArray(attemptsDoc.storage_versions) ? attemptsDoc.storage_versions : [];
  const currentPackageIds = (gatherer.current_session_packages.packages || []).map((entry) => entry.package_id).sort();
  const findingIds = [...((attemptsDoc.finding && attemptsDoc.finding.stored_set && attemptsDoc.finding.stored_set.package_ids) || [])].sort();
  const sameSet = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);
  const storedByVersion = (version) => (gatherer.session_packages.packages || []).filter((entry) => entry.package_version === version);

  const reconciliationChecks = [
    {
      name: "seal_identity_matches_attempt_log",
      ok: Boolean(sealed.identity && attemptsDoc.seal && sealed.identity.identity_sha256 === attemptsDoc.seal.identity_sha256),
      detail: "The seal and the attempt log name the same dataset identity digest."
    },
    {
      name: "sealed_version_is_the_current_stored_version",
      ok: Boolean(sealed.dataset_version === 3 && Object.keys(gatherer.current_session_packages.versions).includes(`${sealed.component_id}@v${sealed.dataset_version}`)),
      detail: `seal dataset_version ${sealed.dataset_version} against current table ${Object.keys(gatherer.current_session_packages.versions).join(", ")}.`
    },
    {
      name: "current_table_package_ids_match_the_recorded_finding",
      ok: sameSet(currentPackageIds, findingIds),
      detail: `${currentPackageIds.length} package ids in the current table against ${findingIds.length} in the recorded finding.`
    },
    {
      name: "attempt_counts_match_attempt_rows",
      ok: Boolean(attemptDocument.counts && attemptDocument.counts.total === attemptRows.length),
      detail: `${attemptDocument.counts ? attemptDocument.counts.total : "none"} declared against ${attemptRows.length} rows.`
    },
    {
      name: "no_overwrite_recorded",
      ok: Boolean(attemptsDoc.finding && attemptsDoc.finding.overwrite_occurred === false),
      detail: "The finding states that no stored package was overwritten."
    },
    {
      name: "declared_storage_versions_match_stored_rows",
      ok: declaredVersions.every((version) => {
        const stored = storedByVersion(version.version);
        if (stored.length !== version.package_count) return false;
        return (version.packages || []).every((declared) => stored.some((row) => row.package_id === declared.package_id && row.content_sha256 === declared.content_sha256));
      }),
      detail: `${declaredVersions.map((version) => `v${version.version}:${version.package_count}`).join(", ")} against ${(gatherer.session_packages.packages || []).length} stored rows.`
    },
    {
      name: "packages_written_match_stored_rows",
      ok: writes.reduce((total, write) => total + (write.packages_written || 0), 0) === (gatherer.session_packages.packages || []).length,
      detail: `${writes.reduce((total, write) => total + (write.packages_written || 0), 0)} written across ${writes.length} runs against ${(gatherer.session_packages.packages || []).length} stored rows.`
    }
  ];


  const firstSlice = {
    seal: {
      path: SEAL_PATH,
      sha256: sealFile.sha256,
      seal_id: sealed.seal_id,
      sealed_at_utc: sealed.sealed_at_utc,
      component_id: sealed.component_id,
      dataset_version: sealed.dataset_version,
      run_key: sealed.manifest ? sealed.manifest.run_key : null,
      series_key: sealed.manifest ? sealed.manifest.series_key : null,
      retrieval_mode: sealed.manifest ? sealed.manifest.retrieval_mode : null,
      requested_window: sealed.manifest ? sealed.manifest.requested_window : null,
      observations_seen: sealed.manifest ? sealed.manifest.observations_seen : null,
      packages_built: sealed.manifest ? sealed.manifest.packages_built : null,
      packages_written: sealed.manifest ? sealed.manifest.packages_written : null,
      identity_sha256: sealed.identity ? sealed.identity.identity_sha256 : null
    },
    attempts: {
      path: ATTEMPTS_PATH,
      sha256: attemptsFile.sha256,
      counts: attemptDocument.counts || {},
      rows: attemptRows.length,
      outcomes: countBy(attemptRows, (attempt) => attempt.outcome || "UNSPECIFIED"),
      package_ids_never_stored: (attemptDocument.package_ids_never_stored || []).length,
      writes: writes.length,
      writes_ok: writes.filter((write) => write.retrieval_status === "OK").length
    },
    storage_versions_declared: declaredVersions.map((version) => ({ version: version.version, package_count: version.package_count })),
    reconciliation: { checks: reconciliationChecks, all_ok: reconciliationChecks.every((check) => check.ok) }
  };

  const requirements = {
    register: {
      path: REGISTER_PATH,
      sha256: resolved.identity.requirements_sha256,
      requirements: register.requirements.length,
      chains: register.chains.length,
      expected_requirements: identity.EXPECTED.requirement_count,
      expected_chains: identity.EXPECTED.factor_count
    },
    by_status: countBy(register.requirements, (requirement) => requirement.status),
    by_category: countBy(register.requirements, (requirement) => requirement.category),
    chain_bound: register.requirements.filter((requirement) => (requirement.chains || []).length > 0).length,
    cross_cutting: register.requirements
      .filter((requirement) => (requirement.chains || []).length === 0)
      .map((requirement) => ({
        id: requirement.id,
        category: requirement.category,
        status: requirement.status,
        obligation: requirement.statement,
        fields: requirement.fields || []
      })),
    variables_per_chain: perChain,
    variables: variables.map((entry) => ({ ...entry }))
  };

  const label = {
    requirements: labelRequirements.map((requirement) => ({
      id: requirement.id,
      status: requirement.status,
      statement: requirement.statement,
      fields: requirement.fields || []
    })),
    stored_instrument: null,
    stored_state: "absent",
    prohibited_substitutes: config.target.prohibited_substitutes,
    stored_series_that_are_prohibited: forbiddenLabelSeries,
    statement:
      "No stored series is the official ICE DXY cash index. The only dollar index in storage is DTWEXBGS, which the assignment lists as a prohibited substitute for the label, so every label-dependent step stays blocked regardless of how much other data is collected."
  };

  const identity_of_assignment = {
    module: "lib/data_gatherer_identity",
    user_facing_backtest: identity.EXPECTED.user_facing_backtest,
    assignment_id: identity.EXPECTED.assignment_id,
    assignment_version: identity.EXPECTED.assignment_version,
    asset: identity.EXPECTED.asset,
    candidate: identity.EXPECTED.candidate,
    model: identity.EXPECTED.model,
    requirements_register: REGISTER_PATH,
    storage_snapshot_model: snapshot.value.assignment.model,
    storage_snapshot_candidate: snapshot.value.assignment.candidate,
    refused_inputs: REFUSED_INPUTS,
    refused_because:
      "Those paths describe the H1 model or a legacy mid-price bundle. `lib/data_gatherer_identity` refuses them as requirement and input sources, so their presence, mutation or removal cannot change a single required variable in this inventory.",
    enforced_by: ["assertOwnRequirementSource", "resolveAssignment"]
  };


  const confirmed = {
    path: SPEC_PATH,
    sha256: resolved.identity.confirmed_spec_sha256,
    confirmed_at: spec.confirmed_at,
    review_outcome: spec.review_outcome,
    confirms: Object.keys(spec.confirmed || {}),
    not_confirmed: Object.keys(spec.not_confirmed || {}),
    note:
      "The review confirmed the requirements extraction and the corrections in the resolution log. It did not confirm the source plan, source access, the open questions, the model artefacts or the evaluation design, so nothing in this inventory may be read as a confirmed source decision."
  };

  const notProven = [
    {
      claim: "the requested 521 session starts can be measured",
      why_not: "No receipted per-session availability record exists for them. The only session packages stored are six, and the reconstruction panel is not read as evidence here."
    },
    {
      claim: "the stored series are point-in-time as of the 05:00 Europe/London cutoff",
      why_not: "Every observation the gatherer stored carries clock_verified false, and no series records a publication instant, so a value being present says nothing about when it was knowable."
    },
    {
      claim: "the stored series are the instruments the register names",
      why_not: "Identity is asserted only where the register and the stored vendor symbol agree word for word. German 2Y carries two vendor symbols under one key, and the dollar label has no stored official index at all."
    },
    {
      claim: "stored revisions are the vintage the cutoff would have seen",
      why_not: "The macro tables hold one row per date without a vintage column, so a later revision cannot be separated from the first print."
    },
    {
      claim: "the calendar and event requirements are satisfied",
      why_not:
        "The dated historical event table ends 2024-01-31 and lies wholly outside the window, and the only event rows inside the window come from commercial calendar feeds, which are not the dated official captures CH-F23 and CH-F24 require."
    },
    {
      claim: "the label exists",
      why_not: "The official ICE DXY cash index is absent, and every stored dollar index is a prohibited substitute."
    },
    {
      claim: "any gap may now be collected",
      why_not:
        "Every gate flag in assignment.config.json that would authorise a fetch or a write is still false. All three recorded owner instructions cover the DGS2 component (CH-F2) and nothing else - CH-F2 is not one of the gaps listed above, and the second and third re-read the same window under different read floors rather than adding a series."
    },
    {
      claim: "a source review makes a factor collectable",
      why_not:
        "The 2026-12-07 register is unapproved research: it names routes, stages and the test that would settle each one, and it grants no collection, no spend and no licence. Amber on the checklist means a route is under research or a component is collected, never that a fetch is allowed."
    }
  ];

  const record = {
    schema_version: "usd-25f-central-inventory-v2",
    title: "USD 25-factor backtest central inventory",
    generated_by: "scripts/build_usd_25f_central_inventory.js",
    assignment: {
      id: identity.EXPECTED.assignment_id,
      version: identity.EXPECTED.assignment_version,
      asset: identity.EXPECTED.asset,
      candidate: identity.EXPECTED.candidate,
      model: identity.EXPECTED.model
    },
    window,
    identity: identity_of_assignment,
    confirmed,
    requirements,
    label,
    factors,
    factor_summary: factorSummary,
    storage,
    unmapped_series: unmappedSeries,
    coverage,
    collection_gaps: collectionGaps,
    collection_progress: collectionProgress,
    authorised_gaps: [],
    authorisation,
    recorded_authorisations: RECORDED_AUTHORISATIONS,
    first_slice: firstSlice,
    decisions: DECISIONS.map((decision) => ({
      id: decision.id,
      subject: decision.subject,
      recommendation: decision.recommendation,
      gates: decision.gates,
      // `null`, never `undefined`: a dropped key would change the digest on the way through the file.
      owner_decision: decision.owner_decision || null,
      authorises_collection: false
    })),
    not_proven: notProven,
    inputs: {
      requirements_register: { path: REGISTER_PATH, sha256: resolved.identity.requirements_sha256 },
      assignment_config: { path: CONFIG_PATH, sha256: resolved.identity.assignment_config_sha256 },
      confirmed_spec: { path: SPEC_PATH, sha256: resolved.identity.confirmed_spec_sha256 },
      storage_snapshot: { path: SNAPSHOT_PATH, sha256: snapshot.sha256 },
      decisions: { path: DECISIONS_PATH, sha256: readText(root, DECISIONS_PATH).sha256 },
      source_research: { path: RESEARCH_PATH, sha256: researchDigest },
      seal: { path: SEAL_PATH, sha256: sealFile.sha256 },
      retrieval_attempts: { path: ATTEMPTS_PATH, sha256: attemptsFile.sha256 }
    },
    notes: [
      "Counts, keys, dates and status enums only: no price, yield, raw value or payload appears in this record.",
      "A stored row is not a usable input. Identity, clock, revision and publication timing are separate checks and this record closes none of them by itself.",
      "The required variables come from this assignment's register alone. The H1 model paths are refused as inputs, so an H1 change cannot move them."
    ]
  };
  // A digest that changed on the way through the file would be worthless, so prove the round trip first:
  // `JSON.stringify` silently drops an undefined value, which is exactly how a written inventory stops
  // verifying against the record it was built from.
  const roundTripped = JSON.parse(JSON.stringify(record));
  if (stableStringify(roundTripped) !== stableStringify(record)) {
    throw new Error("the inventory does not survive a JSON round trip; a written copy would not verify");
  }
  record.inventory_sha256 = sha256(stableStringify(record));

  return { record, markdown: matrix(record) };
}


/** The human-readable matrix that accompanies the record. Same facts, no values. */
function matrix(record) {
  const lines = [];
  const push = (...rows) => lines.push(...rows);
  const seriesText = (factor) =>
    factor.linked_series.length === 0
      ? "-"
      : factor.linked_series.map((link) => `${link.series_key} (${link.relationship})`).join("; ");
  const coverageText = (factor) => {
    if (!factor.coverage.first) return "-";
    return `${factor.coverage.first} to ${factor.coverage.last}${factor.coverage.covers_window_end ? "" : " (short of the window end)"}`;
  };

  push("# USD 25-factor backtest - central inventory", "");
  push(`Generated by \`${record.generated_by}\` for assignment \`${record.assignment.id}\` ${record.assignment.version}.`, "");
  push(
    `The window is ${record.window.start} to ${record.window.end}: ${record.coverage.requested.session_starts} requested session starts, first eligible ${record.coverage.requested.first_eligible_session}.`,
    ""
  );
  push(
    "Every number below comes from committed files. Nothing was fetched, written, deployed or approved to make this table, and no price, yield or raw value is reproduced in it.",
    ""
  );

  push("## 1. What this inventory is anchored to", "");
  push(
    table(
      ["Item", "Value"],
      [
        ["Backtest", record.assignment.candidate],
        ["Model", record.assignment.model],
        ["Requirements register", `\`${record.inputs.requirements_register.path}\` (${record.inputs.requirements_register.sha256.slice(0, 12)}...)`],
        ["Storage measurement", `\`${record.inputs.storage_snapshot.path}\` (${record.inputs.storage_snapshot.sha256.slice(0, 12)}...)`],
        ["Refused as requirement sources", record.identity.refused_inputs.map((entry) => `\`${entry}\``).join(", ")],
        ["Authorised collections", `${record.authorised_gaps.length}`],
        [
          "Recorded owner instructions",
          record.recorded_authorisations
            .map((entry) => `${entry.decision} (${entry.recorded_at}, ${entry.attribution})`)
            .join("; ") || "none"
        ]
      ]
    ),
    ""
  );
  push(
    "The H1 model package, the H1 coverage screen and the legacy nine-input bundle are refused as requirement or input sources. Their presence, mutation or removal cannot alter one row of section 3.",
    ""
  );

  push("## 2. The register this inventory must satisfy", "");
  push(
    table(
      ["Measure", "Count"],
      [
        ["Requirements", record.requirements.register.requirements],
        ["Factor chains", record.requirements.register.chains],
        ["Chain-bound requirements", record.requirements.chain_bound],
        ["Cross-cutting requirements", record.requirements.cross_cutting.length],
        ["Distinct required variables", record.requirements.variables.length],
        ...Object.entries(record.requirements.by_status).map(([status, count]) => [`Status ${status}`, count]),
        ...Object.entries(record.requirements.by_category).map(([category, count]) => [`Category ${category}`, count])
      ]
    ),
    ""
  );

  push("## 3. Factor matrix", "");
  push(
    table(
      ["Factor", "Name", "Requirements", "Required variables", "Storage state", "Stored series", "Stored extent", "Blocking decision"],
      record.factors.map((factor) => [
        factor.code,
        factor.name,
        factor.requirement_ids.join(", "),
        factor.required_variables.length ? factor.required_variables.join("; ") : "none declared",
        factor.storage_state,
        seriesText(factor),
        coverageText(factor),
        factor.gating_decisions.length ? factor.gating_decisions.join(", ") : "-"
      ])
    ),
    ""
  );
  push(
    `States: ${Object.entries(record.factor_summary.by_storage_state)
      .map(([name, count]) => `${name} ${count}`)
      .join(", ")}. ${record.factor_summary.with_any_stored_series} of ${record.factor_summary.factors} factors have a related stored series and ${record.factor_summary.covers_window_end} reach the window end.`,
    ""
  );
  push(
    "A state describes eligibility, not presence: `absent` means no stored series is eligible for any requirement of that chain, even where a table holds rows for it.",
    ""
  );
  const noted = record.factors.filter((factor) => factor.storage_note);
  if (noted.length) {
    push(noted.map((factor) => `- ${factor.code}: ${factor.storage_note}`).join("\n"), "");
  }

  push("## 3a. Collection progress (checklist feed)", "");
  push(
    "Status and colour per factor, derived from the stored-series state above, the sealed DGS2 collection record and the committed source-research register. A collected component does not make a factor ready, and a research stage does not make a factor collected; none of the 25 factors is ready.",
    ""
  );
  push(
    table(
      ["#", "Factor", "Status", "Colour", "Research stage", "DGS2 component", "Ready"],
      record.collection_progress.factors.map((row, index) => [
        String(index + 1),
        `${row.code} — ${row.name}`,
        row.status,
        row.rag,
        row.research_stage,
        row.dgs2_component,
        row.ready ? "yes" : "no"
      ])
    ),
    ""
  );
  push("What the amber means, factor by factor, and what would move it:", "");
  push(
    table(
      ["Factor", "Sources under research", "Blocking action", "Owner"],
      record.collection_progress.factors.map((row) => [
        row.code,
        row.source_route_ids.join(", ") || (row.internal_source ? "internal ledger, no external series" : ""),
        row.blocking_action,
        row.next_step_owner.join(", ")
      ])
    ),
    ""
  );
  push(
    `Components: ${record.collection_progress.components
      .map((component) => `${component.series_key} ${component.status} (${component.rag}), version ${component.dataset_version}, ${component.sessions_stored} of ${component.sessions_requested} sessions`)
      .join("; ")}.`,
    `Factors: ${record.collection_progress.summary.collected} collected, ${record.collection_progress.summary.in_progress} with a component collected, ${record.collection_progress.summary.not_started} with nothing collected, ${record.collection_progress.summary.ready} ready.`,
    `Colour: ${record.collection_progress.summary.painted_amber} amber (${record.collection_progress.summary.in_progress} because a component is collected, the rest because a source route is under research), ${record.collection_progress.summary.painted_red} red.`,
    `Gaps: ${record.collection_progress.collection_gaps.length} uncollected, each \`not_started\` and unauthorised, whatever stage its research has reached.`,
    ""
  );
  const researchBlock = record.collection_progress.source_research;
  push(
    `Source research (${researchBlock.register}, dated ${researchBlock.research_date}, approval state ${researchBlock.approval_state}): ` +
      `${Object.entries(researchBlock.route_stages)
        .map(([stage, count]) => `${count} routes ${stage}`)
        .join(", ")}; independently, ` +
      `${Object.entries(researchBlock.factor_stages)
        .map(([stage, count]) => `${count} factors ${stage}`)
        .join(", ")}.`,
    `Open model decisions recorded there: ${researchBlock.open_model_decisions.map((clock) => `${clock.id} (${clock.factor})`).join(", ")}. Each blocks a calculation, none blocks a source test.`,
    `FRED storage and redistribution: ${researchBlock.permissions.fred_api_state}, read ${researchBlock.permissions.read_at_utc}. ${researchBlock.permissions.note}`,
    `Corrections carried in that register: ${researchBlock.corrections_recorded.join(", ")}.`,
    ""
  );

  push("## 4. What storage actually holds", "");
  const seriesRow = (tableName, key, entry) => [
    `\`${key}\``,
    tableName.replace("historical_", "").replace("_series", ""),
    entry.rows,
    entry.distinct_dates,
    entry.duplicate_dates,
    entry.first,
    entry.last,
    entry.inside_window,
    Object.entries(entry.facets)
      .map(([field, values]) => `${field}=${values.join("/")}`)
      .join("; ")
  ];
  push(
    table(
      ["Series key", "Table", "Rows", "Dates", "Duplicate dates", "First", "Last", "Inside window", "Recorded facets"],
      [
        ...Object.entries(record.storage.macro.series).map(([key, entry]) => seriesRow("historical_macro_series", key, entry)),
        ...Object.entries(record.storage.price.series).map(([key, entry]) => seriesRow("historical_price_series", key, entry))
      ]
    ),
    ""
  );
  push(
    `Macro: ${record.storage.macro.rows} rows over ${record.storage.macro.distinct_keys} keys, ${record.storage.macro.inside_window} inside the window. Price: ${record.storage.price.rows} rows over ${record.storage.price.distinct_keys} keys, ${record.storage.price.inside_window} inside the window.`,
    ""
  );
  push(
    `Gatherer: ${record.storage.gatherer.session_packages.rows} session-package rows across ${record.storage.gatherer.session_packages.distinct_sessions} sessions (${record.storage.gatherer.session_packages.first_session} to ${record.storage.gatherer.session_packages.last_session}), ${record.storage.gatherer.source_observations.rows} source observations, ${record.storage.gatherer.availability_evidence.rows} availability-evidence rows, ${record.storage.gatherer.ingestion_runs.rows} ingestion runs.`,
    ""
  );
  if (record.unmapped_series.length) {
    push(`Stored series no requirement names: ${record.unmapped_series.map((entry) => `\`${entry.series_key}\``).join(", ")}. Nothing here counts as evidence for a factor.`, "");
  }

  push("## 5. Coverage, measured honestly", "");
  push(
    table(
      ["Measure", "Value"],
      [
        ["Requested session starts", record.coverage.requested.session_starts],
        ["Requested window", `${record.coverage.requested.start} to ${record.coverage.requested.end}`],
        ["Session-grade coverage measured", record.coverage.session_grade.measured ? "yes" : "no"],
        ["Sessions with a stored package", record.coverage.session_grade.sessions_with_a_stored_package],
        ["Those package counts observed at", `${record.coverage.session_grade.measured_at_utc} (from ${record.coverage.session_grade.measured_from})`],
        ["Macro rows inside the window", record.coverage.warehouse.macro.inside_window],
        ["Price rows inside the window", record.coverage.warehouse.price.inside_window]
      ]
    ),
    ""
  );
  push(record.coverage.session_grade.why, "");
  if (record.coverage.gaps.length) {
    push(
      `Series short of the window end (${record.window.end}):`,
      "",
      table(
        ["Series key", "Table", "Last observation", "Calendar days missing"],
        record.coverage.gaps.map((gap) => [`\`${gap.series_key}\``, gap.table, gap.last_observation, gap.calendar_days_missing])
      ),
      ""
    );
  }

  push("## 6. The label", "");
  push(
    `Stored state: ${record.label.stored_state}. ${record.label.statement}`,
    "",
    table(
      ["Label requirement", "Status", "Wording"],
      record.label.requirements.map((requirement) => [requirement.id, requirement.status, requirement.statement])
    ),
    ""
  );
  if (record.label.stored_series_that_are_prohibited.length) {
    push(
      "Stored series the assignment prohibits for this use:",
      "",
      record.label.stored_series_that_are_prohibited.map((entry) => `- \`${entry.series_key}\` against ${entry.requirement}: ${entry.note}`).join("\n"),
      ""
    );
  }

  push("## 7. Gaps, and why none of them may be collected yet", "");
  push(
    `${record.collection_gaps.length} factors have no eligible stored series and ${record.authorised_gaps.length} gap is authorised. ${record.authorisation.statement}`,
    ""
  );
  push(
    table(
      ["Factor", "Storage state", "What is missing", "Blocking decision", "Authorised"],
      record.collection_gaps.map((gap) => [
        gap.chain,
        gap.storage_state,
        gap.what_is_missing,
        gap.blocking_decisions.length ? gap.blocking_decisions.join(", ") : "-",
        gap.authorised_to_collect ? "yes" : "no"
      ])
    ),
    ""
  );

  push("## 8. Decisions still open", "");
  push(
    table(
      ["Id", "Subject", "Recommendation", "Gates", "Owner decision", "Authorises collection"],
      record.decisions.map((decision) => [
        decision.id,
        decision.subject,
        decision.recommendation,
        decision.gates.join(", "),
        decision.owner_decision || "not recorded",
        decision.authorises_collection ? "yes" : "no"
      ])
    ),
    ""
  );
  push(
    "`not recorded` means the reviewed configuration records no owner answer for that decision. It is not a statement that the owner gave none: two instructions were given outside the configuration and are recorded separately here, because folding them into `owner_decision` would have rewritten the 2026-12-01 review and folding them into `authorises_collection` would have granted them to the eleven gaps they do not cover.",
    ""
  );
  push(
    table(
      ["Decision", "Recorded", "Attribution", "What it authorised", "Carried out", "Citation"],
      record.recorded_authorisations.map((entry) => [
        entry.decision,
        entry.recorded_at,
        entry.attribution,
        entry.authorises.join("; "),
        `version ${entry.carried_out.dataset_version}, ${entry.carried_out.sessions} sessions, ${entry.carried_out.observed_in}`,
        entry.citation.committed_path
          ? `\`${entry.citation.committed_path}\``
          : `**not committed**: ${entry.citation.note}`
      ])
    ),
    ""
  );

  push("## 9. First slice, sealed and reconciled", "");
  push(
    table(
      ["Check", "Result", "Detail"],
      record.first_slice.reconciliation.checks.map((check) => [check.name, check.ok ? "pass" : "FAIL", check.detail])
    ),
    ""
  );
  push(
    `Seal \`${record.first_slice.seal.seal_id}\` covers ${record.first_slice.seal.packages_written} packages of \`${record.first_slice.seal.series_key}\` for ${record.first_slice.seal.requested_window.start} to ${record.first_slice.seal.requested_window.end}, sealed ${record.first_slice.seal.sealed_at_utc}. The attempt log records ${record.first_slice.attempts.rows} attempts (${Object.entries(record.first_slice.attempts.outcomes)
      .map(([outcome, count]) => `${outcome} ${count}`)
      .join(", ")}) and ${record.first_slice.attempts.writes} writes.`,
    ""
  );
  push(
    "That is one component over six sessions. It says nothing about the other factors and nothing about the rest of the window.",
    ""
  );

  push("## 10. What this inventory does not prove", "");
  push(record.not_proven.map((item) => `- **${item.claim}** - ${item.why_not}`).join("\n"), "");
  push("Refresh it by re-measuring storage and rebuilding:", "", "```", "node scripts/inspect_data_gatherer_storage.js --check", "node scripts/build_usd_25f_central_inventory.js --check", "```", "");
  push(`Inventory digest: \`${record.inventory_sha256}\`.`, "");

  return lines.join("\n");
}

/** Offline re-check of a committed record; throws on the first invariant it cannot confirm. */
function verifyRecord(record) {
  const fail = (message) => {
    throw new Error(`central inventory: ${message}`);
  };
  if (record.schema_version !== "usd-25f-central-inventory-v2") fail(`unexpected schema ${record.schema_version}`);
  if (record.assignment.id !== identity.EXPECTED.assignment_id) fail(`assignment ${record.assignment.id}`);
  if (record.assignment.version !== identity.EXPECTED.assignment_version) fail(`version ${record.assignment.version}`);
  if (record.factors.length !== identity.EXPECTED.factor_count) fail(`${record.factors.length} factors, expected ${identity.EXPECTED.factor_count}`);
  const counted = Object.values(record.factor_summary.by_storage_state).reduce((total, count) => total + count, 0);
  if (counted !== record.factors.length) fail(`storage states sum to ${counted} for ${record.factors.length} factors`);
  if (record.authorised_gaps.length !== 0) fail("an unauthorised gap was listed as authorised");
  if (record.authorisation.authorised_collections.length !== 0) fail("a collection was authorised without an owner decision");
  for (const factor of record.factors) {
    if (!factor.requirement_ids.length) fail(`${factor.code} has no requirement`);
    if (!record.factor_summary.by_storage_state.hasOwnProperty(factor.storage_state)) fail(`${factor.code} has an unknown state`);
    for (const link of factor.linked_series) {
      if (!["identity_match", "partial", "identity_mismatch"].includes(link.relationship)) {
        fail(`${factor.code} names an unknown relationship ${link.relationship}`);
      }
      if (!link.stored) fail(`${factor.code} links ${link.series_key}, which storage does not hold`);
    }
  }
  if (record.factor_summary.distinct_required_variables !== record.requirements.variables.length) {
    fail("the distinct-variable count disagrees with the variable list");
  }
  for (const factor of record.factors) {
    if (factor.storage_state === "absent" && factor.linked_series.some((link) => link.relationship !== "identity_mismatch")) {
      fail(`${factor.code} is absent but links an eligible stored series`);
    }
  }
  if (record.storage.gatherer.source_observations.clock_verified.includes("true")) {
    fail("a gatherer observation is recorded as clock-verified, which the not-proven list denies");
  }
  if (!record.first_slice.reconciliation.all_ok) fail("the seal, the attempt log and storage do not reconcile");
  const progress = record.collection_progress;
  if (progress.schema_version !== "usd-25f-collection-progress-v2") fail(`unexpected progress schema ${progress.schema_version}`);
  if (progress.source_research.approval_state !== "NOT_APPROVED") fail("the source-research register is recorded as anything but unapproved");
  if (!/^[0-9a-f]{64}$/.test(record.inputs.source_research.sha256)) fail("the source-research register has no digest in the inputs list");
  if (progress.factors.length !== record.factors.length) fail(`${progress.factors.length} checklist rows for ${record.factors.length} factors`);
  const stages = Object.keys(progress.source_research.stage_vocabulary);
  for (const [index, row] of progress.factors.entries()) {
    if (row.code !== record.factors[index].code) fail(`checklist row ${index + 1} is ${row.code}, not ${record.factors[index].code}`);
    if (row.ready !== false) fail(`${row.code} is reported ready, which needs every declared variable collected and verified`);
    if (!stages.includes(row.research_stage)) fail(`${row.code} carries an unknown research stage ${row.research_stage}`);
    if (!["red", "amber", "green"].includes(row.rag)) fail(`${row.code} carries an unknown colour ${row.rag}`);
    if (row.rag === "green" && row.status !== "collected") fail(`${row.code} is painted green without being collected`);
    if (row.rag === "amber" && row.status === "collected") fail(`${row.code} is collected but painted amber`);
    if (!row.blocking_action) fail(`${row.code} carries no blocking action`);
    if (!Array.isArray(row.next_step_owner) || !row.next_step_owner.length) fail(`${row.code} names no next-step owner`);
    if (!Array.isArray(row.source_route_ids)) fail(`${row.code} does not carry a source-route list`);
    if (!row.source_route_ids.length && !row.internal_source) fail(`${row.code} names no source route and is not marked internal`);
  }
  if (progress.summary.ready !== 0) fail("the checklist claims a ready factor, and no factor's declared variables are collected");
  for (const gap of progress.collection_gaps) {
    if (gap.rag !== "red") fail(`${gap.chain} is a gap but is not painted red, which would read as authorised collection`);
  }
  // The digest is only meaningful over content that survives being written and read back.
  if (stableStringify(JSON.parse(JSON.stringify(record))) !== stableStringify(record)) {
    fail("the record does not survive a JSON round trip, so its digest is not reproducible");
  }
  const rebuilt = { ...record };
  delete rebuilt.inventory_sha256;
  if (sha256(stableStringify(rebuilt)) !== record.inventory_sha256) fail("the digest does not match the content");
  const text = JSON.stringify(record);
  for (const forbidden of ["\"value\":", "\"raw_value\":", "\"price_value\":", "\"payload\":"]) {
    if (text.includes(forbidden)) fail(`the record carries ${forbidden}`);
  }
  return true;
}

/** A dozen lines a reviewer can read without opening the JSON. */
function summaryLines(record) {
  const stateCount = (name) => record.factor_summary.by_storage_state[name] || 0;
  return [
    `USD 25-factor backtest - assignment ${record.assignment.id} ${record.assignment.version}`,
    `window ${record.window.start} to ${record.window.end}: ${record.coverage.requested.session_starts} requested session starts`,
    `register: ${record.requirements.register.requirements} requirements over ${record.requirements.register.chains} chains, ${record.requirements.variables.length} distinct variables`,
    `factors with an identity-matched stored series: ${stateCount("stored_identity_match")}`,
    `factors whose stored series is partial: ${stateCount("stored_partial")}`,
    `factors with a stored but forbidden substitute: ${stateCount("stored_substitute_only") + stateCount("stored_with_identity_mismatch")}`,
    `factors with nothing usable stored: ${stateCount("absent")}`,
    `label: ${record.label.stored_state}`,
    `session-grade coverage measured: ${record.coverage.session_grade.measured ? "yes" : "no"} (${record.coverage.session_grade.sessions_with_a_stored_package} sessions stored)`,
    `first slice: ${record.first_slice.attempts.rows} attempts, ${record.first_slice.attempts.writes} writes, reconciliation ${record.first_slice.reconciliation.all_ok ? "clean" : "FAILED"}`,
    `authorised gaps: ${record.authorised_gaps.length}; owner decisions recorded: ${record.authorisation.owner_decisions_recorded}`,
    `checklist: ${record.collection_progress.summary.painted_amber} amber, ${record.collection_progress.summary.painted_red} red, ${record.collection_progress.summary.ready} ready; source research ${record.collection_progress.source_research.approval_state}`,
    `inventory digest ${record.inventory_sha256}`
  ];
}

function main(argv = process.argv.slice(2)) {
  const root = ROOT;
  const print = argv.includes("--print");
  const check = argv.includes("--check");
  const { record, markdown } = build({ root });
  verifyRecord(record);

  if (check) {
    const jsonPath = path.join(root, OUT_JSON);
    if (!fs.existsSync(jsonPath)) throw new Error(`${OUT_JSON} has not been written yet; run without --check`);
    const committed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    if (committed.inventory_sha256 !== record.inventory_sha256) {
      throw new Error(`the committed inventory disagrees with a rebuild (${committed.inventory_sha256} against ${record.inventory_sha256})`);
    }
    const mdPath = path.join(root, OUT_MD);
    if (!fs.existsSync(mdPath) || fs.readFileSync(mdPath, "utf8") !== markdown) {
      throw new Error(`${OUT_MD} disagrees with a rebuild; regenerate it`);
    }
    console.log(summaryLines(record).join("\n"));
    console.log(`\nchecked ${OUT_JSON} and ${OUT_MD}`);
    return record;
  }

  if (!print) {
    fs.mkdirSync(path.dirname(path.join(root, OUT_JSON)), { recursive: true });
    fs.writeFileSync(path.join(root, OUT_JSON), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    fs.writeFileSync(path.join(root, OUT_MD), markdown, "utf8");
  }
  console.log(summaryLines(record).join("\n"));
  if (!print) console.log(`\nwrote ${OUT_JSON} and ${OUT_MD}`);
  return record;
}

module.exports = {
  build,
  verifyRecord,
  summaryLines,
  matrix,
  main,
  DECISIONS,
  SERIES_ROLE,
  CHAIN_STATE_OVERRIDES,
  CHAIN_STORAGE_NOTES,
  STORAGE_STATES,
  REFUSED_INPUTS,
  OUT_JSON,
  OUT_MD,
  SNAPSHOT_PATH,
  RESEARCH_PATH
};

if (require.main === module) main();
