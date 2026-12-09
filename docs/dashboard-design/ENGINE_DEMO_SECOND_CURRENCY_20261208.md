# 19 - A second currency reaches the same engine, on its own decision time, and a dataset that would have defaulted to USD is refused

Written 2026-12-08 on branch `demo/second-currency-onboarding-20261208`, cut from `f5aa3d50`. Integrated 2026-12-09 on
`agent/coord-chf-integration-20261209`, cut from `origin/main` at `3f4b5bc88`: the original work existed only as 19
staged paths and was never committed on any branch, tag, reflog entry or unreachable commit, so it was re-applied from
that index and the portability work below was added on top.

Scope: the engine's own seam only. No gatherer feed, workflow, source decision or collected dataset was touched, no CHF
rule was invented or approved, no dashboard page, card or status system was added, and nothing here is published as
evidence about any model.

## 1. What this proves

A currency that is not USD reaches the existing controller by registration and by adapter, and nothing in the
controller's scoring path is a second engine: every decision on a CHF record comes from the same `runBacktest` the USD
demonstration calls, and every number in its summary from the same scoring and Wilson arithmetic.

It also proves the part that a "runs with CHF labels" demonstration would miss: the decision time is a declaration the
dataset owns. The CHF fixture is cut off at `08:00 Europe/Zurich`, which is `07:00Z` in winter and `06:00Z` in summer,
not the committed `05:00 Europe/London` window - and `backtester/tests/chf_l1_portability.test.js` drives both 2026 EU
daylight-saving boundaries through the controller and the save/reopen path to show that the wall-clock cutoff stays
put while its UTC instant moves.

The refusal half matters as much as the reach half. Five omissions used to be silent, and each one turned a run into a
USD run without saying so:

| Omission | What used to happen | What happens now |
| --- | --- | --- |
| a dataset that names another asset but carries no `market_matrix` | the call was scored against the committed USD markets (`EURUSD`, `XAUUSD`, `NAS100`, `BTCUSD`) | `datasetMarketProblems` refuses the pairing, naming the asset and the USD markets it would have borrowed |
| a matrix entry with no `usd_bullish_predicts` sign | every market of every morning was recorded as a miss - a wrong number rather than a refusal | the run is refused before a morning is read |
| a matrix with no market beyond its primary market | nothing was scored, and the summary looked like an abstention | the run is refused, naming the primary market that is the call lane itself |
| a market with no `quote_direction`, or one that contradicts its own sign | the direction its price should move for a bullish call was undeclared | the run is refused: the declared sign and the declared quote direction must agree |
| a market with no `outcome_units` | the summary could be quoted in units nobody declared | the run is refused |

The same applies to the session: a dataset that names another asset and declares no `session_contract` would have had
its mornings resolved by the committed London contract, so it is refused - and a declaration that cannot be resolved
(malformed time, unknown zone, no declared transition for the year, an endpoint in another zone, a window that is not
one local day) is refused rather than quietly replaced.


## 2. What was added, and what was left alone

Added, and only this:

1. **A second-currency fixture model** (`backtester/lib/layer1_chf/chf_demo_model.js`). A pure
   `evaluate({ values })`: two declared inputs (`chf_broad_d7_pct`, `chf_risk_gate_z`), a `+/-0.15%` dead band, and a
   risk gate that only permits a call (its sign never sets the direction). It is registered beside its own runner and
   is deliberately absent from `model_registry.js`, so no published selection can name it and no artefact that
   iterates the registry can pick it up.
2. **A labelled synthetic CHF dataset** (`backtester/fixtures/engine-demo/second-currency-dataset-v1.json`). Eight
   sessions, `2026-01-05` to `2026-01-14`, cut off at `08:00 Europe/Zurich`. It declares `asset: "CHF"`, its own
   `session_contract`, its own `market_matrix` (`chf-l1-synthetic-demo-matrix-v1`: primary `CHFIDX`, scored `EURCHF`,
   `USDCHF`, `GBPCHF`, `XAUCHF`, all `DOWN` with `quote_direction: call_asset_is_quote_currency` and declared
   `outcome_units`), and its own labels. Two mornings are deliberately incomplete: `2026-01-08` omits
   `chf_broad_d7_pct` (missing-input abstention) and `2026-01-13` marks `XAUCHF` `present: false` (a missing outcome,
   not a miss).
3. **A daylight-saving dataset** (`backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json`). Eight
   sessions that straddle both 2026 EU changes: `2026-03-26`, `27`, `30`, `31` and `2026-10-22`, `23`, `26`, `27`. The
   declared cutoff is the same 08:00 Zurich wall clock every session, so the UTC instant is `07:00Z` in CET and
   `06:00Z` in CEST and every session is still 24 hours. It exists because the January fixture sits inside one offset:
   it proves a different decision time, not a boundary.
4. **A thin runner** (`backtester/scripts/run_chf_l1_engine_demo.js`, 75 lines). It supplies an adapter, a dataset and
   the one selection whose name is not USD-specific (`four_markets`), and delegates to the shared runner. Argument
   handling, the identity digest, both gates, market scoring, the Wilson interval, refusals, save and reopen are the
   existing code path.
5. **The committed CHF record** (`backtester/fixtures/engine-demo/run-record-chf-v1.json`): eight trading days, five
   calls, three abstentions, pooled 10 hit / 8 miss / 1 flat / 1 missing outcome over 18 scored, 0.5556, Wilson lower
   95% 0.3372, participation 0.625, run id `eee618cd679843d9`. No timestamp and no elapsed time, so the same
   declaration produces the same record.
6. **Thirteen tests in two files.** `chf_l1_engine_demo.test.js` 8/8 - labels and registry isolation, identity
   binding, the controller executing the CHF matrix (asserting no USD market key appears anywhere in the summary),
   abstention semantics, model purity and gate direction, six dataset-refusal variants refused at all three entry
   points, the committed record reopening and reproducing, and the command line's
   run/`--repeat`/`--save`/`--reopen`/`--help` (the `--save` case writes a record and compares it with the committed
   one, so the documented reproduce command is itself checked). `chf_l1_portability.test.js` 5/5 - the declared
   decision time, both daylight-saving boundaries, declared units and quote direction, six missing or incompatible
   session declarations, and the save/reopen round trip across both boundaries.

Changed in the shared code, because the shared code was where the default lived:

- `usd_session_engine_interface.js` gains `resolveSessionInContract` and a declared `Europe/Zurich` transition table.
  `resolveSession` is now a thin wrapper over the default contract, so every USD artefact resolves byte-identically.
- `backtest_controller.js` gains `datasetMarketProblems` (exported), `datasetSessionProblems`, `sessionContractFor`,
  `sessionContractRecord` and the quote-direction/units checks, and calls them at the execution entry, so
  `runBacktest` refuses a dataset it cannot honestly score or resolve rather than falling back to `contracts.MARKETS`
  or to London.
- `run_store.js` adds the same problems to `refusalProblems`, so the refusal is decided at pairing time as well -
  before a progress event exists - and binds a declared session contract into `identity.configuration`.
- `scoringGate` names the run's asset: a proxy refusal on a CHF run says "that candidate is a USD book and this run's
  asset is CHF, so the run can neither support nor borrow its claim", instead of leaving a reader to infer it.

Untouched: the structural and receipted labels, the test-module accounting, the contrived-sign market scoring and the
summary arithmetic; `model_registry.js`; and every USD dataset, record and report. The committed USD record is
byte-identical to the one on main - the scoring claim lives in `identity.configuration.scoring` and `result.scoring`,
which is the shape `17dc95c4c` put there, and the staged branch's extra copy on `binding` was dropped.

Three published artefacts moved, because the controller and the session interface are pinned sources of the Cloud
bundle: `npm run build:usd-l1-n8n` rebuilt `automation/n8n/usd-l1-cloud-runtime.js` (`70ec9b3a…`, 214,086 bytes) with
its manifest and workflow hashes, and `npm run prove:usd-l1-fresh-call --write` and `npm run evidence:usd-l1-n8n`
regenerated their records. `input:reconciliation` was rebuilt as well, which is what resolved the
`sources`/`components` mismatch that failed `input:reconciliation:check` before the integration. The recomputed calls,
the eight proof cases and the 1,450 replayed decisions are unchanged and still agree with captured execution 7260.

**There are now three identities, and they are recorded apart.** `local_build` is this checkout (`70ec9b3a…`);
`deployed_build` is what the deployment observed - `70ec9b3a…` (214,086 bytes) from the upload record at
`2026-12-09T19:47:06.778Z`, corroborated by captured execution 7762, which recorded that same build in its own
`identity.code`; and `execution_builds` is what each captured execution ran. Before this change the proof artefact
derived a single "deployed identity" from the local manifest, which relabelled a 2026-11-24 capture (that one ran
`9c722a0e…`) and a 1,450-decision replay with a build that was never served. The replay is now
`reproduction.replay_build` with `execution_build: "unknown"`, and the earlier deployment (`e858d15d…`, 193,875 bytes,
observed 2026-12-08) is kept in `deployed_build.observations` rather than overwritten.

The deployment was taken through the established bounded procedure - `node scripts/verify_usd_l1_test_selection.js
--upload` PUT the three child workflows and the parent from this checkout, spent two bounded runs (7754/7756 and
7758/7760), and deactivated the webhook - and a fresh execution was then captured (7762/7763/7764). The parent is left
inactive (`active: false`).

## 3. The fields a second currency must declare

`market_matrix` is the artefact that decides what a call is scored against. A second currency supplies its own:

| Field | Why the engine needs it |
| --- | --- |
| `call_asset` | states whose call the matrix describes, so a reader can see it is not USD |
| `primary_market` | the call lane itself; excluded from scoring |
| `markets[].role` | `primary` versus `additional`; only non-primary markets are scored |
| `markets[].key` | the key outcomes are matched to; a market with no key is refused |
| `markets[].usd_bullish_predicts` | `UP` or `DOWN`, read verbatim: a CHF-bullish call predicts `EURCHF` lower and the CHF index higher. It is **never defaulted** |
| `markets[].quote_convention`, `digits` | the units and resolution of the series the market is read from |
| `markets[].quote_direction` | `call_asset_is_quote_currency` for a CHF-per-unit series (whose price falls when CHF strengthens) or `call_asset_is_the_index` (which rises). A missing declaration, or one that contradicts `usd_bullish_predicts`, refuses the run |
| `markets[].outcome_units` | what the outcome is measured in - a per-cent change in the quoted price, or index points - so a summary cannot be quoted in units nobody declared |

`usd_bullish_predicts` keeps its USD-era name on purpose. The published USD matrices and the controller read that field,
and renaming it is a separate versioned change - so the dataset carries `call_semantics.why_the_name_is_usd` and a test
asserts the explanation is present. What changed is not the name but the default: an undeclared sign refuses the run
instead of recording every call as a miss.

The session is declared beside the matrix, at the top of the dataset:

| Field | Why the engine needs it |
| --- | --- |
| `session_contract.cutoff_local`, `cutoff_zone` | the wall-clock instant and zone the call is cut off at - 08:00 Europe/Zurich here, against the committed 05:00 Europe/London |
| `session_contract.endpoint_local`, `endpoint_zone`, `endpoint_day_offset` | where the session ends; the endpoint zone must be the cutoff zone and the offset one local day, or the window is not a day |
| `session_contract.nominal_hours` | 24, checked rather than assumed |
| `session_contract.session_start_weekdays` | which local days may start a session |
| `session_contract.dst_rule` | the declared statement that the cutoff keeps its wall-clock time while its UTC instant follows the zone's transitions |

A dataset that declares nothing keeps the committed contract, which is what every published USD artefact resolves under.
A dataset that names another asset and declares nothing is refused. A declared contract that cannot be resolved is
refused too - the resolver throws on a malformed time, an unknown zone, a missing transition year, an endpoint in
another zone, or weekdays that are not day numbers - and `datasetSessionProblems` turns each into a refusal naming the
declaration.

## 4. The decision time is a declaration, not a default

`backtester/tests/chf_l1_portability.test.js` drives the four claims a "runs on CHF" demonstration cannot make by
itself, all through the same controller and the same save/reopen path:

| Claim | What the test asserts |
| --- | --- |
| an explicitly different decision time | `2026-01-05` resolves to `07:00Z` under the dataset's `08:00 Europe/Zurich` and to `05:00Z` under the committed `05:00 Europe/London`; the run's `identity.configuration.session_contract` names its own, and a run that declares `09:00` instead is blocked morning by morning with a refusal that reads `the 09:00 Europe/Zurich contract cuts off at 2026-01-05T08:00:00.000Z` |
| a daylight-saving boundary | on the DST dataset, `2026-03-26/27` resolve to `07:00Z` (CET) and `2026-03-30/31` to `06:00Z` (CEST); `2026-10-22/23` to `06:00Z` and `2026-10-26/27` to `07:00Z`; every session is still 24 hours and no morning is blocked |
| declared units and quote direction | each scored market declares `quote_direction` and `outcome_units`, the matrix explains both, the model declares the units of the two values it reads, and four contradictions (a sign against its quote direction, a missing direction, a missing unit, an unknown direction) are refused before a morning is read |
| refusal of missing or incompatible configuration | six session declarations - absent, malformed time, unknown zone, endpoint in another zone, two-day window, 23 nominal hours - are refused by `datasetSessionProblems`, by `store.executeRun` at pairing time with no progress event, by `runBacktest` at the execution entry, and by the command line with the offending fact printed |

The save/reopen half is asserted on the DST dataset: `saveRunRecord` then `openRunRecord` reproduces the identity,
matches the dataset digest, reports `complete`, returns the controller's own result field for field, and explains the
spring abstention and the autumn call from the stored decisions across both boundaries. Reopening the same record
against the January dataset reports `dataset_digest_matches: false`, so the digest is not vacuous. The command-line
round trip (`--save` then `--reopen` on the DST dataset) is asserted as well.

Live-trading boundary tests are a different surface - a schedule, a session clock and a broker - and none of them is
used here as a substitute for a backtest that resolves its own session.

## 5. How to run it

```powershell
node backtester/scripts/run_chf_l1_engine_demo.js                 # eight sessions, one JSON document
node backtester/scripts/run_chf_l1_engine_demo.js --repeat         # same run_id, identical decisions
node backtester/scripts/run_chf_l1_engine_demo.js --save backtester/fixtures/engine-demo/run-record-chf-v1.json
node backtester/scripts/run_chf_l1_engine_demo.js --reopen backtester/fixtures/engine-demo/run-record-chf-v1.json
node backtester/scripts/run_chf_l1_engine_demo.js --tests four_markets --validation receipted
node backtester/scripts/run_chf_l1_engine_demo.js --dataset backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json
```

`--dataset` defaults to the CHF fixture and `--tests` to `four_markets`; every other flag behaves exactly as the USD
script documents (`docs/dashboard-design/ENGINE_DEMO_SYNTHETIC_RUN_20261207.md`, section 5, is the onboarding checklist
this run follows). The receipted mode is worth running: only `2026-01-12` carries full instants, so seven of the eight
mornings are blocked as `receipted_incomplete` and the one survivor keeps its own summary (3 scored, 0.6667). The gate
is selective rather than a blanket refusal, and a call is discarded rather than published under a provenance label the
dataset cannot support.

## 6. Validation

```powershell
node --test backtester/tests/chf_l1_engine_demo.test.js backtester/tests/chf_l1_portability.test.js   # 8/8 + 5/5
node --test backtester/tests/usd_l1_engine_demo.test.js backtester/tests/usd_l1_backtest_controller.test.js `
  backtester/tests/scoring_entry_gate.test.js backtester/tests/usd_l1_market_matrix.test.js `
  backtester/tests/usd_session_engine_interface.test.js                                              # 64/64
npm run test:usd-l1-n8n --silent            # 46/46, including the split build/deployment/execution identities
npm run check:usd-l1-fresh-call --silent    # the committed proof follows from run-v1.json, the bundle and the capture
npm run input:reconciliation:check --silent # the rebuilt reconciliation matches a rebuild
npm run check:usd-l1-controller:parity --silent
```

The USD numbers did not move: `report:layer1` still reproduces `97d04591…`, and the committed USD record and its run id
are the ones already on main.

## 7. The intended candidate, and what it actually waits on

This demonstration is not the candidate and does not stand in for it. The intended selection, read from its own
registration rather than from any earlier report, is:

| Element | Registered value | Where it is read |
| --- | --- | --- |
| backtest | `usd-25-factor-research` | `backtester/assets/component-requirements.register.json` |
| model | `usd-layer1-challenger-v1` | same, and `backtester/lib/usd_layer1_backtester/model_identity.js` |
| candidate | `USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0) | same |
| gatherer assignment | `usd-l1-london-pit-conditional`, `v0.1.2` | `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/` |
| requirements | 25 factor chains, 62 requirements | that package's `requirements.register.json`, checked 25/62 |
| dataset | `dgs2-session-package-v1` v3; `2024-12-01`..`2026-11-30`, 521 requested sessions | the same register's identity block |

Three things follow, and none of them is a CHF demo's to supply:

- **An approved rule.** The candidate has no validated sign, weight, threshold or gate: the 2026-11-04 adjudication
  returns `CONFIG_BLOCKED` and its register names exactly what is missing - **X-06, X-07, X-11, TGT-03**.
  `check:usd-l1-target-identity` states this on every run ("executable rules for the candidate no, missing X-06, X-07,
  X-11, TGT-03"), and `scoringGate` refuses a `candidate` claim before a single decision exists. `usd-layer1-challenger-v1`
  runs, but as a frozen research vehicle with v0's numbers; it is not the candidate's rule and is never labelled as it.
- **Its own dataset.** The register's own requirement set is 25 chains / 62 requirements against the 521-session
  period, and that period currently has **0 ready mornings** (`input-reconciliation-v1.json`, `period.selected`). That
  is the candidate's data dependency, and it is the gatherer's work: the missing chains, the packages that do not yet
  carry a receipt, and the outcome gap after `2026-10-12`.
- **Availability evidence is not a receipt archive.** A historical reconstruction is admissible on its declared
  publication clock; an original receipt archive is not required unless the declared policy requires one. The target
  identity check records the honest split: "DGS2 compatible, recollection not required", with
  `historical_availability` the field that has to be established rather than an archive that has to be produced.

What the candidate does **not** wait on, and what earlier drafts of this record wrongly attached to it:

- the nine-input H1 checklist. `usd_l1_25f_h1` (`USD-L1-25F-H1-v0.1.0`) is a **separate research model**: nine audited
  series, its own contract, `decision_rules: null`, and its own 7-of-9 bundle count. It is not this backtest's model -
  `backtest-engine-v2.js` refuses it as a subject - and its gaps are not the candidate's gaps.
- the 7/9 input-bundle count and the two missing bundles. Those belong to H1's nine-input panel, not to the 25-factor
  candidate. The intended candidate's own dependency is the 25 chains / 62 requirements above.
- the 8 proof cases, the 27 input probes and the 1,450 replayed decisions. Those are properties of the USD panel and of
  the Cloud pair, and they say nothing about whether the candidate's rule exists.

Owners, in one line each: **Astra** - the rule (X-06, X-07, X-11) and the target decision (TGT-03); **data** - the 25
chains / 62 requirements over the 521-session period, their receipts and the outcome gap; **coordinator** - the engine
seam (this document), the refusal that keeps an unapproved candidate unscoreable, and the deployment; **owner** - the
decision to approve a rule at all.

## 8. What the demonstration refuses to be

- The record's `labels.synthetic` is true and `labels.excluded_from` names `production_readiness`,
  `collection_coverage` and `historical_performance`. The run's own scoring declaration is
  `{ claim: "proxy", published: false }`, and the store has no argument that turns publication on.
- The 55.56% pooled figure is a count of a synthetic fixture's own calls against synthetic outcomes. It is not a CHF
  model's accuracy, not the USD candidate's, and not a historical performance claim.
- The CHF record carries no research book (`current`, `challenger`, `challenger_v1`, `fixture_constant`) and no USD
  market key; a test asserts both.
- The demonstration proves the engine's reach and its refusals. It supplies no CHF rule set, no receipt clock and no
  collected value, and it changes nothing about USD readiness.


