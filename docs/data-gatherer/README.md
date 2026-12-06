# Data Gatherer Assignments

This folder holds document-driven data-gathering assignments. The reusable workflow and hard rules
are in [`DATA_GATHERER_AGENT.md`](DATA_GATHERER_AGENT.md). Every assignment is configuration; no
asset, model, period, factor count, release family or source list is a built-in default.

## Assignment index

| Assignment | Version | Asset | Target | Period mode | Gate | Review package |
|---|---|---|---|---|---|---|
| `usd-l1-london-pit-conditional` | v0.1.2 | USD | ICE DXY (unverified) | `FIXED_RANGE`, 2024-12-01 to 2026-11-30; 521 weekday session starts | `ASTRA_CONFIRMED` with corrections; source plan `PROPOSED_PENDING_SAMPLE_VERIFICATION`; first DGS2 slice delivered at dataset version 3 and now read by the engine's own input loader — **DGS2: six sessions packaged out of 521 requested**, the full-window request staged and uncollected (`data/usd-layer1-inputs/gatherer-collection-request-v1.json`); complete-model coverage 0 of 521 sessions ready | `assignments/usd-l1-london-pit-conditional/v0.1.2/07_SOURCE_DECISION_SHEET.md`, `09_COLLECTION_EXPANSION_DECISIONS.md` |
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
coverage is **0 of 521 sessions ready**. The requirements register maps this component to requirement `CH-F2`
(unresolved) on chain `live.f2-us-2y-delta`, and names DGS2 again in `CH-F3`, `CH-F18` and `CH-F21`: four of the 62
requirements, not a share of a model. The nine-input H1 contract and the 25-factor book are separate work, and neither
is the denominator for this lane — the target is `USD-L1-LONDON-PIT-CONDITIONAL` through `usd-layer1-challenger-v1`
(`docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md`). The engine's own input loader now selects dataset
version 3 and reads all six packages with their
identities and digests (`npm run verify:gatherer-input-path` in the dashboard repository), and every one of
those six mornings is still blocked, so no value in it can produce a call. `08_FIRST_SLICE_PLAN.md` §12.7
records the eight executions and
§12.8 states what the delivery proves and does not prove. No source value is published from this repository:
the trigger records each session's dates, four independent status fields and package identity plus
`value_present`, and the twelve numbers that had reached the evidence file are recorded as redacted in that
file's own `redactions` block.

The full-window request now exists as an artefact rather than as a sentence, and the authorisation to run it is
recorded where it was given rather than by editing the reviewed configuration:
`node scripts/build_gatherer_collection_request.js` writes
`data/usd-layer1-inputs/gatherer-collection-request-v1.json` and
`docs/research/usd-session/v2/DGS2_FULL_WINDOW_COLLECTION_REQUEST_20261205.md` (`--check` reproduces both byte for
byte), derived from the assignment configuration, the recorded authorisation, the deliverable seal and the first
slice's own plan. It asks for the **515 missing sessions** of 2024-12-02..2026-11-30 as **dataset version 4**
(versions 1-3 stay readable and version 3 is not overwritten), 2024: 22, 2025: 261, 2026: 232, first missing
2024-12-02, last missing 2026-11-20. The ALFRED bound is computed by the slice's own rule instead of typed: DGS2
observations 2024-11-25..2026-11-30, realtime start 2024-12-02, the vintage window closing on the last session's
05:00 Europe/London cutoff, one request for the whole window. The three leads already in the repository - the
slice's 7-day observation lead, the window's 30-day collection lead and the assignment's 20-business-day warm-up
from 2024-10-28 - are reported side by side and none is widened.

`data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` records the owner's instruction of 2026-12-05:
`deployment_authorised`, `network_collection_authorised`, `bulk_collection_authorised` and
`supabase_write_authorised` for this window, on the access already in use, with raw values held privately as engine
input evidence and not republished. v0.1.2 keeps its own four flags false, because that is what the review of
2026-12-01 authorised; a flag is effective when either record grants it, so the request is
`AUTHORISED_NOT_STARTED` with `collected: false`, and removing the authorisation record - or a single grant in it -
puts the request back to `STAGED_NOT_AUTHORISED` and names the flags that are then missing. The record now carries a
`scope_binding`: the four grants apply to `USD-L1-LONDON-PIT-CONDITIONAL` through `usd-layer1-challenger-v1` for
requirement `CH-F2`, they do not transfer to the 23-input draft or the H1 package, and a different model needs its own
request and its own recorded authorisation. The builder refuses a record that names no model, and refuses one bound to
another model, rather than reinterpreting the grant.

Version 4 is one dataset rather than two exports: the 6 stored sessions and the 515 missing ones are derived
together in a single run under one vintage bound, the stored sessions are re-derived rather than copied in beside
newly collected ones (two ALFRED bounds inside one dataset is not one dataset), and a 515-session export is refused
as the increment rather than accepted as the dataset. The warm-up is named, not widened: the observation range
starting 2024-11-25 gives the first session its five prior observations, so its six-observation five-interval
transform is computable, and the assignment's 20-business-day warm-up from 2024-10-28 is retained beside it and not
scored.

It carries nine acceptance checks (A1-A9, including "the stored level, not the derived transform", "computed or
null with a reason, never zero-filled", "`is_complete_dataset` still false for one of the nine declared inputs" and
"versions 1-3 still readable") and three open questions for the owning gathering agent: Q1 whether one 521-package
payload is accepted or the write must be chunked under one run receipt, Q2 whether a chunked write keeps the whole
window's vintage bound, Q3 whether the H.15 publication instant can be captured so `clock_verified` stops being
false. Each changes what the arriving set would mean, so they are asked before collection rather than after.
**Nothing was collected for this request**: no FRED or ALFRED call, no storage row, no package, and
`front.v3.json` is not touched. The recorded authorisation does not authorise a purchase, a subscription, a
Supabase schema change, a Historical data interface change, the collection of any other series, a public raw
redistribution, or any readiness, accuracy or "sources approved" claim.

v0.1.1 and v0.1.0 are preserved byte for byte. Bulk collection is authorised for the DGS2 component by the
2026-12-05 instruction; no other source, no purchase, no schema change and no Historical data interface change is
authorised.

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
npm run check:data-gatherer-dgs2      # the generated workflow matches the committed bundle, 371c3ced…
npm run test:data-gatherer-dgs2       # offline: fixture, workflow, adapters, read-back and verifier units
node scripts/build_gatherer_collection_request.js --check   # the full-window request and its doc reproduce
node --test tests/data_gatherer_package.test.js tests/data_gatherer_source_adapters.test.js tests/data_gatherer_first_slice.test.js
```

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
