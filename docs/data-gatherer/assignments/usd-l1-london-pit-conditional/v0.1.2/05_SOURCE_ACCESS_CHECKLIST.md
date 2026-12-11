# Source access checklist — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional`
**Status:** proposed source plan, `PROPOSED_PENDING_SAMPLE_VERIFICATION`
**Date:** 2026-12-01
**Period:** `FIXED_RANGE`, **2024-12-01 to 2026-11-30** (first session 2024-12-02, 521 weekday starts)
**Boundary:** this checklist is not source approval. No licence, purchase, API-credit spend, redistribution right or sample has been confirmed. No dataset build is authorised.

**v0.1.2 update.** The owner fixed a two-year scope. This file retains the v0.1.1 checks and adds the corrections in `07_SOURCE_DECISION_SHEET.md`. The period is no longer pending; the source plan is still proposed. `06_SOURCE_ACCESS_EVIDENCE.md` remains evidence, not approval.

**Evidence update 2026-12-01:** bounded reads and sample hashes are recorded in `06_SOURCE_ACCESS_EVIDENCE.md`. They establish official publisher identities and what access exists today; they do not approve a source. The “existing access” column below reflects that read.

**v0.1.2 corrections (supersede the v0.1.1 text where they differ):**

| Source | v0.1.2 position |
|---|---|
| ICE BofA HY OAS | FRED `BAMLH0A0HYM2` starts 2023-12-01 and **covers the two-year window plus warm-up**. Direct ICE BofA history is not required on coverage grounds. Rights/terms remain open. |
| German 2Y | Exact `ZST` spot sample is present. For a spread against US `DGS2`, use the `ZAR` 2.0-year derived yield, not `ZST`, unless a zero-coupon model is separately specified. |
| Gold | LBMA/IBA auction is the primary proposal; CME futures are a **separately specified alternative**, not a replacement. |
| Period | `FIXED_RANGE`, 2024-12-01 to 2026-11-30. Do not shorten it to match a sample. |
| DXY stamp | Whether an official 05:00 London cash value exists is a **source-verification** question. A change to the target or stamp convention needs separate agreement. |
| Calendar method | The 2013 BLS case proves the method only; it does not establish 2024-2026 coverage. |
| Cost labels | Where terms do not establish a price or paid route, the status is `ACCESS/COST UNCONFIRMED`, not “requires payment”. |


**Follow-up 2026-12-01 (supersedes “None” where it appears below):**

| Source | Concrete option now identified | Access / cost | Remaining check |
|---|---|---|---|
| Historical consensus | Trading Economics point-in-time calendar; `Forecast`, `TEForecast`, `Actual`, `Previous`, `Revised`, `LastUpdate` | **ACCESS/COST UNCONFIRMED**: subscription agreement required, no public numeric price, no account or trial created | Written confirmation that `Forecast` is the pre-release value, plus a three-release sample with as-of timestamps and schedule versions |
| ICE DXY cash | ICE Data Indices direct licence; ICE Index Platform; ICE Consolidated History; authorised redistributor to be named by ICE | No public price, entitlement or redistributor; no enquiry sent | Exact cash identifier, history, 05:00 London stamp, methodology version, correction record and rights by lane |
| Historical calendars | Official BLS/BEA/Fed schedules plus dated captures; BLS 2013 reschedule proves the method | Free public pages/captures | Complete event universe, every reschedule and IANA offsets; no general publisher vintage API |
| German 2Y | Bundesbank `BBSIS.D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`; related `ZAR` yield | Free public SDMX/CSV API | Nine-row sample present; confirm exact publication zone, full-history vintage and spot-versus-derived-yield convention |
| Gold | LBMA Gold Price administered by IBA; CME gold futures alternative | IBA licence required; no public price | Instrument choice, licensed history and sample |
| QQQ | Invesco QQQ; Nasdaq-100; CME NQ | Fund data public; index/futures licensing; no public full-history export price | Instrument choice, official historical export and rights |
| ISM | ISM Manufacturing and Services PMI | Current reports public; historical access and fee unresolved | Three events with first print and revision, release timestamps and terms |
| ICE BofA HY OAS | FRED `BAMLH0A0HYM2` or direct ICE BofA | FRED observations start 2023-12-01 and cover the two-year window plus warm-up; ICE permission still required for storage/publication | Rights, index composition/version and terms; direct history only if needed for a longer window |

Rights are tracked in four lanes: retrieval/private research, private storage, public raw redistribution and
public derived results. They are answered per route, because one lane's answer says nothing about another's.

- Missing public redistribution rights alone do not block a permitted private use: a route that may be read and
  kept privately can still feed a private engine input even though its raw values may never be published.
- That is not a blanket rule. Private storage and engine-use permissions must themselves be established for the
  route and recorded, separately from the public-redistribution question. Until they are, a stored copy or an
  engine-input export is not authorised on the strength of "private use" alone.
- What this repository publishes is therefore evidence about the data (counts, digests, seals, status rows), not
  the values. The one engine-input bundle that exists is written to a gitignored private path for exactly this
  reason, and no claim here rests on it having been loaded.


## How to use this checklist

Each row is a practical request to the owner or publisher. A source is usable only when the sample and evidence columns are satisfied and the remaining decision is recorded. A candidate named in the source document stays a candidate until then.

The **Priority 0** rows come first because they affect several requirements at once:

1. the official ICE DXY identity and 05:00 Europe/London timestamp evidence;
2. a historical pre-release consensus archive;
3. historical official release-calendar vintages.

The remaining rows may be prepared independently. They do not wait for model coefficients, weights, thresholds or evaluation design.

## Priority 0 — evidence that unblocks several requirements

| Priority | Publisher / distributor and series or instrument | Existing access or file available | Sample needed to establish suitability | Publication / vintage evidence required | Coverage and warm-up limits | What the owner must supply | Remaining decision and responsible owner |
|---|---|---|---|---|---|---|---|
| P0-1 | ICE Data Indices — ICE U.S. Dollar Index (DXY) cash index; official history, methodology and, if licensed, intraday history | No official cash access. The ICE product page confirms the provider and proprietary rights; `D-04` is a broker `DXY.cash` CFD only; `D-03` "ice" bundle is 455/725 with `received_at_utc: null`; `D-09` is a contract scaffold. | 10 consecutive sessions with both endpoints at 05:00 Europe/London, one correction notice and one methodology version; if F13 is retained, the same sample at the finest print frequency available | Index identity and methodology version with effective dates; observation stamp convention; quote precision; publication/dissemination time; correction and vintage record; licence and redistribution terms | Requested period plus `max(K, L_RANGE, RV_WINDOW)` trailing observations; intraday grid only if the print frequency supports it; no endpoint substitution for a closed market | Publisher licence or entitlement, one exported sample with sha256 and row count, publisher contact, redistribution statement | `Q-01`, `TGT-01`, `TGT-02`, `TGT-05`, `CH-F11`, `CH-F12`, `CH-F13`; owner supplies access, Astra confirms identity and convention |
| P0-2 | Historical consensus archive for the named release families — CPI, PCE, NFP/Employment Situation, FOMC, GDP, retail sales, ISM, ECB. Distributor candidates only: Bloomberg ECO, LSEG I/B/E/S, Dow Jones Newswires, Econoday, Haver Analytics. The document names no source | No. `RAPIDAPI_KEY` is present but the configured Forex Factory host returns HTTP 403 "You are not subscribed to this API." `D-01` and `D-02` are reconstructions, not archived consensus; `D-05` event rows are sparse and dated 2026-06-22 | 3 releases across 2 named families, each with pre-release consensus, its as-of timestamp, first actual, prior value, unit and period | Archived survey record published before the release; aggregator/contributor identity; unit and period match; revision history; access and redistribution terms | Full requested event history plus the earlier-only standardisation warm-up; no current-consensus backfill; one consensus object per event component | Licensed archive or exported sample with retrieval times and sha256; rights statement; confirmation that no purchase is authorised without approval | `Q-05`, `LED-04`, `CH-F7`, `CH-F25`, `EV-05`; owner supplies archive, Astra confirms the consensus definition |
| P0-3 | Historical official release calendars — BLS (CPI, Employment Situation), BEA (PCE, GDP), Census (retail sales), ISM (manufacturing/services), Federal Reserve (FOMC), ECB | Official BLS, BEA and Federal Reserve current and prior-year pages are readable (2026-12-01); `D-06` has 23 FOMC statement events only, `partial_staged`; CPI, PCE, retail sales, ISM and GDP are not staged | Two consecutive months of schedules per family, one reschedule notice, and the IANA offsets for each scheduled instant | Schedule publication or vintage time; effective-dated schedule; coverage/universe state; reschedule record; actual release time where known | All requested sessions plus the declared lookback and lookahead; freshness governed by the schedule vintage known at t0, not a short age cut-off | Archived schedule pages or a vendor calendar export with retrieval timestamps and sha256; no purchase unless separately authorised | `Q-06`, `CH-F23`, `CH-F24`, `EV-01`, `EV-03`; owner supplies archive, Astra confirms the event universe |

## Remaining sources — can be prepared independently

| Priority | Publisher / distributor and series or instrument | Existing access or file available | Sample needed to establish suitability | Publication / vintage evidence required | Coverage and warm-up limits | What the owner must supply | Remaining decision and responsible owner |
|---|---|---|---|---|---|---|---|
| P1 | Cboe Global Markets — VIX index official daily close; FRED `VIXCLS` is a redistributor | Official Cboe `VIX_History.csv` is public (HTTP 200, 475,420 bytes, coverage to 2026-11-30); the 2026-11-27 close 23.81 matches FRED `VIXCLS`; `D-03` vix 725/725 reconstructed, every `received_at_utc` null | 5 consecutive official closes, one holiday-adjacent session, and the FRED series for the same dates | Cboe end-of-day publication clock; official close versus FRED daily-close distribution; correction history | Requested period plus the VIX change lookback; no intraday quote assumption | Confirm redistribution rights; the hash-checked sample already exists in `06_SOURCE_ACCESS_EVIDENCE.md` | `A-01`, `CH-F1`, `CH-F14`; Astra confirms the authoritative close |
| P1 | U.S. Treasury / FRED / ALFRED — H.15 `DGS2`, `DGS10`, `DGS3MO`; `DTB3` as a separate bill series | FRED/ALFRED key present; `DGS2` and `DGS10` map to H.15 release 18; ALFRED has 5,160 vintage dates for `DGS10`; Treasury official 2026 CSV has 228 rows; `D-03` front 725/725 and spread 697/725 reconstructed; `D-05` partial | 5 business days including one revised vintage, plus the ALFRED vintage ids | H.15 release time; publisher of record; ALFRED vintage identity; day-count and constant-maturity convention | Requested period plus `K`; only the previous business day's print is usable at 05:00 London | Confirm the source plan and rights; the hash-checked sample already exists. No technical publisher question remains | `A-02`, `CH-F2`, `CH-F18`, `CH-F21`; Astra confirms publisher and archive |
| P1 | U.S. Treasury real yield curve / FRED — `DFII10`, optional `DFII5`; FRED maps `DFII10` to H.15 release 18 and cites the Treasury real-yield methodology | FRED/ALFRED key present; `DFII10` maps to H.15 release 18; `D-03` real 725/725 reconstructed; `D-05` partial | 5 business days including one revised vintage | Real-curve methodology and effective dates; FRED/ALFRED vintage identity; publication clock | Requested period plus `K`; matched nominal legs where a breakeven basis is selected | Confirm the source plan and rights; the hash-checked sample already exists. No technical publisher question remains | `A-03`, `CH-F4`, `CH-F20`; Astra confirms the publisher-of-record correction |
| P1 | Deutsche Bundesbank or ECB — German 2Y (Schatz) or a named euro-area 2Y; convention must match the US leg | `D-05` `de_2y` to 2024-12-30 (1,798 rows), not an H1 bundle; follow-up: exact `BBSIS.D.I.ZST...R02XX...` spot series and nine-row 2024-01-02 to 2024-01-10 sample present | Nine-row sample present; confirm the publication zone and full-history vintage | Curve type (Svensson spot or `ZAR` derived yield), day-count, compounding, release clock and per-leg calendar | Requested period plus `K`; asynchronous legs recorded, not erased | Confirm the exact convention and rights; a sample already exists | `Q-04`, `CH-F3`, `CH-F19`; Astra and coordinator |
| P1 | ICE Data Indices / FRED — ICE BofA US High Yield OAS, `BAMLH0A0HYM2` | FRED key present; `BAMLH0A0HYM2` maps to the ICE BofA Indices release; five-row sample recorded; **FRED observations start 2023-12-01 and cover 2024-12-01 plus warm-up**; no H1 bundle; `D-05` not re-measured | 5 days including one index restatement; direct ICE BofA history only if rights require it or a longer window is chosen | Rating, maturity, index composition and version; publication and vendor dissemination; rights | Requested period plus `K`; release age recorded | Confirm the FRED/ICE storage and derived-publication rights; direct history is not a coverage requirement for this two-year window | `CH-F22`; owner supplies rights, Astra confirms the index |
| P1 | LBMA gold auction, CME gold futures, or a named bullion venue — no Coinbase XAU-USD substitution | `D-03` gold 0 original; the GLD proxy is rejected; follow-up: LBMA Gold Price administered by IBA, with CME gold futures as a **separately specified alternative** | 5 sessions plus one roll or auction notice | Auction time (10:30/15:00 London), contract/roll convention, unit, venue and IBA entitlement | Requested period plus `K`; no derivative-for-spot substitution | Instrument choice and IBA/CME licence quote; no public price | `CH-F6`; Astra confirms the instrument |
| P1 | Nasdaq / Invesco / CME — QQQ ETF official close, Nasdaq-100 index, or NQ futures | `D-03` qqq 725/725 but a legacy identity mismatch; follow-up: Invesco QQQ official fund data, Nasdaq-100 or CME NQ | 5 sessions plus one distribution or corporate action | Official close/NAV or index/futures convention at 4 p.m. ET; identity of the instrument | Requested period plus `K`; QQQ, Nasdaq-100 and NQ are not interchangeable | Instrument and historical-export entitlement; no confirmed public full-history file | `CH-F10`; Astra confirms the instrument |
| P2 | Federal Reserve Board — H.10 broad dollar index `DTWEXBGS`; explicitly not DXY | FRED/ALFRED key present; H.10 publishes Mondays at 4:15 p.m.; five-row sample recorded; `D-03` broad 564/725 reconstructed | 3 weekly releases including one revision | Monday 16:15 ET release clock; weekly coverage; revision history | Requested period plus `K`; the newest release stays current for the week | No technical action; keep separate from the DXY target | `CH-F5`; Astra confirms it is a separate feature, not the label |
| P2 | Federal Reserve Board, NY Fed or a named academic model — term-premium estimate (for example ACM) | None | Model output and parameter vintage for 5 dates | Model version, as-of parameters, par/zero-coupon basis | Requested period plus the model lookback; no full-sample parameter fit | Model choice and period-available parameter export | `CH-F21`; coordinator owns the model choice |
| P2 | National central banks and statistical offices — foreign front-end panel | None | 5 days per proposed country | OIS or sovereign curve, tenor, publication clock, per-country vintage | Requested period plus `K`; country weights and aggregation rule declared | Country set, source choices and access confirmation | `CH-F19`; coordinator owns the panel |
| P2 | Federal Reserve — FOMC statements, projections, minutes and speeches | `D-07` archive and lexicographer, `staged_not_wired`, frozen 2026-11-14 | 3 dated documents plus the chosen prior comparator | Official release timestamps, document versions, extractor id/version, information boundary | Full event history; comparator window declared | Comparator decision, extractor version and access confirmation | `A-04`, `CH-F8`, `LED-10`; coordinator owns the text feature |
| P2 | CFTC, CME or OCC — positioning, open interest or options skew | None | 3 weekly reports with publication timestamps | Report date versus publication time; contract, tenor, delta and orientation | As declared by the source; no release-distance substitute | Source selection and access confirmation | `A-05`, `CH-F16`, `EV-07`; owner and coordinator |
| P2 | BLS, BEA, Census, ISM and Federal Reserve — official actuals, first prints and revisions | `D-05` 107 event rows to 2024-01-31 and 22 snapshots; needs re-measurement; follow-up: current ISM Manufacturing/Services reports and 10:00 a.m. EST first/third-business-day clocks are public, historical access unresolved | 3 events each with first print and one revision | Release time, first-print identity, revision archive and revision time | Full event history plus the earlier-only scale warm-up | Archive access and a sample; no current-value backfill | `EV-01`, `EV-05`, `EV-06`; owner supplies archive, Astra confirms components |
| P3 | Economic calendar vendor — an alternative to official schedules, for example Bloomberg, FactSet or Econoday | `D-06` partial FOMC only | 2 months of schedules plus one reschedule | Schedule vintage timestamps, coverage state and publication time | Requested sessions plus lookback/lookahead | Licence and exported sample | `CH-F23`, `CH-F24`; owner supplies rights, Astra confirms universe |

## Rules applied to every row

- A candidate named in the source document is not promoted by this checklist.
- A sample is evidence of suitability, not the dataset. It must be bounded, hash-recorded and kept outside the evaluation sample.
- `received_at_utc: null` in an existing bundle means no receipt, so it cannot establish publication or availability.
- No purchase, API-credit spend, overage, licence acceptance or redistribution is authorised.
- A missing sample leaves the source `PROPOSED_PENDING_SAMPLE_VERIFICATION`; it does not become a zero, a proxy or a guess.
- Coverage and warm-up are expressed against the requested period, not against the existing warehouse dates.
- The requested period and the achieved coverage are recorded separately. A source that covers less does not move the requested bounds.
- Unresolved model coefficients are not a universal blocker: adapters may be prepared for a named source, but they may not use an unconfirmed source or invent a value.

## Evidence record required with each returned sample

| Field | Required |
|---|---|
| Publisher and distributor | Named, with the role of each |
| Series or instrument | Exact id, name, unit, currency and frequency |
| Request | URL or API request, retrieval time and operator |
| Payload | File name, bytes, sha256 and row count |
| Coverage | First and last observation, count, gaps and holidays |
| Clocks | Observation, publication, first public, dissemination and receipt where available |
| Vintage | Revision id or archive id for every observation |
| Rights | Licence, redistribution and storage terms |
| Decision | Requirement ids served, remaining question and responsible owner |

## Current position

Nothing in this checklist is approved. The target remains unresolved, the source plan remains proposed and bulk collection remains disabled. The requested period is fixed at **2024-12-01 to 2026-11-30**. The next gate is `SOURCES_RESOLVED`, and it opens only when the source plan version, access terms and sample evidence are recorded.


The 2026-12-01 evidence read in `06_SOURCE_ACCESS_EVIDENCE.md` narrows the position: official ICE cash
access is absent but a direct licensing route and `NYICDX` record are identified; the configured Forex
Factory path returns HTTP 403 and Trading Economics documents a point-in-time route that still needs a
sample; official schedules are readable and dated captures prove prior schedules and one 2013 BLS
reschedule, but there is no general publisher vintage API; FRED/ALFRED, Treasury and Cboe public series are
readable, and FRED `BAMLH0A0HYM2` observations from 2023-12-01 cover the two-year window plus warm-up.
None of those findings approves a source.

## Update 2026-12-10 — what changed, per source

Detail in `27_FRAME_REBUILD_AND_IMPORT_20261210.md`. Only the storage lane moved; no approval is implied.

| Source | Position on 2026-12-10 |
|---|---|
| Federal Reserve H.15 / H.10 (via FRED) | **stored**: `us_3m_yield`, breakevens, EFFR, SOFR and the eight H.10 series, 13,567 rows, lane `PUBLIC_GOVERNMENT_DATA` |
| Bundesbank 2Y (`ZAR`) | already stored, 2018-01-02..2026-11-30; nothing new imported |
| FRED third-party redistributions (Cboe VIX, ICE BofA, Nasdaq-100, S&P 500) | **not stored**; retrieval is not a storage right, and each lane is still `UNRESOLVED` or permission-gated |
| ICE cash DXY | unchanged: licence required, not requested. The broker proxy lane `USD-L1-25F-PROXY-DXY-v1.0.0` stands in, marked non-official |
| IBA / LBMA gold | unchanged: licence required, not requested |
| Broker tape (FTMO `DXY.cash`) | cause of every named gap now attributed from the bytes: 96 Fridays are the **model window**, the 16 June sessions are an **export hole**, 6 are **half-days**, 5 are **venue closures** |
| Calendar / consensus | unchanged: no point-in-time consensus, so F7/F25 stay unresolved |

## Update 2026-12-10 (later) — the four facts this checklist no longer states

`29_FACTOR_CHECKLIST_REFRESH_20261210.md` refreshes the 25-row checklist from current evidence and withdraws
the superseded next actions. Four rows of the table above move, and are kept here rather than rewritten:

| Source | Position after the refresh |
| --- | --- |
| Gold | **instrument approved**: OANDA XAU/USD bound by `H1-A03` (2026-12-10), 514 of 521 sessions; the licence lane is still empty, so the row is amber and still not packaged |
| ICE cash DXY | **proxy approved**: FTMO `DXY.cash` as `PROXY_BROKER_DXY` for this variant by OD-6 (2026-12-10); no ICE enquiry is needed and none is open, and no broker lane is recorded in the rights matrix |
| ICE BofA HY OAS | **retrieval succeeded, storage refused**: `BAMLH0A0HYM2` answered on 2026-12-10 with 528 in-window rows and the importer withheld it on `ICE_WRITTEN_PERMISSION_REQUIRED` |
| F17 data-quality gate | **no external source**: CH-F17 is `FIXED` and reads the gatherer's own states, so no provider, licence or collection is involved |

All four keep their register requirement `UNRESOLVED`: an approved instrument is not a satisfied requirement, a
storage right or a packaged morning.

