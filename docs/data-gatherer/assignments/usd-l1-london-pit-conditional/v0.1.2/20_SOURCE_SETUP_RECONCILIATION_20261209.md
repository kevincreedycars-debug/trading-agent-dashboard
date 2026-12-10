# Source setup reconciliation — the rows without an established identity

Written 2026-12-09 by the data-gatherer lane. Research only: this note buys nothing, authorises no source and
records no source approval.

## 0. What moved, and what did not

| Reading | Identified | In progress | Not identified | Without an established identity | All rows |
| --- | --- | --- | --- | --- | --- |
| Before this session (published feed) | 6 | 13 | 6 | 19 | 25 |
| After this session (local feed) | 7 | 13 | 5 | 18 | 25 |

- **Identity resolved, no new value stored:** F20's `DFII5` is the Treasury's par real yield curve at the 5-year
  constant maturity, republished by the Board as H.15 `RIFLGFCY05_XII_N.B` (TCMII, Y5). The 2026-12-08 identity
  artefact already recorded the two publishers as `same_series` with zero disagreements; this session read that
  artefact rather than re-deciding it, re-read the publisher column, and published the identity on the row.
- **Newly collected, evidence-only:** nine bounded GETs against the Treasury's three public-domain CSV collections
  captured the four published columns F18 and F20 declare, over the whole window. No warehouse row was written:
  the importer needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and neither is in this shell's environment.
  The raw bytes are staged and hashed; an import-ready file is staged beside them.
- **Still a decision, not a source problem:** F18's 3M leg. Both published bases, and the coupon-equivalent column
  between them, are in hand unconverted, so the choice (K-3M-CONVENTION) can be made without another request. The
  feed publishes the choice, its three options and one recommendation; it does not apply it.
- **Display/derived only:** `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` regenerated. The F20 row
  carries `identity_established` and a `required_input_source` naming the series; the F18 row carries the decision
  block. No browser asset changed its behaviour.

## 1. The nineteen rows, one line each

Class is one of: **unknown source** (no publisher/series named), **access** (named, entitlement or licence
missing), **timing** (reachable, publication clock or vintage missing), **collection** (reachable, not collected),
**integration** (collected, not stored, packaged or joined), **model** (the model's own definition is open). A row
can carry two; the first is the binding one.

| Factor | Exact required input | Selected source | Work completed | Remaining blocker | Responsible owner |
| --- | --- | --- | --- | --- | --- |
| F3 | DGS2 + German 2Y series + both legs' observation times | Bundesbank BBSIS `D.I.ZAR...R02XX` (D6, decided 2026-12-07) | Full window captured: 764 rows, 530 of 546 weekdays, the 16 publisher non-calculating days listed; US leg sealed in dataset v6 | **[timing]** no per-observation publication instant, so the T-1 join's Europe/Berlin assumption is unmeasured. **[integration]** 21 duplicate dates and `DE2Y_PLACEHOLDER` rows still to reconcile at import without deleting originals | data-gatherer, model |
| F6 | LBMA Gold Price (or a named CME contract), trading hours, roll/adjustment | OANDA `XAU_USD` for access; LBMA/IBA auction for the instrument | Access verified on the exact instrument with history to the window start; ten LBMA sessions attempted and filed as attempts with zero priced values | **[access]** no IBA licence, so no priced LBMA history may be stored. **[model]** D7 instrument choice (auction vs exchange contract) is open, and a broker METAL quote may not carry the benchmark's name | owner, data-gatherer |
| F7 | Pre-release consensus and its as-of time, first actual, prior value, event/component/unit/period, standardisation | RapidAPI economic calendar (S10/S11); official BLS/BEA schedules | Event rows answer with consensus, actual and revised values back to the window start; a dated capture holds 605 schedule rows | **[timing]** no consensus-as-of field, no publication clock (`lastUpdated` is a row-edit stamp), no schedule vintage. **[model]** owner Q3: licensed archive or scheduled-actuals-only | owner, model |
| F8 | Official statements/projections/minutes/speeches, release timestamps, prior comparator, extractor id/version, expectation reference | Federal Reserve Board document pages (S12) | 300 catalogue rows across eight document types, each dated twice; two release instants read from their own pages | **[collection]** document bodies unread (the 17 in-window FOMC statements first, then one minutes page for the 14:00 clock). **[model]** D9 reading rule not frozen | model, data-gatherer |
| F10 | QQQ (or the index) official close/NAV, price timestamp, corporate-action convention, entitlement | Alpha Vantage rejected on evidence; OANDA `nasdaq100` reachable; an official close needs a licensed file | Route tested and rejected: 100 raw rows, adjusted endpoints premium on this key; two instrument identities on record | **[access]** no licensed official-close route. **[model]** index vs ETF not chosen, so the instrument the route must serve is undefined | data-gatherer, owner |
| F11 | Official ICE DXY cash observations at trailing endpoints, intraday granularity | ICE US Dollar Index (S7) | Methodology read: one-second publication, 17:00 Eastern cessation, correction policy absent | **[access]** no entitlement and no authorised enquiry, cost unknown; the stored broad index is a substitute the register excludes and may not be relabelled | owner |
| F12 | DXY observations in the frozen window plus the cutoff quote C | ICE US Dollar Index (S7) | Shares F11's access position; no intraday source held | **[access]** entitlement. **[model]** session boundary and quote-C convention (A-07) still proposed | owner, model |
| F13 | DXY observations on the frozen sampling grid | ICE US Dollar Index (S7) | Shares F11's access position | **[access]** entitlement. **[model]** volatility estimator and grid undefined | owner, model |
| F15 | Retained VIX/equity/gold/credit components, optional venue-verified BTC, component ages | S4 (VIX), S6 (gold/equity), S9 (credit) | VIX stored (472 in window); components named; BTC present but not venue-verified | **[model]** the state set and its thresholds are a model construction. **[access]** the credit leg is the same wall as F22 | model, owner |
| F16 | `BASIS_SOURCE`/skew/flow with tenor, delta and orientation | CFTC Commitments of Traders, currency futures (S13) | Named weekly public download; no report read | **[model]** whether positioning is the intended variable at all; then **[collection]** two releases with the Friday clock and revision practice | model, data-gatherer |
| F17 | The book's own quality ledger: source identity, clock, completeness, age, criticality | None needed: the package builder enforces four session fields | The ledger exists and is populated by every acquisition record | **[model]** which critical fields force an abstention; until then the gate has no threshold | model |
| F18 | DGS2, a named 3M bill series, that series' quote conventions | Three published columns captured: Treasury par `3 Mo` (DGS3MO), bill file `13 WEEKS BANK DISCOUNT` (DTB3), bill file `13 WEEKS COUPON EQUIVALENT` | **2026-12-09:** 9 GETs; 498 in-window observations per column, 23 warm-up, 25 weekday closures, all 521 sessions served under T-1; coupon-equivalent above bank discount on 521 of 521 dates; nothing converted or renamed | **[model]** K-3M-CONVENTION: which basis the leg is; the captured evidence means no further request is needed. **[integration]** the chosen column must then be imported (no warehouse credentials in this shell) | model, owner |
| F19 | Foreign front-end legs with country set, tenor and curve type, US leg, country weights | Bundesbank ZAR as the only foreign leg (S5) | German window captured in full; US leg sealed | **[model]** country set, per-country tenor and curve type, and weights are unnamed. **[timing]** the German clock as in F3 | data-gatherer, model |
| F20 | DFII5 (+ DFII10 and matched nominal legs) | Treasury par real yield curve `5 YR` = H.15 `RIFLGFCY05_XII_N.B` (TCMII/Y5) = FRED `DFII5` | **Identity established** (`same_series`, 0 disagreements on 521 common days); 2026-12-09 capture re-read the column: 498 in-window observations, 23 warm-up, 521 sessions served; 498 stored dates per key after the 2026-12-08 import | **[model]** CH-F20's disposition is OPEN: whether the 5Y shape is used at all. **[integration]** the contract carries only the 10Y real series, so nothing packages a 5Y leg | model/owner (use), data-gatherer (packaging) |
| F21 | DGS10, DGS2, optional ACM term-premium output and parameters | NY Fed ACM (S8) plus the stored Treasury legs | 498 ACM observations inside the window and 23 warm-up rows read from the published artefacts | **[model]** K-ACM-ROLE: component of the factor or input to the slope. **[integration]** ten ACM rows not yet matched to the stored legs | model, data-gatherer |
| F22 | ICE BofA US High Yield OAS, index composition/version, release age | FRED `BAMLH0A0HYM2`, the same series ICE publishes (S1/S9) | Identity established to the level the factor needs; five prints held | **[access]** four permitted GETs returned zero bytes from this host (a route failure, not an absent series); ICE's public terms are internal-use-only, so D5 is an owner risk decision; Astra's F22-ROUTE answer is outstanding | owner (+ Astra) |
| F23 | Event identity/type, scheduled instant with IANA offset, schedule vintage, coverage state | RapidAPI calendar (S10/S11) | 605 dated schedule rows captured; 596 in hand before their own 05:00 cutoff | **[timing]** no vintage or reschedule field, so a schedule change cannot be detected; the owner must name a second dated capture or a vintage source | data-gatherer -> owner |
| F24 | Next and last known event instant by type, importance classification | The same dated calendar capture | Instants, cutoffs and a per-row verdict are in hand | **[timing]** no known-from record for rescheduled or revised rows. **[model]** distance in minutes, sessions or both | model, data-gatherer |
| F25 | First actual, pre-release consensus, component/unit/period, release timestamps | The same product, read for first print and revisions | Scheduled actuals and consensus fields readable back to the window start | **[timing]** no first-print versus revised distinction and no consensus-as-of; the per-release vintage check is unrun | data-gatherer, owner |

**Classification summary.** Unknown source: none of the nineteen - every row names a publisher, a product or an
instrument. Access: F6, F10, F11, F12, F13, F22. Timing: F3, F7, F19, F23, F24, F25. Collection: F8, F16.
Integration: F3, F18, F20, F21. Model: F7, F8, F12, F13, F15, F16, F17, F18, F19, F21, F24, F25 (plus F10's
instrument choice).

## 2. F18 — the discount basis versus the constant maturity

**What the adjudication says.** CH-F18 was accepted by the adjudicator: "DGS2 plus a named 3M bill accepted; bill
convention remains unresolved". The register's statement: "A named US bill/3M series is required alongside DGS2;
DGS3MO and DTB3 are candidates that are not convention-equivalent, so a spread requires explicit harmonisation and
evidence." Its transform: "level, delta(K); spread only after harmonisation". CH-F18 is `UNRESOLVED`, and the
2026-12-08 Astra request lists K-3M-CONVENTION under *model decisions, not source questions*.

**What the rule decides, and what it leaves open.** The rule fixes the shape - a named 3M series, its conventions
declared, harmonised only if a spread is taken - and forbids the act: renaming, converting or substituting either
series without approval. It does not name the series. **The choice is genuinely undecided**, so this note returns
it rather than closing it.

**The precise choice.**

1. `DGS3MO` - 3-month par constant maturity. Served by the Treasury par curve column `3 Mo`; the Board republishes
   it as H.15 `DGS3MO`. Investment-basis par yield, the same construction and publication family as DGS2.
2. `DTB3` - 13-week bill, bank-discount basis. Served by the Treasury bill file column `13 WEEKS BANK DISCOUNT`;
   the Board republishes it as H.15 `DTB3`. A price-based rate on face value, annualised on a 360-day year.
3. The `13 WEEKS COUPON EQUIVALENT` column of the same bill file - a bill return on an investment basis, with no
   Board counterpart and no publisher formula. It has no register name, so it cannot be registered as a source
   without inventing the definition the publisher does not state.

**Recommendation: `DGS3MO`, read from the Treasury par curve's `3 Mo` column.** In the register's own terms: the
other leg is DGS2, a par constant maturity, and the rule permits a spread only after harmonisation - pairing two
constant maturities needs no conversion, while the discount quote would need a formula the register has not
authorised. DGS3MO is named by CH-F18 as a candidate, so choosing it stays inside the requirement. And it is served
by the same free Treasury collection as the stored yield keys, so it needs no key and no storage right.

**The counter-reading, stated so the owner can weigh it.** CH-F18's words are "US bill/3M series" and its field
list says "named 3M bill series". On a literal reading the required instrument is the bill (`DTB3`), and the
harmonisation clause is the step that lets a discount quote sit beside a CMT. If the owner takes that reading, the
column to import is `13 WEEKS BANK DISCOUNT`; the coupon-equivalent column is there if an investment-basis bill
return is wanted without an in-house formula.

**Evidence in hand for either answer:** `us-bill-3m-convention-20261208.json` (three conventions kept apart, no
conversion) and `us-front-end-capture-20261209.json` (498 observations per column; 521 sessions served;
coupon-equivalent above bank discount on all 521 common dates).

## 3. F20 — where the stored 5-year real leg comes from

**The trace.** The key `us_5y_real_yield` was written by the 2026-12-08 direct Treasury import, in the same pass as
`us_10y_real_yield`, `us_10y_yield`, `us_2y_yield` and `us_5y_yield`, after 458 shared dates agreed with the stored
FRED rows at the publishers' two-decimal resolution. Its publisher definition is not in doubt and is on record in
`us-real-yield-identity-20261208.json`:

- publisher: U.S. Department of the Treasury, dataset `daily_treasury_real_yield_curve`, column `5 YR`;
- Board counterpart: H.15 `RIFLGFCY05_XII_N.B`, `INSTRUMENT=TCMII` ("Treasury constant maturities / Inflation
  indexed"), `MATURITY=Y5`, published on the business-day 16:15 New York schedule, footnote 10 naming the Treasury
  as the source;
- instrument: par real yield of the most recently auctioned TIPS interpolated to the 5-year constant maturity;
- units: percent per annum, two decimals, one row per US business day.

**Which of the three explanations holds.** Not "DFII5 is missing", and not "the captured series does not satisfy
the requirement". The mapping was **stale in the record, not in the data**: the identity artefact established
`same_series` on 2026-12-08, but no contract series, no inventory series record and no feed row carried it, so the
page reported the bare label `DFII5` as having no identity. This session re-read the same publisher column
(2026-12-09 capture) and published the identity the artefact supports. The stored leg is the series the register
names, redistributed by FRED under the same name.

**Why the counts looked contradictory, reconciled.** Two different denominators were being compared:

| Count | What it counts | Value |
| --- | --- | --- |
| session dates with a published observation from both publishers | sessions served, including a carried prior print on closure days | 521 |
| published observations inside the window | rows the publishers actually print | 498 |
| stored dates per key after the 2026-12-08 import | observations written | 498 |
| weekday closures in the window | weekdays neither publisher carries | 23 |

498 = 521 scored weekdays - 23 closures, so "both legs were captured" and "498 stored dates" describe the same
position. Nothing is missing; the 23 closure weekdays inherit the prior print under the registered rule.

**What is still open on F20 - readiness, not identity.** CH-F20's disposition is OPEN (whether the 5Y shape is used
at all is a coordinator decision), and the contract carries only `treasury_real_yield_10y`, so no dataset version
packages a 5Y leg. Those two facts are published beside the identity, not folded into it.

## 4. The collection run

`node scripts/capture_us_front_end_inputs.js` - nine GETs, all HTTP 200, no key, no FRED/ALFRED call, no purchase,
no warehouse write:

| Series (publisher's own column) | Requirement | In-window observations | Warm-up | Weekday closures | Sessions served |
| --- | --- | --- | --- | --- | --- |
| `daily_treasury_yield_curve`, `3 Mo` | CH-F18 | 498 | 23 | 25 | 521 |
| `daily_treasury_bill_rates`, `13 WEEKS BANK DISCOUNT` | CH-F18 | 498 | 23 | 25 | 521 |
| `daily_treasury_bill_rates`, `13 WEEKS COUPON EQUIVALENT` | CH-F18 | 498 | 23 | 25 | 521 |
| `daily_treasury_real_yield_curve`, `5 YR` | CH-F20 | 498 | 23 | 25 | 521 |

- Raw CSVs: `.local/staging/usd-25f-front-end-20261209/` (gitignored), each hashed in the artefact.
- Evidence: `acquisition/samples/us-front-end-capture-20261209.json` - per-file receipts, coverage, a ten-row
  sample per series, the comparison counts and the decision record.
- Import-ready staging: `backtester/tmp/us-front-end-observations-20261209.json` - every observation plus the
  per-session join under the registered T-1 rule.
- Comparisons, computed without conversion: coupon-equivalent is strictly above bank discount on all 521 common
  dates, and equal on none; the par 3-month is strictly above the bank-discount quote on all 521.
- The join: all 521 sessions are served by a print dated before the session and at most four business days old;
  none expires. That is a T-1 measurement, not a publication instant.

**What the collection did not do, and why.** No row entered `historical_macro_series`. The guarded importer needs
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which are not present in this environment; the staged file is what
it can be fed. That is an environment/integration blocker, not a source problem, and it is the same blocker for
both requirements.

**The existing exports.** The collection feed is regenerated and `--check`-clean. The engine-input export
(`scripts/export_engine_input_dataset.js`) reads `data_gatherer_current_session_packages` from the same warehouse
and cannot run here for the same credential reason; it is unchanged and its own inputs are unchanged by this work,
so nothing about it is prepared or claimed beyond that.

## 5. Publication

A local browser probe is not deployed-page verification. Read from the live site on 2026-12-09:

| File | Deployed bytes / sha256 | Local bytes / sha256 | Reading |
| --- | --- | --- | --- |
| `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` | 142,575 / `707ec297...`, generated 2026-12-06 | 155,446 / `5068d31d...` | the deployed feed predates the identity-gap publication and carries no `identity_gap` row at all, so the deployed page cannot be showing the gap-first word |
| `backtester/assets/required-inputs-checklist.js` | 43,755 / `23b9758b...` | 47,922 / `ac6ed3c2...` | the deployed asset predates the gap-first source state |
| `backtest-engine-v2.html` | 23,365 / `2207851b...` | 23,686 / `b200c84f...` | the deployed page is older than this checkout |

`node scripts/build_usd_25f_collection_feed.js --check` exits 0, so the local feed reproduces from its evidence.
Publication is not a single step, and none of it has been done from this session:

1. this work sits on branch `agent/usd-25f-f8-bodies`, not on the branch the Pages site serves;
2. the page pins its assets by version - `required-inputs-model.js?v=20261205-required-inputs-identity` and
   `required-inputs-checklist.js?v=20261207-card-requirements` - so publishing the gap-first source state also
   needs those two `?v=` values bumped, or a returning browser keeps the cached script;
3. the deployed feed must be replaced by the rebuilt one (`5068d31d...`, 155,446 bytes).

Until all three are done, **the deployed Required inputs panel still shows the pre-change state**, and this note
does not claim otherwise. A local browser probe is not evidence about the deployed page.

**Verified this session, on this checkout.** Counts are what `node --test` printed, not remembered:

- `node --test tests/usd_25f_collection_feed.test.js` - 20/20.
- `node --test backtester/tests/required_inputs_identity.test.js` - 11/11.
- `node --test backtester/tests/required_inputs_source_state.test.js` - 7/7.
- `node --test backtester/tests/backtest_engine_v2.browser.test.js` - 17/17.
- `node scripts/build_usd_25f_collection_feed.js --check` - exit 0.
- `node scripts/capture_us_front_end_inputs.js` - 9 requests, all HTTP 200; the coverage table in §4 is its own
  printed output.

## 6. What this note does not claim

- That any row is ready, or that any factor is collected. Counts of identity are not counts of data.
- That the F18 convention is decided, that either bill basis is approved, or that the two bases are interchangeable.
- That a value was stored, packaged or loaded by an engine.
- That a licence, storage right or redistribution right exists for any route named here.
- That the unrelated full-suite failures elsewhere are touched: this change edits the collection feed builder, its
  tests, one new capture script and two documents, and the four suites above are the ones it was verified against.



missing), **timing** (reachable, publication clock or vintage missing), **collection** (reachable, not collected),
**integration** (collected, not stored, packaged or joined), **model** (the model's own definition is open). A row
can carry two; the first is the binding one.
