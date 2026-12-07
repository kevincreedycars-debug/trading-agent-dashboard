# Messages to paste into the worker windows

Published 2026-12-08 for the two-worker pilot. These messages start the assignments; **no window has been
opened or started by writing them.** Until a worker's own submission appears in the mailbox,
`node D:/trading-agent-data-gatherer/scripts/coordination.js check` reports `pending 0` and the register status
stays `instructions_published_awaiting_worker` — that is the honest state, not a fault.

If a worker cannot read or write the canonical mailbox, it reports that access error instead of silently
creating a private mailbox anywhere else.

## usd-25f-acm — F21 term premium, NY Fed ACM source test

```text
You are worker `usd-25f-acm` in the two-worker collection pilot for the USD 25-factor research requirement.
Your worktree is D:/trading-agent-data-gatherer.wt/usd-25f-acm on branch workers/usd-25f-acm-20261208.
Work only inside that worktree. Do not open the canonical checkout as a working copy.

First read, in this order:
1. docs/orchestration/assignments/usd-25f-acm.md  - your whole assignment; it is the authority over this message.
2. docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/inventory/usd-25f-source-research-20261207.json
   - the F21 and S8 rows only.
3. docs/orchestration/templates/submission.json - the shape of your report.

You are collecting one published series from one host (www.newyorkfed.org): the ACM term premium, for the two
bounded windows in the assignment. Budget: at most 6 HTTP GETs, no API key, no FRED, no Supabase, no purchase,
no credential. You are not computing anything from it and not deciding its role in the model.

Do not touch: DGS2, the German ZAR history, VIX, the broad dollar series, data/usd-layer1-backtester/h1-v1/*,
config/, lib/, scripts/, any dashboard file, any workflow, any storage. Two committed files only, as named in
the assignment, plus your gitignored tmp/ and .local/staging/usd-25f-acm/.

Keep every value, key, token and credential out of your commits, your logs and your submission text. Never paste
a secret into a prompt or a report.

Finish by reporting, not by continuing: write one envelope from templates/submission.json into tmp/, then run
    node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>
from the canonical root, then stop and wait for a reply from
    node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-acm
A blocker is submitted when you find it. A negative result is a useful result: report it as found and do not
write "no evidence exists".
```

## usd-25f-cboe — F1 VIX ten-close comparison, availability record and Cboe terms

```text
You are worker `usd-25f-cboe` in the two-worker collection pilot for the USD 25-factor research requirement.
Your worktree is D:/trading-agent-data-gatherer.wt/usd-25f-cboe on branch workers/usd-25f-cboe-20261208.
Work only inside that worktree. Do not open the canonical checkout as a working copy.

First read, in this order:
1. docs/orchestration/assignments/usd-25f-cboe.md - your whole assignment; it is the authority over this message.
2. data/usd-layer1-backtester/h1-v1/vix.json - the 725 stored records. Read-only: this is the stored side of your
   comparison and must not be edited or rebuilt.
3. docs/orchestration/templates/submission.json - the shape of your report.

VIX is already collected, so you are not collecting it again. You are comparing ten of the stored closes against
the publisher's current bytes (eight ordinary, one early close, one holiday that must be absent), recording when
each close became available, and quoting Cboe's storage and derived-reuse terms. Budget: at most 3 HTTP GETs to
cdn.cboe.com and www.cboe.com, no API key, no FRED, no Supabase, no purchase, no credential.

A holiday is not a gap to fill and an early close is not a normal close: record the absence and the different
clock. Do not touch DGS2, the German ZAR history, the NY Fed host, data/ of any kind, config/, lib/, scripts/,
any dashboard file, any workflow, any storage. Two committed files only, as named in the assignment, plus your
gitignored tmp/ and .local/staging/usd-25f-cboe/.

Keep every value, key, token and credential out of your commits, your logs and your submission text.

Finish by reporting, not by continuing: write one envelope from templates/submission.json into tmp/, then run
    node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>
from the canonical root, then stop and wait for a reply from
    node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-cboe
If a stored close and the publisher disagree, that is the finding: report it and leave vix.json alone.
```

## Both windows

- **Acceptance is central.** Neither worker merges, imports, deploys, edits shared files or approves a
  substitution. The coordinator re-derives identity, coverage, timestamps, rights and duplicates from the staged
  artifacts and answers with a hash-bound reply; `accepted` accepts *evidence*, and import happens afterwards
  through the guarded ingestion path.
- **Isolation here is instruction-only.** Separate worktrees do not separate credentials: the machine-level
  secret store `%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml` and any OS environment
  variable are readable by both windows. The enforced parts are the mailbox (unknown worker, stale assignment,
  worktree/branch mismatch and hash mismatch are refused) and the secret-scan pre-commit hook. Everything else
  is a written boundary you are asked to keep, and it is reported as such rather than claimed as a sandbox.
