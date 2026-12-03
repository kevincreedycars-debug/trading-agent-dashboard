"use strict";

/**
 * The source decisions behind the contract's seventeen series, traced to the gatherer's own documents.
 *
 * The panel may not say "approved" because a sample was fetched, and it may not say "no decision" because the
 * sheet is long. So this script reads the two documents that hold the decisions — the source decision sheet and
 * the requirements register it belongs to — and writes one record per contract series: the sheet family that
 * governs it, the class the sheet gives that family (FACT / PROPOSAL / OWNER), the register requirements it
 * inherits, and the disposition the review actually gave each of those requirements.
 *
 * What the trace shows, on every series: the review decided the *requirement* (ACCEPTED, CORRECTED, PRIORITISED,
 * OPERATIONALISED, OPEN) and no document in v0.1.2 approves a *source*. The two are recorded in separate fields
 * so the page can print "requirement accepted, source not approved" instead of collapsing them into one tick.
 *
 * Usage: node scripts/build_source_decisions.js [--dir <assignment docs>] [--register <file>] [--sheet <file>]
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const CONTRACT_PATH = path.join(ROOT, "data/usd-layer1-inputs/contract-v1.json");
const OUT_PATH = path.join(ROOT, "data/usd-layer1-inputs/source-decisions-v1.json");

const DEFAULT_DIR = "D:/trading-agent-data-gatherer/docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const DIR = arg("dir", process.env.USD_L1_GATHERER_DOCS || DEFAULT_DIR);
const REGISTER_PATH = arg("register", path.join(DIR, "requirements.register.json"));
const SHEET_PATH = arg("sheet", path.join(DIR, "07_SOURCE_DECISION_SHEET.md"));

const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// The sheet's own families, transcribed from section A with the class it gives each one. Nothing is upgraded
// here: a family the sheet calls PROPOSAL stays PROPOSAL, and a family it leaves unselected stays OWNER.
const FAMILIES = [
  {
    id: "target_label",
    title: "USD target label — F5, F11, F12, F13, F15, F16",
    decision_class: "FACT identity; PROPOSAL source",
    recommended_source:
      "ICE Data Indices U.S. Dollar Index cash index, catalogue record NYICDX; DX futures and broker DXY.cash are not substitutes.",
    evidence_obtained:
      "ICE Currency Indices page; NYICDX catalogue row; DX settlement 14:59–15:00 ET; no 05:00 London cash stamp found.",
    coverage:
      "Unmeasured. No licensed history or sample. A 05:00 London cash value may not exist; that is a source-verification question.",
    remaining_access:
      "ICE entitlement, exact cash identifier, methodology version, stamp convention, correction record, 10-session sample and quote. ACCESS/COST UNCONFIRMED; no public price.",
    rights: {
      retrieval: "requires ICE written terms",
      storage: "requires ICE written terms",
      public_raw: "requires ICE written terms",
      public_derived: "requires ICE written terms",
    },
    model_definition_dependency:
      "Target instrument and stamp are fixed by the source document. Any change requires separate agreement.",
    owner: "Owner (data access) with the coordinator",
    next_action: "Send the ICE DXY enquiry in section C.1 and record the terms it returns",
  },
  {
    id: "us_nominal_rates",
    title: "US nominal rates — F2, F18, F21",
    decision_class: "FACT",
    recommended_source:
      "FRED DGS2 and DGS10, H.15 release 18; U.S. Treasury daily yield curve as the official cross-check. Constant-maturity par yields, percent, daily.",
    evidence_obtained:
      "H.15 release mapping; DGS2 vintages 5,161; DGS10 5,160; five-row samples including the 2026-11-26 null; Treasury 2026 CSV.",
    coverage:
      "Covered on observation history. DGS2 from 1976-06-01, DGS10 from 1962-01-02; ALFRED vintages from 2005-06-28. Retrieval warm-up starts 2024-10-28; scored window starts 2024-12-02.",
    remaining_access:
      "FRED key is present. Historical release clock per date still needs ALFRED/official evidence. Storage rights need owner confirmation.",
    rights: {
      retrieval: "FRED terms: personal, non-commercial, attribution",
      storage: "unresolved: FRED terms do not settle Supabase storage",
      public_raw: "unresolved: non-commercial clause",
      public_derived: "unresolved: commercial derived publication",
    },
    model_definition_dependency:
      "Value is a previous release still current at 05:00 London; no same-day CMT value is assumed.",
    owner: "Owner (storage rights) and the coordinator (release clock)",
    next_action:
      "Confirm FRED storage and derived-publication lanes, then evidence the release clock per date from ALFRED",
  },
  {
    id: "us_real_yield",
    title: "US real yield — F4, F20",
    decision_class: "FACT",
    recommended_source: "FRED DFII10, H.15 release 18, 10-year inflation-indexed constant-maturity yield.",
    evidence_obtained: "H.15 mapping; 5,142 vintages from 2005-10-12; five-row sample.",
    coverage: "Covered on observation history from 2003-01-02; warm-up from 2024-10-28.",
    remaining_access: "Same FRED clock/rights checks as the nominal series.",
    rights: {
      retrieval: "FRED terms: personal, non-commercial, attribution",
      storage: "unresolved",
      public_raw: "unresolved",
      public_derived: "unresolved",
    },
    model_definition_dependency:
      "Real-yield methodology and indexation basis must be named, not inferred from the nominal series.",
    owner: "Owner (storage rights) and the coordinator (methodology naming)",
    next_action:
      "Name the real-yield methodology and indexation basis in the model definition, then settle the FRED lanes",
  },
  {
    id: "de_2y",
    title: "German/euro 2Y — F3, F19",
    decision_class: "PROPOSAL",
    recommended_source:
      "Pair US DGS2 with Bundesbank ZAR 2.0-year derived yield (annual coupon) for the spread. Keep the ZST Svensson zero-coupon spot as a separate series for a zero-coupon model.",
    evidence_obtained:
      "Exact ZST key and nine-row 2024-01-02 to 2024-01-10 sample, including weekend no-value rows; ZAR first value 2.41 vs ZST 2.40.",
    coverage:
      "Unmeasured for the full window. Public daily series; only a nine-row ZST sample exists. The ZAR nine-row sample is still needed.",
    remaining_access:
      "Confirm publication zone, full-history vintages, and whether ZAR is the agreed par-yield leg. No payment route established.",
    rights: {
      retrieval: "Bundesbank terms: free use subject to terms, attribution/no endorsement",
      storage: "Bundesbank terms apply, not separately confirmed",
      public_raw: "attribution/no endorsement",
      public_derived: "attribution/no endorsement",
    },
    model_definition_dependency:
      "Not interchangeable. A DGS2-versus-ZST spread would mix par CMT with zero-coupon spot. The proposed pairing is DGS2 versus ZAR; the spread must carry both conventions in metadata.",
    owner: "Coordinator with the owner",
    next_action: "Decide ZAR versus ZST as the spread leg, then collect the ZAR sample",
  },
  {
    id: "term_premium",
    title: "Term premium / curve — F21",
    decision_class: "OWNER/COORDINATOR",
    recommended_source:
      "No source selected. ACM or another named model must supply a versioned estimate and parameter vintage.",
    evidence_obtained: "None in this pass.",
    coverage: "Not established.",
    remaining_access: "Model choice, parameter export and vintage. ACCESS/COST UNCONFIRMED.",
    rights: {
      retrieval: "not assessed",
      storage: "not assessed",
      public_raw: "not assessed",
      public_derived: "not assessed",
    },
    model_definition_dependency: "Coordinator-owned model choice; not a raw-source question.",
    owner: "Coordinator",
    next_action: "Choose a term-premium model and its parameter vintage, or drop F21 from the candidate model",
  },
  {
    id: "volatility",
    title: "Volatility — F1, F14",
    decision_class: "FACT",
    recommended_source: "Cboe official VIX daily close for identity; FRED VIXCLS/ALFRED for vintage evidence.",
    evidence_obtained:
      "Cboe VIX_History.csv public, 1990-01-02 to 2026-11-30; 2026-11-27 close 23.81 matches FRED; 3,983 FRED vintages.",
    coverage: "Covered on public history; warm-up from 2024-10-28.",
    remaining_access:
      "Confirm Cboe storage and redistribution rights; record Cboe as publisher of record. ACCESS/COST UNCONFIRMED.",
    rights: {
      retrieval: "Cboe website terms",
      storage: "unresolved: Cboe terms",
      public_raw: "unresolved",
      public_derived: "unresolved",
    },
    model_definition_dependency: "Close basis only; no intraday VIX assumption.",
    owner: "Owner (rights) with the coordinator",
    next_action: "Record Cboe as publisher of record and confirm its storage and redistribution lanes",
  },
  {
    id: "broad_dollar",
    title: "Broad-dollar feature — F5",
    decision_class: "FACT",
    recommended_source: "FRED DTWEXBGS, Federal Reserve H.10 nominal broad dollar index. Explicitly not DXY.",
    evidence_obtained:
      "H.10 release 17; 409 vintages from 2019-02-04; observations from 2006-01-02; five-row sample.",
    coverage: "Covered; warm-up from 2024-10-28.",
    remaining_access: "No technical access action. Keep separate from the target label.",
    rights: {
      retrieval: "FRED terms",
      storage: "unresolved as for the other FRED series",
      public_raw: "unresolved",
      public_derived: "unresolved",
    },
    model_definition_dependency: "Feature only; never the DXY label or a substitute.",
    owner: "Coordinator",
    next_action: "Keep the series labelled as a feature in the register and never as the label in the panel",
  },
  {
    id: "gold",
    title: "Gold — F6",
    decision_class: "FACT clock; PROPOSAL source",
    recommended_source:
      "LBMA Gold Price administered by IBA, 15:00 London auction as the latest pre-cutoff benchmark. CME gold futures are a separately specified alternative, not a replacement.",
    evidence_obtained: "LBMA/IBA pages; 10:30 and 15:00 London auctions; history behind IBA licence.",
    coverage: "Unmeasured. No licensed history or sample.",
    remaining_access: "IBA licence, exact stamp, five-session sample and terms. ACCESS/COST UNCONFIRMED.",
    rights: {
      retrieval: "IBA licence",
      storage: "IBA licence",
      public_raw: "IBA licence",
      public_derived: "IBA licence",
    },
    model_definition_dependency: "Instrument choice must be named. No spot/auction/futures substitution.",
    owner: "Owner (data access)",
    next_action: "Request an IBA licence quote and a five-session sample, or select the futures alternative explicitly",
  },
  {
    id: "qqq",
    title: "QQQ — F10",
    decision_class: "FACT identity; PROPOSAL source",
    recommended_source:
      "Invesco QQQ official fund close/NAV because the factor names QQQ. Nasdaq-100 and CME NQ are separate alternatives, not interchangeable.",
    evidence_obtained: "Invesco QQQ page; 4:00 p.m. ET market-return basis; official fund data identified.",
    coverage: "Unmeasured. No confirmed full-history export.",
    remaining_access:
      "Official historical export and rights; choose QQQ versus Nasdaq-100 versus NQ. ACCESS/COST UNCONFIRMED.",
    rights: {
      retrieval: "fund data public",
      storage: "index/futures marks licensed; storage unresolved",
      public_raw: "unresolved",
      public_derived: "unresolved",
    },
    model_definition_dependency: "Instrument choice; adjusted/unadjusted close convention.",
    owner: "Coordinator with the owner",
    next_action: "Choose QQQ, Nasdaq-100 or NQ and state the close convention, then obtain the official export",
  },
  {
    id: "event_calendar",
    title: "Official event calendar — F23, F24, EV-01, EV-03",
    decision_class: "PROPOSAL",
    recommended_source:
      "Dated official captures plus official release/reschedule evidence for BLS, BEA, Census, ISM, Federal Reserve and ECB. A current page is not a vintage.",
    evidence_obtained:
      "BLS/BEA/Fed pages; 2013 BLS reschedule method; 2023-12-05 BEA capture; 2024-01-02 FOMC capture.",
    coverage: "Method established; coverage not established. No complete 2024-2026 vintage archive.",
    remaining_access:
      "Dated captures around the start and end of the window, plus every reschedule and actual release time. ACCESS/COST UNCONFIRMED for vendor alternatives.",
    rights: {
      retrieval: "official pages public government data with attribution",
      storage: "attribution",
      public_raw: "attribution",
      public_derived: "attribution",
    },
    model_definition_dependency: "Event universe, components, importance classes and IANA offsets.",
    owner: "Coordinator",
    next_action:
      "Capture dated schedules at both ends of the window and every reschedule, then freeze the event universe",
  },
  {
    id: "fomc_text",
    title: "FOMC text — F8",
    decision_class: "FACT source route; PROPOSAL use",
    recommended_source:
      "Official Federal Reserve statements, projections, minutes and speeches, with a versioned extractor. The existing D-07 archive is staged but not wired.",
    evidence_obtained: "D-07 archive and lexicographer, frozen 2026-11-14; official release timestamps.",
    coverage: "Unmeasured. Needs document versions and the chosen comparator inside the window.",
    remaining_access: "Comparator decision, extractor version and information boundary. No payment route established.",
    rights: {
      retrieval: "Federal Reserve public data with attribution",
      storage: "attribution",
      public_raw: "attribution",
      public_derived: "attribution",
    },
    model_definition_dependency: "Text extractor/version and model-information boundary are coordinator-owned.",
    owner: "Coordinator",
    next_action: "Choose the comparator and freeze the extractor version and information boundary",
  },
  {
    id: "consensus",
    title: "Pre-release consensus — F7, F25, EV-05",
    decision_class: "PROPOSAL / CANDIDATE",
    recommended_source:
      "Trading Economics only after written confirmation and sample; otherwise an alternative archived consensus with as-of timestamps.",
    evidence_obtained:
      "Point-in-time wording; fields Forecast, TEForecast, Actual, Previous, Revised, LastUpdate; no forecast_as_of; no sample.",
    coverage: "Unproven. No historical sample inside the window.",
    remaining_access:
      "Written confirmation that Forecast is the pre-release value; 3 releases across 2 families near the start and end of the window, with as-of timestamps; separate first print/revision. ACCESS/COST UNCONFIRMED; no public numeric price.",
    rights: {
      retrieval: "subscription contract",
      storage: "storage/publication terms not published",
      public_raw: "not published",
      public_derived: "not published",
    },
    model_definition_dependency:
      "Consensus definition, component mapping and event universe are model/owner decisions.",
    owner: "Owner (data access) with the coordinator",
    next_action: "Send the Trading Economics enquiry in section C.2 and record whether Forecast is pre-release",
  },
  {
    id: "positioning",
    title: "Positioning / safe-haven flow — F16, F15",
    decision_class: "OWNER/COORDINATOR",
    recommended_source: "No source selected. CFTC, CME or OCC candidates only.",
    evidence_obtained: "None in this pass.",
    coverage: "Not established.",
    remaining_access:
      "Source selection, 3 weekly reports with publication timestamps and terms. ACCESS/COST UNCONFIRMED.",
    rights: {
      retrieval: "not assessed",
      storage: "not assessed",
      public_raw: "not assessed",
      public_derived: "not assessed",
    },
    model_definition_dependency: "Contract/tenor/delta/orientation definition; no release-distance substitute.",
    owner: "Coordinator",
    next_action: "Select a positioning source or drop F16 from the candidate model",
  },
  {
    id: "quality_gate",
    title: "Data-quality gate — F17",
    decision_class: "PROPOSAL",
    recommended_source: "Derived from the above statuses; no separate market source.",
    evidence_obtained: "Four independent session fields and the missing-policy enum already enforced.",
    coverage: "Applies to every session.",
    remaining_access: "None.",
    rights: {
      retrieval: "not a source-rights question",
      storage: "—",
      public_raw: "—",
      public_derived: "—",
    },
    model_definition_dependency: "Abstention gate design is coordinator-owned.",
    owner: "Coordinator",
    next_action: "Freeze the abstention gate design with the model definition",
  },
];

// Which family governs each of the contract's seventeen series, and which register requirements it inherits.
// The requirement ids are resolved against the register itself, so a renamed or withdrawn requirement fails
// this script rather than being printed as evidence that no longer exists.
const SERIES = [
  {
    series: "ice_dxy_0500_fixing",
    family: "target_label",
    requirements: ["TGT-01", "TGT-02", "TGT-05", "CH-F11", "CH-F12", "CH-F13"],
  },
  { series: "h10_broad_dollar", family: "broad_dollar", requirements: ["CH-F5"] },
  { series: "h15_dgs2", family: "us_nominal_rates", requirements: ["CH-F2", "CH-F3", "CH-F18", "CH-F21"] },
  { series: "treasury_real_yield_10y", family: "us_real_yield", requirements: ["CH-F4", "CH-F20"] },
  { series: "bundesbank_bbsis_2y", family: "de_2y", requirements: ["CH-F3", "CH-F19"] },
  { series: "derived_us_de_2y_spread", family: "de_2y", requirements: ["CH-F3"] },
  { series: "cboe_vix_close", family: "volatility", requirements: ["CH-F1", "CH-F14", "CH-F15"] },
  { series: "nasdaq_qqq_official_close", family: "qqq", requirements: ["CH-F10"] },
  {
    series: "nasdaq100_h1_tape",
    family: "qqq",
    requirements: ["CH-F10"],
    note: "The register names a QQQ ETF payload and keeps Nasdaq-100 a separate alternative. This contract series is the hourly outcome tape, so it inherits the requirement without satisfying it.",
  },
  {
    series: "xauusd_h1_tape",
    family: "gold",
    requirements: ["CH-F6"],
    note: "The register requires an XAU/USD bullion stream or a separately specified gold contract. This contract series is the cached hourly tape the outcome columns read.",
  },
  { series: "lbma_gold_pm_usd", family: "gold", requirements: ["CH-F6"] },
  {
    series: "eurusd_h1_tape",
    family: null,
    requirements: [],
    note: "No family in the source decision sheet covers an FX leg. The contract carries the tape because the decision rules read it, and the register records no requirement for it.",
  },
  {
    series: "h10_usdjpy",
    family: null,
    requirements: [],
    note: "The sheet's H.10 family is DTWEXBGS broad dollar only. No requirement names a bilateral H.10 FX row.",
  },
  {
    series: "h10_usdchf",
    family: null,
    requirements: [],
    note: "As for USD/JPY: an FX leg the decision rules read, with no requirement in the register.",
  },
  { series: "us_release_schedule", family: "event_calendar", requirements: ["CH-F23", "CH-F24", "EV-01", "EV-03"] },
  { series: "fomc_statement_archive", family: "fomc_text", requirements: ["CH-F8", "EV-02"] },
  { series: "us_economic_surprise", family: "consensus", requirements: ["CH-F7", "CH-F25", "EV-05"] },
];

// Requirements that bind every series rather than one of them.
const CROSS_CUTTING = ["LED-05", "X-03", "X-05"];

const STATE = {
  approved: "approved",
  notYetConfirmed: "not_yet_confirmed",
  noRequirement: "no_requirement_recorded",
  fixedRequirement: "requirement_fixed_source_not_approved",
};

function classify(requirements) {
  if (!requirements.length) return STATE.noRequirement;
  const open = requirements.filter((requirement) => requirement.register_status !== "FIXED");
  return open.length ? STATE.notYetConfirmed : STATE.fixedRequirement;
}

function main() {
  if (!fs.existsSync(REGISTER_PATH) || !fs.existsSync(SHEET_PATH)) {
    console.error(
      `the v0.1.2 documents are not at ${DIR}.\n` +
        "Pass --dir <assignment docs>, or --register <requirements.register.json> --sheet <07_SOURCE_DECISION_SHEET.md>."
    );
    process.exit(1);
  }

  const registerBuffer = fs.readFileSync(REGISTER_PATH);
  const sheetBuffer = fs.readFileSync(SHEET_PATH);
  const register = JSON.parse(registerBuffer.toString("utf8"));
  const contract = readJson(CONTRACT_PATH);
  const review = register.review_resolution || {};
  const resolution = review.requirements || {};

  const byId = new Map(register.requirements.map((requirement) => [requirement.id, requirement]));
  const trace = (id) => {
    const requirement = byId.get(id);
    if (!requirement) throw new Error(`requirement ${id} is not in ${REGISTER_PATH}`);
    const reviewed = resolution[id] || null;
    return {
      id,
      register_status: requirement.status,
      category: requirement.category,
      statement: requirement.statement,
      disposition: reviewed ? reviewed.disposition : "NO_DISPOSITION_RECORDED",
      attribution: reviewed ? reviewed.attribution : null,
      summary: reviewed ? reviewed.summary : null,
      question: requirement.question || null,
    };
  };

  const problems = [];
  const families = new Map(FAMILIES.map((family) => [family.id, family]));
  const contractIds = contract.series.map((series) => series.id);
  const mapped = new Set(SERIES.map((entry) => entry.series));
  for (const id of contractIds) if (!mapped.has(id)) problems.push(`contract series ${id} has no source decision record`);
  for (const entry of SERIES) {
    if (!contractIds.includes(entry.series)) problems.push(`${entry.series} is not a contract series`);
    if (entry.family && !families.has(entry.family))
      problems.push(`${entry.series} names family ${entry.family}, which the sheet does not have`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }

  const series = SERIES.map((entry) => {
    const requirements = entry.requirements.map(trace);
    const family = entry.family ? families.get(entry.family) : null;
    const state = classify(requirements);
    const open = requirements.filter((requirement) => requirement.register_status !== "FIXED");
    return {
      series: entry.series,
      family: entry.family,
      family_title: family ? family.title : null,
      decision_class: family ? family.decision_class : "NOT ON THE SHEET",
      approval: {
        state,
        approved: false,
        // What was decided, and what was not. A disposition is a decision about the requirement; it is not an
        // approval of a source, and the sheet says so itself where the access lane is unconfirmed.
        requirement_dispositions: requirements.map((requirement) => ({
          id: requirement.id,
          status: requirement.register_status,
          disposition: requirement.disposition,
          attribution: requirement.attribution,
        })),
        unresolved_requirements: open.map((requirement) => requirement.id),
        why:
          state === STATE.noRequirement
            ? entry.note
            : state === STATE.fixedRequirement
              ? "Every register requirement this series inherits is FIXED (a ledger, provenance or policy rule). A fixed rule is not an approved source."
              : `${open.length} of ${requirements.length} inherited requirement(s) are still open in the register. The dispositions decide the requirement, and no document in v0.1.2 approves a source.`,
        owner: family ? family.owner : "Coordinator",
        next_action: family
          ? family.next_action
          : `Decide whether the contract keeps ${entry.series}, or record a requirement for it`,
      },
      requirements,
      note: entry.note || null,
      recommended_source: family ? family.recommended_source : null,
      decision_class_detail: family
        ? {
            class: family.decision_class,
            evidence_obtained: family.evidence_obtained,
            coverage: family.coverage,
            remaining_access: family.remaining_access,
            rights: family.rights,
            model_definition_dependency: family.model_definition_dependency,
          }
        : null,
      sheet_anchor: family ? `07_SOURCE_DECISION_SHEET.md#${family.id}` : null,
    };
  });

  const count = (values) =>
    Object.fromEntries(
      [...values].reduce((counts, value) => {
        const key = value || "UNRECORDED";
        counts.set(key, (counts.get(key) || 0) + 1);
        return counts;
      }, new Map())
    );

  const familiesWithSeries = FAMILIES.map((family) => ({
    ...family,
    series: SERIES.filter((entry) => entry.family === family.id).map((entry) => entry.series),
  }));
  const unusedFamilies = familiesWithSeries.filter((family) => family.series.length === 0).map((family) => family.id);
  const requirementIds = new Set(register.requirements.map((requirement) => requirement.id));
  const cited = series.flatMap((entry) => entry.requirements.map((requirement) => requirement.id));

  const checks = [
    {
      check: "every contract series has a source decision record",
      holds: contractIds.every((id) => mapped.has(id)) && series.length === contractIds.length,
      detail: `${series.length} record(s) for ${contractIds.length} contract series`,
    },
    {
      check: "no series claims an approval the documents do not contain",
      holds: series.every((entry) => entry.approval.approved === false),
      detail: "every approval.approved is false and the approved count is zero",
    },
    {
      check: "every series names an owner and a next action",
      holds: series.every((entry) => Boolean(entry.approval.owner) && Boolean(entry.approval.next_action)),
      detail: `${series.filter((entry) => entry.approval.owner && entry.approval.next_action).length} of ${series.length}`,
    },
    {
      check: "every cited requirement resolves in the register",
      holds: cited.every((id) => requirementIds.has(id)),
      detail: `${cited.length} citation(s) across ${new Set(cited).size} requirement(s)`,
    },
    {
      check: "a series without a sheet family says so",
      holds: series
        .filter((entry) => !entry.family)
        .every((entry) => entry.decision_class === "NOT ON THE SHEET" && Boolean(entry.note)),
      detail: `${series.filter((entry) => !entry.family).length} series off the sheet, each with a note`,
    },
  ];

  const output = {
    id: "usd-l1-source-decisions-v1",
    version: "1.0.0",
    as_of: "2026-12-03",
    purpose:
      "One record per contract series: the decision sheet family that governs it, the class the sheet gives that family, the register requirements it inherits and the disposition the review gave each one. Read by the Historical data sources panel so the page cannot print an approval the documents do not contain.",
    approval_rule:
      "A series is approved only when a document names the source and records the owner's approval of it. No document in v0.1.2 does: the sheet classes its sources FACT, PROPOSAL or OWNER, and the review outcome is ACCEPT_WITH_CORRECTIONS over requirements. So every series carries approved=false with its reason, and a requirement disposition is printed beside the access lane it does not settle.",
    class_legend: {
      FACT: "documented evidence about the instrument, publisher or release",
      PROPOSAL: "this sheet's recommendation, not an agreed source",
      OWNER: "a decision or access action the owner must supply",
      "NOT ON THE SHEET": "the contract declares the series and no family covers it",
    },
    document: {
      assignment: "usd-l1-london-pit-conditional/v0.1.2",
      source_decision_sheet: { path: SHEET_PATH.split(path.sep).join("/"), sha256: sha256(sheetBuffer) },
      requirements_register: { path: REGISTER_PATH.split(path.sep).join("/"), sha256: sha256(registerBuffer) },
      gate: "ASTRA_CONFIRMED",
      review: {
        outcome: review.outcome || null,
        date: review.date || null,
        attribution_values: review.attribution_values || null,
      },
      attribution_counts: count(Object.values(resolution).map((entry) => entry.attribution)),
      disposition_counts: count(Object.values(resolution).map((entry) => entry.disposition)),
    },
    cross_cutting_requirements: CROSS_CUTTING.map(trace),
    families: familiesWithSeries,
    unused_families: unusedFamilies,
    series,
    counts: {
      series: series.length,
      approved: 0,
      not_yet_confirmed: series.filter((entry) => entry.approval.state === STATE.notYetConfirmed).length,
      no_requirement_recorded: series.filter((entry) => entry.approval.state === STATE.noRequirement).length,
      requirement_fixed_source_not_approved: series.filter((entry) => entry.approval.state === STATE.fixedRequirement).length,
      families: familiesWithSeries.length,
      families_with_a_series: familiesWithSeries.filter((family) => family.series.length > 0).length,
      off_the_sheet: series.filter((entry) => !entry.family).length,
      requirement_citations: cited.length,
      distinct_requirements_cited: new Set(cited).size,
    },
    checks: {
      status: checks.every((entry) => entry.holds) ? "PASS" : "FAIL",
      ok: checks.every((entry) => entry.holds),
      results: checks,
      failed: checks.filter((entry) => !entry.holds).map((entry) => entry.check),
    },
  };

  if (!output.checks.ok) {
    console.error(`source decision checks failed: ${output.checks.failed.join(", ")}`);
    process.exit(1);
  }

  fs.writeFileSync(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, OUT_PATH).split(path.sep).join("/")}`);
  console.log(
    `${output.counts.series} series: ${output.counts.approved} approved, ${output.counts.not_yet_confirmed} not yet confirmed, ` +
      `${output.counts.no_requirement_recorded} with no requirement, ${output.counts.requirement_fixed_source_not_approved} fixed-rule only`
  );
  console.log(
    `review ${output.document.review.outcome} on ${output.document.review.date}: ${JSON.stringify(output.document.disposition_counts)}`
  );
}

if (require.main === module) main();

module.exports = { FAMILIES, SERIES, CROSS_CUTTING, STATE, OUT_PATH, REGISTER_PATH, SHEET_PATH };


