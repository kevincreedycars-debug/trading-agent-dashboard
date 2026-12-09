# F8 Fed text — a dated archive of documents is not a sentiment rule

Assignment: `usd-25f-fedtext-001`. Published 2026-12-08.
Worker: `usd-25f-fedtext`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-fedtext`.
Branch: `workers/usd-25f-fedtext-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to keep collecting independently specified raw inputs.
Source research records the route as `needs_owner_permission: false` and `spends_credits: false`; this assignment
reads public government pages only.

## Scope

F8 is `absent` and blocked twice over: there is no source, and there is no extraction rule. There is no rule to
write here — `D9` is explicitly not dispatched. What can be collected today is the *archive*: the documents, their
publication instants, and the fact that the publisher versions them.

1. **Catalogue the document types that a policy-event rule could read.** FOMC statements, implementation notes,
   minutes, and the Chair's testimony and speeches. For each: where it is published, its canonical URL shape, and
   whether a machine-readable index exists or whether the listing page itself is the index.
2. **Date every document twice.** `document_date` (what the document is about) and `publication_instant_utc` (when
   it became readable). The second one is the only one a 05:00 Europe/London cutoff may use. Where the publisher
   states a clock (the 14:00 statement convention, for example), quote the page that states it; where it does not,
   record the timestamp the page itself carries and mark the basis.
3. **Prove the versioning risk on at least one document.** Minutes appear after the statement, and statements are
   occasionally re-issued. Find one document whose current text differs from an earlier capture, or state that you
   found none and describe what you checked. This is the sentence that decides whether the chain is
   point-in-time-safe at all.
4. **Build the coverage ledger** `2024-10-28..2026-11-30`: how many meetings, statements, minutes and speeches fall
   in range, with their dates. State any gap where the publisher's listing does not reach back far enough.
5. **State the exclusion.** Nothing here is a sentiment score, a hawkish/dovish label, an embedding or a token
   count. Do not tokenise, do not classify, do not summarise a document into a number. If you catch yourself about
   to produce "an index of tone", stop: that rule does not exist and this assignment cannot create it.

Commit metadata only. Document bodies stay in your gitignored staging directory.

## Source and factors

- Host: `www.federalreserve.gov` only (the Board's press-release listing, statement/minutes/speech pages, and the
  FOMC calendar). No other host, no third-party aggregator, no FRED.
- Factor: **F8** `CH-F8` (`UNRESOLVED`, inventory state `absent`).
- Decisions **D9** (extraction rule) and the F8 source decision stay open with `owner_decision: null`.

## Requested range and warm-up

- Range `2024-10-28..2026-11-30`, matching the retrieval window of the other lanes; the eight scheduled meetings per
  year put roughly 17 statements and 16 minutes inside it.
- Ten documents get per-document publication evidence; the rest of the ledger carries the date the listing states.

## Existing data to reuse (do not re-download)

- `v0.1.2/inventory/usd-25f-central-inventory.json` — the F8 row and its `collection_gaps` entry, read-only.
- `v0.1.2/acquisition/samples/rights-lane-matrix.json` — where the public-domain-with-attribution verdict belongs.
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/10_NON_PRICE_CHANNELS_AND_TEXT.md` — the
  channel research this assignment services; read it so your catalogue uses its names.

## Permitted requests and budget

- **At most 12 HTTP GETs**, all to `www.federalreserve.gov`. Record every request: URL, UTC timestamp, status, byte
  count.
- **No API key, no storage read or write, no credential, no purchase, no inquiry to the Board, no crawler, no bulk
  mirror.** Twelve requests, not twelve thousand.
- Raw bytes go to `.local/staging/usd-25f-fedtext/` (gitignored). Nothing raw is committed.

Gate position: `bulk_collection_authorised: false` and `source_confirmation_required_before_collection: true`. This
is bounded sampling under the owner's dispatch instruction, not a source approval.

## Owned files

Exactly two committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/fed-document-archive-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/fed-document-release-instants-20261208.json`

plus your own gitignored `tmp/` and `.local/staging/usd-25f-fedtext/`. If either committed path exists, stop and
report instead of overwriting it. Every commit goes on `workers/usd-25f-fedtext-20261208` and nowhere else. The
committed files carry URLs, titles, dates and receipts — never document bodies.

## Boundaries

No storage write or read, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no
`lib/` or `scripts/` edit, no schedule, no webhook, no deployment, no purchase, no credential. Do not touch `data/`,
`datasets/`, `data/usd-layer1-backtester/h1-v1/*`, or another worker's files. Do not merge, rebase onto or push
another branch. Do not invent a text-to-number rule, a lexicon, a model or a scoring scheme, and do not describe one
as "trivial" or "obvious" — the point of this lane is that it does not exist yet.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # both committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your two files
```

Every catalogued document carries its URL, title, `document_date`, `publication_instant_utc` or the stated basis for
not having one, and a receipt. State the observed request count against the budget of 12.

## Expected return

One submission, status `ready_for_review`: the document-type catalogue with URL shapes; both dates for every
catalogued document; the versioning finding stated as evidence or as a checked-and-not-found; the coverage ledger for
`2024-10-28..2026-11-30` with counts per type; the explicit statement that no sentiment, embedding or score was
produced and that `D9` remains unopened; and the two committed hashes.

## Reporting (mandatory)

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run from the
   canonical root by absolute path;
3. stop and wait: `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-fedtext`.
