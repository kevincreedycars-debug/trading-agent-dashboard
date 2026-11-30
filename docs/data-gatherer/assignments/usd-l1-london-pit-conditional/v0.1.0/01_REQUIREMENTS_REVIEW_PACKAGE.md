# Requirements extraction — USD asset-level final adjudication (stage 3)

**Assignment:** `usd-l1-london-pit-conditional` · **Assignment version:** v0.1.0
**Prepared:** 2026-11-30 · **Status:** `AWAITING_ASTRA_REVIEW` · **Bulk collection:** not started
**Deliverable for:** Astra review, via the owner. No automated Astra connection is assumed.

This package is the Step 1 return of the document-driven data-gatherer workflow: a complete,
referenced extraction of every data requirement needed to implement the supplied source document,
plus the questions the document leaves open, a proposed dataset structure and backtest-period
configuration, and an inventory of existing data with its limitations.

It does **not** finalise a source plan, acquire data or endorse the document's research conclusions.
It is an interpretation offered for correction.

## 1. Source document identity

| Field | Value |
|---|---|
| Title | USD asset-level final adjudication — stage 3 of 3 |
| File | `USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md` |
| Document date | 2026-11-04 |
| Size | 780 lines, 140,703 bytes |
| SHA-256 | `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` |
| Chain | `usd-final-asset-analysis` |
| Final analysis (A) | `00c72274-782f-4160-bd4e-19e83d028fae` v1 · `165a14c3d1d4118a3a3efffd1fead62fed29a61651b526076c910a0e90c8708c` |
| Final red-team (R) | `db7c791b-dc25-4bfd-ae3f-e298d51ff078` v1 · `c58587b6377714f70b65f12b91bb3f668cf64d6e31ffb5753f5184b5ab52fc1d` |
| Supporting adjudication reads | 25 |
| Prompt / contract | Research-prompt-v3.2.0; USD North Star v2.0 |
| North Star contract SHA-256 (as stated) | `e39e13098829fd2f61e53a8430277bcbf04ba103b8ef9f93b914847c19e8369f` |
| Historical inventory identity (as stated) | `a886f1ddcce52d4d8a0af77069b391deb1338275380cccd2e08d41fd61f2d56a` |
| Catalogue snapshot SHA-256 (as stated) | `f4339d7152e7ed366a5129ad35b4ba96ba7d7334bbed32d4ea25a8a25224c491` |
| Document status | `RESEARCH_SPECIFICATION_BLOCKED` — "insufficient exact-session and incremental evidence; conditional candidate specification, blocked from execution pending explicit requirements" |
| Candidate identity | `USD-L1-LONDON-PIT-CONDITIONAL`, specification version `0.1.0`, research only, no deployed rule approved |

What was read: the whole document, including §1–§9, the complete candidate logic, the input
catalogue, the exact range/event/residual definitions, the parameter table, the isolated-backtest
plan and the handoff blocker list. The counts the document states for itself were read from the
document (25 chains, 182 catalogue probes, 28 unordered rates pairs, 8 macro regimes, 8 named release
families) and are not assumed.

**Document-level caution inherited:** this is a same-session adjudication of a same-session review.
Independent review is outstanding and is itself a listed blocker. Nothing in this package converts
that conditional research decision into a deployable rule.

## 2. Extraction scope and method

Every requirement in the companion register (`requirements.register.json`) carries:

- a stable id and the chain(s) it serves;
- a category (target, label, session, universe, clock, provenance, revision, missing policy,
  series, transform, event, calendar, positioning, text, metadata, duplicates, access, storage,
  model artefact, evaluation);
- the requested series/fields;
- transformation, lookback and frequency where the document specifies them;
- the clock and revision rule;
- the treatment of a previous release that is still current;
- status (`FIXED` by the document, `UNRESOLVED`, `CONDITIONAL` or `PROHIBITED`);
- exact source-document references;
- the question id that blocks it, where open.

Rules applied during extraction:

1. A source the document calls a candidate stays a candidate. No source plan is proposed here.
2. A value the document leaves open is `UNRESOLVED` and has no filled number.
3. Ambiguity is recorded, not resolved. Sixteen ambiguities and thirteen questions are listed.
4. Data requirements are separated from model artefacts and evaluation design. Only data is acquired.
5. The extraction is an interpretation and is expected to be corrected.

Register summary: **62 requirements**, **25 chains**, **13 unresolved questions**, **16 flagged
ambiguities**, **11 existing-data entries**.

## 3. Proposed dataset structure

This is a proposal for review, not an approved schema. It reuses the repository's existing generic
historical warehouse pattern (`backtester/sql/003_generic_historical_warehouse.sql`,
`002_usd_historical_market_snapshots.sql`) and the existing Historical data interface, and adds the
vintage/clock ledgers the document requires. No schema change is authorised before the review gate.

### 3.1 Logical tables

| Layer | Proposed table | Purpose and key |
|---|---|---|
| Registry | `historical_source_manifests` (exists) | One row per import bundle: publisher, vendor, dataset, frequency, schema version, licence, checksum, row count |
| Registry | `historical_series_registry` (new proposal) | One row per logical series: canonical key, asset, instrument, unit, source identity, transform version, criticality |
| Raw | `historical_observations` (new proposal, or extend `historical_macro_series` / `historical_price_series`) | One row per (series, observation instant, source, vintage): value, unit, observation timezone, revision tag, payload hash |
| Clocks | `historical_releases` (new proposal) | One row per retrieval/release: scheduled time, schedule-vintage time, actual release, first public, disseminated, ingested, revision time, URL/request id, HTTP status, payload sha256 |
| Events | `historical_economic_events` (exists) + `historical_event_components` (new proposal) | Package id, phase id, component id, period, actual/consensus/prior, first print and revision objects, importance class, source universe/coverage state |
| Calendar | `historical_calendar_vintages` (new proposal) | Effective-dated schedules, IANA offsets, reschedule records, publication time, coverage state |
| Derived | `historical_derived_features` (new proposal) | Feature id/version, session date, input observation ids and hashes, value, validity state, invalidity reason |
| Sessions | `historical_usd_market_snapshots` (exists) or a generic successor | One row per eligible session: t0/t1 UTC and offsets, cohort type, feature validity, target status |
| Control | `historical_dataset_versions` (new proposal) | Dataset version, confirmed spec version, source-plan version, code commit, created time, frozen sample bounds, hash manifest |
| Control | `historical_retrieval_failures` (new proposal) | Source, requested window, attempt, reason, HTTP status, unresolved gap flag |

Names are indicative. The review may map them onto a smaller set, or extend the existing tables with
the same columns. The invariant is more important than the table count: **one raw observation keeps
its source, time, vintage and payload hash, and one derived feature can be rebuilt from the exact
inputs it used.**

### 3.2 Required columns on every raw observation

Series id; asset; instrument/series name; unit; value; observation instant (UTC) plus source-local
offset; observation timezone; revision tag; source manifest id; payload sha256; retrieval instant;
publication instant; first-publicly-obtainable instant; dissemination instant; ingestion instant;
status (`PUBLISHED_CURRENT`, `NOT_YET_PUBLISHED`, `PREVIOUS_RELEASE_STILL_CURRENT`,
`MISSING_AT_SOURCE`, `RETRIEVAL_FAILED`, `REVISED`, `UNKNOWN`); previous-release id where relevant.

### 3.3 Required columns on every derived feature

Feature id and version; session date; formula id; ordered input observation ids and their hashes;
cutoff instant the feature claims; value; validity state; invalidity reason; whether the feature is
required or optional for the selected model; and the model artefact version that consumes it.

### 3.4 Interface

The dataset is exposed through the existing Historical data interface. The interface should read a
frozen dataset version, not "the latest rows": session date, t0/t1, cohort, per-input status, feature
values and validity, target status, and the coverage counts (verified / unverified / combined). No
UI or schema change is made in this step.

## 4. Backtest-period configuration

The source document does not supply a start date, an end date, a session count or a power claim. It
explicitly forbids inventing them. The period is therefore **configuration**, and the current
assignment leaves it unresolved.

`assignment.config.json` currently declares:

| Field | Value | Meaning |
|---|---|---|
| `period.mode` | `AVAILABILITY_DRIVEN` | The sample is the joint feasible history of the confirmed sources |
| `period.start`, `period.end` | `null` | Not chosen; computed and frozen after source confirmation |
| `period.min_sessions` | `null` | Not chosen; no power claim |
| `period.warmup_policy` | per-source lookback plus declared warm-up | No global constant |
| `period.frozen_before_evaluation` | `true` | Sample fixed before any evaluation |

The three supported modes are `FIXED_RANGE` (the owner supplies and freezes both bounds),
`AVAILABILITY_DRIVEN` (bounds computed from joint source feasibility, recorded and frozen before
evaluation) and `ROLLING` (declared rolling window with extension and retention rule). This
assignment uses `AVAILABILITY_DRIVEN` because no dates are authorised yet; the owner or Astra may
switch it to `FIXED_RANGE` by changing configuration, not code.

Why the existing warehouse dates are **not** the assigned period: `run-v1.json` happens to cover
2024-01-02 to 2026-10-12 (725 mornings), but that is a reconstruction built before this source
document, from a different input contract, and it is not a receipted availability record. Reusing its
dates would silently import an old sample. The period must follow the confirmed sources, not the
repository's history.

Warm-up is per source: each lookback consumes earlier admissible observations for that source, and no
global "20 days" or "30 days" is assumed. A source that needs five prior observations needs five
admissible observations, not five calendar days.

## 5. Extracted requirements

Full field-level detail (fields, transform, lookback, frequency, clock, revision and
previous-release rule) is in `requirements.register.json`. This section is the readable summary, with
the same ids and references. Status: **F** = fixed by the document, **U** = unresolved, **C** =
conditional on a later choice, **P** = prohibited.

### 5.1 Target, label, session and ledger

| ID | Requirement | Status | Document reference | Q |
|---|---|---|---|---|
| TGT-01 | Official ICE DXY cash index; authorised source, effective-dated methodology/version, exact timestamped history and rights. No substitute. | U | §Target and information contracts; §4 Rejected; D05 | Q-01 |
| TGT-02 | Actual same-source DXY observations at both endpoints, frozen stamp convention, recorded quote precision. | U | §Target and information contracts; TARGET_SOURCE / STAMP_CONVENTION | Q-01 |
| TGT-03 | Label r = log(P1/P0); UP / DOWN / FLAT band EPS_LABEL, nonnegative and frozen before final test. | U | §Target and information contracts; EPS_LABEL | Q-03 |
| TGT-04 | Eligible-start population and holiday policy frozen before evaluation; Friday ends Saturday. | U | ELIGIBLE_STARTS / HOLIDAY_POLICY | Q-02 |
| TGT-05 | Target corrections and methodology changes retained with original attachment version and evaluation-vintage rule. | U | §ATTACH_LABEL_LATER closing note | Q-01 |
| TGT-06 | Missing endpoint → UNSCORABLE_LABEL after issuance; never fill, interpolate, move endpoints or substitute. | F | §Target and information contracts | — |
| TGT-07 | Resolve t0 / t1 separately at 05:00 Europe/London on consecutive local dates with a pinned tzdb; store UTC, offsets, elapsed hours; never +24h. | F | SESSION_LOCAL_TIME / ZONE / NEXT_DATE | — |
| TGT-08 | Prediction must not inspect P1 or future availability. | F/P | §Target and information contracts; validity failure | — |
| LED-01 | Per-record instrument/series, unit, observation time, timezone/offset and transform version. | F | §Target and information contracts | — |
| LED-02 | Seven-clock ledger: scheduled + schedule vintage, actual release, first public, dissemination, ingestion, revision. | F | §4 Accepted; F17 row | Q-05 |
| LED-03 | Immutable payload hash and revision tag per retrieval; revisions never replace original snapshots. | F | §Missing inputs…; §ATTACH_LABEL_LATER | — |
| LED-04 | Consensus carries its pre-release as-of time when a surprise is used. | F | §Exact event definitions | Q-05 |
| LED-05 | Per-source age-for-purpose, permitted missingness, expected calendar and clocks; no universal age limit. | F | §Missing inputs…; SOURCE_AGE_LIMIT_j | Q-07 |
| LED-06 | Distinguish a current previous release from missing data with an explicit status vocabulary; UNKNOWN is never zero / NO_EVENT. | F | D12; §Missing inputs…; F23 Q5 | Q-07 |
| LED-07 | First prints and revision news are separate timestamped objects. | F | §Exact event definitions; F7 Q8 | Q-05 |
| LED-08 | Failures and gaps flagged; incomplete days retained; verified / unverified / combined split; target exclusions separate. | F | §Isolated-backtest plan › metrics | — |
| LED-09 | COHORT_TYPE frozen: authentic replay, retrospective reconstruction or prospective shadow; receipt evidence where claimed. | U | COHORT_TYPE; D02/D17 | Q-05 |
| LED-10 | MODEL_INFORMATION_BOUNDARY for every learned text/state feature; no model-memory actuals. | U | MODEL_INFORMATION_BOUNDARY; D01 | Q-08 |

### 5.2 Chain requirements — prices, rates and risk

| ID | Chain | Required data, transform and constraints | Status | Q |
|---|---|---|---|---|
| CH-F1 | live.f1-vix-level | Cboe spot VIX daily close; level and delta(K); VIX points; end-of-day publication clock; prior close remains current until the next close; VX futures excluded as a spot substitute. | U | Q-04 |
| CH-F14 | risk.vix-level-and-change-at-cutoff | No independent series; level and change over the same VIX lineage; close-to-cutoff only from genuine observations. | F | Q-04 |
| CH-F2 | live.f2-us-2y-delta | DGS2 level and delta(K) in bp; H.15 publication; ALFRED-style vintage; prior published print remains current. | U | Q-04 |
| CH-F3 | live.f3-us-de-2y-spread-delta | DGS2 plus a German 2Y series with matched convention and source calendar; level, one leg's delta, or spread delta as one nonredundant basis; per-leg vintages; asynchronous age retained. | U | Q-04 |
| CH-F4 | live.f4-real-yield-delta | DFII10 level and delta(K); optional 5Y and matched nominal legs; breakeven as an alternative basis; nominal/real/breakeven are two independent coordinates, not three. | U | Q-04 |
| CH-F20 | rates.real-yield-delta | 5Y real yield and curve shape are the only additions; the 10Y real series duplicates F4. | C | Q-04 |
| CH-F18 | rates.us-front-end-delta | DGS2 plus a named 3M bill series; DGS3MO and DTB3 are candidates, not convention-equivalent; spread only after harmonisation. | U | Q-04 |
| CH-F19 | rates.relative-front-end-delta | Foreign legs with explicit country set, tenor and curve type; matched US leg; country weights; per-country clocks and vintages. | U | Q-04 |
| CH-F21 | rates.term-premium-and-curve | Matched DGS10/DGS2 slope and delta; optional term-premium model with period-available parameters and consistent basis; slope is not premium. | U | Q-04 |
| CH-F22 | rates.credit-spread-delta | Named HY OAS series with rating, maturity, composition and rights; level and delta in bp; ICE BofA US HY OAS / BAMLH0A0HYM2 is a candidate. | U | Q-04 |
| CH-F5 | live.f5-dxy-delta | DTWEXBGS as a broad dollar index, explicitly not DXY; logret(K) or level; H.10 Monday release governs availability; d1/d5/d20 are distinct definitions. | U | Q-04 |
| CH-F6 | live.f6-gold-delta | Gold instrument and source unresolved; XAU/USD bullion or a declared contract/auction; logret(K); hours, roll and adjustments frozen; Coinbase XAU-USD not certified. | U | Q-04 |
| CH-F9 | live.f9-dollar-smile | No independent series; only registered interactions among retained coordinates; no separate smile weight. | F | Q-09 |
| CH-F10 | live.f10-equity-versus-usd | Verified QQQ ETF payload and return convention, or a separately registered equity/index/futures feature; QQQ, Nasdaq-100 and NQ are not interchangeable. | U | Q-04 |
| CH-F15 | risk.risk-on-off-cross-asset-state | Named VIX, equity, gold and credit components; optional venue-verified BTC/futures only if selected; per-component clocks; alignment is not synchronous observation. | U | Q-04 |
| CH-F16 | risk.usd-safe-haven-demand | Basis, skew or timestamped flow source with tenor, convention and orientation; no source is named; no proxy automatically isolates insurance demand. | U | Q-12 |
| CH-F17 | data.quality-gate-for-abstention | Per-source timing, identity and completeness ledger plus model criticality; categorical, no directional weight. | F | Q-07 |

### 5.3 Chain requirements — events, price path and calendar

| ID | Chain | Required data, transform and constraints | Status | Q |
|---|---|---|---|---|
| CH-F7 | live.f7-economic-surprise | Official first actual plus genuinely earlier archived survey consensus for the same event/component/unit/period; surprise = A0 − Cpre; optional earlier-only standardisation; separate revision_news; opaque usd_signal excluded. | U | Q-05 |
| CH-F8 | live.f8-fed-bias | Dated official statements/projections/minutes/speeches plus a prior comparator and a fully specified reproducible extractor; text_change only then; unversioned hawkish/dovish string excluded; model-information boundary required. | U | Q-08 |
| CH-F25 | macro.release-surprise-at-first-print | Same surprise definition as F7, strictly at first print; not a second independent dataset. | U | Q-05 |
| CH-F11 | fx.usd-session-momentum | Same official DXY source as the label; logret(K) at declared trailing endpoints; calendar-day versus trading-observation K explicit; no weekend-gap repair. | U | Q-01 |
| CH-F12 | fx.usd-overnight-range-position | Same-source observations in (t0−L_RANGE, t0] plus admissible C; H=max, L=min; RP=(C−L)/(H−L); RW=(H−L)/C; reject H≤L; no clipping; DU/DL are identities, not raw inputs. | U | Q-13 |
| CH-F13 | fx.usd-session-volatility-regime | Same-source DXY log returns on a frozen grid; RV = sqrt(sum r_i²) over a frozen pre-cutoff window, unannualised as declared; optional abstention gate only. | U | Q-01 |
| CH-F23 | calendar.known-releases-between-cutoff-and-endpoint | Versioned official schedule known by t0 with coverage/universe state, event types and phases; event_present[type] in (t0,t1]; known empty universe ≠ absence of all shocks. | U | Q-06 |
| CH-F24 | calendar.days-since-and-until-high-impact-events | Same schedule; signed elapsed seconds to next known event and since last known release by type; explicit absent/unknown state; no infinity/zero filling. | U | Q-06 |

### 5.4 Event definitions and cross-cutting requirements

| ID | Requirement | Status | Document reference | Q |
|---|---|---|---|---|
| EV-01 | Release family list, component definitions, units and prior/revision conventions are per-assignment configuration. This document names 8 families; they are not defaults. | U | §6 release table | Q-06 |
| EV-02 | Common package id across components and phases; FOMC phases, GDP advance/second/third, ISM components distinct. | F | §6; §Exact event definitions | Q-06 |
| EV-03 | Effective-dated schedules with IANA offsets and reschedules; no hard-coded EST/CET through DST. | U | §6 closing note | Q-06 |
| EV-04 | Exposure interval (t0,t1]; t0 events tracked separately; t1 events recorded; first-availability not inferred from schedule equality. | F | §Exact event definitions | Q-06 |
| EV-05 | Surprise = first actual − pre-release consensus; earlier-only normalisation; no surprise without consensus; upcoming actuals prohibited. | F/U | §Exact event definitions; CONSENSUS_AGGREGATOR | Q-05 |
| EV-06 | Revision news = newly published prior − previously known prior, on its own clock. | F/U | §Exact event definitions | Q-05 |
| EV-07 | Positioning needs independent holdings/flow/options data, not release distance; no source named. | U | §6 closing note | Q-12 |
| X-01 | Duplicate/identity audit before consolidation; source, time, vintage and transform equality; no blanket deletion; grouped ablations. | F/U | §5; D06 | Q-09 |
| X-02 | Invalid selected feature never zero-filled or substituted; optional failures quarantined; fallback only via frozen list. | F | §Missing inputs… | — |
| X-03 | Licence, access route and redistribution terms confirmed per source; no purchase or credit spend authorised. | F/U | §Data requirements, blockers and handoff | Q-11 |
| X-04 | Bounded, resumable, idempotent collection with a manifest per run; retrospective runs get separate ids and never overwrite prior vintages. | F | §Missing inputs… | — |
| X-05 | Store raw and derived layers in Supabase with provenance; expose through the existing Historical data interface; no schema/interface change before the gate. | F | §Data requirements…; CODEX.md | — |
| X-06 | Model artefacts (scaling, coefficients, thresholds, gate, fallback priority, extractor versions) are required build inputs, not market data; all unresolved. | U | §Score…; §Parameter table | Q-10 |
| X-07 | Sample dates, splits, untouched holdout, exposure registry and warm-up are configuration; no invented dates or power claim. | U | §Isolated-backtest plan | Q-10 |
| X-08 | Required baselines: always-up, always-down, majority class, separate flat/no-change, momentum, calendar/weekday, RV-only, complete research baseline. | F | §Isolated-backtest plan | Q-10 |
| X-09 | Purge, embargo and uncertainty blocks follow actual dependence, not a fixed invented day count. | U | §Isolated-backtest plan | Q-10 |
| X-10 | Programme-level multiplicity rule and family error level, covering failed and discarded variants. | U | D10 | Q-10 |
| X-11 | DELTA_MIN, equivalence margin, coverage floor, calibration criterion; confidence metrics reported as not applicable, not zero error. | U | §Isolated-backtest plan | Q-10 |
| X-12 | Shadow runs need declared issue/expiry and cohort, verified authorised sources, dedup/idempotency, cooldowns, rate limits, market hours, stale-input rejection, fail-closed payloads. | U | §Missing inputs › shadows | Q-05 |

### 5.5 Exact definitions carried from the document

**Target label.** `r = log(P1/P0)`, where `P0` and `P1` are validated same-source observations at the
two declared endpoint stamps. `UP` if `r > EPS_LABEL`, `DOWN` if `r < -EPS_LABEL`, else `FLAT`.
`EPS_LABEL` is unresolved. A missing endpoint produces `UNSCORABLE_LABEL`; the original decision and
scheduled endpoints are preserved.

**F12 range position.** Freeze `L_RANGE` in elapsed seconds. Take admissible same-source observations
in `(t0-L_RANGE, t0]`, including an admissible cutoff quote `C`. `H = max(prices)`, `L = min(prices)`.
If `C` is missing, coverage fails, any price is invalid, or `H <= L`, the feature is invalid.
Otherwise `RP = (C-L)/(H-L)` and `RW = (H-L)/C`, with `C > 0`. Because this candidate includes `C`
in the extrema, `RP` must lie in `[0,1]`; anything else is rejected as bad data, never clipped.
`DU = (H-C)/C = (1-RP)*RW` and `DL = (C-L)/C = RP*RW` are derived identities and may not be added as
independent raw inputs. A different extrema convention is a new registered variant.

**Calendar boundary.** Planned exposure is `(t0,t1]`. An event exactly at `t0` is recorded
separately; its actual is usable only if public/system availability qualifies. An event at `t1`
remains recorded even if precise ordering prevents its response entering the label. First-availability
eligibility is not inferred from scheduled equality.

**Surprise and revision.** `surprise = A0 - Cpre`, where `A0` is the first actual and `Cpre` is the
consensus published before the release, matched on event, component, unit and period. A standardised
surprise may use an earlier-only scale (estimator and window unresolved). `revision_news = newly
published prior value - previously known prior value`, with its own publication clock. No complete
surprise exists when consensus is missing. Upcoming actuals are prohibited.

**Residual.** `residual = x - (a + sum b_k z_k)` with a predeclared control set, frozen
development-only coefficients, and all controls valid at the cutoff. It is a predictive residual, not
causal identification; without registered controls, fit method, artefact and units the feature is
invalid.

**Score (unvalidated design, not a data requirement).** `z_j = (x_j - mu_j)/sigma_j`;
`S_m = intercept_m + sum(beta_mj z_j) + sum(gamma_mjk z_j z_k)` over registered unordered
interaction pairs. Thresholds `THETA_DOWN < THETA_UP`; equality is an abstention. The score is
dimensionless and not a probability; confidence is null with reason `NOT_CALIBRATED`.

### 5.6 Previous-release treatment, stated explicitly

The document requires a previous release that remains current to be distinguished from genuinely
missing data. The proposed operationalisation, for confirmation:

| State | Meaning | Data consequence |
|---|---|---|
| `PUBLISHED_CURRENT` | A new observation for the current period exists and is available at t0 | Use it, with its observation time and age |
| `PREVIOUS_RELEASE_STILL_CURRENT` | No newer release for this period exists; the last published release is still the latest known | Use it as an aged but valid observation; label it with its own period and observation time; it is not this period's actual |
| `NOT_YET_PUBLISHED` | The next scheduled release has not occurred | No current-period value; no surprise; schedule and consensus may still be known |
| `MISSING_AT_SOURCE` | The source has no value for a period it should have published | Gap, flagged for correction |
| `RETRIEVAL_FAILED` | A value may exist but was not obtained | Failure row with request and reason; retry/resume |
| `REVISED` | A newer vintage of an existing period exists | New vintage row; original first print retained |
| `UNKNOWN` | The state cannot be established | Blocks the feature or row; never encoded as 0, `NO_EVENT` or "no surprise" |

The per-source rule that decides when a release stops being current (calendar cadence, suspension,
irregular publication) is a review question (Q-07, ambiguity A-16).

## 6. Unresolved questions for Astra

| ID | Question | Blocks | Document reference |
|---|---|---|---|
| Q-01 | Which authorised source, methodology version and stamp convention define the official ICE DXY at 05:00 Europe/London, at what quote precision, and how are corrections handled? | TGT-01/02/05, CH-F11/12/13 | D05; §4 Unresolved; handoff |
| Q-02 | What eligible-start population and holiday policy apply, and what happens to a Friday session ending on a closed Saturday? | TGT-04 | Target contract; ELIGIBLE_STARTS |
| Q-03 | What flat band EPS_LABEL classifies UP/DOWN/FLAT, and on what quote-precision or development evidence? | TGT-03 | Target contract; EPS_LABEL |
| Q-04 | Which named source and instrument should each chain use — German 2Y convention, 3M bill, foreign panel and curve type, term-premium model, gold, equity, credit? | 13 chain requirements | Input catalogue; §9 Q2/Q3 |
| Q-05 | What are the real publication clocks, vintage archives, consensus archives and revision sources per series, and which cohort is being built? | LED-02/04/07/09, F7, F8, F25, EV-05/06, X-12 | D01/D02/D12/D17 |
| Q-06 | Which release families, components, importance classes, package ids, phases and reschedule records define the event universe, and at what boundary? | F23, F24, EV-01..04 | §6; Exact event definitions |
| Q-07 | Per source, what age limit and calendar rule separate a still-current previous release from missing data, and how is the verified/unverified/combined split reported? | LED-05/06, F17 | D12; Missing inputs |
| Q-08 | Which text corpus, prior comparator, extractor and model-information boundary make a learned text feature admissible? | LED-10, F8 | D01; F8 Q2/Q3/Q8 |
| Q-09 | Which suspected duplicates are truly identical under matched source/time/vintage/transform, and which are only correlated? | X-01, F9 | §5; D06 |
| Q-10 | What sample dates, splits, holdout, exposure registry, dependence blocks, multiplicity rule, margins and model artefacts apply? | X-06..X-11 | Isolated-backtest plan |
| Q-11 | What are the licence, access route, cost and redistribution terms, and which rows may be committed? | X-03 | §7; handoff |
| Q-12 | Which basis, skew, flow or positioning sources represent safe-haven demand, and how are unscheduled shocks represented? | F16, EV-07 | §6; F16 row |
| Q-13 | What makes the F12 cutoff quote admissible, and how are LEVEL_DEFINITION and CROSS_TOLERANCE fixed? | F12 | Exact range definitions |

## 7. Ambiguities found in the document

These are flagged, not resolved. Each is a place where two readings are possible and the document does
not choose.

| ID | Ambiguity | Affects |
|---|---|---|
| A-01 | Cboe spot VIX vs FRED VIXCLS as the historical close; VIXCLS is described as a daily-close distribution, not a fresh quote. | F1, F14 |
| A-02 | 'FRED/H.15 DGS2': publisher of record and authoritative vintage archive unspecified. | F2, F18 |
| A-03 | F4 names DFII10 without a publisher; repository evidence traces it to the Treasury real curve, not H.15. | F4, F20 |
| A-04 | F8 'prior comparator' undefined: prior statement, prior expected path or prior projections? | F8, LED-10 |
| A-05 | F16 names no source at all for basis, skew or flow. | F16, EV-07 |
| A-06 | F23/F24 require a schedule 'known by t0' but define no schedule freshness; a strict short window would reject every correct calendar. | F23, F24 |
| A-07 | F12 'admissible cutoff quote C' has no stamp/tolerance rule. | F12 |
| A-08 | F15 optional BTC/futures input has no venue, contract or price type. | F15 |
| A-09 | An event at t1 is recorded but its response may not enter the label; the reporting rule is unstated. | EV-04 |
| A-10 | F24 has no tie-break when several events of one type are known. | F24 |
| A-11 | F3 does not say whether a level and a delta of the same spread may coexist. | F3 |
| A-12 | 'Earlier-only scale' for standardised surprise has no estimator, window or missing-value rule. | EV-05 |
| A-13 | F13's sampling grid is undefined; the target's print frequency may not support intraday RV. | F13 |
| A-14 | The mapping from the seven clocks to F17 integrity states and model criticality is unspecified. | LED-02, F17 |
| A-15 | F9 interaction membership is not enumerated. | F9 |
| A-16 | 'Previous release that remains current' has no per-source stopping rule. | LED-05, LED-06 |

## 8. Existing data that might satisfy requirements — and its limits

Measured from this checkout on 2026-11-30. These are candidates for reuse, not confirmations.

| ID | Location | Coverage / content | What it cannot prove |
|---|---|---|---|
| D-01 | `data/usd-layer1-backtester/run-v1.json` | 725-morning reconstruction, 2024-01-02 to 2026-10-12, run version `usd-l1-backtester-r1`; run sha256 recorded as `20ef865c…` | Reconstruction, not receipted availability; derived values; no original vintages; contains the excluded `usd_signal` and `fed_bias` forms |
| D-02 | `data/usd-layer1-backtester/input-retrieval-v1.json` | 30 current-model keys and 20,775 reconstructed values; challenger and v1 declare 9 keys each | Capture corpus is empty and availability is `not_established`; values are `reconstructed_panel` |
| D-03 | `data/usd-layer1-backtester/h1-v1/*.json` | VIX, DGS2, real yield and QQQ 725/725; spread 697/725; broad dollar 564/725; DXY.cash 455/725; gold and calendar 0 original | 4,805 records with `received_at_utc: null`; H1-A02 publisher amendment still `proposed_pending_owner`; gold/QQQ legacy identity mismatches; no receipts |
| D-04 | `data/usd-layer1-backtester/audit-v1.json` + `backtester/tmp/*.csv` | DXY.cash broker CFD tape 10,052 hourly bars, 2024-12-10 to 2026-11-11; OANDA H1 tapes for six markets | CSV files absent here (licensed, gitignored); DXY.cash is not the official ICE index; OANDA is not DXY; 569/568/572 of 725 sessions priced at both endpoints |
| D-05 | Supabase `historical_macro_series`, `historical_price_series`, `historical_economic_events`, `historical_usd_market_snapshots` | Existing warehouse shape and provenance columns | `docs/HISTORICAL_DATA_INVENTORY.md` (2026-06-22) reports January 2024 only for most FRED series, de_2y to 2024-12-30, GLD proxy rejected, QQQ Jan 2024, 107 event rows, 22 snapshots, `fed_bias` 0; needs re-measurement |
| D-06 | `data/usd-layer1-backtester/event-calendar-v1.json` | 23 FOMC statement events, `partial_staged` | CPI, employment situation, PCE, retail sales, ISM, GDP not staged; cannot satisfy F23/F24 |
| D-07 | `data/usd-layer1-backtester/f8-fomc-statements-v1.json` | FOMC statement archive and lexicographer, frozen 2026-11-14, `staged_not_wired` | Extractor, comparator and model-information boundary unresolved |
| D-08 | `decision-rules-v1.json`, `morning-run-v1.json`, run factor blocks | Legacy derived values and stored signals | The unversioned `usd_signal`, static bias and model-memory completion are explicitly excluded by the document |
| D-09 | `docs/research/usd-session/v1/session_contract_v1.json` | 05:00 London session contract, weekdays, DXY `UNVERIFIED` | Target source, flat band, holiday and missing-quote policy all undecided |
| D-10 | L2L tick-sweep artefacts | Execution-level simulations | Downstream only; out of scope for this Layer 1 dataset |
| D-11 | Research Library documents / 25 adjudications | Evidence and provenance | Documents, not observations; no clocks or vintages |

**Reuse verdict so far:** D-03 is the closest existing material for VIX, DGS2, real yield and
broad-dollar history, and D-04 is the only local hourly DXY-like tape. Neither can satisfy the
official-DXY target, and neither is a receipted availability record. Nothing here is proposed as the
source plan.

## 9. Decisions requested from Astra

Please confirm, correct or supply:

1. **Completeness and correctness of the extraction.** Name every requirement missed, misread or
   wrongly scoped, with the document section. Pay particular attention to §9's per-chain questions and
   the parameter table.
2. **Target contract.** The authorised ICE DXY source, methodology version, exact 05:00 stamp
   convention, quote precision, historical corrections and eligible-start/holiday policy.
3. **Source plan.** One confirmed source per requirement (publisher, series/instrument, frequency,
   clock, vintage archive, licence, redistribution). Candidates may be replaced; no candidate is
   confirmed here.
4. **Event universe and definitions.** Release families, components, units, package/phase ids,
   importance classes, reschedule handling, schedule freshness and the (t0,t1] boundary.
5. **Clocks, vintages and revisions.** What is actually obtainable historically, from which archive,
   and at what publication/ingest time; which cohort is realistic.
6. **Previous-release rule.** The per-source definition of "still current" versus missing, and how a
   verified/unverified/combined report should be presented.
7. **Text and positioning.** Whether these chains are in scope, and if so the corpus, comparator,
   extractor, model-information boundary and positioning source.
8. **Sample and period.** Whether to keep `AVAILABILITY_DRIVEN`, or supply a `FIXED_RANGE`; the
   warm-up, splits, holdout and exposure registry.
9. **Access.** What must be supplied, bought or licensed, and what is impossible without a purchase.
   No purchase is authorised by this package.

Explicitly **not** requested and not started: model coefficients, weights, thresholds, gate
artefacts, any trading or execution decision, any live workflow change, any Supabase schema change or
any Historical data interface change.

## 10. What happens when the review returns

1. Astra's return is stored verbatim as `02_ASTRA_REVIEW_RETURN.md`, with its date and sha256.
2. Every requirement gets a resolution: accepted, corrected, omitted, added, or still unresolved.
3. Any change to the extraction or source plan creates a new version (`v0.1.1` or later) and a delta
   log. The `v0.1.0` files stay unedited.
4. Still-unresolved items stay `UNRESOLVED` and stay blocking where they are indispensable. "Not
   mentioned" is not approval.
5. If access is still missing, the exact access list is recorded and only independent preparation
   continues: schema, validators, fixtures, queries and interface wiring that consume no unconfirmed
   data.
6. Bulk collection starts only after the confirmed specification and source plan exist.

Current gate: **Stage 2 — `AWAITING_ASTRA_REVIEW`.** Bulk collection, source-plan finalisation, live
workflow changes, Supabase schema changes and Historical data interface changes are all disabled in
`assignment.config.json`.

## 11. Package manifest

Companion files, hashed now. This document's own hash is recorded in the session handover, because a
file cannot contain its own hash.

| File | Bytes | SHA-256 |
|---|---|---|
| `requirements.register.json` | 89,193 | `ff4b78ecf51f3703774184e05ac53d5fa5a5f599c2e005b2ec5c042d58a52e3a` |
| `assignment.config.json` | 3,830 | `5fdbb3b0bafc22f6bf6ad652084e44dc24b7e69d507b5596273fe72899535a7c` |
| `docs/data-gatherer/DATA_GATHERER_AGENT.md` | 16,474 | `267c0bed2a64c1555cf6d666c799d2843de1bbb56392b5a2763aab9de315b1c6` |

The register and config hashes were measured after their final edit. If either file changes, this
table is stale by definition and the package must be re-issued as a new version — which is the
intended behaviour.

**Reproduction check.** `node scripts/check_data_gatherer_package.js` validates the register's internal
consistency (ids, chain coverage, question references, unresolved values, gate state) and the
consistency between the register and this document. It performs no network access and writes nothing.
