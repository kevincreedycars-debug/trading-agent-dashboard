# Two-worker collection pilot — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2
**Written:** 2026-12-08 (Europe/London) · **Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`
**Authority:** the owner's 2026-12-08 instruction to prepare a two-worker collection pilot, keep the F3 model
question with the coordinator, and keep collecting independently specified raw inputs meanwhile.

**Boundary:** no purchase, no subscription, no provider enquiry, no credential, no storage write, no
workflow change, no schedule, no dashboard file. Neither worker has been started: this note describes a
prepared handoff, not a running one.

## 1. What was reused, not rebuilt

The transport was already on this branch (`scripts/coordination.js`, `tests/coordination.test.js`, `npm run
test:coordination`, 4/4 passing). What was missing was the register that transport reads, so it was restored at
its documented path from `recovery/usd-crash-20261114` — same schema, same worker-id slug rule, same status
spelling `instructions_published_awaiting_worker`, same acceptance-by-hash-bound-reply. No second registry, no
new orchestration layer, no monitor, no dashboard.

- Register: [`docs/orchestration/projects.json`](../../../../orchestration/projects.json) — canonical root
  `D:/trading-agent-data-gatherer`, mode `manual-file-mailbox`, two worker rows.
- Protocol: [`docs/orchestration/README.md`](../../../../orchestration/README.md).
- Prompts: [`docs/orchestration/AGENT_MESSAGES.md`](../../../../orchestration/AGENT_MESSAGES.md).
- Worktree convention reused from this repository's own lanes: `D:/trading-agent-data-gatherer.wt/<lane>`.

## 2. The two assignments

Both are routes with `needs_owner_permission: false` and `spends_credits: false` in
`inventory/usd-25f-source-research-20261207.json`, on two different hosts, so neither duplicates the other's
downloads and neither waits on a source decision.

| | Worker `usd-25f-acm` | Worker `usd-25f-cboe` |
|---|---|---|
| Factor | **F21** `rates.term-premium-and-curve` | **F1** `risk.vix-level-and-regime` |
| Route | `S8` NY Fed ACM term premium | `S4` Cboe VIX official daily close |
| Host | `www.newyorkfed.org` only | `cdn.cboe.com`, `www.cboe.com` only |
| Job | read the published series for two bounded windows, record per-observation availability and the publisher's update convention, match 10 session dates to the stored legs | compare 10 stored closes against the publisher's current bytes (8 ordinary, ≥1 early close, ≥1 holiday that must be **absent**), record availability and quote Cboe's storage and derived-reuse terms |
| Dates | obs 2024-11-25..2024-12-31 and 2026-10-19..2026-11-30; scored sessions 2024-12-02..2024-12-31 (22) and 2026-11-02..2026-11-30 (21) | the ten closes listed in the assignment; two Thanksgiving dates must be absent |
| Warm-up | five weekdays before each end captured, not scored (the DGS2 slice's own rule, not widened) | none needed: the stored series is already complete |
| Reuses | `h1-v1/vix.json` + `broad.json` session dates as the shared calendar; `real.json`, `front.json` legs read-only | `h1-v1/vix.json` (725 records) as the stored side, read-only; `v0.1.1` sample read-only |
| Budget | ≤ 6 HTTP GETs, no key, no FRED | ≤ 3 HTTP GETs, no key, no FRED |
| Owned files | `acquisition/samples/nyfed-acm-term-premium-sample-20261208.json`, `…-source-convention-20261208.json` | `acquisition/samples/cboe-vix-close-comparison-20261208.json`, `…-storage-terms-20261208.json` |
| Staging | `…wt/usd-25f-acm/.local/staging/usd-25f-acm/` (gitignored) | `…wt/usd-25f-cboe/.local/staging/usd-25f-cboe/` (gitignored) |

Neither worker collects DGS2 or the German ZAR history: both already exist and are not theirs to re-collect.

## 3. What is enforced, and what is only written down

**Enforced by code:**

- the mailbox refuses an unknown `worker_id`, a submission whose `worktree` or `branch` disagrees with the
  register, a `submission_id` that already exists (the write is exclusive, so a report cannot be replaced), and
  a reply whose `submission_sha256` does not match the filed bytes;
- `scripts/coordination.js` refuses to run anywhere but the canonical root named in the register, and it never
  executes a worker-supplied command, path or Git action — it only writes and reads files;
- `core.hooksPath` is now set to `.githooks` in this repository, so `scripts/check-repo-for-secrets.ps1 -Mode
  staged` runs on every commit from either worktree (verified: the pilot commit `dfd8e5ec` was made through it);
- `.local/` and root `tmp/` are gitignored, so a submission envelope and raw captures cannot be committed by
  accident (`git check-ignore` confirms `.gitignore:36:.local/`).

**Only written down, not enforced — stated plainly:** separate worktrees do **not** separate credentials. The
machine-level secret store `%USERPROFILE%\.trading-agent-dashboard\secrets\credentials.clixml` and every
inherited environment variable are readable by both windows and by the coordinator. The prohibitions on writing
storage, deploying, editing model definitions, purchasing access and merging shared files are **instruction-only
restrictions**, and each worker is told so. Nothing in this pilot is a sandbox.

## 4. Proof run (read-only, and it left nothing behind)

| probe | result |
|---|---|
| `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-acm` run **from inside** the worker worktree | works: the canonical root is derived from the script, the register row is returned, `pending 0`, `errors 0` |
| `submit` of an envelope naming the canonical checkout instead of the worktree | **refused**: `Worktree does not match register`, exit 1, real inbox 0 files — the probe was deleted afterwards, nothing was filed |
| full round trip in a throwaway root under `%TEMP%` (own `git init`, own register, same CLI) | `submit` returned sha256 `fa33eade…`; `reply` with `accepted` bound to that hash returned `56ec9487…`; `check` then reported the submission `state: accepted`, `pending 0`, `errors 0`; the throwaway root was deleted |
| `npm run test:coordination` | 4/4 passing, including the hash-mismatch and retired-assignment cases |
| `npm run data-gatherer:check`, `node --test tests/data_gatherer_package.test.js tests/h1_evidence.test.js` | pass (the second pair is the suite the Cboe worker is told to run) |
| `node scripts/build_usd_25f_collection_feed.js --check` | pass, with §§13.12-13.13 appended |

**Not proved, because it has not happened:** no worker window has been opened, no assignment has been read by a
worker, and no submission exists, so `check` reports `pending 0` on the real mailbox. The first real submission
is the remaining half of the proof.

## 5. Opening the windows

Nothing here launches or supervises a Cline window. The coordinator cannot start a chat, type into it or watch
it; it can only read what the worker files. Minimal steps, once per window:

```powershell
code -n "D:\trading-agent-data-gatherer.wt\usd-25f-acm"
code -n "D:\trading-agent-data-gatherer.wt\usd-25f-cboe"
```

In each window: open the Cline panel, paste the matching prompt from
[`docs/orchestration/AGENT_MESSAGES.md`](../../../../orchestration/AGENT_MESSAGES.md) verbatim, and approve the
tool calls it asks for. `saoudrizwan.claude-dev` 4.1.28 is the installed Cline; when it runs a command the
terminal takes keyboard focus, and `Ctrl+'` (`cline.focusChatInput`, "Jump to Chat Input") returns the cursor to
the chat box. Then, from this checkout:

```powershell
node D:/trading-agent-data-gatherer/scripts/coordination.js check
```

Until a worker files, that command is the honest status. Expanding to five workers waits until these two have
been through one full accept/reply cycle.

## 6. What this pilot still lacks, and is not getting this run

- `tools/project-monitor/start.ps1` and `scripts/monitor-state.js` do not exist in this checkout, and neither
  does `tests/monitor_state.test.js`, so `npm run monitor` and `npm run test:monitor` cannot run here. The pilot
  deliberately does not use heartbeats: the submission and the reply are the record.
- No dashboard, status board, planning document or schedule was built for this pilot. The register, the two
  assignments, the prompts and this note are the whole of it.

