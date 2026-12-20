# 33. BT002 close-out record, v8 run receipt and 25-factor acceptance table

**Date:** 2026-12-15. **Assignment:** `usd-l1-london-pit-conditional` v0.1.2. **Window:** 2024-12-02 to 2026-11-30, 521 sessions, 05:00 Europe/London cutoff.

**Result:** **BT002 is not closed.** The PA-1 decision that names a BT002 executable and the exact frozen rule version it binds is still unsigned. Existing authority covers only the USD 25-factor H1 directional research replay over dataset v8 validator-eligible cells. The rerun and evidence below are therefore recorded as that research replay, with BT002 remaining `PENDING_PA1`.

## 1. Required BT002 fields, recorded against the existing authority

| Field | Recorded value | Applies to |
| --- | --- | --- |
| BT002 status | `PENDING_PA1`; closed `false` | BT002 |
| Authorised executable for BT002 | `null` — no BT002 executable is approved | BT002 |
| Executable under existing authority | `usd_l1_25f_h1` / `USD-L1-25F-H1-v0.1.0`, package source `backtester/packages/USD-L1-25F-H1-v0.1.0/models.js`, run script `backtester/scripts/run_usd_25f_h1_521.js`; registry role `challenger`, `cloud:false`, not in default selection | directional research replay only |
| Rule version under existing authority | `USD-L1-25F-H1-v0.1.0`; RULEBOOK calls every modelling choice **H1, an unvalidated hypothesis**, a pre-evaluation research hypothesis. It is not a frozen BT002 rule version. `config/usd_l1_factor_rulebook_v1.json` and `config/usd_l1_decision_rules_v1.json` are `FROZEN_EXPERIMENTAL`; `config/usd_l1_factor_rulebook_v2_draft.json` is `DRAFT_UNAPPROVED_NOT_FROZEN`, `engine_consumable:false`, ratification `PENDING`. | research replay / open bindings |
| Dataset format | `h1-evidence-v1` bundle schema, dataset version 8, seal `.local/usd25f/dataset/h1.v8.seal.json`, set_sha256 `ef734c12acf5fbba1a346929d351ca1c0e4961b34a134545f46174190d6f7763`; validator cells schema `usd-25f-validation-v8-cells-v1`; run schema `usd-l1-25f-h1-run-v1`. Eight of nine bundles are present; `calendar` is absent. | research replay |
| Calendar missing-data policy | `MISSING_AT_SOURCE` on every morning without a staged schedule; value `null`; never zero-filled, defaulted, replaced by a post-hoc event list or proxy schedule; session row retained; declared arm blocked; directional arm `trade:false`; no session row dropped. Source: `assignment.config.json#missing_policy`, applied at `calendar_gate`. | research replay |

**Exact approval blocking closure:** `PA-1`, owned by the **coordinator**, against `data/usd-layer1-inputs/astra-response-import-v1.json#not_applied.selection_action` and `required-inputs-checklist-v1.json#personal_actions[PA-1]`. It must name the BT002 executable and the exact frozen rule version it binds, with the open factor bindings either ratified or listed as blockers. Until then, all 25 factors remain unaccepted for BT002 and the 50.46% pooled figure stays attached only to the directional research replay (436 scored market-mornings, 220 hits, 216 misses, 95 flat, 165 no outcome, Wilson lower 95% 0.4578, no edge claimed, `trade_claimed:0`).

## 2. Real v8 read proof

The v8 run was executed from the private package and checked against the seal, bundle bytes, validator cells and per-row values:

- Seal packages: 9; present: 8 (`vix`, `front`, `spread`, `real`, `broad`, `ice`, `gold`, `qqq`); absent: `calendar` (expected).
- Bundle SHA-256 matches against the seal: **8 of 8**. Dataset version 8; set_sha256 matches the seal.
- Run rows: **521**. Supplied input values: **3,886**. Each supplied value was checked against its source bundle record: **3,886 of 3,886 matched**; mismatches: **0**.
- Every supplied value came from an eligible v8 validator cell in `.local/usd25f/out/validation-v8-cells.json` (sha256 `efe2fb2a683f38bb85e2341ab6c2a03a37a949e010d37f1a8b3567132cc5b17a`); cell-to-bundle mismatches: **0**. The validator-cell file was requested and applied.
- Input coverage: 336 sessions with all eight scoring inputs, 185 partial, 0 with none; 174 directional calls, 162 valid abstentions.
- Internal checks: **19 passed, 0 failed**.
- Reproduction: the close-out run is byte-identical to the existing private v8 run `.local/usd25f/out/usd-25f-h1-521-run-v8.json`; sha256 `041aa4cb5bf3a5e9e2b47e098907d25ce8ea2179d3d1804f1800403ca145153c`, 2,241,278 bytes.

## 3. Expected outcome when the calendar is a gap

The package's declared rule requires a complete archived BLS/BEA/Federal Reserve release calendar. With the calendar bundle absent, the run produces exactly the following on all 521 sessions:

| Expected check | Observed |
| --- | ---: |
| Calendar gate status `MISSING_AT_SOURCE` | 521 / 521 |
| Calendar present | 0 |
| Calendar value `null` | 521 / 521 |
| Filled or defaulted sessions | 0 |
| Substitutes used | 0 |
| Session rows dropped for missing calendar | 0 |
| Declared arm blocked by calendar | 521 / 521 |
| Declared arm calls | 0 |
| Directional arm calls (trade flag withheld) | 174 |
| Directional arm rows with `trade:true` | 0 |

This is the model's own refusal, not a market abstention: a missing calendar blocks the declared arm and is never replaced by a zero count or an event-less morning. The row is retained so the directional evidence and input accounting remain visible.

## 4. Rerun receipt (521 sessions)

Command:

```text
node backtester/scripts/run_usd_25f_h1_521.js --evidence-dir=.local/usd25f/dataset/h1-v8 --cells=.local/usd25f/out/validation-v8-cells.json --out=.local/usd25f/out/usd-25f-h1-521-run-v8-closeout.json
```

| Receipt field | Value |
| --- | --- |
| Label | USD 25-factor research replay (BT002 pending) |
| Output | `.local/usd25f/out/usd-25f-h1-521-run-v8-closeout.json` |
| SHA-256 | `041aa4cb5bf3a5e9e2b47e098907d25ce8ea2179d3d1804f1800403ca145153c` |
| Bytes | 2,241,278 |
| Window | 2024-12-02 to 2026-11-30, 521 sessions, 05:00 Europe/London cutoff |
| Dataset | v8, `h1-evidence-v1`, 8 present bundles, `calendar` absent |
| Checks | 19 passed, 0 failed |
| Inputs | 336 complete, 185 partial, 0 none |
| Declared arm | 0 calls, 521 blocked on calendar, 0 blocked on another input |
| Directional arm | 174 calls, 162 valid abstentions, `trade_claimed:0` |
| Pooled scored outcome | 436 scored market-mornings: 220 hit, 216 miss, 95 flat, 165 no outcome; accuracy 0.5046; Wilson lower 95% 0.4578; no edge claimed |

The full row-level data is in the output file. It is a research replay receipt and must not be relabelled as a BT002 receipt.

## 5. 25-row factor acceptance table

**Definition:** a factor is accepted only when it is `factor_ready` under a BT002-authorised executable. No factor is accepted: `factors_ready = 0`, and no BT002 executable or rule version is approved. "Read only" means the mapped H1 input is available on at least one validator-eligible session, not that the factor is accepted. The table keeps coverage, v8 read status and acceptance separate.

| Factor | Factor name | Input | Eligible / v8 read | Acceptance for BT002 | Exact blocker or decision still missing | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | VIX level and risk regime | `vix` | 521/521; read via `vix`, declared blocked 521/521 | NOT ACCEPTED — read only | `PERMISSION_UNVERIFIED`, `VINTAGE_UNVERIFIED`: record Cboe storage/derived-reuse terms and clock evidence | owner / Astra |
| F2 | US 2Y yield delta | `front` | 521/521; read via `front`, declared blocked 521/521 | NOT ACCEPTED — read only | `VINTAGE_UNVERIFIED`, `PUBLICATION_CLOCK_UNVERIFIED`: record Board H.15 terms and approved clock evidence | owner / Astra |
| F3 | US-DE 2Y spread delta | `spread` | 467/521; 54 missing (35 `missing_value`, 19 `stale_or_unproven`) | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`, `INSTRUMENT_MISMATCH`, `PUBLICATION_CLOCK_UNVERIFIED`: bind `spread` to the D6 Bundesbank ZAR annual-coupon series or state that the legacy Svensson ZST stays; reconcile German duplicate dates/placeholder rows; decide T-1/labelled-reconstruction admissibility | model / data-gatherer |
| F4 | US 10Y real yield delta | `real` | 521/521; read via `real`, declared blocked 521/521 | NOT ACCEPTED — read only | `VINTAGE_UNVERIFIED`, `PUBLICATION_CLOCK_UNVERIFIED`: record Treasury/H.15 terms and clock evidence | owner / Astra |
| F5 | DXY / broad dollar delta | `broad` | 379/521; 142 missing (107 `stale_or_unproven`, 35 `missing_value`) | NOT ACCEPTED — read only | `VINTAGE_UNVERIFIED`, `PUBLICATION_CLOCK_UNVERIFIED`, `WINDOW_COVERAGE_MISSING`: establish H.10 correction episodes and original pre-correction vintages; accept H.10 broad (`DTWEXBGS`) as the declared F5 series (not ICE DXY) or name a licensed ICE DXY source | data-gatherer / owner |
| F6 | Gold delta | `gold` | 514/521; 7 missing | NOT ACCEPTED — read only | `PERMISSION_UNVERIFIED`, `WINDOW_COVERAGE_MISSING`: record OANDA XAU/USD storage/derived-reuse terms and clock evidence | owner / Astra |
| F7 | US economic surprise | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `CONSENSUS_AS_OF_MISSING`, `FIRST_PRINT_UNVERIFIED`, `WINDOW_COVERAGE_MISSING`: name a licensed pre-release consensus source with an as-of timestamp, or accept a scheduled-actuals-only restatement as a model change | owner / Astra |
| F8 | Fed bias text | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`: ratify the Fed-bias labelling assumption; the archive is staged but excluded from the H1 score and gates | coordinator / model |
| F9 | Dollar smile regime | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`: define smile membership and thresholds | coordinator / model |
| F10 | Equity versus USD | `qqq` | 486/521; 35 missing | NOT ACCEPTED — read only | `INSTRUMENT_MISMATCH`, `PERMISSION_UNVERIFIED`, `WINDOW_COVERAGE_MISSING`: approve a separately labelled NDX amendment or a QQQ official-close source with split history as known at the cutoff and its retention right | owner / Astra |
| F11 | USD session momentum | `ice` | 477/521; 44 missing | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`, `INSTRUMENT_MISMATCH`, `SOURCE_ACCESS_UNVERIFIED`: ratify K lookback and mirror set; extend the pinned `DXY.cash` export past 2026-11-11 if tail coverage is required and confirm export entitlement | model / data-gatherer / owner |
| F12 | USD overnight range position | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`, `CUTOFF_OBSERVATION_MISSING`: define the window, 0.70/0.30 thresholds and the cutoff observation | coordinator / model |
| F13 | USD session volatility regime | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`: ratify inactive status and the 1.0 gate floor | coordinator / model |
| F14 | VIX level and change at the cutoff | `vix` | 521/521; read via `vix`, declared blocked 521/521 | NOT ACCEPTED — read only | `CUTOFF_OBSERVATION_MISSING`, `MODEL_BINDING_MISSING`: define lookback and cutoff-aggregation rule, produce a Cboe close availability record, and record Cboe terms/clock evidence | model / data-gatherer / owner / Astra |
| F15 | Risk-on/off cross-asset state | `vix` | 521/521; read via `vix`, declared blocked 521/521 | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`, `PERMISSION_UNVERIFIED`: define the cross-asset state set and record Cboe terms | coordinator / model / owner / Astra |
| F16 | USD safe-haven demand | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`, `SOURCE_ACCESS_UNVERIFIED`: name the positioning contract/category, decide whether a weekly Friday print is admissible at the 05:00 cutoff, and record access terms | model / data-gatherer / owner |
| F17 | Data quality gate for abstention | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`: define the criticality gate | coordinator / model |
| F18 | US front-end delta (2Y and 3M) | `front` | 521/521; read via `front`, declared blocked 521/521 | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`, `PUBLICATION_CLOCK_UNVERIFIED`: ratify the 3M convention (`DGS3MO` vs `DTB3`) and record approved clock evidence | coordinator / model / data-gatherer |
| F19 | Relative front-end delta | `spread` | 467/521; 54 missing (35 `missing_value`, 19 `stale_or_unproven`) | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`, `INSTRUMENT_MISMATCH`, `PUBLICATION_CLOCK_UNVERIFIED`: complete the Bundesbank ZAR identity and revision check, expose T-1 availability evidence, and bind `spread` | data-gatherer / model |
| F20 | Real yield delta (10Y and 5Y) | `real` | 521/521; read via `real`, declared blocked 521/521 | NOT ACCEPTED — read only | `MODEL_BINDING_MISSING`: decide whether the 5Y real yield is used at all; DFII5 is resolved but the 5Y shape is not in the book, and the stored position is 498 dates against 521 requested sessions | coordinator / model |
| F21 | Term premium and curve | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `MODEL_BINDING_MISSING`, `PUBLICATION_CLOCK_UNVERIFIED`: read ten NY Fed ACM observations, match them by identity to the stored legs, and decide whether the premium is a factor component or an input to the slope | data-gatherer / model |
| F22 | Credit spread delta | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `PERMISSION_UNVERIFIED`: obtain written permission for storage and derived reuse of `BAMLH0A0HYM2`, or name a licensed route with its storage clause quoted; values remain withheld | owner / Astra |
| F23 | Known releases inside the window | `calendar` | 0/521; calendar absent | NOT ACCEPTED — calendar absent | `WINDOW_COVERAGE_MISSING`, `SCHEDULE_VINTAGE_UNVERIFIED`: run the per-session pre-cutoff archive inventory for BLS/BEA/Fed schedule URLs; if incomplete, obtain a licensed historical schedule or accept no coverage | data-gatherer / owner |
| F24 | Distance from high-impact events | `calendar` | 0/521; calendar absent | NOT ACCEPTED — calendar absent | `WINDOW_COVERAGE_MISSING`, `SCHEDULE_VINTAGE_UNVERIFIED`: same pre-cutoff schedule evidence as F23; no historical rows are staged | data-gatherer / owner |
| F25 | Release surprise at first print | none | 0/521; not mapped | NOT ACCEPTED — no mapped input | `CONSENSUS_AS_OF_MISSING`, `FIRST_PRINT_UNVERIFIED`: record the first-print archive rule for the 46 stored releases and obtain licensed consensus with an as-of timestamp, or accept actuals only | data-gatherer / owner / Astra |

## 6. Exact missing requirements and handoff

The exact, recipient-scoped list is in `34_EXACT_REMAINING_REQUIREMENTS_FOR_ASTRA_AND_DATA_GATHERER_20261215.md`. In summary: PA-1 and the owner rights/approval items remain with the coordinator/owner; the calendar archive inventory and six evidence checks remain with the Data Gatherer; the model-binding and source-answer items remain with Astra/model definition. The validator-cell export is already present at `.local/usd25f/out/validation-v8-cells.json` and is not requested again. No purchase, new account or model change is authorised by this record.
