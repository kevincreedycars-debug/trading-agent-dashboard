# F22 credit spread — name the instrument, read the rights page, sample ten prints

Assignment: `usd-25f-credit-001`. Published 2026-12-08.
Worker: `usd-25f-credit`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-credit`.
Branch: `workers/usd-25f-credit-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to keep collecting independently specified raw inputs.
Source research records the candidate route as `needs_owner_permission: false` and `spends_credits: false`; this
assignment reads public pages only.

## Scope

F22 is `absent` because nobody has named its instrument. Your job is to make that naming decidable, not to decide it.

1. **Name the candidate exactly.** The inventory offers `BAMLH0A0HYM2` (ICE BofA US High Yield Index Option-Adjusted
   Spread) as a candidate, not a confirmed source. Record from the publisher's own page: rating universe (which
   ratings are inside the index), maturity band, weighting, the spread's unit and basis (option-adjusted spread in
   basis points over the Treasury curve), and the exact series title. A name with no unit is not an identity.
2. **Read the rights page and bring the answer back unsent.** Which entity licenses the index, what the public
   redistribution terms say, and whether a subscriber may retain values internally. Do not send a message, open a
   trial, subscribe, or ask a question of anyone. If the terms are not published, say so and quote what you saw.
3. **Sample ten prints** across `2023-12-01..2026-11-30` — at least two in 2023, three in 2024, three in 2025 and
   two in 2026 — each with the observation date, the value in basis points, the unit as the publisher states it, and
   the receipt. Mark `per_release_record: true` only where you saw the publisher's own as-of or release statement;
   otherwise `false` with the documented convention.
4. **State the daily-to-cutoff question you cannot answer.** F22 is a level and a delta(K); the model reads it at a
   05:00 Europe/London session cutoff. If the publisher stamps the print at a different instant, say which instant
   and stop there — do not convert, interpolate or average.
5. **State the exclusion.** `us_2y_yield`, `us_10y_yield`, `us_5y_yield` and the real legs are owned by batch-1
   workers and are already stored. Fetch none of them, and say so in the artifact, so a credit row here can never be
   mistaken for a Treasury row.

Do not compute a spread from a Treasury yield, do not difference the index against anything, and do not write to
storage.

## Source and factors

- Hosts: `fred.stlouisfed.org` (the public series page, not the API) and `indices.ice.com` (the index family's own
  public pages) only.
- Factor: **F22** `rates.credit-spread-delta` (`CH-F22`, `UNRESOLVED`, inventory state `absent`).
- Blocking decision **D5** stays open with `owner_decision: null`. Reading a public page does not close it, and
  neither does a sample.

## Requested range and warm-up

- Sample window `2023-12-01..2026-11-30`: the inventory records that the candidate series starts 2023-12-01, which
  covers the scored window plus warm-up.
- Ten sampled prints, spread as in section 1.3. Nothing outside that range is read.

## Existing data to reuse (do not re-download)

- `v0.1.2/acquisition/samples/rights-lane-matrix.json` — the lane this chain's rights verdict must be recorded in.
- `v0.1.2/acquisition/samples/fred-series-metadata.json` — earlier FRED metadata captures; read, do not overwrite.
- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F22 row and its `collection_gaps` entry, read-only.
- `v0.1.2/acquisition/samples/provider-subscription-audit-20261207.json` — what the existing subscription does and
  does not cover, read-only.

## Permitted requests and budget

- **At most 8 HTTP GETs**: up to four to `fred.stlouisfed.org`, up to four to `indices.ice.com`. Record every
  request: URL, UTC timestamp, status, byte count.
- **No API key, no FRED/ALFRED API call, no storage read or write, no credential, no purchase, no provider
  enquiry, no trial signup.** If a value sits behind a form or a login, submit `blocked` with the exact URL shape.
- Raw bytes go to `.local/staging/usd-25f-credit/` (gitignored). Nothing raw is committed.

Gate position: `bulk_collection_authorised: false` and `source_confirmation_required_before_collection: true`. This
is bounded sampling under the owner's dispatch instruction, not a source approval.

## Owned files

Exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-credit-spread-identity-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/us-credit-spread-rights-and-sample-20261208.json`

plus your own gitignored `tmp/` and `.local/staging/usd-25f-credit/`. If either committed path exists, stop and
report instead of overwriting it. Every commit goes on `workers/usd-25f-credit-20261208` and nowhere else.

## Boundaries

No storage write or read, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no new credential. Do not compute an
OAS change, a spread delta or any other factor value — F22 `rates.credit-spread-delta` is not collected here, and a
series titled with a spread is evidence, not a factor. Do not touch `data/`, `datasets/`,
`data/usd-layer1-backtester/h1-v1/*`, or another worker's files. Do not merge, rebase onto or push another branch.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
git status --porcelain                                              # only your two files
```

Every claim carries a source URL, a receipt (`received_at_utc`, status, bytes) and an availability line. State the
observed request count against the budget of 8.

## Expected return

One submission, status `ready_for_review`: the instrument named with rating universe, maturity band, weighting,
unit and series title; the rights answer as published, unsent; ten prints with receipts; the cutoff question
stated as open; the explicit statement that no Treasury or real leg was fetched; and the two committed hashes. If
the index is not publicly readable, submit `blocked` with what you tried.

## Reporting (mandatory)

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run from the
   canonical root by absolute path;
3. stop and wait: `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-credit`.
