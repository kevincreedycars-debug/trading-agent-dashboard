# Data Gatherer Assignments

This folder holds document-driven data-gathering assignments. The reusable workflow and hard rules
are in [`DATA_GATHERER_AGENT.md`](DATA_GATHERER_AGENT.md). Every assignment is configuration; no
asset, model, period, factor count, release family or source list is a built-in default.


## State at 2026-12-06 (later)

The first row below records the first slice as it was delivered at dataset version 3. It has since been
superseded by the authorised full-window collection, which is the current state:

- **DGS2 is collected for all 521 requested sessions (2024-12-02..2026-11-30), and the current dataset version is
  version 6**. Version 4 was the authorised full-window collection (one run `23402d5c-…`, 522 observations, 1,044
  availability evidence rows, 9 ingests). Version 5 re-collected the same window with a seven-day warm-up, so the first
  sessions' declared six-observation transform had predecessors at all (`DGS2_WARM_UP_REPAIR_V5_20261206.md`). The
  exporter's operand rule was then corrected to the session's 05:00 London cutoff — it had been selecting by observation
  date, which read one value that did not yet exist at that instant (`DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md`), which
  left 2 sessions short. **Version 6** closes them: the owner lowered the read floor to 2024-11-21, the warm-up is
  eleven calendar days, and **all 521 of 521 sessions now carry a computed change**
  (`DGS2_WARM_UP_COLLECTION_V6_20261206.md`). Versions 1 to 5 are preserved and every seal still reproduces from its
  archived rows; a re-run at any version is a replay. No stored level changed between versions 5 and 6 — the identity
  `a0ec8618…` is identical — so the repair moved the computed values, not the source data.
- **Two deployed workflows, both manual/on-demand with no schedule:** the frozen first slice
  (`Bt1TfA0XXUNqiysi`) and the full window (`z86AFKZOhXoE3VxU`). Both check the operation identity in their plan
  node before any provider request; `tests/data_gatherer_identity_guard.test.js` and executions 7637/7638 show a
  wrong-model or partial identity stopping there with no HTTP node executed.
- **One component is not readiness.** `is_complete_dataset` is false on every package, `input_verification` is
  `PARTIALLY_VERIFIED` throughout, the label is still absent and 521 packaged sessions are **0 of 521 ready
  mornings**.
- The review package for the other factors is `11_ASTRA_SOURCE_REVIEW_PACKAGE.md`; the record of this work,
  including the H1 classification path and its removal, is `DGS2_FULL_WINDOW_COLLECTION_20261206.md`.

## Assignment index

| Assignment | Version | Asset | Target | Period mode | Gate | Review package |
|---|---|---|---|---|---|---|
| `usd-l1-london-pit-conditional` | v0.1.2 | USD | ICE DXY (unverified) | `FIXED_RANGE`, 2024-12-01 to 2026-11-30; 521 weekday session starts | `ASTRA_CONFIRMED` with corrections; source plan `PROPOSED_PENDING_SAMPLE_VERIFICATION`; first DGS2 slice delivered at dataset version 3 and now read by the engine's own input loader — **DGS2: six sessions packaged out of 521 requested**; complete-model coverage 0 of 521 sessions ready | `assignments/usd-l1-london-pit-conditional/v0.1.2/07_SOURCE_DECISION_SHEET.md`, `09_COLLECTION_EXPANSION_DECISIONS.md`, `10_CENTRAL_INVENTORY_MATRIX.md` |
| `usd-l1-london-pit-conditional` | v0.1.1 (superseded, preserved) | USD | ICE DXY (unverified) | `REQUESTED_RANGE_PENDING_CONFIRMATION`, bounds pending | `ASTRA_CONFIRMED` with corrections; source plan `PROPOSED_PENDING_SAMPLE_VERIFICATION` | `assignments/usd-l1-london-pit-conditional/v0.1.1/01_REQUIREMENTS_REVIEW_PACKAGE.md` |
| `usd-l1-london-pit-conditional` | v0.1.0 (superseded, preserved) | USD | ICE DXY (unverified) | `AVAILABILITY_DRIVEN`, dates unresolved | `AWAITING_ASTRA_REVIEW` | `assignments/usd-l1-london-pit-conditional/v0.1.0/01_REQUIREMENTS_REVIEW_PACKAGE.md` |

v0.1.2 records the owner's two-year instruction: **2024-12-01 to 2026-11-30**, first eligible session
**2024-12-02**, last completed session **2026-11-30**, 521 weekday session starts. The source plan remains
proposed and no source, licence, sample or redistribution right is confirmed. `07_SOURCE_DECISION_SHEET.md`
is the proposed source configuration, with the ICE and Trading Economics enquiries as unsent drafts.
`08_FIRST_SLICE_PLAN.md` and `lib/data_gatherer_first_slice/session_package.js` prepare one DGS2 component;
the fixture suite is 8/8. The slice itself has since been delivered for the bounded window
`2026-11-23..2026-11-30` — six sessions of one component (`us_2y_yield`, FRED `DGS2`) at dataset version 3,
stored beside versions 1 and 2 at 18 packages under one run `e185b357-…`, from executions 7536 (six inserts)
and 7537 (six skips, nothing inserted) — and it reads back checkably. **DGS2: six sessions packaged out of 521
requested.** That is one component's packaging progress, not model coverage: the complete model needs nine
declared H1 inputs and six-observation lookbacks over every one of the 521 session starts, so complete-model
coverage is **0 of 521 sessions ready**. The requirements register maps this component to one requirement
(`CH-F2`, unresolved) on one chain, `live.f2-us-2y-delta`, shared through the front-end chains
`rates.us-front-end-delta` and `rates.relative-front-end-delta`: one of nine declared inputs and one of the
25 factors. The engine's own input loader now selects dataset version 3 and reads all six packages with their
identities and digests (`npm run verify:gatherer-input-path` in the dashboard repository), and every one of
those six mornings is still blocked, so no value in it can produce a call. `08_FIRST_SLICE_PLAN.md` §12.7
records the eight executions and
§12.8 states what the delivery proves and does not prove. No source value is published from this repository:
the trigger records each session's dates, four independent status fields and package identity plus
`value_present`, and the twelve numbers that had reached the evidence file are recorded as redacted in that
file's own `redactions` block.

`10_CENTRAL_INVENTORY_MATRIX.md` and `inventory/usd-25f-central-inventory.json` are the derived central
inventory of the USD 25-factor backtest: what the 25 factors require, taken from this assignment's own
`requirements.register.json` (62 requirements over 25 chains, 69 distinct variables), set against
`inventory/usd-25f-storage-snapshot.json`, a value-free measurement of what storage actually holds (counts,
keys, dates and enums). It is built by `npm run build:usd-25f-inventory`, which reads seven committed files
and refuses the H1 package, screen and panel by name, so no model change can move the assignment's coverage
evidence. It adds no measurement of its own, republishes no source value, approves no decision and authorises
no collection; 3 factors have an identity-matched stored series, 9 a partial one, 4 only a prohibited
substitute and 7 nothing, the label is absent, and `npm run check:usd-25f-inventory` reproduces it exactly.

v0.1.1 and v0.1.0 are preserved byte for byte. No bulk collection, live workflow change, schema change or
Historical data interface change is authorised.

## Gate states

| State | Meaning |
|---|---|
| `REQUIREMENTS_EXTRACTED` | Requirements register and review package drafted |
| `AWAITING_ASTRA_REVIEW` | Package delivered to the owner for Astra; collection blocked |
| `ASTRA_CONFIRMED` | Review returned and confirmed; confirmed specification becomes the build input |
| `SOURCES_RESOLVED` | Access, clocks and vintages confirmed per source |
| `COLLECTING` | Bounded, resumable collection in progress |
| `VALIDATED` | Coverage, as-of and reconciliation checks pass |
| `PUBLISHED` | Immutable dataset version exposed through the Historical data interface |

## Validation

```powershell
npm run data-gatherer:check
npm run check:data-gatherer-dgs2      # the generated workflow matches the committed bundle, b7af99b1…
npm run test:data-gatherer-dgs2       # offline: fixture, workflow, adapters, read-back, verifier, operand and seal units
npm run audit:gatherer-operand-cutoff # read-only, needs storage: the transform's operands against the session cutoff
npm run verify:dataset-identity       # storage still reproduces datasets/front.v6.seal.json
npm run verify:dataset-identity-earlier # versions 3, 4, 5 and 6 still reproduce from their archived rows
npm run check:data-gatherer-dgs2-status
node --test tests/data_gatherer_package.test.js tests/data_gatherer_source_adapters.test.js tests/data_gatherer_first_slice.test.js
```

## Dataset identity: one version, one manifest

A dataset version names one package set, and the seal is what makes that true rather than asserted.

| Artefact | What it holds | Written by |
|---|---|---|
| `datasets/front.v3.seal.json` | the manifest (`manifest_sha256`), the content identity (`identity_sha256`), each package's id and digest, and the ingestion run that wrote them | `npm run seal:dataset-identity -- --write`, once |
| `datasets/front.retrieval-attempts.json` | every retrieval attempt that left a receipt: refused, wrote, or built-and-not-stored, with the package ids each returned | `npm run record:dataset-attempts` |
| `automation/n8n/data-gatherer-dgs2-status-export.v1.json` | the published status: sealed identity, run, packages, the four session fields and `value_present` - **no source value** | `npm run status:data-gatherer-dgs2` |

Two digests are kept apart because they answer different questions. `manifest_sha256` covers the package
ids and digests: it is the identity, and it is the same number the dashboard's consumer seal carries.
`identity_sha256` covers what the packages say - release state, the four session fields, the observation
date and the level each selected - with the retrieval receipt and the version stamp removed, so a rebuild
of unchanged data reproduces it while the package ids move. `retrieval.retrieved_at_utc` sits inside the
document the package digest covers, which is why a second retrieval of unchanged data produces new ids;
that is the defect the seal closes, and `datasets/front.retrieval-attempts.json` records the case that
exposed it (execution 7537: six documents built, none stored).

`npm run verify:dataset-identity` reproduces the seal from storage and exits non-zero on any difference.
`node scripts/seal_dataset_version.js --compare-seal <other seal>` checks that two repositories publish
one identity; on 2026-12-03 the producer seal and the dashboard's consumer seal both read
`manifest_sha256 c5fa3588…` and `identity_sha256 b5ebda2f…`.

**Two commands in this lane are not read-only**, and they are the only two: `npm run
verify:data-gatherer-dgs2` reads the stored version-3 documents back, and `npm run
verify:data-gatherer-dgs2-execution` reads one execution and then replays the stored run inside the verifier
(it inserts nothing and proves that by comparing row counts before and after). Neither needs to be run to
answer a question about this repository: the recorded attempts and their receipts are in
`automation/n8n/data-gatherer-dgs2-first-slice.executions.json`.

The check validates every assignment under `assignments/`: required files, configuration consistency,
period mode, gate locks, requirement ids, chain coverage, question and ambiguity references, the
"no value on an unresolved requirement" rule, full resolution coverage with a known attribution when a
review has returned, the four independent session-status fields, and that the review package mentions
every register entry. In v0.1.2 it also checks the fixed period bounds, the first slice's plan/fixture
files exist, and that the first slice cannot claim a complete dataset or authorise deployment. The
adapter tests exercise FRED/ALFRED, Treasury, Forex Factory and the official DXY guard with fixtures;
the first-slice tests exercise only a committed DGS2 fixture and make no network call. The check is
read-only.

## Adding an assignment

1. Copy no values from another assignment. Create `assignments/<asset>-<short-name>/<spec-version>/`.
2. Write `assignment.config.json` with explicit nulls for unresolved values.
3. Extract the requirements into `requirements.register.json`, with document references and question
   ids for every open point.
4. Write `01_REQUIREMENTS_REVIEW_PACKAGE.md`; stop at the gate.
5. After the review, add `02_ASTRA_REVIEW_RETURN.md`, `03_CONFIRMED_SPECIFICATION.md`,
   `04_RESOLUTION_LOG.md`, `05_SOURCE_ACCESS_CHECKLIST.md` and `confirmed.spec.json`; the resolution
   log must cover every register entry with one disposition and one attribution.
6. Register the assignment in the table above and in `docs/SESSION_NOTES.md`.
