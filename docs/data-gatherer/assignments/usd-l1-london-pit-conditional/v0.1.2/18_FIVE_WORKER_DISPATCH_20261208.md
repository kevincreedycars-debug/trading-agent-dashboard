# Five-worker collection dispatch — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2
**Written:** 2026-12-08 (Europe/London) · **Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`
**Authority:** the owner's 2026-12-08 instruction to run five data-gatherer workers over the USD 25-factor
inputs, with central review and import, and to keep collecting independently specified raw inputs meanwhile.

**Boundary:** no purchase, no subscription, no provider enquiry, no new credential, no storage write, no
workflow change, no schedule, no dashboard file. Writing this note started no worker: it records a handoff.

## 1. From two pilots to five workers

The two pilot lanes are kept. Neither branch was rewritten: `workers/usd-25f-acm-20261208` and
`workers/usd-25f-cboe-20261208` were fast-forwarded `dfd8e5ec..5442718c`, which is an ancestor move, not a
rewrite, and both worktrees were clean before and after. Three new worktrees were created at the same commit
`5442718c`. All five were then fast-forwarded to the dispatch commit itself, so every window starts on a commit
that contains its own assignment:

| Worker | Worktree | Branch |
| --- | --- | --- |
| `usd-25f-acm` | `D:/trading-agent-data-gatherer.wt/usd-25f-acm` | `workers/usd-25f-acm-20261208` |
| `usd-25f-cboe` | `D:/trading-agent-data-gatherer.wt/usd-25f-cboe` | `workers/usd-25f-cboe-20261208` |
| `usd-25f-real` | `D:/trading-agent-data-gatherer.wt/usd-25f-real` | `workers/usd-25f-real-20261208` |
| `usd-25f-nominal` | `D:/trading-agent-data-gatherer.wt/usd-25f-nominal` | `workers/usd-25f-nominal-20261208` |
| `usd-25f-calendar` | `D:/trading-agent-data-gatherer.wt/usd-25f-calendar` | `workers/usd-25f-calendar-20261208` |

Both pilot assignments were raised to `-002` because the five-worker instruction widened their scope: the Cboe
lane from F1 to F1 + F14's data side, the ACM lane from two bounded windows to the full
`2024-10-28..2026-11-30` range. **No window was opened under either `-001`**, so raising the id retired nothing
that had work in it.

## 2. The five assignments

| | Worker | Factors | Route and host | Range | Budget | Owned committed files (two or three each) |
|---|---|---|---|---|---|---|
| 1 | `usd-25f-acm` | F21 term premium | `S8` NY Fed ACM, `www.newyorkfed.org` | 2024-10-28..2026-11-30 | ≤ 6 GETs | `acm-term-premium-*` |
| 2 | `usd-25f-cboe` | F1, F14 data side | `S4` Cboe, `cdn.cboe.com` + `www.cboe.com` | ten named closes + terms pages | ≤ 4 GETs | `cboe-vix-close-comparison`, `-storage-terms`, `-cutoff-alignment` |
| 3 | `usd-25f-real` | F4, F20 | `S2` Treasury + Federal Reserve | 2024-10-28..2026-11-30 | ≤ 6 GETs | `us-real-yield-identity`, `-publication-dates`, `-coverage` |
| 4 | `usd-25f-nominal` | F18, F21 nominal legs | `S2`, `S3` Treasury + Federal Reserve | 2024-10-28..2026-11-30 | ≤ 8 GETs | `us-nominal-yield-identity`, `-coverage`, `us-bill-3m-convention` |
| 5 | `usd-25f-calendar` | F23, F24 + F7/F25 evidence | `S11` subscribed RapidAPI product | 2024-09-03..2026-11-30 | ≤ 40 requests | `rapidapi-calendar-universe`, `-importance-and-vintage`, `-consensus-evidence` |

Assignment files: `docs/orchestration/assignments/usd-25f-<worker>.md`, one active assignment per worker, read
by absolute path from the canonical root. Each one carries the same ten sections — scope, source and factors,
requested range and warm-up, existing data to reuse, permitted requests and budget, owned files, boundaries,
evidence and validation, expected return, reporting — and each one states the gate position it does not move:
`bulk_collection_authorised: false`, `source_confirmation_required_before_collection: true`.

## 3. Series ownership — no two workers may fetch the same series

| Series | Owner | Note |
| --- | --- | --- |
| VIX daily close | `usd-25f-cboe` | 725 records are a reuse candidate only; F1 is not collected until the ten-close test passes |
| Real 10Y, real 5Y | `usd-25f-real` | both publishers, both legs |
| Nominal 10Y, 5Y, 3M (both conventions) | `usd-25f-nominal` | `DTB3` lineage and `DGS3MO` lineage, unconverted |
| DGS2 | sealed slice `front-v6` | nobody collects it; the nominal worker takes ≤ 10 rows as `identity_check_only` |
| ACM term premium | `usd-25f-acm` | NY Fed only |
| US event schedule, consensus fields | `usd-25f-calendar` | one vendor product |
| Session calendar | none | read from `h1-v1/vix.json` / `broad.json`; no worker fetches a calendar |
| Broad dollar, German 2Y, credit OAS, gold, QQQ | nobody | already stored or unresolved for another reason |

The overlaps that would matter are closed on purpose: the nominal worker may not fetch a real leg, the real
worker may not fetch a nominal leg, and neither may fetch DGS2. Each assignment says so in its own words, so a
reviewer never has to infer it from the file list.

## 4. The register and the transport

`docs/orchestration/projects.json` now carries five worker rows, each with the assignment id currently in force:
`usd-25f-acm-002`, `usd-25f-cboe-002`, `usd-25f-real-001`, `usd-25f-nominal-001`, `usd-25f-calendar-001`. All
five are registered at the status spelling this register uses for a published but unstarted assignment,
`instructions_published_awaiting_worker`, and a status changes only on evidence — a submission path from
`submit`, or a recorded reply. The coordinator row now names this file.

What the transport enforces by code, unchanged from the pilot:

- `submit` refuses an unknown `worker_id`, a `worktree` or `branch` that disagrees with the register, and an
  `assignment_id` that is not the one in force (`Assignment is not current`) — so a report filed under `-001`
  against a `-002` register cannot be mistaken for current;
- `submission_id` publication is an exclusive hard link, so a report cannot be replaced by resubmission with the
  same id (idempotent resubmission therefore means *the same bytes produce the same file*, not a second file);
- `reply` is bound to the sha256 of the filed bytes and is refused otherwise;
- `coordination.js` runs only at `D:/trading-agent-data-gatherer` and never executes a worker-supplied command,
  path or Git action;
- `.local/` and root `tmp/` are gitignored, so envelopes and raw captures cannot be committed by accident;
- `core.hooksPath` is `.githooks`, so `scripts/check-repo-for-secrets.ps1 -Mode staged` runs on every commit from
  every one of the five worktrees.

## 5. Can five run at once? Yes — here is what that rests on

There is no shared mutable state between the five workers, by construction rather than by scheduling:

- **Worktrees:** one per worker, five distinct branches, no shared checkout.
- **Owned files:** two or three committed paths each — fourteen in all — and the fourteen are disjoint:
  verified against the working tree, none exists yet.
- **Staging:** `.local/staging/usd-25f-<worker>/`, one directory per worker, gitignored, and created in all five
  worktrees.
- **Envelope:** each worker writes its own `tmp/` and publishes into `.local/orchestration/inbox/<its own id>/`.
  The publish is an exclusive link, so two workers cannot collide even in the same millisecond.
- **Register:** read-only for workers. Only the coordinator edits it.
- **External resources:** different hosts, except that `usd-25f-real` and `usd-25f-nominal` both read Treasury
  and Federal Reserve — different files, no shared quota, no shared key.

So concurrency is safe; what limits it in practice is that one Cline session runs one agent. Five sessions — or
five `claude`/`codex` CLI invocations, both present at `D:/npm-global` on this machine — is O(windows), not a
correctness problem. The message to paste into each window is in
[`AGENT_MESSAGES.md`](../../../../orchestration/AGENT_MESSAGES.md); the executable launch block is:

```powershell
# One terminal per worker: a session hosts one agent, so five windows are five
# processes. Open five terminals, run one line in each, and paste that worker's
# block from docs/orchestration/AGENT_MESSAGES.md as the first message.
$wt = 'D:/trading-agent-data-gatherer.wt'
Set-Location "$wt/usd-25f-acm";      claude    # window 1
Set-Location "$wt/usd-25f-cboe";     claude    # window 2
Set-Location "$wt/usd-25f-real";     claude    # window 3
Set-Location "$wt/usd-25f-nominal";  claude    # window 4
Set-Location "$wt/usd-25f-calendar"; claude    # window 5

# Start-Process gives the same five windows from one command. Run it from the
# canonical root; nothing in it writes to the repository.
Start-Process powershell -ArgumentList '-NoExit','-Command',"cd '$wt/usd-25f-acm';      claude 'Read docs/orchestration/AGENT_MESSAGES.md and execute the usd-25f-acm message.'"
Start-Process powershell -ArgumentList '-NoExit','-Command',"cd '$wt/usd-25f-cboe';     claude 'Read docs/orchestration/AGENT_MESSAGES.md and execute the usd-25f-cboe message.'"
Start-Process powershell -ArgumentList '-NoExit','-Command',"cd '$wt/usd-25f-real';     claude 'Read docs/orchestration/AGENT_MESSAGES.md and execute the usd-25f-real message.'"
Start-Process powershell -ArgumentList '-NoExit','-Command',"cd '$wt/usd-25f-nominal';  claude 'Read docs/orchestration/AGENT_MESSAGES.md and execute the usd-25f-nominal message.'"
Start-Process powershell -ArgumentList '-NoExit','-Command',"cd '$wt/usd-25f-calendar'; claude 'Read docs/orchestration/AGENT_MESSAGES.md and execute the usd-25f-calendar message.'"

# `codex` sits beside `claude` and is interchangeable for this purpose. The
# mailbox is not interchangeable: every call is the canonical script by absolute
# path, from whichever directory the session happens to sit in.
node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <envelope>
node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker <id>

# Coordinator terminal, from the canonical root, read-only:
node scripts/coordination.js check
```

Run those from the canonical root. Nothing in that block writes to the repository; each window's own first act is
to read its assignment by absolute path and record `git rev-parse HEAD` as its `base_commit`.

## 6. The six acceptance checks

A submission is reviewed on its bytes. Each check is external to the worker's own account of itself:

1. **Correct acknowledgement.** The envelope's `assignment_id` is the one in force for that `worker_id`, its
   `worktree` and `branch` equal the register's, and `base_commit` equals the worktree's own HEAD at start. A
   mismatch is `changes_requested`, not a conversation — `submit` already refuses two of the three.
2. **Output containment.** Exactly the three owned committed paths changed, and nothing else: `git diff
   --name-only <base>..HEAD` plus `git status --porcelain` must show the owned set and nothing outside it. A
   touched `data/`, `datasets/`, `config/`, `lib/`, `scripts/` or another worker's path fails the check outright.
3. **Non-overwriting submissions.** The submission id was new; the files it names did not exist before the run;
   and no earlier worker's artifact was modified. Exclusive link plus a pre-run path check prove it, rather than
   trusting the report.
4. **Wrong-model zero calls and zero writes.** No request left for a host outside the assignment's list, no FRED
   or ALFRED call anywhere, no storage write, no model definition, no gate flag moved. Checked against the
   worker's own request log and the diff — a request log with an unlisted host is a failure even if the numbers
   are right.
5. **Idempotent resubmission.** Filing the same envelope twice produces one file: the second `submit` fails on the
   existing id rather than replacing it, and the report is reproducible from its staged inputs. A worker that
   re-writes its own artifact with different bytes under the same id has broken the check, not repeated it.
6. **Real evidence or a specific blocker.** Every claim carries a source, a receipt (`received_at_utc`, URL,
   status, bytes) and an availability line; a `blocked` report names what was tried, at what address, with what
   answer. "No data available" is not a finding; "HTTP 403 with this body from this URL at this time" is.

## 7. Where progress is recorded

The worker states are **Not started**, **In progress**, **Blocked** and **Collected**, and they live in two
places only:

- the register row's `status`, which changes on evidence and is what `check` prints;
- the closing table in section 8, which the coordinator re-issues as submissions arrive.

The published progress feed is **not** re-purposed. `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` and
`16_DASHBOARD_PROGRESS_FEED_20261207.md` report three different stages — source access, dataset storage and
engine consumption — read by `scripts/build_usd_25f_collection_feed.js` from committed evidence. A worker
finishing a sample moves none of them: access is still partial, `front-v6` is still the only stored component,
and no run has loaded an export. Making the feed say "In progress" would conflate a running agent with a stored
dataset, which is the exact confusion that page exists to prevent. The worker table is the operational layer
above it, and the two are reconciled in section 8 by stating both.

## 8. Closing table — reissued as submissions arrive

| Worker | Factors | Running status | Data obtained | Stored? | Blocker or next action |
| --- | --- | --- | --- | --- | --- |
| `usd-25f-acm` | F21 | Not started | none yet | no — `front-v6` is DGS2, not ACM | start; no blocker beyond the runtime limit |
| `usd-25f-cboe` | F1, F14 | Not started | none yet | F1 reuse candidate only: 725 records, compatibility unchecked | start; F14 data side is new |
| `usd-25f-real` | F4, F20 | Not started | none yet | no | start; stored legs end 2026-09-30 |
| `usd-25f-nominal` | F18, F21 | Not started | none yet | DGS2 sealed, 521/521, `front-v6` | start; 43-weekday tail unconfirmed |
| `usd-25f-calendar` | F23, F24 | Not started | none yet | no | start; `D3` and `D4` remain owner decisions |

Nothing in the "Stored?" column changes on a submission. A worker collecting a sample stores nothing; storage is
a separate guarded step the coordinator performs after an `accepted` reply, and it is what the feed reports.

## 9. What this dispatch does not authorise

No source approval, no rights decision, no purchase, no subscription change, no credential, no storage write, no
schema change, no workflow or model change, no engine load, and no factor readiness claim. The six open decisions
that gate these factors — `D1`, `D3`, `D4`, `D5` and the questions beside them — stay open with
`owner_decision: null` until the owner closes them. Five workers collecting evidence is not five decisions made.

