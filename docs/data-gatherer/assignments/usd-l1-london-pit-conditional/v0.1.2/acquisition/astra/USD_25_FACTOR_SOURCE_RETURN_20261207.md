# Astra return: sources for the USD 25-factor backtest

**Research date:** 7 December 2026. **Return status:** source recommendations for sample verification, not collection approval. **Delivery:** owner manually returns this document to the data-gatherer VSC.

## 1. What to do next

Do not buy a collection of new subscriptions. Test the existing and free routes below, reuse compatible stored observations, and collect only confirmed gaps under recorded authorisation. Several factors share the same observations. They require separate calculations, not separate subscriptions.

The next practical batches are:

1. **Existing data:** reconcile the reported DGS2 version 6 and inspect the other stored series. Do not recollect the completed component just to produce a new progress report.
2. **Public source routes:** prepare nominal/real Treasury yields, broad-dollar data, Cboe VIX, Bundesbank yields and official release documents. Verify the specific storage terms and historical availability evidence for each route.
3. **Existing paid access:** test OANDA gold and Alpha Vantage QQQ before proposing LBMA, Nasdaq or CME purchases. Neither existing credential proves the exact product is available, but neither route should be rejected merely because it is a distributor.
4. **Harder sources:** resolve official ICE cash-index history, historical pre-release consensus, historical calendar changes, and the choice of safe-haven/positioning input. Keep these separate so they do not stop independent work.

**Important new finding:** FRED's published API terms contain explicit restrictions concerning API use for storing data and developing software/AI. The earlier assumption that private Supabase storage is automatically permitted is not established. Check applicable permissions before new API collection. Direct Federal Reserve/Treasury source routes are practical alternatives to investigate, not a way to evade FRED's terms. This does not authorise deleting existing evidence or declaring past collection unlawful. See S1 and S2.

## 2. Scope and evidence limits

| Identity field | Required value |
|---|---|
| Display name | USD 25-factor backtest |
| Asset | USD |
| Assignment / version | `usd-l1-london-pit-conditional` / `v0.1.2` |
| Model | `usd-layer1-challenger-v1` |
| Candidate | `USD-L1-LONDON-PIT-CONDITIONAL` |
| Requirements hash supplied | `7ed23d1d9b83e1641299e29ca88aec672dbca2e28993f42e1a7c758c2b31eab2` |
| Requirement population | 25 factor chains; 62 requirements including 37 cross-cutting requirements |
| Requested session starts | 521 weekdays, 2 December 2024 through 30 November 2026 |
| Final endpoint | 1 December 2026 at 05:00 Europe/London |
| Historical cohort | Retrospective reconstruction |

Each session ends at 05:00 on the next local calendar date. Earlier warm-up observations are calculation inputs, not additional scored sessions. Preserve all requested sessions, including those with incomplete inputs or unavailable labels.

This return uses the attached `13_ASTRA_SOURCE_RESEARCH_ASSIGNMENT_20261206.md` and public primary-source research. I have not queried your Supabase, accessed your credentials, inspected the current Git branch, executed n8n, or tested your actual paid entitlements. Stored counts and provider probes below are **reported by the supplied package**, not independently remeasured here. Documentation research is not a successful authenticated sample.

**FACT** means supplied evidence or cited primary documentation establishes the particular statement. **PROPOSAL** is my recommendation for review. **UNVERIFIED** means the remaining test or permission is named. Nothing here changes the requirements register, grants spending permission, or substitutes H1's requirements.

## 3. Corrections to carry back into the source plan

| Item | Correction and consequence |
|---|---|
| H.15 real yields | H.15 contains inflation-indexed constant-maturity yields, including 5-year and 10-year, sourced from Treasury. A-03's statement that it contains no real-yield column is incorrect. Keep originating publisher, release publisher and distributor separate. [S2] |
| 3-month bill | `DTB3` is a discount-basis bill rate. It must not be called investment-basis or silently treated as `DGS3MO`. [S2, S3] |
| Gold | The quoted CH-F6 allows a declared XAU/USD stream or a separately declared contract/auction. LBMA was a proposal, not an exclusive requirement. Test whether the existing OANDA instrument satisfies that stream definition before rejecting it. A broker CFD is not automatically physical bullion; confirm its exact specification. |
| QQQ | CH-F10 asks for a verified QQQ ETF payload with a frozen return convention. A requirement for fund NAV specifically has not been established. QQQ market close and NAV are different; an authorised distributor's ETF history may satisfy the former. |
| Alpha Vantage | The documentation offers raw daily data and an adjusted endpoint; a compact 100-row sample is not proof that the provider only has 100 historical rows. Full-history and premium access must be tested for the actual account. [S6] |
| OANDA probe | An account-list response proves that route works. It does not prove XAU/USD historical access, and does not prove a symbol called `DXY.cash` exists there. |
| Credit history | The FRED page describes a rolling three-year history restriction, not a permanently fixed start of 1 December 2023. Measure the actual oldest available observation before planning collection. [S9] |
| Official DXY clock | ICE cash-index methodology, rather than the futures settlement specification, is relevant. It documents intraday publication. A weekday 05:00 London observation is plausible within its schedule; actual historical stamps still need verification. Friday-to-Saturday endpoints are a genuine closed-market issue. [S7] |
| Historical calendars | “A complete archive has not been verified” is supported. “No complete archive exists” is not established by the supplied research. |
| FRED rights | Public-domain underlying observations and permission to use a particular distribution API are different questions. Do not treat private storage as automatically cleared. [S1] |
| Denominators | Remove the assignment's stray “other eight declared inputs” wording from this model's status. This return covers the 25 registered chains and their dependencies, not an inherited nine-input H1 denominator. |

## 4. Shared collection routes

Source identifiers S1–S13 below are labels within this research return, **not a new project registry**. Add accepted findings to the existing registration and source plan.

### S1. Existing FRED/ALFRED route: useful vintage evidence, permission needs checking

**Datasets:** `DGS2`, `DGS10`, `DGS5`, `DFII10`, `DFII5`, `DTB3`, `DTWEXBGS`, `VIXCLS`, `BAMLH0A0HYM2`, with only the series actually required selected. Use the existing adapter and documented observation/vintage endpoints. An ALFRED vintage date is not an intraday publication timestamp.

**Access evidence:** the package reports successful DGS2 and vintage probes and a sealed DGS2 component. It does not prove all listed series' original releases or rights.

**New rights finding:** the current legal page's additional API prohibitions (k) and (l) address software/AI development and storing/caching/archiving API content. These conflict with an unqualified assurance that this project's API-to-Supabase use is allowed. Check applicable written permission or obtain clarification before new API acquisition. Assess underlying-series copyright separately. Do not infer approval from a working key, a personal-use FAQ or an attribution label.

**Next action:** record the applicable terms and any existing permission; prepare direct-origin alternatives in S2. Do not silently mark all FRED-derived factors unavailable or replace vintage evidence with latest values.

Links: [API observations](https://fred.stlouisfed.org/docs/api/fred/series_observations.html), [vintage dates](https://fred.stlouisfed.org/docs/api/fred/series_vintagedates.html), [current legal terms](https://fred.stlouisfed.org/legal/).

### S2. Federal Reserve and Treasury directly: rates and broad dollar

**Exact data:** nominal constant-maturity 2/5/10-year yields, inflation-indexed 5/10-year yields; separately, the H.10 nominal broad dollar index represented by `DTWEXBGS`. FRED symbols are cross-references, not necessarily the direct publisher's download keys.

**Documented facts:** H.15 has both nominal and real yields and a business-day 16:15 release schedule. H.10 is released weekly, normally Monday 16:15, for the preceding business week, with holiday adjustments. These are different availability rules. The H.15 page inspected was dated 4 December 2026 with observations through 3 December: observation date cannot itself be used as release date.

**Method/coverage:** follow the release pages' XML/history/download links and Treasury nominal/real curve tables. Existing package samples establish recent Treasury access; sample the 2024 warm-up, 2025 and 2026 windows before claiming full coverage. Current historical downloads do not establish original vintages. Capture dated releases or admissible archive evidence where required.

**Rights:** the Board permits reuse of its own website information unless marked otherwise, with attribution. This does not grant rights over third-party material or the FRED API. Check Treasury's applicable source notice separately.

**Next action:** build a direct-source identity mapping and compare overlapping stored observations without overwriting provenance. Verify publication dates per row, not a fabricated observation-date-plus-clock rule.

Links: [H.15](https://www.federalreserve.gov/releases/h15/), [H.10](https://www.federalreserve.gov/releases/h10/), [Treasury rates](https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics), [Board reuse policy](https://www.federalreserve.gov/disclaimer.htm).

### S3. Three-month choice

**PROPOSAL:** retain `DTB3` if the requirement truly means a secondary-market Treasury bill; store its discount basis explicitly. If the intended feature is a constant-maturity yield comparison, propose `DGS3MO` as a different, declared choice. Do not convert or rename either without the calculation convention being approved.

Obtain historical levels from the appropriate H.15 category, with S1/S2 availability evidence. Test ten observations and units against the exact selected series. Nominal percentages converted to basis points require explicit calculation metadata.

Link: [DTB3 definition](https://fred.stlouisfed.org/series/DTB3).

### S4. Cboe VIX daily close

**Recommended source:** Cboe's `VIX_History.csv`, reached from its official historical-data page. It provides daily historical index data from 1990. Existing `VIXCLS` rows are reuse candidates, not proof of whole-history equivalence.

**Test:** compare the selected close field across at least ten dates including a holiday/early-close period; preserve discrepancies. Record when that close became available. A current CSV has no demonstrated original-vintage ledger. A single matching date is insufficient.

**Timing proposal:** use the latest eligible published close, not an invented live 05:00 London quote. K and the accepted publication evidence remain configuration decisions. VIX intraday history is a different requirement if chosen.

**Rights:** public download established; private automated storage and derived/public reuse need the applicable Cboe terms recorded. No premium VIX purchase recommended yet.

Links: [official historical data](https://www.cboe.com/tradable-products/vix/vix-historical-data), [methodology](https://cdn.cboe.com/resources/vix/VIX_Methodology.pdf).

### S5. German two-year yield: Bundesbank

**Preferred candidate:** `BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`, a two-year derived yield with annual coupon convention. Keep the `ZST` Svensson spot curve as a distinct instrument. An annual-coupon German yield is not automatically harmonised with a US Treasury yield.

**Retrieval:** official series downloads or the Bundesbank SDMX API. The package's tested ZST history and existing ZAR-labelled rows do not prove that every stored row belongs to the proposed ZAR series. The series page was dynamically loaded here; its full history was not independently downloaded.

**Test:** fetch metadata and ten bounded ZAR rows after permission checks; reconcile the 21 reported duplicate dates and `DE2Y_PLACEHOLDER` rows without deleting originals. Determine publication timezone and historical revision treatment.

**Rights:** Bundesbank's terms permit specified reuse of its own content with attribution, subject to exclusions. Record the applicable terms for this dataset; do not assume they cover external content.

Links: [series](https://statistiken.bundesbank.de/statistiken-en/timeseries/BBSIS/D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A), [official catalogue](https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-term-structure-on-listed-federal-securities-651570), [API documentation](https://statistiken.bundesbank.de/statistiken-en/help-991452?article=bundesbank-sdmx-web-service-api-991448), [terms](https://www.bundesbank.de/en/homepage/user-information/terms-of-use-642972).

### S6. Existing OANDA gold and Alpha Vantage QQQ

**Gold proposal:** test the account's exact `XAU_USD` instrument and historical candles using the existing OANDA collector. Confirm instrument class, units, bid/ask/mid convention, complete candles, timezone alignment and history depth. The package reports stored gold through April 2026, not confirmed full-window access. Do not treat account-list success as this test.

**Gold alternative:** LBMA Gold Price PM through an authorised IBA route if an auction is selected. That is a different measurement, at a particular auction time. Futures require their own contract/roll rules. GLD is a fund and remains unsuitable as an undeclared bullion substitute.

**QQQ proposal:** test Alpha Vantage `TIME_SERIES_DAILY` or `TIME_SERIES_DAILY_ADJUSTED` for symbol `QQQ`, with the declared return convention. Documentation distinguishes raw prices, adjusted close and corporate actions; adjusted access is premium and full-history entitlement needs checking. Freeze whether the feature measures price return or total return. Later corporate-action adjustments must not introduce future information into earlier features.

**Rights/test:** use the current account's existing allowance only after its applicability is checked; no new credits/overage. Compare a small historical QQQ sample and a distribution date. Alpha Vantage's personal-use terms include investment research/testing, but commercial/entity use has separate restrictions. OANDA account-specific data use/storage remains unverified. Keep raw data private until rights are established.

Links: [OANDA pricing documentation](https://developer.oanda.com/rest-live-v20/pricing-ep/), [official OANDA historical-candle sample](https://github.com/oanda/v20-python-samples/blob/master/src/instrument/candles.py), [Alpha Vantage API](https://www.alphavantage.co/documentation/), [Alpha Vantage terms](https://www.alphavantage.co/terms_of_service/), [LBMA data](https://www.lbma.org.uk/prices-and-data/lbma-precious-metal-prices).

### S7. Official ICE DXY cash: target and three factors

**Exact target:** ICE US Dollar Index cash, `DXY / NYICDX`; not `DX` futures, a broker CFD or the broad index. One authorised cash-history route should serve the label and F11–F13.

**New evidence:** ICE's indexed methodology describes one-second publication, with weekday operating hours encompassing ordinary 05:00 London observations. Its 2021 notice explicitly links DXY and NYICDX and establishes Friday 17:00 Eastern cessation and Christmas/New Year closures. The methodology PDF could not be fully opened by the retrieval tool; the official indexed extract and separate notice support this finding, not an actual historical data sample.

**Inference:** Saturday 05:00 London follows Friday's cessation. Under the existing exact-endpoint rule, affected Friday sessions can have an unavailable label. Keep them; do not substitute Friday close or Monday open.

**Next action:** inspect existing entitlements for official cash distribution first. Otherwise prepare an unsent request for a ten-session historical sample, quote precision, corrections, methodology versions, intraday depth, holidays and private storage/engine-use rights. No price or entitlement is verified. No purchase recommended before that sample.

Links: [methodology](https://www.theice.com/publicdocs/data/ICE_FX_Indexes_Methodology.pdf), [2021 publication-hours notice](https://www.ice.com/publicdocs/equity_indices/notices/DXY_ICE_FX_Indices_Methodology_Updates_20210311.pdf), [ICE contact route](https://www.ice.com/contact-us).

### S8. Term premium: New York Fed research data

**PROPOSAL:** Adrian–Crump–Moench (ACM) daily Treasury term-premium estimates, with an explicitly selected maturity, model version and parameter/estimation provenance. The New York Fed documents daily estimates extending back to 1961. A freely downloadable latest-history model estimate is not proof of what was known in 2024.

**Next action:** obtain the official download via its data page, inspect metadata and search for dated snapshots covering the requested period. The dynamic data page did not expose the workbook body here, so current complete coverage and vintage access remain unverified. If authentic historical estimates cannot be established, return the limitation to model review. Do not label a 10Y-minus-2Y slope as a term premium or silently fit a new model on the entire sample.

**Rights:** record the New York Fed's applicable research-data terms; do not transfer the Board's public-domain statement to a separate institution automatically.

Links: [data page](https://www.newyorkfed.org/research/data_indicators/term-premia-tabs), [official historical-series explanation](https://libertystreeteconomics.newyorkfed.org/2014/05/treasury-term-premia-1961-present/).

### S9. High-yield credit: ICE BofA OAS

**Candidate:** `BAMLH0A0HYM2`, ICE BofA US High Yield Index Option-Adjusted Spread. Its definition concerns below-investment-grade US-dollar domestic corporate debt and a Treasury reference curve; it is not a generic corporate yield or a bond ETF return.

The current FRED notes limit history to a rolling three years and describe internal-use restrictions. Check the requested October 2024 warm-up against the actual available start. This period may fit without buying an older archive, but rights through S1 and the underlying ICE terms remain separate tests.

**Next action:** verify coverage and release availability, record composition/methodology, percentage units and basis-point conversion. Do not replace OAS with `HYG` returns. Direct ICE access is an alternative if the existing route cannot support the permitted use, not an automatic purchase.

Link: [series and owner notes](https://fred.stlouisfed.org/series/BAMLH0A0HYM2).

### S10. Official economic releases and pre-release consensus

**First actuals:** use dated BLS Employment Situation/CPI releases, BEA GDP/personal-income-and-outlays releases and Federal Reserve releases for the selected event universe. Preserve original release text/tables, component, reference period, seasonal adjustment and unit. A current statistical API value may already be revised.

**NFP is available here:** nonfarm payroll employment change is a component of the BLS Employment Situation release. Register that exact component if selected; unemployment rate and payroll change are not interchangeable. It is not a 26th factor: it feeds the event/surprise factors.

**Consensus:** check existing stored pre-release captures and actual subscription entitlements first. Trading Economics is a candidate, not a proven solution. Its point-in-time documentation exposes `Forecast`, `TEForecast`, `Actual`, `Previous`, `Revised`, and update information; this does not by itself prove a forecast's historical pre-release value. The sample URL's event-date range is not a demonstrated knowledge-as-of selector.

**Required sample:** three releases spanning at least two event families and both ends of the requested period, each with original actual, forecast, forecast capture/publication instant, period and units, plus one revised release. Distinguish survey consensus from the vendor's own forecast. No trial or subscription is authorised.

**Free fallback proposal:** dated, pre-release public forecasts that explicitly identify the consensus source may establish individual observations, subject to reuse rights. Patchy articles are not a full archive and a single economist's forecast is not survey consensus. Missing cases stay missing; never use revised actual minus previous as “surprise”.

Links: [BLS archives](https://www.bls.gov/bls/news-release/), [Employment Situation archive](https://www.bls.gov/bls/news-release/empsit.htm), [BEA archive](https://www.bea.gov/news/archive), [Trading Economics documentation](https://docs.tradingeconomics.com/economic_calendar/point-in-time/).

### S11. Known event schedules and historical changes

**Route:** dated official BLS, BEA and Federal Reserve calendars, supplemented by archived captures and official reschedule notices. Add Census, ISM, ECB or other families only when the event universe requires them.

The supplied document names these eight family groups for review, not an already frozen component list:

| Family | Exact source route | Definition still to confirm |
|---|---|---|
| CPI | BLS dated CPI releases and schedule | Headline/core; monthly/yearly; adjustment |
| PCE | BEA Personal Income and Outlays releases | Headline/core price component and unit |
| Employment Situation | BLS dated employment releases | Payroll change, unemployment or other separately named components |
| FOMC | Federal Reserve meeting calendar and documents | Decision, statement, projections and conference as separate phases |
| GDP | BEA dated GDP releases | Advance, second and third estimates as separate releases |
| Retail sales | [Census advance-report archive](https://www.census.gov/retail/marts/historic_releases.html) and [schedule](https://www.census.gov/retail/release_schedule.html) | Headline/ex-auto/control component; original release versus revision |
| ISM | [Official report calendar](https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar/) | Manufacturing/services and component; historical first-print access/storage still unverified |
| ECB | [Official monetary-policy decisions](https://www.ecb.europa.eu/press/govcdec/mopo/html/index.en.html) | Included rate/statement/conference phases and relevance to this model |

Census provides dated historical reports, while current time-series downloads may incorporate revisions. ISM is a non-government source: its public calendar does not establish permission or full historical report access. ECB publication history does not by itself prove what its meeting schedule looked like at an earlier cutoff. Apply the same archive tests to all eight families.

**Method:** build effective-dated schedule records with event type/component, scheduled local time, IANA zone, known-from evidence, supersession and actual release. An official actual-release archive proves occurrence, not necessarily advance knowledge. A calendar downloaded today does not establish what the model knew yesterday.

**Test:** early-window and late-window events, one confirmed reschedule, a US/UK daylight-saving mismatch, and one holiday. A previously recorded 2013 reschedule proves the technique, not 2024–2026 coverage. Capture timestamps must precede the relevant session cutoff. Distinguish covered-and-empty from unknown coverage.

**Alternative:** a vendor archive with schedule-vintage evidence, only after its samples pass. Costs and access unverified. No need to buy before assessing the official/archive route.

Links: [BLS schedules](https://www.bls.gov/schedule/), [BEA release schedule](https://www.bea.gov/news/schedule), [Federal Reserve meeting calendars](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm), [Internet Archive capture-index documentation](https://github.com/internetarchive/wayback/tree/master/wayback-cdx-server).

### S12. Federal Reserve text

**Route:** official statements, projections, minutes and speeches, with release timestamps and immutable document hashes. Reuse the package's reported D-07 archive after checking its document identities and clocks. Public official documents offer a source route; they do not specify a scoring algorithm.

**PROPOSAL:** start with statements compared with the immediately previous statement; projections with the previous projections. Treat minutes and speeches as separate document classes. Freeze the corpus, comparator, expectation reference and extractor/version. This is a recommendation for model review, not a completed F8 definition. A language model trained on later material requires a documented information-boundary policy.

**Test:** three consecutive meetings, a projections meeting, and statement/minutes timestamp separation. Never make minutes available on the earlier meeting day. Rights: Board-produced information follows its reuse notice, with third-party exceptions.

Link: [FOMC calendar and linked documents](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm).

### S13. Safe-haven/positioning: free candidate, not a confirmed interpretation

**PROPOSAL:** CFTC Traders in Financial Futures, futures-only US Dollar Index positioning, market code `098662`, with explicit categories and normalisation. Retrieve annual historical files or public reporting downloads. Verify that the selected code and contract match each year's data.

**Facts:** CFTC publishes weekly positions generally measured Tuesday and released Friday at 15:30 Eastern; holiday schedules differ. Its FAQ says historical release-date lists are limited, so a complete 2024–2026 timestamp ledger still needs evidence. Annual history is available; that is not proof of every report's publication instant.

**Interpretation limit:** positions do not establish why traders held them, or prove safe-haven demand. This can only satisfy the registered positioning alternative after model review. It is not an FX option-skew or cross-currency-basis series. Daily repetition of the latest known weekly report is not missing data.

**Test:** three weekly reports, one holiday/delayed release, category definitions and timestamps. If rejected, specify the exact basis tenor or FX option pair/tenor/delta before seeking a specialist quote. Cboe equity SKEW is not FX skew.

Links: [CFTC reports and publication FAQ](https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm), [annual historical files](https://www.cftc.gov/MarketReports/CommitmentsofTraders/HistoricalCompressed/index.htm), [release schedule](https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm).

## 5. All 25 factor responses

The source profiles above supply access links, coverage limits, timing, rights and sample requirements. Every factor below inherits its named profiles. “Candidate identified” is a research finding, not permission to tick engine-ready.

| Factor / requirement | Recommended underlying inputs | Existing-data reuse and fit | Missing decision or evidence | Next action / responsible party |
|---|---|---|---|---|
| **F1 / CH-F1** VIX level | S4 Cboe daily close; eligible prior history | Stored VIXCLS is a candidate after reconciliation | Close publication evidence, K, rights | Gatherer: compare sources and fill genuine coverage gaps after approval; model owner: K |
| **F2 / CH-F2** US 2Y change | S1/S2 DGS2-equivalent Treasury constant-maturity yield | Reported v6 covers 521 sessions under the current six-observation calculation | Source permission and historical clock evidence; longer lookback if required | Gatherer: reuse v6, inspect provenance, do not equate component coverage with full factor acceptance |
| **F3 / CH-F3** US–German 2Y spread | S2 US 2Y plus S5 Bundesbank ZAR 2Y | US leg available; German rows need identity/duplicate repair | Convention comparison, selected spread transform, German clocks | Model owner: approve exact pairing; gatherer: repair provenance and sample ZAR |
| **F4 / CH-F4** US 10Y real-yield change | S2 10Y real yield; 5Y and matched nominal legs only if retained | Stored DFII10 is partial coverage | Lookback, clocks, optional legs | Gatherer: reuse eligible DFII10; prepare direct real-yield source with sample |
| **F5 / CH-F5** Broad dollar | S2 H.10 nominal broad index, DTWEXBGS cross-reference | Existing broad-dollar rows are relevant even if stored under misleading `dxy_level` name | Weekly first-availability and revisions | Gatherer: use broad identity and weekly schedule; never reuse as ICE label |
| **F6 / CH-F6** Gold change | S6 declared OANDA XAU/USD stream first; LBMA auction alternative | Existing OANDA rows deserve a contract-specific review; GLD does not meet bullion identity | Exact instrument and price convention, rights, history | Model owner: approve/reject broker stream explicitly; gatherer: test existing entitlement before paid alternative |
| **F7 / CH-F7** Economic surprise | S10 original actual plus pre-release consensus, units/period; prior and revisions separate | Existing events without as-of evidence cannot establish consensus | Consensus archive and earlier-only scale | Gatherer: sample actuals and any existing forecast captures; owner: approve any external enquiry |
| **F8 / CH-F8** Fed text | S12 official corpus and timestamps | Reported D-07 archive may be reusable | Comparator, extractor, expectation and information boundary | Model owner: review statement-to-statement proposal; gatherer: verify three-document sample |
| **F9 / CH-F9** Dollar smile | Registered interactions over retained coordinates | Reuse already approved component inputs | Membership, coefficients and signs | Model owner: specify interactions; no new source invented and no factor dropped |
| **F10 / CH-F10** Equity versus USD | S6 verified QQQ ETF market-price history | Existing QQQ rows may fit; misleading `proxy` name alone is not disqualification | Price/total-return basis, actions, access, clocks | Gatherer: test existing Alpha Vantage QQQ route; model owner: freeze return definition |
| **F11 / CH-F11** USD momentum | S7 official cash DXY at trailing endpoints | Broker DXY and EUR/USD do not qualify | Entitlement, sampling, lookback and stamps | Gatherer: combine sample requirements with target/F12/F13 request |
| **F12 / CH-F12** Overnight range position | S7 cash observations for H, L and admissible cutoff C | No eligible cash history established | Window, quote tolerance and raw frequency | Model owner: define boundary/tolerance; gatherer: test same-source range and reject invalid H/L/C |
| **F13 / CH-F13** Session volatility | S7 cash observations on frozen intraday grid | No eligible cash history established | Grid, missing-print rules, historical depth | Gatherer: assess proposed grid against ICE sample; model owner: freeze grid, no invented daily proxy |
| **F14 / CH-F14** VIX at cutoff | Same S4 lineage as F1 | Reuse F1 input rather than another feed | Confirm daily-close change interpretation and K | Model owner: review P-1; gatherer: mark shared lineage and avoid duplicate collection |
| **F15 / CH-F15** Cross-asset risk state | Retained S4 VIX, S6 equity/gold, S9 credit | Partial component reuse possible | Membership/transform; optional BTC not required by default | Model owner: freeze retained components; gatherer: reuse their individual streams |
| **F16 / CH-F16** Safe-haven demand | S13 CFTC positioning is a concrete free proposal | No confirmed qualifying series | Whether positioning satisfies intended construct; categories/normalisation | Model owner: accept/reject positioning proposal; do not silently replace with a risk basket |
| **F17 / CH-F17** Data quality | Own source, clock, age, completeness and verification ledger | Build from acquisition records | Criticality remains undeclared unless model supplies it | Gatherer: produce factual states; model owner: specify decision consequences; no data subscription |
| **F18 / CH-F18** US front end | DGS2 plus S3 explicitly selected 3M bill | Reuse DGS2 component | DTB3 convention versus a different constant-maturity choice | Model owner: choose; gatherer: sample named series and preserve basis |
| **F19 / CH-F19** Relative front end | S5 Germany is the first available foreign candidate, matched US leg | Existing German rows are only partial evidence | Countries, tenors, weights and curve types | Model owner: specify panel; Germany-only is a proposal, not automatic fulfilment |
| **F20 / CH-F20** Real yields | S2 DFII5 and DFII10-equivalent series, nominal legs if required | 10Y shares F4; 5Y not established as stored | Conditional inclusion and nonredundant use | Gatherer: prepare 5Y source; model owner: review P-2 without counting 10Y twice |
| **F21 / CH-F21** Term premium and curve | S2 nominal 10Y/2Y; S8 ACM term-premium candidate | Existing nominal legs can help; no term-premium vintage established | Named maturity/model/parameter vintages | Gatherer: inspect ACM history and dated versions; model owner: confirm method |
| **F22 / CH-F22** Credit spread | S9 BAMLH0A0HYM2 | No eligible stored OAS reported | Permitted route, publication evidence, composition | Gatherer: resolve terms and bounded sample; do not substitute a fund return |
| **F23 / CH-F23** Releases within session | S11 effective-dated schedules; S10 actual releases | Existing calendar rows without known-from evidence remain unverified | Universe, phases, importance, reschedules | Model owner: confirm event specification; gatherer: assemble dated-capture sample |
| **F24 / CH-F24** Distance to events | Same S11 schedule, prior actual release records | Shared calendar route | Event-type selection and tie rules | Gatherer: calculate distances only from eligible schedule records; model owner: approve deterministic ties |
| **F25 / CH-F25** First-print surprise | Same S10 actual/consensus lineage as F7 | No separate subscription needed | Same consensus gap; first-print/revision separation | Gatherer: reuse event components; keep revisions separate and no invented forecast |

### Warm-up and frequency rules

Use the package's provisional retrieval buffers: 28 October 2024 for daily market/rate families and 3 September 2024 for calendar/event context. These buffers are not proof of enough eligible observations. Evaluate the required count after holidays, publication lags and missing values.

The current DGS2 six-observation transform is reported complete with a 21 November read floor. The assignment also lists 20-business-day history for the broader rate family. Reconcile those two scopes before calling the entire F2 history requirement satisfied. Do not invent a longer calculation or recollect automatically.

VIX F1/F14 share the same history. F7/F25 share events. F4/F20 share the 10Y real-yield leg. F23/F24 share the schedule ledger. F11–F13 need the approved intraday lookbacks/grid, which a no-warm-up label request does not supply. Weekly positioning needs enough prior **published reports** for its selected transformation. Surprise normalisation may need more history than a 90-day context buffer; the estimator has not been supplied.

## 6. Source freshness, gaps and truthful readiness

**Recommended implementation, subject to the existing configuration contract:**

- Monthly releases remain the latest known information until superseded or invalidated by a source-specific rule. Their age alone does not make them missing. CPI is normally monthly, not a daily observation series.
- For rates or prices, distinguish a scheduled market closure from an expected observation that could not be retrieved. For H.10, distinguish daily observation dates from the weekly public release. For CFTC, use release time, not Tuesday's position date.
- Store `NOT_DUE`, `PREVIOUS_RELEASE_STILL_CURRENT`, `EXPECTED_BUT_MISSING`, `RETRIEVAL_FAILED`, `AVAILABILITY_UNVERIFIED`, and `REVISED` as explicit concepts mapped onto the existing vocabulary, not a second incompatible state system.
- Selecting the latest eligible known observation is not inventing a new observation. Preserve its original observation/release dates; do not create a fictitious daily raw value or hide a genuinely missing release by forward-filling.
- Missing data does not remove the session or invalidate all other sessions. Retain the four independent fields for completeness, verification, decision and label availability. Whether a directional call is possible depends on the model's declared rules, not an improvised gatherer rule.
- Report verified-input, unverified-input and combined results separately, with denominators; unscorable labels and no-calls remain explicit. No fake labels, predictions or win rates.

**Dashboard handoff:** attach each researched candidate to the selected backtest's own CH-F requirement and shared dependencies. Show grey “Not started”, amber “Source candidate found / Checking access / Collecting / Partial”, and green only for the specific confirmed stage. A complete DGS2 component does not green every factor using it. Source identity, access, stored coverage and this model's engine consumption are different evidence fields. Preserve the recorded engine-ready rule until the coordinator changes it explicitly. A document proposal alone should never green an engine-input tick.

Missing approvals or provider terms should name the exact blocking action while leaving independent authorised work available. Any new data must pass the shared asset/backtest/model/version/requirements/period guard before provider requests and before persistence. No default model, inherited H1 input set, or undocumented instrument substitution.

## 7. Answers to all open questions and ambiguities

These are review answers, not edits to the register. “Partly answered” is deliberate where source research cannot decide model behaviour.

| Question | Return |
|---|---|
| Q-01 | Official cash DXY route identified in S7; historical entitlement, exact stamps, precision and corrections still require a sample. Futures settlement is irrelevant to this contract. |
| Q-02 | Keep the 521 requested sessions. Flag structurally unavailable Friday-to-Saturday endpoints; changing the label horizon is a separate decision. No silent population reduction. |
| Q-03 | EPS_LABEL remains a model decision after precision evidence. I supply no outcome-fitted number. |
| Q-04 | Specific candidates and alternatives are supplied for every source-bearing factor in section 5; choices affecting instruments/conventions require approval. |
| Q-05 | Cohort remains retrospective reconstruction. Publication and vintage evidence must be route-specific; S1/S2/S10 identify the remaining tests. No consensus archive has passed them here. |
| Q-06 | Build the event universe from the source document's named families, then confirm components, phases and importance explicitly. Include NFP as payroll change if approved. No unregistered expansion. |
| Q-07 | Use the source-calendar and latest-known-state rules in section 6. Freeze numerical age limits by purpose, not one universal expiry. |
| Q-08 | Recommend like-for-like official document comparators, starting with statements, with a frozen extractor and separate expectations reference. Model review remains necessary. |
| Q-09 | Audit shared lineage F1/F14, F4/F20, F7/F25 and overlapping US rate legs; compare source/time/vintage/calculation, not correlation alone. |
| Q-10 | Evaluation splits, exposure, dependence and multiplicity remain with the evaluation owner. This source return does not choose them. |
| Q-11 | Record four rights lanes separately. S1 exposes a route-specific issue; paid access is not approved. Raw/public redistribution is not required for private work when private rights are valid. |
| Q-12 | CFTC positioning is a concrete free candidate with a clear interpretation limit. No eligible basis/skew source or unscheduled-shock archive is confirmed. Unknown shocks must not be recorded as “none”. |
| Q-13 | Request a cash-index sample with quote precision first. Exact cutoff/tolerance/window policy then needs model approval; no inferred tolerance. |

| Ambiguity | Disposition / recommendation |
|---|---|
| A-01 | Propose Cboe official daily close for F1/F14; verify availability and selected K. |
| A-02 | Treasury originates relevant yield data, Board H.15 publishes it, FRED redistributes and ALFRED supplies vintage evidence. Separate those roles. |
| A-03 | Correct the false absence of real yields in H.15; source roles as above. |
| A-04 | Statement-to-statement is the initial comparator proposal; expectation reference remains open. |
| A-05 | S13 supplies a positioning candidate; adoption is not yet decided. |
| A-06 | A dated schedule remains applicable until superseded; it need not have been published that morning. Capture coverage and reschedules still need proof. |
| A-07 | Cutoff C policy requires sample and approved tolerance. |
| A-08 | Do not add optional BTC/futures until venue, instrument and use are declared. |
| A-09 | Preserve the documented (t0,t1] event boundary; do not assume a response to an event exactly at t1 is captured by the endpoint price. Ordering evidence remains required. |
| A-10 | Proposed tie handling: keep all events, select next by timestamp within each declared type, retain simultaneous events as a set; any scalar reduction needs approval. |
| A-11 | Choose the registered spread basis before adding level/delta coordinates. No extra vote from collecting both. |
| A-12 | Earlier-only surprise scale still needs estimator/window/minimum history. Leave standardised output unavailable until specified. |
| A-13 | Intraday grid depends on S7 sample depth; do not fabricate it from daily closes. |
| A-14 | Produce clock/integrity facts now; keep criticality undeclared until model configuration defines it. |
| A-15 | F9 needs declared membership and coefficients. Source research cannot invent an algorithm. |
| A-16 | Adopt source-specific currentness rules described above, with explicit expected-release and retrieval states. |

**P-1 through P-4:** support P-1's daily-close reuse as a proposal, with K still explicit; support P-2's shared 10Y lineage but do not claim that adding DFII5 needs no rights check; support P-3's explicit interaction membership; support P-4's undeclared-criticality state. None authorises scoring or rewrites a requirement.

## 8. Exact work package to return to VSC

1. Preserve this return verbatim as the Astra source-review return for this assignment. Record research recommendations separately from owner approvals. Do not overwrite earlier review evidence.
2. Check current working tree, shared registration, actual collection permissions and current storage. Treat the supplied 6 December snapshots as dated measurements. Report fresh query time and counts separately.
3. Reconcile source-plan corrections in section 3. Keep model decisions open, but stop categorising every missing timestamp or subscription as “Model definition”. Assign the actual source/access task to data collection.
4. Create one source-test task per shared route, linked to all dependent factors. Preserve existing task IDs/registry. Start non-spending, authorised independent work; where a request could consume credits or permission is missing, name that exact action rather than asking to reapprove the entire project.
5. For each bounded sample, return instrument identity, first/last dates, frequency, units, observation/release/vintage clocks, corrections, terms, response status and hashes. Store secrets only through the existing credential mechanism. No raw restricted values in the public dashboard or Git.
6. Reuse compatible stored rows only after identity and point-in-time checks. Fill genuine gaps, preserve revisions and immutable versions, then export a new manifest only if required. Keep warm-up outside the 521 scored sessions.
7. Update the 25-factor progress feed on each meaningful pass. Amber means an evidenced task is active or partial, not merely that a factor was mentioned. Supply the coordinator a dated, value-private handoff for live-page integration. Do not overwrite the coordinator's page work.
8. Do not wait for consensus or ICE to resolve before finishing independent authorised routes. Do not run unrelated state-changing verification scripts, schedule workflows or contact providers as a side effect of this review.

### Decisions that are genuinely still needed

| Decision | Recommendation | What it permits if approved |
|---|---|---|
| Existing-source bounded tests / collection scope | Check permissions already recorded; approve only missing source-specific scope | Sample and then build the relevant route, not all providers indiscriminately |
| Gold identity | Try the exact existing OANDA XAU/USD stream before a paid auction | A sample test; final acceptance depends on instrument fit |
| QQQ convention | Prefer verified ETF market-price history through existing access; freeze return treatment | Test the actual QQQ endpoint, not Nasdaq index or futures |
| German/3M conventions | Proposed ZAR pairing; name the bill basis explicitly | Correctly labelled samples and transforms, subject to harmonisation rules |
| Foreign panel | Specify countries/tenors; do not invent weights | Defined F19 collection scope |
| Positioning | Review CFTC candidate as positioning, not proof of safe-haven causality | A free-source sample and explicit model decision |
| Consensus / ICE enquiries | Only if existing access and archives fail, authorise an enquiry separately | Information request only; no subscription, trial or purchase |
| Terms/permission conflict | Check existing written permissions; use legitimate direct-origin routes where suitable | Permitted acquisition without conflating access and storage |
| Model gaps | Comparator, grid, interactions, criticality, scale and label band remain with model/evaluation owners | Calculations once specified; no gatherer-invented rules |

## 9. What this research establishes

Every factor now has an explicit source route, shared-input route, or named model decision with a concrete next action. Several low-cost routes are suitable for testing immediately once existing permissions are checked. Official cash DXY, historical consensus, and complete schedule-vintage coverage remain unverified; this report does not pretend to have obtained them.

The supplied package reports the US two-year-yield component at 521/521 sessions in version 6. This research neither changes that stored dataset nor proves all 25 factors ready. No credentials were used, no historical dataset was collected into your backend, no provider was contacted, no purchase or trial was made, and no live project was deployed during this review.
