# F3 German 2Y leg — which series is stored, which one should be, and from when

Assignment: `usd-25f-german-001`. Published 2026-12-08.
Worker: `usd-25f-german`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-german`.
Branch: `workers/usd-25f-german-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to keep collecting independently specified raw inputs.
Source research records the route as `needs_owner_permission: false` and `spends_credits: false`; this assignment
reads public pages only.

## Scope

The stored `de_2y_yield` key is not one series. The inventory records 2,134 rows over 2,113 distinct dates with 21
duplicated dates, two vendor symbols sharing the key (a Bundesbank `ZAR` identifier and `DE2Y_PLACEHOLDER`), and a
last observation of 2026-04-30. Your job is to say precisely which publisher series the good rows are, and to show
what the publisher actually serves for the window that is missing.

1. **Identify the series from the publisher.** Bundesbank's `ZAR` family publishes derived yield curves; the
   2.0-year point with annual coupon is the pairing candidate for US `DGS2`, while `ZST` is the zero-coupon family
   with no automatic US partner. Record the exact series code, the maturity point, the coupon basis, the unit
   (percent per annum), the frequency and the yield-curve methodology version the publisher names. One sentence
   each on why `ZAR` and `ZST` are not interchangeable.
2. **Characterise the placeholder.** `DE2Y_PLACEHOLDER` is not a publisher identifier. Say what a row written under
   it could be, and state that you cannot tell from the publisher which dates those are — that part needs a storage
   read, which is not yours to make. Do not attempt to repair, delete or re-key anything.
3. **Capture the coverage window** `2024-10-28..2026-11-30`: every business-day value the publisher serves for the
   identified series, and the exact date range the publisher's own file or endpoint covers. State how many of the
   546 weekdays in range the publisher served, and list any German market holiday the curve does not print.
4. **Publication timing per row, for ten rows** — at least three in the 2024 warm-up, three in 2025, four in 2026 —
   with the evidence that dates the row: the file's own as-of line, the release page, or the publisher's stated
   clock with the conversion. For the rest, state the documented convention and mark `per_release_record: false`.
   A daily curve with an 11:00 CET publication is not available at a 06:00 London cutoff on its own observation
   date: if that is what you find, say it plainly and count how many sessions it affects.
5. **State the exclusion.** The US leg `us_2y_yield` is stored and owned by the batch-1 nominal lane. Fetch none of
   it, and do not compute the spread — F3's `us-de-2y-spread` is a factor value, and factors are not collected.

Do not difference the two legs, do not convert a yield basis, and do not write to storage.

## Source and factors

- Hosts: `www.bundesbank.de` and `api.statistiken.bundesbank.de` only. The public time-series endpoints there need
  no key; if the one you try does, say so and fall back to the published file rather than inventing a credential.
- Factor: **F3** `live.f3-us-de-2y-spread-delta` (`CH-F3`, `UNRESOLVED`, inventory state `stored_partial`).
- Decision **D6** (confirm `ZAR` rather than `ZST` as the pairing) stays open with `owner_decision: null`. Your
  finding is the evidence for it; it is not the decision.

## Requested range and warm-up

- Declared warm-up: 20 business days, retrieval start **2024-10-28**.
- Scored sessions: 521, `2024-12-02..2026-11-30`. Nothing outside `2024-10-28..2026-11-30` is read.

## Existing data to reuse (do not re-download)

- `v0.1.2/acquisition/samples/bundesbank-german-2y-convention-sample.json` — the earlier convention capture; read
  it, do not overwrite it, and say where your reading agrees or differs.
- `v0.1.2/acquisition/samples/bundesbank-german-2y-collection-record-20261207.json` — the earlier collection record.
- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F3 row, including the stored-state figures quoted above.
- `data/usd-layer1-backtester/h1-v1/vix.json` — its `records[].session_date` list is the session calendar; read it,
  do not fetch a calendar. Note that it ends 2026-10-12, so sessions after that date have no calendar entry to check
  against and must be counted separately.

## Permitted requests and budget

- **At most 8 HTTP GETs**: up to four to `www.bundesbank.de`, up to four to `api.statistiken.bundesbank.de`.
  Record every request: URL, UTC timestamp, status, byte count.
- **No API key, no storage read or write, no credential, no purchase, no provider enquiry.**
- Raw bytes go to `.local/staging/usd-25f-german/` (gitignored). Nothing raw is committed.

Gate position: `bulk_collection_authorised: false` and `source_confirmation_required_before_collection: true`. This
is bounded sampling under the owner's dispatch instruction, not a source approval.

## Owned files

Exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/de-2y-yield-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/de-2y-yield-coverage-20261208.json`

plus your own gitignored `tmp/` and `.local/staging/usd-25f-german/`. If either committed path exists, stop and
report instead of overwriting it. Every commit goes on `workers/usd-25f-german-20261208` and nowhere else.

## Boundaries

No storage write or read, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no credential. Do not touch `data/`,
`datasets/`, `data/usd-layer1-backtester/h1-v1/*`, or another worker's files. Do not merge, rebase onto or push
another branch. Do not re-key, delete or repair the stored series — that is the coordinator's guarded step, and it
runs only after review.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your two files
```

Every captured row carries observation date, value, unit, publisher, receipt and `per_release_record: true|false`
with its evidence. State the observed request count against the budget of 8 and the captured business-day count
against the 546 weekdays in range.

## Expected return

One submission, status `ready_for_review`: the publisher series identified exactly with maturity, coupon basis, unit
and methodology version; the `ZAR`/`ZST` distinction stated in one sentence each; the placeholder's limits stated;
the captured coverage with its first and last date and its holiday gaps; ten publication evidences; the cutoff
consequence stated with a session count; the explicit exclusion of the US leg; and the two committed hashes. If the
endpoint demands a key, submit `blocked` naming the endpoint and what it answered.

## Reporting (mandatory)

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run from the
   canonical root by absolute path;
3. stop and wait: `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-german`.
