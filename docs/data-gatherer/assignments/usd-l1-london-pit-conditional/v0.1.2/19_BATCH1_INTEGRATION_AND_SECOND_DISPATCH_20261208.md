# Second dispatch — what the first batch proved, what it changed, and the next five workers

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2
**Written:** 2026-12-08 (Europe/London) · **Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`
**Authority:** the owner's 2026-12-08 instruction — run five gatherer workers, review centrally, import what
passes, and keep collecting independently specified raw inputs meanwhile.
**Predecessor:** [`18_FIVE_WORKER_DISPATCH_20261208.md`](18_FIVE_WORKER_DISPATCH_20261208.md)

**Boundary:** writing this note started no worker and changed no gate. No purchase, no subscription, no provider
enquiry, no new credential, no model definition, no schedule, no dashboard file. The only storage write recorded
here happened before this note and is named in section 2 with its manifest id.

## 1. The first batch came back and passed review

Five submissions, fourteen committed artifacts, all accepted. What each one settles is in its own file; what the
batch as a whole settles is that the four questions it was sent to answer were answerable from public publisher
files, without FRED, without a purchase and without moving a gate flag.

| Worker | Submission | Settles |
| --- | --- | --- |
| `usd-25f-acm` | `nyfed-acm-term-premium-sample`, `-source-convention` | F21 term premium is served as a daily file with a per-observation as-of column; 498 observations inside the scored window |
| `usd-25f-cboe` | `cboe-vix-close-comparison`, `-cutoff-alignment`, `-storage-terms` | ten named closes reconcile to the stored series; the 16:15 NY closing print is a different stamp from the 05:00 London cutoff reading; storage terms permit internal retention |
| `usd-25f-real` | `us-real-yield-identity`, `-publication-dates`, `-coverage` | DFII10/DFII5 map to the Treasury real curve and to H.15's inflation-indexed rows, which agree; 498 observation dates, publication dated per row |
| `usd-25f-nominal` | `us-nominal-yield-identity`, `-coverage`, `us-bill-3m-convention` | DGS10/DGS5/DGS3MO identity against the Treasury par curve; the bill leg's three quoting conventions kept apart; DGS2 re-verified as a sealed read-only slice |
| `usd-25f-calendar` | `rapidapi-calendar-universe`, `-importance-and-vintage`, `-consensus-evidence` | the vendor product carries no as-of vintage, so consensus stays absent; event instants and importance values are enumerated |

## 2. The import that followed — and what it actually wrote

The nominal and real lanes captured the publisher's own CSVs, so the yields entered storage through
`backtester/importers/treasury_yields/import_treasury_yields.js` rather than through FRED, whose storage right is
still `UNRESOLVED` while US Treasury data is recorded as `PUBLIC_GOVERNMENT_DATA`.

- manifest `67b7570d-c2ba-43aa-bdbc-2414ca70d146`, coverage `2024-12-02..2026-11-30`, `row_count: 1116`;
- 40 rows each for `us_10y_yield`, `us_2y_yield`, `us_10y_real_yield` — the 43-weekday tail the stored series did
  not hold — written only after 458 shared dates agreed with the stored FRED rows to the publishers' own
  two-decimal resolution;
- 498 rows each for the two keys this batch introduced, `us_5y_yield` and `us_5y_real_yield`, marked
  `new_series_key: true` in the row metadata so a later reader can tell a first print from a top-up.

Read back afterwards, from storage rather than from the importer's own report: 498 stored dates per key, no
duplicate date, every captured date present, **0** value differences against the captured CSV. A re-run of the dry
plan now prints `Nothing to write`, which is the test that the importer deduplicates rather than appends — the first
version of it did not, because a key that did not exist before the batch skipped the stored-row comparison
entirely. That is fixed, and the same plan output is the proof.

## 3. Four interpretation corrections, recorded rather than applied

The batch's artifacts are kept exactly as their workers filed them. Where central review read a sentence
differently, the difference is named and measured in
[`usd-25f-batch1-integration-reconciliation-20261208.json`](acquisition/samples/usd-25f-batch1-integration-reconciliation-20261208.json):

1. **ACM coverage is as-of, not same-date.** 498 observations sit inside `2024-12-02..2026-11-30`; 23 warm-up rows
   sit in `2024-10-28..2024-11-29`. A session is served by the most recent observation *strictly earlier* than the
   session date — never the same-date row, which had not been published at the 05:00 cutoff.
2. **"521 of 521" is 498 observations plus 23 legal reuses.** Both publishers printed 498 distinct dates; the 521
   sessions are 498 fresh readings plus 23 closure sessions that carry the previous reading forward. The worker
   reported 25 closures; two of them (`2024-11-11`, `2024-11-28`) fall in the warm-up, which is why the two counts
   differ. The reconciliation names that reason instead of picking a number.
3. **The calendar's boundary convention is a choice, not a fact.** Counting `[t0, next cutoff)` (the worker) against
   `(t0, next cutoff]` (the requirement's wording) moves 26 of 521 sessions and 2 high-volatility counts; the
   affected dates are listed. The worker's counts stand; adopting `(t0, t1]` is the model owner's call.
4. **16:15 New York is labelled `PROPOSED`.** No publisher statement was found that commits the cutoff reading to
   that instant, so `committed_authority_found: false` travels with it.

The old `h1-v1/vix.json` session list also cannot serve as the coverage denominator: it stops at `2026-10-12`,
leaving 35 scored sessions uncovered from `2026-10-13`. That is counted in the same record, not smoothed over.

## 4. The next five workers

Chosen where the register still says `absent` or `stored_partial` and where the publisher route needs no purchase.
None of them repeats a series owned in batch 1.

| | Worker | Factors | Route and host | Range | Budget | Owned committed files |
|---|---|---|---|---|---|---|
| 6 | `usd-25f-credit` | F22 | candidate: ICE BofA US HY OAS, read at `fred.stlouisfed.org` and `indices.ice.com` | 2023-12-01..2026-11-30 | ≤ 8 GETs | `us-credit-spread-identity`, `-rights-and-sample` |
| 7 | `usd-25f-gold` | F6 | LBMA/IBA London benchmark, `www.lbma.org.uk`, `prices.lbma.org.uk`, plus the CME contract page as the declared alternative | ten sessions | ≤ 8 GETs | `gold-instrument-identity`, `gold-london-benchmark-sample` |
| 8 | `usd-25f-fedtext` | F8 | Federal Reserve official document archive, `www.federalreserve.gov` | 2024-10-28..2026-11-30 | ≤ 12 GETs | `fed-document-archive`, `fed-document-release-instants` |
| 9 | `usd-25f-german` | F3 | Bundesbank, `www.bundesbank.de` and `api.statistiken.bundesbank.de` | 2024-10-28..2026-11-30 | ≤ 8 GETs | `de-2y-yield-identity`, `de-2y-yield-coverage` |
| 10 | `usd-25f-dollar` | F5, F11, F12, F13 | Federal Reserve H.10 broad dollar, `www.federalreserve.gov` | 2024-10-28..2026-11-30 | ≤ 6 GETs | `broad-dollar-identity`, `broad-dollar-coverage` |

Assignment files: `docs/orchestration/assignments/usd-25f-<worker>.md`, one active assignment per worker, ten
sections each, published ids `usd-25f-credit-001`, `usd-25f-gold-001`, `usd-25f-fedtext-001`, `usd-25f-german-001`,
`usd-25f-dollar-001`. Every one of them collects evidence and stores nothing.

## 5. Why these five and not others

- **Credit** and **gold** are the two `absent` chains whose rights question is answerable by reading a public page
  rather than by writing to a provider. Both are told to bring the rights answer back unsent.
- **Fed text** is the free route to F8: the documents are public with attribution, and the missing piece is a dated,
  versioned archive, not a licence.
- **German 2Y** is stored under a key carrying two vendor symbols and 21 duplicated dates, ending 2026-04-30. That is
  a defect in what is already stored, and it is cheaper to characterise from the publisher than to unpick in
  storage. Reconciling the stored key itself stays with the coordinator, because workers do not read storage.
- **Broad dollar** is carried only as a broker `dxy_level` substitute, and four factors read it. H.10's
  `DTWEXBGS` is public government data, so the identity question is answerable today.
- **Not dispatched:** ICE cash DXY (`D2`, an owner letter, not a worker), point-in-time consensus (`D3`, no as-of
  field exists in the subscribed product), positioning (`D10`, no source selected), QQQ (`D8`), and FOMC text
  extraction (`D9`, the extractor rule does not exist yet — the archive is the part that can be collected).

## 6. Register and transport

`docs/orchestration/projects.json` gains five rows, each at `instructions_published_awaiting_worker`, each naming
its own worktree `D:/trading-agent-data-gatherer.wt/usd-25f-<worker>` and branch
`workers/usd-25f-<worker>-20261208`.

The five worktrees and branches were created at `67392556`, the dispatch commit that first carried this note, and
each one was verified afterwards from outside it: `git rev-parse --short HEAD` returns `67392556`,
`--abbrev-ref HEAD` returns its own branch, `git status --porcelain` is empty, and
`.local/staging/usd-25f-<worker>/` plus `tmp/` exist.

They were then fast-forwarded, fast-forward only, to the tip of `agent/usd-25f-progress-feed` after the coordinator's
last commit of the session, and re-checked the same way, so each worktree holds the final assignments, this note and
the register as they now stand. The tip hash is deliberately not written here: naming a commit inside a file change
the commit it names, and a stale hash in a note is worse than no hash. A worker records whatever
`git rev-parse HEAD` prints in its own worktree as `base_commit`, and that is the only value it needs.

One consequence is worth stating plainly: after the fast-forward, every worktree sits ahead of `67392556`,
and that content is what the workers read. Nothing in the five assignment files depends on which of those two
states a worker sees — the credit assignment gained one boundary sentence about not computing a spread delta, and
the rest are byte-identical across the range. So a worker that starts from its worktree and records its own HEAD is
correct whether or not the coordinator's later commits are in front of it.

The transport rules are unchanged and are the ones in section 4 of the previous dispatch: unknown worker refused,
stale `assignment_id` refused, worktree/branch mismatch refused, exclusive submission link, hash-bound reply, no
worker-supplied command executed, `.local/` and `tmp/` gitignored, secret scan on every commit.

The five batch-1 rows no longer read `instructions_published_awaiting_worker`. Each one now carries
`submission_accepted_evidence_integrated`, a status this register earns only when three things exist at once: the
inbox submission, its hash-bound reply with `decision: accepted`, and the note recording what the evidence settled.
All three existed before the status was written — `check` reports `pending 0`, five submissions, five replies,
`errors: []` — so the rows moved on evidence and not on this note having been drafted. The register's own README
now spells that status out, so it is a rule rather than a new word.

## 7. What this dispatch does not authorise

No source approval, no rights decision, no purchase, no subscription change, no credential, no further storage
write, no schema change, no workflow or model change, and no factor readiness claim. `D1`–`D11` stay open with
`owner_decision: null`; five more workers reading public pages is not five more decisions.
