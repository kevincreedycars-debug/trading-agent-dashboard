# Data Gatherer Assignments

This folder holds document-driven data-gathering assignments. The reusable workflow and hard rules
are in [`DATA_GATHERER_AGENT.md`](DATA_GATHERER_AGENT.md). Every assignment is configuration; no
asset, model, period, factor count, release family or source list is a built-in default.

## Assignment index

| Assignment | Version | Asset | Target | Period mode | Gate | Review package |
|---|---|---|---|---|---|---|
| `usd-l1-london-pit-conditional` | v0.1.1 | USD | ICE DXY (unverified) | `REQUESTED_RANGE_PENDING_CONFIRMATION`, bounds pending | `ASTRA_CONFIRMED` with corrections; source plan `PROPOSED_PENDING_SAMPLE_VERIFICATION` | `assignments/usd-l1-london-pit-conditional/v0.1.1/01_REQUIREMENTS_REVIEW_PACKAGE.md` |
| `usd-l1-london-pit-conditional` | v0.1.0 (superseded, preserved) | USD | ICE DXY (unverified) | `AVAILABILITY_DRIVEN`, dates unresolved | `AWAITING_ASTRA_REVIEW` | `assignments/usd-l1-london-pit-conditional/v0.1.0/01_REQUIREMENTS_REVIEW_PACKAGE.md` |

v0.1.1 has passed the review gate with corrections, and every register entry has a disposition and an
attribution. No source plan has passed the source-confirmation gate: no source, licence, sample or
redistribution right is confirmed. `06_SOURCE_ACCESS_EVIDENCE.md` records the bounded 2026-12-01 access
findings and hashes, including the Trading Economics point-in-time route, ICE DXY acquisition options, the
BLS 2013 calendar-reschedule evidence and the four-lane rights matrix; it is evidence, not approval. No bulk
collection, source-plan finalisation, live workflow change, schema change or interface change is authorised.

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
node --test tests/data_gatherer_package.test.js tests/data_gatherer_source_adapters.test.js
```

The check validates every assignment under `assignments/`: required files, configuration consistency,
period mode, gate locks, requirement ids, chain coverage, question and ambiguity references, the
"no value on an unresolved requirement" rule, full resolution coverage with a known attribution when a
review has returned, the four independent session-status fields, and that the review package mentions
every register entry. The adapter tests exercise FRED/ALFRED, Treasury, Forex Factory and the official
DXY guard with fixtures; they do not call the network. The check is read-only.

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
