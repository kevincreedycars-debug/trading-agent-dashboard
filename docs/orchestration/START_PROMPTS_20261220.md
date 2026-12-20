# USD 25-factor handover and start prompts — 2026-12-20

This file records what is **prepared**, **delivered**, **started** and **verified** for the continuation of
the USD 25-factor request. A start prompt is not a dispatch. The coordination register is unchanged: no
worker id was invented, no register row or assignment file was overwritten, and the file mailbox does not
launch Cline.

## Identity and Phase 2 location

- Repository: `trading-agent-dashboard` (origin `https://github.com/kevincreedycars-debug/trading-agent-dashboard.git`).
- Working branch: `docs/backtest-engine-manual-v2`.
- Phase 2 commits (scoped):
  - `b7c61a74512808654d304fdcff2cf5bf8cfad9d6` — the versioned request, private evidence gate, unsent briefs, tests and builders.
  - `5cf4dcc16` — inventory-status separation, evidence scopes and proxy-count guards; no change to the request fingerprint.
- Request: `data/usd-layer1-inputs/usd-25f-collection-request-v1.json` — `usd-25f-collection-request` v1.
- Fingerprint: `4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f`
  (sha256 of the JSON body without `request_sha256`; re-computed from the working file and from the commit).
- What is *not* in these commits: `docs/backtester-architecture/*`, `scripts/check-backtest-engine-manual-claims.js`,
  `tests/backtest_engine_manual.test.js` and the untracked `data/usd-layer1-backtester/n8n/test-selection-verification-20261205.json`
  remain uncommitted from the separate architecture-document workstream. Private evidence stays under `.local/`
  or `tmp/` and is never committed.

## Readability proof for each intended window

The worktrees below share this repository's object store. From each one, `git cat-file -e` succeeds for
`b7c61a745:data/usd-layer1-inputs/usd-25f-collection-request-v1.json`,
`b7c61a745:lib/layer1_backtesting/usd_25f_evidence_gate.js` and
`b7c61a745:docs/orchestration/UNSENT_BRIEFS_20261220.md` (request, gate and brief). The request read through
the object store recomputes the same fingerprint.

| Window | Path | Branch | HEAD | State |
| --- | --- | --- | --- | --- |
| Data Gatherer | `D:/trading-agent-data-gatherer` | `workers/usd-25f-521-run-20261210` | `4fd849e70` | 8 local modifications; private evidence at `.local/usd25f` |
| Research owner | `D:/trading-agent-data-gatherer.wt/required-inputs` | `design/required-inputs-checklist-20261205` | `dcbc690de` | clean |
| V2 owner | `D:/trading-agent-dashboard-codex` | `docs/backtest-engine-manual-v2` | `5cf4dcc16` or later on the same branch | 39 unrelated local modifications; request/gate/brief checked out |
| Dashboard owner | `D:/trading-agent-dashboard-codex.wt/usd-l1-panel` | `integration/usd-l1-data-sources-20261203` | `6b03b35bf` | clean |

None of the windows was started by this pass. No submission exists, so no status advances.

## Start prompt — Data Gatherer window

```text
You are the Data Gatherer owner window, branch workers/usd-25f-521-run-20261210 at 4fd849e70 in
D:/trading-agent-data-gatherer (keep your 8 local modifications; do not reset them).

Read the committed USD 25-factor request without touching git branches:
  git show b7c61a745:data/usd-layer1-inputs/usd-25f-collection-request-v1.json
  git show b7c61a745:lib/layer1_backtesting/usd_25f_evidence_gate.js
  git show b7c61a745:docs/orchestration/UNSENT_BRIEFS_20261220.md
Request: usd-25f-collection-request v1, fingerprint
4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f.
Task: usd-25f-gatherer-dryrun-001 v1 (UNSENT brief; read it in full first).

Do the read-only inventory comparison for all 521 starts at 05:00 Europe/London: check the registered
credential locations and n8n deployment records without printing secrets; if no credential resolves, name
the exact check and the host and continue against .local/usd25f. Verify the 80 observations and 16 source
ids; separate proposed sources from confirmed usable products; check every lookback (the 30-day lead must
not truncate longer histories); keep QQQ/NAS100 quarantined; preserve v8, D1 and D4; reuse eligible evidence
only; keep outcomes separate; group shared gaps into one work item. No download, purchase, account, workflow
run, storage write, model change or H1 rerun. Write only your own private tmp/ or .local/staging paths.
Report the private comparison location, its sha256, the request fingerprint, and any negative result.
```

## Start prompt — Research owner window

```text
You are the Research owner / Astra window, branch design/required-inputs-checklist-20261205 at dcbc690de in
D:/trading-agent-data-gatherer.wt/required-inputs (clean tree).

Read the committed USD 25-factor request with:

## Start prompt — V2 owner window

```text
You are the V2 owner window, branch docs/backtest-engine-manual-v2 at 5cf4dcc16 or later in
D:/trading-agent-dashboard-codex (do not touch or commit the unrelated docs/backtester-architecture and
manual-test modifications already in this checkout).

Request: usd-25f-collection-request v1 at data/usd-layer1-inputs/usd-25f-collection-request-v1.json,
fingerprint 4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f.
Task: usd-25f-v2-gate-001 v1 (UNSENT brief in docs/orchestration/UNSENT_BRIEFS_20261220.md).

Work read-only on G2, G16 and G19: keep the unapproved qqq proxy out of every vote; exercise the private
gate with the named timing fixtures (late revision, unclosed bar, London DST clock changes, unchanged
release, venue closure, verified empty schedule, missing forecast); keep NO_APPROVED_READER visible and keep
a test receipt distinct from a real delivery and from public publication. No model, dataset, store, workflow
or seal edit; no H1 rerun; no proxy approval. Report the receipt path, sha256 and any refusal code.
```

## Start prompt — Dashboard owner window

```text
You are the Dashboard owner window, branch integration/usd-l1-data-sources-20261203 at 6b03b35bf in
D:/trading-agent-dashboard-codex.wt/usd-l1-panel (clean tree).

Read the committed USD 25-factor request and briefs with:
  git show b7c61a745:data/usd-layer1-inputs/usd-25f-collection-request-v1.json
  git show b7c61a745:docs/orchestration/UNSENT_BRIEFS_20261220.md
Request: usd-25f-collection-request v1, fingerprint
4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f.
Task: usd-25f-status-consistency-001 v1 (UNSENT brief; read it in full first).

Work read-only on G3, G4, G17 and G18: verify the dashboard prompt and private import path separately from
their offline helpers; keep stored historical evidence, current requested coverage and the last version read
apart; do not publish v8 as current 25-factor readiness; keep negative results. No model, dataset, store,
workflow or seal edit, no acquisition and no H1 rerun. Report the test and file evidence with sha256.
```

## State, stated plainly

- Prepared: request, gate, four UNSENT briefs, this handover and start prompts.
- Delivered: the scoped commits exist in the shared object store and each window above can read them.
- Started: **no**. No VS Code window was launched by this pass and the mailbox cannot launch one.
- Verified: **no worker submission**. Delivery is proved by `git cat-file -e` and the fingerprint recomputation;
  completed work still requires a private response tied to the exact task id, task version and request fingerprint.

  git show b7c61a745:data/usd-layer1-inputs/usd-25f-collection-request-v1.json
  git show b7c61a745:docs/orchestration/UNSENT_BRIEFS_20261220.md
Request: usd-25f-collection-request v1, fingerprint
4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f.
Task: usd-25f-research-adjudication-001 v1 (UNSENT brief; read it in full first).

Trace the ten unmapped factors (F7, F8, F9, F12, F13, F16, F17, F21, F22, F25) and their outstanding rules
to the final adjudication passages: backtester/lib/usd_layer1_backtester/adjudication_review.js joined to
data/research/usd-session/final-adjudication-manifest.json, the v0.1.2 assignment notes 04, 07, 09, 28 and
34, config/usd_l1_factor_rulebook_v1.json and the v2 draft. Record exact approved mappings only where
supported; distinguish internal rules from missing source data; state the remaining ambiguity and the
smallest decision for each factor, including F21's role and historical version. Do not approve a rule, sign
PA-1 or promote a draft. Write only your private tmp/ or .local/staging paths and report the evidence path
and sha256.
```
