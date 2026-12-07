# Required-inputs checklist: the handoff contract between the table and the drawer

2026-12-05 · agreed interface · research only · neither side owns the other's work

## Why this exists

Two pieces of work touch the same card. The published page now has **one Required-inputs table** driven by
`build.progress.table` over `progress.missing.series`. A separate workstream is building a **25-row checklist
drawer** in `design/required-inputs-checklist-20261205` (`previews/required-inputs/`). They must not become two
readiness systems that disagree.

This contract fixes what crosses between them and what does not. It adds no readiness rule: the rules stay where
they already are.

## Division of ownership

| Owner | Owns | Does not touch |
| --- | --- | --- |
| Backtest Engine v2 page (this workstream) | the nine-row table, its column headings, the availability rule in `input-retrieval-v1.json`, panel open/close/Escape/reset, page-scoped vocabulary | the drawer's row layout, its 25-row evaluation, its identity map |
| Checklist workstream (`previews/required-inputs/`) | the drawer, `preview.model.js` evaluation, `required-inputs.preview.json` identity map, its 50 node checks, its fixture and DOM harness | the published page's script, the manifest, the retrieval artefact |

## The selection tuple handed over

One object, read from the page's own selection, never re-derived by the drawer:

```
{
  asset_id:        "USD",
  backtest_id:     "usd-25-factor-research",
  model_id:        "usd-candidate-25f-v2" | "usd-layer1-challenger-v1",
  model_version:   "2.0.0-proposal" | "usd-layer1-challenger-v1",
  dataset_id:      "dgs2-session-package-v1",     // null until a dataset is named
  dataset_version: 3,                              // null until a package exists
  period: { start: "2024-12-01", end: "2026-11-30", sessions: 521, basis: "confirmed_period" }
}
```

`model_id` / `model_version` come from the model proposal's `identity` block; `dataset_id` / `dataset_version`
come from `gatherer-status-v2.json#identity.dataset`; `period` comes from the same status artefact and must equal
521 sessions, 2024-12-01 to 2026-11-30. A drawer that reads a different period discards its counts rather than
drawing them (the preview's staleness guard, kept).

## The shared row fields

Both surfaces read the same fields per input, so a row drawn in the drawer says exactly what a row in the table
says:

| Field | Source | Meaning |
| --- | --- | --- |
| `factor_id` | `daily_audit_v1.js#FACTOR_PLAN` | the twenty-five chain ids; the join key everywhere |
| `input_key` | the rulebook / model proposal | the staged input a factor reads (e.g. `us_2y_d5_bps`) |
| `provider`, `series` | `input-retrieval-v1.json#models[*].keys[*].source` | one identified source per leg, or the row is **not identified** |
| `unit`, `operand_depth` | the model proposal `inputs[]` | what the checker needs to reject a wrong-instrument or short-lookback record |
| `sessions_measured`, `sessions_requested` | gatherer status `coverage.series[]` / `period` | never a rounded share |
| `packaged_dataset_version` | `gatherer/front.v3.json#dataset.dataset_version` | the version that actually holds the packages |
| `consumed_run_id` | `gatherer-input-path-v1.json#checks` | a recorded engine run that consumed that version, or none |
| `state` | derived | one of `ready`, `identified_not_ready`, `not_identified`, `excluded` |
| `owner`, `next_action` | the row's state | model/coordinator, data gatherer, controller, or nobody when excluded |
| `evidence[]` | artefact path + field + quote | every verdict carries where it came from |

## The two rules that must not be re-implemented

1. **Availability is decided once.** `input-retrieval-v1.json#models[*].availability.state` is the only
   statement of whether a declared value could have been known at 05:00 London. A reconstruction whose source
   declares a publication clock owes no receipt; a capture taken after the cutoff is a recent download and
   counts for nothing. A drawer that re-derives this will drift.
2. **Readiness is counted in gates, not percentages.** A row is ready only when it is identified **and** all 521
   sessions carry a value **and** those sessions are packaged **and** a recorded run consumed the package. No
   name, no owner and no partial count turns a tick green.


## Integration sequence

1. The drawer lands whole in `previews/required-inputs/` (done) and stays preview-only until it reads the same
   artefacts the page reads.
2. Integration is **additive**: the page keeps its table as the summary; the drawer becomes the detail it opens.
   No existing row, sentence or state mapping is replaced.
3. The port moves `preview.model.js`'s evaluation behind the manifest (`build.progress.table` plus a
   `table.rows[]` projection), so the drawer's rows are manifest-driven like the table's, not hard-coded in the
   page script.
4. Their safeguards travel with the port unchanged: the drawer closes on Escape, on its close button and on a
   change of selection; a change of selection discards rows rather than redrawing them over another model; the
   fixture banner stays and stays labelled.
5. The two guards stay: a status artefact whose period disagrees with the confirmed period is discarded before
   anything is counted, and a missing status is reported rather than thrown.

## What the handoff explicitly does not do

- It does not add the checklist to the page before the drawer's 50 checks pass against the published artefacts.
- It does not move readiness logic into the browser, and it does not let the drawer write to any artefact.
- It does not change the availability rule, the six-signal/four-family floor, the band set or the caps.
- It does not duplicate the separate Historical data page: the checklist links to `backtesting.html#datasources`
  for the long-form input record.

## Where to check each claim

- `backtester/assets/backtest-engine-v2.manifest.json#build.progress.table` - the table both surfaces read.
- `data/usd-layer1-backtester/input-retrieval-v1.json#models.challenger_v1.availability` - the availability rule.
- `data/usd-layer1-inputs/model-candidate-v2-proposal.json#inputs` - units and operand depths per input.
- `data/usd-layer1-inputs/gatherer-status-v2.json` - dataset id/version, period and per-series coverage.
- `previews/required-inputs/README.md` (branch `design/required-inputs-checklist-20261205`) - the drawer's own
  contract, states and guards.
## Superseding note, 2026-12-05: the page now hosts the drawer

The coordinator's instruction after the preview was to put the checklist in the production page rather than
keep the nine-row table beside it, and to bind every count to the selected backtest's own identity. That is
what PR #54 does, so two sentences above are history rather than current state:

- There is no longer a nine-row table on the page. The 25-row checklist is the page's requirement surface,
  and `build.progress.table` keeps only the panel's own vocabulary (title, states, disclosures).
- The row vocabulary the drawer joins to now lives at `build.assets[*].backtests[*].requirements`: the four
  column headings, the four owner rules (including `none`), and one row per registered chain.
- The selection tuple below is unchanged in content and is now declared as `requirements.binding` and
  checked against the status, register, assignment map and input path before any row is drawn. A disagreement
  draws "Backtest identity mismatch" with expected beside received, and no row, count or tick.
- The drawer still reads only the artefacts; the identity check adds no readiness rule and writes nothing.

The rest of this contract - the tuple, the shared row fields, the two guards, and what the handoff does not

## Superseding note, 2026-12-06: the panel answers for its own model, not for this one

The sentence "the checklist links to `backtesting.html#datasources` for the long-form input record" stays true about the
link and needed one qualification about the destination. That panel publishes the H1 screening test's payload
(`usd_l1_25f_h1`, 25 rows from `contract-v1.json#factors`), which is a different model from this backtest's
`usd-layer1-challenger-v1`, so it does not hold the long-form record for this selection and must not be read as
holding it. The link now carries this backtest's own asset, backtest, model, dataset and period, and the panel answers
with the identity gap and withholds its rows rather than printing H1's checklist under this backtest's name. The card's
25 rows remain the requirement set this contract describes, read from the register and the gatherer status.
`REQUIRED_INPUTS_PANEL_HANDOFF_20261206.md` records the trace, the rule and what the panel would need to render this
selection instead of refusing it.

do - stands.

