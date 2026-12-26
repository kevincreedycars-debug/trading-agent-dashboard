# USD 25-factor collection dispatch — 2026-12-21

Research only. **No rule approved, no PA-1 signed, no backtest run, no purchase, no account, no trading action.**
The previous four briefs in `UNSENT_BRIEFS_20261220.md` stay unsent; this pass issues the Data Gatherer's work
through the coordination register and records the consolidated prompt for the Data Gatherer window.

## Records

- `data/usd-layer1-inputs/usd-25f-final-requirements-v1.json` — the 25 finalised requirements and the role
  reconciliation (`node scripts/build_usd_25f_final_requirements.js [--check]`).
- `data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json` — the owner instruction of 2026-12-21 that
  separates source verification and collection from model approval (same builder).
- `data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json` — the dispatch: Data Gatherer phase 4–6 findings,
  the calendar requirement resolved from historical evidence, tasks DQ-01..DQ-08, the published assignment and the
  consolidated Data Gatherer prompt (`node scripts/build_usd_25f_collection_dispatch.js [--check]`).
- `lib/layer1_backtesting/usd_25f_calendar_currency_rule.js` — CAL-RULE-2 in executable form.
- `tests/usd_25f_collection_completion.test.js` — the suite for the records and the rule.
- `data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json` — the table of the 25 factors: required data,
  source on record, coverage over the 521 sessions and remaining gap, issued as DQ-09..DQ-14 under assignment
  `usd-25f-collection-002` (`node scripts/build_usd_25f_factor_collection_table.js [--check]`, guarded by
  `tests/usd_25f_factor_collection_table.test.js`).
- `docs/orchestration/assignments/usd-25f-collection-002.json` — the receipt of the register row as published on
  2026-12-23 under that assignment; `docs/orchestration/assignments/usd-25f-collection.json` is the 2026-12-21
  receipt of assignment 001 and is left as it stands.
- `data/usd-layer1-inputs/usd-25f-v9-engine-connection-v1.json` — the engine's reading of sealed dataset version 9 and
  its intake for the 25 factors (`node scripts/build_usd_25f_engine_connection.js [--check]`, guarded by
  `tests/usd_25f_engine_connection.test.js`; see section 13).
- `data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json` — the decisions that genuinely require the owner, read
  from the board and the collection feed (`node scripts/build_usd_25f_owner_decision_list.js [--check]`, guarded by
  `tests/usd_25f_owner_decision_list.test.js`), with the owner-facing page
  `docs/orchestration/USD_25F_OWNER_DECISIONS_20261223.md` and the unsent Required Inputs note
  `docs/orchestration/REQUIRED_INPUTS_VSC_QUERY_20261223.md` (section 13).

## 1. The six role disagreements, resolved from the original research

The Research Library registers each factor chain with a role (`data/research-library/catalog.json`,
`factor_chains[].factor_role`, repeated on line 107/108 of each chain's stage-3 adjudication prompt). Reconciled:

| Factor | Research Library | Adjudication 2026-11-04 | Request / rulebook v1 | Reconciled |
| --- | --- | --- | --- | --- |
| F3 | direction | direction | counted_elsewhere | direction, counted once with F19 on the one `input:spread` |
| F8 | direction | missing (data state) | direction | direction; the 23-statement FOMC archive is staged, the extractor is OJ-2 |
| F12 | direction | missing (data state) | direction | direction; the admissible instrument is a same-source DXY intraday path, not EUR/USD |
| F13 | abstention gate | missing (data state) | inactive | inactive; diagnostics only, no vote and no gate floor |
| F23 | quality gate | Partial | calendar_window | calendar context, never a vote |
| F24 | regime | missing | calendar_window | calendar context, never a vote |

The other 19 agree already. No requirement changes because of a role resolution except that F12's EUR/USD route is
recorded as not the observation.

## 2. Final requirements for all 25 factors

- 7 `REQUIRED` (F1–F6, F19), 7 `REQUIRED_SOURCE_OWNER_DECISION` (F7, F8, F10, F11, F12, F16, F25),
  2 `REQUIRED_CONTEXT` (F23, F24), 5 `NO_SEPARATE_OBSERVATION` (F9, F14, F15, F18, F20), 1 `INACTIVE` (F13),
  1 `NO_FEED_MODEL_RULE` (F17), 2 `EXCLUDED` (F21, F22).
- 80 observations, 10 shared; 24 model inputs, 10 shared — a shared input is collected once and read by each.
- Research-supported exclusions preserved: F21 and F22 excluded; F9, F14, F15, F18, F20 read-through; F13 inactive.
- Nothing dropped for difficulty: F6, F7, F10, F11, F12, F16 and F25 are retained with their owner decision named.

## 3. The seven lanes as tasks

| Task | Lane (gap) | Owner | State |
| --- | --- | --- | --- |
| DQ-01 | source access (G6) | Strategy owner | owner decision; F5 label and F6 H1-A03 resolved here |
| DQ-02 | clock and vintage (G7) | Data Gatherer | **closed 2026-12-23** — section A accepted (see §10, §11) |
| DQ-03 | model approval (G10) | Owner / Coordinator | pending_not_signed |
| DQ-04 | collection (G5) | Data Gatherer | **closed 2026-12-23** — section B accepted (see §10, §11) |
| DQ-05 | research binding (G8) | Research owner / Astra | partially resolved here |
| DQ-06 | consensus rights | Owner (consensus rights) | owner decision — escalated (payment or licence) |
| DQ-07 | calendar packaging (G11) | Data Gatherer | **closed 2026-12-23** — section C accepted, staged into dataset v9 (see §10, §11) |
| DQ-08 | calendar contract amendment | V2 owner with coordinator | applied 2026-12-22 as H1-A04 (see §9) |

## 4. Collection no longer waits for model approval

`usd-25f-collection-authorisation-v1.json` grants source verification, collection into research-only private
storage and re-validation for the finalised observations whose source and access already exist, under the
owner instruction of 2026-12-21. It approves no rule, signs no PA-1, buys nothing and runs no engine. The request
`usd-25f-collection-request` v1 keeps its fingerprint and its `PENDING_MODEL_APPROVAL` status.

## 5. The Data Gatherer's 2026-12-21 findings, incorporated

- migration `20261124_usd_l1_input_observations.sql` applied through the Management API after the re-run defect
  was fixed (`create or replace view`, data-gatherer commit `284dfc53d`); 0 rows changed; **U12 closed**;
- the gap-only DGS2 workflow `PEaFrqJuUZBxpTYE` is active, daily 06:20 Europe/London, and both probe executions
  stopped at the empty gap (521 requested, 521 stored, 0 provider calls);
- Supabase holdings close at most the 35-session tail of broad and spread for 33 of 35 sessions from stored legs;
  nothing held helps vix, ice, gold, qqq, calendar, F16, F21, F22 or F7/F25;
- the calendar candidate carries 474 of 521 records (397 zero, 76 one, 1 two); under the 24 h bound only 8 are
  eligible and 466 are `stale_or_unproven`;
- the paid RapidAPI subscription covers the window but has no schedule vintage and no consensus as-of time; the
  forward capture covers 2026-12-08..2027-03-08 only (quota 869 -> 865, floor 100); no quota spent, no purchase.

## 6. The calendar validation requirement, resolved from historical evidence

`calendar.max_age_hours: 24` is a rule defect: it measures the archive's capture cadence, not the schedule
version. The D1 pre-cutoff archive proves a capture before the cutoff for all 521 sessions and all four families,
with 474 fully verified and pages stating schedules a median of 161–193 days ahead. **CAL-RULE-2** replaces the
age bound with six clauses — capture strictly before the cutoff, digest verified, non-empty page, stated schedule
covering the session date, publication bound stored beside every release, reschedule recorded under both
schedules. Evaluated on the D1 rows it yields **472 verified and 49 unknown**: the two sessions D1 counted
(2024-12-30, 2024-12-31) are unknown because the BEA page's stated table ends 2024-12-27. Accuracy is stricter,
not weaker. The contract amendment itself is task DQ-08, not applied here.

## 7. Issued through the coordination system

- Worker row `usd-25f-collection`, assignment `usd-25f-collection-001`, status
  `instructions_published_awaiting_worker`, published in the canonical register
  `D:/trading-agent-data-gatherer/docs/orchestration/projects.json` and verified there with
  `node scripts/coordination.js check`; this repository holds a committed receipt of that row at
  `docs/orchestration/assignments/usd-25f-collection.json`. This repository's own copy of `projects.json` is left
  untouched because the collection request embeds it and its fingerprint must stay unchanged.
- Assignment document: `D:/trading-agent-data-gatherer/docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/35_COLLECTION_DISPATCH_20261221.md`.
- Message and consolidated prompt: `D:/trading-agent-data-gatherer/docs/orchestration/AGENT_MESSAGES.md`
  (`## usd-25f-collection`), and `dispatch.data_gatherer_vsc_prompt` in the dispatch record.
- **The transport does not start a window.** No worker was created, no worktree opened and no submission filed;
  paste the consolidated prompt into the Data Gatherer VSC window. The register row moves only on a filed
  submission or a hash-bound reply.

## 8. Judging a filed response before anything is recorded (intake)

The acceptance criteria above are prose in the dispatch record. They are also executable:

- `lib/layer1_backtesting/usd_25f_collection_submission_check.js` and
  `scripts/validate_usd_25f_collection_submission.js` — run
  `node scripts/validate_usd_25f_collection_submission.js <submission.json>` (or
  `npm run validate:usd-25f-submission -- <submission.json>`). The verdict prints as JSON; exit 0 means admitted
  to coordinator review, 1 rejected, 2 unreadable.
- The digests a response must match are hashed at run time from the committed requirement, authorisation and
  dispatch records, so a stale response names a stale record. The response field names it reads are the intake
  contract `RESPONSE_CONTRACT` in that module.
- It refuses: a foreign worker or assignment, a missing `submission_id` or `version`, any boundary claim
  (`rule_approved`, `model_approved`, `pa1_signed`, `dataset_v8_edited`, `purchase_made`,
  `live_trading_touched`, `backtest_run`); **A** — a missing input, a clock not labelled receipted or
  reconstructed, a receipted clock with no receipt, a reconstructed clock with no `reconstructed_from`, a vintage
  with neither a receipt nor an explicit `no_archive` reason; **B** — a closure (`collected`) with no 64-hex
  receipt hash or for a factor DQ-04 does not permit, any fill/default/interpolation/carry-forward, a calendar
  row, a duplicate observation-date, a reason code missing, counts that disagree with the rows; **C** — a session
  claimed verified that CAL-RULE-2 blocks, a session claimed unknown that the rule verifies, an unknown with no
  reason, an empty or unread-back-equal bundle digest, dataset v8 as a staging target.
- It writes nothing, moves no register row and approves nothing: an accepted response is admitted to coordinator
  review only. The issued artefacts — the requirement, authorisation and dispatch records, the register row, the
  receipt and the assignment document — are byte-unchanged by this addition.

## 9. After the research: H1-A04 applied, the ten targets resolved (2026-12-22)

The Required Inputs window returned its Phase 4 mapping of the ten unmapped targets (F7, F8, F9, F12, F13, F16,
F17, F21, F22, F25). The mapping is preserved verbatim at
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/36_PHASE4_DECISION_READY_TEN_UNMAPPED_20261221.md`
(sha256 `bb96ddd0...`). Nothing in this section approves a rule, signs a PA-1, runs a backtest, buys anything or
touches live trading, and the dossier issued on 2026-12-21 — requirement, authorisation, dispatch, register row,
receipt and assignment document — is byte-unchanged.

- **DQ-08 applied — amendment H1-A04 (contract v0.1.4).** `calendar.max_age_hours: 24` is replaced by the
  CAL-RULE-2 schedule-currency requirement. The frozen package stays byte for byte as delivered
  (`inputs.json` `144ae500...`) and its own `verify.js` still passes. In the V2 input path
  `lib/layer1_backtesting/input_validation.js#evaluateCell`, a schedule contract that declares
  `freshness_rule: CAL-RULE-2` has its `fresh` rung decided by the rule instead of an age bound, and a refusal
  carries `schedule_unproven` with the failed clause codes on `schedule_codes`. Every other input keeps the
  declared age bound. The published input status declares the amended contract for that one input
  (`freshness_rule: CAL-RULE-2`, `max_age_hours: null`). Record:
  `data/usd-layer1-inputs/usd-25f-calendar-contract-amendment-v1.json`
  (`1da2fcae...`, rebuilt on 2026-12-23 because the record pins the board register, see section 10), built by
  `scripts/build_usd_25f_calendar_contract_amendment.js [--check]`.
- **BT-102 answered.** The owner's proposed rule — a schedule counts only if published before that morning's
  cutoff, with the publication date stored beside every release — is adopted as CAL-RULE-2: clause C1 requires a
  capture strictly before the cutoff, clause C5 stores the publication bound beside every release and refuses a
  bound that postdates the capture, and the validator names the clause that failed. Board card BT-102 is `done`.
- **Contract item U6 closed** without editing `contract-v1.json` (its digest is pinned by the request): the
  amendment record quotes U6 and records how it is answered.
- **The ten targets resolved, with model approval left open.** F9 carries no separate vote and is read inside
  F1's VIX coordinates; F13 stays inactive; F17 is a model rule with no feed; F21 and F22 stay excluded; F8's
  source is the staged 23-statement FOMC archive and only its labelling rule is a model decision; F12's
  instrument is the dollar index intraday path, not the EUR/USD tape; F7 and F25 share one licensed-consensus
  question (DQ-06); F16 needs a positioning, skew or flow source or a decision to drop it. No factor has an
  approved mapping; five owner escalations remain (consensus licence, DXY intraday source, F16 source, F22
  storage permission, F21 role). Record: `data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json`
  (`e0fc012a...`, rebuilt on 2026-12-23 with the amendment record, see section 10), built by
  `scripts/build_usd_25f_factor_resolutions.js [--check]`.
- **Collection requirements finalised.** F8 moves from `REQUIRED_SOURCE_OWNER_DECISION` to `REQUIRED` (the
  archive is staged; nothing is collected), and the F23/F24 blocker "apply CAL-RULE-2" is replaced by the issued
  calendar package task (DQ-07). The ten collection-permitted observations (F1–F6, F8, F19, F23, F24) wait on no
  model approval; the finalised rows are bound to the v1 record (`f99fb943...`) by digest rather than rewritten.
- **Candidate bundle re-validated under the amended requirement.** On the D1 rows CAL-RULE-2 yields 472 sessions
  verified and 49 unknown (the two sessions D1 counted, 2024-12-30 and 2024-12-31, are unknown under clause C4).
  With the D1 evidence attached as the calendar rows the candidate bundle moves from 0 to 306 ready sessions of
  521 and from 3,759 to 4,231 eligible cells of 4,689; 336 sessions already have the other eight inputs eligible.
  This is a projection: the calendar bundle is not staged (DQ-07) and no factor becomes usable.
- **Derived artefacts refreshed** so every builder reproduces: `backtesting-screen-v1.json` (its file inventory
  lists the five modules added on 2026-12-21 and the two added here), `input-status-v1.json` (adds the
  `schedule_unproven` code meaning; 0 of 521 ready, 3,759 eligible cells, 9 checks passed) and
  `input-reconciliation-v1.json`.

## 10. The filing of 2026-12-22, the four replies, and the intake contract amended (2026-12-23)

The Data Gatherer's `usd-25f-collection` lane answered the dispatch on 2026-12-22: three section responses
(A/DQ-02, B/DQ-04, C/DQ-07) and one escalation (DQ-01, a single item for the seven DXY head sessions), filed
through the coordination mailbox from the canonical root at head `22f08a48c`, recorded in the lane's note
`36_PHASE8_COLLECTION_RECORD_20261222.md` (committed in the data-gatherer repository at `250d73d85`; 13,576 B,
sha256 `6a117b10...`). Nothing in this section approves a rule, signs a PA-1, edits a dataset, purchases anything
or runs a backtest; dataset v8 is untouched and the calendar bundle stays a candidate outside the seal.

- **What was filed, and what was re-hashed here.** Every receipt the four envelopes cite was hashed in the
  data-gatherer root and equals its declared figure: section A receipt 75,050 B `35434fce...`; section B ledger
  3,145,343 B `2ce44a4d...`; section C response 37,371 B `8a360260...`, calendar bundle 5,926,957 B `82a241d6...`
  (472 records), build receipt 34,114 B `f66cb8e1...`, validation receipt 7,973 B `b63d2131...`, D1 archive
  inventory 3,142,444 B `0a46dd5a...`. The one difference is the note itself: the envelopes cite it as 11,282 B
  `c8c15a7a...`, which was the note before its last extension; the note is committed as it stands and the
  difference is recorded in the register row rather than repaired.
- **The findings, kept as filed.** Nine declared inputs each carry a reconstructed clock and a vintage row
  (`received_at_utc` is null on every record of every bundle, so nothing claims a receipted arrival); as-of
  archives exist for `broad` (D2, two correction episodes) and `calendar` (D1) only; `ice` and `qqq` are marked
  not permitted for collection. The permitted ledger is 7 observations x 521 sessions = 3,647 rows, 3,395
  eligible, 252 gaps (spread 54, broad 142, gold 7, calendar 49), ice 44 and qqq 35 as counts only. The calendar
  bundle holds 472 verified sessions and 49 unknown, exactly the count the dispatch expected; the two sessions
  the phase 6 candidate admitted (2024-12-30, 2024-12-31) are refused under clause C4 and the candidate is kept
  rather than deleted.
- **The 127-cell difference is a snapshot difference, not a contradiction.** The worker's validation reads the
  dataset v8 bundles (ice 477 eligible, vix/front/real complete, qqq 486) and reports 3,886 -> 4,358 eligible
  cells; the published `input-status-v1.json` reads the committed `h1-v1` evidence (ice 455, vix/front/real 486,
  qqq 486) and gives 3,759 -> 4,231. Both runs reach **ready 0 -> 306 sessions of 521** with 472 calendar-eligible
  sessions, and `ready <= calendar_eligible` holds in both.
- **Section A's "ten inputs" was a factor count, and the contract is nine.** The dispatch task names ten factors
  (F1, F2, F3, F4, F5, F7, F18, F19, F21, F25); F7 and F25 read the consensus archive (DQ-06) and F21 is
  excluded, so the frozen contract declares nine inputs. The worker recorded the difference as a wording note and
  invented no tenth input; the coordinator accepts nine and amends the intake contract to match.
- **Four hash-bound replies, published 2026-12-23** (sha256 of each reply file): the DQ-01 escalation is
  **acknowledged** (`7364bc51...`) and carried to the strategy owner as one owner decision, nothing purchased;
  sections A (`820deef4...`), B (`f079f263...`) and C (`3c9192a5...`) are **changes_requested for
  response shape only**, with the finding kept as filed. What each must re-file, from receipts already on disk
  and with no new collection, download or provider contact: a response envelope naming `worker_id`,
  `assignment_id`, `submission_id`, `task_id`, `version`, `requirements_sha256` and `authorisation_sha256`
  (optional `dispatch_sha256`); section A's nine rows keyed by the declared input with the named clock fields
  (publisher, stated time, timezone, publish lag) and vintage rows; section B with the 521 calendar rows moved
  out of the ledger and counts by state declared; section C with its 521-session list filed by reference
  (`sessions_file` + `sessions_sha256`) and `staged_dataset_version: v9`.
- **Intake contract amended the same day** (`lib/layer1_backtesting/usd_25f_collection_submission_check.js`,
  `scripts/validate_usd_25f_collection_submission.js` and four new tests; `npm run test:usd-25f` 97 pass, 0
  fail): section A may key its rows by the declared input, the pins read the nine declared inputs from
  `contract-v1.json#h1_inputs`, and section C may file its session list by reference — the digest is checked
  before a single session is judged, because 521 sessions with their family captures cannot pass the 128 KiB
  mailbox envelope. No criterion is weakened: a reconstructed clock still needs its evidence, a date is still
  closed only by a receipt hash inside the authorisation, and every session is still judged by CAL-RULE-2 in
  both directions.
- **Staging answer and the board.** The bundle is staged **as filed** (`82a241d6...`, 472 records), with no
  rebuild; a later archive capture is a new dataset version. Staging into dataset v9 stays the coordinator's
  step and follows admission of section C, so DQ-07 remains open. The board reflects it: BT-201 carries the
  filed bundle and the re-filing ask, and a new owner card BT-113 carries the DQ-01 decision (the seven head
  sessions, the 16-session hole and the 13 tail sessions; twelve waiting_on_you cards in all). The register row
  for `usd-25f-collection` moves to `submissions_filed_changes_requested`.
- **Two records were rebuilt because they pin the board register.** The amendment record
  (`usd-25f-calendar-contract-amendment-v1.json`) fingerprints the board register, and the resolutions record
  fingerprints both the register and the amendment record; the register moved when the board was refreshed for
  the filing, so both were rebuilt in order the same day. Their contents are unchanged apart from those
  fingerprints: the amendment record is now `1da2fcae...` (was `73f8882e...`) and the resolutions record
  `e0fc012a...` (was `efd99f8c...`), and section 9 above carries the current digests. Nothing else in either
  record moved: still 472 verified, 49 unknown, ready 0 -> 306 of 521, eligible cells 3,759 -> 4,231, ten
  factors resolved, five owner escalations, no approved model mapping and no PA-1.

## 11. The three Phase 9 filings accepted, dataset version 9 sealed, the gaps reconciled (2026-12-23)

The Data Gatherer re-filed sections A, B and C on 2026-12-23 through the coordination mailbox, in the intake
contract the replies of 2026-12-22 amended. The coordinator reviewed all three on their bytes and accepted them.
Nothing in this section approves a rule, signs a PA-1, runs a backtest, buys anything or touches live trading;
dataset version 8 is byte-unchanged and the sealed dataset stays private in the gatherer checkout.

- **Accepted, on the intake verdicts and a re-hash.** For each response the coordinator re-hashed every cited
  receipt (all equal), re-ran `scripts/validate_usd_25f_collection_submission.js` (accepted,
  `admitted_to_coordinator_review`, 0 errors, 0 warnings, exit 0) and published a hash-bound `accepted` reply
  under `D:/trading-agent-data-gatherer/.local/orchestration/replies/usd-25f-collection/`:
  - **A / DQ-02 (G7)** — response 91,158 B `943e6967...`, counts rows 9 / factors_reported 9 / expected 9 /
    explicit_negatives 7; reply 5,489 B `0eae3852...`. Nine rows keyed by the declared input, every clock
    `reconstructed` with `receipted: false`, as-of archives named for `broad` (alfred, D2) and `calendar`
    (archive, D1) only, the other seven `no_archive` with their reasons.
  - **B / DQ-04 (G5)** — response 3,510,639 B `6244a37d...`, counts rows 3,126 (eligible 2,923 / stale 126 /
    missing 77), `closed_by_factor` empty, `calendar_rows` 521 as a sibling key (472 eligible / 49 missing);
    reply 5,641 B `01597779...`. No closure, fill, default, interpolation or carry-forward.
  - **C / DQ-07 (G11)** — response 42,197 B `25e5cbb3...`, sessions list 1,801,630 B `b46725af...` (521
    entries, filed by reference), bundle 5,926,957 B `82a241d6...`, `staged_dataset_version` v9; counts 521 /
    472 verified / 49 unknown / 0 unverified; reply 6,899 B `6a694fa1...`.
  `coordination.js check --worker usd-25f-collection` now reads pending 0, errors [] — the three 2026-12-23
  filings `accepted`, the three 2026-12-22 originals `changes_requested`, DQ-01 `acknowledged`. DQ-02, DQ-04
  and DQ-07 are closed on those acceptances; the register row moves to
  `submission_accepted_evidence_integrated`.
- **The two filed questions, answered as decisions.** (B) No compact mailbox-sized variant: the 128 KiB cap is
  a cap on the envelope, not on the filing, and a second description of the same ledger would be a second
  authority over the same rows — a later need would be a new submission of counts + path + sha256, never an
  edit of this one. `calendar_rows` stays as filed; `counts` remains scoped to the 3,126 rows. (C) The
  coordinator adopts the worker's staged nine-package copy as staged — nothing is re-staged — and does not
  reissue the manifest or its readback in the coordinator's name: the manifest stays as staged, unedited.
- **Dataset version 9 sealed, version 8 preserved.** `.local/usd25f/dataset/h1.v9.seal.json`, 15,835 B, sha256
  `97aa7acf...`, `sealed_on` 2026-12-23, `dataset_version` 9, nine of nine declared inputs over 521 sessions,
  `set_sha256` `eb846916...` recomputed from the nine bundle bytes and equal to the staging manifest's own
  `set_sha256_over_the_nine_packages`; readback `.local/usd25f/out/h1-dataset-v9-readback.json` (2,372 B,
  `a90f8799...`) returns `REPRODUCES`, nine of nine. `h1.v8.seal.json` (9,486 B `c860a0f3...`) and all nine
  `h1-v8` files were hashed before and after and are byte-unchanged. The staging manifest (21,303 B
  `8ac1ab78...`) is not edited: its `PENDING_COORDINATOR_SEAL` stays true of the manifest, and the seal is the
  separate record that names the delivered version. The calendar bundle was staged as filed, so its own status
  string still reads `candidate_not_sealed_not_staged_into_dataset_v8`; the seal names that string, the 472
  records and the 49 sessions without a record rather than editing the bundle.

- **The dashboard record and the board.** `data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json`
  (12,550 B, `673464be...`), built by `scripts/build_usd_25f_dataset_v9_seal_record.js [--check]` and guarded by
  `tests/usd_25f_dataset_v9_seal_record.test.js`: the seal, the read-back, the three accepted filings and the
  coverage tally, with every source named by absolute path, byte count and sha256 and no bundle byte copied.
  Board cards **BT-201** (calendar) and **BT-902** (dataset publication and seal decision) move to
  `ready_to_verify`, and the coordinator subject now names version 9 as delivered and version 3 as what the
  engine reads. The published input status is unchanged and still reads 0 of 521 ready: it reads
  `data/usd-layer1-backtester/h1-v1`, not the private version 9, and the 306-session figure with the calendar
  attached remains a projection. The two records that pin the board register were rebuilt again after the board
  changed: the amendment record is now `cba9f9a1...` (14,926 B) and the resolutions record `c4190884...`; the
  collection dispatch record and the final requirements record did not move, so the digests the three accepted
  responses declare stay current.
- **The gaps reconciled against the requirements, and what is left.** Six declared inputs are short of 521 in
  the sealed bytes and each shortfall has a named cause: `spread` -35, `broad` -35 and `qqq` -35 end
  2026-10-12 (the tail after it is lane `usd-25f-tail`, published and awaiting a worker window; stored legs
  close at most 33 of the 35 for broad and spread); `ice` -44 (42 sessions without a 05:00 bar, 2 without a
  previous bar; not permitted for collection); `gold` -7 (no 05:00 bar); `calendar` -49 unknown under
  CAL-RULE-2, all archive-side: the `bls_employment_situation` page is empty on 22, a stated schedule ends
  before the session for `bls_cpi` 13 and employment 15, and `bea_schedule` has a year header that does not
  cover the session on 7 and no table on 3. No clock is receipted anywhere and seven inputs have no as-of
  archive, so section A is a reconstructed clock register and nothing more. Nothing in this reconciliation can
  be progressed from the coordinator side with the sources already authorised: the five published no-purchase
  lanes (`usd-25f-tail`, `usd-25f-f7consensus`, `usd-25f-calendar-vintage`, `usd-25f-equity`, `usd-25f-rights`)
  await a worker window, and the rest is with the owner.
- **Owner decisions outstanding, the only ones left:** DQ-01 (a licensed ICE DXY or same-source intraday path
  for the seven head sessions 2024-12-02..2024-12-10, or accept those gaps and the tape limits), DQ-03 (model
  approval and PA-1), DQ-06 (a licensed pre-release consensus archive for F7 and F25), F16 (a positioning,
  skew or flow source, or drop it), F22 (ICE BofA US HY OAS storage terms) and the F21 role if reopened. DQ-05
  (research binding) stays partially resolved. No purchase is authorised by this section.

## 12. Phase 10 issued: the 25-factor table and six tasks DQ-09..DQ-14 (2026-12-23)

The collection work left outstanding after the phase 9 acceptances is issued as six tasks under assignment
`usd-25f-collection-002` to the same existing Data Gatherer window, and the dashboard's own table of the 25
factors is committed as the record that work is judged against. Nothing here approves a rule, signs a PA-1, runs a
backtest, buys or subscribes, opens an account, contacts a provider or touches live trading; no dataset byte is
edited, no clock is receipted and no factor is made ready.

- **The table.** `data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json`, 111,251 B, sha256
  `a56ace79...`, built by `scripts/build_usd_25f_factor_collection_table.js` (28,260 B, `789d95cd...`, `--check`
  re-runs and compares byte for byte) and guarded by `tests/usd_25f_factor_collection_table.test.js` (9 tests, 9
  pass). Every count is tallied from the three records it pins — the final requirements of 2026-12-21
  (`f99fb943...`), the collection feed and the dataset version 9 seal record — and nothing is typed in except the
  task list and the factor-to-task routing: 25 rows, each naming the required data, the source on record, the
  coverage over the 521 sessions of 2024-12-02..2026-11-30, the remaining gap and the task the outstanding action
  is issued under; where no task is issued the row names instead what blocks it (G2, G5, G6, G7, G8, G9, G10, an
  owner rights decision or an owner decision), 32 blocked-by groups in all. 4,484 of the 4,689 declared input
  records are sealed in version 9 and the 205 absences are `spread` -35, `broad` -35, `qqq` -35, `ice` -44,
  `gold` -7 and `calendar` -49; eight factors read an input the seal leaves short (F3, F5, F6, F10, F11, F19, F23,
  F24), seven read declared inputs that cover every session (F1, F2, F4, F14, F15, F18, F20) and ten declare no
  input of their own (F7, F8, F9, F12, F13, F16, F17, F21, F22, F25). Ten factors are permitted for collection:
  seven of them carry a task here and three (F2, F4, F8) have nothing left to collect. A factor, an input, a
  session and a task are different denominators and the record adds none of them together. One string in it is
  carried from the requirements record and is pre-amendment: F23 and F24 keep `V2 owner: apply CAL-RULE-2 to the
  H1 calendar contract (max_age_hours 24)` although that amendment is already applied as H1-A04 (contract
  v0.1.4), as section 9 records.
- **The assignment, published.** Note 38 at
  `D:/trading-agent-data-gatherer/docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/38_COLLECTION_PHASE10_ASSIGNMENT_20261223.md`
  (19,918 B, sha256 `30fa35ac...`), committed in the gatherer checkout on `workers/usd-25f-521-run-20261210` as
  `e450740fb` with the register row and the phase 10 paste block in `docs/orchestration/AGENT_MESSAGES.md`; the
  other working-tree changes in that checkout belong to another agent and are not part of it. The register row
  `usd-25f-collection` moves to `assignment_id usd-25f-collection-002`, `status
  instructions_published_awaiting_worker` and a `next` naming the six tasks, and `coordination.js check --worker
  usd-25f-collection` reads pending 0, errors []. Its receipt is
  `docs/orchestration/assignments/usd-25f-collection-002.json` (7,222 B, `f15ec0f9...`), copied field for field
  from the canonical row; the 2026-12-21 receipt of assignment 001 is left as it stands, and this repository's own
  `docs/orchestration/projects.json` copy is still not edited because the collection request embeds it. The
  coordination transport starts no window: the phase 10 block is pasted into the existing one.
- **The six tasks.** Three collect values inside the standing grants of
  `usd-25f-collection-authorisation-v1.json` (existing subscriptions, free sources and stored history only) and
  three collect no value and still file a finding:
  - **DQ-09** (lane `usd-25f-tail`, F3, F19, F5) the 35-session tail of `input:spread` and `input:broad`, worked
    date by date from the legs already sealed and the public files already routed, testing the requirements
    record's own count of 33 of 35 computable sessions rather than repeating it; every date the publisher did not
    print is recorded missing with its reason and the stale rows stay stale.
  - **DQ-10** (lane `usd-25f-gold`, F6) the 7 gold sessions: the subscribed OANDA v20 XAU_USD one-hour history at
    the 05:00 Europe/London cutoff, a bar with its instrument, instant and response digest or a recorded absence;
    the instrument stays the H1-A03 one-hour proxy and D7 is settled in neither direction.
  - **DQ-11** (lane `usd-25f-calendar-vintage`, F23, F24) the 49 calendar sessions CAL-RULE-2 leaves unknown,
    re-read family by family from the archived official schedule pages the D1 archive already names; any session
    that clears every clause is staged for the seal and the rest stay unknown, with no release date inferred from
    a cadence and no zero or infinity in place of a distance.
  - **DQ-12** (lane `usd-25f-equity`, F10) the official QQQ close route tested and nothing stored: the one
    registered route S6b is already rejected on evidence (100 raw rows only, `outputsize=full` and the adjusted
    endpoint premium) and is not re-run as new; the routes that already exist are tested and answered route by
    route, the two instrument identities are kept apart, the 458 stored `qqq_nq_proxy` observations are recorded
    for the identity they carry, and no proxy is substituted. The table's task block was corrected the same day:
    it had told the worker to test S6b, against the feed's own `route_rejected` state for the same factor.
  - **DQ-13** (lane `usd-25f-f7consensus`, F7, F25) the consensus and first-print audit from captures already
    held: an explicit absence where no capture carries a pre-release consensus with a known-at timestamp or a
    separable first print, and the missing archive is one dataset for both factors and not two.
  - **DQ-14** (lane `usd-25f-rights`, F1, F6, F22) the storage, derived-reuse and publication clauses quoted with
    their date from Cboe, OANDA and ICE Data Indices, and the ICE permission request drafted for the owner to
    send; no enquiry sent, no account or trial opened, no value stored under an open entitlement.
- **What this publication does not move.** No owner decision is closed or reopened: D1 (F2), D2 (F11, F12, F13),
  D3 (F7, F25), D4 (F23, F24), D5 (F4, F5, F21, F22, with `K-3M-CONVENTION` open for F18), D7 (F6), D8 (F10), D9
  (F8), D10 (F16) and D11 (F1, F14) keep `decision: null`, D6 stays the Bundesbank ZAR answer decided on
  2026-12-07, and DQ-01 (the seven DXY head sessions of 2024-12-02..2024-12-10), DQ-03 (model approval and PA-1),
  DQ-06 (a licensed consensus archive), F16 and F22 stay with the owner. The G6 rights and terms questions, the G7
  clocks and vintage and the G10 model approvals are worked by DQ-13 and DQ-14 at most to a quotation or an
  explicit absence. The phase 9 intake checker is not widened for these tasks — it answers `TASK_NOT_ISSUED` for
  DQ-09..DQ-14 and the coordinator judges each response on its bytes. No dataset version is written under this
  assignment and no factor is ready: the sealed version 9 stays private and the published input status still reads
  0 of 521 ready.

## 13. While the Gatherer executes 002: the engine reads v9, the 25-factor intake, the owner list (2026-12-23)

Work done in parallel with assignment `usd-25f-collection-002`, touching none of its files. Nothing here approves a
rule, signs a PA-1, runs a backtest, produces a call or a score, buys or subscribes, contacts a provider, edits a
dataset byte, edits a collection task or touches live trading. The 521-session run artefact, the published input
status, the 25-factor table and the dataset v9 seal record are read and hashed, not changed.

- **The engine reads the private, versioned dataset.** `lib/layer1_backtesting/usd_25f_versioned_dataset.js` reads a
  sealed gatherer dataset through the committed v9 record and refuses, by name, a version with no committed record, a
  seal whose bytes or set digest differ from the record, and any bundle whose bytes, sha256, record count or session
  bounds differ from the seal. `lib/layer1_backtesting/usd_25f_factor_intake.js` validates each sealed bundle with
  the engine's own `validateBundle`, evaluates all 521 mornings with the engine's own `evaluateCell` against the
  published contract with H1-A01, H1-A02, H1-A03 and H1-A04 applied, and reports each of the 25 factors as what the
  engine can receive and what it lacks. No bundle byte is copied here: the record names nine bundles by digest.
- **The reading.** `data/usd-layer1-inputs/usd-25f-v9-engine-connection-v1.json`, 59,757 B, sha256
  `f365a562...62c13e3b` (`node scripts/build_usd_25f_engine_connection.js [--check] [--version <n>]`; npm
  `connection:usd-25f`; a later version needs its own committed seal record before the builder will read it),
  guarded by `tests/usd_25f_engine_connection.test.js` (7 tests: 4 synthetic refusals and intake cases on a throwaway
  seal, 3 live cases that skip without the private dataset). Nine of nine
  bundles verify. Eligible mornings per input: `vix` 521, `front` 521, `real` 521, `ice` 477, `gold` 514, `qqq` 486,
  `calendar` 472, `spread` 467 (19 stale, 35 absent), `broad` 379 (107 stale, 35 absent). The engine's adapter
  resolves all eight scoring inputs on 336 mornings, all nine declared inputs on 306, and is calendar-blocked on the
  30 that are scoring-complete — the three figures H1-A04 projected on 2026-12-22 before the calendar was staged,
  now measured on the sealed bytes (check C4). 8 of 9 checks held on the first build and 9 of 9 after C7 was
  corrected to say what the validator actually does: a stale morning keeps its record's value on the audit cell and
  is never handed to the model, and the adapter reports every blocked morning missing.
- **The 25-factor intake.** The same record carries one row per factor: 15 declare inputs (7 eligible on every
  morning, 8 partial), 10 declare none and name the observations they lack rather than a zero. It is the engine-side
  counterpart of the collection table and answers BT-702's question from the sealed bytes.
- **The owner list.** `data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json`, 43,863 B, sha256
  `0fae4f76...585224b2c` (`node scripts/build_usd_25f_owner_decision_list.js [--check]`; npm
  `owner-decisions:usd-25f`), guarded by `tests/usd_25f_owner_decision_list.test.js` (4 tests). Read from records,
  not typed: 12 board cards with `status: waiting_on_you`, 11 gating decisions still `decision: null` (D1–D5,
  D7–D11, K-3M-CONVENTION), D6 decided (`ZAR`, 2026-12-07, kept with its question), six factors answered by the
  research (F8, F9, F13, F17, F21, F22) and four handed back to the owner (F7, F12, F16, F25). The owner-facing page
  is `docs/orchestration/USD_25F_OWNER_DECISIONS_20261223.md`; its byte count and digest are checked against the
  record by the test.
- **The Required Inputs window.** `docs/orchestration/REQUIRED_INPUTS_VSC_QUERY_20261223.md` records five bounded
  questions and is **UNSENT**: the canonical register has no required-inputs row and the file mailbox starts no
  window. It asks which `requirements.register.json` rows (dated 2026-12-01, 36 UNRESOLVED of 62) are model rules
  rather than data, whether the register contradicts the Phase 4 dispositions, whether F17's seven-clock mapping can
  be derived there, and whether the required-inputs checklist disagrees with the 25-factor table. No file owned by
  that window is edited.
- **What it does not move.** No owner decision is closed, no requirement row is edited, no PA-1 is signed, the
  published input status still reads its own h1-v1 bundles, and the 521-session run is still the committed one. The
  six DQ-09..DQ-14 tasks stay with the Data Gatherer; the phase 9 intake checker is not widened.

## 14. Five of the six 002 replies are in the inbox, none integrated and none clearing an owner item (2026-12-23)

Read from the gatherer mailbox, where the five files sit unintegrated: `.local/orchestration/inbox/usd-25f-collection/`
holds `usd-25f-collection-002-dq09-tail-20261223.json` (16:54), `-dq10-gold-` (17:11), `-dq11-calendar-vintage-`
(17:37), `-dq12-equity-` (18:01) and `-dq13-consensus-` (18:29), each `status: ready_for_review`. **DQ-14 has not
been filed.** No committed dashboard record carries any of them: the feed, the register, the resolutions and the v9
record are unchanged, so §13's owner list and its digest stand exactly as committed. Nothing below is a coordinator
acceptance and nothing was edited to receive it.

- **DQ-09 — the two 35-session tails (spread, broad).** Both are computable in full (35 of 35 each) from legs already
  stored; at the declared bounds (spread 96 h, broad 192 h) 34 of 35 and 27 of 35 are fresh and 1 + 8 stay
  ineligible; 70 records staged, not sealed. The register's "33 of the 35" is contradicted and is no rule. Two
  questions go to the coordinator (merge the tails into a v10 package, and whether a stale tail row keeps its value or
  is filed `missing_value`), not to the owner.
- **DQ-10 — gold, the 7 mornings the seal leaves open (F6).** All 7 are absences: no licensed OANDA `XAU_USD` bar
  ends at the 05:00 London cutoff on those dates. F6 stays blocked by G6 (terms for storage and reuse) and G7
  (vintage); nothing in the reply clears either, and v9 is byte-unchanged.
- **DQ-11 — the 49 calendar-unknown sessions (F23, F24).** All 49 stay unknown: the calendar does not move (472
  verified, 49 unknown — the same as the sealed bundle) and none fails for want of a capture. The worker states the
  two factors are blocked by a single register entry that lags amendment H1-A04, recorded as applied at v0.1.4 with
  `max_age_hours` 24, and that clearing the entry is the V2 owner's decision — this is the fact behind owner item 13.
  Its two further questions (22 sessions reading a 762-zero-byte archived body; 3 BEA `NO_RELEASE_TABLE` pages) are
  coordinator acts.
- **DQ-12 — the equity leg (F10).** Nine routes read from their bytes supply no approved leg; the widest QQQ-identity
  coverage any one reaches is 494 of 521 sessions; none carries a recorded storage or derived-reuse right. F10 stays
  blocked by G6 and G2, and 521 ledger rows are filed `NOT_COLLECTED` / `PERMISSION_UNVERIFIED`. The answer that is
  the owner's is the one owner item 5 already asks, now with the two identities on record named (`I01` Invesco QQQ
  official close or fund NAV, `I02` a separately registered Nasdaq-100 series, each with its basis and return type),
  plus a second question that is new: whether to direct a rebuild of the sealed `qqq` leg — 486 records, 20 of them
  dated on U.S. market holidays with the value repeated on the following business day, and a clock rule that cannot
  test a late print — or leave the package as sealed.
- **DQ-13 — pre-release consensus and first print (F7, F25).** No source read carries a consensus with a known-at
  instant: the calendar product's consensus sits on 2,452 of 6,510 rows with no as-of field, and `lastUpdated` is an
  edit stamp. First prints are held for CPI and the Employment Situation only (46 BLS release rows hash-matching the
  archive). Both factors stay absent and not zero. The worker puts the shape of the owner's answer as owner item 7
  has it — one licensed historical macro release archive holding, per release, the consensus as it stood at a stated
  pre-release instant, the first print with its release clock, and later restatements kept apart — and adds that
  neither half is collectable until the archive question is answered.

What this changes here: nothing in the tree. The owner page (`USD_25F_OWNER_DECISIONS_20261223.md`) and the record it
reads are untouched, and the eleven open decisions are still eleven. When the coordinator integrates the replies into
the register and the feed, `node scripts/build_usd_25f_owner_decision_list.js` will pick up whatever the records then
say; until then this section is the note, not a state.

## 15. Phase 10 accepted: six filings closed, dataset version 10 sealed, five owner approvals recorded (2026-12-24)

The six replies §14 held in the inbox are admitted and closed. The gate was the dashboard phase 10 intake checker
(`lib/layer1_backtesting/usd_25f_collection_phase10_check.js`, module sha256 `0438dec5...fc61f`) at
`admitted_to_coordinator_review` with 0 errors and 0 warnings, then a hash-bound coordinator reply; each filing is
recorded with its submission id and `decision: accepted` in the feed's `phase_10` block. Two sealed versions now
stand: v9 byte-unchanged, and v10 (`data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json`, 29,576 B, sha256
`6c6dc2b6...fa27bb2`, seal id `h1-v10`, sealed 2026-12-24, `set_sha256` `6a6f6db6...ad2cac3`) built on v9: nine
packages, 4,554 input sessions, readback reproduced.

## 16. Phase 12 accepted, the intended executable built, and six tasks issued (2026-12-26)

- **The gap ledger at dataset v10 is accepted.** `data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json`
  (139,209 B, sha256 `d485a135515303d982b34a5cd64a8ec9f3d0bab8816b5a5df136f17b57f03fa5`) carries the gatherer's
  ledger whole and re-reads it: 4,554 of 4,689 records present, 135 absent; `ice` 44, `gold` 7, `qqq` 35,
  `calendar` 49; stale `spread` 20 and `broad` 115 under each input's own bound; the calendar 472 verified and 49
  unknown under CAL-RULE-2; eleven collection-open factors (F1, F3, F5, F6, F7, F10, F19, F22, F23, F24, F25).
  Ten of ten checks hold, including A9: every per-input eligible count the ledger implies equals the committed v10
  engine connection record (521 / 521 / 501 / 521 / 406 / 477 / 514 / 486 / 472).
- **The final implementation requirements are incorporated, with the eight MD answers.**
  `data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json` (125,935 B, sha256 `84063da0...2cc686`)
  binds the five parts by bytes and sha256 (424,077 B, manifest `ee329651...`, filing receipt re-read: inbox bytes
  identical to local on all five), and records MD-1..MD-8 accepted as recommended: `rulebook_sign_only_for_changes`,
  `eurusd_usdjpy_1s`, `required_leg`, `declare_windowed_transform`, `declare_in_versioned_rulebook`,
  `vintage_ship_capped`, `recorded_for_v1`, `book_23_fields_headline`. Thirteen of thirteen checks hold, including
  the 24-field vocabulary (23 plus MD-2's `fx_usdjpy_momentum_1s_pct`), 18 series, 25 factor rows, 12
  reconciliations, 11 escalations and the closing counts (0 approved model mappings, 0 approved definitions).
- **The intended 25-factor executable exists.** `backtester/lib/usd_layer1_backtester/intended_25f_votes_v1.js`
  computes the twelve votes from the declared fields under MD-1..MD-8;
  `backtester/lib/usd_layer1_backtester/intended_25f_v1.js` binds them to the frozen rules through `engine_v1`
  and `decision_rules_v1` (six families, 0.20 deadband, five bands, two caps, 6-signal / 4-family eligibility, the
  band-3 trade test) and binds S-01..S-21 to the code that enforces them;
  `lib/layer1_backtesting/usd_25f_intended_execution.js` is the offline adapter over the sealed dataset and
  `scripts/build_usd_25f_intended_executable.js` writes
  `data/usd-layer1-inputs/usd-25f-intended-executable-v1.json` (133,697 B, sha256 `aa290483...ab5cea`).
- **What the offline run over sealed v10 says.** 521 sessions run, 0 allowed, 521 blocked: the sealed dataset
  supplies 5 of the 24 model fields (`vix_level`, `us_2y_d5_bps`, `us_de_2y_spread_d5_bps`, `us_10y_real_d5_bps`,
  `broad_dollar_d5_pct` + 6 signals usable every session: us_2y, real_yield, relative_front_end, vix_level,
  broad_dollar, fed_bias), refuses `ice`, `gold` and `qqq` as model fields by name (MD-2, OD-20261224-3,
  OD-20261224-2) and has no RG-4 ratio on any session, so E2 blocks every morning (S-13 fails closed). No
  direction, no band and no trade answer is produced, no outcome is scored, and the nine-input run's ready-morning
  count is neither produced nor quoted here. Ten of ten checks hold.
- **One genuine rule detail is recorded, not resolved silently.** MD-1 took challenger v0's 25 / 16 thresholds for
  `vix_level` and the rulebook's sign direction (`rulebook_sign_only_for_changes`): above 25 votes -1 USD, below 16
  +1. Challenger v0's own vote spec and v1's `vix_momentum` carry the opposite sign (+1 above 25, +1 on a rise).
  The executable follows the rulebook's direction and records the conflict in `VIX_SIGN` and in the record; the
  owner is asked only this one question, under item 7 below.
- **Six tasks are issued: DQ-15 to DQ-20 under assignment `usd-25f-collection-003`.** The instruction note is
  written in the gatherer checkout (`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/39_COLLECTION_PHASE12_ASSIGNMENT_20261226.md`)
  and the dashboard receipt is `docs/orchestration/assignments/usd-25f-collection-003.json`: DQ-15 the 135 stale
  sessions; DQ-16 a no-cost LBMA/IBA enquiry for F6; DQ-17 the H.10 clock per stale session and the DTWEXBGS
  label; DQ-18 a no-cost Nasdaq-100 route enquiry for F10; DQ-19 the H.10 USD/JPY and USD/CHF memo rows and the
  two one-hour tapes MD-2..MD-5 name; DQ-20 the versioned input-age entries MD-4 and MD-5 owe.
- **Reconciled against what the owner has already answered.** Not re-asked: D7 and D8 (decided on the instrument by
  OD-20261224-3 and OD-20261224-2); the F5 instrument and label, the retained official DXY and research gold
  instrument, the no-cost enquiry authorisation and the research-only scope (OD-20261224-1..5); MD-1..MD-8
  (accepted as recommended on 2026-12-26). Still open with the owner and escalated nowhere else: D1, D2 (the terms
  and the seven DXY head sessions), D3 (consensus rights for F7 and F25), D4, D9, D10, D11 (storage and
  derived-reuse terms), K-3M-CONVENTION, plus the single VIX sign question above. F7, F10, F22 and F25 stay
  NOT_PERMITTED for collection.
- **What it does not move.** No factor is collected and none is ready; no requirement is satisfied; no rule,
  coefficient, threshold, weight or gate floor is approved; no PA-1 is signed; no entitlement or licence is
  confirmed; no enquiry has been sent; no value is stored; dataset versions 9 and 10 are byte-unchanged; no
  backtest was scored and no nine-input run was executed.


- **What the seal adds.** `spread` and `broad` each carry their 35-session tail appended (70 records staged); the
  other seven packages are the v9 bytes with no byte changed. Five inputs cover every session (`vix`, `front`,
  `spread`, `real`, `broad`); the four short ones are `ice` 44, `gold` 7, `qqq` 35 and `calendar` 49 — the 135 of
  4,689 requested records that stay absent, now named per session by the filing rather than carried as a count.
- **DQ-09 — the two tails (F3, F19, F5).** Both tails are computable in full (35 of 35); at the declared bounds
  (spread 96 h, broad 192 h) 34 of 35 and 27 of 35 are fresh and 1 + 8 stay ineligible. The register's "33 of the 35"
  is contradicted and is no rule; the stale-tail question (keep the value or file `missing_value`) stays a
  coordinator act, not an owner one.
- **DQ-10 — gold (F6).** All seven are absences: no licensed OANDA `XAU_USD` bar ends at the 05:00 London cutoff on
  those dates. The H1-A03 proxy is not extended to F6 and the seven stay absent, not zero.
- **DQ-11 — the calendar (F23, F24).** All 49 unknown sessions stay unknown (472 verified, 49 unknown, as sealed).
  The finding that matters is the register's own blocker quoting the pre-amendment CAL-RULE-2 wording.
- **DQ-12 — the equity leg (F10).** Nine routes read from their bytes supply no approved leg; F10 stays
  `NOT_COLLECTED` / `PERMISSION_UNVERIFIED` on all 521 sessions and no route is promoted.
- **DQ-13 — consensus and first prints (F7, F25).** No source read carries a consensus with a known-at instant, and
  no free pre-release archive exists; first prints are held for CPI and the Employment Situation only. Both factors
  stay absent.
- **DQ-14 — the rights records (F1, F6, F22).** Three rights records and 28 quotations are filed and no rights
  conclusion is approved: the withheld values stay withheld and the choice returns to the owner (item 7).
- **The five approvals of 2026-12-24.** `data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json`, 9,736 B,
  sha256 `644b467c...b2f7f7574`, quotes OD-20261224-1..5 verbatim: F5 reads the Board's broad dollar index labelled
  `DTWEXBGS`; F10 reads the Nasdaq-100 index subject to confirmed data rights; the official DXY and the
  research-specified gold instrument are retained with no unapproved broker substitute; no-cost licensing enquiries
  are authorised; the phase is research and backtesting only. They settle an instrument, a label, a scope and the
  permission to ask. D7 and D8 are decided on the instrument, `purchase_authorised` and `enquiry_sent` are both
  false, no disposition moved (F7, F12, F16, F22, F25 stand), and the gating decisions go from eleven open to nine
  (D1–D5, D9–D11, K-3M-CONVENTION open; D6, D7, D8 decided).
- **The stale CAL-RULE-2 wording is superseded, not edited.** The v1 requirements record was issued to the Data
  Gatherer and is bound by digest (`f99fb943...`), so F23's and F24's pre-amendment blocker is left in it and quoted
  in `usd-25f-factor-resolutions-v1.json` (`register_wording_superseded`, superseded by H1-A04) and in the table's
  same block, where the v1 wording is reproduced word for word rather than paraphrased.
- **Records rebuilt for this.** The collection feed (168,719 B, sha256 `03da0db8...42c68`, with `phase_10` and
  `owner_decisions`), the 25-factor table (121,743 B, `87b459ff...10d207`, five sources, `phase_10`,
  `register_wording_superseded`), the factor resolutions (41,306 B, `befd321a...cf0823f`), the owner decision list
  (45,381 B, `e4b69346...53852ec` — 12 cards, 9 open decisions) and the v9 engine connection (59,757 B,
  `28cabd4c...385816`), whose only change is the pinned table digest: 306 of 521 mornings and 9 of 9 checks stand.
  The owner page `USD_25F_OWNER_DECISIONS_20261223.md` now reads 12 cards and 9 open decisions and carries the five
  approvals verbatim in its §3; the unsent Required Inputs note is corrected to the same counts and still UNSENT.
- **What it does not move.** No factor is collected and none is ready; the published input status still reads its
  own `h1-v1` bundles (0 ready, 521 blocked, 3,759 eligible cells); no PA-1 is signed; no model rule, coefficient or
  threshold is approved; no amendment is ratified (H1-A02 stays `proposed_pending_owner`); no data right or licence
  is confirmed; no enquiry has been sent and nothing is purchased. The engine's loader still reads sealed v9 and has
  no reading of v10 (`engine_read_of_v10: not done`, BT-301/BT-303); BT-103 and BT-111 stay `waiting_on_you` on the
  board even though their questions are answered here, because a card is closed by editing the board.
