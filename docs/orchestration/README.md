# Central coordination — this repository's register

Restored 2026-12-08 from the branch that still carried it (`recovery/usd-crash-20261114`) at the same
documented paths. Not a new registry and not a new orchestration layer: the transport
`scripts/coordination.js`, its suite `tests/coordination.test.js` and `npm run test:coordination` were already
on this branch, and this folder is the register that transport reads.

**Canonical root is `D:/trading-agent-data-gatherer`.** `scripts/coordination.js` refuses to run anywhere else,
so every mailbox command below is given by absolute path and run from here — never from a worktree copy.

## What the transport actually is

- `submit` writes one immutable envelope to `.local/orchestration/inbox/<worker>/<submission_id>.json`
  (exclusive link, so a duplicate id cannot replace a report) and returns its path and sha256.
- `reply` writes `.local/orchestration/replies/<worker>/<submission_id>.json` bound to that sha256; a reply to a
  hash that does not match is refused.
- `check` scans every registered worker and reports `pending`, `stale_assignment` and `errors`; malformed
  reports are reported, not skipped.
- It is a **file transport only**: it never executes a worker-supplied command, path or Git action, and it
  reads the worker id, path, branch and assignment id from this register, so a report that disagrees with the
  register is refused (`Worktree does not match register`, `Branch does not match register`, `Unknown worker_id`,
  `Assignment is not current`).
- The mailbox directory `.local/orchestration/` is gitignored and is not a worktree path, so submissions cannot
  be committed by accident.

## Files

- [projects.json](projects.json) — worker ids, worktree paths, branches, assignment ids, status.
- `assignments/<worker>.md` — coordinator-owned, one active assignment per worker.
- `templates/` — `assignment.md`, `submission.json`, `reply.json`.
- [AGENT_MESSAGES.md](AGENT_MESSAGES.md) — the messages to paste into the worker windows.

## Register status spelling

A newly published assignment is registered with status **`instructions_published_awaiting_worker`** and
nothing else, and a status only changes on evidence: a submission path from `submit`, or a recorded reply.

That second status is **`submission_accepted_evidence_integrated`**. It is used only when three things are on disk
at once — the inbox submission, the hash-bound reply with `decision: accepted`, and the note that records what the
evidence settled. The register row then carries the reply path in `last_verified`. A status is never moved forward
because a note was written or because a worker said it was done.

## Commands

```powershell
node D:/trading-agent-data-gatherer/scripts/coordination.js check
node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-acm
node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <envelope.json>
node D:/trading-agent-data-gatherer/scripts/coordination.js reply  --file <reply.json>
npm run test:coordination
```

## Acceptance

The coordinator is the only integrator. A submission is reviewed on its bytes: identity, coverage, timestamps,
rights and duplicates are re-derived from the staged artifacts, then a hash-bound reply records one decision —
`accepted`, `changes_requested`, `blocked` or `acknowledged`. `accepted` means the *evidence* was accepted; it
does not import anything. Import into any dataset happens afterwards through the guarded ingestion path, and a
worker never writes storage, a workflow, a dashboard file or a model definition.

## What is missing here, stated plainly

- The tray monitor (`npm run monitor`, `tools/project-monitor/start.ps1`) and `scripts/monitor-state.js` do not
  exist in this checkout, and `tests/monitor_state.test.js` does not either, so `npm run test:monitor` cannot
  run here. The pilot does not use heartbeats; the submission and the reply are the record.
- The coordination bridge and the VS Code mailbox-extension badge are not installed here. A worker's own
  filing works without them.
- `saoudrizwan.claude-dev` 4.1.28 is the installed Cline. Its `createTerminal`/`sendText`/`show()` path still
  takes keyboard focus when a command runs, and `cline.focusChatInput` ("Jump to Chat Input", `Ctrl+'` on
  Windows) is still contributed, which is the one keystroke that returns the cursor to the chat box.
