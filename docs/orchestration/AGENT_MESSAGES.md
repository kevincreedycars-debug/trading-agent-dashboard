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
HTTP GETs, no FRED, no DGS2, no German ZAR, no storage write, no model change. Write only the two files the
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

---

# Second dispatch — five more windows, 2026-12-08

Published with
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/19_BATCH1_INTEGRATION_AND_SECOND_DISPATCH_20261208.md`.
Same transport and same rules as the first five: start each window **in its own worktree**, paste one message, file
exactly one envelope, then wait. `docs/orchestration/projects.json` now carries ten rows; the assignment ids below
are the ones the mailbox checks, and a stale id is refused.

## `usd-25f-credit`

```text
You are worker usd-25f-credit. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-credit, branch
workers/usd-25f-credit-20261208, assignment usd-25f-credit-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-credit.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F22 credit spread — name the ICE BofA US High Yield OAS as an instrument (rating universe, maturity band,
weighting, unit, series title), read the licensor's public rights page and bring the answer back unsent, sample ten
prints across 2023-12-01..2026-11-30; at most eight HTTP GETs to fred.stlouisfed.org and indices.ice.com, no API
key, no FRED API call, no Treasury or real-yield leg, no computed spread, no storage write, no provider enquiry, no
trial. Write only the two files the assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-credit/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-credit
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-gold`

```text
You are worker usd-25f-gold. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-gold, branch
workers/usd-25f-gold-20261208, assignment usd-25f-gold-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-gold.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F6 gold — name the LBMA Gold Price as an administered benchmark and the CME contract as a different instrument,
read the licence page and bring the answer back unsent, sample ten benchmark sessions inside
2024-11-01..2026-11-30 (ten documented attempts if the values are not publicly readable), and state honestly
whether the stored xauusd_spot and gold_spot_usd substitutes could be compared at all; at most eight HTTP GETs to
lbma.org.uk and cmegroup.com, no licence request, no account, no other series, no gold delta, no storage write.
Write only the two files the assignment names plus your own gitignored tmp/ and .local/staging/usd-25f-gold/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-gold
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-fedtext`

```text
You are worker usd-25f-fedtext. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-fedtext, branch
workers/usd-25f-fedtext-20261208, assignment usd-25f-fedtext-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-fedtext.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F8 Fed text — catalogue the document types a policy-event rule could read with both document_date and
publication_instant_utc, prove or disprove the versioning risk on at least one document, and build the
2024-10-28..2026-11-30 coverage ledger; at most twelve HTTP GETs to www.federalreserve.gov, no crawler, no bulk
mirror, no sentiment/embedding/score of any kind, no storage write. Metadata only — document bodies stay in your
gitignored staging directory. Write only the two files the assignment names plus your own gitignored tmp/ and
.local/staging/usd-25f-fedtext/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-fedtext
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-german`

```text
You are worker usd-25f-german. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-german, branch
workers/usd-25f-german-20261208, assignment usd-25f-german-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-german.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F3 German 2Y — identify which Bundesbank series the stored de_2y_yield key carries, say what DE2Y_PLACEHOLDER can
and cannot be told from the publisher, capture the 2024-10-28..2026-11-30 window with the date range the publisher
itself covers, and give ten per-row publication evidences; at most eight HTTP GETs to bundesbank.de and
api.statistiken.bundesbank.de, no key, no US leg, no computed spread, no re-keying or repair of stored rows, no
storage write. Write only the two files the assignment names plus your own gitignored tmp/ and
.local/staging/usd-25f-german/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-german
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## `usd-25f-dollar`

```text
You are worker usd-25f-dollar. Worktree D:/trading-agent-data-gatherer.wt/usd-25f-dollar, branch
workers/usd-25f-dollar-20261208, assignment usd-25f-dollar-001.

Read D:/trading-agent-data-gatherer/docs/orchestration/assignments/usd-25f-dollar.md in full before doing anything,
then record `git rev-parse HEAD` in your worktree as your base_commit. Execute that assignment exactly as written:
F5, F11, F12 and F13 broad dollar — identify the Federal Reserve H.10 broad index and its family (weights, base,
revision policy), capture 2024-10-28..2026-11-30, quote the release cadence and clock, and count the sessions a
05:00 Europe/London cutoff would serve stale; at most six HTTP GETs to www.federalreserve.gov, no FRED, no ICE
request, no factor value, no storage write. Write only the two files the assignment names plus your own gitignored
tmp/ and .local/staging/usd-25f-dollar/.

Finish only by writing one envelope from docs/orchestration/templates/submission.json into your tmp/, filing it
with
  node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <your envelope>
and then waiting with
  node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-dollar
Do not report success to me before the submit command has printed the path and sha256 of your envelope.
```

## Shared across the second five

- **Acceptance is central, again.** No worker merges, imports, deploys, edits shared files or approves a
  substitution. Batch 1's five submissions are integrated in note 19 and closed with replies; a second batch does
  not change who accepts.
- **Nobody writes storage.** Batch 1's treasury import happened centrally, through the guarded ingestion path, and
  that path is not delegated. Each of these five collects evidence and stores nothing.
- **Nobody closes a decision.** `D1`–`D11` stay open with `owner_decision: null`. A rights page read, a licence
  sentence quoted, or a series identified is evidence for a decision, not the decision.
- **A wall is a finding.** If the publisher route needs a licence, a login, a key or a purchase, submit that as the
  answer with the exact wall named. Do not solve it, and do not substitute a different vendor's series to avoid it.
- **Isolation is instruction-only**, exactly as in the first dispatch: separate worktrees do not separate
  credentials; the enforced parts are the mailbox refusals, the exclusive submission link and the secret-scan hook.
- **Until your own envelope appears, the truth is `pending 0`** and your register row stays
  `instructions_published_awaiting_worker`. That is the honest state, not a fault.

