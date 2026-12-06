# Provider access audit — 2026-12-06

**Backtest:** USD 25-factor · **Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Model:** `usd-layer1-challenger-v1`
**Method:** read the credential store, the adapters, the importers and the deployed workflow manifests; then one
bounded, read-only request per provider route. **Boundary:** nothing was purchased, trialled, subscribed or
messaged. No provider was asked for anything, and no source plan was changed.

The question this answers is deliberately two-part, because the repository has been able to say "we hold a key"
since 2026-07 and has never been able to say "the entitlement behind that key is live":

- **a credential exists** — the local encrypted store holds a value under that name;
- **access is active** — a request over the route the code actually calls returned data today.

Most of the distance between "we have coverage" and "we can build the factor" lives in the second column, and some
of it lives in neither: a live key for a *different instrument* is not access to the instrument the register names.

---

## 1. What is in the credential store, and what it is not

The store is `%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml` (29,690 bytes, last written
2026-12-03T06:15:18Z, six history backups present). Names were listed without values; `config/credential-manifest.json`
declares 15 entries and the store holds 15 — 13 manifest names plus `DEEPSEEK_API_KEY` and
`RESEARCH_WORKER_PASSWORD`. `OANDA_ACCOUNT_ID` is absent, which the manifest already describes as `conditional`.

| Store name | Manifest class | Provider entitlement it might represent | Entitlement established today |
|---|---|---|---|
| `FRED_API_KEY` | private credential, required | FRED values and ALFRED vintages | **yes** — both routes answered (§2) |
| `RAPIDAPI_KEY` | private credential, required | Forex Factory calendar via `forex-factory-scraper1` | **no** — the key is valid and the *host* is not subscribed (HTTP 403) |
| `ALPHA_VANTAGE_API_KEY` | private credential, optional | Alpha Vantage daily equity/FX series | **yes** — one daily series returned |
| `OANDA_API_TOKEN` | private credential, required | OANDA v20 pricing/candles for the broker's instruments | **yes** — account list returned |
| `SUPABASE_*`, `N8N_*` | configuration/credential | storage and orchestration, not market data | yes, exercised by every command in this record |
| `DGS2_WEBHOOK_TOKEN`, `USD_L1_WEBHOOK_TOKEN` | private credential | gates the two write-capable n8n routes | yes, unchanged |
| `VPS_*`, `DEEPSEEK_API_KEY`, `RESEARCH_WORKER_PASSWORD` | credentials | host access, model calls, research worker | not a market-data question and not probed |

**Read this as a boundary, not a shopping list.** A key in this table proves *retrieval* for that route on this
machine. It says nothing about storage rights, redistribution, or whether the route carries the instrument the
register names — the three questions that actually decide whether a factor can be built.

---

## 2. Provider by provider

Each row states what the repository already holds, the exact dataset the assignment names, what the vendor offers
on history, revisions and publication time, and what remains. The verdict comes from the probe in §3 unless the
row says otherwise.

| Provider | Route the code calls | Dataset(s) the plan names | Depth / frequency / limits | Original release, revisions, publication time | Verdict |
|---|---|---|---|---|---|
| **FRED** (St. Louis Fed) | `api.stlouisfed.org/fred/series/observations` | `DGS2`, `DGS10`, `DFII10`, `DFII5`, `DTB3`, `DTWEXBGS`, `BAMLH0A0HYM2`, `VIXCLS` | Daily. `DGS2` from 1976-06-01, `DGS10` 1962-01-02, `DFII10` 2003-01-02, `BAMLH0A0HYM2` **only from 2023-12-01**; no per-key quota is documented in the plan | Publication time comes from the **release** (H.15 daily 4:15 p.m., H.10 Mondays 4:15 p.m., ICE BofA release for the OAS). Revisions exist only through ALFRED vintages | `ACCESS_ACTIVE` |
| **ALFRED** (same key) | `series/vintagedates`, `output_type=2`/`4` | every FRED series above, as first-release and vintage evidence | `DGS2` 5,161 / `DGS10` 5,160 / `DFII10` 5,142 / `DTWEXBGS` 409 / `VIXCLS` 3,983 vintages; `BAMLH0A0HYM2` 784 | The only route here that yields **original releases** instead of the latest value, and the only one with a per-observation first-public date | `ACCESS_ACTIVE` |
| **U.S. Treasury** | `home.treasury.gov/.../daily-treasury-rates.csv` | official cross-check on the H.15 curve; real-yield methodology | 231 rows in the 2026 file; daily; year files back to 1990 | Official daily table with a stated embargo time; **no observation-level vintage archive** established | `PUBLIC_NO_CREDENTIAL` |
| **Cboe** | `cdn.cboe.com/.../VIX_History.csv` | official VIX daily close | 1990-01-02 → 2026-11-30 (475,420 bytes at the 2026-12-01 read) | End-of-day close only; **no vintage/as-of archive**; the exact publication clock is not established | `PUBLIC_NO_CREDENTIAL` |
| **Deutsche Bundesbank** | `api.statistiken.bundesbank.de/rest/data/BBSIS/...` | German 2Y: `ZAR` derived yield (D6 proposal) or `ZST` Svensson spot | Daily, back to at least 2018 (the stored `de_2y_yield` starts 2018-01-02); 11 rows for a four-day window | Publisher exposes a `last update` stamp with no explicit zone; no per-observation vintage archive surfaced | `PUBLIC_NO_CREDENTIAL` |
| **OANDA** | `api-fxtrade.oanda.com/v3/accounts`, `/v3/instruments/{i}/candles` | broker candles; the legacy `XAU/USD` gold return and the `DXY.cash` CFD both live here | Instrument-dependent; candles from the account's own entitlement | **No publisher release time and no revision archive**: a broker quote is a price the broker made, not a release | `ACCESS_ACTIVE` |
| **Alpha Vantage** | `alphavantage.co/query` | legacy QQQ daily, EUR/USD daily, gold daily | 100 daily rows for one call today; free tier is small and rate-limited | Adjusted close only, no revisions, no release time — **not** an official fund or index record | `ACCESS_ACTIVE` |
| **Forex Factory via RapidAPI** | `forex-factory-scraper1.p.rapidapi.com/getCalendar` | the calendar/consensus candidate of P0-2 | not reachable: **HTTP 403 "You are not subscribed to this API."** | unreachable, so nothing can be said about its revisions or clocks | `NOT_ENTITLED` |
| **ICE Data Indices** | no route in this repository | official ICE DXY cash index `NYICDX` — the label | no public price, no entitlement, no history export | the product page documents `DX` futures settlement (14:59–15:00 ET) and no 05:00 London cash stamp | *not probed*: nothing to probe with; an enquiry is D2 |
| **Trading Economics** | no route in this repository | point-in-time calendar with `Forecast`/`LastUpdate` | advertised, unproven; a trial is capped at 100,000 points / 100 requests | no `forecast_as_of` field documented; whether `Forecast` is the pre-release value is **unproven** | *not probed*: no account; D3 is a written question |
| **LBMA / IBA** | no route in this repository | gold auction 10:30 and 15:00 London | behind an IBA licence; no public history export | auction times documented; corrections and redistribution behind the licence | *not probed* |
| **Invesco / Nasdaq / CME** | no route in this repository | QQQ official fund close, Nasdaq-100, or NQ futures | no confirmed full-history export | 4 p.m. ET market-return basis documented; fund, index and futures are **not interchangeable** | *not probed* |
| **ISM** | no route in this repository | Manufacturing (1st business day 10:00 ET) and Services (3rd, 10:00 ET) PMI | current and past-month reports public; historical access and fee unresolved | first print versus revision is not separable from the public report | *not probed* |
| **CFTC / CME / OCC** | no route in this repository | positioning, open interest, options skew for F16 | CFTC COT is a free weekly public file; CME/OCC options data is not | weekly report date versus publication time must be recorded separately; no source selected | *not probed* |

**One point worth restating precisely.** The 2026-12-01 evidence already reported the Forex Factory 403. It is
unchanged today: the **credential is valid** (RapidAPI authenticated the request) and the **subscription is
absent**. That distinction makes "buy the subscription" a decision rather than a bug fix — and it is not
authorised.

**One live finding that changes a reading.** `OANDA_API_TOKEN` is active, so the broker's `DXY.cash` and `XAU/USD`
are reachable *today*. Both were already stored and already rejected: a broker CFD and a bullion quote are not the
ICE cash index and not the LBMA auction. Access is not identity, so the earlier rejection stands on identity
rather than on availability.

---

## 3. The bounded probe, and what each verdict means

`node scripts/probe_data_provider_access.js --out <file>` makes **one** request per provider over **one** route,
with a 20-second timeout, no retries, no paging and no redirects. Credentials are read from the same local store
the collectors use, are never printed, and are replaced by `[REDACTED]` in the recorded route. The evidence file
is `acquisition/samples/provider-access-probe-20261206.json` (4,479 bytes; it contains no key, no token and no
session cookie).

| Provider | Route | HTTP | Returned | Verdict |
|---|---|---|---|---|
| FRED | `/fred/series/observations?series_id=DGS2&limit=1` | 200 | 1 observation | `ACCESS_ACTIVE` |
| ALFRED | `/fred/series/vintagedates?series_id=DGS2&limit=2` | 200 | 2 vintage dates | `ACCESS_ACTIVE` |
| U.S. Treasury | daily yield-curve CSV, 2026 file | 200 | 231 rows | `PUBLIC_NO_CREDENTIAL` |
| Cboe | `VIX_History.csv` (HEAD) | 200 | no body read | `PUBLIC_NO_CREDENTIAL` |
| Bundesbank | BBSIS `ZAR` SDMX CSV, 2024-01-02..01-05 | 200 | 11 rows | `PUBLIC_NO_CREDENTIAL` |
| OANDA | `/v3/accounts` with bearer token | 200 | account list | `ACCESS_ACTIVE` |
| Alpha Vantage | `TIME_SERIES_DAILY`, SPY, compact | 200 | 100 daily rows | `ACCESS_ACTIVE` |
| Forex Factory via RapidAPI | `/getCalendar?date=2024-01-11` | 403 | "You are not subscribed to this API." | `NOT_ENTITLED` |

The vocabulary is narrow on purpose:

| Verdict | Meaning |
|---|---|
| `ACCESS_ACTIVE` | the route returned data with the credential in hand |
| `PUBLIC_NO_CREDENTIAL` | a free public file answered; this is a publisher-access fact, not an entitlement |
| `NOT_ENTITLED` | the credential is valid but the product is not subscribed |
| `CREDENTIAL_REFUSED` | the credential itself was rejected |
| `RATE_LIMITED` | a quota message came back instead of data |
| `NO_CREDENTIAL` | the store holds no value, so nothing was sent |
| `ERROR` | a network or parse failure: the provider's state is **unknown**, not "down" |

---

## 4. Every factor, against the access that actually exists

**Fit** is the load-bearing column: `exact` means the source the register names is reachable and carries that
instrument; `alternative` means something reachable carries a *different* instrument and would have to be declared
as a substitute (which the register may prohibit); `none` means nothing reachable qualifies.

| Factor | Existing source / access | Fit | Missing | Next action |
|---|---|---|---|---|
| F1 VIX level and regime | FRED `VIXCLS` (`ACCESS_ACTIVE`, 3,983 vintages); Cboe `VIX_History.csv` (`PUBLIC`) | **exact** (Cboe is the publisher of record; FRED redistributes it) | Not collected for 2024-12-01..2026-11-30; Cboe storage/redistribution rights unresolved; no intraday assumption | **D11 with D5**: collect `VIXCLS` storage-only; record Cboe as publisher of record |
| F14 VIX level and change at the cutoff | same as F1 | **exact** | Same collection; the change needs the 5-business-day warm-up the plan already declares | Same as F1. No register question exists for this chain — see `12_APPROVAL_RECONCILIATION.md` §3 |
| F2 US 2Y yield delta | FRED `DGS2` + ALFRED; **collected as dataset v4** | **exact** | Nothing left to fetch. Remaining limits are quality, not access: `clock_verified` is false (the intraday H.15 clock is not source-verified), and the first four sessions lack the six observations the declared transform needs | Keep. No new spend. Record the two limits rather than repairing them silently |
| F3 US–DE 2Y spread delta | US leg exact; Bundesbank `ZAR` (`PUBLIC`, 11 rows) or `ZST` (sample present) | **alternative** | The German leg is a convention choice (par CMT vs zero-coupon vs derived yield), plus a full-history vintage check | **D6**: confirm `ZAR` for the spread; keep `ZST` for a separate zero-coupon model |
| F4 US 10Y real yield delta | FRED `DFII10` (`ACCESS_ACTIVE`, 5,142 vintages) | **exact** | Not collected; matched nominal legs | **D5 with D1**, storage-only |
| F20 Real yield delta (10Y and 5Y) | FRED `DFII10` + `DFII5` | **exact** for both legs | `DFII5` was not probed individually (same account, same release); no collection | **D5**. No register question exists — see §3 of the reconciliation |
| F18 US front-end delta (2Y and 3M) | FRED `DGS2` (collected) + `DTB3` | **exact** | `DTB3` not collected; the 3M leg is a bill series, not a CMT | **D5** |
| F19 Relative front-end delta | none for the panel; Bundesbank free for DE only | **none** | Country set, tenors, curve types, weights, per-country publication zones | Coordinator decides the panel. No purchase path identified |
| F21 Term premium and curve | FRED `DGS10`/`DGS2` (exact); the term-premium **model** output (ACM) is not on the FRED API | **alternative** for the model leg | A named model, its parameter vintage and an export route | **D5** for the yields; the model choice is the coordinator's |
| F22 Credit spread delta | FRED `BAMLH0A0HYM2`, observations from 2023-12-01 — covers the window plus warm-up | **exact** on coverage; rights unresolved (ICE copyright) | Collection; ICE permission for storage and derived publication | **D5**, storage-only, with the ICE rights question kept open |
| F5 DXY / broad dollar delta | FRED `DTWEXBGS` (H.10, `ACCESS_ACTIVE`) | **alternative** — and the register names it as a **prohibited** substitute for the label, valid only as its own feature | Collection | **D5**, and never as the label |
| F6 Gold delta | OANDA `XAU/USD` and a GLD proxy are reachable and stored; LBMA/IBA is licensed, CME futures separate | **none** (both stored series are identity mismatches) | Instrument choice and a licensed feed or a declared futures alternative | **D7**: defer until the model names which it reads |
| F9 Dollar smile regime | Derived from the F1/F5/F2 lineage; no series of its own | **none declared** | Nothing to collect; the register declares no field | Review only. No register question exists — see §3 |
| F10 Equity versus USD | Alpha Vantage QQQ history (`ACCESS_ACTIVE`) | **alternative** — an adjusted close from a third party, not the official fund record | Instrument choice (QQQ vs Nasdaq-100 vs NQ) and an official export | **D8**: keep absent this cycle |
| F7 US economic surprise | RapidAPI calendar `NOT_ENTITLED`; Trading Economics unproven | **none** | A licensed archived consensus with a pre-release as-of timestamp | **D3**: one written question; park the factor if the answer is no |
| F25 Release surprise at first print | same as F7 | **none** | Same archive, plus first-print versus revision separation | **D3**, same answer |
| F8 Fed bias text | Federal Reserve statements, projections, minutes and speeches are public; `D-07` archive staged | **exact source, no rule** | Comparator, extractor id/version, information boundary | **D9**: defer |
| F11 USD session momentum | ICE cash DXY: no access; broker `DXY.cash` reachable via OANDA but a CFD | **none** | Official cash index licence and a 05:00 London stamp | **D2**: written enquiry only |
| F12 USD overnight range position | same as F11 | **none** | Same, plus a frozen sampling grid | **D2** |
| F13 USD session volatility regime | same as F11 | **none** | Same, plus a declared print frequency | **D2** |
| F15 Risk-on/off cross-asset state | VIX (available), credit (available), equity (alternative), gold (blocked), BTC (stored) | **partial** | Component set and ages; gold and equity are not exact | Follows F1/F22/F10/F6; no separate decision |
| F16 USD safe-haven demand | CFTC COT (free weekly), Cboe SKEW (public), CME options (paid) | **alternative** | Source, tenor, delta, orientation; report date vs publication time | **D10**: drop for this cycle |
| F23 Known releases inside the window | Official BLS/BEA/Census/ISM/Fed/ECB pages (public, current only); 253 commercial feed rows in storage | **none** (a current page is not a vintage) | Dated captures, reschedule records, IANA offsets, event universe | **D4**: authorise the capture schedule (free) |
| F24 Distance from high-impact events | same as F23 | **none** | Same, plus an importance classification | **D4** |
| F17 Data-quality gate | The gatherer's own clock, completeness and verification states | **exact** (it is not a market source) | Nothing to buy; the fields exist per package | Review only. No register question exists — see §3 |

**Counts.** 8 factors have an exact reachable source (`F1`, `F14`, `F2`, `F4`, `F20`, `F18`, `F22`, `F17`); 6 have
only an alternative or a partial one (`F3`, `F21`, `F5`, `F10`, `F15`, `F16`); 9 have none (`F6`, `F7`, `F25`,
`F8`, `F11`, `F12`, `F13`, `F23`, `F24`), plus `F9` which declares no series of its own; and `F19` is a
coordinator panel with no source. **Not one of the missing factors is missing because a key is absent**: most are
missing a *right* or a *vintage*, and two are missing an instrument the register prohibits substituting.

---

## 5. What this audit does not establish

- **It does not approve a source.** Every verdict is about a route answering, not about terms, storage rights or
  redistribution. The source plan stays `PROPOSED_PENDING_SAMPLE_VERIFICATION`.
- **It does not price anything.** No provider published a numeric price for the licensed routes (ICE, IBA,
  Trading Economics, ISM, Invesco/Nasdaq), and no enquiry was sent.
- **It does not extend coverage.** Each provider that answered was asked for one small slice, not the
  2024-12-01..2026-11-30 window. A 200 on a one-row request is not a coverage claim.
- **It does not settle instrument identity.** The two most consequential mismatches — broker `DXY.cash` against
  the ICE cash index, and OANDA `XAU/USD` against the LBMA auction — are identity findings, and a live token does
  not change them.
- **It does not make a free source point-in-time.** Cboe, Treasury and Bundesbank answer with their *current*
  value. None returned a vintage or an as-of stamp, so none can supply what was knowable at the 05:00 London
  cutoff without a separately recorded capture.
- **It does not authorise a purchase, trial or enquiry.** Those remain D2/D3/D7/D8 decisions.




