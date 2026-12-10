# USD Layer 1 backtests as versioned n8n Cloud workflows

Research only. No workflow described here places a trade, sizes a position, writes a runtime table or is
scheduled. Nothing in this lane touches live trading.

## Why this exists

n8n Cloud does not offer the `Execute Command` node, so the two existing host-command wrappers
(`automation/n8n/usd-l1-backtest-controller.workflow.json` and
`automation/n8n/usd-l1-layer1-decision.workflow.json`) can never run there. This lane builds the same
backtest as Cloud-native workflows: the controller library is bundled into a Code node, the model is a
pinned child workflow, and a parent workflow swaps children by workflow id. That makes the two model
versions independently versioned, importable, and swappable without editing the morning, the gate or the
scoring rules.

## Artifacts

| Artifact | Path | What it is |
| --- | --- | --- |
| Model registry | `backtester/lib/usd_layer1_backtester/model_registry.js` | The single list of Layer 1 models: key, identity, label, role (`control`/`challenger`/`fixture`), kind, version, source, score field and the model-owned input contract. The controller, the workflows, the ledger, the comparisons and the map read this list. |
| Build manifest | `automation/n8n/usd-l1-cloud-workflows.manifest.json` | Schema `usd-l1-cloud-workflows-v2`; pins every bundled source file by sha256, the source-set hash (`bundle_sha256`), the bundle byte size, the registry document with its fingerprint, and every child workflow id. |
| Runtime bundle | `automation/n8n/usd-l1-cloud-runtime.js` | Deterministic concatenation of the controller, contracts, registry, fixture, both challengers, `lib/usd_l1_votes.js` and the session engine interface. No host filesystem, no `process`, no network client. |
| Child (per registered Cloud model) | `automation/n8n/usd-l1-<model>.cloud.workflow.json` | One model per child, pinned by the wrapper; `challenger`, `challenger_v1` and `fixture_constant` today. Triggered only by `executeWorkflow`. |
| Parent | `automation/n8n/usd-l1-paired-controller.cloud.workflow.json` | Manual trigger plus header-authenticated webhook; one bind/run pair per registered Cloud model, chained in registry order; then the combine node and a Respond node that returns the whole batch. No schedule, no provider node, no Supabase node. |
| Templates | `automation/n8n/templates/` | `usd-l1-parent-config.js`, `usd-l1-parent-select.js`, `usd-l1-parent-bind.js`, `usd-l1-child-wrapper.js`, `usd-l1-parent-combine.js`, `usd-l1-cloud-runtime.tmpl`. The builder owns the workflow JSON; the templates own the node code. |
| Builders | `scripts/build_usd_l1_n8n_cloud_workflows.js`, `scripts/build_usd_l1_n8n_evidence.js`, `scripts/build_usd_l1_model_comparison.js` | Regenerate the workflows and bundle from the registry, assemble the evidence from captured artifacts only, and build the aggregate model comparison. None of them calls n8n. |
| Evidence | `data/usd-layer1-backtester/n8n-execution-evidence-v1.json` | What ran, where, what it returned, the selected identities, the per-morning execution index and the four separate claims. |
| Raw transcripts | `data/usd-layer1-backtester/n8n/execution-*.json`, `batch-*.json`, `sweep-*.json` | The stored responses the evidence and the ledger are assembled from; every ledger row names the file that contains its parent execution. |
| Map | `lib/backtesting_n8n_map.js`, `backtesting.html#n8nmap` | Model-swap map plus a 3D execution map (one node per recorded morning and per model call) rendered from the evidence file. |
| Run ledger module | `lib/backtesting_n8n_run_ledger.js` | Key `validation_mode\|date` (+ a configuration suffix when a different experiment shares the morning), independent re-verification, separated claims, idempotent merge, restart plan, retained attempts. |
| Run ledger | `data/usd-layer1-backtester/n8n/run-ledger-v1.json` | Schema `usd-l1-n8n-run-ledger-v2`: 729 records over 726 unique mornings, 43 runs, 43 retained attempts, every row carrying its configuration fingerprint, verification and execution links. |
| Ledger CLI | `scripts/persist_usd_l1_n8n_runs.js` (`npm run persist:usd-l1-n8n`, `npm run status:usd-l1-n8n`) | Ingests captures, verifies them, appends only unseen configurations; `--check` proves the ledger is the merge of the committed captures; `--compact` and `--link-evidence` keep it reviewable. |
| Sweep runner | `scripts/run_usd_l1_n8n_sweep.js` | Plans from the ledger, posts bounded batches, persists each response atomically under a lock, retains failed and partial attempts, and restores the webhook credential from the encrypted local store. |


`backtester/lib/usd_layer1_backtester/current_model.js` is listed in the manifest as a stub and is
deliberately **not** bundled: the production-control adapter's replay core reads local files and Supabase
helpers. The local controller still runs that adapter; the Cloud pair does not.

## The swap

Both children receive the same payload (date, dataset row, validation mode) and return a decision. Each
child embeds the bundle and pins exactly one model, and refuses a request that names the other model. The
parent selects a child by workflow id, so a model version is swapped by pointing the parent at the other
child (or at a new child built from a new model version); the morning, the dataset, the validation mode
and the scoring rules stay identical. Nothing in the parent branches on model behaviour.

H1 (`USD-L1-25F-H1-v0.1.0`) is not one of these children and has no workflow here. It is a separate,
unscored identity and is never substituted for a challenger; the map draws it as `not_invoked`.

## Deployment state on 2026-12-08

The instance had been running an older hand-built copy of the controller (`d55ab212…`, last written 2026-12-03)
because the controller reached `node:fs`, `node:path` and `__dirname` while it loaded, so nothing in this checkout
could be regenerated into a Code node that loads there. The controller now resolves those only when a candidate claim
is made, and the instance carries the checked-in build:

| Item | Value |
| --- | --- |
| Bundle | `usd-l1-cloud-runtime-v3`, sha256 `e858d15dece849e2e7a91a65782f4a91230d3718d9b0fd252c3ec8e5beeb731a`, 193,875 bytes |
| Uploaded through | `node scripts/verify_usd_l1_test_selection.js --upload` (PUT the three children and the parent; activated the parent for the bounded calls, deactivated it afterwards) |
| Parent | `89uk5JnPbWPL5lGD`, `active: false` |
| Children | `giGJKNQw5WLh1xbX`, `42sxXHScRvE3qSTX`, `kaWqy2iYIz8UzPRS` |
| Transcript | `data/usd-layer1-backtester/n8n/deployment-verification-20261208.json` |

Three controlled posts on one morning, `2024-01-10`, and nothing else:

| Parent | Children | Request | Result |
| --- | --- | --- | --- |
| 7721 | 7722, 7723 | `validation: receipted`, both challengers | `blocked`, `NO_CALL`, `results: null`, `receipted_incomplete` on both |
| 7725 | 7726, 7727 | `validation: structural`, both challengers | `allowed`, BULLISH, conviction 2, seven markets scored |
| 7729 | none | `claim: "candidate"` | refused at "Run configuration": "this run may only make the proxy claim: the candidate's rule evidence is not available to the n8n Cloud runtime…" |

Each accepted record names the bundle it ran: `identity.code.bundle_sha256` is `e858d15d…` on both posts, and every
deployed Code node is byte-identical to the file in this checkout. The unselected fixture child is still invoked with
`skip: true` by the chained bind nodes - that is the design that keeps every branch reachable - so executions 7724 and
7728 are skip-only records, not decisions.

A candidate claim is refused in three places, in this order: the parent's "Run configuration" node before a child is
asked (what execution 7729 is), the bundle's `evaluateOne` when a claim reaches a child directly, and `scoringGate`
itself, which turns an unreachable rule-evidence reader into `ScoringRefused` naming the register and
`lib/layer1_backtesting/scoring_eligibility` instead of surfacing a bundler fault or returning a proxy number.

## What actually ran on 2026-11-19

Instance `https://silver17.app.n8n.cloud`, project `ISQG9XU7TGTT6Fcu`. Parent workflow
`USD Layer 1 - paired controller (Cloud)` is `89uk5JnPbWPL5lGD`; children are `giGJKNQw5WLh1xbX`
(v0) and `42sxXHScRvE3qSTX` (v1). The parent is manual/webhook only and its webhook was deactivated
after the evidence was captured; both children are active but can only be started by `executeWorkflow`.

| Recorded morning | Validation | Parent | v0 child | v1 child | Result |
| --- | --- | --- | --- | --- | --- |
| `2024-01-10` | structural | 5471 success | 5472 `allowed`, BULLISH, conviction 2 | 5473 `allowed`, BULLISH, conviction 2 | both call |
| `2024-01-10` | receipted | 5474 success | 5475 `blocked`, BULLISH, conviction 2 | 5476 `blocked`, BULLISH, conviction 2 | receipted gate refuses on date-only prints |
| `2024-01-06` | structural | 5477 success | 5478 `blocked`, NO_CALL | 5479 `blocked`, NO_CALL | date absent from the panel |
| `2024-01-02` | structural | 5480 success | 5481 `abstained`, NO_CALL | 5482 `abstained`, NO_CALL | declared inputs missing |

Every parent execution returned `success`, and every child answer carries its own workflow id, execution
id, identity, `model_version`, direction and conviction. Both children returned the same validation
verdicts on all four mornings: the gate is shared, the decision is not.

## Batch runs, restart recovery and the ledger (2026-11-20)

The same parent now accepts `dates` (up to 40 mornings) as well as `date`. Selection emits one item per
morning, both `executeWorkflow` branches run once per item, a Merge node waits for both children, and the
combiner returns one paired record per morning. A missing child answer is emitted as
`usd-l1-n8n-technical-failure-v1` so the ledger rejects it loudly instead of storing a guessed call.

| Parent execution | Dates | Validation | Records | Result |
| --- | --- | --- | --- | --- |
| 5505 | 2024-01-02, 01-03, 01-04 | structural | 3 | all abstained |
| 5512 | 2024-01-02 … 01-09 | structural | 6 | 1 allowed, 5 abstained; the 3 mornings from 5505 were already held |
| 5525 | 2024-01-10, 01-11 | receipted | 2 | blocked, `receipted_incomplete` |
| 5530 | 2024-01-06 | structural | 1 | blocked, `not_in_dataset` |
| 5534 | 2024-13-01 | structural | 0 | refused at "Run configuration": `date is not a real calendar day` |

The ledger is the durable result of those runs:

- key: `validation_mode|date`, so a receipted refusal never overwrites the structural call for the same
  morning and a second run can never add a duplicate;
- before a row is saved it is re-verified: the dataset join, a local replay of the same model through
  `backtest_controller.runBacktest`, the four-market outcome arithmetic recomputed from the stored call and
  the panel, the two distinct child execution ids, the recorded gate, and the `same_direction` comparison;
- a failed check keeps the row with `verified: false`; it never silently drops it;
- run history records `added_keys` and `duplicate_keys`, so a restart is visible as an attempt with zero
  new rows.

Measured on 2026-11-20: 9 rows, 9 verified, 0 failed checks, 4 runs, 3 duplicate results prevented when the
restart ran over the three mornings already held. Re-ingesting the restart capture again added 0 rows and
left the ledger byte-identical (`--check` → `ledger reproduces`, 12 duplicates skipped). Impossible dates are
refused before the panel is fetched, so no paired record exists for them.

The webhook still answers with the first paired record; the whole batch is read from the stored execution
data (`GET /executions/<id>?includeData=true`), which is also what the captures above are extracted from.

## Configurable models, executed test modules and platform evidence (2026-11-21)

The model set is registry-driven and the test-module selection is executed, not annotated:

- `model_registry.js` owns the model list; the Cloud children, the parent, the ledger, the comparisons and
  the map all read it. Bundle `usd-l1-cloud-runtime-v3` adds `lib/layer1_backtesting/test_modules.js`.
- The parent forwards `tests` into each child. The controller scores only the markets the selected modules
  consume and records every selected module as `scored`, `no_outcome`, `blocked_on_history` or `not_run`.
  `identity.test_configuration` carries the executed modules, the scored markets and the simulations.
- Remote proof on one morning, 2026-11-21: executions `7138`/`7140` with `tests: ["four_markets"]` returned
  EURUSD, XAUUSD, BTCUSD and NAS100; executions `7142`/`7144` with tests 3 and 4 returned no market result
  and recorded both modules as `blocked_on_history`. The transcript is
  `data/usd-layer1-backtester/n8n/test-selection-verification-20261121.json`. The parent was activated for
  those two calls and deactivated afterwards.
- Four platform artefacts are built from committed inputs only: `spec-check-v1.json` (independent
  specification checks), `input-retrieval-v1.json` (declared sources, clocks, receipts and reconstruction
  digests), `coverage-v1.json` (per model, mode and configuration) and `morning-traces-v1.json` (one morning
  from source to outcome). `npm run check:usd-l1-platform` reproduces all four without writing.
- The webhook credential was checked for exposure: no ref, object or unreachable blob carries the value, so
  no rotation was required. See `docs/research/usd-session/v1/CREDENTIAL_EXPOSURE_CHECK_20261121.md`.

## What this proves, and what it does not

Proves:

- The controller library runs unmodified in an n8n Cloud Code node: the generated bundle reproduced the
  Node controller for both challengers over all 725 stored mornings, 1,450 decisions, 0 mismatches.
- The local controller parity stands at 2,175 of 2,175 decision matches and 8,700 of 8,700 result
  matches against `run-v1.json`.
- Validation is a real gate in the Cloud path: a receipted request is refused, a missing date is refused,
  and missing declared inputs produce an abstention rather than a filled value.
- The model can be swapped without touching the morning, the dataset, the gate or the scoring.
- The checked-in workflow JSON is a deterministic build of the pinned sources: `npm run build:usd-l1-n8n`
  rewrites the same bytes and keeps the imported child ids and webhook credential already recorded in the
  manifest and parent file.

Does not prove:

- Any edge. The pooled structural accuracies (current 51.93% on 1,887 scored calls, challenger 49.74% on
  1,367) are gross replays of a frozen panel and are not edge claims.
- Receipted validity on history: 0 of 725 committed mornings carry a full before-cutoff timestamp for
  every consumed input, so the receipted gate refuses all of them. The 57 mornings with missing declared
  inputs are the only missing-input sample.
- Late-print rejection on history: no committed morning has a stamped print after the 05:00 cutoff, so a
  late-print refusal is untested and must never be inferred from these runs.
- A full n8n batch. The evidence covers four controlled dates; the 725-morning batch path is still the
  local controller (`npm run backtest:usd-l1-controller`).
- Any live-trading behaviour. No order, stop, size, feed or runtime table was read or written.

## Rebuild and re-verify

```
npm run build:usd-l1-n8n        # rewrite the Cloud workflows and the bundle from the manifest
npm run test:usd-l1-n8n         # Cloud bundle, child pinning, controller wiring, batch mode, evidence, map, ledger
npm run test:usd-l1-controller  # 17 controller tests, including parity
npm run check:usd-l1-controller:parity
npm run persist:usd-l1-n8n -- --capture <capture.json> --check   # ledger is the merge of its captures
npm run status:usd-l1-n8n -- --from 2024-01-02 --to 2024-01-09  # coverage and the restart plan
```

The runtime file is pinned with `-text` in `.gitattributes`, so a checkout hands back the published
90,011 bytes — 96 of them the CR of the runtime template's line endings in the publishing checkout — and
`bundle_bytes` in the manifest describes the same bytes the children run. The guard compares the bundle's
code canonically and accepts a pinned source hash in either line-ending form, so a Windows working tree
and an LF clone verify the same publication without either rewriting the other.

`scripts/build_usd_l1_n8n_evidence.js` reads only captured artifacts; it is the only script in this lane
that names the n8n instance, and it holds no credentials and makes no API call.

## Boundaries

- Publication state, measured 2026-11-19 after the merge: the map and the evidence file are live. PR #11
  (`80a50536`) merged to `main` as `719bc1b2`, and the published `backtesting.html` then answered 200 at
  75,024 bytes with four `n8nmap` references, its evidence file answered 200 at 62,511 bytes with sha256
  `17dd410c05e3822099143031e7197f675e96f2e859407be96ae681166ba0cf45` - byte-identical to this checkout.
  A headless read of the live page passed 18 of 18 checks: the map is the default view, 725/725, 0/725 and
  2,175/2,175 render, both model versions and all four recorded cases are selectable, the child detail links
  to executions 5472 and 5473 on `silver17.app.n8n.cloud`, the receipted case shows `receipted_incomplete`
  as blocked, and the page raised no error and no failed response. Before the merge the same page was
  58,292 bytes with no `n8nmap` and the evidence file returned 404, so the earlier "not published" reading
  was accurate when it was taken.
- Research only: no workflow is scheduled, no webhook is left authenticated for unattended use, and no
  node writes to Supabase or to a runtime table.
- The checked-in JSON is the source of truth for what the workflows contain; the instance copy is
  deployment state, not repository state.
- H1 stays a separate identity with its own evidence contract; a challenger answer is never reported as
  H1 and H1 is never reported as a challenger.

## The engine's controller-to-n8n seam (2026-12-10)

The engine now has the other end of this wire. `backtester/lib/layer1_engine/n8n_layer1_client.js` speaks the same
`POST /webhook/usd-l1-paired-controller` contract as `run_usd_l1_n8n_sweep.js` (header `X-USD-L1-Token`), opens and
closes the webhook, reads the parent/child execution timings, and refuses an answer whose model, version, date,
validation mode or panel is not the one it requested. `n8n_fixture_adapter.js` presents the deployed
`fixture_constant` child to `run_store`, and `backtester/scripts/run_engine_n8n_probe.js` is the only caller: `--fetch`
makes one bounded call, `--capture` replays it, `--claim candidate` proves the refusal.

The bounded call is parent execution **7834**, child **7837**, `2024-01-10`, `fixture_constant`, `claim: proxy`; the
panel URL is pinned to commit `4aa97638` and the answer carries `bundle_sha256 4488ec74…`. Binding it gives engine run
`42b2b22db84c9e10`, which records the deployed model/version, the child's `stoppedAt` as the decision instant, the
input join and both executions. The capture is
`data/usd-layer1-backtester/n8n/engine-controller-integration-20261210T155550Z.json`; the run is saved to a temporary
directory and is not published.

**Deployment state, kept separate from repository state.** Changing the shared test catalogue
(`lib/layer1_backtesting/test_modules.js`) required rebuilding the checked-in Cloud bundle; it is now
`7e9aec1c…`. The instance still runs `4488ec74…`, which is what the capture names. The probe reports both side by side
(`bundle_identity.deployed`, `.repository`, `.in_sync`) and does not imply that a rebuild is a deployment. A redeploy
is an explicit host action and has not been performed.

The dispatch route is unchanged: it still runs only committed fixture adapters, never the deployed pair. The probe is
the explicit, local exception; it needs an API key to activate the parent and deactivates it in a `finally`. Nothing
here publishes a record, places an order or widens the publication gate.

