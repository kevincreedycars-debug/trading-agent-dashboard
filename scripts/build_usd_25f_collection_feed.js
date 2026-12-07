/**
 * Build the USD 25-factor collection and access feed the Backtest Engine v2 card reads.
 *
 * Usage:
 *   node scripts/build_usd_25f_collection_feed.js
 *   node scripts/build_usd_25f_collection_feed.js --check
 *
 * One artefact, one selection. The feed is bound to the backtest it describes (`USD` /
 * `usd-25-factor-research`) and to the assignment version that names the 25 chains, so a page cannot show
 * these states under another model's name.
 *
 * Four things are kept apart here, because earlier records ran them together:
 *
 *   access          the subscription or entitlement answers, and whether it was checked at all;
 *   storage         sessions the gatherer actually stored inside a sealed dataset version;
 *   export          the private engine-input bundle derived from that dataset;
 *   engine          whether a run of the selected model loaded and consumed it.
 *
 * A verified access route is not a collection. A sealed dataset is not an engine input. A prepared export
 * is not a run. Nothing here adds one denominator to another: routes, factors, requirements and sessions
 * are counted separately and each count says what it counts.
 *
 * Facts are read from committed evidence, never re-typed: the provider audit of 2026-12-07, the central
 * inventory's own collection_progress block, the requirements register, the source-research register, and
 * the gatherer's own status export and dataset seal. The hand-written part is the route table below, which
 * names the audit field each verdict is read from - and refuses to build if the audit stops carrying it.
 *
 * Research only. Writes only data/usd-layer1-inputs/usd-25f-collection-feed-v1.json.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const ASSIGNMENT = "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2";
const AUDIT = `${ASSIGNMENT}/acquisition/samples/provider-subscription-audit-20261207.json`;
const INVENTORY = `${ASSIGNMENT}/inventory/usd-25f-central-inventory.json`;
const REGISTER = `${ASSIGNMENT}/requirements.register.json`;
const SOURCE_RESEARCH = `${ASSIGNMENT}/inventory/usd-25f-source-research-20261207.json`;
const HANDOFF = `${ASSIGNMENT}/inventory/usd-25f-handoff-20261206.json`;
const STATUS_EXPORT = "automation/n8n/data-gatherer-dgs2-status-export.v1.json";
const SEAL = "datasets/front.v6.seal.json";
const PANEL_STATUS = "data/usd-layer1-inputs/gatherer-status-v2.json";
const TARGET = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-collection-feed-v1";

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
    "node scripts/build_usd_25f_collection_feed.js",
    "node scripts/build_usd_25f_collection_feed.js --check",
    "",
    `writes ${TARGET}`,
    `reads ${AUDIT}`,
    `reads ${INVENTORY}, ${REGISTER}, ${SOURCE_RESEARCH}, ${HANDOFF}`,
    `reads ${STATUS_EXPORT} and ${SEAL}`,
  ].join("\n");
}

// --- The stage vocabulary the page paints -------------------------------------------------
// Four colours, each with its own word, because a colour alone is not a state a reader can quote.
const STAGE = {
  not_started: { rag: "grey", word: "Not started" },
  source_candidate_found: { rag: "amber", word: "Source candidate found" },
  checking_access: { rag: "amber", word: "Checking access" },
  access_verified: { rag: "green", word: "Access verified" },
  access_verified_identity_pending: { rag: "amber", word: "Access verified, instrument not accepted" },
  access_verified_schedule_unverified: { rag: "amber", word: "Access verified, schedule not verified" },
  access_verified_consensus_unverified: { rag: "amber", word: "Access verified, pre-release consensus not verified" },
  access_verified_calendar_unverified: { rag: "amber", word: "Access verified, calendar and consensus not verified" },
  access_partial_history: { rag: "amber", word: "Access verified for part of the window only" },
  collecting: { rag: "amber", word: "Collecting" },
  partial: { rag: "amber", word: "Partially collected" },
  collected: { rag: "green", word: "Collected" },
  route_rejected: { rag: "red", word: "Route rejected on evidence" },
  access_not_established: { rag: "red", word: "Access not established" },
  identity_unresolved: { rag: "red", word: "Identity unresolved" },
};

function stage(id, words) {
  const entry = STAGE[id];
  if (!entry) throw new Error(`unknown stage ${JSON.stringify(id)}`);
  return { state: id, rag: entry.rag, word: entry.word, words };
}

/**
 * The route table: one row per source route the register names, with the verdict the audit recorded.
 *
 * `audit` names the field of the audit the verdict is read from, so a verdict cannot drift away from the
 * evidence that produced it; `asserts` lists strings that must still appear there or the build refuses.
 */
const ROUTES = [
  {
    id: "S1",
    title: "Existing FRED/ALFRED route",
    provider: "Federal Reserve Bank of St. Louis (FRED values, ALFRED vintages)",
    audit: "fred_alfred.verdict",
    asserts: ["ACCESS_ACTIVE"],
    stage: "access_verified",
    words:
      "The existing FRED/ALFRED key answers: the 2026-12-06 bounded probe returned a DGS2 observation and DGS2 vintage dates, and no new request was made on 2026-12-07 because the entitlement was already established. A working key is not a storage or redistribution right.",
    collection: "partial",
    collectionWords:
      "DGS2 is stored for 521 of 521 requested sessions inside dataset version 6; every other FRED series the register names is still uncollected, and the stored macro tables end 2026-09-30.",
    engineWords: "The DGS2 export is prepared privately; no run has loaded it.",
    next: "Decide the storage and derived-reuse terms, then authorise collection for the remaining FRED series.",
  },
  {
    id: "S2",
    title: "Federal Reserve and Treasury direct",
    provider: "Federal Reserve H.15/H.10 and Treasury direct downloads",
    audit: null,
    stage: "source_candidate_found",
    words:
      "A named publisher and series exist for the leg, but no access check was run on this route: the audit did not probe a Treasury or direct-download endpoint.",
    collection: "not_started",
    collectionWords: "No session of this route is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Check whether the direct route carries the instrument and the publication clock, then record the check.",
  },
  {
    id: "S3",
    title: "Three-month bill: discount basis versus constant maturity",
    provider: "Federal Reserve H.15 (secondary market rates)",
    audit: null,
    stage: "source_candidate_found",
    words:
      "The convention question is a model decision before it is an access question: a discount-basis bill rate is not a constant-maturity yield, and the register's F18 does not yet say which it reads.",
    collection: "not_started",
    collectionWords: "No session of this route is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Settle the convention (K-3M-CONVENTION), then check access for the chosen series.",
  },
  {
    id: "S4",
    title: "Cboe VIX official daily close",
    provider: "Cboe",
    audit: null,
    stage: "partial",
    words:
      "A bounded Cboe sample is committed and the stored VIX series carries an identity match, but the return treats one matched close as insufficient for whole-history equivalence; the holiday and early-close comparison and the storage terms are still outstanding.",
    collection: "partial",
    collectionWords:
      "1,031 stored VIXCLS observations, 472 of them inside the window: values are present on part of the period, and the change lookback stays a model decision.",
    engineWords: "No dataset version packages this series, so there is nothing for a run to load.",
    next: "Compare ten closes including a holiday and an early close, record when each became available, and record the Cboe storage and derived-reuse terms.",
  },
  {
    id: "S5",
    title: "Bundesbank two-year derived yield",
    provider: "Deutsche Bundesbank (BBSIS daily yield curve)",
    audit: null,
    stage: "partial",
    words:
      "A Bundesbank sample is committed and the German leg is stored, but the observation is usable only from the next day by the panel's own legend and the publication timing is not verified.",
    collection: "partial",
    collectionWords: "2,134 stored German 2Y observations; the publication lag is declared, not measured.",
    engineWords: "No dataset version packages this series.",
    next: "Verify the BBSIS publication clock against a dated capture, then package the leg with the US leg.",
  },
  {
    id: "S6",
    title: "OANDA XAU_USD (the proposed gold instrument)",
    provider: "OANDA v20 REST",
    audit: "oanda.verdict",
    asserts: ["ACCESS_ACTIVE", "IDENTITY_MISMATCH"],
    stage: "access_verified_identity_pending",
    words:
      "Historical access is verified: XAU_USD answers as a METAL instrument (precision 3, margin 0.05), daily, hourly and five-minute history all reach the window start, and the 05:00 Europe/London instant is observable. The instrument itself is not accepted - a broker METAL quote is not the LBMA/IBA auction and not an official index - so instrument acceptance is pending.",
    collection: "not_started",
    collectionWords: "Full collection has not started: no session of any dataset version carries a gold price.",
    engineWords: "Nothing is ready to export.",
    next: "Decide whether the book accepts a broker METAL quote or needs the LBMA/IBA auction, then collect on the accepted instrument.",
  },
  {
    id: "S6b",
    title: "Alpha Vantage QQQ through the tested endpoints",
    provider: "Alpha Vantage",
    audit: "alpha_vantage.verdict",
    asserts: ["NOT_SUFFICIENT"],
    stage: "route_rejected",
    words:
      "This route cannot supply the required history: the tested endpoints return 100 raw rows only, outputsize=full is a premium feature on this key, and the adjusted endpoint is premium, so corporate-action treatment cannot be established. QQQ itself is not unavailable - this route is - and an alternative route is needed.",
    collection: "not_started",
    collectionWords: "No session of this route is stored, and none can be collected from it over the requested window.",
    engineWords: "Nothing is ready to export.",
    next: "Identify and check an alternative QQQ route (a licensed official-close archive); do not substitute another index for the instrument the register names.",
  },
  {
    id: "S7",
    title: "Official ICE US Dollar Index cash",
    provider: "ICE",
    audit: "stage_summary.not_started_no_entitlement",
    asserts: ["ICE DXY cash"],
    stage: "access_not_established",
    words:
      "Access is not established: no entitlement to the official ICE DXY cash index is held, no enquiry is authorised, and the stored dollar measures are substitutes the register excludes.",
    collection: "not_started",
    collectionWords: "No session of the named index is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Owner decision: authorise an ICE enquiry or accept that the label is unavailable.",
  },
  {
    id: "S8",
    title: "NY Fed ACM term premium",
    provider: "Federal Reserve Bank of New York",
    audit: null,
    stage: "checking_access",
    words: "The model's own role for the term premium (K-ACM-ROLE) is open, so the exact series cannot be checked yet.",
    collection: "not_started",
    collectionWords: "No session of this route is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Settle the ACM role in the model, then check access for the named series.",
  },
  {
    id: "S9",
    title: "ICE BofA US high yield OAS",
    provider: "ICE BofA indices (via FRED where published)",
    audit: null,
    stage: "checking_access",
    words: "The series is named; the exact FRED identifier and the ICE storage terms have not been checked.",
    collection: "not_started",
    collectionWords: "No session of this route is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Check the FRED identifier and the licence for a stored copy, then record the check.",
  },
  {
    id: "S10",
    title: "BLS and BEA scheduled actuals",
    provider: "Bureau of Labor Statistics and Bureau of Economic Analysis",
    audit: "rapidapi_products.0.verdict",
    asserts: ["ACCESS_ACTIVE"],
    stage: "access_verified_schedule_unverified",
    words:
      "The existing RapidAPI economic-calendar product authenticates and answers with historical US event records back to the window start, carrying the event instant, the period, importance and actual/previous/revised values. The schedule knowledge the model needs is a different question and remains unverified: there is no schedule-vintage or reschedule record.",
    collection: "not_started",
    collectionWords: "No dated schedule capture is stored for the window.",
    engineWords: "Nothing is ready to export.",
    next: "Capture and archive the published schedule at a dated instant, then record the capture against CH-F23.",
  },
  {
    id: "S11",
    title: "Consensus archive and publication calendars",
    provider: "The same RapidAPI economic-calendar product, read for consensus fields",
    audit: "rapidapi_products.0.not_established",
    asserts: ["no consensus_as_of or pre-release vintage field"],
    stage: "access_verified_calendar_unverified",
    words:
      "Consensus fields are available on the event record, so the value a surprise is measured against can be read. Two things remain unverified. Pre-release consensus and first-print history: there is no consensus-as-of field, no publication clock (lastUpdated on a 2024-12-06 row stamps 2026, so it is a row-edit stamp), and units are not uniform per event. And the calendar itself: there is no schedule-vintage or reschedule record, so the dated event universe and its scheduled instants are still a dated capture the repository does not hold.",
    collection: "not_started",
    collectionWords: "No event row inside the window is stored with a pre-release consensus.",
    engineWords: "Nothing is ready to export.",
    next: "Obtain a pre-release consensus archive with a publication clock, or decide that the surprise is unmeasurable.",
  },
  {
    id: "S12",
    title: "Federal Reserve text archive for sentiment",
    provider: "Federal Reserve Board",
    audit: null,
    stage: "partial",
    words: "A text archive is reachable as a research sample; the scoring rule that would turn it into a factor is not frozen.",
    collection: "partial",
    collectionWords: "No numeric series is stored for this route.",
    engineWords: "Nothing is ready to export.",
    next: "Freeze the reading rule first; a sentiment factor with no rule cannot be collected against.",
  },
  {
    id: "S13",
    title: "CFTC Commitments of Traders",
    provider: "Commodity Futures Trading Commission",
    audit: null,
    stage: "source_candidate_found",
    words: "A named weekly release exists; no access check was run and the release clock (Friday publication for Tuesday positions) is not recorded.",
    collection: "not_started",
    collectionWords: "No session of this route is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Check the download route and record the publication clock against the session clock.",
  },
];

// Which factors each route serves. Read from the source-research register's own map, kept here so a
// factor's row names a route rather than a provider sentence.
const ROUTE_FACTORS = {
  S1: ["F1", "F2", "F4", "F5", "F14", "F18", "F20", "F21", "F22"],
  S2: ["F2", "F3", "F4", "F5", "F18", "F20", "F21"],
  S3: ["F18"],
  S4: ["F1", "F9", "F14", "F15"],
  S5: ["F3", "F19"],
  S6: ["F6"],
  S6b: ["F10"],
  S7: ["F11", "F12", "F13"],
  S8: ["F21"],
  S9: ["F9", "F15", "F22"],
  S10: ["F7", "F25"],
  S11: ["F7", "F23", "F24", "F25"],
  S12: ["F8"],
  S13: ["F16"],
};

function lookup(document, dotted) {
  if (!dotted) return undefined;
  return dotted.split(".").reduce((cursor, part) => {
    if (cursor === null || cursor === undefined) return undefined;
    if (Array.isArray(cursor) && /^\d+$/.test(part)) return cursor[Number(part)];
    return cursor[part];
  }, document);
}

function auditText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join("; ");
  return JSON.stringify(value);
}

/**
 * A route's access state is read from the audit where the audit has a verdict, and from the register's own
 * research stage where it has none. A verdict the audit no longer carries refuses the build.
 */
function accessOf(route, audit) {
  const verdict = route.audit ? lookup(audit, route.audit) : undefined;
  if (route.audit) {
    if (verdict === undefined) {
      throw new Error(`route ${route.id}: the audit publishes nothing at ${route.audit}`);
    }
    const flattened = auditText(verdict);
    for (const needle of route.asserts || []) {
      if (!flattened.includes(needle)) {
        throw new Error(`route ${route.id}: the audit no longer carries ${JSON.stringify(needle)} at ${route.audit}`);
      }
    }
  }
  return {
    checked: Boolean(route.audit),
    verdict: route.audit ? auditText(verdict) : "not checked",
    evidence: route.audit ? `${AUDIT}#${route.audit}` : null,
    stage: stage(route.stage, route.words),
  };
}

/**
 * The order a factor's routes are reduced in: the worst state first, so a red route on one leg is never
 * averaged away by a green one on another.
 */
const ACCESS_RANK = [
  "access_not_established",
  "route_rejected",
  "identity_unresolved",
  "not_started",
  "source_candidate_found",
  "checking_access",
  "access_partial_history",
  "access_verified_identity_pending",
  "access_verified_consensus_unverified",
  "access_verified_calendar_unverified",
  "access_verified_schedule_unverified",
  "collecting",
  "partial",
  "access_verified",
  "collected",
];

function worstStage(states) {
  for (const candidate of ACCESS_RANK) {
    if (states.indexOf(candidate) !== -1) return candidate;
  }
  return "not_started";
}

/**
 * Per-factor collection coverage.
 *
 * The count is the largest number of observations the storage snapshot holds inside the window for any
 * series the factor declares. It counts stored values, never ready mornings: the denominator is the
 * requested session-starts and the two are never merged.
 */
function storedSessionsFor(factor) {
  let best = 0;
  let source = null;
  for (const link of factor.linked_series || []) {
    const stored = link.stored || {};
    const inside = typeof stored.inside_window === "number" ? stored.inside_window : 0;
    if (inside > best) {
      best = inside;
      source = link.series_key;
    }
  }
  return { sessions: best, series: source };
}

function factorRows(inventory, progress, routesById, requested, packaged) {
  const byCode = {};
  ((progress && progress.factors) || []).forEach((row) => { byCode[row.code] = row; });
  const rows = (inventory.factors || []).map((factor) => {
    const stored = storedSessionsFor(factor);
    const recorded = byCode[factor.code] || {};
    // A route serves the factors its own row names: the register groups gold and QQQ under one route id,
    // and the audit split their verdicts, so the QQQ factor reads the QQQ half and never the gold half.
    let routeIds = (recorded.source_route_ids || []).filter((id) => {
      const served = ROUTE_FACTORS[id];
      return !served || served.indexOf(factor.code) !== -1;
    });
    if ((recorded.source_route_ids || []).indexOf("S6") !== -1 && ROUTE_FACTORS.S6b.indexOf(factor.code) !== -1) {
      routeIds = routeIds.filter((id) => id !== "S6").concat(["S6b"]);
    }
    const bound = routeIds.map((id) => routesById[id]).filter(Boolean);
    const worst = bound.length ? worstStage(bound.map((entry) => entry.access.stage.state)) : "not_started";
    const carrier = bound.find((entry) => entry.access.stage.state === worst) || bound[0] || null;
    // The gatherer packages one component, not every series: a packaged session count is named only when every
    // series the factor declares is the component the dataset version carries. A factor with one leg packaged
    // and another missing is partial, and says which leg is which.
    const seriesList = (factor.linked_series || []).map((link) => link.series_key);
    const carriesAll = seriesList.length > 0 && seriesList.every((key) => packaged.carried.indexOf(key) !== -1);
    const packagedSessions = stored.series && packaged.carried.indexOf(stored.series) !== -1 ? packaged.sessions : null;
    const packagedComplete = carriesAll && packagedSessions !== null && packagedSessions >= requested;
    return {
      code: factor.code,
      name: factor.name,
      required_input: factor.required_variables || [],
      declared_source: {
        label: carrier ? carrier.provider : "no route named",
        routes: routeIds,
        confirmed: Boolean(carrier && carrier.access.rag === "green"),
      },
      access: carrier ? carrier.access.stage : stage("not_started", "No source route is named for this factor."),
      access_routes: routeIds,
      collection: {
        stored_observations: stored.sessions,
        packaged_sessions: packagedSessions,
        requested_sessions: requested,
        series: stored.series,
        dataset_version: packagedSessions === null ? null : packaged.version,
        state: stored.sessions > 0 || packagedSessions !== null ? "partial" : "not_started",
        component_packaged: packagedSessions !== null,
        words:
          packagedComplete
            ? `The DGS2 component is packaged for ${packagedSessions} of ${requested} requested sessions in dataset version ${packaged.version}; the factor still declares ${(factor.required_variables || []).length} variable(s) and a packaged component does not satisfy it.`
            : packagedSessions !== null
              ? `The DGS2 component is packaged for ${packagedSessions} of ${requested} requested sessions in dataset version ${packaged.version}, and this factor's other declared series (${seriesList.filter((key) => packaged.carried.indexOf(key) === -1).join(", ") || "none listed"}) is not packaged. A packaged component does not satisfy the factor.`
              : stored.sessions > 0
              ? factor.storage_state === "stored_substitute_only"
                ? `${stored.sessions} stored substitute observations inside the window on ${stored.series} - a stand-in the register excludes, not the instrument this route needs, and no dataset version packages it.`
                : `${stored.sessions} stored observations inside the window on ${stored.series}, and no dataset version packages this factor: a stored value is not a packaged morning.`
              : "No value of this factor is stored inside the window.",
      },
      storage_state: factor.storage_state,
      research_stage: recorded.research_stage || null,
      engine_input: {
        state: "not_loaded",
        rag: "grey",
        word: "Not loaded by the engine",
        words:
          packagedSessions !== null
            ? "The packages are stored and an export is prepared privately; no run of this model has loaded it."
            : "No dataset version packages this factor, so there is nothing for a run to load.",
      },
      owner: recorded.next_step_owner || ["data-gatherer"],
      next_action: recorded.blocking_action || "No action is recorded for this factor.",
      open_model_decision: recorded.model_decision_open === true || factor.model_decision_open === true,
      evidence: {
        storage_state: factor.storage_state,
        requirement_status: factor.requirement_status,
        open_question: factor.open_question || null,
        gating_decisions: factor.gating_decisions || [],
        inventory_factor: factor.id,
        inventory_requirements: factor.requirement_ids || [],
        research_stage: recorded.research_stage || null,
        source_routes: routeIds,
      },
    };
  });
  rows.sort((a, b) => Number(a.code.slice(1)) - Number(b.code.slice(1)));
  return rows;
}

function summaryOf(rows, routes, register) {
  return {
    routes: {
      total: routes.length,
      access_verified: routes.filter((route) => route.access.stage.rag === "green").length,
      checking_or_partial: routes.filter((route) => route.access.stage.rag === "amber").length,
      rejected_or_unresolved: routes.filter((route) => route.access.stage.rag === "red").length,
      note: "a count of source routes: not a count of factors and not a count of requirements",
    },
    factors: {
      total: rows.length,
      with_any_stored_series: rows.filter((row) => row.collection.stored_observations > 0 || row.collection.packaged_sessions !== null).length,
      with_packaged_component: rows.filter((row) => row.collection.packaged_sessions !== null).length,
      collected: 0,
      ready: 0,
      note: "one component is packaged for a handful of factors; no factor is collected and none is ready, because a packaged component is not a satisfied factor",
    },
    requirements: {
      total: ((register && register.requirements) || []).length,
      ready: 0,
      note: "requirements are counted from the register, a different denominator from factors and routes",
    },
    sessions: {
      requested: rows.length ? rows[0].collection.requested_sessions : null,
      stored: null,
      engine_loaded: 0,
      note: "sessions are counted inside the storage and export stages; they are not a count of rows, routes or factors",
    },
    denominators:
      "Routes, factors, requirements and sessions are different denominators. They are never added together and no total is offered here.",
  };
}

function collect() {
  const audit = readJson(AUDIT);
  const inventory = readJson(INVENTORY);
  const register = readJson(REGISTER);
  const research = readJson(SOURCE_RESEARCH);
  const handoff = readJson(HANDOFF);
  const statusExport = readJson(STATUS_EXPORT);
  const seal = readJson(SEAL);
  const panel = readJson(PANEL_STATUS);
  const selected = handoff.selected_backtest;

  const routes = ROUTES.map((route) => {
    const access = accessOf(route, audit);
    const registered = ((research.routes || []).find((entry) => entry.id === route.id)) || null;
    return {
      id: route.id,
      title: route.title,
      provider: route.provider,
      factors: ROUTE_FACTORS[route.id] || [],
      requirements: registered && Array.isArray(registered.requirements) ? registered.requirements : [],
      access,
      research_stage: registered ? registered.stage : null,
      collection: { state: route.collection, words: route.collectionWords },
      engine_input: { state: "not_loaded", words: route.engineWords },
      owner: ["data-gatherer", "owner"],
      next_action: route.next,
    };
  });
  const routesById = {};
  routes.forEach((route) => { routesById[route.id] = route; });

  const sessions = Array.isArray(statusExport.sessions) ? statusExport.sessions : [];
  const current = sessions.filter((row) => row.source_status === "PUBLISHED_CURRENT").length;
  const carried = sessions.filter((row) => row.source_status === "PREVIOUS_RELEASE_STILL_CURRENT").length;
  const clockVerified = sessions.filter((row) => row.clock_verified === true).length;
  const dataset = statusExport.dataset || {};
  const stages = (audit.engine_handoff && audit.engine_handoff.stages) || {};
  const rows = factorRows(inventory, inventory.collection_progress, routesById, selected.window.session_starts, {
    version: dataset.version,
    sessions: sessions.length,
    carried: [String(dataset.manifest && dataset.manifest.component_id ? dataset.manifest.component_id : ""), "us_2y_yield"].filter(Boolean),
  });
  const summary = summaryOf(rows, routes, register);
  summary.sessions.stored = sessions.length;
  return { audit, register, selected, routes, rows, summary, sessions, current, carried, clockVerified, dataset, stages, panel, seal };
}

function build() {
  const parts = collect();
  const { audit, register, selected, routes, rows, summary, sessions, dataset, stages, panel, seal, current, carried, clockVerified } = parts;
  return {
    schema_version: SCHEMA_VERSION,
    research_only: true,
    generated_at: readJson(STATUS_EXPORT).exported_at_utc || null,
    publisher: "historical data gatherer (agent/historical-data-gatherer), from committed evidence",
    purpose:
      "What the USD 25-factor backtest has actually secured: which source route answered, what is stored, what was exported, and whether the engine has loaded it. Every answer keeps its own denominator.",
    backtest: {
      asset: "USD",
      id: "usd-25-factor-research",
      label: selected.user_facing_name,
      assignment: { id: selected.assignment_id, version: selected.assignment_version },
      candidate: selected.candidate,
      model: selected.model,
      window: {
        start: selected.window.start,
        end: selected.window.end,
        first_session: selected.window.first_eligible_session,
        sessions: selected.window.session_starts,
      },
      factors: rows.length,
      requirements: (register.requirements || []).length,
    },
    stages: {
      storage: {
        state: "stored_and_sealed",
        rag: "green",
        word: "Stored and sealed",
        words: `${sessions.length} of ${selected.window.session_starts} requested session starts are stored in dataset version ${dataset.version}, sealed at ${dataset.sealed_at_utc}.`,
        dataset: {
          version: dataset.version,
          packages: dataset.package_count,
          identity_sha256: dataset.identity_sha256,
          manifest_sha256: dataset.manifest_sha256,
          seal_file: dataset.seal_file,
          seal_id: seal.seal_id,
          sealed_at_utc: dataset.sealed_at_utc,
          run_key: dataset.manifest ? dataset.manifest.run_key : null,
        },
        sessions: {
          requested: selected.window.session_starts,
          stored: sessions.length,
          first: sessions.length ? sessions[0].session_date : null,
          last: sessions.length ? sessions[sessions.length - 1].session_date : null,
          source_status: { PUBLISHED_CURRENT: current, PREVIOUS_RELEASE_STILL_CURRENT: carried },
          clock_verified: clockVerified,
        },
        not_verified: [
          `${clockVerified} of ${sessions.length} stored sessions carry clock_verified true, so presence is not proof of arrival before the 05:00 London cutoff`,
          "the two yield fields the book derives from DGS2 need a change over five completed observation intervals, and a stored level is not that change",
        ],
      },
      export: {
        state: "export_prepared",
        rag: "green",
        word: "Export prepared (private)",
        words: `${audit.engine_handoff.export_bytes} bytes, sha256 ${String(audit.engine_handoff.export_sha256).slice(0, 12)}..., ${audit.engine_handoff.records} records, written to a gitignored path because the bundle carries source values.`,
        path: audit.engine_handoff.export_path,
        committed: false,
        bytes: audit.engine_handoff.export_bytes,
        sha256: audit.engine_handoff.export_sha256,
        records: audit.engine_handoff.records,
        check: audit.engine_handoff.check_result,
      },
      engine: {
        state: stages.selected_engine_loaded_it === true ? "loaded" : "not_loaded",
        rag: stages.selected_engine_loaded_it === true ? "green" : "grey",
        word: stages.selected_engine_loaded_it === true ? "Loaded by the engine" : "Not loaded by the engine",
        words:
          "No run of the selected model has loaded the export, so no factor is engine-input ready on that evidence. The panel's own input path still names the earlier dataset version it selected, and the two statements are kept apart rather than added up.",
        loaded_export: stages.selected_engine_loaded_it === true,
        model_ready_to_generate_calls: stages.model_ready_to_generate_calls === true,
        panel_path: {
          dataset_version: panel.identity && panel.identity.dataset ? panel.identity.dataset.version : null,
          sessions_packaged: panel.progress && panel.progress.have ? panel.progress.have.sessions_packaged : null,
          note: "what the panel's own input path last selected; that is not a run of this model either",
        },
      },
    },
    routes,
    factors: rows,
    summary,
    not_claimed: [
      "a licence, storage right or redistribution right for any route tested",
      "collection approval for any factor, and no new purchase, subscription or provider enquiry",
      "that a stored value was knowable at 05:00 London, or that a stored value is a ready morning",
      "that the engine has loaded the export, or that any model call can be generated",
      "that one collected component satisfies a factor or a requirement",
    ],
  };
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  const feed = build();
  const textOut = `${JSON.stringify(feed, null, 2)}\n`;
  const target = path.join(ROOT, TARGET);
  if (args.check) {
    if (!fs.existsSync(target)) {
      process.stderr.write(`missing ${TARGET}\n`);
      return 1;
    }
    if (fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== textOut) {
      process.stderr.write(`${TARGET} differs from a fresh build; rerun npm run build:usd-25f-collection-feed\n`);
      return 1;
    }
    return 0;
  }
  fs.writeFileSync(target, textOut, "utf8");
  process.stdout.write(
    `${TARGET} written: ${feed.factors.length} factors, ${feed.routes.length} routes, ` +
      `${feed.stages.storage.sessions.stored} of ${feed.stages.storage.sessions.requested} sessions stored, ` +
      `engine loaded ${feed.stages.engine.loaded_export}\n`
  );
  return 0;
}

module.exports = {
  SCHEMA_VERSION,
  TARGET,
  ROUTES,
  STAGE,
  build,
  main,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
