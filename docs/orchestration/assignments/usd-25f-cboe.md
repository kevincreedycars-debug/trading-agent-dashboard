# F1 VIX — ten-close comparison, availability record and Cboe terms

Assignment: `usd-25f-cboe-001`. Published 2026-12-08.
Worker: `usd-25f-cboe`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-cboe`.
Branch: `workers/usd-25f-cboe-20261208`. Starting commit: the pilot commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to prepare a two-worker collection pilot and to
continue already-authorised independent acquisition; source route `S4` in
`v0.1.2/inventory/usd-25f-source-research-20261207.json` records `needs_owner_permission: false` and
`spends_credits: false`, and decision `Q5` states in terms that the open model clocks "none blocks a source
test".

## Scope

F1 is stored, not missing: `data/usd-layer1-backtester/h1-v1/vix.json` already holds 725 session records with a
reconstructed publication clock and a margin to the 05:00 London cutoff on every record. What the register
still asks for is narrower, and this assignment is exactly that sentence:

> *"Compare ten closes including a holiday and an early close, record when each close became available, and
> record the Cboe storage and derived-reuse terms; the change lookback stays a model decision."*

1. **Ten-close comparison.** Read the Cboe daily history file once and compare ten stored closes against the
   publisher's current bytes: eight ordinary closes, at least one session with an **early close**, and at least
   one full **holiday** date where the correct answer is that no close exists. Record each as `match`,
   `mismatch` or `absent`, with the value on both sides.
2. **Availability.** For each compared close, state when it became available: the publisher's stated release
   convention converted to UTC, the stored record's own `published_at_utc`, and the margin in hours to 05:00
   Europe/London on the following session. Keep `received_at_utc: null` and say so — for a historical close,
   a reconstructed clock is not a receipt.
3. **Cboe terms.** Quote the clause(s) that govern storage and derived reuse of the daily close. If the page
   says nothing about derived use, write `not stated` and do not infer it from absence.

Do not recompute the 725 records, do not rebuild `vix.json`, and do not compute a change, lookback or regime.

## Source and factor

- Source route `S4` "Cboe VIX official daily close"; hosts `cdn.cboe.com` and `www.cboe.com` only.
- Factor: **F1** `risk.vix-level-and-regime`. F14 (`risk.vix-level-and-change-at-cutoff`) shares the series but
  its lookback and cutoff-aggregation rule are model decisions — out of scope here.
- The file the existing evidence already names, do not substitute another:
  `https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv` (475,063 bytes at the 2026-11-20
  read recorded in `lib/layer1_backtesting/h1_acquire.js`).

## Requested dates

Ten closes: `2024-11-27`, `2024-11-29` (early close, 13:00 ET), `2024-12-03`, `2024-12-24` (early close),
`2024-12-26`, `2024-12-31`, `2026-11-03`, `2026-11-25`, `2026-11-27` (early close), `2026-11-30`.
Two dates that must be **absent** from both the file and the session list: `2024-11-28` (Thanksgiving) and
`2026-11-26` (Thanksgiving). No other date, no widened window — the full 521-session window is not this job.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` — the 725 stored records; read-only, this is the "stored" side of
  the comparison and must not be edited.
- `data/usd-layer1-backtester/h1-v1/broad.json` — session dates only, as the shared calendar; both workers read
  it and neither fetches a calendar.
- `v0.1.2/inventory/usd-25f-source-research-20261207.json` — F1 and S4 rows, read-only.
- `v0.1.1/acquisition/samples/cboe-vix-history-sample.json` — the earlier sample; read it, do not overwrite it.

## Permitted requests and budget

- **At most 3 HTTP GETs**: one to the history file above, at most two to Cboe pages for the release convention
  and the terms. Record URL, UTC timestamp, status and byte count for each.
- **No API key, no FRED call, no Supabase write, no credential, no purchase.** FRED also serves `VIXCLS`; it is
  blocked by owner question `Q1` and must not be read.
- Raw bytes go to staging only: `.local/staging/usd-25f-cboe/` (gitignored). Nothing raw is committed.

## Owned files

You may write exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/cboe-vix-close-comparison-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/cboe-vix-storage-terms-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-cboe/` (raw). If either
committed path already exists, stop and report instead of overwriting it. Every `git commit` you make goes on
`workers/usd-25f-cboe-20261208` and nowhere else.

## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`data/` edit of any kind (including `h1-v1/vix.json`), no schedule, no webhook, no deployment, no purchase, no
new credential. Do not touch another worker's files. Do not merge, rebase onto, or push another branch. A
holiday is not an error to be smoothed: it is a row that must be absent, and the early close is a row whose
clock differs.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
node --test tests/h1_evidence.test.js                               # the stored evidence still checks out
git status --porcelain                                              # only your two files
```

Ten comparison rows, each with both values, the verdict, and an availability line. A row without an
availability line is not evidence. State the observed request count against the budget of 3.

## Expected return

One submission, status `ready_for_review`, containing: the ten-row comparison (8 closes, one early close, one
holiday), the two holiday absences, the availability record with margins to 05:00 Europe/London, the Cboe
storage and derived-reuse clauses in the publisher's own words, the request log and the two committed artifact
hashes. If a stored close and the publisher disagree, that is the finding — report it and do not fix
`vix.json`. If Cboe cannot be read, submit `blocked` with what you tried; that is not a claim that no evidence
can exist.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-cboe`.
