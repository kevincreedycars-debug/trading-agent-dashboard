# F5, F11, F12, F13 broad dollar — the substitute, the official index, and the cutoff

Assignment: `usd-25f-dollar-001`. Published 2026-12-08.
Worker: `usd-25f-dollar`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-dollar`.
Branch: `workers/usd-25f-dollar-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to keep collecting independently specified raw inputs.
Source research records the route as `needs_owner_permission: false` and `spends_credits: false`; this assignment
reads public government pages only.

## Scope

Four factors read a dollar level that is currently a broker substitute (`dxy_level`), while the target label the
book actually names is the ICE cash DXY — which is blocked on `D2`. Your job is to establish what the official
Federal Reserve broad index is, so the difference between "a DXY substitute", "the official broad index" and "the
ICE cash index" stops being a guess.

1. **Identify the official index and its family.** From the Federal Reserve's own H.10 material: the broad dollar
   index (`DTWEXBGS`) and its narrower siblings, what each one weighs, the base and the rebasing history, the
   revision policy, and the unit (an index number, not a price). Say in one sentence why a weighted broad index is
   not the ICE cash DXY that F5's target names.
2. **Capture the coverage window** `2024-10-28..2026-11-30` for the broad index: every business-day value the
   publisher serves, the file's own coverage, and the count against the 546 weekdays in range. If the publisher
   serves only a rolling recent window per file, say how the window was assembled and which files overlap.
3. **Publication timing.** H.10 is released on a stated cadence with a stated release clock. Record both, quote the
   page that says so, and state the consequence for a 05:00 Europe/London session cutoff: which session's value a
   row dated *d* can legitimately serve, and how many of the 521 sessions would be served a stale value under that
   convention. Ten rows get a per-row publication evidence; the rest are marked `per_release_record: false`.
4. **Compare against the stored substitute, without joining.** The stored `dxy_level` came from a broker feed, not
   from ICE. State whether the two indices share a base, a weighting or a rebasing convention, and therefore
   whether a level comparison means anything at all. Do not compute a correlation, a ratio or a factor value.
5. **State the exclusion.** The ICE cash DXY is not yours: `D2` is an owner decision and no enquiry has been sent.
   Say so in the artifact, so no reader mistakes this lane for the target label.

Do not compute F5's delta, F11's momentum, F12's range position or F13's volatility regime, and do not write to
storage.

## Source and factors

- Host: `www.federalreserve.gov` only (the H.10 release page, its data-download files and the index methodology
  documentation). No other host, no FRED.
- Factors: **F5** `live.f5-dxy-broad-dollar-delta`, **F11** `live.f11-usd-session-momentum`,
  **F12** `live.f12-usd-overnight-range-position`, **F13** `live.f13-usd-session-volatility-regime` — all four read
  the same dollar level and all four are `stored_substitute_only`.
- Decisions **D2** (ICE terms) stays open with `owner_decision: null`; your finding does not close it.

## Requested range and warm-up

- Declared warm-up: 20 business days, retrieval start **2024-10-28**.
- Scored sessions: 521, `2024-12-02..2026-11-30`. Nothing outside `2024-10-28..2026-11-30` is read.

## Existing data to reuse (do not re-download)

- `v0.1.2/acquisition/samples/dxy-broker-local-sample.json` — the broker substitute, read-only.
- `v0.1.2/acquisition/samples/ice-dxy-acquisition-options.json`, `ice-index-catalogue-dxy-row.json`,
  `ice-official-page-evidence.json` — the ICE side already researched; read, do not overwrite.
- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F5/F11/F12/F13 rows, read-only.
- `data/usd-layer1-backtester/h1-v1/vix.json` — the session calendar; its `records[].session_date` list ends
  2026-10-12, so sessions after that date have no calendar entry and must be counted separately.

## Permitted requests and budget

- **At most 6 HTTP GETs**, all to `www.federalreserve.gov`. Record every request: URL, UTC timestamp, status, byte
  count.
- **No API key, no FRED call, no storage read or write, no credential, no purchase, no ICE request, no enquiry.**
- Raw bytes go to `.local/staging/usd-25f-dollar/` (gitignored). Nothing raw is committed.

Gate position: `bulk_collection_authorised: false` and `source_confirmation_required_before_collection: true`. This
is bounded sampling under the owner's dispatch instruction, not a source approval.

## Owned files

Exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/broad-dollar-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/broad-dollar-coverage-20261208.json`

plus your own gitignored `tmp/` and `.local/staging/usd-25f-dollar/`. If either committed path exists, stop and
report instead of overwriting it. Every commit goes on `workers/usd-25f-dollar-20261208` and nowhere else.

## Boundaries

No storage write or read, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no credential, no ICE contact. Do not
touch `data/`, `datasets/`, `data/usd-layer1-backtester/h1-v1/*`, or another worker's files. Do not merge, rebase
onto or push another branch. Do not present the broad index as the ICE cash DXY, and do not rebase one onto the
other's scale.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your two files
```

Every captured row carries observation date, value, unit, publisher, receipt and `per_release_record: true|false`
with its evidence. State the observed request count against the budget of 6 and the captured business-day count
against the 546 weekdays in range.

## Expected return

One submission, status `ready_for_review`: the official index identified with its weights, base and revision policy;
the captured window with its first and last date and how it was assembled; the release cadence and clock quoted,
with the cutoff consequence counted in sessions; the substitute comparison stated as far as it can honestly go;
ten publication evidences; the explicit statement that ICE was not contacted and its index not collected; and the
two committed hashes.

## Reporting (mandatory)

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run from the
   canonical root by absolute path;
3. stop and wait: `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-dollar`.
