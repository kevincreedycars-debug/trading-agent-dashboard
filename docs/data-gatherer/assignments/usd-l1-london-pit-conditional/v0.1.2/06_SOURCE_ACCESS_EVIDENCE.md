# Source access evidence — 2026-12-01

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2
**Status:** `PROPOSED_PENDING_SAMPLE_VERIFICATION` — this is evidence, not source approval.
**Period:** `FIXED_RANGE`, **2024-12-01 to 2026-11-30** (first session 2024-12-02, 521 weekday starts).
**Boundary:** read-only checks and bounded samples only. No purchase, no new licence, no API-credit
spend, no workflow deployment, no bulk collection and no warehouse write. The requested period is
fixed and is not shortened to match any sample below.

**v0.1.2 integrity note.** The numeric samples and hashes in this file are the v0.1.1 evidence,
retained unchanged. Sections 2.5, 2.6, 3 and 5 carry v0.1.2 corrections from `07_SOURCE_DECISION_SHEET.md`.
The v0.1.1 folder remains byte-preserved.


## 1. What was run

- Credentials were read through `scripts/local-credentials/get-secret.ps1`; values were never printed.
  `FRED_API_KEY`, `RAPIDAPI_KEY`, `ALPHA_VANTAGE_API_KEY` and `OANDA_API_TOKEN` are present.
- New read-only adapters were added under `lib/data_gatherer_adapters/` (`fred`, `treasury`,
  `forex_factory`, `dxy_guard`) and tested without network access.
- FRED/ALFRED: 6 series metadata pairs, 6 five-row observation windows, 1 vintage-date list and 1
  vintage matrix.
- Treasury: 1 official daily yield-curve CSV read (228 rows).
- Cboe: 1 public VIX history CSV read; only five rows stored.
- Forex Factory: 1 bounded request for 2024-01-11; it returned HTTP 403.
- Official calendars: BLS CPI, BLS Employment Situation, BEA schedule and the Federal Reserve FOMC
  calendar were read; prior-year pages were checked for HTTP 200.
- ICE: 1 official product page read. The local broker bundle was read as a file; its raw tape is not
  present in this checkout.

Samples are evidence slices, not a dataset. They are stored under `acquisition/samples/` with hashes.
None of the dates below is the requested period.

### 1.1 Follow-up reads on 2026-12-01

The second pass stayed read-only and added no account, trial, subscription, enquiry or purchase:

- Trading Economics: public point-in-time, snapshot, response-field and API-pricing documentation.
- ICE: Currency Indices, the public Index Catalogue, Index Solutions, the listed index agreements, ICE
  Consolidated History and the contact page. The catalogue was reduced to one bounded row extract.
- Official calendars: BLS, BEA and Federal Reserve pages, plus dated Internet Archive captures of the
  same official pages and the official release archives for the sampled events.
- Remaining sources: Bundesbank statistics/API documentation, LBMA/IBA gold price page, Invesco QQQ,
  ISM PMI reports, FRED/ALFRED terms, Cboe VIX history and Treasury daily rates.
- FRED/ALFRED: vintage-date availability for `DGS2`, `DGS10`, `DFII10`, `DTWEXBGS`,
  `BAMLH0A0HYM2` and `VIXCLS`.

No source is approved by this pass. The period is fixed at 2024-12-01 to 2026-11-30 and no bulk collection started.


## 2. Source decision table

| # | Requirement(s) | Exact publisher / series or instrument | Access already exists? | Bounded sample and what it proves | Remaining limitation | Specific owner action |
|---|---|---|---|---|---|---|
| P0-1 | `TGT-01`, `TGT-02`, `TGT-05`, `CH-F11`, `CH-F12`, `CH-F13` | ICE Data Indices, LLC — U.S. Dollar Index cash index. `DX` is the futures contract, not the cash index. | **No official cash access in this checkout.** The public ICE page is readable, but no licensed history or export is present. | ICE product page 194 (HTTP 200) establishes the official provider, `DX` contract, proprietary rights and the futures settlement convention (14:59–15:00 Eastern). The local `DXY.cash` bundle has 455/725 returns at 05:00 London, but is a broker CFD, `official_cash_dxy: false`, `received_at_utc: null`, and its raw tape is absent. | No official cash history, methodology version with effective dates, cash-index stamp convention, correction record or 05:00 London sample. A futures or broker print cannot substitute. | Supply ICE Data Indices entitlement, the exact cash series, methodology/stamp/rights and a 05:00 Europe/London sample, or confirm the official lane stays blocked. No purchase is authorised. |
| P0-2 | `LED-04`, `CH-F7`, `CH-F25`, `EV-05` | Historical pre-release consensus archive. The source document names no vendor. | **No.** `RAPIDAPI_KEY` is present, but the configured Forex Factory host returns HTTP 403 “You are not subscribed to this API.” | One request for 2024-01-11 returned no rows. It proves the credential exists but the calendar/consensus subscription does not. | No archived consensus, no as-of timestamp, no first-print identity. A current vendor `forecast` field would not prove what was known before the release. | Supply a licensed archived-consensus export with pre-release timestamps, or approve opening a vendor subscription; do not purchase without approval. The consensus definition remains a source/model decision, not a technical guess. |
| P0-3 | `Q-06`, `CH-F23`, `CH-F24`, `EV-01`, `EV-03` | BLS CPI and Employment Situation, BEA PCE/GDP, Federal Reserve FOMC calendars. | **Yes, current and prior-year pages.** No vendor needed for the page read. | Exact rows were captured: CPI Nov. 10 2026 08:30 AM, Dec. 10 2026 08:30 AM; Employment Nov. 06 2026 08:30 AM, Dec. 04 2026 08:30 AM; BEA PCE/GDP Dec. 23 2026 8:30 AM; FOMC 2027 dates. BLS 2024/2025 pages and BEA 2025/2027 pages return HTTP 200. | The pages are current renderings, not dated schedule vintages. There is no as-of timestamp, effective-dated version or reschedule log, so they cannot prove what the calendar said before a historical release. | Supply archived schedule snapshots or a vendor export with schedule-vintage timestamps and at least one reschedule. Confirm the event universe separately. |
| P1 | `CH-F2`, `CH-F4`, `CH-F18`, `CH-F20`, `CH-F21`; `A-02`, `A-03` | FRED/ALFRED `DGS2`, `DGS10`, `DFII10`; U.S. Treasury daily yield curve. | **Yes.** FRED key present; Treasury CSV public. | FRED maps all three series to release **H.15 Selected Interest Rates** (release 18). ALFRED has **5,160 vintage dates** for `DGS10`; a 20-column vintage matrix was read. The 5-day sample includes the 2026-11-26 null (Thanksgiving) rather than filling it. Treasury’s official 2026 CSV has 228 rows (first 11/30/2026, last 01/02/2026). H.15 is posted daily at **4:15pm**; H.10 on Mondays at **4:15 p.m.** | No value revision was found in the tested 2024 and 2020 windows, so a revised-vintage example is not available for `DGS10`; the archive itself is present. FRED/ALFRED redistribution terms and the warehouse re-measurement remain open. | No owner action is needed on publisher identity: the official metadata establishes H.15/H.10 and the 4:15pm release. Confirm the source plan and rights. Do not ask for a technical choice that the official series metadata already answers. |
| P1 | `CH-F1`, `CH-F14`; `A-01` | Cboe Global Markets — official VIX daily close (`VIX_History.csv`). | **Yes, public CSV.** | HTTP 200, 475,420 bytes, coverage 1990-01-02 to 2026-11-30. The 2026-11-27 close is **23.81**, exactly the FRED `VIXCLS` value in the same sample. | Redistribution rights are unresolved; no intraday VIX assumption is made. | Confirm redistribution rights and record Cboe, not FRED, as the official close. This resolves the identity question technically; it is not a model choice. |
| P2 | `CH-F5` | FRED `DTWEXBGS` — Federal Reserve H.10 nominal broad dollar index. | **Yes.** | Five daily observations from 2026-11-23 to 2026-11-27 (124.0404, 123.9998, 124.1034, null, 123.9881). H.10 release is Mondays at 4:15 p.m. | This is explicitly **not DXY**; it is a separate feature. | No technical action. Keep it separate from the official DXY target. |
| P1 | `CH-F22` | FRED `BAMLH0A0HYM2` — ICE BofA US High Yield Index Option-Adjusted Spread. | **Yes.** | Five daily observations from 2026-11-23 to 2026-11-27 (3.63, 3.72, 3.77, 3.77, 3.68); release mapped to **ICE BofA Indices**. | Index composition, rating/maturity basis and redistribution rights remain unresolved. | Confirm the ICE BofA licence/redistribution term; this is a rights decision, not a series-identity question. |

Sections 2.1–2.6 update this table. Where they differ, the later section controls; the table is retained to
show the original Priority-0 read.

## 2.1 Trading Economics — point-in-time calendar route

**What is documented.** Trading Economics publishes a calendar endpoint described as point-in-time:
“events exactly as they appeared on a specific date, preserving the original values before any subsequent
revisions.” The documented endpoint is a country/indicator route with an `initDate`/`endDate` date range.
The response fields are `Date`, `Forecast`, `TEForecast`, `Actual`, `Previous`, `Revised` and `LastUpdate`.
`Forecast` is the consensus; `LastUpdate` is the most recent update or insertion of the record. There is no
`forecast_as_of`, `consensus_as_of`, `vintage_id` or schedule-vintage field.

**What that establishes, and what it does not.** It establishes a plausible route to historical event rows
and possibly the original forecast. It does not establish that `Forecast` is the value known before the
release, that `LastUpdate` is the pre-release publication time, that revisions are stored as separate
records, or that a reschedule has a dated version. The date range is an event-date filter; the page does not
document a cut-off-instant query. The snapshot endpoint describes a “momentary view” of current data, and
the updates route returns recent modifications (`CalendarId`, `Country`, `Event`, `LastUpdate`), not a
value history.

**Access and cost.** No public numeric price was found. The pricing page says the subscription price
depends on features, request volume and distribution; a trial is limited to 100,000 data points and 100
requests. No public data-licence page was found; the public privacy policy is not a data licence. A written
subscription agreement is required for Supabase storage and derived publication.

**Verdict.** `POSSIBLE_BUT_UNPROVEN`. A short written confirmation and a three-release sample are required
before it can replace Forex Factory as the consensus candidate. No account, trial or paid call was made.

## 2.2 ICE DXY — concrete acquisition routes and exact enquiry

**Official identity.** ICE’s Currency Indices page lists `DXY` as the “ICE U.S. Dollar Index”. The public
Index Catalogue carries the cash-index record `NYICDX | ICE US Dollar Index | FX | ICE FX Index Family`.
The `DX` futures page remains a futures contract, not the cash index; its settlement window is 14:59–15:00
Eastern. No public ICE page states a cash-index 05:00 Europe/London stamp.

**Routes identified (none entitled):**

1. **ICE Data Indices direct licence** through ICE Data Services / Index Solutions. The public agreements
   page lists the Index Data and Custom Index Services terms, the Global Index Feed terms, iNAV terms and a
   Snowflake sample-data agreement. This is the primary route.
2. **ICE Index Platform**, described as full access to top-level and constituent index data for the ICE
   Data Indices universe. DXY history, export format and intraday frequency must be confirmed.
3. **ICE Consolidated History / ICE Connect Enterprise API**, described as historical end-of-day and
   intraday OHLC bars with intervals as granular as one minute and up to 30+ years across hundreds of
   exchanges. The page does not state that the cash DXY index is included.
4. **Authorised redistributor** — no authorised redistributor is named on the retrieved public ICE pages.
   A Bloomberg, LSEG or FactSet terminal display is not evidence of a bulk export or redistribution right.

**Public cost.** No numeric cost is published for any route. A written quote is required. No enquiry has
been sent.

**Exact enquiry and sample requirements** are recorded in `acquisition/samples/ice-dxy-acquisition-options.json`.
The request asks for: the exact cash-index identifier; history and frequency; methodology and version
effective dates; calculation and dissemination clocks; whether an official 05:00 London value exists;
separate rights for private research, Supabase storage, derived publication and raw redistribution; a
10-session sample with both endpoints at 05:00 London, one correction and one methodology version; and a
quote. It explicitly prohibits substituting DX futures, a broker CFD, `DTWEXBGS` or a 3 PM New York / 4 PM
London close.

**Verdict.** `DIRECT_ROUTE_IDENTIFIED_NOT_ENTITLED`. Owner access and spending approval are required.



## 2.3 Calendar evidence — occurrence versus prior schedule

A current historical calendar page is not proof of both. The pass separated:

- **Proof the event occurred**: an official release archive or statement with a dated release line.
- **Proof of the schedule known before the cutoff**: a dated capture of the official schedule, with the
  page’s last-modified value, captured before the event.
- **Not proof of either**: a current page that has been re-rendered after the event.

**Worked reschedule — BLS Employment Situation, September 2013.**

| Evidence | Timestamp | What it shows |
|---|---|---|
| Dated capture of the BLS October 2013 schedule | captured 2013-08-31; page last modified 2013-07-31 | “4 Employment Situation September 2013 08:30 AM” — originally 2013-10-04 |
| Dated capture after the original date | captured 2013-10-06; page last modified 2013-09-12 | The page still displayed 2013-10-04; a capture alone cannot distinguish stale from valid |
| Dated capture after the change | captured 2013-10-18; page last modified 2013-10-17 | “22 Employment Situation September 2013 08:30 AM” — changed to 2013-10-22 |
| Official release archive | `empsit_10222013.htm`, dated 2013-10-22 | BLS actually published on 2013-10-22 |
| Current 2013 page | last modified 2013-12-03 | Confirms the final date only; not the pre-change schedule |

**Normal scheduled cases.** A 2023-12-05 capture of the BEA schedule (page last modified 12/4/23) shows
“Personal Income and Outlays, November 2023 December 22 08:30 AM”; the official BEA release says
“EMBARGOED UNTIL RELEASE AT 8:30 a.m. EST, Friday, December 22, 2023”. A 2024-01-02 capture of the FOMC
calendar (last update 2023-12-13) shows “January 30-31”, with the note that dates are tentative until
confirmed; the official statement is dated January 31, 2024 and says “For release at 2:00 p.m. EST”.

**Limitations.** No publisher-hosted general schedule-vintage API was found for BLS, BEA or the Federal
Reserve. The prior-schedule evidence relies on dated Internet Archive captures, not a publisher-issued
vintage file. The sample covers three events, not the complete universe or every reschedule. The BEA 2023
schedule URL now shows current tabs rather than 2023 rows. The event universe, component definitions,
importance classes and IANA offsets remain owner/Astra decisions.

**Verdict.** `PARTIAL_EVIDENCE_DATED_CAPTURES_AND_OFFICIAL_RELEASES`. The proof method is now established;
a complete schedule-vintage archive is not.

## 2.4 Rights — four separate lanes

Rights are recorded per lane: retrieval/private research, storage in Supabase, public raw redistribution,
and publication of derived results/status. Public readability is not a storage or redistribution right.
The detailed matrix is `acquisition/samples/rights-lane-matrix.json`.

| Source | Retrieval / private research | Supabase storage | Public raw redistribution | Public derived results/status |
|---|---|---|---|---|
| ICE DXY cash | Licence required | Licence required | Written consent | Written consent |
| ICE BofA HY OAS | FRED terms plus ICE permission | ICE written permission | Prohibited without ICE permission | Unresolved |
| FRED/ALFRED | Personal, non-commercial, attribution | Unresolved for non-personal or third-party series | Not as a unique or substitute product | Unresolved for commercial use |
| U.S. Treasury | Public government data | Public government data | Public with no endorsement | Public with no endorsement |
| Cboe VIX | Public file under website terms | Unresolved | Unresolved | Unresolved |
| BLS / BEA / Federal Reserve | Public government data | Public government data | Public with attribution | Public with attribution |
| Trading Economics | Subscription contract | Subscription contract | Priced by distribution term | Subscription contract |
| Bundesbank | Free use subject to terms | Free use subject to terms | Free use subject to terms | Free use subject to terms |
| LBMA Gold / IBA | IBA licence | IBA licence | IBA licence | IBA licence |
| Invesco QQQ / Nasdaq-100 | Fund data public; index marks licensed | Unresolved | Unresolved | Unresolved |
| ISM PMI | Public reports under ISM terms | Unresolved | Unresolved | Unresolved |

**Specific unresolved questions.** Does the ICE contract allow internal storage or only display? Does it
allow derived features and model status without raw values? Do FRED’s non-commercial terms permit a private
Supabase research store? Can FRED third-party copyright series be stored? Does Cboe permit storage of the
public VIX file and derived publication? Does Trading Economics permit Supabase storage and derived
publication, and at what distribution price? Does the IBA gold licence separate internal storage from raw
redistribution? Does ISM permit historical storage and derived publication, and at what fee?

**Policy.** Public raw redistribution is not a blanket prerequisite for private collection. Storage and
derived publication are separate decisions. A source may be usable for private research while remaining
unusable for public raw redistribution.

## 2.5 Historical availability versus current release schedule

These are deliberately separate columns. A current publication time is not a historical availability
record, and one matching value is not full-history equivalence.

| Source | Current release schedule | Historical availability evidence | What is still unproven |
|---|---|---|---|
| FRED `DGS2` / `DGS10` / `DFII10` | H.15, daily 4:15 p.m. | ALFRED reports 5,161 / 5,160 / 5,142 vintages, earliest 2005-06-28 / 2005-06-28 / 2005-10-12 | No revised-vintage example was found in the tested windows; full release-time history is not established |
| FRED `DTWEXBGS` | H.10, Mondays 4:15 p.m. | 409 vintages from 2019-02-04; observations from 2006-01-02 | The archive starts later than the observation history; current schedule is not a vintage record |
| FRED `BAMLH0A0HYM2` | ICE BofA Indices release | 784 vintages, but **FRED observation start is 2023-12-01** | Full history is absent from this FRED series, but it **covers the two-year window (from 2024-12-01) plus warm-up (from 2024-11-04)**. Direct ICE BofA history is therefore not required on coverage grounds; rights and terms remain open. |
| FRED `VIXCLS` | Cboe daily close redistributed by FRED | 3,983 vintages from 2010-11-22; observations from 1990-01-02 | One 2026-11-27 close matches Cboe; that does not establish full-history equivalence or a vintage for every date |
| U.S. Treasury daily curve | Official daily table; 2026 CSV has 228 rows | Treasury publishes year files and methodology-change notes (2008, 2021) | No observation-level revision/vintage archive was established; exact daily publication time is not captured |
| Cboe VIX | Official daily close; public `VIX_History.csv` 1990-01-02 to 2026-11-30 | Full public file; one date reconciled to FRED | No vintage/as-of archive; exact publication clock and redistribution rights unresolved |
| BLS / BEA / Federal Reserve | Current and prior-year schedules with printed times | Official release archives; dated captures prove prior schedule for the sampled events | No general publisher vintage API; complete event universe and all reschedules are absent |
| ICE DXY cash | Product/index pages; futures settlement 14:59–15:00 ET | No historical cash export | No history, cash stamp, methodology version or 05:00 London value |
| Trading Economics | Current calendar snapshot; point-in-time route advertised | No sample or contract | Whether `Forecast` is the pre-release value and whether schedule versions are retained |
| Bundesbank 2Y | Daily series updated each trading day | Exact `BBSIS.D.I.ZST...R02XX...` spot series and a nine-row 2024-01-02 to 2024-01-10 sample | Full-history vintage, exact publication zone and the spot-versus-yield convention |
| LBMA Gold | Auctions 10:30 and 15:00 London | History behind IBA licence | Licensed history, exact stamp and redistribution rights |
| Invesco QQQ | Fund data; 4 p.m. ET market return basis | Official fund page; no confirmed full-history export | Historical export and rights; QQQ versus index versus NQ decision |
| ISM PMI | Manufacturing first business day 10:00 ET; services third business day 10:00 ET | Current reports and past-month reports | Historical export, first prints/revisions and rights |

## 2.6 Remaining source checks — German 2Y, gold, QQQ and ISM

| Source | Concrete option | Documented coverage or clock | Access/cost | Status |
|---|---|---|---|---|
| German 2Y | Bundesbank `BBSIS` `D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`; related `ZAR` yield | Public SDMX API, CSV/SDMX, daily update; exact ZST key confirmed; nine-row sample present | Free under Bundesbank terms | `PUBLIC_SERIES_AND_SAMPLE_PRESENT_CONVENTION_DECISION_OPEN` |
| Gold | LBMA Gold Price administered by IBA; **CME gold futures are a separately specified alternative, not a replacement** | 10:30 and 15:00 London; no weekends/UK bank holidays | IBA licence; no public price | `IBA_LICENCE_REQUIRED_OR_SEPARATELY_SPECIFIED_CME_FUTURES_ALTERNATIVE` |
| QQQ | Invesco QQQ; Nasdaq-100; CME NQ | QQQ market return at 4 p.m. ET midpoint; instruments not interchangeable | No public full-history export or price | `OFFICIAL_FUND_DATA_IDENTIFIED_HISTORICAL_EXPORT_AND_RIGHTS_OPEN` |
| ISM | ISM Manufacturing and Services PMI | First and third business day, 10:00 a.m. EST | Public current reports; historical access and fee unresolved | `SCHEDULE_PUBLIC_HISTORICAL_ACCESS_AND_RIGHTS_OPEN` |

**Samples still needed.** The Bundesbank nine-row `ZST` sample is present; the `ZAR` nine-row sample, the exact publication zone and the spot-versus-derived-yield convention still need confirmation. Five gold sessions plus an auction/roll notice, five QQQ sessions plus a distribution/corporate action, and three ISM events with first prints and one revision are still absent. No sample was taken for those three sources in this pass.

## 3. What is established, what is still a decision

**Established from official pages and samples (no owner answer needed):**

- ICE Data Indices is the official provider. The cash-index record is `NYICDX` / “ICE US Dollar Index”;
  `DX` is a futures contract. No public page states a 05:00 Europe/London cash stamp.
- ICE offers a direct index-licence route, an index platform and historical market-data delivery; no
  public price, entitlement or authorised redistributor is stated.
- Trading Economics documents a point-in-time calendar route and a consensus `Forecast`, but no
  `forecast_as_of` field. Whether the pre-release value is preserved is unproven.
- ALFRED has 5,161 `DGS2`, 5,160 `DGS10`, 5,142 `DFII10`, 409 `DTWEXBGS` and 3,983 `VIXCLS` vintages.
  FRED `BAMLH0A0HYM2` observations now start at 2023-12-01.
- The exact Bundesbank `BBSIS.D.I.ZST...R02XX...` 2.0-year Svensson spot series is public; a nine-row
  2024-01-02 to 2024-01-10 sample includes explicit weekend no-value rows.
- BLS, BEA and the Federal Reserve publish current schedules and release archives. Dated captures prove
  the pre-cutoff schedule for the sampled events; the 2013 BLS case proves a reschedule.
- Cboe publishes the official VIX close; one 2026-11-27 close matches FRED. One match is not full-history
  equivalence.
- The configured Forex Factory host is not subscribed for the stored key.
- FRED’s own terms are personal, non-commercial and prohibit scraping/extraction; third-party copyright
  series require the owner’s permission.

**Still source-owner or adjudicator decisions:**

- ICE entitlement, cost, official cash export, cash-index stamp convention and rights.
- A historical consensus archive with pre-release timestamps and a written definition of `Forecast`.
- A complete schedule-vintage archive with effective dates, reschedules, event universe and IANA offsets.
- Rights per lane for FRED/ALFRED, Cboe, ICE BofA, Trading Economics, IBA gold, QQQ/Nasdaq and ISM.
- Direct ICE BofA history is **not required on coverage grounds** for the two-year window: FRED observations from 2023-12-01 cover 2024-12-01 plus warm-up. Rights/terms remain open.
- Bundesbank 2Y pairing convention: use `ZAR` for a spread against US `DGS2`; keep `ZST` for a separate zero-coupon model. Publication zone and full-history vintages still need confirmation; gold instrument; QQQ versus Nasdaq-100 versus NQ; ISM manufacturing versus services and components.
- Final confirmation of the source plan.

**Not source-access questions; not asked here:** RV grid/print frequency, range identity, surprise
scaling or consensus estimator, event-window choice, model coefficients and evaluation design. Those
remain coordinator or evaluation-owner decisions.

## 4. Evidence files

| File | Bytes | SHA-256 |
|---|---|---|
| `acquisition/samples/ice-official-page-evidence.json` | 2,362 | `af9442bb83f36d7830b334249d4dba1637cc74fb8af0bfc8f2bb9b8587e91bdb` |
| `acquisition/samples/dxy-broker-local-sample.json` | 12,247 | `f8f3ef11278831ff5afa9ab8045d09a2ddc7e40057c63389ad3f0f3ffdd2bf3a` |
| `acquisition/samples/consensus-access-probe.json` | 562 | `34980455456c477b6bb337205be3b99fcaa19884c452e298ca6bf734bb01f7b2` |
| `acquisition/samples/official-calendar-samples.json` | 4,255 | `25e7eab21d1ddcefa9cc8dd22a45df780b921116d93870cb4f51a287551e5dbf` |
| `acquisition/samples/fred-series-metadata.json` | 14,312 | `021c036cef2be6d519693ea4ea3776f28c08193655cbfbeef52175f08d4bfe15` |
| `acquisition/samples/fred-public-macro-sample.json` | 9,182 | `7646128019dc08aeacf85686da55f1000c7ed0430a72af711c97fe8efa7a87a4` |
| `acquisition/samples/fred-alfred-dgs10-vintage-sample.json` | 4,536 | `822d1988a549a1b72e8effd50b273f228c58b76011870e052417292f2b94a8be` |
| `acquisition/samples/treasury-yield-curve-sample.json` | 3,288 | `5e9b5917547d5c726a4a08d0bf524fafe58f0ec85622c87592e6ff0c0c8fb491` |
| `acquisition/samples/cboe-vix-history-sample.json` | 1,496 | `9417e3ed8a5d9d96fe090a5215d724cba6157923599934935bc2c6652e774874` |
| `acquisition/samples/fred-alfred-vintage-availability-sample.json` | 2,349 | `d1bd7d96521d425a54dcc18104304a5e1832ecdbdd0488abd068b2b33d5bf6cc` |
| `acquisition/samples/trading-economics-point-in-time-evidence.json` | 5,231 | `ff7f458975297e124b704f4bda3b6e61018bd04c1bfb23923b05925a4f44b3e4` |
| `acquisition/samples/ice-dxy-acquisition-options.json` | 7,253 | `06395074e7657eb14959120130db128871da7f9804b3223df2d51361352e6e54` |
| `acquisition/samples/ice-index-catalogue-dxy-row.json` | 997 | `2fdeacdc45116297d0899be60844bba9b66e98abee1380dcd098df1340943f87` |
| `acquisition/samples/calendar-vintage-evidence.json` | 6,321 | `50ae1551801d262199fabfd1aafc1023025a09efa11ab6d815194cdff459eea0` |
| `acquisition/samples/rights-lane-matrix.json` | 6,471 | `64c475c6794f9cfab310eec78d48af7412a202283c06df8f919206a4e8e2d62d` |
| `acquisition/samples/source-checklist-followup.json` | 6,401 | `cdab9814386638c05fc7e77f39361fc3b4c9232bb1af86cd18335981d66ad6fe` |
| `acquisition/samples/bundesbank-german-2y-sample.json` | 2,599 | `b56f6a7b8709fc56734a9979604531294ac501bb82be1745040b83a68235075e` |
| `acquisition/samples/bundesbank-german-2y-convention-sample.json` | 22,517 | `066515622422f5493f8a4d973c3f4156dea642c68c3c0c9f2d558995a489b561` |

## 5. What remains unchanged

The source plan is still `PROPOSED_PENDING_SAMPLE_VERIFICATION`, the target is still unresolved, the
requested period is fixed at 2024-12-01 to 2026-11-30, and bulk collection and source-plan finalisation
remain disabled. This evidence narrows what is missing; it does not approve a source or start a dataset.
The v0.1.2 corrections are in `07_SOURCE_DECISION_SHEET.md`; the first DGS2 component is planned and
fixture-tested in `08_FIRST_SLICE_PLAN.md`.
