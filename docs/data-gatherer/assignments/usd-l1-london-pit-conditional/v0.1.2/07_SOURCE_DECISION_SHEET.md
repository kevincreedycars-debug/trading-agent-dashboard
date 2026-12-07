# Source decision sheet — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2  
**Date:** 2026-12-01 (Europe/London)  
**Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`  
**Source plan:** `PROPOSED_PENDING_SAMPLE_VERIFICATION` — this is a proposal, not source approval.

**Boundary:** no purchase, trial, subscription, external message, deployment, schema change, bulk collection or warehouse write was made. The two-year period is now configuration, but no dataset has been collected.

This sheet supersedes the v0.1.1 source conclusions only where it says so. v0.1.1 is preserved unchanged.

## 0. Corrections to the previous conclusions

| # | Correction | Disposition in v0.1.2 |
|---|---|---|
| 1 | Direct ICE BofA history is needed only if the two-year period plus warm-up exceeds accessible history. | **Checked.** FRED `BAMLH0A0HYM2` observations start **2023-12-01** and cover the requested start **2024-12-01** plus the 20-business-day warm-up from **2024-11-04**. Direct ICE BofA history is **not required for the two-year window on coverage grounds**. It remains a rights/terms question, not a paid-coverage recommendation. |
| 2 | Establishing DXY timestamp availability belongs to source verification; changing the target or stamp convention requires separate agreement. | **Recorded.** The official cash-index identity, 05:00 London stamp, methodology version and correction record are `SOURCE_VERIFICATION` items. A change from official cash DXY to futures, a broker CFD, `DTWEXBGS` or another stamp is a separate model/target decision and is not proposed. |
| 3 | Bundesbank ZST zero-coupon spot and US constant-maturity yields are not automatically harmonised. | **Corrected.** The recommended spread pairing is **US DGS2 constant-maturity par yield** with the **Bundesbank `ZAR` 2.0-year derived yield** (annual coupon), not ZST spot against DGS2. ZST remains available for a zero-coupon model, but it has no automatic US zero-coupon partner. |
| 4 | Gold futures are a separately specified alternative, not a replacement for spot or an auction benchmark. | **Recorded.** The primary recommendation is the LBMA Gold Price administered by IBA. CME gold futures are a **separate instrument alternative** with their own contract, roll and stamp definition. |
| 5 | The 2013 calendar example demonstrates a method only; it does not establish coverage for this assignment. | **Recorded.** The 2013 BLS reschedule is a method proof. It does not prove any 2024-12-01 to 2026-11-30 schedule. Calendar coverage for the requested window remains unmeasured until dated captures and official releases are obtained. |

## A. Recommended source configuration

Classes: **FACT** = documented evidence; **PROPOSAL** = this sheet's recommendation; **OWNER** = a decision or access action the owner must supply. A source whose terms do not establish a price or a paid route is labelled **ACCESS/COST UNCONFIRMED**, not "requires payment".

| Family and chains | Recommended instrument / source and fit | Class | Evidence already obtained | Coverage of 2024-12-01 to 2026-11-30 plus warm-up | Remaining access requirement | Rights by lane | Model-definition dependency |
|---|---|---|---|---|---|---|---|
| USD target label — F5, F11, F12, F13, F15, F16 | **ICE Data Indices U.S. Dollar Index cash index**, catalogue record `NYICDX`; `DX` futures and broker `DXY.cash` are not substitutes. | **FACT** identity; **PROPOSAL** source | ICE Currency Indices page; `NYICDX` catalogue row; `DX` settlement 14:59–15:00 ET; no 05:00 London cash stamp found. | **Unmeasured.** No licensed history or sample. A 05:00 London cash value may not exist; that is a source-verification question. | ICE entitlement, exact cash identifier, methodology version, stamp convention, correction record, 10-session sample and quote. **ACCESS/COST UNCONFIRMED; no public price.** | Retrieval, Supabase storage, public raw and derived publication all require ICE written terms. | Target instrument and stamp are fixed by the source document. Any change requires separate agreement. |
| US nominal rates — F2, F18, F21 | **FRED `DGS2` and `DGS10`**, H.15 release 18; U.S. Treasury daily yield curve as the official cross-check. Constant-maturity par yields, percent, daily. | **FACT** | H.15 release mapping; `DGS2` vintages 5,161; `DGS10` 5,160; five-row samples including the 2026-11-26 null; Treasury 2026 CSV. | **Covered on observation history.** `DGS2` from 1976-06-01, `DGS10` from 1962-01-02; ALFRED vintages from 2005-06-28. Retrieval warm-up starts 2024-10-28; scored window starts 2024-12-02. | FRED key is present. Historical release clock per date still needs ALFRED/official evidence. Storage rights need owner confirmation. | FRED terms are personal, non-commercial, attribution; Supabase storage and commercial derived publication are unresolved. Treasury is public government data with attribution/no endorsement. | Value is a **previous release still current** at 05:00 London; no same-day CMT value is assumed. |
| US real yield — F4, F20 | **FRED `DFII10`**, H.15 release 18, 10-year inflation-indexed constant-maturity yield. | **FACT** | H.15 mapping; 5,142 vintages from 2005-10-12; five-row sample. | **Covered on observation history** from 2003-01-02; warm-up from 2024-10-28. | Same FRED clock/rights checks as the nominal series. | Same FRED/ALFRED lanes. | Real-yield methodology and indexation basis must be named, not inferred from the nominal series. |
| German/euro 2Y — F3, F19 | **DECIDED (D6, 2026-12-07): pair US `DGS2` with Bundesbank `ZAR` 2.0-year derived yield** (annual coupon, model-derived), series `BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`. The `ZST` Svensson zero-coupon spot stays a separate series for a zero-coupon model. | **OWNER DECISION** | Exact `ZST` key and a nine-row 2024-01-02 to 2024-01-10 sample; the 2026-12-07 sample adds both series on 30 aligned dates (2024-12-02..2024-12-13 and 2026-11-02..2026-11-27). | **Collected for the full window.** The ZAR series answers the public API with its whole history in one response (7,447 dated observations, 1997-08-07..2026-12-07); the warehouse holds 2,264 current rows on 2,264 dates (2018-01-02..2026-11-30), 505 prints inside the window plus 25 in the 2024-10-28 warm-up, and 521 of 521 requested session starts have a usable reading under the registered T-1 join. | The source selection is decided; what remains is the publication clock (the API serves the current revision only, with no vintage archive or per-date release instant) and the Bundesbank storage/derived-reuse terms. No payment route established. | Bundesbank terms: free use subject to terms, attribution/no endorsement. | **Not interchangeable.** A DGS2-versus-ZST spread would mix par CMT with zero-coupon spot. The decided pairing is DGS2 versus `ZAR`: par-type against par-type, differing on coupon frequency and derivation, with both conventions carried in metadata and no conversion applied. |
| Term premium / curve — F21 | **No source selected.** ACM or another named model must supply a versioned estimate and parameter vintage. | **OWNER/COORDINATOR** | None in this pass. | Not established. | Model choice, parameter export and vintage. **ACCESS/COST UNCONFIRMED.** | Not assessed. | Coordinator-owned model choice; not a raw-source question. |
| Credit spread — F22 | **FRED `BAMLH0A0HYM2`** for the two-year window. Direct ICE BofA history is not recommended for coverage. | **FACT** coverage; **PROPOSAL** source | ICE BofA release mapping; 784 vintages; observations start 2023-12-01; five-row sample. | **Covered** for 2024-12-01 plus 20-business-day warm-up (from 2024-11-04). | Confirm FRED/ICE storage and derived-publication rights. Direct ICE BofA only if those rights or a longer history are required. **ACCESS/COST UNCONFIRMED.** | ICE copyright; public raw redistribution prohibited without ICE permission; storage requires permission; derived publication unresolved. | Index composition and OAS definition must be named; no proxy substitution. |
| Volatility — F1, F14 | **Cboe official VIX daily close** for identity; **FRED `VIXCLS`/ALFRED** for vintage evidence. | **FACT** | Cboe `VIX_History.csv` public, 1990-01-02 to 2026-11-30; 2026-11-27 close 23.81 matches FRED; 3,983 FRED vintages. | **Covered** on public history; warm-up from 2024-10-28. | Confirm Cboe storage and redistribution rights; record Cboe as publisher of record. **ACCESS/COST UNCONFIRMED.** | Cboe website terms; storage/redistribution unresolved. | Close basis only; no intraday VIX assumption. |
| Broad-dollar feature — F5 | **FRED `DTWEXBGS`**, Federal Reserve H.10 nominal broad dollar index. Explicitly **not DXY**. | **FACT** | H.10 release 17; 409 vintages from 2019-02-04; observations from 2006-01-02; five-row sample. | **Covered**; warm-up from 2024-10-28. | No technical access action. Keep separate from the target label. | FRED terms; H.10 weekly release. | Feature only; never the DXY label or a substitute. |
| Gold — F6 | **PROPOSAL: LBMA Gold Price administered by IBA**, 15:00 London auction as the latest pre-cutoff benchmark. **CME gold futures are a separately specified alternative**, not a replacement. | **FACT** clock; **PROPOSAL** source | LBMA/IBA pages; 10:30 and 15:00 London auctions; history behind IBA licence. | **Unmeasured.** No licensed history or sample. | IBA licence, exact stamp, five-session sample and terms. **ACCESS/COST UNCONFIRMED.** | All four lanes require IBA licence. | Instrument choice must be named. No spot/auction/futures substitution. |
| QQQ — F10 | **PROPOSAL: Invesco QQQ official fund close/NAV** because the factor names QQQ. Nasdaq-100 and CME NQ are **separate alternatives**, not interchangeable. | **FACT** identity; **PROPOSAL** source | Invesco QQQ page; 4:00 p.m. ET market-return basis; official fund data identified. | **Unmeasured.** No confirmed full-history export. | Official historical export and rights; choose QQQ versus Nasdaq-100 versus NQ. **ACCESS/COST UNCONFIRMED.** | Fund data public; index/futures marks licensed; storage/raw redistribution unresolved. | Instrument choice; adjusted/unadjusted close convention. |
| ISM — F7, F25, F23 | **PROPOSAL: ISM Manufacturing PMI headline first print**; Services PMI separately only if the model requires it. | **FACT** schedule; **PROPOSAL** source | ISM manufacturing first business day 10:00 a.m. ET; services third business day 10:00 a.m. ET; current reports public. | **Unmeasured.** Historical first prints/revisions and rights unresolved. | Three events with first print and one revision, release timestamps and terms. **ACCESS/COST UNCONFIRMED.** | Current reports public under ISM terms; storage/derived publication unresolved. | Manufacturing versus services, components and importance class. |
| Pre-release consensus — F7, F25, EV-05 | **PROPOSAL: Trading Economics only after written confirmation and sample**; otherwise an alternative archived consensus with as-of timestamps. | **PROPOSAL / CANDIDATE** | Point-in-time wording; fields `Forecast`, `TEForecast`, `Actual`, `Previous`, `Revised`, `LastUpdate`; no `forecast_as_of`; no sample. | **Unproven.** No historical sample inside the window. | Written confirmation that `Forecast` is the pre-release value; 3 releases across 2 families near the start and end of the window, with as-of timestamps; separate first print/revision. **ACCESS/COST UNCONFIRMED; no public numeric price.** | Subscription contract; storage/publication terms not published. | Consensus definition, component mapping and event universe are model/owner decisions. |
| Official event calendar — F23, F24, EV-01, EV-03 | **PROPOSAL: dated official captures plus official release/reschedule evidence** for BLS, BEA, Census, ISM, Federal Reserve and ECB. A current page is not a vintage. | **PROPOSAL** | BLS/BEA/Fed pages; 2013 BLS reschedule method; 2023-12-05 BEA capture; 2024-01-02 FOMC capture. | **Method established; coverage not established.** No complete 2024-2026 vintage archive. | Dated captures around the start and end of the window, plus every reschedule and actual release time. **ACCESS/COST UNCONFIRMED** for vendor alternatives. | Official pages public government data with attribution; vendor archives under contract. | Event universe, components, importance classes and IANA offsets. |
| FOMC text — F8 | **PROPOSAL: official Federal Reserve statements, projections, minutes and speeches**, with a versioned extractor. Existing `D-07` archive is staged but not wired. | **FACT** source route; **PROPOSAL** use | `D-07` archive and lexicographer, frozen 2026-11-14; official release timestamps. | **Unmeasured.** Needs document versions and the chosen comparator inside the window. | Comparator decision, extractor version and information boundary. No payment route established. | Federal Reserve public data with attribution. | Text extractor/version and model-information boundary are coordinator-owned. |
| Positioning / safe-haven flow — F16, F15 | **No source selected.** CFTC, CME or OCC candidates only. | **OWNER/COORDINATOR** | None in this pass. | Not established. | Source selection, 3 weekly reports with publication timestamps and terms. **ACCESS/COST UNCONFIRMED.** | Not assessed. | Contract/tenor/delta/orientation definition; no release-distance substitute. |
| Data-quality gate — F17 | **Derived from the above statuses; no separate market source.** | **PROPOSAL** | Four independent session fields and missing-policy enum already enforced. | Applies to every session. | None. | Not a source-rights question. | Abstention gate design is coordinator-owned. |


### A.1 What is fact, and what is still only a proposal

**Documented facts already in hand**

- ICE is the official publisher; `NYICDX` is the cash-index catalogue record; `DX` is futures; no public 05:00 London cash stamp or entitlement was found.
- FRED/ALFRED access exists for `DGS2`, `DGS10`, `DFII10`, `DTWEXBGS`, `BAMLH0A0HYM2` and `VIXCLS`; H.15/H.10 release mappings and vintage counts were read.
- `BAMLH0A0HYM2` observations start 2023-12-01, which covers the two-year window plus warm-up.
- Cboe publishes a public VIX history; one close matches FRED.
- Bundesbank publishes the exact `ZST` series and the `ZAR` derived yield; on the 30 aligned dates of the 2026-12-07 sample the two differ by -1 to +1 bp and the difference changes sign between the two ranges, so they are not interchangeable and neither is a constant offset from the other.
- The `ZAR` series is stored for 2018-01-02..2026-11-30 (2,264 current rows, 2,264 dates); every one of the 521 requested session starts has a usable reading under the registered T-1 join, and 21 January 2024 placeholder rows are kept and marked superseded.
- Official BLS/BEA/Fed calendars are public; dated captures prove prior schedules for sampled events; the 2013 BLS reschedule is a method proof only.
- Trading Economics documents a point-in-time route but exposes no consensus-as-of field; it remains unproven.

**Proposals that still need owner or coordinator agreement**

- ~~Use `ZAR` rather than `ZST` as the German leg in a spread against US `DGS2`.~~ **Decided by the owner on 2026-12-07 (D6):** the ZAR derived yield is the German leg; the convention is preserved as published and no conversion is applied.
- Use IBA gold as the primary benchmark; treat CME futures as a separate alternative.
- Use Invesco QQQ as the QQQ instrument; treat Nasdaq-100/NQ as separate alternatives.
- Use ISM Manufacturing headline first print, with Services only if the model requires it.
- Use Trading Economics only if the written confirmation and sample succeed; otherwise use an archived-consensus alternative.
- Reconstruct calendars from dated official captures plus release/reschedule evidence, not a current page.

### A.2 Rights lanes, kept separate

For every source, the four lanes are recorded independently: **retrieval/private research**, **Supabase storage**, **public raw redistribution**, and **public derived results/status**. Public raw redistribution is **not** a prerequisite for private collection.

`ACCESS/COST UNCONFIRMED` is used where no public price or paid route is established: ICE DXY, Trading Economics, IBA gold, Invesco QQQ, ISM, Cboe storage, FRED storage, term premium, positioning. It does **not** mean "buy it"; it means the access and cost terms are not yet known.


## B. Period configuration

### B.1 Requested two-year window

| Item | Value |
|---|---|
| Requested start boundary | **2024-12-01 05:00 Europe/London** (the 2024-12-01 start is a Sunday and is not an eligible session) |
| First eligible session | **2024-12-02** |
| Last session start | **2026-11-30** |
| End endpoint | **2026-12-01 05:00 Europe/London** |
| Calendar span | **730 days** |
| Requested weekday session starts | **521** |
| Session definition | 05:00 Europe/London to 05:00 Europe/London on the next local calendar date, resolved separately, never `+24h` |
| Session starts | Monday to Friday local date; every requested session retained |
| Latest completed session | The session starting 2026-11-30 ends 2026-12-01 05:00 London; the 2026-12-01 session was still in progress when this sheet was written |
| Period mode | `FIXED_RANGE` in `assignment.config.json`; v0.1.1's pending range is preserved in v0.1.1 |
| Achieved coverage | **Unmeasured**; separate record, never used to move the requested bounds |

**Requested coverage is not achieved coverage.** The requested window is frozen above. If a source covers less, the shortfall is a gap in `achieved_coverage`; the requested window is not shortened and no missing session is dropped.

### B.2 Per-source warm-up

The scored window is 2024-12-02 to 2026-11-30. Pre-window history is retrieved only for the declared lookbacks and is not scored.

| Source family | Lookback | Retrieval warm-up start | Note |
|---|---:|---|---|
| US nominal rates (`DGS2`, `DGS10`) | 20 business days | 2024-10-28 | 20 valid prior observations plus a five-weekday holiday reserve; reserve unscored |
| US real yield (`DFII10`) | 20 business days | 2024-10-28 | Same reserve |
| VIX (`VIXCLS` / Cboe) | 5 business days | 2024-10-28 | Longest declared VIX lookback; common manifest start |
| Broad dollar feature (`DTWEXBGS`) | 20 business days | 2024-10-28 | Feature only, never the DXY label |
| German 2Y (`ZAR`, decided D6) | 20 business days | 2024-10-28 | Convention decided 2026-12-07; warm-up collected (25 business days, 2024-10-28..2024-11-29) |
| Credit OAS (`BAMLH0A0HYM2`) | 20 business days | 2024-10-28 | FRED history from 2023-12-01 covers this |
| Gold (IBA or separate CME alternative) | 20 business days | 2024-10-28 | Instrument choice open |
| QQQ / Nasdaq-100 / NQ | 20 business days | 2024-10-28 | Instruments not interchangeable |
| Events and calendar | 90 calendar days | 2024-09-03 | Prior comparators and schedule context only; no current-consensus backfill |
| DXY target label | None | 2024-12-01 | Both session endpoints must be official cash values at 05:00 London |

The exact 20th prior weekday before 2024-12-02 is 2024-11-04. The retrieval start is 2024-10-28 to allow for holidays; the extra weekdays are not scored and must not appear in the evaluation period.

### B.3 Session retention and status

Every one of the 521 session starts is retained. A missing source, `UNKNOWN`, `RETRIEVAL_FAILED`, `NOT_YET_PUBLISHED` or an unscorable label changes a status and a reason; it never deletes or blocks the session package. The four fields remain independent:

`input_completeness`, `input_verification`, `decision_status`, `label_availability`.

The first DGS2 component sets `decision_status=NO_CALL` and `label_availability=PENDING` because it is a data component, not a model call and not the DXY label. That is not a statement that the eventual model will abstain or that the label will be unscorable.


## C. Owner actions

These are drafts. **Do not send them from this lane.** The route is a public licensing/sales route; no address was inferred.

### C.1 ICE DXY cash index — copyable enquiry

**Contact route:** ICE contact page `https://www.ice.com/contact-us`, section **Licensing & MFT Enquiries** — U.K. `+44 (0)20 3540 7200`, U.S. `+1 347 252 6465`; use the **Email** link on that page. Product context: `https://www.ice.com/fixed-income-data-services/index-solutions/currency-indices`. No email address is guessed or recorded here.

**Subject**
```text
ICE U.S. Dollar Index cash index (DXY / NYICDX) - two-year history, 05:00 London stamp and licence
```

**Body**
```text
We are evaluating the ICE U.S. Dollar Index cash index for a two-year historical research dataset covering 2024-12-01 05:00 Europe/London through 2026-12-01 05:00 Europe/London. Please confirm the exact licensed product and identifier: DXY, NYICDX, or another ICE Data Indices identifier. Confirm that it is the cash index and not the DX futures contract.

Please state:
1. The historical coverage start and end, available frequency and fields, quote precision, observation stamp convention, calculation and dissemination clocks, and whether values are restated or corrected.
2. The methodology and index-version history with effective dates covering the requested window, including any change to the basket, weights, calculation method or publication time.
3. Whether an official value or snapshot stamped at 05:00 Europe/London exists. If it does not, state the official stamp times and the finest available intraday frequency. We are not asking you to change the target or invent a 05:00 stamp; this is a source-verification question.
4. A licence that separately covers (a) retrieval for private research, (b) storage in our Supabase project, (c) publication of derived results and status, and (d) public redistribution of raw values. State clearly which lanes are permitted.
5. A bounded sample for ten sessions inside the requested window: five consecutive sessions at the start (2024-12-02 to 2024-12-06) and five consecutive sessions at the end (2026-11-24 to 2026-11-30), with both session endpoints at 05:00 Europe/London and UTC instants/offsets. Include one correction notice and one methodology version with effective dates, plus a data dictionary, row count, bytes, retrieval time and sha256.
6. The commercial quote, contract route and named contact.

Do not begin a trial, subscription or paid delivery without a separate written instruction. Please do not substitute DX futures, a broker DXY.cash CFD, FRED DTWEXBGS, or a 3 PM New York / 4 PM London close for a 05:00 London cash value.
```

### C.2 Trading Economics — copyable enquiry

**Contact route:** `https://tradingeconomics.com/contact.aspx`; API context and pricing: `https://tradingeconomics.com/api/pricing.aspx` and `https://docs.tradingeconomics.com/economic_calendar/point-in-time/`. No email address is guessed or recorded here.

**Subject**
```text
Historical pre-release consensus and schedule vintages - 2024-12 to 2026-11 sample and licence
```

**Body**
```text
We are evaluating a two-year historical research dataset covering 2024-12-01 05:00 Europe/London through 2026-12-01 05:00 Europe/London. We need to establish whether your point-in-time calendar preserves the consensus that was knowable before each release.

Please confirm in writing:
1. When a historical calendar row is returned, is the `Forecast` value the consensus as published before the release, or can it be a later replacement? If it is the pre-release value, which field records when that value was first public?
2. Whether `LastUpdate` can be earlier than the release and can be used as the consensus as-of timestamp. If not, state the field that supplies it.
3. Whether a schedule change or reschedule is stored as a dated version with the old and new date/time.
4. Whether the first actual and a later revision are separate records, not only a `Revised` field on the current row.

Please supply a bounded sample inside the requested window:
- three releases across at least two families, including one in the first 30 days (December 2024) and one in the last 90 days (September to November 2026);
- for each: the pre-release `Forecast`, its first-public or as-of timestamp, the release date/time in UTC, the first actual, the prior value, the unit and the period;
- one reschedule with the old and new schedule, and one revision as a separate record;
- the retrieval timestamp, row count, bytes and sha256 for the export.

Please also state the subscription or licence terms separately for (a) retrieval for private research, (b) storage in Supabase, (c) publication of derived results and status, and (d) public redistribution of raw values, with a numeric quote and any distribution limit.

Do not start a trial, subscription or paid request from this enquiry. Do not treat a current snapshot as a historical vintage.
```


### C.3 Owner decisions requested

| # | Decision | Why it is needed | Status if not supplied |
|---|---|---|---|
| 1 | ICE DXY entitlement, exact cash identifier, 05:00 London stamp, methodology version, sample and quote | The target label cannot be verified or scored without it | `SOURCE_UNCONFIRMED`; the DGS2 component proceeds independently |
| 2 | Trading Economics written confirmation/sample, or an alternative archived consensus with as-of timestamps | `Forecast` is not proven to be a pre-release value | Consensus remains `POSSIBLE_BUT_UNPROVEN`; no consensus backfill |
| 3 | Calendar archive or approval of the dated-capture method for the two-year window | Current pages are not vintages; 2013 is only a method proof | Calendar coverage remains unmeasured; sessions retained |
| 4 | Gold, QQQ and ISM instrument choices and terms | They are not interchangeable with spot, index, futures or survey components | Those components remain blocked; unrelated components proceed |
| 5 | ~~German 2Y pairing: `ZAR` par-yield leg vs a zero-coupon model~~ | Decided 2026-12-07 (D6): the `ZAR` derived yield is the German leg; ZST stays a separate series for a zero-coupon model | Resolved. The stored leg covers the window; the remaining questions are the publication clock and the storage terms, not the series |
| 6 | Rights per lane for FRED/ALFRED, Cboe, ICE BofA, Trading Economics, IBA, QQQ/Nasdaq and ISM | Private retrieval, storage, raw redistribution and derived publication are separate | No public raw redistribution; private research may proceed where terms allow |
| 7 | Confirm the proposed two-year bounds and first/last session | The period is encoded as `FIXED_RANGE`, but owner confirmation closes the period question | Collection remains blocked; no dates are inferred |

**Not requested here:** model coefficients, weights, thresholds, flat band, evaluation splits, holdout, exposure registry, multiplicity rule or calibration. Those are coordinator/evaluation-owner decisions.


## D. Calendar reconstruction

### D.1 What must be recorded separately

| Record | Meaning | Example |
|---|---|---|
| `schedule_known_at_cutoff` | The schedule content visible at or before the session cutoff, with the capture instant | A dated capture of the BLS schedule before the original release date |
| `actual_release_time` | When the publisher actually released the event | The official BLS archive or statement timestamp |
| `reschedule_evidence` | The dated change from old to new date/time | Pre-change and post-change captures plus the official release |
| `schedule_status` | `CAPTURED_BEFORE_CUTOFF`, `CAPTURED_AFTER_EVENT`, `NO_CAPTURE`, `UNVERIFIED` | Never infer `CAPTURED_BEFORE_CUTOFF` from a current page |

A current page is **post-hoc** and cannot fill `schedule_known_at_cutoff`. A dated capture that still shows an old date after the event is not proof the old date was current; the page's last-modified value and the capture time must both be checked.

### D.2 Proposed method for 2024-12-01 to 2026-11-30

1. **Define the event universe** from the confirmed model/owner list (CPI, PCE, Employment Situation, FOMC, GDP, retail sales, ISM, ECB, as applicable). Do not infer it from whatever a vendor happens to sell.
2. **Capture the official schedule page** for each family at least once per month, with the retrieval instant, page last-modified value, URL, bytes and sha256. Start before 2024-12-01.
3. **Capture every reschedule** as a new dated record, not an edit to the prior record. Keep the old and new dates, the publication date of the change and the official notice.
4. **Capture the official release archive or statement** for every event to record the actual release time and first print.
5. **Resolve IANA offsets** for each scheduled instant. A printed `08:30` without a zone is not a timestamp.
6. **Retain unproven dates.** If no dated capture exists before the cutoff, record `NO_CAPTURE` / `UNVERIFIED`. Do not delete the event or substitute the current date. The session remains in the dataset.
7. **Report coverage by family and month**, not as one aggregate percentage. A family with no capture is a visible gap.

### D.3 What the 2013 example does and does not prove

It proves the **method**: a 2013-08-31 capture showed the original 2013-10-04 date, a 2013-10-18 capture showed the rescheduled 2013-10-22 date, and the official `empsit_10222013.htm` archive confirmed the actual release. It does **not** prove any schedule, reschedule or capture for 2024-2026. Those remain `NO_CAPTURE` until obtained.

### D.4 Calendar access and rights

Official BLS, BEA, Census, ISM, Federal Reserve and ECB pages are public-government or public-report sources with attribution/no-endorsement conditions. Internet Archive captures are a third-party archive; their terms and the publisher's terms both apply. A vendor calendar alternative is `ACCESS/COST UNCONFIRMED` until its licence and sample are supplied.


## E. First end-to-end build — DGS2 component

The reviewable plan is `08_FIRST_SLICE_PLAN.md`. It builds **one independent component**, not the 25-factor dataset:

```text
n8n (disabled fixture workflow)
  -> Supabase raw DGS2 rows + data_gatherer_session_packages
  -> versioned session package
  -> existing Historical data consumer
```

**Why DGS2 first:** FRED `DGS2` is accessible, already adapted, has ALFRED vintage evidence, covers the two-year window and warm-up, and does not depend on the unresolved DXY, consensus or calendar sources. A passing DGS2 component does **not** mean the dataset is complete, deployed or model-ready.

**What is already built in this increment:** a pure component builder at `lib/data_gatherer_first_slice/session_package.js`, a bounded fixture at `first-slice/dgs2-session-package.fixture.json`, and 8 passing tests at `tests/data_gatherer_first_slice.test.js`. The tests cover 521 sessions, a valid previous release, a null release that leaves the previous release current, retrieval failure, missing/not-yet-published states, deterministic package identity, and the existing `buildAsOfSnapshot` consumer refusing look-ahead.

**What is not done:** no n8n workflow was deployed, no Supabase table was created, no row was written, no network collection was performed, and no dashboard or Historical data consumer was changed.

### E.1 Three separate readiness statements

| Statement | Current answer | Evidence |
|---|---|---|
| Deployment availability | **Not deployed** | No workflow import, no credential use, no Cloud execution |
| Dataset completeness | **Not complete** | One fixture component only; no DXY, consensus, calendar, gold, QQQ, ISM or positioning |
| Model readiness | **Not established** | No model call, no coefficients, no feature set, no evaluation |

The coordinator's Historical data status contract is preserved: `software`, `deployed`, `data` and `research` remain separate dimensions. The first slice can contribute to `software` and, after a real run, a component-level `data` fact; it cannot raise `deployed` or `research`, and a component-level `data` fact cannot be reported as dataset completeness.

### E.2 Acceptance boundary

A reviewer may accept the **component** when the fixture tests pass and the package contract is accepted. That is not source approval, not a 25-factor dataset, not DXY access, not consensus access, not calendar coverage and not model readiness. Source gate remains `SOURCES_RESOLVED`; bulk collection, deployment and Supabase writes remain disabled.

