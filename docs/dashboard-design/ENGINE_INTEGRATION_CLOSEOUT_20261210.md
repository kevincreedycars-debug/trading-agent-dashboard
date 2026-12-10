# The engine's integration and strategy close-out (2026-12-10)

This is the bounded close-out the engine lane owed after the acceptance table. It reports five things and no more:
what was connected to n8n and proved, where the published visual journey now stands, what the documented strategy's
acceptance fixture proves, what remains a user/research decision, and which data deliveries still have to arrive and
where they are received.

The synthetic publication lane is unchanged and is not re-verified here. Nothing in this pass publishes a run, places
an order, changes a live lane or weakens the publication gate: every new record is a research record saved into a
temporary directory, and every new fixture is labelled synthetic.

## 1. Controller to n8n: the supported connection, and one real call

### The seam that was missing

The repository already had one supported webhook route - `scripts/run_usd_l1_n8n_sweep.js` posts to
`POST /webhook/usd-l1-paired-controller` with the `X-USD-L1-Token` header and reads paired records - but the engine
could only run fixture adapters. The new seam is the other end of that wire:

| Piece | Path | What it does |
| --- | --- | --- |
| Transport | `backtester/lib/layer1_engine/n8n_layer1_client.js` | Builds the documented request, opens and closes the webhook, reads parent/child execution timings, and refuses an answer whose model, version, date, validation mode or panel is not the one it asked for. |
| Adapter | `backtester/lib/layer1_engine/n8n_fixture_adapter.js` | Presents the deployed `fixture_constant` child to the engine as a transport adapter. The run's identity names the adapter; each call names the deployed model, its version, its bundle, the executions and the decision instant. |
| Probe | `backtester/scripts/run_engine_n8n_probe.js` | `--fetch` makes one bounded controlled call and writes the capture; `--capture` replays it; `--claim candidate` proves the refusal at both ends. |
| Fixture | `backtester/fixtures/engine-demo/n8n-fixture-dataset-v1.json` | One synthetic morning (`2024-01-10`) whose `vix_level` and cutoff are the committed panel row's, so the two sides describe the same morning. |
| Evidence | `data/usd-layer1-backtester/n8n/engine-controller-integration-20261210T155550Z.json` | The request, the paired response, the activation record and the execution timings. |

The call is genuinely the deployed workflow's, not a local stand-in. The probe activates the parent through the n8n
public API only when it has an API key, posts one bounded request, reads the parent and child executions, and
deactivates the parent in a `finally`. A failed request also deactivates; the test asserts that order and that the
webhook is closed afterwards.

### The call

| Fact | Value |
| --- | --- |
| Instance | `https://silver17.app.n8n.cloud` |
| Parent | `USD Layer 1 - paired controller (Cloud)`, workflow `89uk5JnPbWPL5lGD` |
| Parent execution | **7834** |
| Child | `USD Layer 1 - Fixture - constant USD bullish`, workflow `kaWqy2iYIz8UzPRS`, execution **7837** |
| Morning | `2024-01-10`, cutoff `2024-01-10T05:00:00.000Z` |
| Request | `models: ["fixture_constant"]`, `tests: ["four_markets"]`, `validation: structural`, `claim: proxy`, panel pinned to commit `4aa97638b5ceb498e8188f86d9878e4fcc958dd4` |
| Decision | `allowed`, BULLISH, conviction 1, raw score 1 |
| Decision instant | `2026-12-10T15:55:49.873Z` (the child execution's `stoppedAt`) |
| Deployed bundle | `4488ec7425f35d20de493e1f89ef4d8acb9ab7c8c4f1730a0f89d6b40ffd5662` |
| Input identity | digest `d323287e8e314089b41c4030f716a4cfbd8022f4daf68ab62ef2406736630113` over the panel URL, schema, run version, date, cutoff and declared/present/missing input counts |
| Activation | managed by the probe: `before: false`, `after: false` |
| Webhook | HTTP 200 |

### What the engine record preserves

The run binds three identities separately, because one string would lose one of them:

| Identity | Where it lives | Value in the replayed record |
| --- | --- | --- |
| Engine adapter | `identity.model` | `usd-l1-n8n-fixture-constant@n8n-contract-v2` |
| Deployed model | `decision.call.model` / `.version`, `identity.transport.deployed_model` | `usd-layer1-fixture-constant-v0`, child workflow `kaWqy2iYIz8UzPRS` |
| Execution | `decision.call.transport`, per morning | parent `7834`, child `7837`, child stopped-at `2026-12-10T15:55:49.873Z` |
| Input join | `decision.call.transport.input_identity`, `identity.dataset.digest` | the workflow's declared join above; the engine's own dataset digest covers its values |

Replaying the committed capture through the engine gives run **`42b2b22db84c9e10`**, `completed`, one decision, and a
reopen whose identity reproduces. The run is saved into a temporary run directory; it is not published and no
published artefact changed. The transport contract - not the execution ids - is bound into the run id, so two
executions of the same request are two facts a reader can open rather than two different runs.

### The candidate still refuses

`--claim candidate` is refused twice, and neither refusal reaches a webhook or creates an output directory:

1. the transport refuses locally with `claim_refused`, before activation, because the candidate's approved rule
   evidence is not part of the Cloud runtime;
2. the engine refuses with `run_refused` because the store records proxy measurements only.

That is the same refusal the deployed parent already makes (execution 7811 in the acceptance table), moved to the
earliest possible point rather than relaxed.

### Deployment state, stated rather than implied

The capture says what ran: the deployed child reports bundle `4488ec74…`. This pass also changed the shared test
catalogue (`lib/layer1_backtesting/test_modules.js`), so the checked-in Cloud bundle was rebuilt
(`npm run build:usd-l1-n8n`) and is now `7e9aec1c…`. **The instance has not been redeployed.** The probe reports both
values side by side (`bundle_identity.deployed`, `.repository`, `.in_sync`), and the run names the deployed one. A
redeploy is an explicit host action, not a side effect of this pass.

### Boundaries

This proves the controller can consume a deployed child's decision and preserve the identities above. It does not
prove any edge, any candidate rule, any live order, any Cloud batch or any live-lane behaviour. The model used is
`fixture_constant`, a registered fixture; the parent had to be activated for the call and was deactivated afterwards.

## 2. The published visual journey: what changed, and the hosting decision

### Status before this pass

The published page is a dispatch/results viewer. Its engine controls are disabled because GitHub Pages is static,
and the page says so. That is still true and is not reclassified here as an integrated control panel.

### What was connected

A handoff block now joins the published declaration to the two routes the repository already authorises, without
adding an execution endpoint:

| Piece | Path | What it does |
| --- | --- | --- |
| Journey document | `data/usd-layer1-backtester/engine-runs/journey.json` | Written from the registry by `scripts/build_engine_journey.js` (`--check` reproduces it): the registered assets, datasets, tests, the dispatch command template and the local route. |
| Page module | `backtester/assets/backtest-engine-v2-journey.js` | Populates asset/dataset/tests/validation from that document, states the exact `gh workflow run engine-run.yml ...` command, links to the local control room with the declaration in the query, and refreshes the published-run list after a dispatch. |
| Local page | `backtester/assets/backtest-engine-v2-run.js` | Reads `?asset=&dataset=&tests=&validation=` and preselects the form, so the handoff lands on the run the reader chose. |
| Dispatch | `.github/workflows/engine-run.yml` | `usd-documented-l2l` and the two documented test modules are now selectable; the workflow still runs only committed synthetic fixtures and publishes only what its gate admits. |

The journey is: choose a declaration on the published page -> copy the authenticated dispatch command or open the
local control room -> execute -> press "Refresh published runs" (or run again locally). It closes because the
dispatch commits the record, reopen and analysis, and the page reads them; the local route is the same engine code.

### The exact decision that prevents more, and the smallest implementation

The decision is the existing one, restated because it is what bounds the page: **there is no unsecured execution
endpoint on the public host.** GitHub Pages cannot hold a write token and the repository deliberately has one
authenticated execution authority (the `engine-run` dispatch) plus one interactive local server bound to
`127.0.0.1`. A start/cancel/progress bar on the public page would require either a new authenticated host or a token
in the browser; neither is acceptable, and the repository's own live-strategy record rejects exposing the PC's bridge
port.

The smallest implementation that closes the journey under that decision is the handoff above: a registry-derived
declaration list, the exact command, a local deep link that preselects the declaration, and a re-read of the
published register. That is what this pass built and what the browser tests hold. It is a connected journey, not a
remote control panel, and the difference is stated on the page.

## 3. The documented strategy: acceptance fixture, not the mechanics test

### The authoritative rule version

`lib/layer1_backtesting/l2l_reclaim.js`, version **`l2l-reclaim-backtest-v1`**, cites its sources in
`SOURCE_DOCUMENTS` and separates them into `ESTABLISHED` and `UNRESOLVED`. It is not `l2l_simulation.js`: that module
is the generic 5R/3R mechanics test, whose own header says its fill is a trade through the level.

| Established | Source |
| --- | --- |
| Three legs on closed M5 candles: held, left, reclaimed, in one session | STRATEGY_LIVE.md §41; LIVE_L2L_BLIND_RULESET.md §4; L2L_DEVIATION_AUDIT §1-§2 |
| A limit at the reclaimed line, placed after the arming close | STRATEGY_LIVE.md §40-§43; blind ruleset §5 |
| The next ladder line as target; the stop at reward/5 (reward/3 on the half grid) | STRATEGY_LIVE.md §40, §43; blind ruleset §5; SECOND_LANE_HALF_L2L.md §1 |
| 05:00-to-05:00 London session, shared by the legs | TRADE_MODEL_SOP.md §4.8 |
| A target touched before the limit fills cancels the entry | blind ruleset §7; STRATEGY_LIVE.md §49 |
| A wick, a close on the line, a first approach and a replayed bar establish nothing | the audit's table, §2 |

### The fixture, and the arithmetic the test computes independently

`backtester/fixtures/engine-demo/documented-l2l-dataset-v1.json`, asset `usd-documented-l2l`, runs two synthetic
mornings with a declared ladder, grid point, provenance and closed M5 tape. The expected prices in
`backtester/tests/layer1_engine_documented_l2l.test.js` are computed there from the ladder - not read from the
fixture and not taken from the module - and the outcome is walked by a second, separate function in the test.

| Morning | Call (fixture) | Trade direction | Legs (closed M5) | Entry | Target | Stop | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-03-30 | BEARISH USD | long EURUSD | held 04:05, left 04:10, reclaimed 04:15 | 1.10000 | 1.10421 (next marked line) | 1.099158 (`(1.10421-1.10000)/5`) | target at 04:30, +5R |
| 2026-03-31 | BULLISH USD | short EURUSD | held 04:05, left 04:10, reclaimed 04:15 | 1.10421 | 1.10000 (next marked line) | 1.105052 (`(1.10421-1.10000)/5`) | stop at 04:25, -1R |
| 2026-03-30, half grid | BEARISH USD | long EURUSD | same legs | 1.10000 | 1.102105 (next half line) | 1.099298 (`(1.102105-1.10000)/3`) | target, +3R |
| 2026-03-31, half grid | BULLISH USD | short EURUSD | same legs | 1.10421 | 1.102105 | 1.104912 | stop, -1R |

The stop is derived from the target, never from the excursion: the test asserts both that the risk equals
`reward / 5` and that it is not the excursion's own size. The ladder itself is uniform and reproduces from its
seeds: `[1.09579, 1.10000, 1.10421, 1.10842]` with seeds `1.10000`/`1.10421` and spacing `0.00421`.

### Arming and fill timing, proved rather than implied

- The limit exists only after the arming close: the scan starts at `armed_index + 1`.
- The 2026-03-31 arming candle (04:15) also trades through the entry (`high 1.10465 > 1.10421`). The fixture would
  fill a bar early if the scan included the arming bar; it fills at 04:20 instead, and the test asserts exactly that.
- A target touched before the fill cancels the entry; the rule reports it as `no_fill` with the cancel reason, never
  as a win or a loss.
- Bars outside `[cutoff, endpoint)` are dropped and counted; on 2026-03-30 one bar before the cutoff and one at the
  endpoint are counted, not read.

### The generic mechanics fixture keeps its own name

`l2l_full_5r` and `l2l_half_3r` remain the frozen mechanics tests. Their labels now say so, their module definition
carries `mechanics_only: true`, and the tape fixture's `backtest.note` and `labels.mechanics_only` state the 1.097 /
1.100 example explicitly: the multiple, not the ladder, sets that target. The fixture's identity-bearing
`backtest.label` was deliberately not changed, so the committed published run still reproduces byte for byte.

### What is not settled

`UNRESOLVED.one_active_setup_per_pair` is a real choice, not a coding gap: the backtest can score **every line
independently** (`per_line`, a distribution over lines) or **the single setup the live pair would have taken**
(`first_per_pair`, one active setup per instrument). Both are implemented, the test exercises both on a two-reclaim
tape, and the fixture declares `per_line`. No result may be published as the strategy's distribution until the owner
chooses; the unresolved text travels with every documented module row.

## 4. The data interfaces, and what can be reconstructed

### The exact fields

`backtester/lib/layer1_engine/evidence_interfaces.js` holds the three interfaces and validates a dataset against them.
The short form:

| Artefact | Required per bar / line / setup | Required provenance |
| --- | --- | --- |
| M5 tape | `time_utc` (bar **open**, ISO-8601 UTC), `open/high/low/close`; on a bid/ask tape also `bid_open/high/low/close` and `ask_open/high/low/close`; optional `tick_volume`, `spread_points` | `provider`, `symbol`, `timeframe: M5`, `clock: UTC`, `bar_open_convention: true`, `kind: mid|bid_ask`, `window.from_utc/to_utc`, `retrieved_at_utc`, `source` |
| Ladder | `price`, `role: seed|derived`, `kind`, `timeframe`, `marked_at_utc`, `available_at_utc`, `marked_by`, `spacing_price/points`, `anchor_high/low` | `instrument`, `source`, `artifact`, `marked_at_utc/available_at_utc`, `seed_high/seed_low`, `spacing_price/point`, `steps_above/steps_below` |
| Setup evidence | `line`, `side`, `legs.held/left/reclaimed_at_utc`, `armed_at_utc`, `fill_at_utc`, `exit_at_utc`, `entry/stop/target/risk/reward/r_multiple`, `outcome`, `r_gross`, `cancel` | `rule_version`, `tape_digest`, `ladder_digest`, `session` |

Two rules are enforced rather than left to a reader: a ladder whose `available_at_utc` is after the session cutoff is
refused (`a level read after the cutoff is not pre-setup evidence`), and a tape that claims `bid_ask` without the four
OHLC sides per direction is refused. Every documented path the engine walks now carries a setup evidence record with
the three leg instants and both digests, so a reopened run can be checked without re-deriving it.

### Can a pre-session ladder be reconstructed deterministically?

Partly, and the boundary is now measured rather than assumed:

- **The arithmetic is deterministic.** Each rung's price is `seed_high + step * spacing`, rounded to the instrument's
  digits. The test reproduces all four instruments' published rungs exactly from their seed pair, spacing and step
  numbers.
- **A step count is not enough.** `data/l2l-levels.json` carries removed rungs. EURUSD is missing steps
  `[-25, -23, -21, -19, -12]`, so rebuilding from "20 below, 10 above" produces different prices and the validator
  says so. XAUUSD carries a missing rung at step -21 as well.
- **The seed pair is not derivable.** It is the owner's hand marking on the H1 chart; the algorithm cannot choose it.
  The reconstruction function refuses without both seeds.

Therefore: a pre-setup ladder can be rebuilt without a stored snapshot **if** the seed pair and the step set (or the
published ladder itself) were archived at or before the session. If neither was archived, that session's ladder
cannot be reconstructed from candles or from today's marking, and must be archived prospectively. The acceptance
table's D2 question - "does every historical ladder require an archived snapshot?" - is answered **no**, but a
seed-pair + step-set archive is required, and the current file cannot stand in for a past session's ladder.

### The receiving handoffs

The tape and ladder requirements are recorded in the existing data-gatherer handoff rather than a new register:
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/22_ASTRA_SOURCE_HANDOFF_20261210.md` gains a
"Backtester tape and ladder" section that points at the interface module above and names the receiving fields. The
ladder's owner is the marking tool that already writes `data/l2l-levels.json`, not a purchased feed; the tape's owner
is the market-data route. No second collection lane is created.

## 5. What is left, stated as decisions and deliveries

### The one remaining user/research decision

**Arming scope.** Does the backtest score every line independently (a distribution over lines) or the single setup the
live pair would have taken (one active setup per instrument)? Both are implemented; the acceptance fixture declares
`per_line`; nothing published claims either as the strategy's distribution. This is the only strategy-semantics
choice this pass leaves open, and it is the same question the acceptance table's C1 raised as "one line or every
line".

Everything else C1 listed is now implementation work that has been done: the closed-M5 held/left/reclaimed sequence,
the arming instant, the fill timing, the next-line target, the reward/5 (or reward/3) stop, the session bound and the
cancel-before-fill rule.

### Remaining data deliveries, and where they are received

| Delivery | What must arrive | Receiving interface | Owner / route |
| --- | --- | --- | --- |
| D1 - M5 tape | One instrument, one session of closed M5 bars, mid or bid/ask, with the provenance block | `evidence_interfaces.validateTape`; `trade_paths[market].candles` + `trade_path_provenance[market].tape` | Market-data route; not a factor feed |
| D2 - level archive | The seed pair + step set (or the published ladder) per session, available before the cutoff | `evidence_interfaces.validateLadder`; `trade_paths[market].levels` + `.ladder` provenance | The marking tool that writes `data/l2l-levels.json` |
| D3 - DXY 42-session gap | The missing sessions in the DXY series | Existing panel builder (`run-v1.json`) | Data-gatherer; arithmetic, not a purchase |
| D4 - H.10 tail | The 43 captured weekdays imported into the series the run reads | Existing panel builder | Data-gatherer / importer |
| D6 - stamped prints | A before-cutoff stamp for every consumed input, for the `receipted` gate | `input_meta` / `validation.inputs` | Data-gatherer |

C2 (the candidate's approved rule) and C3 (the XAG/WTI/GBP distribution) remain owner/research decisions outside this
lane; neither blocks the documented-reclaim acceptance fixture, and neither is claimed as done.

## 6. Verification

| Command | Result |
| --- | --- |
| `node backtester/scripts/run_engine_n8n_probe.js --fetch` | one controlled call, HTTP 200, parent 7834 / child 7837, webhook closed; capture committed |
| `node backtester/scripts/run_engine_n8n_probe.js` | replay binds the capture; run `42b2b22db84c9e10`, completed, reopen reproduces; deployed bundle named |
| `node backtester/scripts/run_engine_n8n_probe.js --claim candidate` | refused at transport (`claim_refused`) and engine (`run_refused`); no output directory |
| `node --test backtester/tests/engine_n8n_integration.test.js` | 8/8 |
| `node --test backtester/tests/layer1_engine_documented_l2l.test.js` | 9/9 |
| `node --test backtester/tests/engine_evidence_interfaces.test.js` | 4/4 |
| `node --test backtester/tests/engine_journey_bridge.test.js` | 4/4 |
| `node --test backtester/tests/backtest_engine_v2.run.browser.test.js` | 4/4 |
| `node --test backtester/tests/backtest_engine_v2.browser.test.js` | 18/18 |
| `node --test tests/engine_publish.test.js` | 11/11 |
| `node --test tests/usd_l1_n8n_cloud_workflows.test.js` | 11/11 |
| `node scripts/build_engine_journey.js --check` | reproduces |

The synthetic publication lane's live read-back was accepted before this pass and is not repeated here. Nothing in
this pass dispatches the publisher.
