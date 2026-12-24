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
const V3_SEAL = "data/usd-layer1-backtester/gatherer/front.v3.seal.json";
const PANEL_STATUS = "data/usd-layer1-inputs/gatherer-status-v2.json";
const GERMAN_SAMPLE = `${ASSIGNMENT}/acquisition/samples/bundesbank-german-2y-convention-sample.json`;
const GERMAN_COLLECTION = `${ASSIGNMENT}/acquisition/samples/bundesbank-german-2y-collection-record-20261207.json`;
const TARGET = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-collection-feed-v1";
/** The five owner approvals of 2026-12-24, quoted verbatim in their own committed record. */
const OWNER_DECISIONS_20261224 = "data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json";
const PHASE_10_SEAL_RECORD = "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json";

/**
 * The one route whose series a sealed dataset version stores.
 *
 * Dataset version 6 packages the `us_2y_yield` component. The identity map ties that component to FRED DGS2,
 * and FRED DGS2 is the route S1's own subject, so S1 is the only route a sealed dataset stands behind. The
 * build refuses if the export stops naming that component, so this list cannot outlive the evidence it rests on.
 */
const SEALED_DATASET_ROUTES = Object.freeze(["S1"]);
const SEALED_DATASET_COMPONENT = "us_2y_yield";

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
}

/** A count with its thousands separators, so a sentence reads the way the rest of the feed does. */
function count(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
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
  access_verified: { rag: "green", word: "Access tested" },
  access_verified_identity_pending: { rag: "amber", word: "Access tested, instrument not accepted" },
  access_verified_convention_unverified: { rag: "amber", word: "Access tested, convention not settled" },
  access_verified_clock_unverified: { rag: "amber", word: "Access tested, publication clock unverified" },
  access_verified_schedule_unverified: { rag: "amber", word: "Access tested, schedule not verified" },
  access_verified_consensus_unverified: { rag: "amber", word: "Access tested, pre-release consensus not verified" },
  access_verified_calendar_unverified: { rag: "amber", word: "Access tested, calendar and consensus not verified" },
  access_partial_history: { rag: "amber", word: "Access tested for part of the window only" },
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
 * Whether an endpoint was actually called, and what came back.
 *
 * "Access tested" is exactly this and nothing more: the endpoint answered and returned the requested sample.
 * A working key is not a storage right, and a sample that arrived is not a licence, so no route here is a
 * "source accepted" route: that word is reserved for a route whose suitability *and* permissions are both
 * established. The distinction is carried as its own fields rather than folded into the stage, so a reader can
 * count the four routes that answered without reading that count as four accepted sources.
 *
 * Every entry names an audited route: the build refuses a route that claims a test without naming the audit
 * field that records it, so an access test cannot be asserted from memory. The words name the sample returned.
 */
const ACCESS_TEST = {
  S1: {
    tested: true,
    answered: true,
    requested_sample_returned: true,
    evidence: "the 2026-12-06 bounded probe returned one DGS2 observation and DGS2 vintage dates",
  },
  S5: {
    tested: true,
    answered: true,
    requested_sample_returned: true,
    evidence:
      "the 2026-12-07 probes returned both BBSIS 2.0-year series (ZST and ZAR) on two bounded ranges, then the approved ZAR series' whole history in one response: HTTP 200, 233,850 bytes, sha256 13cf454c..., 7,447 dated observations from 1997-08-07 to 2026-12-07, 2-decimal percent values",
  },
  S6: {
    tested: true,
    answered: true,
    requested_sample_returned: true,
    evidence: "XAU_USD answered as a METAL instrument and daily, hourly and five-minute history reached the window start",
  },
  S6b: {
    tested: false,
    answered: true,
    requested_sample_returned: false,
    evidence: "TIME_SERIES_DAILY returned 100 raw rows only and TIME_SERIES_DAILY_ADJUSTED returned a premium notice with no rows",
  },
  S10: {
    tested: true,
    answered: true,
    requested_sample_returned: true,
    evidence: "US HIGH event rows returned at the window start, on NFP day and at the window end",
  },
  S11: {
    tested: true,
    answered: true,
    requested_sample_returned: true,
    evidence: "the same economic-calendar product returned event rows carrying consensus, actual and revised values",
  },
};

/**
 * Why no route is a source-accepted route yet.
 *
 * "Source accepted" needs suitability and permissions. Suitability fails where the instrument is not the one
 * the register names (a broker METAL quote, a discount rate renamed, a proxy index); permissions fail wherever
 * no storage, derived-reuse or redistribution term is recorded. An access test answers neither question.
 */
const NOT_ACCEPTED = {
  S1: "the FRED storage and derived-reuse terms are not recorded, and a working key is not a redistribution right",
  S2: "no access check has been run on the direct-download route",
  S3: "the calculation convention is not approved, so neither DTB3 nor DGS3MO is the instrument the factor names",
  S4: "one matched close is not whole-history equivalence, and the Cboe storage terms are not recorded",
  S5: "D6 is decided - the ZAR derived yield is the German leg - but a decided series is not an accepted source: DGS2 is a semi-annual par constant maturity while ZST is a zero-coupon spot and ZAR is an annual-coupon derived yield, and no Bundesbank series is a semi-annual par benchmark; the publication clock is declared rather than measured, and the Bundesbank storage, derived-reuse and redistribution terms are not recorded",
  S6: "a broker METAL quote is not the LBMA/IBA auction and not an official index",
  S6b: "the tested endpoints return 100 raw rows only and the adjusted endpoint is premium on this key",
  S7: "no entitlement to the official ICE DXY cash index is held; a no-cost enquiry was authorised on 2026-12-24 (OD-20261224-4) and none has been sent",
  S8: "the model's own role for the term premium is open, so the series cannot be checked",
  S9: "the identity is checked but no storage or derived-reuse right is held - ICE's public terms describe internal-use-only data and condition database storage on prior written permission - and the tested route returned zero bytes from this host, which is a route failure rather than an unavailable series",
  S10: "the event record carries no schedule-vintage or reschedule record",
  S11: "there is no pre-release consensus field and the row stamp is not a publication clock",
  S12: "the reading rule that would turn the archive into a factor is not frozen",
  S13: "no access check was run and the release clock is not recorded",
};

/**
 * Which route has a specific candidate identity in hand, and what touches it.
 *
 * A factor is not "identified" because work is under way on it, and it is not unidentified because no final
 * identity has been accepted. Those are different states and this table keeps them apart, per route:
 *
 *   evidenced_candidate  a specific identity is named *and* something on record touches it - a returned
 *                        sample, a reconciled print, a stored observation or a committed capture;
 *   named_candidate      a specific identity is named by the register or the research record, and no
 *                        receipt, print or stored row touches it yet;
 *   (absent)             no candidate identity is on record at all, which is the only genuinely
 *                        unidentified case and the only one the page may paint grey.
 *
 * The words are evidence sentences, not progress claims: neither state says a value was collected, that the
 * terms allow storage, or that the instrument has been accepted. A route whose factor-level candidate differs
 * from its sibling's names its own - the gold and QQQ halves of S6/S6b are one audit row and two instruments.
 */
const INVESTIGATION = {
  S1: {
    state: "evidenced_candidate",
    candidate: "the FRED/ALFRED series the register names, DGS2 first",
    evidence:
      "a DGS2 observation and its vintage dates were returned on 2026-12-06, and DGS2 is stored for 521 of 521 requested sessions inside dataset version 6",
  },
  S2: {
    state: "evidenced_candidate",
    candidate: "the Federal Reserve H.15 and Treasury direct CSVs for the five stored yield keys",
    evidence:
      "five keys hold 498 stored dates each after the 2026-12-08 direct import, with 0 value differences on 458 shared dates",
  },
  S3: {
    state: "named_candidate",
    candidate: "FRED DTB3 on a discount basis or DGS3MO as a constant maturity - the register's F18 does not yet say which",
    evidence:
      "both identifiers are named by the register's own convention question and neither has been sampled, so the blocker is the convention rather than the route",
  },
  S4: {
    state: "evidenced_candidate",
    candidate: "Cboe VIXCLS, the official daily close",
    evidence:
      "ten named closes reconcile to the stored series, 1,031 observations are stored, and 35 sessions of the panel are accounted for as a stale tail rather than a publisher non-print",
  },
  S5: {
    state: "evidenced_candidate",
    candidate: "Bundesbank BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (the D6 decision)",
    evidence:
      "the endpoint served the whole requested window - 764 rows, 530 of 546 weekdays - and its per-observation publication instant is what stays missing",
  },
  S6: {
    state: "evidenced_candidate",
    candidate: "OANDA XAU_USD as a broker METAL quote, against the LBMA/IBA benchmark and the CME contract as competing instruments",
    evidence:
      "XAU_USD answered as a METAL instrument with history to the window start, and ten LBMA sessions were attempted and filed as attempts with zero priced values",
  },
  S6b: {
    state: "evidenced_candidate",
    candidate: "QQQ official close (Invesco NAV/close) as against the Nasdaq-100 index - two identities on record",
    evidence:
      "the tested Alpha Vantage endpoints were exercised and rejected on evidence (100 raw rows, adjusted endpoints premium), so the route is answered while the instrument question is not",
  },
  S8: {
    state: "evidenced_candidate",
    candidate: "the NY Fed ACM term-premium series",
    evidence:
      "498 ACM observations sit inside 2024-12-02..2026-11-30 plus 23 warm-up rows, read from the published artifacts",
  },
  S9: {
    state: "evidenced_candidate",
    candidate: "FRED BAMLH0A0HYM2, the ICE BofA US High Yield Index Option-Adjusted Spread",
    evidence:
      "the identity is established to the level the factor needs and five prints are held; the four zero-byte GETs are a route failure at this host, not an absent series",
  },
  S10: {
    state: "evidenced_candidate",
    candidate: "the RapidAPI economic-calendar product's US event rows, and the official BLS/BEA/Census schedule archive where one exists",
    evidence:
      "the product answers with historical US events back to the window start, and 605 dated schedule rows over 147 series were captured on 2026-12-08 with a per-row point-in-time verdict",
  },
  S11: {
    state: "evidenced_candidate",
    candidate: "the same calendar product read for its consensus, actual and revised fields",
    evidence:
      "consensus fields are present on the event row and the dated capture records them, while no consensus-as-of field, publication clock or schedule vintage exists",
  },
  S12: {
    state: "evidenced_candidate",
    candidate: "the Federal Reserve Board's own document pages, statements first and minutes second",
    evidence:
      "300 catalogue rows across eight document types are committed with two release instants read from the pages themselves; the document bodies are what the factor would consume and are not yet read",
  },
  S13: {
    state: "named_candidate",
    candidate: "the CFTC Commitments of Traders weekly currency-futures download",
    evidence:
      "the dated calendar capture carried five positioning and flow notices that name the release, and none of them carries a holdings value, a tenor or a vintage",
  },
};


/**
 * Factor-level overrides, where the route's own candidate is not the factor's.
 *
 * F5 is the case, and it is the one factor whose name and whose declared series disagree. The contract's F5
 * declares h10_broad_dollar (H.10 / DTWEXBGS, memo row 1 BROAD), and the register's CH-F5 names DTWEXBGS as
 * this factor's own series, explicitly not the ICE DXY cash index; the licensed ICE series is declared by no
 * factor of this book. So the captured H.10 package is not a stand-in for this factor: it is the series the
 * factor asks for, and the identity is settled. What the capture does not settle is the release clock, and,
 * for the DXY label the row is named after, any entitlement to ICE's own index. The words say exactly that,
 * because "not identified" here would be a claim about the identity that the artefacts refute.
 */
const FACTOR_INVESTIGATION = {
  F5: {
    state: "evidenced_candidate",
    candidate:
      "the Board's H.10 broad dollar index (DTWEXBGS), the series the contract's F5 declares - explicitly not the ICE DXY cash index",
    evidence:
      "the capture holds the full window (546 weekdays, 522 valued, 105 distinct observation dates readable at a 05:00 cutoff) and the inventory records the stored series as an identity match, so the factor's declared series is the one captured. What stays open is the release clock - no stored session carries clock_verified true - and, for the ICE DXY label the factor is named after, an entitlement this book does not hold",
  },
};

/**
 * Declared inputs that no artefact resolves to one identity.
 *
 * The page's green word means one thing: every input a requirement declares resolves to one exact provider and
 * series identity in a published artefact, and no competing identity for the same instrument is on record. One
 * factor is still in that state:
 *
 *   F18  DGS2 is identified; the 3M leg is not. CH-F18 records DGS3MO (constant-maturity yield) and DTB3
 *        (discount basis) as candidates that are not convention-equivalent and leaves the requirement
 *        UNRESOLVED, so two competing identities for the same leg are on record. The choice is model decision
 *        K-3M-CONVENTION and is published on the row with one recommendation rather than applied here; both
 *        bases, and the coupon-equivalent column between them, were captured unconverted on 2026-12-09.
 *
 * F20's DFII5 leg used to sit in this table. It is not a gap any more: the 2026-12-08 identity artefact records
 * the five-year real constant maturity as one series under two publishers, and the 2026-12-09 capture re-read
 * the same Treasury column. That record now lives in RESOLVED_INPUT_IDENTITIES, and the readiness blocker it
 * carries is kept apart from the identity, because "the artefacts name this series" and "the book uses it" are
 * different questions.
 *
 * `requirement`, `requirement_status` and `declared_input` are asserted against the register and the inventory
 * at build time, so a published gap cannot outlive the record that states it.
 */
const DECLARED_INPUT_GAPS = {
  F18: {
    requirement: "CH-F18",
    requirement_status: "UNRESOLVED",
    declared_input: "named 3M bill series",
    state: "two_identities_on_record",
    identities_on_record: [
      "FRED DGS3MO, a constant-maturity yield (Treasury par curve \"3 Mo\")",
      "FRED DTB3, a discount-basis rate (Treasury bill file \"13 WEEKS BANK DISCOUNT\")",
      "Treasury bill file \"13 WEEKS COUPON EQUIVALENT\", a third published basis the register does not name",
    ],
    decision: "K-3M-CONVENTION",
    words:
      "F18 declares DGS2, a named 3M bill series and that series' quote conventions. DGS2 resolves to one identity; the 3M leg does not. The register's CH-F18 records DGS3MO (a constant-maturity yield) and DTB3 (a discount-basis rate) as candidates that are not convention-equivalent and leaves the requirement UNRESOLVED, so two competing identities for the same instrument are on record and the factor is not identified.",
  },
};

/**
 * Declared inputs whose identity the artefacts do establish, and what still blocks them once it is established.
 *
 * The build reads the evidence rather than trusting this table: the register must still declare the input, the
 * inventory must still list it for the factor, the identity artefact must still carry the mapping with its
 * `same_series` verdict, and the capture artefact must still carry the same publisher column with observations in
 * the window. Any of those drifting fails the build instead of leaving an identity published that no artefact
 * supports - the same rule DECLARED_INPUT_GAPS is held to.
 *
 * A resolved identity is not readiness. What each entry names under `readiness_blockers` is published beside the
 * identity, so the row cannot be read as finished from the green word alone.
 */
const RESOLVED_INPUT_IDENTITIES = {
  F20: {
    requirement: "CH-F20",
    declared_input: "DFII5",
    identity: {
      register_name: "DFII5",
      publisher: "U.S. Department of the Treasury",
      dataset: "Daily Treasury Par Real Yield Curve Rates",
      csv_type_parameter: "daily_treasury_real_yield_curve",
      column: "5 YR",
      board_equivalent: "H.15 RIFLGFCY05_XII_N.B (INSTRUMENT=TCMII, MATURITY=Y5)",
      redistributor: "FRED DFII5, the same Treasury series redistributed",
      units: "percent per annum",
      frequency: "business day",
      stored_series_key: "us_5y_real_yield",
      verdict: "same_series",
    },
    identity_evidence: [
      `${ASSIGNMENT}/acquisition/samples/us-real-yield-identity-20261208.json`,
      `${ASSIGNMENT}/acquisition/samples/us-real-yield-coverage-20261208.json`,
    ],
    capture_evidence: `${ASSIGNMENT}/acquisition/samples/us-front-end-capture-20261209.json`,
    capture_series_key: "treasury_real_5y_constant_maturity",
    readiness_blockers: [
      "the five-year shape is not in the book: CH-F20's disposition is OPEN, so whether the 5Y real yield is used at all is a coordinator decision and not an acquisition default",
      "the contract carries only treasury_real_yield_10y for this factor, so no dataset version packages a 5Y leg",
      "the stored position counts observations, not sessions: 498 stored dates against 521 requested sessions, and the 23 weekday closures inherit the prior print under the registered rule",
    ],
    words:
      "F20 declares DFII5, DFII10 and matched nominal legs. DFII10 is the series F4 already carries and must not be counted twice, so the five-year leg is the only possible addition - and its identity is established: DFII5 is the Treasury's par real yield curve at the 5-year constant maturity, in the same file as the 10-year leg, republished by the Board as H.15 RIFLGFCY05_XII_N.B (TCMII, Y5). The 2026-12-08 identity record found the two publishers agree to the cent on every common date, and the 2026-12-09 capture read the same Treasury column over the window. The identity is not the readiness question: whether the 5Y shape is used is still open, and no dataset version packages it.",
  },
};

/**
 * Factors whose choice is a model decision the inventory does not yet gate on.
 *
 * F18's convention has been an open model question since the register was written (Q-04, and K-3M-CONVENTION in
 * the 2026-12-08 Astra request), but the inventory's collection_progress does not carry it as a gating decision,
 * so the row would otherwise publish a blocker without the choice it is waiting for. The build refuses a factor
 * named here that does not also carry a published gap, so a decision cannot be attached to a settled row.
 */
const FACTOR_DECISIONS = {
  F18: "K-3M-CONVENTION",
};



/**
 * Model decisions that block a factor, published on the factor's own row.
 *
 * A route can answer while the instrument question stays open: D6 asked which Bundesbank 2.0-year
 * series is the German leg. It was answered by the owner on 2026-12-07, so the decision is published as
 * decided with its record and with what it does not settle; only a decision whose answer still changes
 * what may be collected keeps `open_model_decision` true.
 */
const MODEL_DECISIONS = {
  D6: {
    id: "D6",
    status: "decided",
    owner: ["astra", "model"],
    answered_by: "owner",
    decided_on: "2026-12-07",
    attributed_as: "OWNER_INSTRUCTION",
    question:
      "Which Bundesbank 2.0-year series is the German leg of the US-DE 2Y spread: the ZAR derived yield (annual coupon, par-type), the ZST Svensson zero-coupon spot, or a Schatz ISIN yield?",
    options: [
      "ZAR: yield derived from the term structure for a bond with annual coupon payments, 2.0 years residual maturity - par against DGS2's par, but annual coupon and model-derived",
      "ZST: Svensson zero-coupon spot at 2.0 years residual maturity - a different curve type from DGS2's par constant maturity",
      "a Schatz ISIN yield (BBSSY, security class A610) - an individual bond, not a constant maturity",
    ],
    recommendation: "ZAR",
    decision: "ZAR",
    decided_series: "BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A",
    decision_record: GERMAN_COLLECTION,
    convention_preserved:
      "annual-coupon, model-derived par-type yield, exactly as published: not converted, not re-based and not described as a perfect match for DGS2's semi-annual par constant maturity",
    why_it_matters:
      "the answer fixes which series is collected, so it decides the sign and size of every spread the factor publishes: on the 30 aligned sample dates the two candidate series differ by up to 1 bp in either direction and the difference is not a constant offset, so neither can be substituted for the other after the fact",
    does_not_settle: [
      "the publication clock: whether an observation dated D was available before 05:00 London on D is unverified, so the registered T-1 join is what the leg is measured with",
      "the storage, derived-reuse and redistribution terms, which keep the route short of source acceptance",
      "any spread value, sign, threshold or weight beyond the registered rule",
      "the contract and the central inventory, which still record the pre-decision identity",
    ],
  },
  D7: {
    id: "D7",
    status: "decided",
    owner: ["owner", "model"],
    answered_by: "owner",
    decided_on: "2026-12-24",
    attributed_as: "OWNER_INSTRUCTION",
    question:
      "Which gold instrument does F6 read: the LBMA Gold Price benchmark, or a separately specified CME gold contract?",
    options: [
      "the LBMA Gold Price PM USD auction, the benchmark the supplied contract's gold row names - a licensed benchmark whose redistribution terms are the open question",
      "a separately specified CME gold contract - a named contract, expiry and settlement the register would have to carry before anything could be collected",
      "the access-tested OANDA XAU/USD one-hour tape - not the benchmark, and the substitution the register's own F6 row excludes",
    ],
    recommendation: "defer until the model names which one it reads",
    decision: "the research-specified gold instrument: the LBMA Gold Price PM USD auction the supplied contract names, with no broker substitute",
    decided_instrument:
      "the LBMA Gold Price PM USD auction (the research-specified gold instrument); no separately specified CME contract was named",
    decision_record: OWNER_DECISIONS_20261224,
    decision_id: "OD-20261224-3",
    why_it_matters:
      "the answer fixes which series a gold leg would read, and it also closes the substitute question: the OANDA XAU/USD proxy approved for the H1 package under H1-A03 is not extended to F6, so a proxy row cannot stand in for the benchmark",
    does_not_settle: [
      "the LBMA/IBA licence and redistribution terms, which keep the route short of source acceptance: no gold value may be stored under this decision",
      "the seven gold absences filed by DQ-10, which stay absent rather than zero and are not filled by the decision",
      "the publication clock, which no licence answer would settle on its own",
      "any gold value, threshold, weight or rule, and any factor ready",
    ],
  },
  D8: {
    id: "D8",
    status: "decided",
    owner: ["owner", "model"],
    answered_by: "owner",
    decided_on: "2026-12-24",
    attributed_as: "OWNER_INSTRUCTION",
    question:
      "Which instrument is F10's equity leg: the Invesco QQQ fund's official data export, or the Nasdaq-100 index itself on a registered route?",
    options: [
      "QQQ official fund data export - the fund, not the index, on a route with no confirmed export",
      "the Nasdaq-100 index on a registered route with confirmed data rights",
      "the staged qqq_nq_proxy observations - a substitute the register excludes and 35 quarantined sessions",
    ],
    recommendation: "keep absent this cycle",
    decision: "the Nasdaq-100 index, subject to confirmed data rights",
    decided_instrument: "the Nasdaq-100 index, conditional on confirmed data rights",
    decision_record: OWNER_DECISIONS_20261224,
    decision_id: "OD-20261224-2",
    why_it_matters:
      "the answer names the index rather than the fund, so the leg is the Nasdaq-100 index and no QQQ fund series can be collected in its place; the owner's own condition is that the index is used subject to confirmed data rights",
    does_not_settle: [
      "any data right: no licence, entitlement or written permission for the Nasdaq-100 index is held or confirmed",
      "any route: no index route has answered, so the row stays NOT_COLLECTED|PERMISSION_UNVERIFIED",
      "the 35 quarantined qqq sessions and the stored qqq_nq_proxy observations, which stay excluded",
      "any F10 value, rule or ready state",
    ],
  },
  "K-3M-CONVENTION": {
    id: "K-3M-CONVENTION",
    status: "open",
    owner: ["model", "owner"],
    attributed_as: "MODEL_DECISION",
    question:
      "Which published series is F18's 3M leg: the 13-week bill on a bank-discount basis (FRED DTB3), the 13-week bill on a coupon-equivalent basis (no register name), or the 3-month par constant maturity (FRED DGS3MO)?",
    options: [
      "DGS3MO: the 3-month constant-maturity par yield, served by the Treasury par curve column \"3 Mo\" and republished by the Board as H.15 DGS3MO - the same basis and the same publication family as DGS2, and no conversion is needed to sit beside it",
      "DTB3: the 13-week bill, bank-discount basis, served by the Treasury bill file column \"13 WEEKS BANK DISCOUNT\" and republished as H.15 DTB3 - the only candidate that is literally a bill quotation, but a price-based rate on face value, not a rate of return",
      "the 13-week coupon-equivalent column of the same Treasury bill file: a bill return on an investment basis, with no Board counterpart and no publisher formula, so it cannot be registered as a source without inventing its definition",
    ],
    recommendation:
      "DGS3MO, read from the Treasury par curve's \"3 Mo\" column. CH-F18's own rule is that a spread is taken only after harmonisation, and the register defines no conversion; a constant maturity paired with DGS2 needs none, while the discount quotation would need a formula the register has not authorised. The register also names DGS3MO as a candidate, so choosing it stays inside the requirement. Naming the series is the owner's or model owner's act, not this feed's.",
    does_not_settle: [
      "the publication clock: the Treasury CSV carries values and the page states a quotation time, not a posting instant, so a session uses the newest print dated before it and says so",
      "whether the factor takes a spread at all, which is what would make the convention decisive rather than merely consistent",
      "any conversion between the two bill bases, which no artefact here performs",
    ],
    evidence: [
      "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-bill-3m-convention-20261208.json",
      "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-front-end-capture-20261209.json",
    ],
  },
};

/**
 * The next action on the rows the owner's 2026-12-24 approvals touched.
 *
 * A row that was waiting for the instrument its owner has now named cannot keep publishing "choose an
 * instrument" as its blocker. Each sentence below states the remaining step only, and quotes the approval it
 * rests on by its id in the owner-decisions record. Nothing here closes a gating decision that was only
 * touched: D2, D5 and D11 are still open, and an approved instrument is not an entitlement.
 */
const OWNER_NEXT_ACTIONS_20261224 = Object.freeze({
  F1:
    `Ask the publisher the no-cost licensing question authorised on 2026-12-24 (OD-20261224-4, ` +
    `${OWNER_DECISIONS_20261224}) for research and backtesting use only (OD-20261224-5); no enquiry has been sent, ` +
    `no right is held and no value is stored.`,
  F5:
    `Collect nothing yet: F5 reads the Federal Reserve Board's broad dollar index, labelled DTWEXBGS and never ` +
    `called DXY, as the owner approved on 2026-12-24 (OD-20261224-1, ${OWNER_DECISIONS_20261224}); D5 stays open ` +
    `for the storage and derived-reuse terms of the Board's H.10 series, and the T-1 join still stands because no ` +
    `stored session carries a verified publication instant.`,
  F6:
    `Ask the LBMA/IBA the no-cost licence question authorised on 2026-12-24 (OD-20261224-4, ` +
    `${OWNER_DECISIONS_20261224}): the instrument is decided as the LBMA Gold Price PM USD auction the supplied ` +
    `contract names, with no broker substitute (OD-20261224-3), and the seven gold absences stay absent until a ` +
    `right is held.`,
  F7:
    `The Phase 10 filing DQ-13 records that no free consensus archive covers the window; the no-cost enquiry ` +
    `authorised on 2026-12-24 (OD-20261224-4, ${OWNER_DECISIONS_20261224}) can ask a commercial publisher for ` +
    `terms, and which instrument the factor reads is still the owner's choice.`,
  F10:
    `Collect nothing: D8 is decided on the instrument only. F10's equity leg is the Nasdaq-100 index, subject to ` +
    `confirmed data rights (OD-20261224-2, ${OWNER_DECISIONS_20261224}); no right is confirmed, no index route has ` +
    `answered, and the row stays NOT_COLLECTED|PERMISSION_UNVERIFIED.`,
  F12:
    `D2 stays open: the owner retains the official ICE DXY cash index and declines broker substitutes ` +
    `(OD-20261224-3, ${OWNER_DECISIONS_20261224}) and authorises a no-cost enquiry into its terms (OD-20261224-4) ` +
    `for research and backtesting only (OD-20261224-5); no entitlement is held and the DXY sample question stays open.`,
  F22:
    `Ask the internal-use-only publisher the no-cost enquiry authorised on 2026-12-24 (OD-20261224-4, ` +
    `${OWNER_DECISIONS_20261224}) for research and backtesting only (OD-20261224-5); the terms are open, so nothing ` +
    `beyond the documented access is stored or reused.`,
  F25:
    `The Phase 10 filing DQ-13 records that no free positioning archive covers the window; the no-cost enquiry ` +
    `authorised on 2026-12-24 (OD-20261224-4, ${OWNER_DECISIONS_20261224}) can ask a commercial publisher for ` +
    `terms, and which instrument the factor reads is still the owner's choice.`,
});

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
    stage: "collecting",
    words:
      "The audit never probed a Treasury or direct-download endpoint, so the route has no access-test row. It was exercised anyway on 2026-12-08, when the nominal and real lanes read the publisher's own CSVs directly and the rows entered storage through the treasury importer rather than through FRED, whose storage right is still UNRESOLVED while US Treasury data is recorded as PUBLIC_GOVERNMENT_DATA.",
    collection: "partial",
    collectionWords:
      "Five yield keys now hold 498 stored dates each: us_5y_yield and us_5y_real_yield were introduced by that import, and us_10y_yield, us_2y_yield and us_10y_real_yield were topped up by 40 rows each only after 458 shared dates agreed with the stored FRED rows at the publishers' two-decimal resolution. Read back from storage rather than from the importer's report: manifest 1116 rows, 498 dates per key, no duplicate date, every captured date present, 0 value differences, and a re-run of the dry plan prints Nothing to write. That is storage; it is not a sealed dataset version and not an engine input. The bill leg and every other H.15 series on this route remain uncollected. The H.10 broad dollar package was captured on the same day and not stored: one undated full-history file serves 546 weekdays and 522 valued business days over the window, and because the Board publishes at 16:15 New York with past releases never revised, only 105 distinct observation dates are ever readable by a 05:00 London session, roughly one observation per week.",
    engineWords: "No dataset version packages these five keys, so a run has nothing from this route to load.",
    next: "Decide whether the five stored yield keys are sealed into a dataset version, and settle the three-month convention (K-3M-CONVENTION) before any bill series is collected.",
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
      "A bounded Cboe sample is committed and ten named closes reconcile to the stored series, so the stored VIXCLS values are the right numbers on the publisher's prints; the 16:15 New York closing print is a different stamp from the 05:00 London cutoff reading, which makes a close an alignment question rather than a copy. The publisher's terms permit internal retention. One matched sample is still not whole-history equivalence, and the change lookback stays a model decision.",
    collection: "partial",
    collectionWords:
      "1,031 stored VIXCLS observations, 472 of them inside the window: values are present on part of the period, and the change lookback stays a model decision.",
    engineWords: "No dataset version packages this series, so there is nothing for a run to load.",
    next: "Correct the stored session clock before any cutoff or as-of arithmetic uses it: the 725-row weekday list on file counts 27 US holidays as sessions and carries only 718 distinct publisher dates. Then decide the change lookback.",
  },
  {
    id: "S5",
    title: "Bundesbank two-year derived yield",
    provider: "Deutsche Bundesbank (BBSIS daily yield curve)",
    audit: "decision.status",
    audit_doc: "collection",
    evidence_file: GERMAN_COLLECTION,
    asserts: ["DECIDED_ZAR"],
    stage: "access_verified_clock_unverified",
    words:
      "The Bundesbank statistics API answered on 2026-12-07 and the owner answered D6 the same day: the ZAR 2.0-year derived yield (annual coupon) is the German leg, and its whole history came back in one response - 7,447 dated observations from 1997-08-07, two-decimal percent values, and the publisher's own title naming the annual-coupon convention. On 2026-12-08 the same endpoint served the requested window in full: 764 rows, 530 of the 546 weekdays (97.07 per cent) and no weekend, with the 16 missing weekdays listed as the publisher's own non-calculating days rather than gaps, and every warm-up weekday among them. The clock is what stays open: the API serves the current revision only, with no vintage archive and no per-observation publication instant, the file-level last-update stamp is unzoned and equals the capture date, so a same-date join would be look-ahead on the 505 sessions that carry their own-date print and the leg is joined at T-1 (smallest observed margin about 16 hours) with no row claiming a verified arrival.",
    collection: "collected",
    collectionWords: (context) => {
      const leg = context && context.germanLeg ? context.germanLeg : null;
      if (!leg || !leg.measured) {
        return "The stored German rows are not recorded in the evidence this build reads.";
      }
      const join = leg.join;
      return (
        `${count(leg.stored.rows)} German rows are stored under the key, ${count(leg.measured.current_rows)} of them current on ` +
        `${count(leg.stored.distinct_dates)} distinct dates, and they cover ${count(join.sessions_usable_within_five_business_days)} of ` +
        `${count(join.sessions)} requested session starts under the registered T-1 join ` +
        `(${count(leg.stored.inside_window)} prints inside the window plus ${count(leg.measured.in_warmup_2024_10_28_to_2024_12_01)} in the warm-up, ` +
        `${count(join.remaining_gaps)} sessions missing and ${count(join.sessions_expired_by_the_age_rule)} beyond the five-business-day ceiling). ` +
        `${count(leg.measured.superseded_rows)} January 2024 placeholder rows are kept and marked superseded, so no date carries two current readings.`
      );
    },
    engineWords: "The leg is staged privately for the engine's own de_2y module; no dataset version packages it and no run has loaded it.",
    next: "Astra answers F3-CLOCK: whether the registered T-1 join is sufficient availability evidence, or whether a per-release publication instant must be obtained before the leg may be read at the 05:00 London cutoff.",
  },
  {
    id: "S6",
    title: "OANDA XAU_USD (the proposed gold instrument)",
    provider: "OANDA v20 REST",
    audit: "oanda.verdict",
    asserts: ["ACCESS_ACTIVE", "IDENTITY_MISMATCH"],
    stage: "access_verified_identity_pending",
    words:
      "Historical access is verified: XAU_USD answers as a METAL instrument (precision 3, margin 0.05), daily, hourly and five-minute history all reach the window start, and the 05:00 Europe/London instant is observable. The instrument itself is not accepted - a broker METAL quote is not the LBMA/IBA auction and not an official index - so instrument acceptance is pending. The competing instrument was also named and tested on 2026-12-08: the LBMA gold benchmark is an administered two-auction price under IBA oversight while the CME gold contract is an exchange contract with its own expiry, tick, margin and settlement, so the contract specification is not evidence about the benchmark's publication, and the specification fields were left unread after the publisher's anti-scraping response. The licence is the wall: ICE's public terms condition retention and redistribution on written permission, so ten sampled sessions were filed as attempts with zero priced values rather than as values, and no licence request, account, trial or enquiry was opened. The owner decided the instrument question on 2026-12-24 (OD-20261224-3): the research-specified gold instrument, the LBMA Gold Price PM USD auction the contract names, with no broker substitute, so the broker METAL quote is declined and the licence is the remaining wall.",
    collection: "not_started",
    collectionWords: "Full collection has not started: no session of any dataset version carries a gold price, and the ten sampled LBMA sessions that were attempted carry no priced value.",
    engineWords: "Nothing is ready to export.",
    next: "Make the no-cost LBMA/IBA licence enquiry authorised on 2026-12-24 (OD-20261224-4) for research and backtesting only (OD-20261224-5); the instrument is decided as the benchmark (OD-20261224-3) and no value may be stored until its terms are held.",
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
    next: "Find a Nasdaq-100 index route whose data rights are confirmed: the owner named the index, not the QQQ fund, on 2026-12-24 (OD-20261224-2), no index route has answered, and QQQ fund data cannot be collected in its place.",
  },
  {
    id: "S7",
    title: "Official ICE US Dollar Index cash",
    provider: "ICE",
    audit: "stage_summary.not_started_no_entitlement",
    asserts: ["ICE DXY cash"],
    stage: "access_not_established",
    words:
      "Access is not established: no entitlement to the official ICE DXY cash index is held, a no-cost enquiry was authorised on 2026-12-24 (OD-20261224-4) and none has been sent, and the stored dollar measures are substitutes the register excludes.",
    collection: "not_started",
    collectionWords: "No session of the named index is stored.",
    engineWords: "Nothing is ready to export.",
    next: "Make the no-cost licensing enquiry the owner authorised on 2026-12-24 (OD-20261224-4) for research and backtesting only (OD-20261224-5); no entitlement is held and the sample question at D2 stays open.",
  },
  {
    id: "S8",
    title: "NY Fed ACM term premium",
    provider: "Federal Reserve Bank of New York",
    audit: null,
    stage: "access_verified_clock_unverified",
    words:
      "The model's own role for the term premium (K-ACM-ROLE) is still open. The published artifacts were read anyway, and they answer: 498 ACM observations sit inside 2024-12-02..2026-11-30 with 23 warm-up rows in 2024-10-28..2024-11-29, and a session is served by the most recent observation strictly earlier than the session date, never the same-date row, which had not been published at the 05:00 cutoff. The vintage clock is therefore inferred from the as-of rule rather than measured.",
    collection: "not_started",
    collectionWords: "No session of this route is stored: the reading is a bounded sample, not a collected series.",
    engineWords: "Nothing is ready to export.",
    next: "Settle the ACM role in the model, then decide whether the as-of reading is the published clock before anything is stored.",
  },
  {
    id: "S9",
    title: "ICE BofA US high yield OAS",
    provider: "ICE BofA indices (via FRED where published)",
    audit: null,
    stage: "access_not_established",
    words:
      "The identity is now checked and the route is not. The register's F22 candidate is FRED BAMLH0A0HYM2, the ICE BofA US High Yield Index Option-Adjusted Spread, named to the level the factor needs (rating universe, maturity band, weighting, percent unit, basis and exact title) on 2026-12-08. Four permitted GETs to fred.stlouisfed.org returned zero bytes to four different clients from this host while indices.ice.com answered 200 to the same host in the same minutes, so the failure is a route at this host, not an absence of the series: nothing establishes that the history cannot be obtained, only that this route did not deliver it. ICE's public terms describe the data as internal-use-only and condition database storage on prior written permission, so no storage right is held either.",
    collection: "not_started",
    collectionWords:
      "No session of this route is stored. Five held prints (2026-11-23..2026-11-27) are recorded as an unlicensed sample of five of the ten the assignment asked for, and no 2023, 2024 or 2025 observation exists in the checkout.",
    engineWords: "Nothing is ready to export.",
    next: "Astra answers F22-ROUTE: an alternative route for the same FRED identifier (a different host or an approved API with a key) or a licensed ICE end-of-day route, with the storage permission D5 decided by the owner either way.",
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
    words:
      "A text archive is reachable, and on 2026-12-08 it was catalogued rather than read: 300 catalogue rows across eight document types inside the window, each dated twice (the date the document is about, the publisher's publication date, and a release instant where one was read), with no machine-readable index on any fetched page - no RSS, Atom, JSON-LD, time datetime attribute or API path - so the human listing pages are the index. Two document pages only were fetched inside a 12-request budget, so exactly two rows carry a release instant quoted from their own page, and none of the 300 is a downloaded document body. The scoring rule that would turn any of it into a factor is still not frozen.",
    collection: "partial",
    collectionWords:
      "No numeric series and no document body is stored: what is committed is an index of 300 catalogued documents with two verified release instants, not 300 documents.",
    engineWords: "Nothing is ready to export.",
    next: "Read the bodies the factor would consume - the 17 in-window FOMC statements first, then one minutes page to close the 14:00 Eastern minutes clock - and freeze the reading rule before any of it can become a factor.",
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
  S1: ["F1", "F2", "F3", "F4", "F5", "F14", "F18", "F20", "F21", "F22"],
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
 *
 * `documents` holds each evidence document by name, so a route can name one bounded sample rather than the
 * provider audit when that sample is what recorded its access test. The field path is still asserted, so a
 * test cannot outlive the evidence that carries it.
 */
function accessOf(route, documents) {
  const document = documents[(route.audit_doc || "audit")];
  if (route.audit && !document) {
    throw new Error(`route ${route.id}: names evidence document ${JSON.stringify(route.audit_doc)} which was not read`);
  }
  const verdict = route.audit ? lookup(document, route.audit) : undefined;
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
  const test = ACCESS_TEST[route.id] || {
    tested: false,
    answered: false,
    requested_sample_returned: false,
    evidence: null,
  };
  if ((test.tested || test.answered) && !route.audit) {
    throw new Error(`route ${route.id}: an access test is claimed but the route names no audit field recording it`);
  }
  if (!NOT_ACCEPTED[route.id]) {
    throw new Error(`route ${route.id}: no reason is recorded for why the source is not accepted`);
  }
  return {
    checked: Boolean(route.audit),
    verdict: route.audit ? auditText(verdict) : "not checked",
    evidence: route.audit ? `${route.evidence_file || AUDIT}#${route.audit}` : null,
    // "Access tested" is a test, not an acceptance: these two are counted apart and never merged.
    tested: test.tested,
    answered: test.answered,
    requested_sample_returned: test.requested_sample_returned,
    test_evidence: test.evidence,
    source_accepted: false,
    source_words:
      "Not a source-accepted route: suitability and permissions are not both established - " +
      `${NOT_ACCEPTED[route.id]}.`,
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
  "access_verified_clock_unverified",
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

/**
 * The stored German leg, read from the measured collection record and kept beside the inventory's own read.
 *
 * One series key (`de_2y_yield`) holds two vendor symbols: a Bundesbank ZAR identifier and
 * `DE2Y_PLACEHOLDER`. The 2026-12-07 collection record measured the table after the import and the recorded
 * supersession, and it publishes rows, current rows, distinct dates, duplicated dates and the count inside the
 * window; the inventory's earlier read (2,134 rows, ending 2026-04-30) is carried beside it rather than
 * overwritten, because its generator is not in this repository.
 */
function germanLegOf(inventory, record) {
  const factor = ((inventory && inventory.factors) || []).find((entry) => entry.code === "F3") || {};
  const link = (factor.linked_series || []).find((entry) => entry.series_key === "de_2y_yield") || null;
  if (!link) return null;
  const earlier = link.stored || {};
  const measured = record && record.leg_position ? record.leg_position : null;
  const requestedSessions = record && record.coverage && record.coverage.requested ? record.coverage.requested.session_starts : undefined;
  const join = Object.assign(
    { sessions: requestedSessions },
    (record && record.coverage && record.coverage.session_join) || {}
  );
  return {
    series_key: link.series_key,
    relationship: link.relationship,
    note: measured ? measured.note : link.note || null,
    stored: measured
      ? {
          rows: measured.rows_under_the_key,
          distinct_dates: measured.distinct_dates,
          duplicate_dates: measured.dates_with_a_superseded_placeholder_beside_the_reading,
          first: measured.first,
          last: measured.last,
          inside_window: measured.inside_window_2024_12_02_to_2026_11_30,
        }
      : earlier,
    measured,
    join,
    earlier_inventory_read: earlier,
    stored_source: measured
      ? `measured from historical_macro_series on ${String(measured.read_at_utc).slice(0, 10)} and published in ${GERMAN_COLLECTION}; the inventory's earlier read (${count(earlier.rows || 0)} rows, ending ${earlier.last || "unknown"}) is kept beside it`
      : "the inventory's own linked-series record",
  };
}

function factorRows(inventory, progress, routesById, requested, packaged, germanLeg, germanRecord, register) {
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
    // A factor's legs are its linked series, not its routes: each one carries what is stored for it, whether
    // the sealed dataset packages it, and the inventory's own note about how clean that series is. The German
    // leg's numbers come from the 2026-12-07 collection record, which measured the table after the import.
    const legs = (factor.linked_series || []).map((link) => {
      const supersedes = germanLeg && link.series_key === germanLeg.series_key;
      return {
        series_key: link.series_key,
        relationship: link.relationship || (supersedes ? germanLeg.relationship : null) || null,
        stored: supersedes ? germanLeg.stored : link.stored || null,
        stored_source: supersedes ? germanLeg.stored_source : "the inventory's own linked-series record",
        packaged: packaged.carried.indexOf(link.series_key) !== -1,
        note: supersedes ? germanLeg.note : link.note || null,
      };
    });
    // The decided identity replaces the inventory's pre-decision label on the factor's own row; the inventory
    // itself is not rewritten, so the substitution is named rather than hidden.
    const requiredInput = (factor.required_variables || []).slice();
    let requiredInputSubstitution = null;
    if (germanLeg && germanLeg.measured) {
      const index = requiredInput.findIndex((entry) => /unresolved instrument/i.test(entry));
      if (index !== -1) {
        requiredInputSubstitution = {
          replaced: requiredInput[index],
          with:
            "German 2Y series: Bundesbank BBSIS ZAR 2.0-year derived yield, annual coupon (decided by D6 on 2026-12-07)",
          why:
            "the inventory records the label from before the decision; the decided identity and its record are the current evidence, and the inventory is left unrewritten because its generator is not in this repository",
        };
        requiredInput[index] = requiredInputSubstitution.with;
      }
    }
    // A factor blocked by a named model decision carries that decision, with its owner and its options, so
    // the choice is visible where the collection stops rather than in a separate sheet.
    const decisionIds = (factor.gating_decisions || []).filter((id) => MODEL_DECISIONS[id]);
    const decision = decisionIds.length ? Object.assign({}, MODEL_DECISIONS[decisionIds[0]]) : null;
    const decisionOpen = decision ? decision.status === "open" : false;
    // The German leg is the one series this feed publishes a duplicate reconciliation for: it is named in
    // the legs above from the inventory, so the route's own count and the factor's legs cannot disagree.
    if (decision && germanLeg && seriesList.indexOf(germanLeg.series_key) !== -1) {
      decision.subject_leg = germanLeg;
    }
    // Where a factor stops on a named decision about one leg, the row must say what each leg's route answered:
    // otherwise the worst route's sentence reads as if nothing on the factor had been tested.
    const legWords =
      decision && bound.length > 1
        ? " The factor's legs are not in the same state: " +
          bound.map((entry) => `${entry.id} ${entry.provider} reads "${entry.access.stage.word}"`).join("; ") +
          "."
        : "";
    // The candidate comes from the route that carries the factor: the worst-access route decides the row, so
    // the words about what is in hand have to come from that same route and not from a better-scoring sibling.
    // A factor whose declared label is not the route's instrument overrides it, so a substitute is never named
    // as if it were the thing the factor asks for.
    const candidate = FACTOR_INVESTIGATION[factor.code] || (carrier ? INVESTIGATION[carrier.id] || null : null);
    // One sentence, used twice: as the row's next action and as the blocker printed under an amber source word.
    let nextAction = decision
      ? decisionOpen
        ? `Open model decision ${decision.id} (${decision.owner.join(" and ")}): ${decision.question} Recommendation: ${decision.recommendation}. The inventory's own blocking action stays recorded: ${recorded.blocking_action || "none"}`
        : germanRecord && germanRecord.next_blocker
          ? `${germanRecord.next_blocker.question_for === "astra" ? "Astra answers" : "The owner answers"} ${germanRecord.next_blocker.id}: ${germanRecord.next_blocker.question}` +
            " The source decision is recorded, so this is no longer a question about which series to collect." +
            (recorded.blocking_action ? ` The inventory's own recorded action stays beside it: ${recorded.blocking_action}` : "")
          : recorded.blocking_action || `Model decision ${decision.id} is recorded; no next action is recorded.`
      : recorded.blocking_action || "No action is recorded for this factor.";
    // The owner's approvals of 2026-12-24 moved eight rows' next step on: the row publishes the step that is
    // still open, with the approval it rests on, instead of the instrument question that has been answered.
    if (OWNER_NEXT_ACTIONS_20261224[factor.code]) nextAction = OWNER_NEXT_ACTIONS_20261224[factor.code];
    // A declared input with no identity on record, published on the row that declares it. The table above is
    // asserted against the register and the inventory here, so the row cannot keep naming a missing input after
    // the record has stopped saying it is missing.
    const gapRecord = DECLARED_INPUT_GAPS[factor.code] || null;
    const boundDecisionId = FACTOR_DECISIONS[factor.code] || null;
    if (boundDecisionId && !gapRecord) {
      throw new Error(
        `${factor.code} is named in FACTOR_DECISIONS but publishes no identity gap; ` +
          "a model decision is attached to a row that is still waiting on one"
      );
    }
    const gapDecision = gapRecord && gapRecord.decision ? MODEL_DECISIONS[gapRecord.decision] : null;
    if (gapRecord && gapRecord.decision && !gapDecision) {
      throw new Error(`${factor.code}: ${gapRecord.decision} is not a model decision this feed carries`);
    }
    let identityGap = null;
    if (gapRecord) {
      const requirement = ((register && register.requirements) || []).find(
        (entry) => entry.id === gapRecord.requirement
      );
      if (!requirement) {
        throw new Error(`${factor.code} names ${gapRecord.requirement}, which the register does not carry`);
      }
      if ((requirement.fields || []).indexOf(gapRecord.declared_input) === -1) {
        throw new Error(
          `${factor.code}: ${gapRecord.requirement} no longer declares "${gapRecord.declared_input}" ` +
            `(it declares ${JSON.stringify(requirement.fields || [])}); re-read the requirement before publishing a gap`
        );
      }
      if (requirement.status !== gapRecord.requirement_status) {
        throw new Error(
          `${factor.code}: ${gapRecord.requirement} reads ${requirement.status}, not ${gapRecord.requirement_status}; ` +
            "an identity question that has been answered changes the row's word"
        );
      }
      if ((factor.required_variables || []).indexOf(gapRecord.declared_input) === -1) {
        throw new Error(
          `${factor.code}: the inventory no longer lists "${gapRecord.declared_input}" among this factor's variables`
        );
      }
      identityGap = {
        requirement: gapRecord.requirement,
        requirement_status: gapRecord.requirement_status,
        declared_input: gapRecord.declared_input,
        state: gapRecord.state,
        identities_on_record: gapRecord.identities_on_record.slice(),
        words: gapRecord.words,
        recorded_blocking_action: recorded.blocking_action || null,
        owner: (recorded.next_step_owner || ["data-gatherer"]).slice(),
        // The choice the row is waiting on, with its options and one recommendation. It is published here rather
        // than applied, because which series the leg is belongs to the model owner, not to the collection feed.
        decision: gapDecision
          ? {
              id: gapDecision.id,
              status: gapDecision.status,
              owner: gapDecision.owner.slice(),
              question: gapDecision.question,
              options: gapDecision.options.slice(),
              recommendation: gapDecision.recommendation,
              does_not_settle: gapDecision.does_not_settle.slice(),
              evidence: gapDecision.evidence.slice(),
            }
          : null,
        // One sentence, so the row's next action and the gap's blocking action are the same instruction. The
        // owners are joined the way the feed's other sentences join them: the inventory names a list, not a role.
        next_action:
          `${recorded.blocking_action || "No action is recorded for this factor."} Naming the provider and the ` +
          `series for what ${gapRecord.requirement} calls "${gapRecord.declared_input}" is what closes this row, ` +
          `and the inventory names ${(recorded.next_step_owner || ["data-gatherer"]).join(" and ")} for the next step.` +
          (gapDecision
            ? ` The choice itself is model decision ${gapDecision.id}; this feed recommends ${gapDecision.recommendation}`
            : ""),
        evidence:
          `${INVENTORY}#collection_progress.factors.${factor.code}.blocking_action and ` +
          `${REGISTER}#requirements.${gapRecord.requirement}.fields`,
      };
    }
    // A declared input whose identity the artefacts do establish. The evidence is read here rather than restated,
    // so a published identity cannot outlive the record that supports it.
    const resolvedRecord = RESOLVED_INPUT_IDENTITIES[factor.code] || null;
    let identityEstablished = null;
    if (resolvedRecord) {
      const requirement = ((register && register.requirements) || []).find(
        (entry) => entry.id === resolvedRecord.requirement
      );
      if (!requirement) {
        throw new Error(`${factor.code} names ${resolvedRecord.requirement}, which the register does not carry`);
      }
      if ((requirement.fields || []).indexOf(resolvedRecord.declared_input) === -1) {
        throw new Error(
          `${factor.code}: ${resolvedRecord.requirement} no longer declares "${resolvedRecord.declared_input}"; ` +
            "re-read the requirement before publishing the identity it was resolved to"
        );
      }
      if ((factor.required_variables || []).indexOf(resolvedRecord.declared_input) === -1) {
        throw new Error(
          `${factor.code}: the inventory no longer lists "${resolvedRecord.declared_input}" among this factor's variables`
        );
      }
      const identityArtefact = readJson(resolvedRecord.identity_evidence[0]);
      const leg = (identityArtefact.legs || []).find(
        (entry) => entry.register_name === resolvedRecord.identity.register_name
      );
      if (!leg) {
        throw new Error(`${resolvedRecord.identity_evidence[0]} carries no ${resolvedRecord.identity.register_name} leg`);
      }
      const verdict = leg.identity ? leg.identity.verdict : null;
      const mapping = ((leg.identity || {}).mapping || [])[0] || null;
      if (verdict !== resolvedRecord.identity.verdict) {
        throw new Error(
          `${resolvedRecord.identity_evidence[0]} records ${resolvedRecord.identity.register_name} as ${verdict}, ` +
            `not ${resolvedRecord.identity.verdict}`
        );
      }
      if (!mapping || !mapping.home_treasury_gov || mapping.home_treasury_gov.column !== resolvedRecord.identity.column) {
        throw new Error(
          `${resolvedRecord.identity_evidence[0]} no longer maps ${resolvedRecord.identity.register_name} to the ` +
            `Treasury column ${resolvedRecord.identity.column}`
        );
      }
      const capture = readJson(resolvedRecord.capture_evidence);
      const captureSeries = (capture.series || []).find(
        (entry) => entry.series_key === resolvedRecord.capture_series_key
      );
      if (!captureSeries) {
        throw new Error(`${resolvedRecord.capture_evidence} carries no ${resolvedRecord.capture_series_key}`);
      }
      if (captureSeries.published_column !== resolvedRecord.identity.column) {
        throw new Error(
          `${resolvedRecord.capture_evidence} reads column ${captureSeries.published_column}, not ` +
            `${resolvedRecord.identity.column}`
        );
      }
      if (!captureSeries.coverage || !(captureSeries.coverage.observations_in_window > 0)) {
        throw new Error(`${resolvedRecord.capture_evidence} carries no in-window observations for the 5Y column`);
      }
      identityEstablished = {
        requirement: resolvedRecord.requirement,
        requirement_status: requirement.status,
        declared_input: resolvedRecord.declared_input,
        identity: Object.assign({}, resolvedRecord.identity),
        words: resolvedRecord.words,
        evidence: resolvedRecord.identity_evidence.concat([resolvedRecord.capture_evidence]),
        captured_observations_in_window: captureSeries.coverage.observations_in_window,
        session_dates_served: captureSeries.session_join ? captureSeries.session_join.sessions : null,
        readiness_blockers: resolvedRecord.readiness_blockers.slice(),
        owner: (recorded.next_step_owner || ["data-gatherer"]).slice(),
        settled:
          "the identity is established by the artefacts named here; what remains is the readiness blocker beside it, " +
          "which is not an identity question",
      };
      if (!requiredInputSubstitution) {
        requiredInputSubstitution = {
          replaced: `${resolvedRecord.declared_input} (bare label, no series identity on record)`,
          with:
            `${resolvedRecord.identity.register_name} = ${resolvedRecord.identity.dataset} ` +
            `"${resolvedRecord.identity.column}" = ${resolvedRecord.identity.board_equivalent}`,
          why:
            `${resolvedRecord.identity_evidence[0]} records the two publishers as ${resolvedRecord.identity.verdict}, ` +
            "and the 2026-12-09 capture re-read the same publisher column; the readiness blocker stays separate",
        };
      }
      // The inventory's blocking action asks for the identity to be resolved; that is done, so the row's next
      // action has to state what is left instead of repeating a question the artefacts have answered.
      nextAction =
        `The five-year series identity is resolved: ${resolvedRecord.identity.register_name} is the Treasury ` +
        `${resolvedRecord.identity.dataset} column "${resolvedRecord.identity.column}", republished by the Board as ` +
        `${resolvedRecord.identity.board_equivalent}. What stays open is readiness, not identity: ` +
        resolvedRecord.readiness_blockers.join("; ") + ".";
    }
    // The row's decision block: the inventory's gating decision where it names one, otherwise the choice the
    // row's own identity gap is waiting on. One row, one decision, so a reader cannot be told two different things.
    const publishedDecision = decision || (identityGap && identityGap.decision ? identityGap.decision : null);
    return {
      code: factor.code,
      name: factor.name,
      required_input: requiredInput,


      required_input_source: requiredInputSubstitution,
      // The declared input that has no identity on record, named beside the legs the factor does carry. Null
      // when every input the requirement declares resolves to one identity, which is the ordinary case.
      identity_gap: identityGap,
      // A declared input whose identity the artefacts do establish, with the readiness blockers that survive it.
      // Null when no declared input was ever unresolved, which is the ordinary case.
      identity_established: identityEstablished,
      // Whether a specific candidate identity is in hand, and what touches it. The blocker is the row's own
      // next action rather than a second sentence, so the amber word and the reason under it cannot disagree.
      investigation: {
        state: candidate ? candidate.state : "none",
        candidate: candidate ? candidate.candidate : null,
        evidence: candidate ? candidate.evidence : null,
        routes: routeIds.filter((id) => INVESTIGATION[id]).slice(),
        blocker: candidate ? nextAction : null,
      },
      declared_source: {
        label: carrier ? carrier.provider : "no route named",
        routes: routeIds,
        confirmed: Boolean(carrier && carrier.access.rag === "green"),
      },
      access: carrier
        ? Object.assign({}, carrier.access.stage, { words: (carrier.access.stage.words || "") + legWords })
        : stage("not_started", "No source route is named for this factor."),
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
      legs,
      decision: publishedDecision,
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
      next_action: nextAction,
      open_model_decision: publishedDecision
        ? publishedDecision.status === "open"
        : recorded.model_decision_open === true || factor.model_decision_open === true,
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
  const tested = routes.filter((route) => route.access.tested);
  const answered = routes.filter((route) => route.access.answered);
  return {
    routes: {
      total: routes.length,
      // What answered, what was accepted, and what a sealed dataset stores are three different counts.
      access_tested: tested.length,
      access_tested_ids: tested.map((route) => route.id),
      access_tested_products: [...new Set(tested.map((route) => route.provider))],
      answered_not_the_requested_sample: routes.filter(
        (route) => route.access.answered && !route.access.requested_sample_returned
      ).length,
      no_access_test_recorded: routes.filter((route) => !route.access.answered).length,
      source_accepted: routes.filter((route) => route.access.source_accepted).length,
      source_accepted_ids: routes.filter((route) => route.access.source_accepted).map((route) => route.id),
      carries_a_sealed_dataset: SEALED_DATASET_ROUTES.length,
      carries_a_sealed_dataset_ids: SEALED_DATASET_ROUTES.slice(),
      checking_or_partial: routes.filter((route) => route.access.stage.rag === "amber").length,
      rejected_or_unresolved: routes.filter((route) => route.access.stage.rag === "red").length,
      note:
        "a count of source routes: not a count of factors and not a count of requirements. 'Access tested' means " +
        "the endpoint returned the requested sample. 'Source accepted' means suitability and permissions are both " +
        "established, and no route reaches that yet. 'Carries a sealed dataset' counts the routes whose series a " +
        "sealed dataset version stores, which is not the same as a tested route",
    },
    factors: {
      total: rows.length,
      with_any_stored_series: rows.filter((row) => row.collection.stored_observations > 0 || row.collection.packaged_sessions !== null).length,
      with_packaged_component: rows.filter((row) => row.collection.packaged_sessions !== null).length,
      // A factor that declares an input no artefact identifies. It is counted here because the page's green
      // word is about identity, and a packaged component or a stored value elsewhere on the row does not settle it.
      with_an_identity_gap: rows.filter((row) => row.identity_gap).length,
      identity_gap_codes: rows.filter((row) => row.identity_gap).map((row) => row.code),
      // A declared input that used to have no identity on record and now has one, published with the readiness
      // blocker that survives it. The two counts answer different questions and are never netted off each other.
      with_a_resolved_identity: rows.filter((row) => row.identity_established).length,
      resolved_identity_codes: rows.filter((row) => row.identity_established).map((row) => row.code),
      collected: 0,
      ready: 0,
      note: "one component is packaged for a handful of factors; no factor is collected and none is ready, because a packaged component is not a satisfied factor. One factor also declares an input that no artefact resolves to one identity, and it is named apart rather than counted as identified; one further factor's gap has been resolved to an exact series, and its readiness blocker is published beside the identity rather than folded into the green word",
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
  const v3seal = readJson(V3_SEAL);
  const german = readJson(GERMAN_SAMPLE);
  const germanRecord = readJson(GERMAN_COLLECTION);
  const selected = handoff.selected_backtest;
  const documents = { audit, german, collection: germanRecord };
  // The German leg's stored position is the 2026-12-07 collection record's own measurement, taken from the
  // table after the import and the recorded supersession. The inventory's earlier read is carried beside it.
  const germanLeg = germanLegOf(inventory, germanRecord);

  const routes = ROUTES.map((route) => {
    const access = accessOf(route, documents);
    const registered = ((research.routes || []).find((entry) => entry.id === route.id)) || null;
    const collectionWords =
      typeof route.collectionWords === "function" ? route.collectionWords({ germanLeg }) : route.collectionWords;
    return {
      id: route.id,
      title: route.title,
      provider: route.provider,
      factors: ROUTE_FACTORS[route.id] || [],
      requirements: registered && Array.isArray(registered.requirements) ? registered.requirements : [],
      access,
      research_stage: registered ? registered.stage : null,
      collection: { state: route.collection, words: collectionWords },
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
  }, germanLeg, germanRecord, register);
  const summary = summaryOf(rows, routes, register);
  // An approval's next action only exists for a row that is published: a factor code that names no row would
  // drop the owner's answer silently, so the build refuses it.
  Object.keys(OWNER_NEXT_ACTIONS_20261224).forEach((code) => {
    if (!rows.some((row) => row.code === code)) {
      throw new Error(`${code} is named in OWNER_NEXT_ACTIONS_20261224 but the feed publishes no such factor`);
    }
  });
  summary.sessions.stored = sessions.length;
  return { audit, register, selected, routes, rows, summary, sessions, current, carried, clockVerified, dataset, stages, panel, seal, v3seal, component: statusExport.component || null };
}

function build() {
  const parts = collect();
  const { audit, register, selected, routes, rows, summary, sessions, dataset, stages, panel, seal, v3seal, component, current, carried, clockVerified } = parts;
  // The sealed component is what SEALED_DATASET_ROUTES rests on. Read it rather than remember it.
  if (!component || component.id !== SEALED_DATASET_COMPONENT) {
    throw new Error(
      `dataset version ${dataset.version} packages ${JSON.stringify(component && component.id)}, not ${SEALED_DATASET_COMPONENT}; ` +
        "the route that carries a sealed dataset has to be re-read before it is named"
    );
  }
  const panelDatasetVersion = panel.identity && panel.identity.dataset ? panel.identity.dataset.version : null;
  const ownerRecord = readJson(OWNER_DECISIONS_20261224);
  const phase10 = readJson(PHASE_10_SEAL_RECORD).acceptance;
  const panelPackaged = panel.progress && panel.progress.have ? panel.progress.have.sessions_packaged : null;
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
        panel_status: {
          dataset_version: panelDatasetVersion,
          sessions_packaged: panelPackaged,
          artefact: PANEL_STATUS,
          reading: "historical",
          note:
            "the panel's own gatherer status still publishes its earlier dataset version 3 read. It is kept as " +
            "historical evidence and is superseded by this sealed version 6: no current-status line reports six " +
            "stored sessions",
        },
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
          dataset_version: panelDatasetVersion,
          sessions_packaged: panelPackaged,
          reading: "earlier",
          note:
            "the panel's own input path selected dataset version 3 in its last recorded read. That is not a run of " +
            "this model, and it is not the current storage position",
        },
      },
    },
    // The current storage position and the earlier one it supersedes, side by side and never summed. Version 3
    // is kept because it is what the panel's own status and input path still cite; it is labelled, not deleted.
    dataset: {
      current: {
        version: dataset.version,
        packages: dataset.package_count,
        requested: selected.window.session_starts,
        sealed_at_utc: dataset.sealed_at_utc,
        seal_file: dataset.seal_file,
        seal_id: seal.seal_id,
        identity_sha256: dataset.identity_sha256,
        manifest_sha256: dataset.manifest_sha256,
        clock_verified: clockVerified,
        reading: "current",
      },
      history: [
        {
          version: Number(v3seal.dataset_version),
          packages: v3seal.storage.packages,
          requested: selected.window.session_starts,
          sealed_on: v3seal.storage.read_at_utc,
          seal_file: V3_SEAL,
          status_artefact: PANEL_STATUS,
          reading: "historical",
          superseded_by: dataset.version,
          what_it_records:
            `dataset version ${v3seal.dataset_version} held ${v3seal.storage.packages} DGS2 packages of ` +
            `${selected.window.session_starts} requested sessions. The panel's own status still publishes that read`,
          rule: "kept as the record of what version 3 held; never quoted as the current storage position",
        },
      ],
      rule:
        "the current position is quoted by version number and seal, and an earlier version is quoted beside it as " +
        "historical evidence. No surface may report an earlier package count as the current one",
    },
    // The four words this feed uses, each with its own test. They are not interchangeable and are never added up.
    vocabulary: {
      access_tested: {
        means: "the endpoint returned the requested sample",
        does_not_mean: "a licence, a storage right, a redistribution right or an accepted source",
      },
      source_accepted: {
        means: "the source's suitability for the named instrument and its permissions are both established",
        does_not_mean: "that anything was collected",
      },
      collected: {
        means: "every declared input of a factor is present and packaged on every requested session",
        does_not_mean: "that the engine has read it, or that a morning is ready",
      },
      engine_ready: {
        means: "the selected model's engine has loaded the export and recorded a run that consumed it",
        does_not_mean: "that the model has an edge, or that any backtest result exists",
      },
      // The two states between "nobody has a candidate" and "an identity is accepted". A factor can be under
      // active investigation without being identified, and neither word may be rounded up into the other.
      investigated_candidate: {
        means:
          "a specific candidate identity is in hand for the factor's own route: evidenced where a returned sample, " +
          "a reconciled print, a stored observation or a committed capture touches it, named where only the " +
          "register or the research record names it",
        does_not_mean:
          "that the identity is accepted, that the terms allow storage, that the instrument was chosen, or that any " +
          "value of the factor was collected",
        states: ["evidenced_candidate", "named_candidate"],
      },
      // What the page's green word stands on, restated here because one factor still does not meet it.
      declared_input_identified: {
        means:
          "every input the factor's requirement declares resolves to one exact provider and series identity in a " +
          "published artefact, and no competing identity for the same instrument is on record",
        does_not_mean:
          "that a value was collected, that the terms allow storage, that a route answered, or that anything was read by an engine",
        gaps_published: rows.filter((row) => row.identity_gap).map((row) => row.code),
        resolutions_published: rows.filter((row) => row.identity_established).map((row) => row.code),
      },
      rule: "each word has one meaning, a count names its denominator, and no two counts are added together",
    },
    // What the page's own status artefact records, and how the page must label it now that a later seal exists.
    reconciliation: {
      current_position: `dataset version ${dataset.version}: ${sessions.length} of ${selected.window.session_starts} requested sessions stored and sealed`,
      earlier_positions: [
        {
          version: Number(v3seal.dataset_version),
          sessions: v3seal.storage.packages,
          artefact: PANEL_STATUS,
          label: "historical evidence, superseded by dataset version " + dataset.version,
        },
      ],
      rule:
        "a surface that reads the panel's own status must label it as the earlier read. The current storage " +
        "position is the sealed version " + dataset.version,
      not_left_standing:
        "a current-status sentence that only six sessions are stored: that was dataset version 3, and it is " +
        "preserved as history rather than published as the present state",
    },
    routes,
    // The Phase 10 filings the owner accepted into dataset version 10, one row each: a filing is evidence
    // accepted into a dataset, not a factor reaching ready.
    phase_10: {
      accepted_on: phase10.accepted_on,
      gate: phase10.gate,
      dataset_version: 10,
      seal_record: PHASE_10_SEAL_RECORD,
      closed_tasks: phase10.closed_tasks.slice(),
      filings: phase10.filings.map((filing) => ({
        task_id: filing.task_id,
        lane: filing.lane,
        factors: filing.factors.slice(),
        submission_id: filing.submission_id,
        decision: filing.decision,
        carries_bundle_bytes: filing.carries_bundle_bytes,
      })),
      open_after_acceptance: phase10.open_after_acceptance,
    },
    // The five owner approvals of 2026-12-24, cited by id from their own committed record. They move no factor
    // row: no right is confirmed, no source is accepted and no value is collected under any of them.
    owner_decisions: {
      record: OWNER_DECISIONS_20261224,
      recorded_on: ownerRecord.recorded_on,
      approvals: ownerRecord.decisions.map((entry) => ({
        id: entry.id,
        verbatim: entry.verbatim,
        factors: entry.factors.slice(),
        gating_decisions: entry.gating_decisions.slice(),
      })),
      gating_decisions_decided: ownerRecord.gating_effect.decided.map((entry) => ({
        id: entry.id,
        by: entry.by,
        answer: entry.answer,
        still_open: entry.still_open.slice(),
      })),
      gating_decisions_still_open: ownerRecord.gating_effect.still_open.slice(),
      effect_on_this_feed:
        "no factor row changes state: an approved instrument is not a data right, a no-cost enquiry authorisation is not a purchase, and research scope grants nothing; the approvals attach to the rows that were waiting on the instrument question (F5, F6, F10, F12) and on the enquiry (F1, F22)",
    },
    factors: rows,
    summary,
    not_claimed: [
      "a licence, storage right or redistribution right for any route tested",
      "collection approval for any factor, and no purchase, subscription or provider enquiry: the no-cost enquiries authorised on 2026-12-24 (OD-20261224-4) have not been sent",
      "that a stored value was knowable at 05:00 London, or that a stored value is a ready morning",
      "that the engine has loaded the export, or that any model call can be generated",
      "that one collected component satisfies a factor or a requirement",
      "that an instrument approved on 2026-12-24 is a confirmed data right, or that any gating decision other than D7 and D8 is decided",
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
