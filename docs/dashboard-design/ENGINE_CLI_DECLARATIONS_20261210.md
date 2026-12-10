# 20 - Declarations, not scripts: one command line runs, saves, reopens, analyses and compares a Layer 1 run, and reads a saved record without re-running it

Written 2026-12-10 on branch `codex/challenger-input-consumer`, cut from `origin/main` at `54a44af0d`.

Scope: the engine's own seams only. No gatherer feed, workflow, source decision or collected dataset was touched, no
model rule was invented or approved, no dashboard page, card or status system was added, and nothing here is published as
evidence about any model. Every record this document describes is a labelled synthetic fixture.

## 1. What this proves

The two demonstrations taught the engine to reach a currency, and proved it by adding a script per currency: three
currencies would have been three scripts, and nothing refused a run that named a model, a dataset or a test selection the
asset never declared. This change replaces the script with a **declaration** and adds the two seams a reader needs on the
other side: one command line that runs, saves, reopens, analyses and compares, and an analysis that describes a saved
record without re-running it.

| Requirement | Where it is shown |
| --- | --- |
| a currency, its fixture model, its datasets and its test selections are declared once, and a run reads the declaration | `backtester/lib/layer1_engine/registry.js`; `layer1_engine_registry.test.js` test 1 |
| a declaration that is incomplete, mis-spelled or duplicated is refused when it is registered, naming the field | `registrationProblems`, `registerAsset`; test 5 refuses a duplicate key |
| a registration cannot relabel a dataset or a result: the dataset owns the asset and the backtest | test 5 registers a probe that claims the CHF mornings are USD and one that claims the USD mornings are a CHF backtest; both are refused at resolution, naming both sides |
| only a registered dataset is readable, and only a declared test selection runs | test 4: an unregistered path is `dataset_unregistered`, an undeclared module is `test_module_undeclared`, neither reaches the store |
| the committed records are what the declarations produce, field for field | test 3 rebuilds both records and compares them to the committed files: `e6fb57611ce722c0` (USD) and `eee618cd679843d9` (CHF) |
| no command line supplies a default asset | test 2: `--asset` absent is `asset_not_named` at stage `arguments`; there is no fallback anywhere in the seam |
| a saved run decomposes into counts a reader can check by hand, with nothing recomputed | `analysis.js`; `layer1_engine_analysis.test.js` test 1 (34 reconciliation facts per record) |
| the summary a run published is carried verbatim and cross-checked, never repaired | test 2: one edited decision produces four named mismatches, and the stored 88.89% is left alone |
| an abstention is not a miss, and an unknown value is not quietly a hit | test 3: an unrecognised outcome lands in its own counter, an unrecognised status is its own status |
| two runs are compared only when they answer the same question | test 4: a self-comparison is identical, a cross-asset comparison is refused with every reason listed |
| the daylight-saving dataset moves the UTC instant and holds the declared wall clock | test 5: 07:00Z before the March change, 06:00Z after it, 06:00Z before the October change, 07:00Z after it |
| the command line never exits zero on a refusal, and never calls a bad argument a refusal | test 6: exit 0 / 1 / 2, with `refused: true` only for the first two kinds |
| a run saved into a directory reopens and re-analyses from that directory by its run id | test 6: `--save --run-dir`, then `--open <run_id>`, then `--analyse <run_id>` |

```
npm run test:layer1-engine     # 11/11 (5 registry, 6 analysis)
npm run engine:l1 -- --list --adapters
```

## 2. What was added, and what was left alone

Added, and only this:

1. **The registry** (`backtester/lib/layer1_engine/registry.js`). `registerAsset` / `registrationProblems` /
   `resolveRun` / `resolveTests` / `publicRegistry`. Two fixture assets are declared: `usd-engine-demo` (USD,
   `usd-l1-engine-demo-synthetic`, four tests) and `chf-engine-demo` (CHF, `chf-l1-engine-demo-synthetic`, one test -
   `four_markets` - plus a `dst` dataset). Every dataset path is stored root-relative and forward-slashed, so a
   declaration and an identity agree byte for byte.
2. **The analysis** (`backtester/lib/layer1_engine/analysis.js`). `analyseRunRecord`, `analyseSavedRun`,
   `compareAnalyses`, `compareRuns`, `compareSavedRuns`, `reconcileCounts`. It reads a record; it never re-runs one.
3. **One command line** (`backtester/scripts/run_l1_engine.js`): `--list`, `--adapters`, `--asset`, `--dataset`,
   `--tests`, `--from`/`--to`, `--dates`, `--validation`, `--backtest`, `--abort-after`, `--repeat`, `--save`,
   `--run-dir`, `--open`, `--analyse`, `--compare`/`--against`, `--help`. One JSON document on stdout, nothing else.
4. **Two test files** and the npm scripts above. The CLI keeps its **own** parser rather than widening
   `run_usd_l1_engine_demo.js`'s, so the two existing demonstration command lines keep their exact argument behaviour.
5. **A committed-record check that runs on every test run.** The analysis tests fail if a record stops reconciling, so a
   change to the controller, a model or a dataset shows up as a described disagreement instead of a quietly different
   number.

Left alone: the controller, the store, both demonstration runners, both fixture models, every dataset, `model_registry.js`
and every published artefact. The new files are additive; nothing imports them from the live or Cloud paths.

## 3. How a run is asked for

```
node backtester/scripts/run_l1_engine.js --list                     # declarations, no adapter loaded
node backtester/scripts/run_l1_engine.js --list --adapters          # the same, with each adapter's own id and inputs
node backtester/scripts/run_l1_engine.js --asset usd-engine-demo --repeat          # run, twice, in one document
node backtester/scripts/run_l1_engine.js --asset chf-engine-demo --dataset dst     # the daylight-saving fixture
node backtester/scripts/run_l1_engine.js --asset usd-engine-demo --validation receipted   # the receipted gate, not the run
node backtester/scripts/run_l1_engine.js --open <id|path>                          # reopen, per-day explanation
node backtester/scripts/run_l1_engine.js --analyse <id|path>                       # describe a saved record
node backtester/scripts/run_l1_engine.js --compare <a> --against <b>               # two records, same question only
```

`--save` with no argument writes `backtester/fixtures/engine-demo/runs/<run_id>.json`, `--save <path>` writes exactly that
path, and `--save --run-dir <dir>` writes `<dir>/<run_id>.json` and reports it as `saved`, so `--open <run_id> --run-dir
<dir>` finds it again. `--from`, `--to`, `--dates`, `--tests`, `--backtest`, `--abort-after` narrow the question and are
all recorded in the run's identity, which is why a narrowed run is a different `run_id` and is refused against an
unnarrowed one, and a bare `--validation` is refused (`unknown validation mode true`) rather than assumed to be the
stricter of the two.

Exit codes are the seam's honesty contract: **0** for a document that was produced (including a `--list`, a `--help` and an
identical `--compare`), **1** for a refusal of the data or of the pairing (`refused: true`, `kind` naming
`RegistryRefused` / `RunRefused` / `AnalysisRefused`, `stage` naming where it stopped), and **2** for a question the
command line did not understand (`refused: false`, a plain `Error`). A refusal never reaches the store; nothing is opened,
nothing is run, nothing is written.

## 4. The refusal ladder

| Asked for | Refused as | Stage | Because |
| --- | --- | --- | --- |
| no `--asset` (with anything else) | `asset_not_named` | `arguments` | there is no default asset, anywhere |
| an unregistered key | `asset_unknown` | `resolution` | the key names nothing |
| a dataset the asset does not register | `dataset_unregistered` | `resolution` | only declared mornings are readable |
| a test module the asset does not declare | `test_module_undeclared` | `resolution` | the catalogue is not the permission |
| a test module nothing declares | `test_module_unknown` | `resolution` | the id is not in the committed catalogue |
| a registration that is incomplete, mis-cased or duplicated | `registration_refused` | `registration` | every problem is listed at once |
| a registration that would relabel a dataset or a result | `pairing_refused` | `resolution` | the dataset owns `asset` and `backtest.id` |
| a record that does not exist | `record_missing` | `open` | the store refuses before reading |
| a record of another backtest or asset | `record_foreign` | `open` | a reading never relabels a result |
| a record whose shape is not a run record | `record_invalid` | `open` | the analysis does not guess |
| two records that answer different questions | `runs_not_comparable` | `compare` | every difference is listed, five in the fixture case |
| an unparseable option | `error` (exit 2) | `arguments` | the command line did not understand the question |

## 5. What the analysis says, and what it refuses to say

One document per record, and every key is a fact about the file: `schema_version`, `run_id`, `state`,
`decisions_complete`, `identity`-carrying `provenance` (dataset path, digest, session contract, and the reopen verdict),
`sessions` (`planned`, `recorded`, `stored`, `dates`), `days[]` (`date`, `status`, `direction`, `conviction`,
`raw_score`, `markets_scored`, per-market `markets`, `cutoff_at_utc`, `contract_cutoff_at_utc`, `receipted_complete`,
`warning_codes`, `reason`, `missing_inputs`, `blocked_codes`, `module_states`), `statuses`, `markets` (counters per market,
including `no_call`), `pooled` (the same counters pooled), `participation`, `validation`, `abstentions`
(`missing_inputs` by key and count, and `by_reason`), `blocks`, `tests` (`declared` and `defaulted`, each module's
`ordinal`, its per-morning `states` counter, the markets it scored, its `reasons`, plus `scored_markets`, `simulations`,
`market_matrix` and `unrecorded`), `reconciliation`, `unrecognised_results`, `stored_summary`, `notes`.

Three rules hold it together, and each has a test:

- **Nothing is recomputed.** Every counter is a count of what the file carries. `participation.stored` is the run's own
  figure, and the document says it is not recomputed here.
- **The published summary is carried verbatim and cross-checked.** `reconciliation` compares the decomposed counts with
  the stored summary over 34 named facts and reports `matches` or names each mismatch (`scope`, `field`, `derived`,
  `stored`). Editing one decision produces four mismatches and leaves the stored 88.89% untouched - the analysis does not
  decide which side is right.
- **An abstention is not a miss, and an unrecognised value is not quietly a hit.** A blocked morning contributes no market
  counter; a `NO_CALL` morning contributes `no_call`; an outcome the engine never declared gets its own counter, and a
  status it never declared gets its own status.

`compareRuns` adds `schema_version`, `comparable`, `not_a_benchmark`, `identical`, `basis` (the dates both runs read), the
two run summaries, `per_market[]` deltas, `per_day[]` changes and a pooled delta, plus two determinism notes. It is not a
benchmark and says so in the document: two runs of one fixture are a check that the engine is deterministic, not a
statement that one selection is better than another.

## 6. The daylight-saving boundary, in the record

The `dst` dataset declares `08:00 Europe/Zurich` for every session, and the analysis reports the instant each morning
actually used:

| Session | Offset | `cutoff_at_utc` |
| --- | --- | --- |
| 2026-03-26, 2026-03-27 | CET (+01:00) | `07:00Z` |
| 2026-03-30, 2026-03-31 | CEST (+02:00) | `06:00Z` |
| 2026-10-22, 2026-10-23 | CEST (+02:00) | `06:00Z` |
| 2026-10-26, 2026-10-27 | CET (+01:00) | `07:00Z` |

`contract_cutoff_at_utc` equals `cutoff_at_utc` on every one of the eight, so the validator and the declaration agree rather
than one of them being adjusted. The window stays the declared 24 nominal hours and one local day.

What this table does **not** claim: both EU changes fall on a weekend, so no pair of consecutive sessions in this fixture is
23 or 25 hours apart. The fixture demonstrates that a declared wall clock keeps its meaning while its UTC instant moves; it
does not exercise a 23-hour or 25-hour trading-day interval, and no committed record does.

## 7. Adding a currency, as a checklist

A currency costs one declaration and nothing else - no runner, no copied scoring, no edit to the controller:

| Piece | What it has to be |
| --- | --- |
| the model | a pure `evaluate({ values })` returning direction, conviction and the inputs it read - no I/O, no clock, no store. Registered beside the declaration, **not** in `model_registry.js`, so no published selection can name it and no artefact that iterates that registry can pick it up |
| `key` | a lowercase registry key (`usd-engine-demo`, `chf-engine-demo`); one key names one asset, so a second registration under an existing key is refused rather than shadowing it |
| `asset`, `backtest`, `kind`, `label` | the asset in upper case, the backtest id the dataset itself declares, `research` or `fixture`, and a label a reader can read |
| `adapter`, `adapter_source` | a loader function (a listing never executes a model) and the repo-relative source path, which is what the listing prints |
| `datasets[]`, `default_dataset` | at least one `{ key, path, label }`, root-relative and forward-slashed, and which key is the default. Only these paths are ever opened |
| `tests[]` | the committed modules this asset may ask for. The catalogue is `dxy_direction_broker_cfd`, `four_markets`, `l2l_full_5r`, `l2l_half_3r`; declaring fewer is allowed and asking for one more is refused |
| the dataset | declares its own `asset`, `session_contract`, `market_matrix` and `labels`. Omitting the matrix or the contract is a refusal, never a silent fall back to the USD markets or the London 05:00 cutoff |

Then `npm run test:layer1-engine` and one `--list --adapters`. If the new asset's record is meant to be committed, the
reproduction test is the acceptance: the same declaration must rebuild the same bytes, not merely the same counts.

## 8. Acceptance, as the repository records it

| Item | State here | Evidence |
| --- | --- | --- |
| L2L 5R (`l2l_full_5r`) | declared for USD, **blocked on history** on all eight mornings of that fixture - and **executed** wherever a dataset declares a tape (section 10) | `tests.modules[].states.blocked_on_history: 8` in the USD analysis, with the reason it is blocked; `decision.tests.trade_paths` carries the walked paths when a dataset declares levels, setups and candles |
| 0.5L2L 3R (`l2l_half_3r`) | declared for USD, **blocked on history** the same way, and executed on the same declared-tape fixture with its own geometry | as above; `layer1_engine_trade_paths.test.js` checks both rules' entries, exits and R against hand arithmetic |
| daylight saving | the declared wall clock holds while the UTC instant moves across both 2026 EU changes | section 6; `layer1_engine_analysis.test.js` test 5 |
| directional vs baseline | the analysis reports counts against the run's own stored summary and refuses to call any of it a baseline; a comparison across two questions is refused | `reconciliation`; `not_a_benchmark`; test 4 |
| refusal without approved evidence | every fixture is `synthetic: true`, `published: false`, absent from `model_registry.js`, and no seam here can publish | `publicRegistry.published_selection: false` and its note; the registry's own header |

## 9. What this refuses to be

- Not a published selection list. `model_registry.js` is still the only registry a published selection, the Cloud bundle,
  the run ledger or a comparison artefact iterates, and `publicRegistry()` says `published_selection: false` in its own
  output.
- Not a benchmark, a score or a verdict. `analyseRunRecord` describes one saved file and `compareRuns` compares two runs of
  the same question; neither turns a count into an accuracy claim about any model.
- Not a repair tool. If a record and its summary disagree, the analysis names the disagreement over 34 named facts and

## 11. The page's engine panel, and the server behind it

`backtest-engine-v2.html` used to be a *status viewer*: it drew the evidence path from published artefacts and its
buttons only zoomed. It now also carries the engine itself, in a panel above the drawing, and the two halves are
deliberately different proofs:

- the drawing is evidence *about* the engine, read from the twelve artefacts;
- the panel *is* the engine: its controls call `scripts/serve_engine_control_room.js`, which calls exactly the
  functions this guide's command line calls.

**Starting it**

```
npm run preview:engine          # node scripts/serve_engine_control_room.js 4174
# then open http://127.0.0.1:4174/backtest-engine-v2.html
```

Served any other way - GitHub Pages, a downloaded file, a plain static server - there is no `/api/engine`, and the
panel says so in as many words, disables every control and names this command. It never pretends to have run
anything, which is why the published page remains safe to read.

**The endpoints, and the function each one calls**

| Control | Request | Calls |
| --- | --- | --- |
| (page load) | `GET /api/engine/registry` | `registry.publicRegistry({ resolveAdapters: true })` |
| Start run | `POST /api/engine/runs` `{asset, dataset, tests, validation, cancel_after, run_dir}` | `registry.resolveRun` then `store.executeRun` (in the next tick, so progress can be watched) |
| (polling) | `GET /api/engine/runs/<session>` | the session's own event log - one event per morning, as the store emitted it |
| Cancel | `POST /api/engine/runs/<session>/cancel` | the run's `AbortSignal`; `cancel_after` does the same thing deterministically |
| Save | `POST /api/engine/runs/<session>/save` | `store.saveRunRecord` |
| Reopen | `GET /api/engine/runs/<session>/open` | `store.openRunRecord` (recomputes the identity from the file) |
| Analyse | `GET /api/engine/runs/<session>/analyse` | `analysis.analyseRunRecord`, with `provenance.reopened` attached |

**Four things the panel will not do**

- It cannot invent a declaration: the asset, the dataset and the test list come from the registry, and a request
  naming an unregistered one is refused with the registry's own code.
- It cannot silently default a run: starting with no test module selected is refused with a sentence, not run as
  "all of them".
- It cannot show a success for a refusal: a refusal's `code`, `stage` and first reason are printed where the result
  would be.
- It cannot replace a stored record in another state: the save that would do it is refused with
  `record_would_be_overwritten`, and the page prints that code.

**The tests that hold it**

`backtester/tests/backtest_engine_v2.run.browser.test.js` (Chromium) starts the server on a free port with a
temporary run directory and drives the page through selection -> dataset -> test selection -> start -> progress ->
save -> reopen -> analysis, then through a cancellation into the save refusal, then asserts the static-copy state.
It compares the page's run id with `run_l1_engine.js`'s for the same declaration, so a page that ever stopped
calling the engine would fail it.

**Account state, which the panel also shows**

A run's period account is reported per module (`closing_equity:<module>`) and survives save/reopen. It is one
balance per selected module, carried from the run's first morning to its last, converted into the account's
currency at the rate the dataset declares, and refused (not zeroed, not 1:1) when that declaration is missing. See
`ENGINE_ACCEPTANCE_20261210.md` §A1-A8.

**The published page, which has no server behind it**

GitHub Pages serves this repository's `main` and runs no Node, so `/api/engine` does not exist there and the panel
above disables its controls and says so. What the published page *can* do is read what an authenticated execution
left behind, so a second route exists beside the panel:

```
# an authenticated dispatch, from the GitHub UI or from a terminal
gh workflow run engine-run.yml -f asset=usd-tape-demo -f tests="asset default"

# or locally, which is the same job's own body
node scripts/publish_engine_run.js --asset usd-tape-demo
node scripts/publish_engine_run.js --asset usd-tape-demo --check
```

- `.github/workflows/engine-run.yml` is the execution route: `workflow_dispatch` only, `contents: write`, Node 22,
  six inputs (asset, dataset, tests, validation, `abort_after`, publish), no secret, and `[skip ci]` on the commit it
  makes. GitHub requires write access before the job starts, which is the whole authorisation story.
- `scripts/publish_engine_run.js` runs the engine's own command line - `--run-dir <tmp> --save`, then `--open`, then
  `--analyse` - and writes `<run_id>/record.json`, `<run_id>/reopen.json`, `<run_id>/analysis.json` and one entry in
  `data/usd-layer1-backtester/engine-runs/index.json`. It adds no engine logic: it decides where the documents go,
  what the index entry says, that no machine path survives into a published file, and whether the record may be
  published at all.
- `--check` recomputes the declaration and compares it with what is committed, so a stale published run fails
  `tests/engine_publish.test.js` instead of being read as today's answer.
- **Eligibility is enforced before a document is written.** A record is published only when the engine labels the run
  and its dataset synthetic, the dataset is a committed fixture under `backtester/fixtures/`, the record withholds
  publication (`scoring.published === false`), it carries no candle series, and the output directory is the published
  one or a temporary one outside the checkout. A refusal prints `code: "publication_refused"` with every reason in `problems[]` and exits
  `2`. `--record <saved.json> [--out <dir>] [--check]` runs the same gate over a record that already exists, so a
  locally saved run can be published - or refused - without a dispatch.
- The page's *Published runs* block reads that index and links each run's three documents. It recomputes nothing and
  states no number of its own.

The boundary this route does not cross: the deployed n8n pair computes the direction, the conviction and each
module's state, and **not** the trade simulation, the conversion or the carry - those run in Node under
`run_store.executeRun`. `scripts/verify_usd_l1_changed_paths.js` establishes that in three legs (local, the deployed
bundle's own source, and one live call), and `ENGINE_ACCEPTANCE_20261210.md` §L is its record.

  leaves both sides where it found them.
- Not wired into live anything. Nothing in the live Layer 1 path, the gatherer, a workflow or a dashboard page imports
  these files, and no committed record is read back into a decision.

## 10. Adding a tape asset, or a test module, without editing the controller

Added 2026-12-10, after the pass that made both frozen path rules execute. Two additions are deliberately plumbed the
same way the currencies are: by declaration.

**(a) An asset whose dataset carries a level ladder and a tape**

1. Add the dataset under `backtester/fixtures/engine-demo/` with, on each session: `date`, `cutoff_at_utc`,
   `saved_inputs`, `input_meta`, `outcomes`, and a `trade_paths` block of
   `{ markets: [...], <MARKET>: { levels: [...], setups: [{ entry, stop }], candles: [...] } }`.
   Bars stamped at or after the following cutoff are counted and dropped, so a session's tape can be the whole file's
   tape and still be cut correctly.
2. Declare its own `backtest.id` and list the fixture model in `models.selection`.
3. If the model is new, add a fixture adapter beside it (see `backtester/lib/layer1_engine/tape_demo_model.js`) with
   `fixtures: true`, a `dataset_contract` naming the same `backtest.id`, and an `input_contract` that states plainly
   whether the tape is or is not an input to the call. It is not: levels and tape are read *after* the call.
4. Register it in `registry.js` with `tests` and `default_tests`. Anything in `tests` is selectable; only `default_tests`
   is what an unnamed run reports, so a probe module never enters a defaulted record.
5. Run `--asset <key> --run`, then `--save`, `--open`, `--analyse`, and add the reproduction to the registry test.
   Nothing in `backtest_controller.js` needs to change: it reads `trade_paths`, calls
   `layer1_engine/trade_path_run.js`, and records `decision.tests.trade_paths` only when a tape is declared.

**(b) A new test module**

1. Add it to `test_modules.EXTENSIONS`, not to `MODULES`. `MODULES` is the agreed four and its order is part of every
   defaulted run's identity, so a fifth entry there would change the id of both committed records.
2. Give it `per_record` and, if it walks a tape, `simulation` naming a **frozen** rule from `l2l_simulation.RULES`. Do
   not add a rule to prove extensibility: reuse one and check its paths against the module it reuses.
3. Declare it in an asset's `tests` (not `default_tests`) so it can be selected and is never defaulted.
4. Prove it end to end - register, select, execute, save, reopen, analyse - as
   `layer1_engine_trade_paths.test.js` does for `extension_probe_half_3r`.

**Two behaviours this pass added to the seam**

- `--save` refuses to replace a stored record in a different state (`record_would_be_overwritten`, stage `save`): a
  cancelled run and its completed twin share one `run_id`, so the second save would otherwise destroy the first.
- A refusal's structured `detail` is now printed by the command line, so a caller can act on which two states collided
  instead of parsing the sentence.
