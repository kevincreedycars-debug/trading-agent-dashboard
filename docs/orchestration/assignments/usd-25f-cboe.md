# F1 and F14 VIX — ten-close comparison, availability record, cutoff alignment and Cboe terms

Assignment: `usd-25f-cboe-002`. Published 2026-12-08. Supersedes `usd-25f-cboe-001`, published earlier the
same day, which covered F1 alone: the owner's five-worker instruction widened this assignment to the F14 data
side. No window was opened under `-001`, so nothing is retired with work in it.
Worker: `usd-25f-cboe`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-cboe`.
Branch: `workers/usd-25f-cboe-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instructions — the two-worker pilot, the five-worker dispatch, and
the direction to keep collecting independently specified raw inputs; source route `S4` in
`v0.1.2/inventory/usd-25f-source-research-20261207.json` records `needs_owner_permission: false` and
`spends_credits: false`, and decision `Q5` states in terms that the open model clocks "none blocks a source
test".

## Scope

F1 is not collected yet. `data/usd-layer1-backtester/h1-v1/vix.json` holds 725 session records with a
reconstructed publication clock and a margin to the 05:00 London cutoff on every record, and those records
are a **reuse candidate, not completed F1 collection**: whether they fit this backtest — same definition,
same cutoff, same sourcing, no survivorship gap — is exactly what this assignment tests. Do not report them
as collected data, and do not treat their existence as evidence that F1's source route is proven. What the
register still asks for is narrower, and this assignment is exactly that sentence:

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
4. **Cutoff alignment, for F14.** F14 declares the VIX **level and the change at the 05:00 London cutoff**, and
   what is stored is a daily close. For each of the ten compared dates, state which observation a
   05:00 Europe/London read could actually see (normally the previous US close, because the publisher's close
   arrives after the cutoff), the margin in hours from that close becoming available to the next cutoff, and
   whether the file's field set carries a change column or levels only. Also state the file's first and last
   observation date and count the business-day closes it supplies before 2024-12-02 against the declared
   `warmup.vix` row — 5 business-day lookback, retrieval start 2024-10-28 — so the declared change has history
   behind it. Quote that row; do not compute a change, and do not decide whether the change is measured on
   closes or on the level at the cutoff.

Do not recompute the 725 records, do not rebuild `vix.json`, and do not compute a change, lookback or regime.
The declared lookback is the `warmup.vix` row's own 5 business days; whether F14 reads a change at all, and how
it is aggregated at the cutoff, are model decisions and stay out of scope — route `S4`'s own blocking action
says exactly that.

## Source and factor

- Source route `S4` "Cboe VIX official daily close"; hosts `cdn.cboe.com` and `www.cboe.com` only.
- Factors: **F1** `risk.vix-level-and-regime` (identity match) and **F14**
  `risk.vix-level-and-change-at-cutoff` (the level is stored; what its record lacks is the aligned clock and
  the observation history behind any declared change). Both read one series, so one worker owns it — this one.
- The file the existing evidence already names, do not substitute another:
  `https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv` (475,063 bytes at the 2026-11-20
  read recorded in `lib/layer1_backtesting/h1_acquire.js`).

## Requested dates

Ten closes: `2024-11-27`, `2024-11-29` (early close, 13:00 ET), `2024-12-03`, `2024-12-24` (early close),
`2024-12-26`, `2024-12-31`, `2026-11-03`, `2026-11-25`, `2026-11-27` (early close), `2026-11-30`.
Two dates that must be **absent** from both the file and the session list: `2024-11-28` (Thanksgiving) and
`2026-11-26` (Thanksgiving). No other date, no widened window — the full 521-session window is not this job.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` — the 725 stored records; read-only, this is the reuse
  candidate under test and must not be edited.
- `data/usd-layer1-backtester/h1-v1/broad.json` — session dates only, as the shared calendar; all five workers
  read it and none fetches a calendar.
- `v0.1.2/inventory/usd-25f-source-research-20261207.json` — F1 and S4 rows, read-only.
- `v0.1.1/acquisition/samples/cboe-vix-history-sample.json` — the earlier sample; read it, do not overwrite it.

## Permitted requests and budget

- **At most 4 HTTP GETs**: one to the history file above, and at most three to Cboe pages for the release
  convention, the terms, and the published trading calendar the early closes and holidays come from. Record
  URL, UTC timestamp, status and byte count for each.
- **No API key, no FRED call, no Supabase write, no credential, no purchase.** FRED also serves `VIXCLS`; it is
  blocked by owner question `Q1` and must not be read.
- Raw bytes go to staging only: `.local/staging/usd-25f-cboe/` (gitignored). Nothing raw is committed.

## Owned files

You may write exactly three committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/cboe-vix-close-comparison-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/cboe-vix-storage-terms-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/cboe-vix-cutoff-alignment-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-cboe/` (raw). If any of
those committed paths already exists, stop and report instead of overwriting it. Every `git commit` you make
goes on `workers/usd-25f-cboe-20261208` and nowhere else.

## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`data/` edit of any kind (including `h1-v1/vix.json`), no schedule, no webhook, no deployment, no purchase, no
new credential. Do not touch another worker's files. Do not merge, rebase onto, or push another branch. A
holiday is not an error to be smoothed: it is a row that must be absent, and the early close is a row whose
clock differs.

Gate position: `assignment.config.json` records `bulk_collection_authorised: false` and
`source_confirmation_required_before_collection: true`. This assignment is bounded sampling under the owner's
decision that a source test does not need a bulk-collection unlock: at most 4 GETs, to the two named hosts
only, raw bytes in staging, nothing imported, no gate flag moved. Collecting a sample is not a gate transition.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # all three committed files parse
node --test tests/h1_evidence.test.js                               # the stored evidence still checks out
git status --porcelain                                              # only your three files
```

Ten comparison rows, each with both values, the verdict, and an availability line. A row without an
availability line is not evidence. Then one cutoff-alignment row per compared date: the observation a
05:00 read sees, its offset from the session date, the margin in hours to the next cutoff, and the field set
the file actually carries. State the observed request count against the budget of 4.

## Expected return

One submission, status `ready_for_review`, containing: the ten-row comparison (8 closes, one early close, one
holiday), the two holiday absences, the availability record with margins to 05:00 Europe/London, the
cutoff-alignment record with its observation offsets and the file's field set, the Cboe storage and
derived-reuse clauses in the publisher's own words, the request log and the three committed artifact hashes. If
a stored close and the publisher disagree, that is the finding — report it and do not fix `vix.json`. If Cboe
cannot be read, submit `blocked` with what you tried; that is not a claim that no evidence can exist.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-cboe`.
