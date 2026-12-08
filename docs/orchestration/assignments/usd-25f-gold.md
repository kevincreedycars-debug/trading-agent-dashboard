# F6 gold — which gold, whose benchmark, and what the licence says

Assignment: `usd-25f-gold-001`. Published 2026-12-08.
Worker: `usd-25f-gold`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-gold`.
Branch: `workers/usd-25f-gold-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to keep collecting independently specified raw inputs.
Source research records the candidate route as `needs_owner_permission: false` and `spends_credits: false`; this
assignment reads public pages only.

## Scope

F6 is `stored_substitute_only`: two spot keys (`gold_spot_usd`, `xauusd_spot`) exist and neither is a declared
instrument. Your job is to make the choice between the administered London benchmark and a CME contract decidable.

1. **Name both candidates as instruments.** For the LBMA Gold Price (administered by IBA): which auction (AM, PM, or
   both), the currency, the unit (troy ounces), the price basis the auction declares, whose oversight it sits under
   and where the benchmark statement is published. For the CME alternative: the contract code, the settlement
   convention, the roll and the fact that it is a *different* instrument, not a mirror.
2. **Read the licence page and bring the answer back unsent.** What the public terms allow for display, internal
   retention and derived reuse; whether a licence is required before the first stored row. Do not request a licence,
   open a trial, subscribe, or write to anyone.
3. **Sample ten sessions** of the benchmark across `2024-11-01..2026-11-30` — at least three in 2024, four in 2025,
   three in 2026 — with auction date, price, currency, unit, and the receipt. If prices are not publicly readable,
   that is the finding: submit the ten *attempts* with their statuses rather than inventing ten values.
4. **Compare with the stored substitute, read-only, and stop before any factor use.** The inventory says
   `xauusd_spot` and `gold_spot_usd` are stored substitutes with no requirement mapping. If you can see any printed
   values, state whether the substitute and the benchmark are the same price on the same date, or say plainly that
   you could not check it. Do not splice, average or pick one.
5. **State the exclusion.** `dxy_level`, the yields and the credit index belong to other lanes. Fetch none of them.

Do not compute a gold delta, a return or a factor value, and do not write to storage.

## Source and factors

- Hosts: `www.lbma.org.uk` and `prices.lbma.org.uk` (the benchmark and its licence/benchmark-statement pages), and
  `www.cmegroup.com` (the contract specification page, read only as the declared alternative).
- Factor: **F6** `live.f6-gold-delta` (`CH-F6`, `UNRESOLVED`, inventory state `stored_substitute_only`).
- Blocking decision **D7** stays open with `owner_decision: null`; your finding informs it and does not close it.

## Requested range and warm-up

- Ten sampled benchmark sessions inside `2024-11-01..2026-11-30`, deliberately including one US holiday and one
  London early close so the auction calendar's own behaviour is visible.
- Nothing outside that range is read.

## Existing data to reuse (do not re-download)

- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F6 row and its `collection_gaps` entry, read-only.
- `v0.1.2/acquisition/samples/rights-lane-matrix.json` — where the licence verdict is recorded.
- `v0.1.2/inventory/usd-25f-source-research-20261207.json` — the route research this assignment narrows.
- The committed inventory's `unmapped_series` block, which is what tells you the substitutes carry no requirement.

## Permitted requests and budget

- **At most 8 HTTP GETs**: up to four to the two `lbma.org.uk` hosts together, up to four to `www.cmegroup.com`.
  Record every request: URL, UTC timestamp, status, byte count.
- **No API key, no account, no storage read or write, no credential, no purchase, no licence request, no provider
  enquiry, no trial signup.**
- Raw bytes go to `.local/staging/usd-25f-gold/` (gitignored). Nothing raw is committed.

Gate position: `bulk_collection_authorised: false` and `source_confirmation_required_before_collection: true`. This
is bounded sampling under the owner's dispatch instruction, not a source approval.

## Owned files

Exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/gold-instrument-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/gold-london-benchmark-sample-20261208.json`

plus your own gitignored `tmp/` and `.local/staging/usd-25f-gold/`. If either committed path exists, stop and report
instead of overwriting it. Every commit goes on `workers/usd-25f-gold-20261208` and nowhere else.

## Boundaries

No storage write or read, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no credential. Do not touch `data/`,
`datasets/`, `data/usd-layer1-backtester/h1-v1/*`, or another worker's files. Do not merge, rebase onto or push
another branch. Do not describe a futures contract and a spot benchmark as the same instrument.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
git status --porcelain                                              # only your two files
```

Every sampled value carries the auction date, price, currency, unit, receipt and an availability line. State the
observed request count against the budget of 8.

## Expected return

One submission, status `ready_for_review`: both candidates named as instruments with their auction or settlement
conventions, the licence answer as published and unsent, ten sampled sessions or ten documented attempts, the
substitute comparison stated honestly, the explicit exclusion of every other series, and the two committed hashes.
If the benchmark values are behind a licence wall, that is a `blocked`-flavoured finding with the wall named —
not a claim that no evidence exists.

## Reporting (mandatory)

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run from the
   canonical root by absolute path;
3. stop and wait: `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-gold`.
