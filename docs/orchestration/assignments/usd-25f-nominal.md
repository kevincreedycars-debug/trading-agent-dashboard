# F18 and F21 nominal rates — curve identity, full-range coverage and the two 3-month conventions

Assignment: `usd-25f-nominal-001`. Published 2026-12-08.
Worker: `usd-25f-nominal`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-nominal`.
Branch: `workers/usd-25f-nominal-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 five-worker instruction and the standing direction to keep collecting
independently specified raw inputs. Source routes `S2` and `S3` in
`v0.1.2/inventory/usd-25f-source-research-20261207.json` both record `needs_owner_permission: false` and
`spends_credits: false`.

## Scope

One worker owns the nominal curve legs, because four factors read them and a second copy is a second truth.

1. **Identity mapping.** Map the register's names — `DGS10`, `DGS5`, `DGS2` and "named 3M bill series" — to the
   fields the primary publishers actually serve: the U.S. Treasury "Daily Treasury Par Yield Curve Rates" and
   the Federal Reserve H.15 nominal constant-maturity rows. Record field label, units, frequency, quoting
   convention, and whether the two publishers agree. A mapping is a statement about names; it renames nothing.
2. **Full-range capture**, 2024-10-28 .. 2026-11-30: nominal 10-year and 5-year, every business-day row the
   publisher serves. 546 weekdays in range; 25 (`2024-10-28..2024-11-29`) are the declared warm-up, 521
   (`2024-12-02..2026-11-30`) are the scored sessions. The 10Y leg is F21's curve leg and the 5Y leg is the
   match F4/F20 need; both are yours, and the real legs are not.
3. **The 3-month decision evidence, without the decision.** Route `S3`'s finding is that the two candidate
   3-month series are not the same instrument: *"DTB3 is a discount-basis bill rate and is not investment-basis;
   DGS3MO is a different, constant-maturity series. Neither is a rename of the other."* Capture **both**
   2024-10-28..2026-11-30, each under its own publisher name and its own units, from the Treasury's daily bill
   rates and the par yield curve respectively. Do not convert, do not annualise, do not pick one, and do not
   label either as "the 3M rate". `S3`'s blocking action — the calculation convention must be approved before
   either series is renamed, converted or substituted — is an owner decision and is not yours to close.
4. **Coverage against the 521 sessions.** For every session start, state which observation of each owned series
   is the most recent one published before that session's 05:00 Europe/London cutoff, or `MISSING` with the
   reason. The inventory records the stored nominal legs as 998 rows ending **2026-09-30**, leaving the 43
   weekdays `2026-10-01..2026-11-30` as a known gap — confirm or refute it from the source, not the inventory.
5. **Reuse the sealed 2Y slice, read-only.** `datasets/front.v6.seal.json` holds the sealed DGS2 slice. Verify
   its SHA-256 before and after your work, record the identity facts in your artifact, take at most ten 2Y rows
   from the Treasury file as an `identity_check_only` cross-check against that seal, and say in the artifact
   that nothing here replaces, refreshes or re-versions it.

Your range for the 2Y is therefore a cross-check, not a capture: the sealed slice already carries 521 of 521
sessions and re-collecting it would create a competing dataset.

Do not compute a curve slope, a spread, an inversion flag, a term-premium estimate or any factor value. Do not
join nominals to the real legs (worker `usd-25f-real` owns those and fetches the join's other half).


## Source and factors

- Source routes `S2` "Federal Reserve and Treasury direct" and `S3` "Three-month bill: discount basis versus a
  constant-maturity choice"; hosts `home.treasury.gov` and `www.federalreserve.gov` only.
- Factors: **F18** `rates.us-front-end-delta` (`CH-F18`, `UNRESOLVED`; variables `DGS2`, named 3M bill series,
  quote conventions) and **F21** `rates.term-premium-and-curve` (`CH-F21`, `UNRESOLVED`; variables `DGS10`,
  `DGS2`, optional term-premium model output and parameters).
- `S2`'s blocking action, verbatim: *"Build a direct-source identity mapping and sample the 2024 warm-up, 2025
  and 2026 windows per row before any coverage claim; verify publication dates per row rather than an
  observation-date-plus-clock rule."*
- Neither factor becomes ready from this work. `D5` gates `CH-F18` and `CH-F21` and its `owner_decision` is
  `null`; the FRED route stays shut.

## Requested range and warm-up

- Declared warm-up, `assignment.config.json` → `warmup.us_nominal_rates`: 20 business days, retrieval start
  **2024-10-28**, *"20 prior valid business-day observations plus a five-weekday reserve for holidays. The
  reserve is not scored."* A floor, not a target.
- Scored sessions: 521, `2024-12-02 .. 2026-11-30`.
- Nothing outside 2024-10-28 .. 2026-11-30 is read.

## The sealed slice you must not disturb

`datasets/front.v6.seal.json` — file SHA-256
`41dbd65cdc21e363cf0ba8423ece473b06084ba7f02536bb78e7ff9d8bfc6a18`, `seal_id` `front-v6`, sealed
2026-12-06T21:25:35.830Z, `component_id` `us_2y_yield`, `series_key` `DGS2`, `dataset_version` 6, 521 packages
written against 521 expected sessions, `identity_sha256`
`a0ec861869adcbe6f8b05ecbbb514b8e5fbedfea9d15fabcec0fc7781ebc6658`, `manifest_sha256`
`4b988fb80e725d2e5e483723d2f399d764444dfbcfae7e711508e766809d1a8f`. Re-verify the file hash, quote those
values in your artifact, and leave the seal, the storage table and the package versions untouched. A version
bump, a re-write or a "refresh" is out of scope and would break an existing identity.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` and `.../broad.json` — shared session calendar only.
- `datasets/front.v6.seal.json` — the sealed 2Y slice, read-only, for step 5.
- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F18 and F21 rows, read-only.
- `v0.1.2/acquisition/samples/treasury-yield-curve-sample.json` — an earlier bounded Treasury sample; read it,
  do not overwrite it.
- Nothing else. VIX, the broad dollar, the real legs and the ACM premium are other workers' or already stored.

## Permitted requests and budget

- **At most 8 HTTP GETs**: up to three to `home.treasury.gov` for the par yield curve CSV (one per calendar year
  2024/2025/2026), up to three for the daily bill rates (one per calendar year), one to
  `www.federalreserve.gov` for the H.15 nominal rows, and up to one to either host for the methodology page that
  states each quoting convention. Record every request: URL, UTC timestamp, status, byte count.
- **No API key, no FRED/ALFRED call, no storage write, no credential, no purchase.** The sealed slice was built
  from a FRED/ALFRED sweep under a decision that is recorded; you are not spending it again. `D1`/`D5` remain
  `owner_decision: null`.
- Raw response bytes go to staging only: `.local/staging/usd-25f-nominal/` (gitignored). Nothing raw is
  committed.

Gate position: `assignment.config.json` records `bulk_collection_authorised: false` and
`source_confirmation_required_before_collection: true`. This assignment is bounded sampling under the owner's
2026-12-08 dispatch instruction, not bulk collection and not a source approval; it moves no gate flag and claims
no factor readiness.

## Owned files

You may write exactly three committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-nominal-yield-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-nominal-yield-coverage-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-bill-3m-convention-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-nominal/` (raw). If any of
those committed paths already exists, stop and report instead of overwriting it. Every `git commit` you make
goes on `workers/usd-25f-nominal-20261208` and nowhere else.


## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no new credential. Do not touch
`data/usd-layer1-backtester/h1-v1/*`, `datasets/*`, or any other worker's files. Do not merge, rebase onto, or
push another branch. Two 3-month series with different conventions are two facts; collapsing them into one
number is the mistake this assignment exists to avoid.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # all three committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
node scripts/export_engine_input_dataset.js --check --out <private path>   # the sealed identity still reproduces
(Get-FileHash datasets/front.v6.seal.json -Algorithm SHA256).Hash    # unchanged from the value above
git status --porcelain                                               # only your three files
```

Every captured row carries: observation date, value, units, publisher, the request receipt, and
`per_release_record: true|false` with its evidence. State the observed request count against the budget of 8, and
the captured business-day count against the 546 weekdays in range.

## Expected return

One submission, status `ready_for_review`, containing: the identity mapping for the nominal legs and both
3-month series, the 2024-10-28..2026-11-30 captures, the per-row publication evidence, the 521-session coverage
with each missing date and its reason, the sealed-slice verification with its before/after hash, the explicit
statement that no real leg was fetched and no conversion applied, and the three committed artifact hashes. If
the Treasury and the Fed disagree on a value or a name, that is the finding — report it and pick neither. If the
publisher cannot be read, submit `blocked` with what you tried.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-nominal`.
