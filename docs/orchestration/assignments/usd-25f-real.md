# F4 and F20 real yields — primary-publisher identity, full-range coverage and per-row publication dates

Assignment: `usd-25f-real-001`. Published 2026-12-08.
Worker: `usd-25f-real`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-real`.
Branch: `workers/usd-25f-real-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 five-worker instruction and the standing direction to keep collecting
independently specified raw inputs. Source route `S2` in
`v0.1.2/inventory/usd-25f-source-research-20261207.json` records `needs_owner_permission: false` and
`spends_credits: false`.

## Scope

The register stores one real leg and calls the rest absent. Your job is the identity, the range and the clocks —
not the delta.

1. **Identity mapping, from the register's name to the publisher's own field.** The register names `DFII10` and
   `DFII5` (as series names) and "matched DGS10/DGS5" as nominal legs. Map each real name to the field the
   primary publisher actually serves, on both publishers route `S2` names: the U.S. Treasury "Daily Treasury
   Real Yield Curve Rates" and the Federal Reserve H.15 inflation-indexed constant-maturity rows. Record the
   field label, the units, the frequency, the quoting convention (par yield, percent per annum, business-day,
   not an investment-basis bill quote) and whether the two publishers agree. A mapping is a statement about
   names; it renames nothing.
2. **Full-range capture**, 2024-10-28 .. 2026-11-30: 10-year real and 5-year real, every business-day row the
   publisher serves. 546 weekdays in range, of which 25 (`2024-10-28..2024-11-29`) are the declared warm-up and
   521 (`2024-12-02..2026-11-30`) are the scored sessions. Both legs, both publishers where both serve them.
3. **Per-row publication dates, not an observation-date-plus-clock rule.** This is `S2`'s own blocking action,
   quoted in full below. For at least ten rows spread across the range (at least three in the 2024 warm-up, at
   least three in 2025, at least four in 2026), give the evidence that dates the row: the file's own header or
   as-of line, the release page's date, or the publisher's stated release clock with the conversion. For the
   rest, state the documented convention and mark `per_release_record: false`. Never let an observation date
   stand in for a release date.
4. **Coverage against the 521 sessions.** For every one of the 521 session starts, state which real observation
   is the most recent one published before that session's 05:00 Europe/London cutoff, or `MISSING` with the
   reason. List every session date with no prior valid observation. The inventory records the stored series as
   998 rows ending **2026-09-30**, which leaves the 43 weekdays `2026-10-01..2026-11-30` as a known gap —
   confirm or refute that independently, from the source, not from the inventory.
5. **State the exclusion.** The nominal legs `DGS10`/`DGS5` are owned by worker `usd-25f-nominal` in
   `D:/trading-agent-data-gatherer.wt/usd-25f-nominal`. You fetch none of them, and you say so in the artifact,
   so the coordinator never has to guess whether a nominal row here is a duplicate.

## Source and factors

- Source route `S2` "Federal Reserve and Treasury direct"; hosts `home.treasury.gov` and
  `www.federalreserve.gov` only.
- Factors: **F4** `live.f4-real-yield-delta` (`CH-F4`, `UNRESOLVED`; variables `DFII10`, optional `DFII5`,
  matched `DGS10`/`DGS5`) and **F20** `rates.real-yield-delta` (`CH-F20`, `CONDITIONAL`; variables `DFII5`,
  `DFII10`, matched nominal legs).
- `S2`'s blocking action, verbatim: *"Build a direct-source identity mapping and sample the 2024 warm-up, 2025
  and 2026 windows per row before any coverage claim; verify publication dates per row rather than an
  observation-date-plus-clock rule."*
- Neither factor becomes ready from this work. `D5` (the remaining FRED series on a storage-only basis) and
  question `Q-04` are open and take no part in it.

## Requested range and warm-up

- Declared warm-up, `assignment.config.json` → `warmup.us_real_rates`: 20 business days, retrieval start
  **2024-10-28**, *"20 prior valid business-day observations plus a five-weekday reserve for holidays."* That is
  a floor, not a target: capture every business-day row the publisher serves from 2024-10-28.
- Scored sessions: 521, `2024-12-02 .. 2026-11-30`, the period the assignment config records.
- Nothing outside 2024-10-28 .. 2026-11-30 is read.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` and `.../broad.json` — their `records[].session_date` lists are
  the shared session calendar. Read it; do not fetch a calendar.
- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F4 and F20 rows, read-only, for the stored-state
  claim you are asked to confirm or refute.
- `v0.1.2/acquisition/samples/treasury-yield-curve-sample.json` — an earlier bounded Treasury sample; read it,
  do not overwrite it.
- `v0.1.2/acquisition/samples/provider-subscription-audit-20261207.json` — its `storage_reuse` block is where
  the stored-row claim comes from; read-only.
- Nothing else. You are not collecting VIX, the broad dollar, DGS2 or the ACM premium: all four already exist or
  belong to another worker.

## Permitted requests and budget

- **At most 6 HTTP GETs**: up to three to `home.treasury.gov` (the real yield curve CSV, one request per
  calendar year 2024/2025/2026), up to two to `www.federalreserve.gov` (the H.15 release page and its
  data-download file), and up to one to either host for the methodology page that states the quoting
  convention. Record every request: URL, UTC timestamp, status, byte count.
- **No API key, no FRED/ALFRED call, no storage write, no credential, no purchase.** FRED is gated by decisions
  `D1`/`D5`, whose `owner_decision` is `null`; using it would spend an authorisation you have not got. If a
  publisher serves the rows only through an interactive form you cannot address, submit `blocked` with the exact

## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no new credential. Do not touch
`data/usd-layer1-backtester/h1-v1/*`, `datasets/*`, or any other worker's files. Do not merge, rebase onto, or
push another branch. A real yield is not a nominal yield and not a breakeven; do not compute one from the other.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # all three committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your three files
```

Every captured row carries: observation date, value, units, publisher, the request receipt
(`received_at_utc`, URL, status), and `per_release_record: true|false` with its evidence. A value with no
availability line is not evidence. State the observed request count against the budget of 6, and the captured
business-day count against the 546 weekdays in range.

## Expected return

One submission, status `ready_for_review`, containing: the identity mapping for both legs on both publishers
with units and quoting convention, the 2024-10-28..2026-11-30 capture, the ten-or-more per-row publication
evidences, the 521-session coverage with every missing date and its reason, the explicit statement that no
nominal leg was fetched here, and the three committed artifact hashes. If the two publishers disagree on a value
or a name, that is the finding — report it and pick neither. If the publisher cannot be read, submit `blocked`
with what you tried; that is not a claim that no evidence can exist.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-real`.

  URL shape you observed.
- Raw response bytes go to staging only: `.local/staging/usd-25f-real/` (gitignored). Nothing raw is committed.

Gate position: `assignment.config.json` records `bulk_collection_authorised: false` and
`source_confirmation_required_before_collection: true`. This assignment is bounded sampling under the owner's
2026-12-08 dispatch instruction, not bulk collection and not a source approval; it moves no gate flag and claims
no factor readiness.

## Owned files

You may write exactly three committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-real-yield-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-real-yield-publication-dates-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-real-yield-coverage-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-real/` (raw). If any of those
committed paths already exists, stop and report instead of overwriting it. Every `git commit` you make goes on
`workers/usd-25f-real-20261208` and nowhere else.


Do not join real to nominal, do not compute a yield delta, a breakeven, a slope or any factor value, and do not
write to storage.
