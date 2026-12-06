# DGS2 full-window collection and the operation identity guard — 2026-12-06

**Backtest:** USD 25-factor backtest · **Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Candidate:** `USD-L1-LONDON-PIT-CONDITIONAL` · **Model:** `usd-layer1-challenger-v1`
**Requirements:** `requirements.register.json`, sha256 `7ed23d1d9b83e1641299e29ca88aec672dbca2e28993f42e1a7c758c2b31eab2`, 62 requirements over 25 chains
**Window:** 2024-12-01..2026-11-30, 521 session starts, first eligible 2024-12-02
**Authority:** `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` (owner instruction of 2026-12-05): deployment, network collection and storage as version 4 for the DGS2 component, existing access only.

This record covers four things that were separate before and are separate here: the operation identity guard,
the full-window DGS2 collection, the storage reconciliation, and the review package for the other factors.
Nothing in it is a source approval, a readiness claim or an accuracy claim.

---

## 1. What was already stored, and what is reusable

A fresh read-only inspection of Supabase was taken at **2026-12-06T14:00:41.929Z** and its content digest is
`543e2394…`. Two different statements are being made, and they are kept apart on purpose:

1. **The live read is the evidence.** At 14:00:41Z a process queried storage and returned that digest. That is a
   measurement of storage at that instant.
2. **Re-running the script over the saved file is not evidence about live storage.** `--check` recomputes the
   digest from the committed snapshot and proves only that the file has not been edited since. A saved snapshot is
   reproducible forever; live storage is not, so the timestamp is recorded beside it and the read is repeated
   whenever a later statement depends on it (the second read is in §2).

The table below is the **14:00:41Z measurement**, not a description of storage now: the version-4 collection of §2
wrote 521 packages and 1,044 evidence rows after it was taken. Counts in it must not be quoted as current.

| Table | Rows | What it meant for this backtest |
|---|---|---|
| `historical_macro_series` | 8,004 (7 series) | **Reusable only after identity and clock checks.** 3,172 rows fall inside the window; DGS2, VIX, `DFII10`, `BAMLH0A0HYM2` and `DTWEXBGS` are the series the register names. Per-factor state is in the central inventory. |
| `historical_price_series` | 7,895 (8 instruments) | Same caveat. 3,793 rows inside the window; the official ICE DXY cash index is **not** among them. |
| `historical_economic_events` / `economic_events` | 107 / 274 | Event metadata, not a dated calendar archive. |
| `historical_source_manifests` | 19 | Provenance rows; the DGS2 run reuses `FRED macro daily USD`. |
| `data_gatherer_session_packages` | 18 | Six sessions at each of dataset versions 1, 2 and 3, all for 2026-11-23..2026-11-30. **Preserved, not overwritten.** |
| `data_gatherer_source_observations` / `data_gatherer_availability_evidence` | 19 / 38 | The version-3 evidence behind those six sessions. |

The **saved snapshot is a measurement, not a promise**: live storage can move after it is taken, which is why the
inspection time is recorded beside it and why the same script can be re-run. The three commands do different things
and none of them writes:

| Command | What it reads | What it proves |
|---|---|---|
| `node scripts/inspect_data_gatherer_storage.js --print` | live Supabase, nothing else | what storage holds at the moment it runs; prints a content digest and writes no file |
| `node scripts/inspect_data_gatherer_storage.js --check` | `inventory/usd-25f-storage-snapshot.json` | the committed file is internally consistent and digest-stable — **nothing about live storage** |
| `node scripts/inspect_data_gatherer_storage.js --check --after` | `inventory/usd-25f-storage-after-v4.json` | the same, for the post-collection file — **nothing about live storage** |

Reuse rule applied: a stored series is reusable only where the inventory records an **identity match** to the
register's own variable. Where the stored series is a *prohibited substitute* (the register names five, and
`dxy_level` and `eurusd` are stored), it stays unusable for this backtest however complete it looks.

---

## 2. What was newly collected

**Dataset version 4, one run, 521 sessions.**

| Field | Value |
|---|---|
| Run id | `23402d5c-e217-4721-ac1d-fc66b167b34b` |
| Run key | `dgs2\|v0.1.2\|ALFRED_VINTAGE_SWEEP\|2024-12-01..2026-11-30\|36c6a744103d7a85176b6d4cc72618bb279040d1` |
| Source | FRED DGS2 (H.15 release 18) with ALFRED vintage evidence, three reads |
| Request bound | `realtime_end` 2026-11-30, closed by the last session's 05:00 Europe/London input cutoff |
| Sessions | 521 (2024-12-02..2026-11-30) |
| Packages | 521 at `package_version` 4 |
| Observations | 522 (498 numeric, 24 null as published) |
| Availability evidence | 1,044 rows **written by this run** (the 38 stored earlier are preserved, so storage then held 1,082) |
| Checkpoints | 521 |
| Payload | 12,645,067 bytes, sent as 9 batches |
| Session statuses | 473 `PUBLISHED_CURRENT`, 48 `PREVIOUS_RELEASE_STILL_CURRENT` |
| First session | 2024-12-02, priced off the 2024-11-29 release (warm-up observation, **not** a scored session) |
| Last session | 2026-11-30, priced off the 2026-11-27 release |

**Warm-up.** The session list is the register's own 521 sessions; the observation range starts seven calendar days
earlier so the first sessions have the prior observations their lookbacks need. Warm-up observations appear in the
payload and in the packages, and are never counted as sessions.

**Duplicate prevention, measured.** The same command was run a second time: `packages_inserted: 0`,
`packages_skipped: 521`, identical `run_key`, 9 batches, exit 0. The deployed workflow was run again through its
webhook (execution 7636) and likewise stored nothing new. A repeat of a stored window is a replay.

**Two design changes were needed, both recorded here:**

1. **Batched ingest.** The first attempt sent all 521 packages in one call and the database refused it with
   `57014 canceling statement due to statement timeout`; nothing was written. The payload is now sent in batches of
   60 packages that all carry the same run receipt. The RPC records `observations_seen` and `packages_built` from
   that receipt rather than from the batch it is handed, so the stored run still describes the whole dataset, and
   the final batch's receipt reports the cumulative `packages_stored`.
2. **A bounded evidence window per package.** Versions 1-3 carried every row the slice read in every package. For
   521 sessions that is 170 MB of repeated observation rows. Version 4 carries, per package, the observations from
   30 days before its session plus a 7-day forward margin (so "not yet published" stays distinguishable from
   "missing at source"). Which value a session uses is unchanged: the selection still sees every released row inside
   that window. The run receipt records `evidence_window_days: 30` and the rule it applies.

Storage after the collection, read at **2026-12-06T16:05:00.372Z**, digest `4c617b21…`
(`inventory/usd-25f-storage-after-v4.json`): 539 package rows (18 old + 521 new), **521 current packages**,
541 source observations, 1,082 availability evidence rows, 4 ingestion runs. Versions 1, 2 and 3 are untouched.

**The two counts reconcile, they do not contradict.** §1 measured what was stored before this run; the numbers
above measure storage after it, from a different query, and each difference is the rows this run added to rows
that were already there: 19 + 522 = 541 source observations, 38 + 1,044 = 1,082 availability evidence rows,
18 + 521 = 539 package rows (521 of them current, because version 4 is the only selectable version and the older
rows are kept for the record). Read "1,044" as *written by run `23402d5c-…`* and "1,082" as *held by storage
afterwards*; neither number is a coverage statement.

**That storage statement re-measured, not replayed.** A second live read-only inspection was run on 2026-12-06 at
**17:15:21Z** (`node scripts/inspect_data_gatherer_storage.js --print`, which writes no file) and returned the same
content digest `4c617b21…`: 539 package rows, 521 current packages, 541 source observations, 1,082 evidence rows,
4 ingestion runs, 521 rows in `data_gatherer_runs`. The two reads at 16:05:00Z and 17:15:21Z are separate queries
against Supabase, so the post-collection state is evidenced by a read taken after the refusals of §4, not inferred
from the saved file.

---

## 3. Command-line protection

`lib/data_gatherer_identity_core.js` is the contract; `lib/data_gatherer_identity.js` resolves it from the
assignment's own three files. `scripts/run_data_gatherer_dgs2_first_slice.js` calls the guard as the **first**
statement of `buildLiveSlice()` and again in `persistSlice()`, before any credential is read, any request is sent
and any row is written.

| Condition | Refusal |
|---|---|
| a partial identity (for example `--model` alone) | `MISSING_IDENTITY` |
| a different model (`usd_candidate_25f_v1`, `usd_l1_25f_h1`, `USD-L1-25F-H1-v0.1.0`, …) | `WRONG_MODEL` |
| a different assignment or version | `WRONG_ASSIGNMENT` / `WRONG_VERSION` |
| a different asset or candidate | `WRONG_ASSET` / `WRONG_CANDIDATE` |
| a swapped requirement register digest or version | `WRONG_REQUIREMENTS` |
| a window outside 2024-12-01..2026-11-30, or a start after its end | `OUT_OF_PERIOD` |
| a slice definition naming another assignment or period | `WRONG_ASSIGNMENT` / `WRONG_PERIOD` |

Refusal is explicit and printed as `refused (<CODE>): …`; nothing is defaulted and no other model is selected.

**Zero provider requests, zero writes, proved.** `tests/data_gatherer_identity_guard.test.js` passes a counting
`fetchImpl` into the real entry point and asserts the call count is **0** for a wrong model, a partial identity, an
out-of-period window, a swapped register digest and a wrong version — and again for the write path. 14 of 14 pass. The same refusals were then taken on the deployed workflow rather than
only on the command line, and the two proofs are reported separately: the command-line suite counts `fetchImpl`
calls, and the n8n executions of §4 are read out of n8n itself.


---

## 4. Deployed n8n protection

A second workflow was built from the same code and deployed, rather than widening the frozen first slice:

| Field | Value |
|---|---|
| Workflow | `Data gatherer - DGS2 full window (version 4, manual)` |
| Id | `z86AFKZOhXoE3VxU` |
| Trigger | manual + one header-auth webhook `/webhook/data-gatherer-dgs2-full-window`; no schedule, cron or interval node |
| Deployment | created, updated with the rebuilt definition and activated by this lane on 2026-12-06; `updatedAt` 2026-12-06T16:02:56.393Z |
| Definition match | all 14 nodes compare equal between the deployed definition and the committed file (type + code hash) |
| Manifest | `automation/n8n/data-gatherer-dgs2-full-window.manifest.json` records the identity, the deployment and the executions |

The guard is a **node in the graph**, not a check inside the builder: the plan node is the only successor of both
triggers, and every `httpRequest` node is downstream of it. The plan node asserts the embedded identity and the
definition, then compares whatever identity the caller states (at `body.identity` for a webhook) with its own. The
build node asserts the identity again immediately before the slice is built, and the chain is
build → chunk → persist → receipt.

**Executions, read back from n8n** (re-read live on 2026-12-06 at 17:15Z, not taken from a saved file):

| Execution | Request | What ran | Result |
|---|---|---|---|
| 7636 | empty body | the whole workflow | success: collected the window through n8n, skipped all 521 stored packages |
| 7637 | full identity, wrong `model` | webhook + plan node **only** | error: `model was stated as "usd_l1_25f_h1" but this assignment resolves to "usd-layer1-challenger-v1"` |
| 7638 | partial identity (`model` only) | webhook + plan node **only** | error: `a partial identity was stated (model); state all of … or none` |

Both workflows were read again while this was checked: `z86AFKZOhXoE3VxU` reads `active: true`, 14 nodes,
`updatedAt 2026-12-06T16:02:56.393Z`; the frozen first-slice workflow `Bt1TfA0XXUNqiysi` still reads `active: true`,
13 nodes, `updatedAt 2026-12-03T06:47:30.452Z`, with only its manual trigger and its header-auth webhook — no
schedule, cron or interval node in either. Neither was deactivated: an active webhook with no schedule is the
deliberate on-demand deployment recorded on 2026-12-03, and the guard of §3–§4 is what makes it safe to leave up.

The execution data is the proof of "zero provider requests, zero writes": `resultData.runData` for 7637 and 7638
contains exactly two nodes, and neither is an HTTP node, so no ALFRED read and no ingest call happened. Storage
counts were unchanged after both (539 packages, 521 current, digest `4c617b21…`).

Storage counts were re-measured after both refusals, at 17:15:21Z, instead of being inferred: the content digest is
still `4c617b21…`, with 539 package rows and 521 current packages (§2).

One real defect was found and fixed by doing this: the first deployed version read identity claims from the top
level of the item, but n8n's webhook trigger hands over `{ headers, query, body }`. A caller's claim was therefore
ignored and the workflow ran anyway (execution 7636 in its first form). The plan node now reads `body` when present,
`tests/data_gatherer_identity_guard.test.js` covers that envelope shape, and the deployed definition was updated
before the refusal tests above were taken.

---

## 5. The code path that introduced the H1 classification, and the change that removed it

**How it entered v1.** The first inventory builder derived its "what exists" column from
`backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json` and `rows.json` (and, in one iteration, the
`backtesting-screen-v1.json` coverage counts). Those files declare **nine inputs** and publish H1's own coverage
counts. Reading them made another model's input list the source of truth for this assignment's requirements, so
editing or deleting H1 files could move this backtest's classification — and did.

**What removed it.** `scripts/build_usd_25f_central_inventory.js` now derives every requirement from the
assignment's own `requirements.register.json` (62 requirements, 25 chains) and every storage statement from a
value-free snapshot, and it reads no H1 artefact at all. `lib/data_gatherer_identity_core.js` names the H1 package,
the H1 panel path, `h1.coverage` and `backtesting-screen-v1.json` in `FOREIGN_MODEL_PATHS` and
`assertOwnRequirementSource()` throws `FOREIGN_REQUIREMENTS` on any read of one.

**The regression that keeps it removed.** `tests/usd_25f_central_inventory.test.js` copies the repository into a
clone with **no `backtester/` directory**, plants a mutated H1 `inputs.json` in it, rebuilds, and requires the
identical record and the same `inventory_sha256` (`bb0e6247…` on the committed inventory, alongside
`coverage.session_grade.measured_at_utc`). Removing or changing H1 files cannot alter this backtest's
requirements or inventory classification.


---

## 6. The other factors

`11_ASTRA_SOURCE_REVIEW_PACKAGE.md` (generated by `node scripts/build_usd_25f_astra_package.js`) answers the
per-factor questions the review needs, for all 25 factors: what the source document requires, what compatible data
already exists, the recommended source and its evidence, what access and coverage are verified, what remains
missing, the exact open question, and the next action with its owner. It separates identification, approval,
collection, storage and readiness, and it quotes the decision sheet's own FACT / PROPOSAL / OWNER classes rather
than promoting a proposal to a fact.

**Question coverage, measured.** All 25 sections carry the seven review elements — what the source document
requires, what compatible data already exists, the recommended source with its evidence, what remains missing, the
exact question, and the next action with a named agent — and a test now pins that. What is *not* complete is the
register: **21 of the 25 factors are tied to a numbered question** (`Q-01`…`Q-15` in the register's
`unresolved_questions`), and **4 — `F9`, `F14`, `F17`, `F20` — have no open question recorded at all**. The package
states that in each of those four sections and counts them in §4 of the package, and it does not invent a question to
fill the space: writing one is Astra's or the owner's act, and a fabricated question would be the same defect class
as the H1-era inventory that let a model decide what the assignment required. Their review therefore starts with
"what is the question", not with "which source".

**Unresolved requirements are unchanged.** The register still holds 25 `FIXED`, 36 `UNRESOLVED`
and 1 `CONDITIONAL` requirement; the DGS2 component satisfies the *collection* of one series, not the four register
requirements that read it (CH-F2, CH-F3, CH-F18, CH-F21), and none of them is marked resolved. The label (TGT-01..
TGT-03) is still absent: no official ICE DXY index is stored, and the five prohibited substitutes stay prohibited.

**A completed DGS2 component is not readiness.** `is_complete_dataset` stays false on every package, the 521
packaged sessions are **0 of 521 ready mornings** until every declared input exists and is verified, and
`input_verification` is `PARTIALLY_VERIFIED` throughout because the intraday H.15 clock is not source-verified.

---

## 7. Side effects of the earlier verification invocation

`npm run verify:usd-l1-test-selection` was run once earlier in this sequence. Its remote effects, read back:

- It **activated** the `USD Layer 1 - paired controller (Cloud)` workflow for the duration of the run and
  **deactivated** it in its `finally` block; the workflow reads `active: false` now.
- Its webhook calls produced executions **7634** (`USD Layer 1 - Challenger v1 (Cloud adapter)`) and **7635**
  (`USD Layer 1 - Fixture - constant USD bullish …`), both at **2026-12-06T14:22:00Z**, both `success`.
- It rewrote its local output file, which was reverted with `git checkout --`. **Restoring the local file does not
  undo remote effects**: the two executions and the activate/deactivate pair remain in n8n's record and are listed
  here rather than hidden.

No workflow was deleted, no schedule was created, and the DGS2 workflows were not touched by that invocation.
It is not run again in this work: its `tests=four_markets` assertion no longer matches the seven markets the
selector returns, which is a separate defect and not part of this backtest's scope.

---

## 8. What the dashboard should read

| Question | File |
|---|---|
| Which backtest, which model, which window | `inventory/usd-25f-central-inventory.json#assignment`, `#identity`, `#window` |
| What exists per factor, and in which state | `inventory/usd-25f-central-inventory.json#factors` |
| Which factor is blocked by which decision, and what is missing | `inventory/usd-25f-central-inventory.json#collection_gaps`, `#decisions` |
| What the identity guard refuses, and where | `inventory/usd-25f-central-inventory.json#identity`, `lib/data_gatherer_identity_core.js` |
| What was stored before this collection | `inventory/usd-25f-storage-snapshot.json` (digest `543e2394…`, observed 2026-12-06T14:00:41Z) |
| What the collection added | `inventory/usd-25f-storage-after-v4.json` (digest `4c617b21…`, observed 2026-12-06T16:05:00Z) |
| The review questions and their owners | `11_ASTRA_SOURCE_REVIEW_PACKAGE.md` |
| The deployed full-window workflow and its executions | `automation/n8n/data-gatherer-dgs2-full-window.manifest.json` |
| The frozen six-session first slice | `automation/n8n/data-gatherer-dgs2-first-slice.manifest.json` |

Status vocabulary, unchanged: `planned`, `fetching`, `partial`, `complete`, `missing`, `blocked`, `failed`. A field
that is absent is published as "Not yet reported", never as zero, and an unresolved requirement or unfinished
collection stays visible rather than blocking the panel from rendering.

**Two observation times, not one.** The inventory is derived from `usd-25f-storage-snapshot.json` (observed
2026-12-06T14:00:41Z), so its `coverage.session_grade` block names that file in `measured_from` and carries the
instant in `measured_at_utc` beside the six-session count, and its `why` says the count is a measurement rather than
a current total. The post-collection counts (539 package rows, 521 current, 541 observations, 1,082 evidence rows)
come from `usd-25f-storage-after-v4.json` (observed 16:05:00Z, re-measured at 17:15:21Z — live reads, §2). The
inventory is deliberately **not** rebuilt over the later snapshot: its per-factor `storage_state` describes the
*stored series* in `historical_macro_series`, which the collection did not touch, and folding 521 packages into it
would let a package count read as coverage. Quote the inventory for classification and the after-snapshot for
package counts.

---

## 9. Reproduction

```
node scripts/build_data_gatherer_dgs2_workflow.js                        # first slice (versions 1-3)
node scripts/build_data_gatherer_dgs2_workflow.js --target full-window   # version 4
node scripts/build_data_gatherer_dgs2_workflow.js --target full-window --check
node scripts/run_data_gatherer_dgs2_first_slice.js --window full --package-version 4 --persist
node scripts/inspect_data_gatherer_storage.js --print
node scripts/inspect_data_gatherer_storage.js --check
node scripts/inspect_data_gatherer_storage.js --check --after
node scripts/build_usd_25f_central_inventory.js --check
node scripts/build_usd_25f_astra_package.js --check
npm run test:data-gatherer-dgs2        # 115 tests
npm run test:usd-l1-platform           # 92 tests, the inventory and the Astra package included
npm run verify:dataset-identity        # the v4 seal, reproduced over its own 521-session scope (§9)
node --test tests/data_gatherer_identity_guard.test.js   # 14 tests, the command-line guard
```

`--check` and `--print` are not interchangeable: `--check` compares a committed file against its own bytes and
proves file integrity only, `--print` queries live storage and writes nothing, and only `--print` can say what
storage holds now (§1). The same separation applies to the guard: `tests/data_gatherer_identity_guard.test.js`
counts `fetchImpl` calls on the command line, while §4's evidence is the node list read back from n8n — neither
proof substitutes for the other.

**The dataset seal now covers the full window.** `seal_dataset_version.js` used to derive the version from the
packages inside its own window, and that window was the six-session first slice (2026-11-23..2026-11-30), so it
looked for `datasets/front.v4.seal.json` under a six-package scope and refused with
`no seal at datasets/front.v4.seal.json`. The tool now takes `--window full`, records the scope it sealed (the
window, the declared session set, the stored count, duplicates, missing and extra sessions, the reproduced digest
count and the ingestion run), and checks live storage against that scope instead of against a default window. It
was extended first and written second:

| Check before writing | Result |
|---|---|
| Stored packages inside 2024-12-01..2026-11-30 | **521**, all `package_version` 4 |
| Declared sessions for that window (`listSessionDates`) | **521** |
| Stored vs declared | 0 missing, 0 extra, 0 duplicate sessions |
| Stored `content_sha256` re-derived from each document | **521 of 521** reproduce |
| Ingestion runs behind the set | **1** — `23402d5c-e217-4721-ac1d-fc66b167b34b` |
| Session set against the deployed workflow's own 521-session manifest | **identical** |
| Run row | `observations_seen` 522, `packages_built` 521, `packages_written` 521 |

Only then was `datasets/front.v4.seal.json` written: `identity_sha256 a0ec8618…`, `manifest_sha256 1f640b22…`,
521 packages, session set `96894af3…`. `datasets/front.v3.seal.json` is byte-unchanged and carries no scope block,
which is correct for a seal written before scopes were recorded. The three checks are separate commands because
they answer three different questions:

```
npm run verify:dataset-identity                          # the sealed version, over its own 521-session scope
npm run verify:dataset-identity-subset                   # are the six first-slice packages still in the sealed set?
npm run verify:dataset-identity-earlier                  # are the version-1..3 rows still stored as they were sealed?
```

**One earlier claim in this document was wrong, and the tool found it.** The first version of this section said the
six sessions "reproduced byte for byte" under version 4 with "the same six package ids and the same content digest
as version 3". They do not. The version-4 packages carry a bounded 30-day evidence window while versions 1-3
carried every row the slice read, so for those six sessions the version-4 package id, content digest and
source-content digest all differ. What is true — and now measured rather than assumed — is that the version-3 rows
are still stored unchanged: `--earlier` reproduces `front.v3.seal.json` from six archived version-3 rows with 6 of
6 digests intact, and reports it as superseded in the current view by version 4. A seal fixes bytes; a newer
version supersedes a session without erasing what the older version wrote.

**The sealed set exports, and four sessions cannot compute the declared change.** `node scripts/export_engine_input_dataset.js`
widens its read to the sealed scope, re-derives every digest and refuses a drifted row: 521 packages read, **521
hashes reproduced**, seal status `SEALED_IDENTITY_REPRODUCED`. The engine-input records carry a value for **517 of
521** sessions. The four without one are 2024-12-02, 2024-12-03, 2024-12-04 and 2024-12-05, and the reason is not a
missing source value: the declared transform needs six observations behind the reading, and the warm-up the
collection used starts seven calendar days before the first session, so those four sessions have 2, 3, 4 and 5
preceding observations respectively. Each record names the absence in `value_absent_reason` rather than filling it.
Repairing it means collecting more warm-up as a **new version**, which is not authorised here; it is recorded as an
open item with that recommendation.

**The other providers were audited, not collected.** `docs/data-gatherer/PROVIDER_ACCESS_AUDIT_20261206.md` records
one bounded read-only probe per provider route (FRED and ALFRED active, OANDA and Alpha Vantage active, Treasury,
Cboe and Bundesbank public, the Forex Factory RapidAPI host `NOT_ENTITLED`), separates "credential exists" from
"entitlement active", and maps all 25 factors to the access that actually exists. Nothing was purchased or
subscribed to produce it.


A re-run of the collection command is a replay: it reports `packages_inserted: 0` and `packages_skipped: 521` and
writes nothing. `collection` in this document means "a stored package exists for a session"; it does not mean
"verified", "ready" or "scored". The deployed workflow behaves the same way — a second webhook call (execution 7636)
stored nothing new either, for the same reason.
