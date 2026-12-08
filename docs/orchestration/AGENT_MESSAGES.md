# Messages for the five worker windows

One message per window, dispatched 2026-12-08. Each worker is started **in its own worktree**, pastes one
message, and files exactly one envelope. The register is `projects.json`; the transport is
`scripts/coordination.js` run from `D:/trading-agent-data-gatherer` only. Launch block and acceptance checks:
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/18_FIVE_WORKER_DISPATCH_20261208.md`.

Everything a worker needs is in its assignment file. The messages below are deliberately short: they fix the
identity, the one job and the three reporting steps, and send the worker to the file for the rest.

## `usd-25f-acm`

```text
You are worker usd-25f-acm. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-acm, branch
workers/usd-25f-acm-20261208, assignment usd-25f-acm-002.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-acm.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F21 term premium from the NY Fed ACM series over 2024-10-28..2026-11-30, published artifacts only, at most six
HTTP GETs, no FRED, no DGS2, no German ZAR, no storage write, no model change. Write only the three files the
assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-acm/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-acm
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-cboe`

```text
You are worker usd-25f-cboe. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-cboe, branch
workers/usd-25f-cboe-20261208, assignment usd-25f-cboe-002.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-cboe.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
the F1 ten-close comparison including an early close and a holiday that must be absent, the per-close
availability record, the cutoff alignment, and Cboe's own storage and derived-reuse terms; at most four HTTP GETs
to cdn.cboe.com and www.cboe.com, no other host, no storage write, no model change. Write only the three files the
assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-cboe/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-cboe
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-real`

```text
You are worker usd-25f-real. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-real, branch
workers/usd-25f-real-20261208, assignment usd-25f-real-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-real.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F4 and F20 real yields from home.treasury.gov and www.federalreserve.gov over 2024-10-28..2026-11-30, the identity
mapping with units and quoting convention, the per-row publication dates, and the 521-session coverage; at most six
HTTP GETs, no API key, no FRED, no nominal leg, no storage write, no model change. Write only the three files the
assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-real/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-real
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-nominal`

```text
You are worker usd-25f-nominal. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-nominal, branch
workers/usd-25f-nominal-20261208, assignment usd-25f-nominal-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-nominal.md in full before doing
anything, then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly
as written: F18 and F21 nominal legs from home.treasury.gov and www.federalreserve.gov over
2024-10-28..2026-11-30, the 10Y and 5Y legs, both 3-month conventions captured unconverted, and the sealed
front-v6 2Y slice re-verified read-only with at most ten `identity_check_only` rows; at most eight HTTP GETs, no
API key, no FRED call, no real leg, no conversion, no storage write, no model change. Write only the three files
the assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-nominal/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-nominal
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-calendar`

```text
You are worker usd-25f-calendar. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-calendar, branch
workers/usd-25f-calendar-20261208, assignment usd-25f-calendar-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-calendar.md in full before doing
anything, then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly
as written: F23 and F24 with the F7/F25 evidence through the already-subscribed RapidAPI product only, the US
event universe for 2024-09-03..2026-11-30, the 521-session coverage with GMT/BST handling, the observed
importance value sets, the vintage finding and the D4 capture plan; at most 40 requests, key read from the local
store and never echoed, no second marketplace product, no BLS/BEA/Fed page, no storage write, no schedule started,
no model change. Licensed event values stay staged, never committed. Write only the three files the assignment
names plus your own gitignored tmp/ and .local/staging/usd-25f-calendar/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-calendar
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## All five windows

- **Acceptance is central.** No worker merges, imports, deploys, edits shared files or approves a substitution.
  The coordinator re-derives identity, coverage, timestamps, rights and duplicates from the staged artifacts and
  answers with a hash-bound reply; `accepted` accepts *evidence*, and import happens afterwards through the
  guarded ingestion path.
- **Isolation here is instruction-only.** Separate worktrees do not separate credentials: the machine-level
  secret store `%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml` and any OS environment
  variable are readable by all five windows. The enforced parts are the mailbox (unknown worker, stale
  assignment, worktree/branch mismatch and hash mismatch are refused), the exclusive submission link, and the
  secret-scan pre-commit hook. Everything else is a written boundary you are asked to keep, and it is reported as
  such rather than claimed as a sandbox.
- **A worker that cannot reach the canonical mailbox reports that access error.** It does not create a private
  mailbox anywhere else.
- **Until a worker's own submission appears, the truth is `pending 0`** and the register status stays
  `instructions_published_awaiting_worker`. That is the honest state, not a fault.

