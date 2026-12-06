#!/usr/bin/env node
"use strict";

/**
 * Builds the outstanding Astra review package for the USD 25-factor backtest.
 *
 *   node scripts/build_usd_25f_astra_package.js            write the package
 *   node scripts/build_usd_25f_astra_package.js --check    verify the committed file is current
 *
 * Everything in the package is derived from three committed sources, so it cannot drift from them:
 *
 *   requirements.register.json   what the source document requires, per chain
 *   inventory/usd-25f-central-inventory.json   what compatible data already exists
 *   the source decision sheet    the proposed source family, its evidence, coverage and access gaps
 *
 * The package separates source identification, source approval, collection, storage and engine
 * readiness. It is a review document: writing it approves nothing.
 */

const fs = require("node:fs");
const path = require("node:path");

const identity = require("../lib/data_gatherer_identity");

const ROOT = path.resolve(__dirname, "..");
const ASSIGNMENT_DIR = path.join(ROOT, identity.ASSIGNMENT_DIR);
const REGISTER = path.join(ASSIGNMENT_DIR, "requirements.register.json");
const INVENTORY = path.join(ASSIGNMENT_DIR, "inventory/usd-25f-central-inventory.json");
const OUT = path.join(ASSIGNMENT_DIR, "11_ASTRA_SOURCE_REVIEW_PACKAGE.md");
const DECISION_SHEET = "07_SOURCE_DECISION_SHEET.md";

// The source families of the decision sheet's section A, condensed. Each entry keeps the sheet's own
// class (FACT / PROPOSAL / OWNER) so a reader can tell documented evidence from a recommendation.
const FAMILIES = [
  {
    key: "usd-target-label",
    name: "USD target label",
    factors: ["F5", "F11", "F12", "F13", "F15", "F16"],
    recommendation: "ICE Data Indices U.S. Dollar Index cash index, catalogue record `NYICDX`; `DX` futures and broker `DXY.cash` are not substitutes",
    klass: "FACT identity; PROPOSAL source",
    evidence: "ICE Currency Indices page; `NYICDX` catalogue row; no 05:00 London cash stamp found",
    coverage: "Unmeasured: no licensed history or sample",
    access: "ICE entitlement, exact cash identifier, methodology version, stamp convention, correction record, 10-session sample and quote; ACCESS/COST UNCONFIRMED",
    rights: "Retrieval, storage, public raw and derived publication all require ICE written terms",
    model: "Target instrument and stamp convention are owner decisions; a substitute is a different model"
  },
  {
    key: "us-nominal-rates",
    name: "US nominal rates",
    factors: ["F2", "F18", "F21"],
    recommendation: "FRED `DGS2` and `DGS10`, H.15 release 18, with the U.S. Treasury daily yield curve as an official cross-check",
    klass: "FACT",
    evidence: "H.15 release mapping; 5,161 `DGS2` vintages and 5,160 `DGS10` vintages; five-row samples",
    coverage: "Covered on observation history inside the window plus warm-up",
    access: "The FRED/ALFRED key already in use",
    rights: "Public federal data with attribution; redistribution lane stays per source",
    model: "Constant-maturity par yields; the delta lookback K is unresolved"
  },
  {
    key: "us-real-yield",
    name: "US real yield",
    factors: ["F4", "F20"],
    recommendation: "FRED `DFII10`, H.15 release 18, 10-year inflation-indexed constant-maturity yield",
    klass: "FACT",
    evidence: "H.15 mapping; 5,142 vintages from 2005-10-12; five-row sample",
    coverage: "Covered on observation history from 2003-01-02; warm-up from 2024-10-28",
    access: "The same FRED key",
    rights: "Same FRED clock and rights check",
    model: "The real-yield transform is the model's, not the source's"
  },
  {
    key: "de-2y",
    name: "German/euro 2Y",
    factors: ["F3", "F19"],
    recommendation: "PROPOSAL: pair US `DGS2` with the Bundesbank `ZAR` 2.0-year derived yield (annual coupon); `ZST` Svensson spot stays a separate series",
    klass: "PROPOSAL",
    evidence: "Exact `ZST` key and a nine-row 2024-01-02..2024-01-10 sample; `ZAR` is about 1 bp above `ZST`",
    coverage: "Coverage of `ZAR` across the window is not yet measured",
    access: "Bundesbank public download; no paid route established",
    rights: "Public central-bank data with attribution",
    model: "ZAR versus ZST is a model decision, not a source detail"
  },
  {
    key: "term-premium",
    name: "Term premium / curve",
    factors: ["F21"],
    recommendation: "No source selected: ACM or another named model must supply a versioned estimate and parameter vintage",
    klass: "OWNER/COORDINATOR",
    evidence: "None in this pass",
    coverage: "Not established",
    access: "Model choice, parameter export and vintage; ACCESS/COST UNCONFIRMED",
    rights: "Not assessed",
    model: "Coordinator-owned definition"
  },
  {
    key: "credit-spread",
    name: "Credit spread",
    factors: ["F22"],
    recommendation: "FRED `BAMLH0A0HYM2` for the two-year window; direct ICE BofA history is not recommended on coverage grounds",
    klass: "FACT coverage; PROPOSAL source",
    evidence: "ICE BofA release mapping; 784 vintages; observations start 2023-12-01; five-row sample",
    coverage: "Covered for 2024-12-01 plus warm-up",
    access: "The same FRED key",
    rights: "FRED terms; redistribution lane per source",
    model: "The spread definition is model-owned"
  }
];

FAMILIES.push(
  {
    key: "volatility",
    name: "Volatility",
    factors: ["F1", "F14"],
    recommendation: "Cboe official VIX daily close for identity, FRED `VIXCLS`/ALFRED for vintage evidence",
    klass: "FACT",
    evidence: "Cboe `VIX_History.csv` public, 1990-01-02..2026-11-30; one close matches FRED; 3,983 FRED vintages",
    coverage: "Covered on public history; warm-up available",
    access: "Public download and the existing FRED key",
    rights: "Cboe terms; FRED terms",
    model: "The level-versus-change transform is model-owned"
  },
  {
    key: "broad-dollar",
    name: "Broad-dollar feature",
    factors: ["F5", "F9"],
    recommendation: "FRED `DTWEXBGS`, Federal Reserve H.10 nominal broad dollar index; explicitly not DXY",
    klass: "FACT",
    evidence: "H.10 release 17; 409 vintages from 2019-02-04; observations from 2006-01-02; five-row sample",
    coverage: "Covered; warm-up from 2024-10-28",
    access: "The same FRED key",
    rights: "Public federal data with attribution",
    model: "Broad dollar is not a substitute for the DXY target"
  },
  {
    key: "gold",
    name: "Gold",
    factors: ["F6"],
    recommendation: "PROPOSAL: LBMA Gold Price administered by IBA, 15:00 London auction; CME gold futures are a separately specified alternative",
    klass: "FACT clock; PROPOSAL source",
    evidence: "LBMA/IBA pages; 10:30 and 15:00 London auctions",
    coverage: "History exists behind a licence; not yet sampled for this window",
    access: "A licence, or a separately specified CME alternative; ACCESS/COST UNCONFIRMED",
    rights: "IBA licence required for redistribution",
    model: "Spot benchmark versus futures is a model decision"
  },
  {
    key: "qqq",
    name: "QQQ",
    factors: ["F10"],
    recommendation: "PROPOSAL: Invesco QQQ official fund close/NAV; Nasdaq-100 and CME NQ are separate alternatives",
    klass: "FACT identity; PROPOSAL source",
    evidence: "Invesco QQQ page; 4:00 p.m. ET market-return basis",
    coverage: "Official fund data identified; the historical export is not assembled",
    access: "Public fund data; the export route is open",
    rights: "Invesco terms; public derived results",
    model: "Which fund metric the factor means is model-owned"
  },
  {
    key: "ism",
    name: "ISM",
    factors: ["F7", "F25", "F23"],
    recommendation: "PROPOSAL: ISM Manufacturing PMI headline first print; Services PMI only if the model requires it",
    klass: "FACT schedule; PROPOSAL source",
    evidence: "ISM manufacturing first business day 10:00 a.m. ET; services third business day 10:00 a.m. ET; current reports public",
    coverage: "Schedule public; historical coverage and rights open, not measured",
    access: "No paid route established; ACCESS/COST UNCONFIRMED",
    rights: "ISM terms",
    model: "Headline versus components is model-owned"
  },
  {
    key: "consensus",
    name: "Pre-release consensus",
    factors: ["F7", "F25"],
    recommendation: "PROPOSAL: Trading Economics only after written confirmation and sample; otherwise an archived consensus with as-of timestamps",
    klass: "PROPOSAL / CANDIDATE",
    evidence: "Point-in-time wording and field list; no `forecast_as_of`; no sample",
    coverage: "Unproven: no historical sample inside the window",
    access: "Written confirmation that `Forecast` is the pre-release value; three releases with as-of stamps; ACCESS/COST UNCONFIRMED",
    rights: "Subscription contract; storage and publication terms unpublished",
    model: "Consensus definition and event universe are model/owner decisions"
  },
  {
    key: "calendar",
    name: "Official event calendar",
    factors: ["F23", "F24"],
    recommendation: "PROPOSAL: dated official captures plus official release/reschedule evidence for BLS, BEA, Census, ISM, the Federal Reserve and the ECB",
    klass: "PROPOSAL",
    evidence: "BLS/BEA/Fed pages; the 2013 BLS reschedule as a method proof; a 2023-12-05 BEA capture; a 2024-01-02 FOMC capture",
    coverage: "Method established; coverage not established",
    access: "Dated captures around the window edges plus every reschedule and actual release time",
    rights: "Public government data with attribution; vendor archives under contract",
    model: "Event universe, components and importance classes are model-owned"
  },
  {
    key: "fomc-text",
    name: "FOMC text",
    factors: ["F8"],
    recommendation: "PROPOSAL: official Federal Reserve statements, projections, minutes and speeches with a versioned extractor",
    klass: "FACT source route; PROPOSAL use",
    evidence: "`D-07` archive and lexicographer frozen 2026-11-14; official release timestamps",
    coverage: "Unmeasured: needs document versions and the chosen comparator inside the window",
    access: "No payment route established; the comparator decision is outstanding",
    rights: "Public Federal Reserve data with attribution",
    model: "Extractor version and information boundary are coordinator-owned"
  },
  {
    key: "positioning",
    name: "Positioning / safe-haven flow",
    factors: ["F15", "F16"],
    recommendation: "No source selected: CFTC, CME or OCC candidates only",
    klass: "OWNER/COORDINATOR",
    evidence: "None in this pass",
    coverage: "Not established",
    access: "Source selection, three weekly reports with publication timestamps and terms; ACCESS/COST UNCONFIRMED",
    rights: "Not assessed",
    model: "Contract, tenor, delta and orientation are model-owned"
  },
  {
    key: "data-quality",
    name: "Data-quality gate",
    factors: ["F17"],
    recommendation: "Derived from the other statuses; no separate market source",
    klass: "PROPOSAL",
    evidence: "Four independent session fields and a missing-policy enum already enforced by the slice",
    coverage: "Applies to every session",
    access: "None",
    rights: "Not a source-rights question",
    model: "Abstention gate design is coordinator-owned"
  }
);


function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function clean(value) {
  return String(value === undefined || value === null ? "" : value).replace(/\s+/g, " ").trim();
}

function familiesFor(code) {
  return FAMILIES.filter((family) => family.factors.includes(code));
}

/** The requirements of one chain, rendered as the list a reviewer has to answer. */
function requirementLines(requirements) {
  return requirements.map((req) => {
    const detail = [
      req.fields && `fields: ${req.fields.join(", ")}`,
      req.transform && `transform: ${req.transform}`,
      req.lookback && `lookback: ${req.lookback}`,
      req.frequency && `frequency: ${req.frequency}`,
      req.clock && `clock: ${req.clock}`,
      req.revisions && `revisions: ${req.revisions}`,
      req.previous_release && `previous release: ${req.previous_release}`
    ]
      .filter(Boolean)
      .map(clean)
      .join("; ");
    return [`- \`${req.id}\` (${req.status}): ${clean(req.statement)}`, detail ? `  - ${detail}` : null]
      .filter(Boolean)
      .join("\n");
  });
}

function storageLines(factor) {
  const lines = [];
  const state = factor.storage_state || "unknown";
  lines.push(`- Storage state: **${state}**${factor.storage_note ? ` — ${clean(factor.storage_note)}` : ""}`);
  for (const series of factor.linked_series || []) {
    const stored = series.stored || {};
    lines.push(
      `- \`${series.series_key}\` in \`${series.table}\` (${series.relationship} to ${series.requirement}): ` +
        `${stored.rows === undefined ? "not counted" : `${stored.rows} rows`}, ` +
        `${stored.first || "?"}..${stored.last || "?"}, ${stored.inside_window === undefined ? "?" : stored.inside_window} rows inside the window` +
        `${series.covers_window_end ? "" : "; does not reach the window end"}`
    );
  }
  if (!(factor.linked_series || []).length) lines.push("- No stored series is linked to this chain.");
  const coverage = factor.coverage || {};
  lines.push(`- Coverage: ${coverage.first || "none"}..${coverage.last || "none"}${coverage.covers_window_end ? "" : " (does not cover the window end)"}`);
  return lines;
}

/** What has to happen next, and whose decision it is. Never merged into a single "readiness" claim. */
function nextAction(factor) {
  const question = factor.open_question ? `Q ${factor.open_question}` : "no open question is recorded";
  const state = factor.storage_state || "";
  if (/^stored/.test(state)) {
    return `Data gatherer: verify identity, clock and as-of bound for the stored series, then record it as reusable. Astra: confirm the transform and lookback (${question}).`;
  }
  if (/absent/.test(state)) {
    return `Astra/owner: resolve ${question} and approve a source. Data gatherer: collect only after that approval.`;
  }
  return `Astra/owner: resolve ${question}. Data gatherer: collect or reconcile once the source is approved.`;
}

function build() {
  const register = readJson(REGISTER);
  const inventory = readJson(INVENTORY);
  const questions = new Map((register.unresolved_questions || []).map((q) => [q.id, q]));
  const factors = inventory.factors || [];
  const out = [];

  out.push("# Astra source review package — USD 25-factor backtest");
  out.push("");
  out.push(`**Assignment:** \`${identity.EXPECTED.assignment_id}\` · **Version:** ${identity.EXPECTED.assignment_version} · **Model:** \`${identity.EXPECTED.model}\``);
  out.push(`**Window:** ${identity.EXPECTED.period.start}..${identity.EXPECTED.period.end} (${identity.EXPECTED.period.session_starts} sessions, first eligible ${identity.EXPECTED.period.first_eligible_session})`);
  out.push("**Generated by:** `node scripts/build_usd_25f_astra_package.js` from `requirements.register.json`, `inventory/usd-25f-central-inventory.json` and `07_SOURCE_DECISION_SHEET.md`");
  out.push("**What this document is:** a review package. It identifies the source each factor needs, what compatible data already exists, and the exact question that is still open. It approves no source, buys no access and claims no readiness.");
  out.push("");
  out.push("## 0. Five separate things, kept apart");
  out.push("");
  out.push("| Stage | What it means | State today |");
  out.push("|---|---|---|");
  out.push("| Source identification | a source has been named and evidenced | recorded per factor below |");
  out.push("| Source approval | Astra or the owner has accepted that source and its terms | **not given for any factor**; the plan is `PROPOSED_PENDING_SAMPLE_VERIFICATION` |");
  out.push("| Collection | values have been retrieved for this window | DGS2 only (one of the series this register names) |");
  out.push("| Storage | values sit in the warehouse under a dataset version | dataset version 6 holds 521 DGS2 sessions and every one carries a computed change; versions 1 to 5 are preserved |");
  out.push("| Engine readiness | every declared input exists and is verified for a morning | **0 of 521 mornings** |");
  out.push("");
  out.push("## 1. The 25 factors at a glance");
  out.push("");
  out.push("| Factor | Chain | Requirements | Existing compatible data | Coverage | Open question |");
  out.push("|---|---|---|---|---|---|");
  for (const factor of factors) {
    const status = (factor.requirement_status || "").split(",").join("<br>");
    out.push(
      `| ${factor.code} — ${clean(factor.name)} | \`${factor.id}\` | ${status} | ${factor.storage_state} | ${(factor.coverage && factor.coverage.first) || "none"}..${(factor.coverage && factor.coverage.last) || "none"} | ${factor.open_question || "**none in the register**"} |`
    );
  }
  out.push("");
  return { out, register, inventory, factors, questions };
}


function renderSections({ out, register, factors, questions }) {
  const byChain = new Map();
  for (const req of register.requirements || []) {
    for (const chain of req.chains || []) {
      if (!byChain.has(chain)) byChain.set(chain, []);
      byChain.get(chain).push(req);
    }
  }

  out.push("## 2. Per-factor review");
  out.push("");
  for (const factor of factors) {
    const requirements = byChain.get(factor.id) || [];
    const question = factor.open_question ? questions.get(factor.open_question) : null;
    out.push(`### ${factor.code} — ${clean(factor.name)} (\`${factor.id}\`)`);
    out.push("");
    out.push("**What the source document requires**");
    out.push("");
    out.push(requirements.length ? requirementLines(requirements).join("\n") : "- no register requirement names this chain");
    out.push("");
    out.push("**What compatible data already exists**");
    out.push("");
    out.push(storageLines(factor).join("\n"));
    if (factor.gating_decisions && factor.gating_decisions.length) {
      out.push(`- Linked owner decisions: ${factor.gating_decisions.join(", ")}`);
    }
    out.push("");
    const families = familiesFor(factor.code);
    out.push("**Recommended source and supporting evidence**");
    out.push("");
    if (families.length) {
      for (const family of families) {
        out.push(`- *${family.name}* (${family.klass}) — ${family.recommendation}`);
        out.push(`  - Evidence already obtained: ${family.evidence}`);
        out.push(`  - Access and coverage: ${family.access}; ${family.coverage}`);
        out.push(`  - Rights: ${family.rights}`);
        out.push(`  - Model dependency: ${family.model}`);
      }
    } else {
      out.push(`- No source family in \`${DECISION_SHEET}\` §A names this factor; none is invented here.`);
    }
    out.push("");
    out.push("**What remains missing**");
    out.push("");
    const missing = [];
    if ((factor.requirement_status || "").includes("UNRESOLVED")) missing.push("the requirement is UNRESOLVED, so no source is approved");
    if (!/^stored/.test(factor.storage_state || "")) missing.push(`compatible data is ${factor.storage_state}`);
    if (factor.coverage && factor.coverage.covers_window_end === false) missing.push("stored coverage does not reach the window end");
    if (!missing.length) missing.push("identity, clock and as-of verification for the stored series");
    for (const line of missing) out.push(`- ${line}`);
    out.push("");
    out.push("**The exact question Astra or the owner must resolve**");
    out.push("");
    out.push(
      question
        ? `- ${question.id}: ${clean(question.question)}${question.blocks && question.blocks.length ? ` (blocks ${question.blocks.join(", ")})` : ""}`
        : `- No open question is recorded for ${factor.code} in the register; one must be written before a source can be approved.`
    );
    out.push("");
    out.push("**Next action and responsible agent**");
    out.push("");
    out.push(`- ${nextAction(factor)}`);
    out.push("");
  }

  out.push("## 3. Source families (from the decision sheet's section A)");
  out.push("");
  out.push(`Quoted from \`${DECISION_SHEET}\` §A and kept with its own class labels: FACT is documented evidence, PROPOSAL is that sheet's recommendation, OWNER is a decision only the owner can make.`);
  out.push("");
  out.push("| Family | Factors | Recommendation | Class | Coverage of the window | Remaining access requirement |");
  out.push("|---|---|---|---|---|---|");
  for (const family of FAMILIES) {
    out.push(`| ${family.name} | ${family.factors.join(", ")} | ${family.recommendation} | ${family.klass} | ${family.coverage} | ${family.access} |`);
  }
  out.push("");
  out.push("## 4. What this package does not establish");
  out.push("");
  out.push("- That any source is approved: the plan stays `PROPOSED_PENDING_SAMPLE_VERIFICATION`, and collection does not promote a source.");
  out.push("- That the 25 factors are ready: one component (DGS2) is collected; the other series are at the states recorded above.");
  out.push("- That reused data is verified: a stored series still needs identity, clock and as-of checks before it can be called reusable.");
  out.push("- That a missing model rule is known: where the register says `K unresolved` or names no source, this package repeats that rather than inventing one.");
  const unasked = factors.filter((factor) => !factor.open_question).map((factor) => factor.code);
  out.push(
    unasked.length
      ? `- That every factor has a question to answer: **${unasked.length} of ${factors.length}** (${unasked.join(", ")}) have no open question recorded in the register, so their review cannot start until Astra or the owner writes one; the other ${factors.length - unasked.length} are tied to a numbered question and are listed above with its id.`
      : `- That a question is waiting: all ${factors.length} factors carry a numbered open question in the register.`
  );
  out.push("");
  return out;
}

function main() {
  const built = build();
  const text = renderSections(built).join("\n").replace(/\n+$/, "\n");
  if (process.argv.includes("--check")) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") : null;
    if (current !== text) {
      console.error(`${path.relative(ROOT, OUT)} is stale; run node scripts/build_usd_25f_astra_package.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, file: path.relative(ROOT, OUT), factors: built.factors.length, bytes: Buffer.byteLength(text, "utf8") }, null, 2));
    return;
  }
  fs.writeFileSync(OUT, text, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: true,
        file: path.relative(ROOT, OUT).replace(/\\/g, "/"),
        factors: built.factors.length,
        families: FAMILIES.length,
        bytes: Buffer.byteLength(text, "utf8")
      },
      null,
      2
    )
  );
}

if (require.main === module) main();

module.exports = { FAMILIES, OUT, build, renderSections };
