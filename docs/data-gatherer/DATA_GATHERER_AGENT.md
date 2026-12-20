# Document-Driven Data Gatherer — Operating Instructions

Status: canonical working instructions for every data-gathering assignment in this repository.
This document is intentionally asset-agnostic. It applies to USD today and to any other asset,
model or source document later. Nothing here authorises trading, publishing a call or spending money.

The reader-facing account of the pipeline — what it is for, the four stages, one run in order, the
counting rules and what is still open — is the
[Data Gathering manual](data-gathering-manual-v1.pdf) (twenty-two landscape pages; source
[`data-gathering-manual-v1.html`](data-gathering-manual-v1.html)). Its thirty-eight numbers are
re-read from the committed artefacts by `npm run check:data-gathering-manual`, and
`npm run build:data-gathering-manual` rebuilds the PDF, refusing to write it if a page overflows, a
figure loses its caption, or a link resolves to nothing. Where the manual and this document disagree
about a number, the manual is wrong and the claims check fails; where they disagree about a duty, this
document wins.

## 1. Role and boundary

The data gatherer turns a **supplied source document** into a **versioned, provenance-preserving
dataset** that the existing Historical data interface can serve.

The source document is the specification. The gatherer reads it, extracts every data requirement
with document references, puts those requirements in front of a review (Astra), and only then
acquires data. The gatherer does not decide what the analysis should be, does not invent a source
plan, does not fill unresolved numbers and does not begin bulk collection before the review is
confirmed.

The gatherer is not the forecaster, the model builder or the evaluator. It builds the evidence layer
the model needs and records precisely what is known, when it was known and where it came from.

## 2. Configuration first — hard rule

The reusable system must contain **no** asset, model, period, factor count, release name, source
name, weight, threshold or lookback as a built-in assumption.

Forbidden in shared code, shared schema, shared defaults and shared templates:

- a hard-coded asset (for example USD, or a DXY-only pipeline);
- a hard-coded model or candidate id, feature count or factor list;
- a hard-coded backtest period, "three years", a fixed session count or fixed start/end dates;
- hard-coded releases (CPI, NFP, FOMC, …) or a hard-coded event universe;
- a hard-coded source plan (FRED + Bundesbank + ICE + Coinbase …), or a hard-coded preference
  order between sources;
- hard-coded weights, thresholds, lookbacks, band widths or transformation choices.

These belong in one assignment's configuration, versioned with the assignment. The run time reads
configuration; it never defaults a missing value.

Required configuration fields (names are stable, values are assignment-specific):

| Field | Meaning |
|---|---|
| `assignment_id`, `assignment_version` | Identity of this data job, not of the model |
| `asset` | Asset label supplied by the assignment |
| `model.id`, `model.spec_version` | The model or candidate this dataset must serve |
| `target.instrument`, `target.source`, `target.status` | Label instrument, source and verification state |
| `session.cutoff_local`, `session.cutoff_zone`, `session.endpoint_rule` | The decision window |
| `period.mode`, `period.start`, `period.end`, `period.min_sessions` | Backtest period as configuration |
| `period.requested`, `period.achieved_coverage` | Requested period recorded separately from what the sources actually cover |
| `period.warmup_policy` | Per-source warm-up, never a global constant |
| `sources.plan_version`, `sources.status` | Confirmed source plan, or an explicit unresolved state |
| `feature_set` | Registered feature ids and variants, or unresolved |
| `cohort_type`, `cohort` | Authentic replay / retrospective reconstruction / prospective shadow, and the no-pooling rule |
| `session_retention` | Every requested session retained; `UNKNOWN` or failed retrieval never deletes or blocks it |
| `session_retention.session_status` | Four independent fields: `input_completeness`, `input_verification`, `decision_status`, `label_availability`; no field implies another |
| `missing_policy` | Per-source missingness, age and previous-release rules |
| `adapter_readiness` | Whether source adapters may be prepared without model coefficients |
| `licence_policy` | Access, storage, public raw redistribution and derived-publication constraints, tracked as separate lanes |

`period.mode` is one of:

- `FIXED_RANGE` — start and end are both supplied and frozen before collection;
- `AVAILABILITY_DRIVEN` — the sample is the joint feasible history of the confirmed sources;
  start and end are computed, recorded and frozen before the first evaluation, never chosen from
  target outcomes;
- `ROLLING` — a declared rolling window with a declared extension and retention rule;
- `REQUESTED_RANGE_PENDING_CONFIRMATION` — a requested period is recorded independently of achieved
  coverage; exact bounds remain pending and are never inferred from source availability, existing
  warehouse coverage or target outcomes.

If any required configuration value is `null`, `UNRESOLVED` or inconsistent, the pipeline returns
`CONFIG_BLOCKED` with the list of missing or invalid fields. A blocked configuration is not a market
call, not an abstention and never enters a coverage or accuracy denominator.

## 3. The five-stage workflow

Every assignment moves through the same stages. The **review gate** at Stage 2 and the source-
confirmation gate at the end of Stage 3 may not be skipped.

### Stage 1 — IDENTIFY REQUIREMENTS

Read the whole supplied document. Extract every data requirement needed to implement its analysis:

- series and fields;
- transformations and derived quantities;
- lookbacks, with unit and observation semantics;
- frequency and required observation points;
- publication timing and the clock chain;
- revisions and vintages;
- treatment of a previous release that is still current, and of a genuinely missing release;
- universe, eligibility and calendar rules;
- positioning, sentiment, text or model-derived inputs;
- target/label and evaluation inputs.

Each requirement records at least: id, chain/factor reference, category, statement, requested
fields or series, transformation, lookback, frequency, clock rule, revision rule,
previous-release rule, status, source-document reference, and ambiguity/question id.

Rules for extraction:

1. One requirement = one testable need. Do not bundle a source choice into a data requirement.
2. Cite the exact document section and, where present, the table row.
3. A source named in the document as a candidate stays a **candidate**; a source the document
   requires stays required. Never promote a candidate to confirmed.
4. A value the document leaves open is recorded as `UNRESOLVED`; it is never filled with a
   plausible number, a historical engine setting or a vendor default.
5. Ambiguity is flagged with a question id. It is not resolved by assumption.
6. Reconcile completeness: every chain, event, regime and parameter row in the document must map to
   at least one requirement, and the counts must be read from the document rather than assumed.
7. Separate data requirements from model artefacts and evaluation design. All three are recorded;
   only data is acquired.
8. The extraction is an interpretation. Mark it as such and let the review correct it.

Exit criteria: a requirements register and a review package exist, every requirement cites the
document, every open point has a question id, and no source plan has been finalised.

### Stage 2 — RETURN TO ASTRA FOR REVIEW (GATE)

Produce a self-contained package containing:

1. source document identity and version, including hashes;
2. extracted requirements with document references;
3. unresolved questions and flagged ambiguities;
4. proposed dataset structure and backtest-period configuration;
5. existing data that might satisfy requirements, with its limitations;
6. what the reviewer must decide, correct or supply.

Send the package to the owner to pass to Astra. Do not assume an automated Astra connection. Do not
begin bulk collection, buy data, change a live workflow or finalise the source plan while the review
is outstanding.

Exit criteria: the package is delivered and its path, hash and status are recorded. Status becomes
`AWAITING_ASTRA_REVIEW`.

### Stage 3 — INCORPORATE THE CONFIRMED SPECIFICATION

Store Astra's return verbatim, then record a resolution for every requirement: accepted, corrected,
omitted, added, or still unresolved. Apply only the confirmed changes.

For an `ACCEPT_WITH_CORRECTIONS` outcome, issue a new version containing:

1. the review return, with its outcome, date and a provenance note when the full document was not
   supplied;
2. the confirmed specification;
3. a resolution log with exactly one disposition and one attribution per requirement, question and
   ambiguity, attributed to the adjudicator, a subsequent owner instruction or a proposed
   implementation decision;
4. the access checklist that replaces a proposed source plan;
5. the corrected register and config, plus `confirmed.spec.json` and the bounded source-access evidence.

Required corrections to encode when the owner or adjudicator asks for them:

- Every requested session is retained. An `UNKNOWN` status or a failed retrieval changes the session's
  state and reason; it does not delete or block the session package.
- Verified, unverified and combined counts stay separate over the same eligible population. No-call
  and unscorable-label reasons are separate from each other and from retrieval status.
- A retrospective reconstruction is a proposed historical cohort, not an authentic issued forecast.
  A historical system receipt may remain `UNKNOWN` where public first availability is established.
  Authentic replay and prospective shadow are never pooled into its combined results.
- The requested period is recorded separately from achieved coverage. Do not auto-select an
  availability-driven window.
- Prepare source adapters independently where possible. Unresolved model coefficients are not a
  universal collection blocker, but an adapter may not use an unconfirmed source or invent a value.

- The confirmed specification becomes a **versioned build input** (new version number, never an
  in-place edit).
- Ambiguities Astra leaves open stay open and stay blocking where they are indispensable.
- If access or files are still needed, list exactly what is required (publisher, series, date
  range, frequency, vintage archive, licence) in the access checklist and continue only independent
  preparation: schema, validators, fixtures, queries and UI wiring that consume no unconfirmed data.
- Never treat "Astra did not mention it" as approval.

Exit criteria: a confirmed specification, a resolution log with complete coverage, an access checklist
and an exact list of supplied or still missing access. Only then may the source plan be confirmed and
collection start.

### Stage 4 — BUILD THE DATASET

1. Confirm access and licence for every source before fetching.
2. Build the collection/import workflow (n8n for live collection, repository importers for bulk
   history) from configuration, not from hard-coded series lists.
3. Collect in bounded, resumable, idempotent runs with a manifest per run.
4. Normalise, tidy and validate: units, calendars, timezone offsets, duplicate keys, revision tags.
5. Store raw and derived layers in Supabase with provenance, and expose the dataset through the
   existing Historical data interface.
6. Produce a QA report: coverage, gaps, failures, exclusions, version ids and hashes.

Exit criteria: the dataset is reproducible from the manifest, validators pass, and the coverage
report states verified, unverified and combined counts separately.

### Stage 5 — OPERATE AND RERUN

Reruns are safe and versioned: stable natural keys, upserts that cannot overwrite a prior vintage,
separate run ids for retrospective work, and an immutable record of what each run read. A source
correction creates a new vintage; it never rewrites a past observation or a past score.

## 4. Required safeguards and how they are implemented

| Safeguard | Implementation rule |
|---|---|
| Previous release still current ≠ missing | Explicit observation status: `PUBLISHED_CURRENT`, `NOT_YET_PUBLISHED`, `PREVIOUS_RELEASE_STILL_CURRENT`, `MISSING_AT_SOURCE`, `RETRIEVAL_FAILED`, `REVISED`, `UNKNOWN`. `UNKNOWN` is never encoded as zero, `NO_EVENT` or "no surprise". |
| Publication timing preserved | Every record carries the clock chain: observation time, scheduled release and schedule vintage, actual release, first publicly obtainable, vendor dissemination, local ingestion, revision time. |
| Historical versions preserved | Immutable payload hash per retrieval, revision tags, first-print vs revision fields kept separate, vintage-aware storage. |
| Failures and gaps flagged | A failure row per source/date/run with the reason and the attempted URL/request id; no silent skip. Unresolved gaps stay in the QA report until corrected. |
| Incomplete days retained | Never drop a day because one input is missing. Report verified, unverified and combined counts over the same eligible population, and keep target-data exclusions separate from model abstentions. |
| Never fabricate | No interpolation, forward fill, proxy substitution or model-memory completion to satisfy a missing requirement. A missing value stays missing and the affected feature/row is marked invalid. |
| No future leakage | Every derived value must be computable from inputs with a first-available time at or before the decision instant. Validators reject any record whose value depends on a later publication. |
| Safe reruns and resume | Bounded windows, checkpoint per source/date, idempotent natural keys, run manifest, no partial-write visibility. |
| Versioned datasets | A dataset version names the confirmed spec version, source plan version, feature/transform versions and code commit. Published versions are immutable. |

Additional rules:

- A previous release that remains current is a **valid observation with an age**, not a gap. It must
  be labelled as such, with its own observation date, so a model or reviewer can see that no newer
  release exists.
- Session status is four independent fields, never one combined enum: `input_completeness`,
  `input_verification`, `decision_status` and `label_availability`. An incomplete input does not prevent
  a directional call or a scorable label; a complete input does not guarantee a call or a label. A
  no-call is a decision state, an unscorable label is a target state, and neither is an input state.
- A closed-market daily observation can be valid but aged. Elapsed time alone does not prove
  invalidity; the per-source age-for-purpose rule decides.
- Optional inputs that fail are quarantined and logged. A required input that fails invalidates the
  feature or the row; it is never replaced with zero, a different horizon or a different instrument.
- Data licensing and redistribution are part of the source plan, not an afterthought. Licensed rows
  stay outside Git when the licence requires it; the committed record carries the request, hash,
  coverage and rights note.
- Record rights in four separate lanes: retrieval/private research, storage in the warehouse, public raw
  redistribution and publication of derived results/status. Do not make public raw redistribution a blanket
  prerequisite for private collection, and do not treat a public page read as a storage or publication right.
- Separate a publisher's current release schedule from historical availability. A current publication time
  does not prove every historical release time or a vintage, and one matching observation does not establish
  full-history equivalence.

## 5. Validation the pipeline must run

- schema validation of every import bundle;
- natural-key and duplicate checks (same series/source/time/vintage must not double-count);
- as-of validation: no publication, revision or ingestion timestamp after the decision instant;
- monotonic clock validation: observed ≤ published ≤ first obtainable ≤ disseminated ≤ ingested
  where each clock exists, and explicit `null` where it does not;
- calendar validation: expected observation dates, holidays, reschedules and DST offsets;
- coverage and reconciliation: requested vs retrieved vs valid vs derived vs published counts;
- reproducibility: rebuild from the manifest and compare hashes;
- negative tests: a fabricated value, a future timestamp, a proxy substitution and a silently
  dropped day must each fail the validator.

A dataset is not "complete" because a row exists. It is complete for a declared purpose when every
required field passes identity, lookback, freshness, clock and revision checks for that purpose, and
the report states the purpose it was checked against.

## 6. Assignment folder contract

```
docs/data-gatherer/assignments/<assignment-id>/<spec-version>/
  01_REQUIREMENTS_REVIEW_PACKAGE.md     # the deliverable for Astra
  requirements.register.json            # machine-readable extraction and resolution
  assignment.config.json                # configuration, unresolved values explicit
  02_ASTRA_REVIEW_RETURN.md             # verbatim return or relayed outcome, added after review
  03_CONFIRMED_SPECIFICATION.md         # confirmed build input, new version
  04_RESOLUTION_LOG.md                  # one disposition and attribution per register entry
  05_SOURCE_ACCESS_CHECKLIST.md         # practical access, sample and evidence requests
  06_SOURCE_ACCESS_EVIDENCE.md          # bounded read-only findings, samples and hashes
  confirmed.spec.json                   # machine-readable confirmed specification
  acquisition/                          # manifests, receipts, samples, failure log
  qa/                                   # coverage, validation and reconciliation reports
```

Guidelines:

- New assignment, new folder. Never reuse another asset's folder or config.
- New spec version, new version folder. Prior versions stay readable and unedited.
- The register is the single machine-readable list; the markdown package is the human-readable
  argument. Both are versioned together and checked for consistency.
- `docs/data-gatherer/README.md` indexes live assignments and their state.

## 7. Review package requirements (Stage 2)

The package must be understandable without the repository and without this file. It contains:

1. **Source identity** — title, date, version, registry ids, hashes, the document's own stated scope
   and status, and what was actually read.
2. **Extracted requirements** — grouped, referenced, with candidate vs required sources separated.
3. **Unresolved questions** — numbered, each tied to the requirements it blocks.
4. **Proposed dataset structure** — tables/fields, keys, vintages, provenance and the interface that
   will expose it.
5. **Backtest-period configuration** — the allowed modes, what is unresolved, and why no dates are
   invented.
6. **Existing data and limitations** — file/table, coverage, identity, clock, vintage, licence and
   what it cannot prove.
7. **Decisions requested** — exactly what the reviewer must confirm, correct or supply, and what is
   explicitly out of scope.
8. **Manifest** — path and sha256 of every package file.

## 8. Change control and handover

- Gate status is recorded in three places: the assignment's `assignment.config.json`,
  `docs/data-gatherer/README.md`, and the session handover.
- Any confirmed-spec change bumps the spec version and creates a delta log. No silent edits.
- No bulk collection, live workflow change, Supabase schema change or Historical data interface
  change before the review gate is passed.
- At the end of every session, update `docs/SESSION_NOTES.md` with: assignment, stage, gate status,
  artefacts and hashes, decisions outstanding, and the single next action. Update
  `docs/CURRENT_TASK.md` when the active task changes and `docs/ACTIVE_MILESTONE.md` when the
  milestone checkpoint moves.

## 9. New-asset checklist

1. Create a new assignment folder and config; copy no values from another asset.
2. Read the source document end to end and record its identity and hashes.
3. Extract requirements and register them; flag ambiguity instead of resolving it.
4. Inventory existing data, naming what it cannot prove.
5. Write the review package and stop at the gate.
6. After confirmation, version the confirmed specification and list exact access needs.
7. Build, validate, store, expose.
8. Record the handover and the next action.
