# The panel handoff: two pages, two models, and what the link may claim

2026-12-06 · handoff note · research only · nothing here collects, scores or republishes

## What was wrong, read from the pages

The diagram's required-inputs card offered **Open the Historical data panel** with an address that named the asset,
the backtest, the dataset and the period. It named no model, and the panel filled that gap with its own payload's
model. Traced on 2026-12-06 from `backtest-engine-v2.html` with `usd-25-factor-research` selected:

```
link        backtesting.html?asset=USD&backtest=usd-25-factor-research&dataset=dgs2-session-package-v1&period=…
panel model usd_l1_25f_h1   · tagged "this page's default"
panel rows  25 × .ds-check  ("VIX level and risk regime", …)
mismatch    0
way back    backtest-engine-v2.html?asset=USD&dataset=…&period=…   (the backtest was dropped)
```

So the destination was answering the challenger's link with **H1's checklist**: same period, same session count, a
different model and a different row vocabulary. Omitting the model from the link did not make the two pages agree; it
made the panel substitute its own model for the one in the link.

## Which registration supplies what

| Field | Authoritative source | Value for this selection |
| --- | --- | --- |
| Asset | `backtester/assets/backtest-engine-v2.manifest.json#build.assets[0]` | `USD` |
| Backtest | `…backtests[0].id` | `usd-25-factor-research` |
| Model and version | `…requirements.binding.model`, corroborated by `gatherer-status-v2.json#identity.executable_model` | `usd-layer1-challenger-v1` |
| Requirements and version | `…requirements` (v0.1.2, 25 chains, 62 requirements) drawn from `component-requirements.register.json` | 25 rows, `live.f1-vix-level` … `macro.release-surprise-at-first-print` |
| Dataset and version | `…requirements.binding.dataset` | `dgs2-session-package-v1` v3 |
| Period | `gatherer-status-v2.json#period` | 2024-12-01 .. 2026-11-30, 521 sessions |
| Checklist and progress on the diagram | the register above, evaluated by `required-inputs-checklist.js` | 25 rows, three columns, count from the register |
| Checklist and progress on the panel | `data/usd-layer1-backtester/backtesting-screen-v1.json#data_sources` | **H1's**: `usd_l1_25f_h1` (provisional, subject `UNRESOLVED`), 25 rows from `contract-v1.json#factors`, readings from the 17-series inventory, no dataset identity published |

**How a version is resolved, so the two pages cannot resolve it two ways.** Model, requirements and dataset versions are
read from **one registration** — `backtest-engine-v2.manifest.json#build.requirements` — and corroborated, never
replaced, by `gatherer-status-v2.json#identity` (the executable model) and `#period` (the window). Three rules follow:
a version is the one the registration names, not the highest one anything has stored; a card and a panel that read
different registrations are answering for different models and must say so rather than average their versions; and a
newer stored dataset changes the card only when the gatherer has republished the identity the status carries, because
until then the registration and the store disagree and the disagreement is the honest state. As at 2026-12-07 the
gatherer has sealed **version 6** over the full 521-session period, with a prepared value on every stored record, and the
published status still names **version 3** with six packages - the figures and their provenance are held in
`data/usd-layer1-inputs/gatherer-delivery-note-v1.json` rather than typed into any page, so the card keeps v3 and must
not be widened to v6 by a reader that noticed it.

The diagram and the panel read different artefacts because they answer for different models. There is no second
registry here: the panel is not a copy of the card, and the card is not a copy of the panel.

## What "progress" may say, and where it comes from

The card's three columns are read as a status by whoever opens the page, so the words in them are the gatherer's own,
not a vocabulary this note invents. Progress is published in the schema the gatherer already owns -
`usd-l1-data-progress-v1`, carried as `gatherer-status-v2.json#progress` and built by `data_sources.js#progress` -
beside `data-gatherer-session-status-v1` for one session's state and the register's own `status` values for research.
Nothing here renames a field:

| Read from | What it means |
| --- | --- |
| `state` - `building` · `blocked` · `available` | the dataset's state; `available` requires every required series READY over the whole period, so six packaged sessions of 521 is `building` |
| `need` / `have` | series and sessions required against those packaged, with `have.sessions_dataset_version` naming the version the packaged count belongs to |
| `missing.series[].access` - `present` · `open` · `licensed` · `absent` | whether the source can be reached at all: an access finding, and never an approval |
| `missing.series[].collection` - `partial` · `none` · `not_reported` | measured session coverage of that series, at the version the status names |
| `engine.connected` / `engine.consumed` | a recorded run of the selected model that selected this dataset version; a stored package, a deployed workflow and a development run are none of them |
| `session_status` - `input_completeness` · `input_verification` · `decision_status` · `label_availability` | one session's completeness, verification, call and label, at one dataset version |
| register `status` - `UNRESOLVED` · `CONDITIONAL` · `FIXED` | the research question itself: open, answered conditionally, or written into the register |

Two keys, and they are not the same key:

- **Research progress is keyed to the selected candidate and its requirements version** - `USD-L1-LONDON-PIT-CONDITIONAL`
  0.1.0 through `usd-layer1-challenger-v1`, register `v0.1.2` (62 requirements, 25 chains). It does not depend on the
  dataset version the engine currently consumes, and it is not evidence about data at all. A research row may be open
  while the engine reads version 3, and the register's 36 `UNRESOLVED` rows are the state of the research whatever the
  consumer read last; hiding that work until a newer dataset is consumed would misreport it in the direction that
  matters, by making an unfinished rule look settled.
- **Collection, verification and engine consumption are keyed to the exact dataset and component version, and say so
  beside the claim.** `have.sessions_dataset_version`, every `collection` figure, `session_status.latest` and
  `engine.connected` are statements about one version of one component. A version-6 figure carried into a version-3
  claim is the mismatch this note exists to prevent, and a figure with no version beside it is not a statement about
  anything.

So the card's three progress lines come from three different artefacts, and none is inferred from another:

| Line | Read from | Today |
| --- | --- | --- |
| Source research | the register's own `status` values, plus the dated brief | **In progress** - `X-06`, `X-07`, `X-11`, `TGT-03` `UNRESOLVED`, a design brief issued 2026-12-06, and no rule row `FIXED` (the register's 25 `FIXED` rows are data requirements, not these) |
| New dataset | `gatherer-delivery-note-v1.json` (`counts_as_engine_input: false`) and the status's `state` | **Delivered, awaiting engine acceptance** - version 6, `DGS2`, seal 521/521, one component of nine; the published status still says `building` at version 3 |
| Last validated engine input | `challenger-input-consumption-v1.json` and `have.sessions_dataset_version` | **Version 3** - six packages joined on identity, one component of nine, `scoring.allowed: false`, no morning ready |

Three rules follow. **Research is never rendered as collection, and collection never as research**: the register's
`UNRESOLVED` and a stored package are different facts, and a model rule must not be displayed as a data state nor a data
fact as a rule. **Collection, verification and consumption belong to one component at one version**: version 6's 521
prepared values are collected at version 6 for one of the vehicle's nine inputs, and `engine.connected` for none of them
until the republication lands and the consumer reads that same version. And **no column is filled from a delivery
note's own claims**: the note says what was delivered (`counts_as_engine_input: false`), the gatherer's status says what
is stored and how far collection has got, the register says what research has settled, and the consumer's record says
what the engine joined - each column names which of the four it read.

One thing the schema does not lend. `progress.model` names `usd_l1_25f_h1` (version `USD-L1-25F-H1-v0.1.0`, provisional,
subject `UNRESOLVED`): it is that model's block. The card takes the schema, the counters and their meanings, and not the
subject - relabelling H1's nine-series counts as the challenger's would be the same substitution the panel refuses in the
other direction.

## The rule now encoded, in both directions

- `backtester/assets/backtest-engine-v2.js#HANDOFF_KEYS` hands over all five values the panel compares - `asset`,
  `backtest`, `model`, `dataset`, `period` - from the card's foot and from the Historical data inspector alike. The
  model travels on purpose: naming `usd-layer1-challenger-v1` is what stops the panel answering with its own model.
- `backtesting.html#readArrival` compares five keys. A named `backtest` is refused outright, because this page
  registers no backtest and cannot confirm one; a `model` it does not publish is a mismatch. Either way
  `renderSelectionMismatch` withholds the checklist, the five answers and the diagnostics, and states the identity gap
  with both names and both sides of the table. Absent keys stay defaults (or stated absences) and never withhold.
- A link arriving at the diagram is still judged, never adopted (`arrivalProblem`), so a link written in the panel's
  vocabulary is stated beside the challenger rather than taken up as the selection.


## What the reader sees today

The card keeps its three columns - **What is missing · Next action · Who handles it** - with the technical detail
behind the card's own disclosure; the panel link's label no longer promises "required data and progress", because that
panel has none for this backtest. Following it lands on: *"This is an identity gap between two pages, not a missing
dataset. This page publishes no checklist for backtest usd-25-factor-research and model usd-layer1-challenger-v1: the
rows it does hold are usd_l1_25f_h1's, so they are withheld rather than relabelled as another model's requirements and
progress."* The way back carries all five values, and the diagram returns to the same backtest with its selection
intact, stating no problem.

## Still open, and whose it is

- **Designer workstream** (owns `backtesting.html`'s Historical data view): the panel can refuse this selection but
  cannot render it. A panel that answers for `usd-layer1-challenger-v1` has to read the same requirement set the card
  does - the register, the gatherer status and the declared inputs - and draw it as that model's. Until it exists,
  the identity statement above is the correct answer and the panel must not be widened to print H1's rows.
- **Gatherer workstream**: `V4_RECONCILIATION_REQUEST_20261206.md` now carries its own answer section (§9, 2026-12-07).
  Two of its three asks are closed by the gatherer's own records: the warm-up cause of the missing values is
  `DGS2_WARM_UP_COLLECTION_V6_20261206.md` (floor 2024-11-21, dataset **version 6**, 521 of 521 records carrying a
  computed change, versions 1 to 5 retained and reproducing), and version-3 retention is answered by
  `verify:dataset-identity-earlier` (`v3 6/6, v4 521/521, v5 521/521, v6 521/521`). What is still open is the
  **republication**, not the delivery: the store holds version 6 and the published evidence still describes the
  2026-12-02 state, so the card keeps version 3 and the engine's consumer would refuse at the identity stage even once a
  file existed. Two asks travel with that, and neither is a request to commit anything: republish the 521 version-6
  identities through the status builder, and point the engine at an **existing private export or a private transfer
  route the gatherer already supports** - this checkout holds no storage credential, will not be sent one in a message,
  and never writes a raw dataset into the repository (a full-window export lives in `.local/engine-input/gatherer/`,
  which git ignores, and only identities, digests and counts are published). Nothing here edits the status or counts
  version 6 anywhere.
- **This note's own status**: prepared, and pending relay to the designer thread - not handed over, not acknowledged,
  and not a decision anyone has taken on the designer's behalf.

## Published, 2026-12-07 (display safeguard only - Historical data integration is still pending)

- **PR #60 merged** into `main` at `e17f6ae4` (2026-12-07T10:13:20Z), from branch head `bb4e1231`. Current `main` was
  merged into the branch twice before publication (`ed7f9f6f`, `bb4e1231`, both clean), so no review comment was
  discarded and no shared history was rewritten.
- **Live, served from GitHub Pages** (the repository's production deployment, not the Netlify preview):
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/usd-l1-conditional-status.html` returns **200** and
  carries the delivery line; `.../data/usd-layer1-inputs/gatherer-delivery-note-v1.json` returns **200** with
  `dataset_version 6` and `counts_as_engine_input false`.
- **What the reader now meets.** The conditional status page prints the delivery line **from the note**, dated and
  attributed to `V4_RECONCILIATION_REQUEST_20261206.md` §9, and prints "no delivery beyond version N is recorded" when
  the note is absent or names the version already consumed. The panel intro names the card and the note instead of
  typing a version number and a package total; `backtester/tests/component_requirements.test.js` fails if either is
  typed back in, and `tests/usd_l1_conditional_status.browser.test.js` fails if the page types the note's figures.
- **What the engine gained.** `npm run accept:gatherer-dataset` checks candidate, model, the 62-requirement/25-chain
  register, the confirmed period, the dataset version in all three status fields, the manifest rows, the package
  identities and their reproduced digests, then reads through the consumer. It writes nothing; `--write` is refused
  unless every check passes. Its scoring check reads the **register**: while `X-06`, `X-07`, `X-11` or `TGT-03` is
  `UNRESOLVED`, `scoring.allowed` must be `false` and that requirement must be named; once the register carries a
  resolution for all four, the verdict is reported as the rules' own evidence and the dataset is accepted either way.
  Dataset acceptance never requires a decision to stay open, and never counts as the approval.
- **What it does not do.** It does not consume version 6, does not count a version-6 package on either page, does not
  score, and does not resolve `X-06`, `X-07`, `X-11` or `TGT-03`. The safeguard prevents the wrong model being
  displayed; the integration is still the gatherer's republication and then the engine's acceptance step.
- **For the designer, unchanged and now live**: the selection interface is `backtest-engine-v2.js#HANDOFF_KEYS` (five
  keys) read by `backtesting.html#readArrival`; the authoritative registration is
  `backtest-engine-v2.manifest.json#build.requirements`; the current publication is PR #60 / `e17f6ae4`. The panel still
  refuses this selection rather than rendering it, so the remaining designer task is rendering the challenger's own 25
  chains in the Historical data view without widening the panel to H1's rows.

## Verified, 2026-12-06

- `node --test backtester/tests/backtest_engine_v2.browser.test.js` - 16/16, including the rewritten handoff test and
  a new round-trip test that follows the link out, comes back, and finds the same 25 requirement ids.
- `node --test tests/historical_data_checklist.browser.test.js` - 1/1 (16 assertions), including the challenger link
  being refused with both models named.
- `node --test backtester/tests/required_inputs_identity.test.js tests/gatherer_input_path.test.js
  tests/data_gatherer_dgs2_slice.test.js tests/required_inputs_handoff_contract.test.js` - 55/55.
- `node --test backtester/tests/backtest_engine_v2.build_tree.browser.test.js tests/input_path.browser.test.js` - 7/7.
- `node --test tests/backtesting_screen.test.js tests/backtesting_h1.browser.test.js
  tests/backtesting_integrity.browser.test.js` - 25/25.
- `node --test backtester/tests/site_nav_consistency.browser.test.js` - 7/7.

Re-checked 2026-12-07 after the panel intro was moved from version 4 to version 6: `backtester/tests/
component_requirements.test.js` 14/14, `backtester/tests/component_requirements.browser.test.js` 6/6,
`backtester/tests/backtest_engine_v2.browser.test.js` 16/16, `tests/historical_data_checklist.browser.test.js` 1/1.
The assertions are unchanged in what they hold the pages to - the panel states the last validated engine input (version
3, six packages) and counts no package from a version whose identities the gatherer has not republished.

## Corrected, 2026-12-07

Three corrections, all in the direction of claiming less on stronger evidence:

- **Progress reuses the gatherer's schema, and research is keyed separately from data** (see "What 'progress' may say,
  and where it comes from"). The card's words are the ones `usd-l1-data-progress-v1`, `data-gatherer-session-status-v1`
  and the register's own `status` values already define - there is no second ladder. Research progress is keyed to the
  selected candidate and its requirements version (`v0.1.2`, 62 requirements, 25 chains), not to the dataset the engine
  consumes, so it may read **in progress** while the engine still reads version 3; collection, verification and
  consumption are keyed to the exact component and dataset version and name it beside the claim. The page can therefore
  state three lines at once: research in progress, version 6 delivered and awaiting engine acceptance, and the last
  validated engine input at version 3.
- **The gatherer request no longer suggests a commit.** It asks for an existing private export or a private transfer
  route the gatherer already supports, and records that no credential travels in a message and no raw dataset enters
  this repository. The delivered version-6 record is credited as delivered - seal, warm-up cause and retention are
  answered in `V4_RECONCILIATION_REQUEST_20261206.md` §9 - and what the request still names as outstanding is the
  republication of the 521 identities plus the transfer route, in the request's own words and not in this note's.
- **The scoring check is conditional, scoped, and a resolved register still does not permit a score.** It fails closed
  while the register carries `UNRESOLVED` - a scored record is refused and the open requirement must be named - and it
  follows the register once a row is resolved. But resolving `X-06`, `X-07`, `X-11` and `TGT-03` is not what enables
  scoring: an `allowed: true` verdict is admitted only when nothing **the register scopes to execution, evaluation or
  publication** is still open **and** the verdict is accompanied by `usd-l1-scoring-eligibility-v2` evidence naming the
  registered rule artefact with its version, its approval and a digest reproduced from the file, the evaluation
  configuration frozen before validation, and a model that declares a rule *and* which design it is. Scope is the
  register's own: `X-06` blocks execution, the `evaluation` rows and the `TGT` target contract block evaluation, `X-12`
  blocks publication, and an open `CH-F`/`EV-`/`LED-` input is deferred to the register's missing-data rules (`X-02`,
  `TGT-06`, `LED-06`, `LED-08`) rather than counted as a blocker - 11 blockers and 26 deferred inputs today, not 37
  blockers. An applicability rule the register does not state (`CH-F20`, `CONDITIONAL`) is reported, not bypassed. The
  same check runs inside `runBacktest`, so a `candidate` claim is refused before a result exists while a proxy run is
  labelled as a measurement. `lib/layer1_backtesting/scoring_eligibility.js` is that evaluator, and it reports ineligible
  today. `node --test tests/accept_gatherer_dataset.test.js tests/scoring_eligibility.test.js
  backtester/tests/scoring_entry_gate.test.js` holds all three halves: acceptance still passes with the four rows
  resolved, the consumer's verdict is reported rather than flipped, and the pass is not the approval.
