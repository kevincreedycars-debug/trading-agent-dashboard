# Astra research request — unresolved source questions, USD 25-factor London point-in-time packet

Written 2026-12-08 by the data-gatherer lane for manual relay. One document, source questions only.
Model-definition decisions are listed at the end and are **not** being asked of Astra as source work.

Packet: `usd-l1-london-pit-conditional` v0.1.2. Window 2024-12-01..2026-11-30, 521 scored sessions,
cutoff 05:00 Europe/London on the session date, warm-up 2024-10-28..2024-11-29 (25 weekdays) where a
series needs it. Register: 25 factor chains, 62 requirements.

## What already exists and must be used before anything new is bought

Stored data (private store, read-only to this lane):

| Series / file | What it holds | Window coverage |
| --- | --- | --- |
| `us_2y_yield` (DGS2) | daily 2Y constant maturity, FRED rows reconciled to the Treasury CSV | 498 stored dates; 521 sessions packaged in sealed dataset v6 |
| `us_10y_yield`, `us_5y_yield`, `us_10y_real_yield`, `us_5y_real_yield` | nominal and real maturities imported 2026-12-08 from the Treasury direct CSV with identity checks | 498 stored dates each, 0 value differences on 458 shared dates |
| `vix` (VIXCLS) | Cboe official daily close | 1,031 rows, 472 inside the window |
| `de_2y_yield` | Bundesbank ZAR 2.0-year derived yield under the owner's D6 decision | 2,134 rows, 354 inside the window; the stored key predates the decision |
| H1 tapes (`h1-v1/*.json`) | broker hourly tapes — **comparison evidence only** | not requirements of this backtest |

Existing paid access, in priority order: (1) a **working FRED/ALFRED key** (values and vintage dates
answer; storage terms unresolved); (2) a **working RapidAPI economic-calendar product** (historical US
events with consensus/actual/revised back to the window start); (3) **OANDA v20** (historical candles
verified on XAU_USD, daily/hourly/five-minute); (4) **Alpha Vantage free tier** (100 rows per request,
adjusted endpoints premium). No other paid subscription is held and none may be bought without the
owner's recorded authority.

## Q1 — F3 / F19, German leg publication clock (source problem)

- **Factor / requirement**: F3 (`live.f3-us-de-2y-spread-delta`), CH-F3; also serves F19.
- **Data needed**: the German leg is already **chosen** (owner D6, 2026-12-07: Bundesbank ZAR derived
  yield, `BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A`). What is missing is *when* each dated
  observation became public, daily, over 2024-10-28..2026-11-30, against a 05:00 Europe/London cutoff.
- **Existing help**: the series answers in full (764 window rows, 530 of 546 weekdays, 16 publisher
  non-calculating days). A per-release record is what does not exist.
- **Tested and why short**: `api.statistiken.bundesbank.de` serves the current revision only, with no
  vintage archive; the response carries one series-level unzoned "last update" stamp that equals the
  capture date on every capture; the metadata endpoint does not serve JSON (406); the published release
  calendar is a forward schedule. Consequence: a same-date join would be look-ahead on the 505 sessions
  that carry their own-date print, so the registered T-1 join stands on an assumed Europe/Berlin zone
  with a smallest observed margin of about 16 hours.
- **Evidence**: `acquisition/samples/de-2y-yield-identity-20261208.json` (22,808 B, sha256 `452b85e5…`)
  and `de-2y-yield-coverage-20261208.json` (80,219 B, sha256 `33d2aa75…`), committed on
  `workers/usd-25f-german-20261208` at `568e403d`.
- **What an acceptable answer provides**: either (a) a named Bundesbank or ECB route that states a
  publication instant per observation or per release day (a documented release *time* is enough), with
  the exact endpoint; or (b) a plain statement that no such route exists, in which case the T-1 join is
  the registered rule and its zone assumption is recorded as the leg's limitation.
- **Classification**: source problem. No instrument substitution is proposed.

## Q2 — F22, credit spread route and permission (source problem + permission)

- **Factor / requirement**: F22 (`rates.credit-spread-delta`), CH-F22.
- **Data needed**: ICE BofA US High Yield Index Option-Adjusted Spread, daily, 2024-10-28..2026-11-30
  plus warm-up, with a cutoff-aligned publication time.
- **Existing help**: the identity is established to the level the factor needs — FRED `BAMLH0A0HYM2`,
  "ICE BofA US High Yield Index Option-Adjusted Spread", percent, OAS basis. Five prints are held
  (2026-11-23..2026-11-27) as an unlicensed sample of five of the ten the assignment asked for.
- **Tested and why short**: four permitted GETs to `fred.stlouisfed.org` returned **zero bytes** to four
  different HTTP clients from this host in the same minutes that `indices.ice.com` answered 200 to the
  same host (the receipt body hashes are `e3b0c442…`, recomputed to be the sha256 of zero bytes). That is
  a route failure at this host — it is **not** evidence that the series or its history is unavailable.
  ICE's public terms describe the data as internal-use-only and condition database storage on prior
  written permission, so no storage right is held either.
- **Evidence**: `acquisition/samples/us-credit-spread-identity-20261208.json` (29,852 B, sha256
  `62ef3111…`) and `us-credit-spread-rights-and-sample-20261208.json` (35,271 B, sha256 `312f80e7…`),
  committed at `c62e80fb`.
- **What an acceptable answer provides**: one of — (a) a working alternative route for the *same*
  identifier (an approved API endpoint with a key, or a mirror whose terms permit private storage);
  (b) a licensed ICE end-of-day route with the storage clause quoted verbatim; (c) confirmation that
  none exists without a purchase. In every case give the exact endpoint, the permission text and the
  publication time.
- **Classification**: source problem; **D5** is an owner decision about whether this book accepts the risk of
  storing under whatever terms Astra reports, and an owner's approval is not the provider's permission. Only
  ICE's terms or a licence can grant storage; a decision by the owner to proceed without one records a
  residual risk, it does not create a right.

## Q3 — F23 / F24 / F25 / F7, schedule vintage and pre-release consensus (source problem)

- **Factor / requirement**: F23 (`calendar.known-releases-between-cutoff-and-endpoint`), F24
  (`calendar.days-since-and-until-high-impact-events`), F25 (`macro.release-surprise-at-first-print`),
  F7 (`live.f7-economic-surprise`); requirements EV-01, EV-03, EV-07.
- **Data needed**: (i) the published *schedule* of US high-impact releases with the instant each schedule
  entry became known, and any reschedule record — whole window; (ii) for F25/F7, a pre-release
  **consensus** captured before the release instant, plus the first print and later revisions.
- **Existing help**: the RapidAPI product answers with historical US event rows back to the window start,
  carrying consensus, actual, previous and revised values (routes S10 and S11, access tested). It has no
  consensus-as-of field, no schedule-vintage or reschedule record, no publication clock (its
  `lastUpdated` stamps a 2024 row with 2026, so it is a row-edit stamp), and units are not uniform per
  event.
- **Tested and why short**: BLS, BEA and Census forward schedules have not been tested for a *dated
  archive* of themselves, which is the thing that proves what was known at a past instant. The FOMC
  calendar is already archived and does enumerate past meetings.
- **Evidence**: `acquisition/samples/provider-subscription-audit-20261207.json` (S10, S11 verdicts);
  `fed-document-archive-20261208.json` (12 GETs, 2026-12-08) for the FOMC calendar capture.
- **What an acceptable answer provides**: the exact official URL pattern for each of BLS, BEA and Census
  that serves a **dated** schedule archive, or a plain statement that only the current schedule is
  served. Separately: whether a pre-release consensus archive exists inside any subscription already
  held, and where one does not, at what price and on what terms one is obtainable, or a plain statement
  that no offer exists — cost is not assumed, and nothing here records that a rights question can be
  closed for free. If only the current schedule is served, say so plainly: the calendar factors would
  then have to be reframed as scheduled-actuals-only, and that reframing is a model change (owner Q3)
  rather than completion of this requirement — an actuals-only series does not answer what was known
  about the schedule before the cutoff, so F23/F24 would still be unmet under their current wording.
- **Classification**: source problem (schedule archive); model decision (whether scheduled-actuals-only
  may replace a point-in-time calendar, which would be a change to the model's requirement, not its
  satisfaction).

## Q4 — F11 / F12 / F13, official ICE US Dollar Index cash (source problem + permission)

- **Factor / requirement**: F11 (`fx.usd-session-momentum`), F12
  (`fx.usd-overnight-range-position`), F13 (`fx.usd-session-volatility-regime`); the target label.
- **Data needed**: official ICE US Dollar Index (DXY) cash values, and intraday bars dense enough for a
  session momentum, an overnight-range position and a volatility regime — the register's own age profile
  is `intraday_bar` with a maximum age of one session, so a daily close alone does not satisfy F11..F13.
- **Existing help**: the H.10 broad dollar package is captured (546 weekdays, 522 valued) and `DGS2`-style
  dollar substitutes are stored, but the register **excludes** them as substitutes for this label, and
  the broad index is a weighted 26-currency index, not the ICE cash DXY.
- **Tested and why short**: no entitlement to the official ICE cash index is held and no enquiry is
  authorised; the stored dollar measures are labelled substitutes. The 05:00 cutoff also sits before the
  ICE settlement, so even a licensed end-of-day value would need its publication time recorded.
- **What an acceptable answer provides**: the exact ICE product/series identifier, the entitlement route
  and price, the publication instant (the index is published to a one-second stamp), and the storage and
  redistribution clause — or a statement that intraday DXY cash history is not obtainable at all. If no
  such route exists, any substitute keeps its own instrument identity: a broad trade-weighted index, a
  broker CFD or a currency pair would be stored, labelled and reported under its own name and never under
  the official DXY label, because inheriting that label would be a claim the instrument cannot support.
  What is then open is a model decision to restate F11..F13 around that separately named instrument —
  a changed requirement, not a substituted source for this one.
## Q5 — F10, equity instrument and official close (source problem + model)

- **Factor / requirement**: F10 (`live.f10-equity-versus-usd`), CH-F10.
- **Data needed**: the equity leg the register names — the book reads an index (Nasdaq-100) while the H1
  package names QQQ, so three identities are on record: a cached NAS100 hourly tape, OANDA's nasdaq100
  tape, and the QQQ official close the status measures.
- **Existing help**: OANDA v20 answers for nasdaq100 on this account; Alpha Vantage's tested endpoints
  return 100 raw rows only and the adjusted endpoints are premium on this key, so corporate-action
  treatment cannot be established there.
- **Tested and why short**: S6b (Alpha Vantage) is rejected on evidence: the tested endpoints cannot
  supply the window's daily history and no adjustment basis is obtainable. QQQ itself is not
  unavailable — that route is.
- **What an acceptable answer provides**: one licensed route for an official daily close of the exact
  instrument (Invesco's official NAV/close file, Nasdaq's official index close, or Cboe BZX official
  close), with the corporate-action treatment and the publication time stated — **and** a decision from
  the model owner on whether the index or the ETF is the instrument. Astra should not choose for us.
- **Classification**: source problem (route) plus a model decision (index versus ETF).

## Q6 — F2 / F4 / F14 / F20, publication instants for the stored Treasury legs (source problem)

- **Factor / requirement**: F2 (`live.f2-us-2y-delta`), F4 (`live.f4-real-yield-delta`), F14, F20.
- **Data needed**: for each stored Treasury observation, the instant it became public (H.15 release at
  16:15 New York versus the 05:00 London cutoff), plus real-yield (DFII10) publication evidence.
- **Existing help**: 498 stored dates per key in five keys, imported from the Treasury direct CSV, with
  identity checks and zero value differences; `DGS2` is sealed for 521 sessions in dataset v6.
- **Tested and why short**: the Treasury and Federal Reserve public CSVs are public-domain data and are
  stored lawfully, but the *vintage* question is not answered by them: the Treasury CSV carries values,
  not publication instants, and the FRED/ALFRED vintage route needs the storage question (Q1 in the
  register) settled before it can be used.
- **What an acceptable answer provides**: the official URL that gives dated release instants for H.15
  (a release archive), and confirmation that ALFRED vintage dates may be used under the existing key
  without a storage right — or the statement that no such confirmation can be given.
- **Classification**: source problem (publication instants). The storage right is not the owner's to grant:
  the owner decides whether this book accepts the position its terms leave, and a decision to proceed
  without a recorded right is a recorded risk, not a permission.

## Q7 — F16, CFTC positioning (source problem, low priority)

- **Factor / requirement**: F16 (`live.f16-positioning` style row in the register; CH-F16).
- **Data needed**: weekly Commitments of Traders currency-futures positioning if the model wants it, with
  the release clock (Friday publication for Tuesday positions).
- **Existing help**: the CFTC publishes a public weekly download; nothing is stored and the factor may
  not need it at all.
- **Tested and why short**: no access check has been run and no release record is held.
- **What an acceptable answer provides**: the exact downloadable series identifier/path and the release
  clock, or a statement that the factor should not consume positioning.
- **Classification**: source problem, but subordinate to a model decision on whether the factor uses it.

## Q8 — F5, H.10 release archive (source problem, lowest priority — may already be closing)

- **Factor / requirement**: F5 (`live.f5-dxy-delta`).
- **Data needed**: the historical publication dates of the weekly H.10 releases inside the window (dates
  and instants only, no values), to prove per-session observation age against the rule
  "a carried print older than four business days expires".
- **Existing help**: the full window is captured (546 weekdays, 522 valued, 24 No-value; 105 distinct
  observation dates readable at a 05:00 cutoff); the release clock is anchored by a receipt
  (16:15 America/New_York).
- **Tested and why short**: one full-history package serves every value; a release *archive* has not yet
  been read. This lane has authorised exactly one bounded GET to the Board's H.10 release archive to
  settle it, so this question only survives if that GET shows the archive does not date each release.
- **What an acceptable answer provides**: the exact release-archive URL, or a statement that only the
  current week's release is dated.

## Model-definition decisions — NOT source questions

These are named so Astra does not answer them by supplying a different instrument:

| Id | Decision | Bearing |
| --- | --- | --- |
| D5 | Whether this book proceeds with F22 credit data under whatever terms ICE's licence states, or refuses it | owner risk acceptance, **not** a grant: an owner's approval cannot create a provider's storage permission |
| D7 | Whether F6 consumes the LBMA benchmark or an exchange contract, and which redistribution licence it relies on | instrument; the licence is the provider's to give, and contract documentation does not approve a swap |
| D9 | The F8 reading rule (what turns a statement into a bias reading) | model |
| K-3M-CONVENTION | Whether F18 reads a discount-basis bill or a constant-maturity yield | model |
| K-ACM-ROLE | Whether the ACM term premium is an input or a slope component | model |
| Owner Q3 | Whether F7/F23/F24 are restated as scheduled-actuals-only | model change: a restated requirement, **not** satisfaction of the shipped one |
| Q4/DXY | Whether F11/F12/F13 are restated around a different instrument | model + permission; any substitute is stored, labelled and reported under its own identity and never inherits the official DXY label |
| F10 | Index versus ETF as the equity leg | model |

Two boundaries that hold for every answer: an **H1 file in this repository is comparison evidence, never
a requirement or a trading-day calendar for this backtest**; and no session may be dropped from the 521 —
a previous release that is valid at the cutoff counts, an expired print is recorded as expired, and a
missing observation stays missing.


