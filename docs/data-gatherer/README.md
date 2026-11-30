# Data Gatherer Assignments

This folder holds document-driven data-gathering assignments. The reusable workflow and hard rules
are in [`DATA_GATHERER_AGENT.md`](DATA_GATHERER_AGENT.md). Every assignment is configuration; no
asset, model, period, factor count, release family or source list is a built-in default.

## Assignment index

| Assignment | Version | Asset | Target | Period mode | Gate | Review package |
|---|---|---|---|---|---|---|
| `usd-l1-london-pit-conditional` | v0.1.0 | USD | ICE DXY (unverified) | `AVAILABILITY_DRIVEN`, dates unresolved | `AWAITING_ASTRA_REVIEW` | `assignments/usd-l1-london-pit-conditional/v0.1.0/01_REQUIREMENTS_REVIEW_PACKAGE.md` |

No assignment has passed the review gate. No bulk collection, source-plan finalisation, live workflow
change, schema change or interface change is authorised.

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
node --test tests/data_gatherer_package.test.js
```

The check validates every assignment under `assignments/`: required files, configuration consistency,
period mode, gate locks, requirement ids, chain coverage, question and ambiguity references, the
"no value on an unresolved requirement" rule, and that the review package mentions every register
entry. It is read-only and needs no network access.

## Adding an assignment

1. Copy no values from another assignment. Create `assignments/<asset>-<short-name>/<spec-version>/`.
2. Write `assignment.config.json` with explicit nulls for unresolved values.
3. Extract the requirements into `requirements.register.json`, with document references and question
   ids for every open point.
4. Write `01_REQUIREMENTS_REVIEW_PACKAGE.md`; stop at the gate.
5. Register the assignment in the table above and in `docs/SESSION_NOTES.md`.
