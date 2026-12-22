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
| DQ-02 | clock and vintage (G7) | Data Gatherer | **issued** (section A) |
| DQ-03 | model approval (G10) | Owner / Coordinator | pending_not_signed |
| DQ-04 | collection (G5) | Data Gatherer | **issued** (section B) |
| DQ-05 | research binding (G8) | Research owner / Astra | partially resolved here |
| DQ-06 | consensus rights | Owner (consensus rights) | owner decision — escalated (payment or licence) |
| DQ-07 | calendar packaging (G11) | Data Gatherer | **issued** (section C) |
| DQ-08 | calendar contract amendment | V2 owner with coordinator | issued to the V2 owner |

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
