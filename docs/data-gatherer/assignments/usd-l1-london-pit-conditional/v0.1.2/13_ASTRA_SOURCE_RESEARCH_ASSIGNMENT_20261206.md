# Astra source-research assignment — USD 25-factor backtest

**Status:** PREPARED FOR MANUAL HANDOFF — **NOT SENT**. Nothing in this package was transmitted to Astra or to any
provider. The owner carries it to Astra and brings Astra's response back; this lane verifies the response and builds
the collection.
**Prepared:** 2026-12-06 (Europe/London) · **Prepared by:** data-gatherer lane · **Assignment version:** `v0.1.2`
**Backtest:** USD 25-factor backtest · **Assignment:** `usd-l1-london-pit-conditional` · **Model:** `usd-layer1-challenger-v1`
**Requirements register:** 62 requirement statements, 25 factor chains, 13 open questions (`Q-01`…`Q-13`), 16 flagged
ambiguities (`A-01`…`A-16`); SHA-256 `7ed23d1d9b83e1641299e29ca88aec672dbca2e28993f42e1a7c758c2b31eab2`.

---

## 0. What this document is, and what it is not

This is a **research assignment**, not a shopping list, not a purchase order and not a source approval. It contains
everything Astra needs without access to our repository: the backtest's identity and requested period, all 25 factors
and what each actually requires, the requirements that constrain source choice, what data we already hold, what
provider access exists and what its samples proved, the candidate sources already researched, and the specific
questions still open.

**Three vocabulary words are used precisely and must survive into Astra's answer:**

| Class | Meaning |
|---|---|
| **FACT** | Something a document, a published page or a recorded probe established. Reproducible. |
| **PROPOSAL** | This lane's or the coordinator's recommendation. Not agreed, not approved, may be wrong. |
| **UNVERIFIED** | Claimed but not demonstrated — no sample, no terms, no timestamp. |

Provider-access verdicts use one fixed vocabulary: `ACCESS_ACTIVE` (the route returned data with the credential in
hand), `PUBLIC_NO_CREDENTIAL` (a free public file answered), `NOT_ENTITLED` (credential valid, product not
subscribed), `CREDENTIAL_REFUSED`, `RATE_LIMITED`, `NO_CREDENTIAL`, `ERROR` (provider state unknown).

**This assignment does not authorise any of the following, and Astra must not propose that we do them without a
separate owner decision:** buying data, starting trials, spending API credits, incurring overage, contacting
providers, subscribing, changing a live workflow, changing the storage schema, substituting a proxy instrument for a
declared target, or filling in an unresolved numeric parameter.

**Astra must not be replaced.** This task is not to be delegated to the H1 model, to a sub-model, or to another
backtest's requirements. The H1 material in this repository is a different model with different inputs; it is
explicitly refused as a requirement source here.

---

## 1. The backtest's identity and the requested period

### 1.1 Identity

| Item | Value |
|---|---|
| User-facing backtest | **USD 25-factor backtest** |
| Assignment id / version | `usd-l1-london-pit-conditional` / `v0.1.2` |
| Model / candidate | `usd-layer1-challenger-v1` / `USD-L1-LONDON-PIT-CONDITIONAL` |
| Asset and session | USD, London 05:00 cutoff, point-in-time conditional |
| Cohort | **`RETROSPECTIVE_RECONSTRUCTION`** — a proposed historical cohort assembled from what was publicly obtainable by each cutoff. It is **not** an authentic issued forecast, and results are never pooled with authentic replay or prospective shadow. |
| Gate now / next gate | `ASTRA_CONFIRMED` / `SOURCES_RESOLVED` |
| Source plan | `PROPOSED_PENDING_SAMPLE_VERIFICATION` — a proposal, not source approval |
| Factor count | 25 chains: 21 with an independent series, 4 shared-lineage transforms (F9, F14, F17, and F25 which reuses F7's definition at first print) |

### 1.2 Requested period

| Item | Value |
|---|---|
| Requested start boundary | **2024-12-01 05:00 Europe/London** (a Sunday, so not an eligible session) |
| First eligible session start | **2024-12-02** |
| Last session start | **2026-11-30** |
| Final endpoint | **2026-12-01 05:00 Europe/London** |
| Scored weekday session starts | **521** (calendar span 730 days) |
| Session definition | t0 = 05:00 Europe/London; t1 = 05:00 Europe/London on the next **local calendar date**, resolved separately with a pinned IANA timezone database. **Never** t0 + 24 elapsed hours. UTC instants, offsets and elapsed hours are all stored. |
| Session eligibility | Monday–Friday local date; every requested session is retained |
| Achieved coverage | Tracked separately, and never used to move the requested bounds |

**Warm-up (retrieved, never scored).** The scored window is 2024-12-02 → 2026-11-30. Earlier observations are needed
only for the declared lookbacks:

| Family | Lookback | Retrieval starts | Note |
|---|---:|---|---|
| US nominal rates (`DGS2`, `DGS10`) | 20 business days | 2024-10-28 | 20 valid prior observations plus a five-weekday holiday reserve; the exact 20th prior weekday before 2024-12-02 is 2024-11-04 |
| US real yield (`DFII10`, `DFII5`) | 20 business days | 2024-10-28 | Same reserve |
| VIX (`VIXCLS` / Cboe close) | 5 business days | 2024-10-28 | Longest declared VIX lookback |
| Broad dollar feature (`DTWEXBGS`) | 20 business days | 2024-10-28 | Feature only, never the DXY label |
| German 2Y (Bundesbank) | 20 business days | 2024-10-28 | Convention pairing still a model decision |
| Credit OAS (`BAMLH0A0HYM2`) | 20 business days | 2024-10-28 | FRED history starts 2023-12-01 and covers this |
| Gold (auction or declared futures alternative) | 20 business days | 2024-10-28 | Instrument choice open |
| QQQ / Nasdaq-100 / NQ | 20 business days | 2024-10-28 | Instruments are not interchangeable |
| Events and calendar | 90 calendar days | 2024-09-03 | Prior comparators and schedule context only; no current-consensus backfill |
| DXY target label | none | 2024-12-01 | Both endpoints must be official cash values at 05:00 London |

**What the label is.** The label instrument is the **official ICE DXY cash index** — not a broad-dollar index, not
EUR/USD, not futures, not Friday close or Monday open, and not a broker `DXY.cash` CFD. r = log(P1/P0); UP if
r > EPS_LABEL, DOWN if r < −EPS_LABEL, otherwise FLAT. `EPS_LABEL` is unresolved (Q-03) and must be justified from
quote precision, not from outcomes. A missing or invalid endpoint produces `UNSCORABLE_LABEL` — never forward-filled,
interpolated or substituted.

**What is already collected for this period.** One component — the US 2Y nominal yield (`DGS2`, `CH-F2`) — is
collected and sealed as dataset version 6: 521/521 sessions, all 521 package digests reproduced, and **all 521 sessions
carry a value** under the declared transform. The operand window was the last thing to close: dataset version 5 left the
sessions starting 2024-12-02 and 2024-12-03 short of six observations because its read floor (2024-11-25) sat after the
two business days the transform needs, and 2024-11-28 was Thanksgiving with no H.15 value. Version 6 was collected
under an owner-authorised floor of 2024-11-21, and each added observation (2024-11-21, 2024-11-22) was checked against
the affected sessions' cutoffs before it was used. That is an **engine-input** result for one component: it is not a
source-approval or source-availability result, it does not move the period above, and it says nothing about the other
eight declared inputs (`DGS2_WARM_UP_COLLECTION_V6_20261206.md`).

---

## 2. All 25 factors, and what each actually requires

Read the "Required variables" column as **what the model needs to exist**, not as a vendor series name. Where a
requirement still names an unresolved instrument, that is the question Astra is being asked to help answer — it is not
a licence to pick one silently.

`Stored` uses the inventory's fixed vocabulary: **identity match** (the register and the stored vendor symbol agree
word for word), **partial** (one leg or one field of the requirement is stored), **substitute only** (something is
stored but it is a different instrument the register may prohibit), **absent** (nothing eligible), **no own series**
(the chain declares no field), **metadata ledger** (the requirement is the gatherer's own status record).

| Code | Factor | Chain id | Requirement (status) | Required variables | Stored | Open Q |
|---|---|---|---|---|---|---|
| F1 | VIX level and risk regime | `live.f1-vix-level` | CH-F1 UNRESOLVED | VIX index level; prior observation history | identity match | Q-04 |
| F14 | VIX level and change at the cutoff | `risk.vix-level-and-change-at-cutoff` | CH-F14 FIXED | VIX level; VIX change at cutoff | partial | — |
| F2 | US 2Y yield delta | `live.f2-us-2y-delta` | CH-F2 UNRESOLVED | DGS2 level; prior observations | identity match | Q-04 |
| F3 | US–DE 2Y spread delta | `live.f3-us-de-2y-spread-delta` | CH-F3 UNRESOLVED | DGS2; German 2Y (instrument unresolved); both legs' observation times | partial | Q-04 |
| F4 | US 10Y real yield delta | `live.f4-real-yield-delta` | CH-F4 UNRESOLVED | DFII10; optional DFII5; matched DGS10/DGS5 | partial | Q-04 |
| F20 | Real yield delta (10Y and 5Y) | `rates.real-yield-delta` | CH-F20 CONDITIONAL | DFII5; DFII10; matched nominal legs | partial | — |
| F18 | US front-end delta (2Y and 3M) | `rates.us-front-end-delta` | CH-F18 UNRESOLVED | DGS2; a named 3M bill series; quote conventions | partial | Q-04 |
| F19 | Relative front-end delta | `rates.relative-front-end-delta` | CH-F19 UNRESOLVED | foreign legs `[country, tenor, curve_type]`; matched US leg; aggregation rule | partial | Q-04 |
| F21 | Term premium and curve | `rates.term-premium-and-curve` | CH-F21 UNRESOLVED | DGS10; DGS2; a named term-premium model output and its parameters | partial | Q-04 |
| F22 | Credit spread delta | `rates.credit-spread-delta` | CH-F22 UNRESOLVED | named HY OAS series; rating/maturity/composition; release age | absent | Q-04 |
| F5 | DXY / broad dollar delta | `live.f5-dxy-delta` | CH-F5 UNRESOLVED | DTWEXBGS level; prior observations | identity match | Q-04 |
| F6 | Gold delta | `live.f6-gold-delta` | CH-F6 UNRESOLVED | GOLD_SOURCE; GOLD_INSTRUMENT; trading hours; roll/adjustment convention | substitute only | Q-04 |
| F9 | Dollar smile regime | `live.f9-dollar-smile` | CH-F9 FIXED | no field of its own — registered interactions over retained coordinates | no own series | — |
| F10 | Equity versus USD | `live.f10-equity-versus-usd` | CH-F10 UNRESOLVED | QQQ price/return; price timestamp; distribution/roll/basis; entitlement | partial | Q-04 |
| F7 | US economic surprise | `live.f7-economic-surprise` | CH-F7 UNRESOLVED | first actual; pre-release consensus **with as-of time**; prior value known; event/component/unit/period; standardisation scale | absent | Q-05 |
| F8 | Fed bias text | `live.f8-fed-bias` | CH-F8 UNRESOLVED | official statements/projections/minutes/speeches; release timestamps; prior comparator; extractor id/version; expectation reference | absent | Q-08 |
| F25 | Release surprise at first print | `macro.release-surprise-at-first-print` | CH-F25 UNRESOLVED | first actual; pre-release consensus; component/unit/period; release timestamps | absent | Q-05 |
| F11 | USD session momentum | `fx.usd-session-momentum` | CH-F11 UNRESOLVED | same-source DXY observations at trailing endpoints | substitute only | Q-01 |
| F12 | USD overnight range position | `fx.usd-overnight-range-position` | CH-F12 UNRESOLVED | same-source DXY observations in the frozen window; admissible cutoff quote C | substitute only | Q-13 |
| F13 | USD session volatility regime | `fx.usd-session-volatility-regime` | CH-F13 UNRESOLVED | same-source DXY observations on a frozen sampling grid | substitute only | Q-01 |
| F16 | USD safe-haven demand | `risk.usd-safe-haven-demand` | CH-F16 UNRESOLVED | BASIS_SOURCE and tenor/convention; SKEW_SOURCE pair/tenor/delta/orientation; or timestamped flow/positioning | absent | Q-12 |
| F15 | Risk-on/off cross-asset state | `risk.risk-on-off-cross-asset-state` | CH-F15 UNRESOLVED | retained VIX/equity/gold/credit components; optional venue-verified BTC or futures; component ages | partial | Q-04 |
| F23 | Known releases inside the window | `calendar.known-releases-between-cutoff-and-endpoint` | CH-F23 UNRESOLVED | event identity; type; scheduled instant with IANA offset; schedule vintage; coverage state; phase/package id | absent | Q-06 |
| F24 | Distance from high-impact events | `calendar.days-since-and-until-high-impact-events` | CH-F24 UNRESOLVED | next and last event instant by type; importance classification | absent | Q-06 |
| F17 | Data-quality gate for abstention | `data.quality-gate-for-abstention` | CH-F17 FIXED | source identity state; clock states; completeness; age in seconds; declared criticality | metadata ledger | — |

**Counts, from the inventory rather than from this table.** 25 factors; 21 with an independent series and 4
shared-lineage; 75 required-variable pairs over 69 distinct variable names; stored states 3 identity match, 9 partial,
4 substitute-only, 7 absent, 1 no own series, 1 metadata ledger. **No factor yet covers the window end.** Sixteen
factors have *something* stored; that is not the same as sixteen factors being collectable, and the sections below
say which is which.

---

## 3. The 25 factors in detail, grouped so shared sources can serve several factors

The requirement statements below are quoted from the register. `Fields`, `Frequency`, `Clock` and `Revisions` are the
register's own declarations and are what a candidate source must be able to satisfy. "Astra" lines state the specific
determination wanted for that factor.

### Family A — the USD label and everything that must be measured on it (F5, F9, F11, F12, F13)

**TGT-01 / TGT-02 — the label itself.** *"Label instrument is the official ICE DXY cash index. Its authorised source,
effective-dated methodology/version, exact timestamped history and redistribution rights must be identified; no other
dollar measure may stand in for it."* Fields: ICE DXY index level; methodology version; publisher; rights. Frequency:
two observations per session (t0, t1). Clock: publisher observation stamp plus publication/dissemination time.
Revisions: index corrections and methodology changes retained with effective dates. Rejected substitutes, named in the
register: **broad-dollar indices, EUR/USD, futures, Friday close, Monday open, and a broker `DXY.cash` labelled
official**. TGT-02 adds: *"Both endpoints must be actual same-source DXY observations stamped under a frozen publisher
timestamp-resolution convention; quote precision must be recorded."*

- **Astra:** the exact ICE cash-index series identifier, the licence route that reaches historical 05:00 London
  values, the methodology version with effective dates, the stamp convention and resolution, the correction record,
  and — critically — **whether a 05:00 London cash value exists at all**. If it does not, say so plainly: that is a
  finding, not a failure. Four factors (F11, F12, F13 and the label) hang on the answer.

**F5 — broad dollar feature.** *"FRED DTWEXBGS is a broad trade-weighted dollar index, explicitly not ICE DXY. It may
be acquired as its own named series; its availability follows H.10 release, not the row date."* Frequency: daily
(H.10 weekly release).
- **Astra:** nothing to buy. Confirm the H.10 publication clock (Mondays, 4:15 p.m. ET) and the vintage archive
  (ALFRED reports 409 `DTWEXBGS` vintages from 2019-02-04 against observations from 2006-01-02 — the archive starts
  later than the observations, which matters for warm-up before 2019).

**F9 — dollar smile regime (no own series).** *"F9 has no independent raw series. It may use registered interactions
among retained VIX, policy, relative-growth or funding coordinates; no separate historical smile weight or vote
exists."*
- **Astra:** no source is requested. The open item is that **relative-growth and funding coordinates are not in the
  source plan**; if the model needs them, they are new requirements, not a substitution. Say which coordinates you
  believe are obtainable, and mark them as new requirements rather than as answers to F9.

**F11 — session momentum.** *"Momentum must be measured on the same official DXY source as the label, from declared
trailing endpoints with admissibility evidence. A proxy feature may be named but cannot become the label."*
- **Astra:** the trailing endpoints depend entirely on TGT-01's answer. If the official source has no intraday or
  05:00 stamp, F11 is infeasible on the official source; a proxy is allowed as a *feature* but must be named and kept
  out of the label.

**F12 — overnight range position.** *"Same-source DXY observations in (t0-L_RANGE, t0] with an admissible cutoff quote
C are required. H=max, L=min; RP=(C-L)/(H-L), RW=(H-L)/C; reject H<=L; RP outside [0,1] is bad data, never clipped;
DU and DL are derived identities, not independent inputs."*
- **Astra:** what makes a cutoff quote admissible — exact stamp at t0, a declared tolerance, or the close of a bar
  ending at t0 — and the print frequency the source actually provides (Q-13, A-07). State the source's minimum
  inter-observation interval.

**F13 — session volatility regime.** *"Same-source DXY log returns on a frozen sampling grid are required to compute
RV = sqrt(sum r_i^2) over a frozen pre-cutoff window, unannualised as declared. This is an optional abstention-gate
input, not a directional sensor."*
- **Astra:** whether the official source prints often enough to support a pre-cutoff RV grid, and at what interval.
  If it does not, F13 is optional and can be declared unavailable — that is an acceptable answer.

### Family B — volatility (F1, F14)

**F1 — VIX level and risk regime.** *"Cboe spot VIX daily close is required for level and delta(K); a close-to-cutoff
change is allowed only when both actual observations exist and qualify."* Frequency: daily close.
- **FACT already established:** Cboe publishes a public `VIX_History.csv` covering 1990-01-02 to 2026-11-30
  (475,420 bytes at the 2026-12-01 read); the 2026-11-27 close of 23.81 is exactly the FRED `VIXCLS` value in the same
  sample. FRED/ALFRED report 3,983 `VIXCLS` vintages from 2010-11-22.
- **Astra:** confirm Cboe as publisher of record; the **publication clock** of the official close (the exact time the
  value becomes publicly obtainable, not the observation date); whether any vintage/as-of archive exists (FRED via
  ALFRED is the only one found so far); and the **storage and redistribution rights** for a private research copy.
  Also state the quote precision.

**F14 — VIX level and change at the cutoff (no own series).** *"F14 adds no independent raw series: it is a level and
change transform over the same VIX lineage as F1. A close-to-cutoff measure requires a genuinely obtainable
observation at both times."*
- **The ambiguity, stated exactly:** nothing reachable prints an intraday VIX, so "an observation at the cutoff" can
  only be the last *completed close* before 05:00 London. That is a definition question with no numbered register
  question behind it.
- **Recommended answer, with consequences:** define the change as **close-to-close over K business days**, with K
  declared alongside the F1 lookback, and compare the last completed close before t0 with the close K business days
  earlier. Consequence: F14 is computable from the same single daily source as F1 and needs no intraday feed; it also
  means F14 cannot distinguish "yesterday's close" from "today's pre-cutoff move". If instead an intraday VIX value is
  required, a new intraday source becomes a new requirement and F14 stays blocked until it is approved.
- **Astra:** confirm or reject that close-to-close definition, and say whether any licensed intraday VIX series exists
  with a documented historical publication clock.

### Family C — USD rates and credit (F2, F3, F18, F19, F21, F4, F20, F22)

**F2 — US 2Y nominal delta (already collected).** *"US 2Y nominal constant-maturity yield (FRED/H.15 DGS2 lineage) is
required as level and delta(K) in basis points, with actual publication, receipt and vintage evidence."* Frequency:
daily.
- **FACT:** FRED maps `DGS2` to release **H.15 Selected Interest Rates**, posted daily at **4:15 p.m. ET**; ALFRED
  reports 5,161 `DGS2` vintages (earliest 2005-06-28) and observations from 1976-06-01. The U.S. Treasury daily yield
  curve is a public official cross-check with year files back to 1990 and no observation-level vintage archive.
- **Astra:** resolve **publisher of record** — is FRED the publisher or a redistributor of H.15 (A-02)? — and name the
  authoritative vintage archive. The operative timing fact for a 05:00 London cutoff is that the H.15 value for date D
  is published at 4:15 p.m. ET on D, so at 05:00 London on D+1 the current value is still **D's**, and a value for D+1
  does **not** exist yet. Confirm that reading and state any holiday/reschedule behaviour.

**F3 — US–DE 2Y spread delta.** *"The US-DE 2Y spread needs DGS2 and a German 2Y series with matched convention and
source-calendar evidence; only a nonredundant basis (level, one leg's delta, or the spread delta) may be selected."*
Fields: DGS2; German 2Y series (unresolved instrument); both legs' observation times. Frequency: daily; both legs
independently timestamped. Clock: per-leg publication and receipt, with asynchronous calendars retained. Revisions:
per-leg vintages; a republished leg cannot silently change the spread. Previous release: one leg may be older than the
other and the age gap is recorded, not erased.
- **FACT:** the German leg is the whole problem. The only German source in hand is the Bundesbank's public daily
  term-structure data — `ZST` (Svensson spot, sampled as nine rows including weekend no-value rows) and `ZAR` (derived
  2.0-year yield, 2.41 where the matched `ZST` row is 2.40). No Schatz constant-maturity yield, no OIS curve and no
  euro-area aggregate is held. The register's own note is explicit that Schatz, CMT and OIS definitions are not
  interchangeable without evidence.
- **The convention trap:** `DGS2` is a coupon-equivalent constant-maturity yield published on the U.S. H.15 calendar. A
  Bundesbank derived yield carries a German publication clock and the German holiday calendar. A spread across the two
  is a spread of two non-equivalent conventions on two asynchronous calendars — permitted only if it is declared as
  such, which is precisely what the register demands and what no candidate has yet supplied.
- **Astra:** name the German leg (Bundesbank `ZAR` or `ZST`, or another official German or euro-area source), state its
  exact instrument convention (par yield, zero-coupon spot, Svensson-derived), its tenor basis, and its publication time
  in Europe/Berlin; confirm or refute that `ZAR` is the correct par-yield companion to `DGS2`; state the weekend and
  German-holiday behaviour; and say which single nonredundant basis to register — level, one leg's delta, or the spread
  delta — given that the register permits only one (A-11).

**F18 — US front-end delta (2Y and 3M).** *"A named US bill/3M series is required alongside DGS2; DGS3MO and DTB3 are
candidates that are not convention-equivalent, so a spread requires explicit harmonisation and evidence."* Frequency:
daily.
- **Astra:** pick and justify one 3M series — `DTB3` (secondary-market 3-month bill, investment basis) versus
  `DGS3MO` (constant-maturity, coupon-equivalent) — and state the harmonisation that makes a spread against `DGS2`
  legitimate, or say that no spread should be built. Both are on the existing FRED access; the question is convention,
  not access.

**F19 — relative front-end delta.** *"Foreign front-end legs are required with an explicit country set, tenor and curve
type (OIS or sovereign), a matched US leg, and an aggregation rule if a panel is used."* Frequency: daily; per-country
publication calendars.
- **FACT:** the only foreign front-end source in hand is the Bundesbank's public daily series. No other country, no
  OIS curve and no weighting scheme has been selected.
- **Astra:** propose a country set, and for each leg the exact series, the curve type (OIS versus sovereign), the
  tenor, the publication calendar and zone, and the aggregation rule. If the honest recommendation is "one country
  only", say that and mark the factor as a single-country signal rather than a panel.

**F21 — term premium and curve.** *"Matched DGS10 and DGS2 provide slope and delta. A term-premium estimate requires a
named model with period-available parameters and a consistent par/zero-coupon basis; a slope is not a term premium."*
Frequency: daily.
- **FACT:** `DGS10` and `DGS2` are reachable on the existing FRED access (5,160 and 5,161 ALFRED vintages). A
  term-premium model output is **not** on the FRED API.
- **Astra:** name a term-premium model whose **parameters are available per period** (for example the ACM model
  published by the New York Fed, or another named model), give the direct link to its historical parameter downloads,
  state the basis (par versus zero-coupon) and how it is reconciled with the constant-maturity yields. If the model's
  parameters are only published as a current snapshot, say so — a current snapshot is not a period-available vintage.

**F4 — US 10Y real yield delta.** *"US 10Y TIPS real yield is required as level and delta(K); an optional 5Y real
yield and matched nominal legs may be used only as declared, nonredundant coordinates."* Frequency: daily.
- **FACT:** `DFII10` is on the existing FRED access with 5,142 ALFRED vintages from 2005-10-12 and observations from
  2003-01-02. A correction recorded in this assignment: the register names `DFII10` without naming its publisher, and
  the H.15 release **carries no real-yield column** — the series traces to the Treasury real yield curve, redistributed
  by FRED. The register's own wording has not been amended (A-03); treat the correction as a finding to confirm, not
  as an assumption.
- **Astra:** confirm the publisher of record and the real-yield methodology (indexation lag, interpolation), and state
  the release clock. Confirm whether matched nominal legs are needed or merely allowed.

**F20 — real yield delta, 10Y and 5Y.** *"A 5Y real yield and real-curve shape are the only possible additions to F4;
the same 10Y real series duplicates F4 and must not be counted twice."* Status: **CONDITIONAL.**
- **The ambiguity:** the statement permits a 5Y addition but does not say whether both legs are required or whether
  the factor is a curve-shape term. No numbered register question covers it.
- **Recommended answer, with consequences:** treat F20 as the **pair** (`DFII5` delta, `DFII10` delta), mark the 10Y
  leg `shared_with: CH-F4`, and count it once. Consequence: F20 needs one new series (`DFII5`, same account, same
  release) and no new access; if the model only ever reads the 10Y leg, F20 collapses into F4 and should not be scored
  as a separate sensor.
- **Astra:** confirm `DFII5` exists on the same release with the same coverage and clock as `DFII10`, and state whether
  any separately published real-curve term (for example a 5s10s real slope series) exists that is not merely a
  difference of the two legs.

**F22 — credit spread delta.** *"The credit series must be named with rating, maturity, index composition and rights.
ICE BofA US HY OAS / FRED BAMLH0A0HYM2 is a candidate, not a confirmed source; level and delta(K) are required in
basis points."* Frequency: daily.
- **FACT:** `BAMLH0A0HYM2` is reachable on the existing FRED access; ALFRED reports 784 vintages, but **FRED
  observations start 2023-12-01**, which covers the window plus warm-up but not earlier history. FRED maps it to the
  ICE BofA Indices release. ICE copyright applies.
- **Astra:** confirm the index definition (rating bucket, maturity, composition, OAS construction), the release clock
  and whether the FRED start date is a licensing limit or a data limit. Identify a **direct ICE BofA history route**
  only if the FRED start date or the rights block the use; state its terms and what differs. Distinguish private
  storage from public redistribution in the answer.

### Family D — gold (F6)

**F6 — gold delta.** *"A gold instrument and source must be named and verified: an XAU/USD bullion stream or a
separately declared contract/auction. The claimed Coinbase XAU-USD feed is not certified."* Frequency: daily or per
session as declared.
- **FACT:** two gold series are already stored and **both are identity mismatches**: `GLD` (a fund, 584 rows) and an
  OANDA `XAU/USD` broker quote (790 rows). Neither is the LBMA Gold Price auction. The OANDA route is live
  (`ACCESS_ACTIVE`), and that changes nothing about identity. LBMA/IBA history sits behind an IBA licence with no public
  export; 10:30 and 15:00 London auctions are documented.
- **Astra:** name the instrument that the factor should read — LBMA Gold Price (IBA) at the 15:00 London auction, a
  named CME futures contract, or a named spot stream — with the direct documentation link, the exact stamp, the
  historical coverage, the correction policy, and the licence terms split by lane. If you recommend CME futures, state
  the contract, the roll convention and why it is a separately declared instrument rather than a substitute.

### Family E — equity (F10)

**F10 — equity versus USD.** *"A verified QQQ ETF payload with a frozen return convention is required, or a separately
registered equity/index/futures feature. QQQ, Nasdaq-100 and NQ futures are not interchangeable."* Frequency: daily or
per session as declared.
- **FACT:** a QQQ price series is stored (1,002 rows from 2022-10-03) but the archive is a proxy bundle with no
  entitlement or fund-NAV provenance. Alpha Vantage returns adjusted closes on the existing access — a third-party
  adjusted series, not the official fund record.
- **Astra:** name the official record (Invesco QQQ fund close/NAV), its historical export route, the return convention
  (adjusted versus unadjusted, distributions, splits), the 4 p.m. ET market-return basis and the entitlement. If
  Nasdaq-100 or NQ futures is the better instrument, say so as a **separately registered** feature with its own basis
  and roll, not as a QQQ substitute.

### Family F — cross-asset state and safe-haven demand (F15, F16)

**F15 — risk-on/off cross-asset state.** *"The risk state needs named VIX, equity, gold and credit components; an
optional BTC or futures input may be added only if explicitly registered. No undocumented composite is permitted."*
Frequency: per component.
- **FACT:** VIX and credit are reachable; equity is an alternative; gold is blocked; a BTC spot series and a crypto
  fear-and-greed index are stored but neither is venue-verified.
- **Astra:** nothing new is needed beyond F1, F10, F6 and F22 — but state the **component set** you would register and
  the **component age** rule that makes a stale component visible rather than silently absent.

**F16 — USD safe-haven demand.** *"A named basis, skew or independently timestamped flow/positioning source is
required, with tenor, convention and quote orientation. All three remain unresolved; no proxy automatically isolates
signed insurance demand."* Frequency: daily or as declared.
- **FACT:** no source is named anywhere in the register. Candidates already identified: CFTC Commitments of Traders
  (free weekly public file; report date versus publication time must be recorded separately), Cboe SKEW (public daily),
  CME or OCC options data (not free), FX options risk reversals (no source selected).
- **Astra:** propose one concrete basis, skew or positioning source with tenor, convention, orientation, historical
  coverage and publication clock — or recommend dropping F16 for this cycle. A recommendation to drop it is a valid
  answer and is currently the recorded proposal (D10).

### Family G — releases and the event calendar (F7, F25, F23, F24)

**F7 — US economic surprise.** *"A surprise requires the official first actual and a genuinely earlier archived survey
consensus for the same event, component, unit and period: surprise = A0 - Cpre. A separate revision_news field is
required. The stored opaque usd_signal is excluded."* Frequency: event-based.
- **The two data halves are not equally hard.** Official **first actuals** are obtainable from the publishing agencies
  (BLS release archives, BEA news releases, Census, the Federal Reserve) and, for some series, as ALFRED first-release
  vintages. An **archived pre-release consensus with an as-of timestamp** is the binding gap: the register requires
  the consensus *as published before the release*, not a later "forecast" field.
- **FACT on candidates:** Forex Factory via RapidAPI is `NOT_ENTITLED` (valid key, HTTP 403 "You are not subscribed to
  this API"). Trading Economics documents a point-in-time route and fields `Forecast`, `TEForecast`, `Actual`,
  `Previous`, `Revised`, `LastUpdate`, but exposes **no `forecast_as_of` field** and no sample: UNVERIFIED.
- **Astra:** identify an archived consensus source that can prove, for a given release, **what the consensus was before
  the release and when it was published**. Give the documentation link, a described sample (three releases across two
  families near the start and the end of the window), first-print versus revision separation, and the terms. If no
  affordable route exists, say so and recommend how F7 and F25 should be declared unavailable.

**F25 — release surprise at first print.** *"F25 tests the same surprise definition as F7 strictly at first print: the
first actual minus the consensus published before the release, for the same component, unit and period. It is not a
second independent dataset."* Frequency: event-based.
- **Astra:** the same archive answers F7 and F25; what F25 adds is evidence that the **first print** is identifiable and
  separable from later revisions, with its own publication clock. State whether the candidate archive keeps first
  prints, and how a revision is distinguished from a restatement.

**F23 — known releases inside the window.** *"A versioned official event schedule known by t0 is required, with
source-universe/coverage state, event type and phases, and event_present[type] for the declared interval. A known empty
universe is not absence of all shocks."* Frequency: event-based; schedule read per session.
- **FACT:** official BLS/BEA/Census/Federal Reserve/ECB pages are public and carry printed times, and dated captures
  exist for sampled events (for example a BLS 2013 reschedule sequence that proves the *method*, not this window's
  coverage). A current page is **not** a vintage: a capture taken today cannot show what the schedule said on a
  historical date. 253 commercial-feed event rows exist in storage inside the window, but they carry no schedule
  vintage, no IANA offset and no official capture, so none of them is eligible.
- **Astra:** the practical route to a *versioned* official schedule for 2024-09-03 → 2026-12-01: dated official
  captures, publisher archive pages, or a vendor with schedule vintages. Give the exact route, the coverage you can
  evidence, and how reschedules are recorded. State the event universe and phase/package definitions you recommend
  (CPI, PCE, Employment Situation, FOMC decision/statement/projections/conference, GDP advance/second/third, retail
  sales, ISM manufacturing/services, ECB), and mark each as verified or proposed.

**F24 — distance from high-impact events.** *"The same schedule is required to compute signed elapsed seconds to the
next known event and since the last known release, by event type, with an explicit absent/unknown state when no known
event exists."* Frequency: per session.
- **Astra:** the same source as F23, plus an **importance classification** and a deterministic rule for which event
  wins when several of the same type are known or types overlap. No arbitrary infinity or zero filling.

### Family H — Fed text (F8)

**F8 — Fed bias text.** *"A dated official document archive and a prior comparator are required, plus a fully
specified reproducible extractor. Only then may text_change = score(current) - score(prior) be built. The unversioned
hawkish/dovish string is excluded."* Frequency: event-based.
- **FACT:** the source route is public (Federal Reserve statements, projections, minutes, speeches) and a statement
  archive is already staged in this repository but **not wired**. The missing pieces are the comparator (prior
  statement, prior expected path, or prior projections), the extractor identifier and version, and the
  model-information boundary.
- **Astra:** confirm the official archive route and its publication timestamps, then state which comparator is
  defensible and what a reproducible extractor must record so the same text yields the same score later. Do not
  propose a proprietary sentiment feed as a shortcut: the register excludes an unversioned bias string, and a vendor
  score would be a new, different feature.

### Family I — data-quality gate (F17)

**F17 — quality gate for abstention.** *"A per-source timing, identity and completeness ledger plus declared model
criticality is required. It is categorical integrity metadata with no directional weight."*
- **FACT:** this is not a market source. The four session fields (`input_completeness`, `input_verification`,
  `decision_status`, `label_availability`) and a missing-policy enum are implemented and enforced on every stored
  session package.
- **Astra:** no source is requested. One residual definition question: who declares per-source criticality, and what
  should the gate record before it is declared? **Recommended answer:** the gatherer records
  `criticality: UNDECLARED` and never infers it; the gate may not abstain *because of* criticality until the model
  configuration declares it.

**Coverage check for this section.** All 25 factors appear above: F1, F14 (B); F2, F18, F19, F21, F4, F20, F22 (C);
F6 (D); F10 (E); F15, F16 (F); F7, F25, F23, F24 (G); F8 (H); F17 (I); F5, F9, F11, F12, F13 (A). Four chains — F9,
F14, F17, F20 — have **no numbered register question**, which is why each carries an explicit recommended answer
above rather than a question number.

---

## 4. Shared requirements that decide whether a source is suitable

These apply to every source Astra proposes. A source that satisfies a factor's statement but fails one of these is not
suitable, and saying why is more useful than a tentative recommendation.

**The clock.** *LED-02:* "The seven-clock ledger must be recorded per input: scheduled release and schedule-vintage
time, actual release, first publicly obtainable, vendor dissemination, local ingestion/receipt, and revision/vintage
time." *Consequence:* a source must be able to state **when a value became publicly obtainable**, not only the date it
describes. Where a publisher has no publication instant, the source must say so explicitly and the record carries
`UNKNOWN`, never a guess and never zero.

**Observation date is not proof of availability.** The operative test is whether a value for date D existed at
05:00 London on D+1. An observation date, an ALFRED vintage date or a "data as of" banner does not prove that. For
example, the H.15 rate for D is posted at 4:15 p.m. ET on D, so at 05:00 London the value for D+1 does not exist yet
and D is still current. A source that only says "daily" has not answered the question.

**Status vocabulary.** *LED-06:* every input status is one of `PUBLISHED_CURRENT`, `NOT_YET_PUBLISHED`,
`PREVIOUS_RELEASE_STILL_CURRENT`, `MISSING_AT_SOURCE`, `RETRIEVAL_FAILED`, `REVISED`, `UNKNOWN`. `UNKNOWN` is never
treated as zero. *LED-05:* each source has a frozen maximum age-for-purpose and expected calendar; a closed-market
observation may be valid but aged, and one universal age limit is not permitted.

**First prints versus revisions.** *LED-03:* each retrieval stores an immutable payload hash and the vintage tag, and a
revised series never replaces the original snapshot inputs. *LED-07:* first prints and revisions are separate
timestamped objects. *Consequence:* a vendor that silently backfills history is unsuitable for first-print work unless
the original releases are separately obtainable.

**Consensus before the release.** *LED-04:* consensus must be the value published **before** the release. A later
"forecast" field is not a substitute.

**The events ledger.** *EV-03:* effective-dated schedules with IANA offsets, no hard-coded EST or CET; *EV-04:* releases
count inside the half-open interval (t0, t1]; *EV-05:* surprise = first actual minus pre-release consensus for the same
event, component, unit and period; *EV-06:* revision news is separate from surprise.

**The label.** *TGT-05:* corrections retained with effective dates; *TGT-06:* a missing or invalid endpoint gives
`UNSCORABLE_LABEL`; *TGT-07:* t0 and t1 are resolved separately with a pinned timezone database.

**Duplicates and missingness.** *X-01:* one observation per source, series, observation time and vintage — declared
twice is a defect, not a feature. *X-02:* missing is declared on the stored session, never repaired by
forward-filling or interpolation.

**Acquisition discipline.** *X-04:* bounded, resumable, idempotent retrieval with a manifest; retrospective runs get
their own run ids; nothing is overwritten. *X-05:* internal raw and derived storage is Supabase, never vendor runtime
files.

**Rights, in four separate lanes.** *X-03:* access, licence and redistribution terms are confirmed per source before
acquisition, and no purchase, credit expenditure or overage is authorised by any of these documents. Every candidate
must be assessed on four independent lanes: (1) internal derived feature use, (2) private raw storage, (3) engine
input, (4) public redistribution. Failing lane 4 does **not** block lanes 1 to 3. Conflating them is the most common
way a usable source gets wrongly rejected.

---

## 5. Compatible data already held

Measured from a value-private Supabase snapshot, not from a document. Snapshot observed **2026-12-06T14:00:41.929Z**
(snapshot file SHA-256 `0fbcf1e7…`, content SHA-256 `543e2394…`); the post-collection measurement is a second snapshot at
**2026-12-06T16:05:00.372Z**. Row counts below come from the first snapshot and are the per-factor classification basis.
Nothing here is redistributable; raw values stay private.

| Stored series | Vendor symbol | Rows | First → last observation | Inside window | Duplicate dates | What it is relative to the requirement |
|---|---|---:|---|---:|---:|---|
| `us_2y_yield` | `DGS2` | 998 | 2022-10-03 → 2026-09-30 | 458 | 0 | Identity match for CH-F2; separately re-collected and sealed as dataset version 6 for the whole window, 521/521 sessions with a computed change |
| `us_10y_yield` | `DGS10` | 998 | 2022-10-03 → 2026-09-30 | 458 | 0 | Identity match for F21's nominal legs; stops 2026-09-30 |
| `us_10y_real_yield` | `DFII10` | 998 | 2022-10-03 → 2026-09-30 | 458 | 0 | Partial for F4/F20 (10Y leg only) |
| `vix_level` | `VIXCLS` | 1031 | 2022-10-03 → 2026-09-30 | 472 | 0 | Identity match for F1; stops 2026-09-30 |
| `dxy_level` | `DTWEXBGS` | 996 | 2022-10-03 → 2026-09-25 | 456 | 0 | **Broad-dollar index, not ICE DXY** — partial for F5, unusable as the label |
| `de_2y_yield` | `BBSIS.D.I.ZAR…` + `DE2Y_PLACEHOLDER` | 2134 | 2018-01-02 → 2026-04-30 | 354 | **21** | Partial for F3/F19 and it carries two identifiers plus duplicate dates: it needs repair before reuse |
| `gold_spot_usd` | `GLD` | 584 | 2024-01-02 → 2026-04-30 | 353 | 0 | **Substitute only** — a fund, not bullion, not the auction |
| `xauusd_spot` | `XAU-USD` (OANDA) | 790 | 2024-01-02 → 2026-04-30 | 456 | 0 | **Substitute only** — broker quote, not the auction |
| `qqq_nq_proxy` | `QQQ` | 1002 | 2022-10-03 → 2026-09-30 | 458 | 0 | Partial for F10 — no entitlement or NAV provenance |
| `btc_usd_spot` | `BTC-USD` | 1461 | 2022-10-01 → 2026-09-30 | 669 | 0 | Optional F15 input only; not venue-verified |
| `crypto_fear_greed` | `ALTERNATIVE_ME_FNG` | 849 | 2024-01-02 → 2026-04-30 | 516 | 0 | Not registered by any factor |
| `dcoilwtico`, `eurusd`, `gbpusd`, `xagusd_spot` | `DCOILWTICO`, `DEXUSEU`, `GBP_USD`, `XAG_USD` | 995 / 996 / 1036 / 1031 | 2022-10-03 → 2026-09-29/30 | 455–474 | 0 | Not registered by any factor |

**Aggregate.** Macro table: 7 keys, 8,004 rows, 3,172 inside the window. Price table: 8 keys, 7,895 rows, 3,793 inside
the window. Event tables: 107 historical rows and 274 current rows. Source manifests: 19. Market snapshot tables:
604 USD, 602 EUR, 832 gold, 604 NQ, 850 BTC, 1,555 current.

**What is genuinely compatible today.** Only four series match a requirement by name, unit and instrument: `DGS2`,
`DGS10`, `DFII10` and `VIXCLS` — and only `DGS2` has been collected across the whole requested window under a sealed
version. Everything else is either a different instrument, a different convention, a partial leg, or unregistered.

**What is deliberately not counted as held.** The 725-morning reconstruction panel named D-01 in the register, the
253 commercial-feed event rows, and the opaque `usd_signal` column. A reconstructed panel is not a receipted
availability record; an event feed without schedule vintage is not a versioned schedule; and the signal column is
excluded by the requirement itself.

**Known data defects to fix before reuse, none of which is a reason to buy anything:** `de_2y_yield` carries two
vendor identifiers and 21 duplicate dates; every stored series stops between 2026-04-30 and 2026-09-30, short of the
window end; `gold_spot_usd` and `xauusd_spot` are identity mismatches for the gold requirement.

---

## 6. Existing provider access, and what its samples actually proved

Credentials live in a local encrypted store (15 entries, 13 manifest names plus `DEEPSEEK_API_KEY` and
`RESEARCH_WORKER_PASSWORD`). A key proves **retrieval on this machine** for one route. It proves nothing about storage
rights, redistribution, or whether the route carries the instrument the register names.

| Provider | What the plan names for it | Depth / frequency / limits | Release, revisions, publication time | Verdict |
|---|---|---|---|---|
| **FRED** | `DGS2`, `DGS10`, `DFII10`, `DFII5`, `DTB3`, `DTWEXBGS`, `BAMLH0A0HYM2`, `VIXCLS` | Daily; `DGS2` from 1976-06-01, `DGS10` 1962-01-02, `DFII10` 2003-01-02, `BAMLH0A0HYM2` **only from 2023-12-01**; no per-key quota documented in the plan | Publication time comes from the release (H.15 daily 4:15 p.m. ET, H.10 Mondays 4:15 p.m. ET, ICE BofA release for the OAS); revisions only via ALFRED vintages | `ACCESS_ACTIVE` |
| **ALFRED** (same key) | first-release and vintage evidence for every series above | `DGS2` 5,161 / `DGS10` 5,160 / `DFII10` 5,142 / `DTWEXBGS` 409 / `VIXCLS` 3,983 / `BAMLH0A0HYM2` 784 vintages | The only route in hand that yields **original releases** rather than the latest value, and the only one with a per-observation first-public date | `ACCESS_ACTIVE` |
| **U.S. Treasury** | official cross-check on the H.15 curve; real-yield methodology | 231 rows in the 2026 file; daily; year files back to 1990 | Official daily table with a stated embargo time; **no observation-level vintage archive** established | `PUBLIC_NO_CREDENTIAL` |
| **Cboe** | official VIX daily close | 1990-01-02 → 2026-11-30 (475,420 bytes at the 2026-12-01 read) | End-of-day close only; **no vintage/as-of archive**; the exact publication clock is not established | `PUBLIC_NO_CREDENTIAL` |
| **Bundesbank** | German 2Y: `ZAR` derived yield or `ZST` Svensson spot | daily, back to at least 2018; 11 rows for a four-day probe window | a `last update` stamp with no explicit zone; no per-observation vintage archive surfaced | `PUBLIC_NO_CREDENTIAL` |
| **OANDA** | broker candles; the legacy `XAU/USD` gold return and `DXY.cash` both live here | instrument-dependent; the account's own entitlement | **no publisher release time and no revision archive** — a broker quote is a price the broker made, not a release | `ACCESS_ACTIVE` |
| **Alpha Vantage** | legacy QQQ daily, EUR/USD daily, gold daily | 100 daily rows per call on the free tier; rate-limited | adjusted close only; no revisions; no release time; **not** an official fund or index record | `ACCESS_ACTIVE` |
| **Forex Factory via RapidAPI** | calendar and consensus candidate | unreachable: HTTP 403 "You are not subscribed to this API." | nothing can be said about clocks or revisions | `NOT_ENTITLED` |
| **ICE Data Indices** | official ICE DXY cash index — the label | no public price, no entitlement, no history export | product page documents `DX` futures settlement 14:59–15:00 ET and no 05:00 London cash stamp | *not probed*: nothing to probe with |
| **Trading Economics** | point-in-time calendar with `Forecast`/`LastUpdate` | advertised, unproven; a trial is capped at 100,000 points / 100 requests | no `forecast_as_of` field documented; whether `Forecast` is the pre-release value is **unproven** | *not probed*: no account |
| **LBMA / IBA** | gold auction, 10:30 and 15:00 London | behind an IBA licence; no public history export | auction times documented; corrections and redistribution behind the licence | *not probed* |
| **Invesco / Nasdaq / CME** | QQQ official fund close, Nasdaq-100, or NQ futures | no confirmed full-history export | 4 p.m. ET market-return basis documented; fund, index and futures are **not interchangeable** | *not probed* |
| **ISM** | Manufacturing (1st business day, 10:00 ET) and Services (3rd, 10:00 ET) | current and past-month reports public; historical access and fee unresolved | first print versus revision is not separable from the public report | *not probed* |
| **CFTC / CME / OCC** | positioning, open interest, options skew for F16 | CFTC COT is a free weekly public file; CME/OCC options data is not | weekly report date versus publication time must be recorded separately; no source selected | *not probed* |

**The probe itself, so its evidential weight is clear.** `scripts/probe_data_provider_access.js` makes **one** request
per provider over **one** route, 20-second timeout, no retries, no paging, no redirects; credentials are never printed
and are redacted in the recorded route. Evidence file: `acquisition/samples/provider-access-probe-20261206.json`
(4,479 bytes, SHA-256 `46ccd3f8ec6538a81bb951b532629e35bd1eacf28d7e163b953f4265a98b1b71`, containing no key, token or
cookie). Results: FRED 200 (1 observation), ALFRED 200 (2 vintage dates), Treasury 200 (231 rows), Cboe 200 (HEAD, no
body), Bundesbank 200 (11 rows), OANDA 200 (account list), Alpha Vantage 200 (100 rows), Forex Factory 403.

**Two readings that matter and are easy to get wrong.** First, the Forex Factory 403 means the **credential is valid
and the subscription is absent** — buying the subscription is a decision, not a bug fix, and it is not authorised.
Second, `OANDA_API_TOKEN` being active makes `DXY.cash` and `XAU/USD` reachable *today*; both were already stored and
already rejected. **Access is not identity**, so those rejections stand on identity, not on availability.

---

## 7. Candidate sources already researched

Classes: **FACT** = documented evidence in hand; **PROPOSAL** = our recommendation, not agreed; **UNVERIFIED** = claimed
but no sample, no terms, no timestamp. `ACCESS/COST UNCONFIRMED` means no public price or paid route is established —
it does **not** mean "buy it".

| Family and chains | Candidate | Class | What is already established | What remains |
|---|---|---|---|---|
| USD target label (TGT-01/02, F11, F12, F13) | ICE Data Indices U.S. Dollar Index cash index, catalogue record `NYICDX`; `DX` futures and broker `DXY.cash` are not substitutes | FACT identity / PROPOSAL source | ICE Currency Indices page; `NYICDX` catalogue row; `DX` settlement 14:59–15:00 ET; no 05:00 London cash stamp found | ICE entitlement, exact cash identifier, methodology version, stamp convention, correction record, a 10-session sample and a quote. ACCESS/COST UNCONFIRMED, no public price |
| US nominal rates (F2, F18, F21) | FRED `DGS2`, `DGS10` (H.15), U.S. Treasury daily curve as official cross-check | FACT | H.15 mapping; 5,161 and 5,160 vintages; five-row samples including the 2026-11-26 null; Treasury 2026 CSV | Per-date release clock evidence; storage rights; the 3M convention choice for F18 |
| US real yield (F4, F20) | FRED `DFII10`, plus `DFII5` for F20 | FACT | H.15 mapping; 5,142 vintages from 2005-10-12; five-row sample | Real-yield methodology and indexation basis named; publisher-of-record correction confirmed |
| German / euro 2Y (F3, F19) | PROPOSAL: pair `DGS2` with Bundesbank `ZAR` 2.0-year derived yield; keep `ZST` Svensson spot as a separate series | PROPOSAL | Exact `ZST` key and a nine-row sample including weekend no-value rows; `ZAR` 2.41 versus `ZST` 2.40 | `ZAR` nine-row sample; publication zone; full-history vintages; whether `ZAR` is the agreed par-yield leg |
| Term premium / curve (F21) | No source selected; a named model with versioned estimates and parameter vintages | none yet | — | Model choice, parameter export, vintage. ACCESS/COST UNCONFIRMED |
| Credit spread (F22) | FRED `BAMLH0A0HYM2`; direct ICE BofA history not needed on coverage grounds | FACT coverage / PROPOSAL source | ICE BofA release mapping; 784 vintages; observations from 2023-12-01; five-row sample | FRED/ICE storage and derived-publication rights; index composition and OAS definition named |
| Volatility (F1, F14) | Cboe official VIX daily close for identity; FRED `VIXCLS` / ALFRED for vintage evidence | FACT | Cboe `VIX_History.csv` 1990-01-02 → 2026-11-30; 2026-11-27 close 23.81 matches FRED; 3,983 FRED vintages | Cboe storage and redistribution rights; the publication clock; publisher-of-record statement |
| Broad-dollar feature (F5) | FRED `DTWEXBGS` (H.10), explicitly not DXY | FACT | H.10 mapping; 409 vintages from 2019-02-04; observations from 2006-01-02; five-row sample | None technical. Keep separate from the label |
| Gold (F6) | PROPOSAL: LBMA Gold Price administered by IBA, 15:00 London auction; CME futures as a separately specified alternative | FACT clock / PROPOSAL source | LBMA/IBA pages; 10:30 and 15:00 London auctions; history behind an IBA licence | IBA licence, exact stamp, five-session sample, terms. ACCESS/COST UNCONFIRMED |
| QQQ (F10) | PROPOSAL: Invesco QQQ official fund close/NAV; Nasdaq-100 and CME NQ are separate alternatives | FACT identity / PROPOSAL source | Invesco QQQ page; 4:00 p.m. ET market-return basis; official fund data identified | Historical export and rights; which instrument; adjusted versus unadjusted convention |
| ISM (F7, F25, F23) | PROPOSAL: ISM Manufacturing PMI headline first print; Services only if the model requires it | FACT schedule / PROPOSAL source | Manufacturing first business day 10:00 ET; Services third business day 10:00 ET; current reports public | Historical first prints and revisions, release timestamps, terms. ACCESS/COST UNCONFIRMED |
| Pre-release consensus (F7, F25, EV-05) | PROPOSAL: Trading Economics only after written confirmation and a sample; otherwise an alternative archived consensus with as-of timestamps | UNVERIFIED | Point-in-time wording; fields `Forecast`, `TEForecast`, `Actual`, `Previous`, `Revised`, `LastUpdate`; **no `forecast_as_of`**; no sample | Written confirmation that `Forecast` is the pre-release value; three releases across two families at both ends of the window with as-of timestamps; first print versus revision |
| Official event calendar (F23, F24, EV-01, EV-03) | PROPOSAL: dated official captures plus release/reschedule evidence for BLS, BEA, Census, ISM, Federal Reserve and ECB | PROPOSAL | Official pages public; 2013 BLS reschedule method; a 2023-12-05 BEA capture; a 2024-01-02 FOMC capture | Dated captures around both ends of the window plus every reschedule and actual release time; no complete 2024–2026 vintage archive exists |
| FOMC text (F8) | PROPOSAL: official Federal Reserve statements, projections, minutes and speeches with a versioned extractor | FACT route / PROPOSAL use | `D-07` archive and lexicographer staged and frozen 2026-11-14; official release timestamps | Comparator decision, extractor version, information boundary |
| Positioning / safe-haven flow (F16, F15) | No source selected; CFTC, CME or OCC candidates only | none yet | — | Source selection, three weekly reports with publication timestamps, terms. ACCESS/COST UNCONFIRMED |

---

## 8. The specific unresolved source questions

### 8.1 Numbered register questions still open (13)

`Q-01` Which authorised source, methodology version and timestamp stamp convention define the official ICE DXY label at
05:00 Europe/London, what is the quote precision, and how are historical corrections handled? The document requires the
official index and rejects every substitute, but supplies no source.

`Q-02` What is the eligible-start population and holiday policy, and what happens to a Friday session whose endpoint
falls on a closed Saturday? The document requires the policy to be frozen before evaluation but does not supply it.

`Q-03` What flat band EPS_LABEL should classify UP/DOWN/FLAT, and on what quote-precision or development evidence is it
justified?

`Q-04` For each chain, which named source and instrument should be used — German 2Y convention, 3M bill series, foreign
country panel and curve type, term-premium model, gold instrument and licence, equity instrument (QQQ ETF vs index vs
future), credit index and its rights?

`Q-05` What are the actual publication clocks, vintage archives, consensus archives and revision sources per series,
and which cohort (authentic replay, retrospective reconstruction, prospective shadow) is being built? The document
fixes the requirement but not the evidence. *(The cohort half is answered: `RETROSPECTIVE_RECONSTRUCTION`. The clock,
vintage, consensus and revision evidence remains open — that is this assignment's core.)*

`Q-06` Which release families, components, importance classes, package ids, phases and reschedule records define the
event universe, and at what boundary? The document names eight families as examples for this assignment but does not
supply complete component definitions or archives.

`Q-07` For each source, what age limit and calendar rule distinguishes a previous release that is still current from
missing data, and how should a verified/unverified/combined split be reported over the same population?

`Q-08` Which text corpus, prior comparator, extractor and model-information boundary would make a learned text feature
admissible? The document excludes the current unversioned bias string and requires a defensible boundary.

`Q-09` Which suspected duplicate coordinates are truly identical under matched source, time, vintage and transform, and
which are only correlated representations? No lineage audit has been performed.

`Q-10` What sample dates, development/validation/holdout split, exposure registry, dependence blocks, multiplicity rule,
margins and model artefacts apply? *(Not a source question; listed so the boundary is visible.)*

`Q-11` What are the licence, access route, cost and redistribution terms for each source, and which rows may be
committed versus kept outside Git? No purchase or credit spend is authorised.

`Q-12` Which basis, skew, flow or positioning sources (if any) should represent safe-haven demand or positioning, and
how are unscheduled shocks represented? The document names no source and forbids inferring the state from future USD
direction.

`Q-13` What exactly makes the F12 cutoff quote C admissible — exact stamp, tolerance, or a declared window — and how is
LEVEL_DEFINITION / CROSS_TOLERANCE fixed in index units?

### 8.2 Flagged ambiguities (16), each still flagged

These are not questions to Astra about *where* data lives; they are the definition gaps that make a source answer
unusable until resolved. Each is listed with its recorded treatment so nothing is silently assumed.

| Id | Issue | Treatment |
|---|---|---|
| A-01 | The catalogue names Cboe spot VIX while `VIXCLS` is a daily-close distribution; which close is authoritative for level and change is unstated | Flagged: either source must be confirmed with its publication clock |
| A-02 | F2 names "FRED/H.15 DGS2" without saying whether FRED publishes or redistributes, or which vintage archive is authoritative | Flagged: publisher and archive to be confirmed |
| A-03 | F4 names `DFII10` without its publisher; H.15 carries no real-yield column and the series traces to the Treasury real yield curve | Flagged: publisher-of-record correction is a review item, not an assumption |
| A-04 | F8 requires a "prior comparator" without defining it (prior statement, prior expected path, prior projections), and the scoring reference expectation is undefined | Flagged: comparator and reference expectation must be named before any text feature is built |
| A-05 | F16 names no source at all for basis, skew or flow | Flagged: the chain cannot be acquired until a source is selected |
| A-06 | F23/F24 require a schedule "known by t0" without defining schedule freshness; a strict short-freshness rule would reject every correct calendar | Flagged: a schedule-specific freshness/applicability rule must be confirmed |
| A-07 | F12 requires an "admissible cutoff quote C" without saying whether it must be exactly at t0, within a tolerance, or the close of a bar ending at t0 | Flagged: the stamp rule must be frozen with the target contract |
| A-08 | F15 permits an "optional separately verified venue BTC or futures input" without naming venue, contract or price type | Flagged: an optional instrument must be named before selection |
| A-09 | An event at t1 may be recorded but its response may not enter the label; how such a session is labelled is unstated | Flagged: ordering evidence and reporting rule must be frozen |
| A-10 | F24 says "the next known event" without a rule for which wins when several of a type are known or types overlap | Flagged: a deterministic selection rule is required |
| A-11 | F3 lists level, one leg's delta, or the spread delta as a "nonredundant selected basis" but does not say whether a level and a delta of the same spread may coexist | Flagged: the registered feature list must resolve membership |
| A-12 | The standardised surprise uses an "earlier-only scale" with no estimator, window or missing-prior treatment | Flagged: the normalisation artefact is a development input |
| A-13 | F13 requires same-source DXY returns on a frozen sampling grid, but no grid is defined and the print frequency may not support it | Flagged: feasibility depends on the unresolved target source |
| A-14 | The seven-clock ledger is designed but the mapping from clocks to F17 integrity states and model criticality is unspecified | Flagged: the state machine must be designed and reviewed |
| A-15 | F9 interactions may involve VIX, policy, relative growth or funding coordinates, but membership, coefficients and signs are not supplied | Flagged: interaction membership must be registered before evaluation |
| A-16 | "Previous release that remains current" must be distinguished from missing data, but no per-source rule defines when a release stops being current | Flagged: the per-source rule is a review item and a configuration field |

### 8.3 Proposals this lane puts forward for the four questions the register does not ask

These are proposals, offered so that no factor is left unanswered. They are not decisions and Astra may reject any of
them with reasons.

| # | Proposal | Consequence if accepted | Consequence if rejected |
|---|---|---|---|
| P-1 | F14's "change at the cutoff" = close-to-close over K business days on the F1 daily close | F14 needs no intraday feed and is computable from one source | F14 stays blocked pending an approved intraday VIX source |
| P-2 | F20 = the pair `DFII5` delta plus `DFII10` delta, 10Y leg marked `shared_with: CH-F4` and counted once | One extra series on existing access; no new rights | F20 collapses into F4 and should not be scored as a separate sensor |
| P-3 | F9 registers its interaction coordinates explicitly; any new coordinate is a new requirement, not a substitution | F9 becomes buildable once membership is agreed | F9 remains a documented gap with no invented weights |
| P-4 | F17 records `criticality: UNDECLARED` and never infers it | The gate cannot abstain on criticality until the model declares it | The gate needs a criticality source and an owner |

### 8.4 Owner decisions already recorded, and what is still withheld

Only one collection authorisation is recorded for this assignment's data: **D1 — collect the US 2Y nominal series for
the full requested window**, given on 2026-12-05, extended on 2026-12-06 by `D1-WARMUP` (a seven-day warm-up) and
`D1-WARMUP-FLOOR` (that warm-up widened to a read floor of 2024-11-21), and executed and sealed as dataset version 6.
Every other
decision affecting sources is **not** given: the target and stamp (D5), the consensus route (D3), the gold instrument
(D7), the equity instrument (D8), the text comparator (D9), the positioning source (D10), fiscal and growth coordinates
(D11), and any paid access. Astra must not read silence as consent, and must not treat a recommendation as an
entitlement.

---

## 9. The return format requested

One record per factor. If a factor shares a source with another, still return a record for each — the shared part may be
stated once and referenced, but no factor may be left blank.

```
FACTOR            : F<n> — <name>
CHAIN             : <chain id>            REQUIREMENT: <CH-Fn, status>
SOURCE            : <provider> / <dataset> / <series or instrument id>
DOCUMENTATION     : <direct URL>          ACCESS: <direct URL or entitlement page>
RETRIEVAL         : API | downloadable file | archive   <endpoint or file name>
COVERAGE          : <first date> .. <last date> at <frequency>; evidence: <what you saw>
WARM-UP           : <earliest observation needed for the declared lookback>
CLOCK             : <when the value becomes publicly obtainable, per observation or per release>
VINTAGES          : <revision archive? original releases? pre-release consensus? yes/no + where>
EXISTING ACCESS   : SUITABLE | SUITABLE_AFTER_TEST | NOT_SUITABLE_AS_IS | UNAVAILABLE
NEEDS TESTING     : <the specific bounded test, and what result would change the verdict>
PRIVATE-USE TERMS : <lane 1 internal use, lane 2 private raw storage, lane 3 engine input>
REDISTRIBUTION    : <lane 4 public raw and derived — stated separately, never as a blocker for 1-3>
ALTERNATIVE       : <route if the preferred one is unavailable, and exactly how it differs>
NEXT ACTION       : <the single next concrete step for the data gatherer>
CLASS             : FACT | PROPOSAL | UNVERIFIED   (per statement, not per record)
```

Then, separately:

1. **Shared sources** — a list of datasets that serve more than one factor, with the factor ids each one serves, so one
   collection route can be built.
2. **Usable findings first** — what can be collected now, in the order you would collect it.
3. **Difficult cases** — factors that are blocked, with the exact blocker and the owner decision needed.
4. **Clarifications** — for every ambiguity you hit, the exact clarification required and your recommended answer with
   its consequence.
5. **Nothing purchased, nothing contacted** — a statement that no trial, subscription, purchase or provider contact was
   made on our behalf.

---

## 10. The message to send with this document (verbatim, as issued by the owner)

Paste this block as the message and send this document with it. Do not edit it; the constraints in it are the owner's,
not the compiler's.

> Find practical sources for the data required by this USD 25-factor backtest.
>
> Prioritise:
> 1. Compatible data already stored.
> 2. APIs and subscriptions we already have.
> 3. Suitable free official sources.
> 4. New paid sources only when existing and free options cannot meet the requirement.
>
> Use the supplied requirements and access audit. Do not replace this model with the H1 model or another model.
>
> For each factor, identify the exact underlying datasets. Group shared sources so we can build one collection route
> serving several factors.
>
> Return:
> - Factor and requirement identifiers.
> - Exact provider, dataset, series or instrument.
> - Direct documentation and access links.
> - Retrieval method: API, downloadable file or archive.
> - Evidence of historical coverage and required frequency.
> - Necessary warm-up history.
> - Publication timing and whether historical revisions, original releases or pre-release forecasts are available
>   where needed.
> - Whether existing access appears suitable, and what still needs testing.
> - Known private-use and storage restrictions, separately from public redistribution.
> - A recommended alternative where the preferred route is unavailable, clearly explaining any differences.
> - The next concrete action for the data gatherer.
>
> The requested period is 521 session starts from 2024-12-02 through 2026-11-30, with the final endpoint at 05:00
> Europe/London on 2026-12-01. Include earlier observations needed for calculations, without treating them as scored
> sessions.
>
> Several factors are calculated from shared inputs. Identify those inputs without inventing missing calculations or
> model rules.
>
> Use existing research rather than starting again. Separate verified facts, proposals and unverified claims.
>
> Do not leave a factor unanswered merely because it lacks a numbered review question. Where its requirement is
> ambiguous, state the exact clarification needed and recommend an answer with its consequences.
>
> Do not silently substitute instruments or drop factors. Do not buy, subscribe, start trials or contact providers.
>
> Return a practical collection plan, with usable findings first and difficult unresolved cases clearly separated.

---

## 11. Attachments — exact files, and whether you actually need them

**This document is deliberately self-contained.** Everything required to answer is inside it. Astra cannot read local
repository paths, so nothing below is a link — these are local files the owner can attach **only if you ask for the
underlying JSON**. If you need them, name the one you need and the owner will attach that file.

| What it is | Full Windows path | Bytes |
|---|---|---:|
| Authoritative requirements register (62 statements, 25 chains, 13 questions, 16 ambiguities) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\requirements.register.json` | 119,887 |
| Provider access audit and probe verdicts | `D:\trading-agent-data-gatherer\docs\data-gatherer\PROVIDER_ACCESS_AUDIT_20261206.md` | 19,090 |
| Existing Astra review package (per-factor review, already answered once) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\11_ASTRA_SOURCE_REVIEW_PACKAGE.md` | 73,498 |
| Source decision sheet (candidate sources, corrections, periods) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\07_SOURCE_DECISION_SHEET.md` | 31,287 |
| Source access evidence (dated samples and what each proved) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\06_SOURCE_ACCESS_EVIDENCE.md` | 28,556 |
| Requirements review package (full requirement tables) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\01_REQUIREMENTS_REVIEW_PACKAGE.md` | 54,802 |
| Central inventory matrix (factors against stored data) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\10_CENTRAL_INVENTORY_MATRIX.md` | 24,597 |
| Central inventory machine record | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\inventory\usd-25f-central-inventory.json` | 111,236 |
| Provider probe evidence (no keys, no tokens) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\acquisition\samples\provider-access-probe-20261206.json` | 4,479 |
| Rights-lane matrix, per source | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\acquisition\samples\rights-lane-matrix.json` | 6,471 |
| ICE DXY catalogue row and page evidence | `...\acquisition\samples\ice-index-catalogue-dxy-row.json` and `...\ice-official-page-evidence.json` | 997 / 2,362 |
| Trading Economics point-in-time evidence (the unproven consensus claim) | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\acquisition\samples\trading-economics-point-in-time-evidence.json` | 5,231 |
| Bundesbank `ZST`/`ZAR` nine-row sample | `D:\trading-agent-data-gatherer\docs\data-gatherer\assignments\usd-l1-london-pit-conditional\v0.1.2\acquisition\samples\bundesbank-german-2y-sample.json` | 2,599 |

The two `...` rows share the `acquisition\samples` directory of the path directly above them; every other path is
written out in full.

---

## 12. What this package does not establish

- **No source is approved.** The source plan remains `PROPOSED_PENDING_SAMPLE_VERIFICATION`.
- **No entitlement is implied.** Search visibility, a public file and a working API key are three different things.
- **No access test was made for this handoff.** The only probe evidence is from 2026-12-06 and is recorded above.
- **No factor is moved to green by this document.** Stored data does not make a factor complete, and a shared source
  does not make several factors complete.
- **Nothing was sent, purchased, trialled or contacted.** This package is prepared for the owner to hand over.

**Compiled from** (all read on 2026-12-06): the requirements register (SHA-256 `7ed23d1d…`), the provider access audit,
the v0.1.2 source decision sheet, the central inventory and its storage snapshots (`0fbcf1e7…` at 14:00:41Z and the
post-collection snapshot at 16:05:00Z), the seeded dataset seal `front.v5` (521/521 sessions, manifest SHA-256
`7ce9c267…`, identity SHA-256 `a0ec8618…`), and the recorded provider probe (`46ccd3f8…`).

**Assignment status for the shared status contract**

| Field | Value |
|---|---|
| Source-package status | **Awaiting owner handoff to Astra** |
| Not to be read as | "Astra is running", "sources approved", "sources resolved" |
| Engine-input status | Separate. US 2Y nominal (`CH-F2`) sealed at version 6, 521/521 sessions, every session carrying a computed change under the declared six-operand transform. Every other factor remains uncollected, and a factor is never ready because this one component is complete. |


















