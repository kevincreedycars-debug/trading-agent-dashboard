# Requirements extraction — USD asset-level final adjudication (stage 3)

**Assignment:** `usd-l1-london-pit-conditional` · **Assignment version:** v0.1.2
**Prepared:** 2026-11-30 · **Updated:** 2026-12-01 · **Status:** `ASTRA_CONFIRMED` with corrections · **Bulk collection:** not started
**Review outcome:** `ACCEPT_WITH_CORRECTIONS` · **Review return:** `02_ASTRA_REVIEW_RETURN.md`
**Resolution log:** `04_RESOLUTION_LOG.md` · **Access checklist:** `05_SOURCE_ACCESS_CHECKLIST.md` · **Source access evidence:** `06_SOURCE_ACCESS_EVIDENCE.md`
**Source decision sheet:** `07_SOURCE_DECISION_SHEET.md` · **First slice:** `08_FIRST_SLICE_PLAN.md`
**Deliverable for:** the owner and Astra. No automated Astra connection is assumed.

**v0.1.2 note.** The review text below is retained from v0.1.1. The owner fixed a two-year period on
2026-12-01; the period table in section 4 is updated and the source plan remains proposed.


This package is the corrected Step 1 return of the document-driven data-gatherer workflow: a complete,
referenced extraction of every data requirement needed to implement the supplied source document,
plus the questions the document leaves open, a proposed dataset structure and period configuration,
and an inventory of existing data with its limitations.

It does **not** finalise a source plan, approve any source, acquire data or endorse the document's
research conclusions. The review accepted the requirements extraction with corrections; it did not
approve access, licences, samples, model artefacts or the dataset build.

## 0. v0.1.1 review outcome and corrections applied

The review outcome is `ACCEPT_WITH_CORRECTIONS`. Every one of the 62 requirements, 13 questions and
16 ambiguities has one disposition and one attribution in `04_RESOLUTION_LOG.md` and in the
`review_resolution` block of `requirements.register.json`.

The corrections applied are:

1. **Retain every requested session.** A session is never dropped because a source is missing, a
   retrieval failed, a status is `UNKNOWN` or the target is unscorable.
2. **UNKNOWN and failed retrieval do not delete or block a session package.** They are states with a
   reason, not zero, not `NO_EVENT`, not a no-call and not a deletion.
3. **Keep classifications separate.** Verified, unverified and combined counts stay separate over the
   same eligible population; downstream no-call and unscorable-label reasons stay separate from each
   other and from retrieval status.
4. **Cohort fixed to `RETROSPECTIVE_RECONSTRUCTION`.** It is a proposed historical cohort, not an
   authentic issued forecast. A historical system receipt may remain `UNKNOWN` where public first
   availability is established.
5. **No cohort pooling.** Authentic replay and prospective shadow results are never pooled into the
   retrospective reconstruction combined results.
6. **No availability-driven window.** The requested period is recorded separately from achieved
   coverage, and exact bounds remain pending confirmation.
7. **The source plan is an access checklist.** It records publisher/distributor, series/instrument,
   existing access, sample, publication/vintage evidence, coverage and warm-up, owner-supplied inputs,
   and the remaining decision with its owner.
8. **Priority evidence is DXY identity/timestamp and historical consensus/calendar samples.** Other
   adapters may be prepared independently; unresolved model coefficients are not a universal blocker.
9. **No source approval.** No licence, purchase, redistribution right or sample is confirmed. The
   source plan remains `PROPOSED_PENDING_SAMPLE_VERIFICATION`.
10. **No dataset build.** Bulk collection, source-plan finalisation, live workflow change, Supabase
    schema change and Historical data interface change all remain disabled.

The predecessor v0.1.0 is preserved unedited. Its register, config and package hashes are unchanged.

### 0.1 What review acceptance does and does not confirm

`ACCEPT_WITH_CORRECTIONS` confirms the **requirements extraction** and the corrections listed in the
resolution log. It does **not** turn any of the following into an approved value:

- the 7 open questions and 3 open-priority questions;
- the 11 proposed implementation decisions attributed to this package;
- the 9 ambiguities marked proposed, pending confirmation;
- the source plan, source access, sample verification, licence or redistribution rights;
- model artefacts or evaluation design.

Those entries keep their recorded disposition. A proposed operational rule remains proposed until the
named owner confirms it; review acceptance alone is not that confirmation. Source approval is tracked
separately in `assignment.config.json` (`review.source_approval: false`) and in the gate, and both remain
blocked.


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
explicitly forbids inventing them. The review also rejected automatic selection of an
availability-driven window. The period therefore stays **configuration**, with the requested period
and the achieved coverage held as two separate records.

`assignment.config.json` declares:

| Field | Value | Meaning |
|---|---|---|
| `period.mode` | `FIXED_RANGE` | The owner fixed a two-year scope on 2026-12-01 |
| `period.start`, `period.end` | `2024-12-01`, `2026-11-30` | First eligible session 2024-12-02; last session 2026-11-30; 730 days; 521 weekday starts |
| `period.requested` | exact two-year bounds | The owner's request is recorded independently of what the sources cover |
| `period.achieved_coverage` | object, `measured: false` | Filled after source confirmation; never used to choose the request |
| `period.min_sessions` | `521` | Weekday session starts in the requested window; no power claim |
| `period.warmup_policy` | per-source lookback plus declared warm-up | No global constant |
| `period.frozen_before_evaluation` | `true` | Sample fixed before any evaluation |

The four supported modes are `FIXED_RANGE` (both bounds supplied and frozen),
`AVAILABILITY_DRIVEN` (bounds computed from joint source feasibility), `ROLLING` (declared rolling
window with extension and retention rule) and `REQUESTED_RANGE_PENDING_CONFIRMATION` (a requested
period recorded separately from achieved coverage while exact bounds remain pending). This assignment
uses the fourth mode. A later confirmed request may move it to `FIXED_RANGE` by configuration change,
not code.

Why the existing warehouse dates are **not** the requested or achieved period: `run-v1.json` happens
to cover 2024-01-02 to 2026-10-12 (725 mornings), but that is a reconstruction built before this
source document, from a different input contract, and it is not a receipted availability record.
Reusing its dates would silently import an old sample. The requested period must be supplied by the
owner; the achieved coverage is measured afterwards and reported beside it.

Warm-up is per source: each lookback consumes earlier admissible observations for that source, and no
global "20 days" or "30 days" is assumed. A source that needs five prior observations needs five
admissible observations, not five calendar days. The achieved coverage must therefore extend far
enough back to cover `max(K, L_RANGE, RV_WINDOW)` for every retained feature.

## 5. Extracted requirements

Full field-level detail (fields, transform, lookback, frequency, clock, revision and
previous-release rule) is in `requirements.register.json`. This section is the readable summary, with
the same ids and references. Status: **F** = fixed by the document, **U** = unresolved, **C** =
conditional on a later choice, **P** = prohibited.

The tables below keep the v0.1.0 wording so the change is visible. The v0.1.1 corrections are:

| ID | v0.1.1 change | Attribution |
|---|---|---|
| TGT-04 | Eligible starts remain unresolved, but every requested session is retained even when the target is excluded. | Owner instruction |
| TGT-06 | A missing endpoint yields `UNSCORABLE_LABEL` but retains the session package; it never deletes or blocks the record. | Owner instruction |
| LED-02 | Seven clocks retained; for retrospective reconstruction a system receipt clock may remain `UNKNOWN` where public first availability is established. | Owner instruction |
| LED-06 | `UNKNOWN` or `RETRIEVAL_FAILED` is a state, not a deletion; the requested session package is retained and the reason is reported. | Owner instruction |
| LED-08 | Every requested session retained; verified/unverified/combined and no-call/unscorable reported separately. | Owner instruction |
| LED-09 | Cohort fixed to `RETROSPECTIVE_RECONSTRUCTION`; no pooling with authentic replay or prospective shadow. | Owner instruction |
| CH-F17 | The ledger exposes session retention independently of `NO_CALL` and `UNSCORABLE_LABEL` reasons. | Owner instruction |
| X-02 | No-call and unscorable reasons are separate fields; a failed retrieval never drops the session. | Owner instruction |
| X-03 | Access checklist issued; no licence, purchase or redistribution is approved. | Owner instruction |
| X-06 | Model artefacts remain unresolved but are not a universal collection blocker; adapters may be prepared independently. | Owner instruction |
| X-07 | No availability-driven auto-selection; requested period separate from achieved coverage; the owner fixed the exact two-year bounds on 2026-12-01. | Owner instruction |

Priority-0 source samples are attached to TGT-01, TGT-02, LED-04, CH-F7, CH-F25, CH-F11, CH-F13, CH-F23 and EV-03.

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

Question disposition summary: **Q-01**, **Q-04** and **Q-06** remain open with priority-0 source
samples; **Q-05**, **Q-07** and **Q-10** are partially resolved by the cohort, retention and period
corrections; **Q-02**, **Q-03**, **Q-08**, **Q-09**, **Q-11**, **Q-12** and **Q-13** remain open with
named owners. Per-item attribution is in `04_RESOLUTION_LOG.md`.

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

Ambiguity disposition summary: **A-08** is resolved by scope (optional BTC/futures is excluded unless
a venue, contract and price type are explicitly registered); **A-02**, **A-03**, **A-06**, **A-07**,
**A-09**, **A-10**, **A-11**, **A-14** and **A-16** have proposed readings pending owner confirmation;
**A-01**, **A-04**, **A-05**, **A-12**, **A-13** and **A-15** remain open. A proposed reading is not an
approval and does not fill a numeric value.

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

## 9. Remaining source decisions

The review accepted the extraction; it did not approve a source. The remaining source decisions are
the same rows as `05_SOURCE_ACCESS_CHECKLIST.md`:

1. **ICE DXY.** Licence, index identity, methodology version, 05:00 Europe/London stamp convention,
   quote precision, correction history and a timestamped sample. Requirements TGT-01, TGT-02, TGT-05,
   CH-F11, CH-F12 and CH-F13; owner supplies access, Astra confirms identity and convention.
2. **Consensus archive.** A historical pre-release consensus record for the named release families,
   with as-of timestamps and unit/period matching. Requirements LED-04, CH-F7, CH-F25 and EV-05; owner
   supplies the archive, Astra confirms the definition.
3. **Calendar vintages.** Historical official schedules with coverage states, IANA offsets and
   reschedule records. Requirements CH-F23, CH-F24, EV-01 and EV-03; owner supplies the archive, Astra
   confirms the event universe.
4. **Publisher of record and vintage archive.** DGS2, DGS10 and the real-yield series, including the
   H.15 versus Treasury real-curve distinction. Requirements CH-F2, CH-F4, CH-F18, CH-F20 and CH-F21.
5. **Named instruments and rights.** German 2Y, 3M bill, foreign panel, term premium, gold, equity and
   credit. Requirements CH-F3, CH-F6, CH-F10, CH-F19, CH-F21 and CH-F22.
6. **Text and positioning.** Scope, comparator, extractor, information boundary and source.
   Requirements CH-F8, CH-F16, LED-10 and EV-07; coordinator and Astra.
7. **Licence and redistribution.** Access route, cost and redistribution terms for every source.
   Requirement X-03; owner. No purchase or credit spend is authorised.
8. **Exact period and population.** Requested period bounds, eligible-start population and holiday
   policy. Requirements TGT-04 and X-07; owner and Astra.

Explicitly **not** requested and not started: model coefficients, weights, thresholds, gate
artefacts, any trading or execution decision, any live workflow change, any Supabase schema change,
any Historical data interface change or any dataset build.

## 10. What happens now that the review has returned

1. The review return is recorded as `02_ASTRA_REVIEW_RETURN.md`, with its outcome, date and the
   provenance limit: the full Astra document was not supplied, so only the relayed text is stored.
2. Every one of the 62 requirements, 13 questions and 16 ambiguities has a disposition and an
   attribution in `04_RESOLUTION_LOG.md` and in the register's `review_resolution` block.
3. The `v0.1.0` files stay unedited. This `v0.1.1` package carries the corrections.
4. Still-unresolved items stay open and stay blocking where they are indispensable. "Accepted with
   corrections" is not source approval and is not a value for an open parameter.
5. Access is still missing for every source. The exact access list is
   `05_SOURCE_ACCESS_CHECKLIST.md`; only independent preparation continues: schema, validators,
   fixtures, queries and interface wiring that consume no unconfirmed data.
6. Bulk collection starts only after the confirmed specification and a confirmed source plan exist.
   The next gate is `SOURCES_RESOLVED`.

Current gate: **Stage 3 — `ASTRA_CONFIRMED` with corrections applied.** The source plan remains
`PROPOSED_PENDING_SAMPLE_VERIFICATION`. Bulk collection, source-plan finalisation, live workflow
changes, Supabase schema changes and Historical data interface changes are all disabled in
`assignment.config.json`.

## 11. Session status: four independent fields

Every requested session produces a retained session package. Its status is **not one enum** and is not
derived from a single outcome. Four fields are recorded independently:

| Field | Allowed values | Meaning |
|---|---|---|
| `input_completeness` | `COMPLETE`, `INCOMPLETE` | Whether every input required by the selected feature set is present. It says nothing about verification, a call or a label. |
| `input_verification` | `VERIFIED`, `PARTIALLY_VERIFIED`, `UNVERIFIED` | How much of the present input record has passed identity, clock, revision and as-of checks. It says nothing about completeness, a call or a label. |
| `decision_status` | `DIRECTIONAL_CALL`, `NO_CALL` | The model's own output state at the cutoff. It is not a data-quality state and does not decide whether the target can be scored. |
| `label_availability` | `SCORABLE`, `UNSCORABLE`, `PENDING` | Whether the declared target endpoints exist and pass label validation. It is not a model abstention and not an input-retrieval status. |

The fields are independent in both directions. These combinations are valid, for example:

| Example | Input completeness | Input verification | Decision status | Label availability |
|---|---|---|---|---|
| Incomplete inputs, directional call, scorable label | `INCOMPLETE` | `UNVERIFIED` | `DIRECTIONAL_CALL` | `SCORABLE` |
| Complete inputs, no call, unscorable label | `COMPLETE` | `VERIFIED` | `NO_CALL` | `UNSCORABLE` |

All 36 combinations of the declared values are valid. The validator checks that the model does not
collapse them into one status enum, does not imply one field from another, and accepts both examples
above.

Separation rules:

- `MISSING_AT_SOURCE`, `RETRIEVAL_FAILED`, `NOT_YET_PUBLISHED` and `UNKNOWN` are retrieval or
  publication states, not outcomes.
- `UNKNOWN` is never zero, never `NO_EVENT`, never "no surprise" and never a no-call.
- A verified, unverified and combined report is produced over the same eligible population. A session
  is not removed from the denominator because it is unverified; the class is reported.
- A target-data exclusion is not a model abstention. A model no-call is not an unscorable label. A
  retrieval failure is neither.
- A reason is mandatory on the field whose value it explains. A no-call reason belongs to
  `decision_status`; an unscorable reason belongs to `label_availability`; a missing or failed input
  reason belongs to `input_completeness`. None is allowed to stand in for another field.

## 12. Cohort and pooling

The cohort is fixed to `RETROSPECTIVE_RECONSTRUCTION`.

- It is a proposed historical cohort assembled from what was publicly obtainable by each cutoff. It is
  not an authentic issued forecast and carries no original issue record.
- A historical system receipt clock may remain `UNKNOWN` where public first availability is otherwise
  established. The public evidence is recorded; the absent receipt is not invented.
- Authentic replay and prospective shadow are different cohorts. Their results are never pooled into
  the retrospective reconstruction's combined results.
- Any future shadow run gets its own cohort, issue/expiry, run id and dataset version. It does not
  overwrite or merge with this dataset.
- The combined results reported for this assignment are within-cohort only.

## 13. Separation of acquisition, model, evaluation and access

The register is one list; the work is separated into four ownership views. An item can appear in more
than one view when it has both an acquisition and an access or model dimension. The resolution log
still assigns each item exactly one disposition and one attribution.

### 13.1 Raw-data acquisition requirements

Owned by the data gatherer once a source is confirmed: the target and session contract, the clock and
revision ledgers, the named series and event/calendar inputs, raw and derived storage, and the
collection run manifest.

`TGT-01, TGT-02, TGT-04, TGT-05, TGT-06, TGT-07, TGT-08, LED-01, LED-02, LED-03, LED-04, LED-05,
LED-06, LED-07, LED-08, CH-F1, CH-F2, CH-F3, CH-F4, CH-F5, CH-F6, CH-F7, CH-F10, CH-F11, CH-F12,
CH-F13, CH-F14, CH-F15, CH-F17, CH-F18, CH-F19, CH-F21, CH-F22, CH-F23, CH-F24, CH-F25, EV-01, EV-02,
EV-03, EV-04, EV-05, EV-06, X-01, X-03, X-04, X-05, X-12`

### 13.2 Model and feature decisions owned by the coordinator

Not acquisition decisions and not filled by this package: the label band, basis and duplicate
membership, text comparator/extractor and information boundary, RV grid and range level definition,
optional 5Y value, interaction membership/signs/coefficients, fallback priority, and every model
artefact. These remain unresolved and are not a universal collection blocker.

`TGT-03, CH-F3, CH-F8, CH-F9, CH-F12, CH-F13, CH-F14, CH-F20, LED-10, X-02, X-06`

### 13.3 Evaluation decisions

Owned by the evaluation owner and frozen before validation or holdout: requested versus achieved
period handling, splits, untouched holdout, exposure registry, baselines, dependence blocks,
multiplicity, margins and calibration. The data gatherer records the policy but does not choose the
values.

`TGT-04, X-07, X-08, X-09, X-10, X-11`

### 13.4 Source access and evidence gaps

Blocked on the owner, publisher or Astra: DXY identity and timestamp evidence, consensus and calendar
archives, publisher-of-record and vintage archives, per-chain instruments, text and positioning scope,
and licence/redistribution terms. Existing data `D-01` to `D-11` is inventoried but none of it is
promoted to the source plan.

`TGT-01, TGT-02, TGT-05, LED-02, LED-04, LED-05, LED-09, CH-F7, CH-F8, CH-F16, CH-F22, CH-F23,
CH-F24, EV-03, EV-07, X-03`

## 14. Access checklist, priority samples and adapter independence

`05_SOURCE_ACCESS_CHECKLIST.md` converts the proposed source plan into rows with: publisher or
distributor and series/instrument; existing access or file; sample needed; publication and vintage
evidence; coverage and warm-up limits; what the owner must supply; and the remaining decision with
its responsible owner.

Priority-0 samples are:

1. the official ICE DXY identity, methodology version, 05:00 Europe/London stamp convention and a
   timestamped sample;
2. a historical pre-release consensus sample for the named release families;
3. a historical official release-calendar sample with schedule vintages and at least one reschedule.

Other adapters may be prepared independently. An adapter may be written against a declared interface
and fixture, but it may not use an unconfirmed source, promote a candidate, or invent a value. The
absence of model coefficients, weights, thresholds or evaluation values is not a universal blocker to
that preparation. The read-only adapters under `lib/data_gatherer_adapters/` implement this boundary;
`06_SOURCE_ACCESS_EVIDENCE.md` records the bounded reads and hashes from 2026-12-01.

No purchase, API-credit spend, overage, licence acceptance or redistribution is authorised.

## 15. Package manifest

Companion files, hashed now. This document's own hash is recorded in the session handover, because a
file cannot contain its own hash.

| File | Bytes | SHA-256 |
|---|---|---|
| `requirements.register.json` | 119,887 | `8ec4f6dda3310fb552d67be496245b769e04d9b0d13657898068721d438cd2dc` |
| `assignment.config.json` | 10,777 | `b09c49e5e62b8f236e425edcedb93d51ad187b4fbcbb3137cf2bd4b8f3a9cd33` |
| `02_ASTRA_REVIEW_RETURN.md` | 5,584 | `a86871fa3f7d9c36c8208130f666b00728c1aa424bb925175a3de732a2183dba` |
| `03_CONFIRMED_SPECIFICATION.md` | 5,518 | `41eae0c7cd164770b39d6e0a5fb0022bc70858ce8c702de87c7796339cd78054` |
| `04_RESOLUTION_LOG.md` | 27,203 | `7448614a229fad8782c6090a0d4cc01a5941e51d1944fd502a70eb770684f44c` |
| `05_SOURCE_ACCESS_CHECKLIST.md` | 15,100 | `1a0844393eb610efff1a142574571e0159f85e230a1d66e587a211377292bbff` |
| `06_SOURCE_ACCESS_EVIDENCE.md` | 9,850 | `580bf12ced2f70639bf63c952193eae13cbf65cf6add2a00ff7bdfc65895312e` |
| `confirmed.spec.json` | 2,481 | `60a2dc7f5293ad38eec38636dd6fe3d65af0da3f46bcaf99cfe02f06ff3e2481` |
| `docs/data-gatherer/DATA_GATHERER_AGENT.md` | 19,761 | `608593db58ca57b092110fcbf6ffd51b7ff284970da554f6b3a7e6d3bb70bad9` |

The register and config hashes were measured after their final edit. If either file changes, this
table is stale by definition and the package must be re-issued as a new version — which is the
intended behaviour.

The v0.1.0 files remain unchanged: register `ff4b78ecf51f3703774184e05ac53d5fa5a5f599c2e005b2ec5c042d58a52e3a`,
config `5fdbb3b0bafc22f6bf6ad652084e44dc24e7b69d507b5596273fe72899535a7c`, package
`127690b03735fe2034156361d874250fc4f64082053fae68713f20ad3afba906`. This document's own final
hash is recorded in the session handover.

**Reproduction check.** `node scripts/check_data_gatherer_package.js` validates the register's internal
consistency (ids, chain coverage, question references, unresolved values, gate state, complete
resolution coverage with a known attribution) and the consistency between the register and this
document. It performs no network access and writes nothing.
