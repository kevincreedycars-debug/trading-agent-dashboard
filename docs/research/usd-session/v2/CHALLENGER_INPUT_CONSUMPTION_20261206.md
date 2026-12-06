# The engine's side of the gatherer handoff: what it reads, what it records, what it refuses

2026-12-06 · engine consumer · research only · the gatherer's collection plan is unchanged and owned elsewhere

## What this is

`lib/layer1_backtesting/challenger_input_consumer.js` reads the session packages the gatherer sealed, for the target
identity the 2026-12-05 correction fixed, and publishes `data/usd-layer1-inputs/challenger-input-consumption-v1.json`.
It is a reader with one output. It calls `gatherer_dataset.resolve` - the loader the input path already uses - and it
does not collect, transform, fill, score or deploy anything.

Rebuild it with `npm run consume:gatherer-dataset`; check it with `npm run check:consume-gatherer-dataset`, which
rebuilds in memory and compares bytes.

## The handoff, field by field

| The handoff must identify | Where the consumer reads it | Published as |
| --- | --- | --- |
| backtest and model/version | `model_identity.js` / `challenger_v1.js` through `target_model_identity.js` | `identity.candidate`, `identity.executable_model` |
| requirements/version | `gatherer-assignment-v1.json#assignment` (62 requirements, 25 chains, v0.1.2) | `identity.assignment` |
| dataset and exact package identities | `gatherer-status-v2.json#identity.dataset`, `front.v3.json#dataset.packages`, `front.v3.seal.json#storage` | `identity.dataset`, `loader.status_agreement`, one row per package |
| requested period and session dates | `gatherer-status-v2.json#period`, `assignment.config.json#period` | `identity.period`, `row.session_date` |
| per-requirement collection and verification status | `front.v3.json#records[].package.session_status` | `row.component_status`, `row.verification`, `readiness.collection`, `readiness.verification` |
| historical cutoff evidence | `front.v3.json#records[].observed_at_utc / published_at_utc / clock_verified / clock_basis` | `row.cutoff` |
| missing inputs and outstanding actions | `records[].value_absent_reason`, `status#coverage`, `status#progress.missing` | `row.blockers`, `gap.what`, `gap.owner` |
| evidence timestamp | `status.published_at`, `assignment.runtime_evidence.reported_at`, `dataset.read_at_utc` | `identity.evidence_at` |

Nothing in this list is restated by hand. A field that is not in the artefacts is published as `null` or
"not reported", never as zero and never as a default.

## The join, and why it is on identity

The collection record (`gatherer-status-v2.json`) and the controller's consumption record
(`gatherer-input-path-v1.json#dataset.packages`) are joined on session date **plus** package id **plus** content
digest. The published result is `matched: 6`, `digest_mismatched: 0`, `not_consumed: 0`. A matching name is not a
join: a package whose digest differs is `not_consumed` and says `digest_matches: false`.

This join is what stops the controller-owned consumption evidence being duplicated on the gatherer's side. The
gatherer owns collection and verification; the controller owns what it read. Neither writes the other's record.

## What the consumer refuses

| Refusal | What it looks like | Why it is a refusal and not a warning |
| --- | --- | --- |
| another model | `refused.stage: "identity"`, problems naming the candidate or the refused book | a row drawn under another model's readiness is the substitution the correction exists to stop |
| missing identity | `refused.stage: "identity"`, `field: "status"` or `"assignment"` | an absent artefact has no default |
| wrong dataset version | `refused.stage: "dataset"`, `field: "dataset"` | the loader already refuses absent, mislabelled, unpaired and non-reproducing datasets; the consumer carries that refusal through |
| moved period | `field: "period"` or `"assignment.period"` | a count over another window is another window's count |
| a document that is not a labelled fixture | throws | stored data is only ever read through the loader |
| scoring | `scoring.allowed: false` | the candidate has no executable rule; a score would be an invented one |

## The four answers, kept apart

- **Collection** `PARTIAL`: 6 of 521 requested session starts carry a stored package, 0 of them a prepared value.
- **Verification** `PARTIAL`: every package records `clock_verified: false` with an ALFRED first-vintage bound, so the
  release clock is bounded rather than proven.
- **Consumption** `CONSUMED`: six packages, joined to the controller record on exact identity. Consumption is not
  verification and neither is readiness.
- **Model** `BLOCKED`: `rule_defined: false`, `CONFIG_BLOCKED`, with `X-06`, `X-07`, `X-11` and `TGT-03` named.
- **Morning** `NOT_READY`, 0 sessions: one component of nine declared inputs is packaged and the label is unresolved.

## The gap this lane will not close on its own

`us_2y_yield` is a stored 2-year level. The challenger's `us_2y` mechanism reads `us_2y_d5_bps`, the five-day change of
it. No accepted artefact declares the challenger's per-input preparation contract - unit, lookback, freshness bound,
source and instrument:

- `data/usd-layer1-inputs/contract-v1.json#models[usd_l1_25f_h1]` declares the nine H1 inputs, and
  `USD-L1-25F-H1-v0.1.0` is a refused substitute for this target.
- `data/usd-layer1-inputs/model-candidate-v2-proposal.json#inputs` is an unratified draft.

So the consumer records `validation.run: false` and names the owner rather than computing the change itself. A second
transformation would be exactly the competing version the handoff forbids.

## What is still needed from the gatherer, in its own terms

Nothing new. The five items below are the gatherer's existing plan, read back unchanged:

1. the remaining 515 requested session starts;
2. a package that can prepare the declared change (the packages say how far behind each reading is);
3. release-clock verification rather than an ALFRED bound;
4. one dataset version that names one set of packages (`package_identity.run_record.overlap` is 0 today);
5. a published `progress` block for `usd-layer1-challenger-v1` if the panel is ever to print a readiness count again.

The one question that is not the gatherer's is table 8 of `04_RESOLUTION_LOG.md`: exact requested period bounds,
eligible-start population and holiday policy, owned by the owner and Astra.

## Evidence

- `data/usd-layer1-inputs/challenger-input-consumption-v1.json` - the record this note describes.
- `data/usd-layer1-backtester/gatherer/front.v3.json`, `front.v3.seal.json` - the stored packages and their seal.
- `data/usd-layer1-inputs/gatherer-status-v2.json`, `gatherer-assignment-v1.json`, `gatherer-input-path-v1.json`.
- `tests/challenger_input_consumer.test.js` - 15 tests, the boundary set.
