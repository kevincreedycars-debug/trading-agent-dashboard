# Resolution log — v0.1.0 to v0.1.1

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2 (carried from v0.1.1)
**Review outcome:** `ACCEPT_WITH_CORRECTIONS` · **Date:** 2026-12-01
**Review return:** `02_ASTRA_REVIEW_RETURN.md` · **Register:** `requirements.register.json`

**Carry-forward note.** This log is carried into v0.1.2 unchanged. It resolves the v0.1.1 review of the
requirements; the v0.1.2 owner instruction changes the period, not any requirement disposition.


This log resolves every entry in the v0.1.0 register: **62 requirements**, **13 questions** and **16 ambiguities**. Each item has exactly one disposition and one attribution. The same records are machine-readable in `review_resolution` in the register, and the checker fails if any id is missing, duplicated or attributed with an unknown value.

It does **not** claim source approval, licence clearance, sample verification, model approval or a completed dataset. The source plan remains proposed, bulk collection is disabled, and every source still needs the access and sample evidence listed in `05_SOURCE_ACCESS_CHECKLIST.md`.

## Attribution

| Value | Meaning |
|---|---|
| `ADJUDICATOR` | The requirement, question or ambiguity is accepted as written because the review accepted the extraction. No new owner decision is implied. |
| `OWNER_INSTRUCTION` | The disposition follows an explicit correction or instruction relayed by the owner after the review: session retention, cohort, pooling, period, access checklist, priority samples, adapter independence. |
| `PROPOSED_IMPLEMENTATION_DECISION` | The requirement is unchanged in substance, but this package proposes how to operationalise, route or keep it open. The proposal is not an owner approval. |

## Cross-cutting corrections applied

1. **Every requested session is retained.** A session is not dropped because a source is missing, a retrieval failed, a status is `UNKNOWN` or the target is unscorable. Its state is recorded in four independent fields: `input_completeness`, `input_verification`, `decision_status` and `label_availability`. No one field is inferred from another, and all 36 value combinations are valid.
2. **UNKNOWN and failed retrieval do not block the package.** They are input states with a reason field. They are never zero, never `NO_EVENT`, never a no-call and never a deletion. A no-call is a `decision_status`; an unscorable target is a `label_availability`; neither is an input status.
3. **Verified, unverified and combined counts stay separate.** They are reported over the same eligible population. Target-data exclusions, model no-calls and unscorable labels are separate reason categories.
4. **Cohort fixed to `RETROSPECTIVE_RECONSTRUCTION`.** It is a proposed historical cohort, not an authentic issued forecast. A historical system receipt clock may remain `UNKNOWN` where public first availability is established.
5. **No cohort pooling.** Authentic replay and prospective shadow results are never pooled into the retrospective reconstruction combined results.
6. **No availability-driven window.** The requested period is recorded separately from achieved coverage, and exact bounds remain pending owner confirmation. Existing warehouse dates do not select the period.
7. **The source plan is now an access checklist.** It lists publisher/distributor, series or instrument, existing access, sample needed, publication and vintage evidence, coverage and warm-up limits, owner-supplied inputs, and the remaining decision with its owner.
8. **Priority evidence is DXY identity/timestamp and historical consensus/calendar samples.** Other adapters may be prepared independently; unresolved model coefficients are not a universal collection blocker.

## 1. Requirement resolutions (62)

| ID | Disposition | Attribution | Resolution |
|---|---|---|---|
| TGT-01 | Accepted and prioritised | Owner instruction | Priority 0 access evidence: ICE DXY identity, methodology version, publisher stamp convention and a timestamped sample; source remains unresolved. |
| TGT-02 | Accepted and prioritised | Owner instruction | Same-source t0/t1 observations and quote precision remain unresolved; the DXY timestamp sample is the first access request. |
| TGT-03 | Accepted unchanged | Adjudicator | Label formula accepted; EPS_LABEL remains a label/coordinator decision and is not a data-acquisition value. |
| TGT-04 | Corrected | Owner instruction | Eligible starts remain unresolved, but every requested session is retained; a target exclusion may not delete the session package. |
| TGT-05 | Accepted unchanged | Adjudicator | Correction and methodology-change retention accepted; target-source evidence still blocks it. |
| TGT-06 | Corrected | Owner instruction | A missing endpoint sets `label_availability = UNSCORABLE` and retains the session package; input completeness, input verification and decision status remain independent fields. |
| TGT-07 | Accepted unchanged | Adjudicator | 05:00 Europe/London session contract accepted unchanged; the tzdb version remains a configuration value. |
| TGT-08 | Accepted unchanged | Adjudicator | No-lookahead rule accepted unchanged. |
| LED-01 | Accepted unchanged | Adjudicator | Per-record identity, unit, observation time and transform version accepted unchanged. |
| LED-02 | Corrected | Owner instruction | Seven clocks retained; for retrospective reconstruction a system receipt clock may remain UNKNOWN where public first availability is established; unknown is not zero. |
| LED-03 | Accepted unchanged | Adjudicator | Immutable payload hash and vintage tag accepted unchanged. |
| LED-04 | Accepted and prioritised | Owner instruction | Consensus as-of evidence remains required; a historical consensus sample is a priority access request. |
| LED-05 | Retained open | Adjudicator | Per-source age-for-purpose rule remains open; no universal limit is introduced. |
| LED-06 | Corrected | Owner instruction | Status vocabulary retained; UNKNOWN or RETRIEVAL_FAILED may not delete a session package or become zero/no-event. |
| LED-07 | Accepted unchanged | Adjudicator | First-print and revision objects accepted unchanged. |
| LED-08 | Corrected | Owner instruction | Every requested session is retained; verified/unverified/combined counts and no-call/unscorable reasons are reported separately across four independent status fields. |
| LED-09 | Corrected | Owner instruction | Cohort fixed to RETROSPECTIVE_RECONSTRUCTION; authentic replay and prospective shadow are never pooled into its combined results. |
| LED-10 | Retained open | Proposed implementation decision | Learned-text admissibility remains open and is routed to the coordinator; no learned feature is acquired as data. |
| CH-F1 | Accepted unchanged | Adjudicator | Cboe VIX lineage accepted; the Cboe versus FRED VIXCLS identity remains A-01 and is not chosen here. |
| CH-F14 | Accepted unchanged | Adjudicator | No independent series accepted; the transform choice remains a coordinator decision. |
| CH-F2 | Accepted unchanged | Adjudicator | DGS2 lineage accepted; publisher of record and vintage archive remain A-02. |
| CH-F3 | Accepted unchanged | Adjudicator | Spread legs and the nonredundant-basis rule accepted; level/delta coexistence remains A-11. |
| CH-F4 | Accepted unchanged | Adjudicator | DFII10 real-yield lineage accepted; the publisher correction remains A-03. |
| CH-F20 | Retained open | Proposed implementation decision | Conditional 5Y addition retained; incremental value is a coordinator decision, not an acquisition default. |
| CH-F18 | Accepted unchanged | Adjudicator | DGS2 plus a named 3M bill accepted; bill convention remains unresolved. |
| CH-F19 | Accepted unchanged | Adjudicator | Foreign panel accepted; country set, tenor and curve type remain coordinator/source decisions. |
| CH-F21 | Accepted unchanged | Adjudicator | Slope and optional term-premium model accepted; model vintage remains unresolved. |
| CH-F22 | Accepted unchanged | Adjudicator | HY OAS candidate accepted; rights and index composition remain unresolved. |
| CH-F5 | Accepted unchanged | Adjudicator | DTWEXBGS accepted as a broad dollar index, explicitly not DXY. |
| CH-F6 | Accepted unchanged | Adjudicator | Gold instrument remains unnamed; no derivative-for-spot substitution is allowed. |
| CH-F9 | Retained open | Proposed implementation decision | No independent series accepted; interaction membership, signs and coefficients remain coordinator-owned (A-15). |
| CH-F10 | Accepted unchanged | Adjudicator | QQQ-or-registered-alternative rule accepted; instrument identity remains unresolved. |
| CH-F7 | Accepted and prioritised | Owner instruction | Surprise definition accepted; a historical pre-release consensus sample is a priority access request. |
| CH-F8 | Retained open | Proposed implementation decision | Dated document archive and extractor remain unresolved; comparator and model boundary are coordinator-owned (A-04). |
| CH-F25 | Accepted and prioritised | Owner instruction | First-print surprise accepted; the historical consensus sample is a priority access request; this is not a second dataset. |
| CH-F11 | Accepted and prioritised | Owner instruction | Same-source DXY momentum accepted; it depends on the priority DXY identity/timestamp evidence. |
| CH-F12 | Accepted with a proposed operational rule | Proposed implementation decision | Range identities accepted; proposed cutoff rule is the t0-stamped observation with frozen tolerance, pending owner confirmation (A-07). |
| CH-F13 | Accepted and prioritised | Owner instruction | RV definition accepted; grid feasibility depends on the priority DXY print-frequency sample (A-13). |
| CH-F16 | Retained open | Adjudicator | No basis, skew or flow source is named; the chain cannot be acquired until one is selected (A-05). |
| CH-F15 | Accepted unchanged | Adjudicator | Named-component rule accepted; optional BTC/futures remains excluded unless explicitly registered (A-08). |
| CH-F23 | Accepted and prioritised | Owner instruction | Versioned schedule accepted; a historical calendar sample is a priority access request; no arbitrary freshness limit (A-06). |
| CH-F24 | Accepted with a proposed operational rule | Proposed implementation decision | Distance definition accepted; proposed tie-break is earliest instant, then importance, then lexical id; the calendar sample is priority. |
| CH-F17 | Corrected | Owner instruction | Integrity ledger accepted; it exposes the four independent session-status fields so retention is never inferred from a no-call or unscorable reason; clock mapping remains A-14. |
| EV-01 | Accepted unchanged | Adjudicator | Release family list remains per-assignment configuration; the eight named families are examples, not defaults. |
| EV-02 | Accepted unchanged | Adjudicator | Package and phase identity accepted unchanged. |
| EV-03 | Accepted and prioritised | Owner instruction | Effective-dated schedules accepted; a historical calendar sample is a priority access request. |
| EV-04 | Accepted with a proposed operational rule | Proposed implementation decision | Boundary accepted; a t1 event is recorded and reported separately without relabelling (A-09). |
| EV-05 | Accepted unchanged | Adjudicator | Surprise formula accepted; consensus and scale inputs remain unresolved (A-12). |
| EV-06 | Accepted unchanged | Adjudicator | Revision-news formula accepted; the archive remains unresolved. |
| EV-07 | Retained open | Adjudicator | Positioning needs an independently timestamped source; none is named. |
| X-01 | Accepted unchanged | Adjudicator | Lineage audit procedure accepted; the audit remains unperformed until sources are confirmed. |
| X-02 | Corrected | Owner instruction | No substitution retained; the four session-status fields are independent, a failed retrieval never drops the session, and no-call and unscorable reasons are separate. |
| X-03 | Corrected | Owner instruction | Access checklist issued; no licence, purchase or redistribution is approved; the source plan remains proposed. |
| X-04 | Accepted unchanged | Adjudicator | Bounded, resumable, idempotent collection accepted unchanged. |
| X-05 | Accepted unchanged | Adjudicator | Storage design accepted; no Supabase schema or Historical data interface change is authorised. |
| X-06 | Corrected | Owner instruction | Model artefacts remain unresolved but are not a universal collection blocker; source adapters may be prepared independently. |
| X-07 | Corrected | Owner instruction | No availability-driven auto-selection; the requested period is recorded separately from achieved coverage and exact bounds remain pending. |
| X-08 | Retained open | Proposed implementation decision | Baseline list accepted; definitions and cohort-matched comparisons are evaluation-owner decisions; combined results stay within the retrospective cohort. |
| X-09 | Retained open | Proposed implementation decision | Dependence-based purge/embargo retained; exact blocks are evaluation-owner decisions. |
| X-10 | Retained open | Proposed implementation decision | Programme-level multiplicity rule retained; family and error level are evaluation-owner decisions. |
| X-11 | Retained open | Proposed implementation decision | Margins, coverage floor and calibration criterion retained; values are evaluation-owner decisions. |
| X-12 | Accepted unchanged | Adjudicator | Shadow requirements accepted; prospective shadow remains a separate cohort and is never pooled. |

### Requirement disposition counts

| Disposition | Count |
|---|---|
| Accepted unchanged | 28 |
| Corrected | 11 |
| Retained open | 11 |
| Accepted with a proposed operational rule | 3 |
| Accepted and prioritised | 9 |

| Attribution | Count |
|---|---|
| Adjudicator | 31 |
| Owner instruction | 20 |
| Proposed implementation decision | 11 |

## 2. Question resolutions (13)

| ID | Disposition | Attribution | Resolution |
|---|---|---|---|
| Q-01 | Retained open, priority | Owner instruction | Prioritised; DXY identity, methodology, stamp convention and a timestamped sample are requested from the owner and are not answered. |
| Q-02 | Retained open | Adjudicator | Eligible starts and holiday policy remain open; the session-retention rule is fixed independently. |
| Q-03 | Retained open | Proposed implementation decision | EPS_LABEL is a label/coordinator decision; the data gatherer proposes no value. |
| Q-04 | Retained open, priority | Owner instruction | Per-chain source selection is converted into the access checklist; sample verification is outstanding. |
| Q-05 | Partially resolved | Owner instruction | Cohort answered as RETROSPECTIVE_RECONSTRUCTION with optional unknown system receipt; clocks, consensus and revision archives remain open. |
| Q-06 | Retained open, priority | Owner instruction | Event universe remains open; a historical calendar sample is a priority access request. |
| Q-07 | Partially resolved | Owner instruction | Verified/unverified/combined and no-call/unscorable separation is fixed; the per-source age rule remains open. |
| Q-08 | Retained open | Proposed implementation decision | Text corpus, comparator, extractor and model boundary remain coordinator-owned; no learned feature is acquired. |
| Q-09 | Retained open | Adjudicator | The duplicate lineage audit remains unperformed; no blanket deletion is authorised. |
| Q-10 | Partially resolved | Owner instruction | Availability-driven auto-selection is rejected and requested versus achieved period is recorded; splits, holdout, multiplicity and artefacts remain open. |
| Q-11 | Retained open | Owner instruction | Access checklist issued; licence, cost and redistribution remain unconfirmed and no purchase is authorised. |
| Q-12 | Retained open | Adjudicator | No basis, skew, flow or positioning source is selected; the chain remains blocked. |
| Q-13 | Retained open | Proposed implementation decision | A t0-stamp rule with zero tolerance is proposed unless a registered tolerance variant is confirmed; owner decision outstanding. |

| Disposition | Count |
|---|---|
| Retained open | 7 |
| Retained open, priority | 3 |
| Partially resolved | 3 |

## 3. Ambiguity dispositions (16)

| ID | Disposition | Attribution | Resolution |
|---|---|---|---|
| A-01 | Retained open | Adjudicator | Cboe spot close versus FRED VIXCLS remains unresolved; the source must be named with its publication clock. |
| A-02 | Proposed, pending confirmation | Proposed implementation decision | Proposed reading: Treasury H.15 is publisher of record; FRED/ALFRED is the redistributor and vintage archive; owner confirmation required. |
| A-03 | Proposed, pending confirmation | Proposed implementation decision | Proposed reading: DFII10 comes from the Treasury real yield curve, with FRED/ALFRED as redistributor; H.15 does not carry it. |
| A-04 | Retained open | Proposed implementation decision | The prior comparator (statement, expected path or projections) and reference expectation remain coordinator decisions. |
| A-05 | Retained open | Adjudicator | No basis, skew or flow source exists; the chain is blocked until one is named. |
| A-06 | Proposed, pending confirmation | Proposed implementation decision | Proposed rule: use the newest schedule vintage known at t0 with explicit coverage and no short-freshness cut-off; owner confirmation required. |
| A-07 | Proposed, pending confirmation | Proposed implementation decision | Proposed rule: C is the observation stamped at t0 under the frozen convention, tolerance zero unless a registered variant; bar-close substitution is not allowed. |
| A-08 | Resolved by scope | Proposed implementation decision | Optional BTC/futures is excluded unless a venue, contract and price type are explicitly registered; no default. |
| A-09 | Proposed, pending confirmation | Proposed implementation decision | Proposed rule: record the t1 event and report it separately; the label remains defined by the frozen endpoints. |
| A-10 | Proposed, pending confirmation | Proposed implementation decision | Proposed tie-break: earliest instant, then higher importance, then lexical event id; per-type outputs are retained. |
| A-11 | Proposed, pending confirmation | Proposed implementation decision | Proposed rule: one nonredundant basis per spread in a selected feature set; the coordinator registers the choice. |
| A-12 | Retained open | Proposed implementation decision | Estimator, window and missing-prior treatment are model-development decisions, not acquisition decisions. |
| A-13 | Retained open | Proposed implementation decision | RV grid feasibility is tested against the priority DXY print-frequency sample; no grid is assumed. |
| A-14 | Proposed, pending confirmation | Proposed implementation decision | Proposed explicit seven-clock to F17 state mapping; the integrity state machine requires review. |
| A-15 | Retained open | Proposed implementation decision | F9 membership, signs and coefficients are coordinator-owned and remain unregistered. |
| A-16 | Proposed, pending confirmation | Proposed implementation decision | Proposed per-source rule: cadence plus next scheduled release plus suspension state decides still-current; owner confirmation required. |

| Disposition | Count |
|---|---|
| Retained open | 6 |
| Proposed, pending confirmation | 9 |
| Resolved by scope | 1 |

### 3.1 Chain coverage

| Chain | Requirements |
|---|---|
| live.f1-vix-level | CH-F1 |
| risk.vix-level-and-change-at-cutoff | CH-F14 |
| live.f2-us-2y-delta | CH-F2 |
| live.f3-us-de-2y-spread-delta | CH-F3 |
| live.f4-real-yield-delta | CH-F4 |
| rates.real-yield-delta | CH-F20 |
| rates.us-front-end-delta | CH-F18 |
| rates.relative-front-end-delta | CH-F19 |
| rates.term-premium-and-curve | CH-F21 |
| rates.credit-spread-delta | CH-F22 |
| live.f5-dxy-delta | CH-F5 |
| live.f6-gold-delta | CH-F6 |
| live.f9-dollar-smile | CH-F9 |
| live.f10-equity-versus-usd | CH-F10 |
| live.f7-economic-surprise | CH-F7 |
| live.f8-fed-bias | CH-F8 |
| macro.release-surprise-at-first-print | CH-F25 |
| fx.usd-session-momentum | CH-F11 |
| fx.usd-overnight-range-position | CH-F12 |
| fx.usd-session-volatility-regime | CH-F13 |
| risk.usd-safe-haven-demand | CH-F16 |
| risk.risk-on-off-cross-asset-state | CH-F15 |
| calendar.known-releases-between-cutoff-and-endpoint | CH-F23 |
| calendar.days-since-and-until-high-impact-events | CH-F24 |
| data.quality-gate-for-abstention | CH-F17 |

### 3.2 Existing-data coverage

| Entry | Location | What it cannot prove |
|---|---|---|
| D-01 | data/usd-layer1-backtester/run-v1.json | Reconstructed panel, not a receipted availability record; values are derived and some legacy fields (usd_signal, fed_bias) are the unversioned forms the document excludes; no original vintages; run sha256 recorded in audit-v1 as 20ef865c… |
| D-02 | data/usd-layer1-backtester/input-retrieval-v1.json | capture_corpus is empty and availability_claim is not_established; values are reconstructed_panel, not contemporaneous receipts |
| D-03 | data/usd-layer1-backtester/h1-v1/ (vix, front, real, spread, broad, ice, qqq bundles) | coverage is 725/725 vix, front, real, qqq; 697 spread; 564 broad; 455 ice; gold and calendar 0 original. Every record has received_at_utc null (4,805 records), so no receipt; publisher-of-record amendment H1-A02 is proposed_pending_owner; gold and QQQ are identity mismatches in the legacy archive. |
| D-04 | data/usd-layer1-backtester/audit-v1.json + gitignored backtester/tmp/*.csv | The CSV files are absent from this checkout (gitignored, licensed); the record attests sha256/rows/window only. DXY.cash is a broker CFD, not the official ICE index, and cannot satisfy TGT-01. OANDA tapes are not DXY and cover 569/568/572 of 725 sessions at both endpoints. |
| D-05 | Supabase historical_macro_series / historical_price_series / historical_economic_events / historical_usd_market_snapshots | docs/HISTORICAL_DATA_INVENTORY.md (dated 2026-06-22) reports January 2024 only for most FRED series (21-22 rows), de_2y complete to 2024-12-30 (1,798 rows), GLD proxy rejected for gold, QQQ January 2024 only, 107 event rows to 2024-01-31, 22 snapshots, fed_bias 0. The inventory predates the H1 bundles, so live coverage must be re-measured before use. |
| D-06 | data/usd-layer1-backtester/event-calendar-v1.json | CPI, employment situation, PCE, retail sales, ISM and GDP are explicitly not staged; complete=False. Cannot satisfy CH-F23/F24 or EV-01. |
| D-07 | data/usd-layer1-backtester/f8-fomc-statements-v1.json | Not wired; extractor, prior comparator and model-information boundary remain unresolved, so it cannot satisfy CH-F8 by itself. |
| D-08 | data/usd-layer1-backtester/decision-rules-v1.json, morning-run-v1.json, run-v1.json factor blocks | Explicitly excluded by the source document: unversioned usd_signal, static bias words and model-memory completion are not observations (D01, F7 Q2, F8 Q5). |
| D-09 | docs/research/usd-session/v1/session_contract_v1.json | outcome_instrument.verification_state is UNVERIFIED; flat band UNDECIDED; holiday and missing-quote policy UNDECIDED. It is a contract scaffold, not a target source. |
| D-10 | data/usd-layer1-backtester/l2l-tick-sweep-v2.json and related L2L artefacts | Out of scope for this Layer 1 data assignment; requires its own execution/outcome/cost/risk contract and cannot inform the directional dataset. |
| D-11 | docs/research-library documents + the 25 supporting adjudications | Evidence documents, not time series; they do not supply any observation, clock or vintage. |

## 4. Separation of the work

These are four views of one register, not four datasets. An item can appear in more than one view when it has both an acquisition dimension and an access or model dimension; the resolution table above still assigns it exactly one disposition and one attribution.

### 4.1 Raw-data acquisition requirements

Owned by the data gatherer once sources are confirmed: target and session contract, the seven-clock and revision ledgers, all named series and event/calendar inputs, raw and derived storage, and the collection run manifest.

`TGT-01, TGT-02, TGT-04, TGT-05, TGT-06, TGT-07, TGT-08, LED-01, LED-02, LED-03, LED-04, LED-05, LED-06, LED-07, LED-08, CH-F1, CH-F2, CH-F3, CH-F4, CH-F5, CH-F6, CH-F7, CH-F10, CH-F11, CH-F12, CH-F13, CH-F14, CH-F15, CH-F17, CH-F18, CH-F19, CH-F21, CH-F22, CH-F23, CH-F24, CH-F25, EV-01, EV-02, EV-03, EV-04, EV-05, EV-06, X-01, X-03, X-04, X-05, X-12`

### 4.2 Model and feature decisions owned by the coordinator

Not acquisition decisions and not filled by this package: label band, basis and duplicate membership, text comparator/extractor and information boundary, RV grid and range level definition, optional 5Y value, interaction membership/signs/coefficients, fallback priority, and every model artefact.

`TGT-03, CH-F3, CH-F8, CH-F9, CH-F12, CH-F13, CH-F14, CH-F20, LED-10, X-02, X-06`

### 4.3 Evaluation decisions

Owned by the evaluation owner and frozen before validation/holdout: requested versus achieved period handling, splits, untouched holdout, exposure registry, baselines, dependence blocks, multiplicity, margins and calibration. The data gatherer records the policy but does not choose the values.

`TGT-04, X-07, X-08, X-09, X-10, X-11`

### 4.4 Source access and evidence gaps

Blocked on the owner, publisher or Astra: DXY identity and timestamp evidence, consensus and calendar archives, publisher-of-record and vintage archives, per-chain instruments, text and positioning scope, and licence/redistribution terms. Existing data D-01 to D-11 is inventoried but none of it is promoted to the source plan.

`TGT-01, TGT-02, TGT-05, LED-02, LED-04, LED-05, LED-09, CH-F7, CH-F8, CH-F16, CH-F22, CH-F23, CH-F24, EV-03, EV-07, X-03`

Every existing-data entry has a recorded limitation: D-01, D-02, D-03, D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11.

## 5. Remaining source decisions

| # | Decision | Requirements | Responsible owner |
|---|---|---|---|
| 1 | ICE DXY licence, index identity, methodology version, 05:00 London stamp convention, quote precision, correction history and a timestamped sample | TGT-01, TGT-02, TGT-05, CH-F11, CH-F12, CH-F13 | Owner (licence and export), Astra (identity and convention) |
| 2 | Historical pre-release consensus archive for the named release families, with as-of timestamps and unit/period matching | LED-04, CH-F7, CH-F25, EV-05 | Owner and Astra |
| 3 | Historical official release-calendar vintages, coverage states, IANA offsets and reschedule records | CH-F23, CH-F24, EV-01, EV-03 | Owner and Astra |
| 4 | Publisher of record and authoritative vintage archive for DGS2, DGS10 and the real-yield series | CH-F2, CH-F4, CH-F18, CH-F20, CH-F21 | Astra |
| 5 | Named instruments and rights for German 2Y, 3M bill, foreign panel, term premium, gold, equity and credit | CH-F3, CH-F6, CH-F10, CH-F19, CH-F21, CH-F22 | Astra and coordinator |
| 6 | Text and positioning scope, comparator, extractor, information boundary and source | CH-F8, CH-F16, LED-10, EV-07 | Coordinator and Astra |
| 7 | Licence, access route, cost and redistribution terms for every source | X-03 | Owner |
| 8 | Exact requested period bounds, eligible-start population and holiday policy | TGT-04, X-07 | Owner and Astra |

Until these are answered, this package is a corrected requirements specification, not a source plan and not a dataset.
