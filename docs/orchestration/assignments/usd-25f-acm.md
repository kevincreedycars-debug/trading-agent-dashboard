# F21 term premium — NY Fed ACM source test

Assignment: `usd-25f-acm-002`. Published 2026-12-08. Supersedes `usd-25f-acm-001`, published earlier the same
day, whose two bounded windows were a pilot economy: the owner's five-worker instruction fixes the range at the
521 requested trading days plus the earlier warm-up, so the test is widened to that range. No window was opened
under `-001`, so nothing is retired with work in it.
Worker: `usd-25f-acm`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-acm`.
Branch: `workers/usd-25f-acm-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instructions — the two-worker pilot, the five-worker dispatch, and
the direction to keep collecting independently specified raw inputs; source route `S8` in
`v0.1.2/inventory/usd-25f-source-research-20261207.json` records `needs_owner_permission: false` and
`spends_credits: false`, and decision `Q5` states in terms that the open model clocks "none blocks a source
test".

## Scope

One source test, nothing else: read the New York Fed's published **ACM term premium** series from the
publisher's own host, across the full requested range below, and report what the publisher publishes, how often,
and what each observation's availability actually is. You are not deciding what the term premium *does* in the
model.

1. Identify the series exactly: series name, code (`ACMTP10` daily or the monthly equivalent — record which
   one you read and why), the file format actually served, the publisher's own stated update convention, and
   the URL you read. If the daily series does not exist at that host, say so and record what does.
2. Capture the observations and, for each, the instant it became readable: the fetch receipt
   (`received_at_utc`) plus the publisher's stated publication convention converted to UTC. Where no
   per-release record exists, say `no per-release record` and keep the two separate — a reconstructed clock is
   not a receipt.
3. Reconcile identity against the legs the factor is matched to: for every session date you capture, state
   whether `data/usd-layer1-backtester/h1-v1/vix.json` and `broad.json` carry the same session date. Ten
   matched observations is the register's own bar.

Do not compute a delta, a slope, a premium change or any factor value. Do not decide whether the premium is a
factor component or an input to the slope — that is the model owner's open decision (`Q5`).

## Source and factor

- Source route `S8` "NY Fed ACM term premium"; host `www.newyorkfed.org` only.
- Factor: **F21** `rates.term-premium-and-curve` (also named on routes S1 and S2 — you read neither).
- F21's own blocking action, verbatim: *"Read ten ACM observations, match them to the stored legs by identity,
  and decide whether the premium is a factor component or an input to the slope."* The first two clauses are
  yours; the third is not.

## Requested range and warm-up

The owner's five-worker instruction fixes this worker's range at the assignment's own 521 requested trading
days plus the earlier warm-up observations, so the two-window sample is replaced by the full range:

- **Observation range 2024-10-28 .. 2026-11-30** — 546 weekdays, of which the scored sessions are
  **2024-12-02 .. 2026-11-30**, 521 of them, the period `assignment.config.json` records. The 25 weekdays
  `2024-10-28..2024-11-29` are captured, not scored.
- That 2024-10-28 floor is the assignment's `warmup.us_nominal_rates.retrieval_start`, borrowed deliberately
  and labelled as borrowed: the ACM premium is a rates series, but the confirmed specification declares **no
  ACM row** in `warmup` and its policy is *"per-source lookback plus declared warm-up; no global constant"*.
  Record the borrowed start as borrowed and say so in the artifact. Nothing outside 2024-10-28..2026-11-30 is
  read.
- Every weekday in the observation range is captured, not only the scored ones, so a later lookback never has a
  hole in it. The five-weekday rule the DGS2 slice used is a floor here, not the target.
- The register's own bar — ten matched observations — is still recorded, and the ten are drawn from across the
  range: the first five sessions of December 2024 and the last five sessions of November 2026.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` and `.../broad.json` — their `records[].session_date` lists are
  the **shared session calendar for this dispatch**. All five workers read them; none fetches a calendar.
- `data/usd-layer1-backtester/h1-v1/real.json` and `front.json` — the stored legs, read-only, for the identity
  match. Do not edit them.
- `v0.1.2/inventory/usd-25f-source-research-20261207.json` — F21 and S8 rows, read-only.
- Nothing else. You are not collecting DGS2, the German ZAR history, VIX or the broad dollar: all four already
  exist and are somebody else's evidence.

## Permitted requests and budget

- **At most 6 HTTP GETs**, all to `www.newyorkfed.org` (the series file or per-period files, its metadata or
  documentation page, its update-convention statement). If the host serves the history as one file per period,
  three period files are within the budget and the count is reported. Record every request: URL, UTC timestamp,
  status, byte count.
- **No API key, no FRED/ALFRED call, no Supabase write, no credential, no purchase.** The FRED route is blocked
  by owner question `Q1`; using it would spend an authorisation you have not got.
- Raw response bytes go to staging only: `.local/staging/usd-25f-acm/` (gitignored). Nothing raw is committed.

## Owned files

You may write exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/nyfed-acm-term-premium-sample-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/nyfed-acm-source-convention-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-acm/` (raw). If either
committed path already exists, stop and report instead of overwriting it. Every `git commit` you make goes on
`workers/usd-25f-acm-20261208` and nowhere else.

## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no new credential. Do not
touch `data/usd-layer1-backtester/h1-v1/*` or any other worker's files. Do not merge, rebase onto, or push
another branch.

Gate position: `assignment.config.json` records `bulk_collection_authorised: false` and
`source_confirmation_required_before_collection: true`. This assignment is bounded sampling under the owner's
decision that a source test does not need a bulk-collection unlock: at most 6 GETs, to the two named hosts
only, raw bytes in staging, nothing imported, no gate flag moved. Collecting a sample is not a gate transition.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your two files
```

Each captured observation must carry: session date, value, `received_at_utc`, the publisher's stated
convention and its UTC conversion, and `per_release_record: true|false`. A value with no availability line is
not evidence. State the observed request count against the budget of 6, and state the captured-session count
against the 521 requested sessions — the gap, if any, with the reason for each missing date.

## Expected return

One submission, status `ready_for_review`, containing: the exact series identity and URL, the request log,
the capture across 2024-10-28..2026-11-30 with per-observation availability and its coverage against the 521
requested sessions, the ten-observation identity match against the stored legs, the publisher's update
convention in its own words, and the two committed artifact hashes. If the publisher cannot be read, or the
series is not the one F21 names, submit `blocked` with what you tried — that is a useful answer, and a negative
one is not a claim that no evidence can exist.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-acm`.
