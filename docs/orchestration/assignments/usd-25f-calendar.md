# F23, F24 and the F7/F25 evidence — the US event universe, its clocks and what the calendar cannot prove

Assignment: `usd-25f-calendar-001`. Published 2026-12-08.
Worker: `usd-25f-calendar`. Worktree: `D:/trading-agent-data-gatherer.wt/usd-25f-calendar`.
Branch: `workers/usd-25f-calendar-20261208`. Starting commit: the dispatch commit that carries this assignment —
record it with `git rev-parse HEAD` in the worktree, do not retype it.
User authorization: the owner's 2026-12-08 instruction to use **"current calendar access through our working
RapidAPI subscription"** and to keep collecting independently specified raw inputs. That instruction is what
opens route `S11`, whose register row carries `needs_owner_permission: true`; it opens nothing else.

## Scope

Four factors declare calendar variables and none of them is stored. Your job is the universe, the clocks and the
gaps — not a distance, not a surprise.

1. **Event universe, 2024-09-03 .. 2026-11-30.** Every US event row the subscribed product serves over that
   range: the 90-calendar-day event lead the assignment config declares plus the 521 sessions. Capture the whole
   universe, not a filtered selection, so that an importance classification is a property of the data rather than
   of your query. Per row record: event identity, name, event type fields, the scheduled instant `dateUtc`,
   `isAllDay`, `isTentative`, `isPreliminary`, importance (`potency` and `volatility`), `countryCode`,
   `currencyCode`, `categoryId`, `periodDateUtc`, `periodType`, `unit`, `hasHistorical`, `lastUpdated`.
2. **Coverage and universe state, per session.** For each of the 521 session starts: how many events fall inside
   its `[05:00 Europe/London cutoff, next-day cutoff)` window, the next and last HIGH-importance event instant on
   each side of the cutoff, and the session's own `GMT`/`BST` offset. List every session with no HIGH event. Then
   separate **no event** from **not covered**: for at least five such sessions, re-query the same dates including
   LOW-importance rows and record what came back.
3. **Importance classification, as observed.** Record every distinct `potency` and `volatility` value with its
   count, and the count of rows where either is null. Do not invent a class mapping, a threshold or an ordinal
   scale: F24 declares "importance classification" and the classification is the model owner's to define. What
   you supply is the observed value set and its frequency.
4. **The vintage question, answered honestly.** This product carries no schedule-vintage field and its
   `lastUpdated` is a row-edit stamp, not a publication clock — the 2026-12-07 audit already recorded a 2026
   stamp on a 2024 event. Confirm that empirically over your capture (distinct `lastUpdated` years against event
   years) and state the consequence: a scheduled instant from this source proves **where** an event sits, not
   **what was known** at a past cutoff. Then write the forward-capture plan that decision `D4` would authorise —
   dated daily captures of the schedule, one file per day, with a reschedule count — as a **plan only**. Do not
   start a schedule, a workflow, a cron job or a capture.
5. **The F7/F25 evidence, which is the point of the exercise.** F7 needs a pre-release consensus *and its as-of
   time*; F25 needs the first print. Test, and record either the evidence or the specific absence: does any field
   or documented parameter give a consensus as-of time; is `actual` distinguishable from a restated print; what
   does `revised` mean next to `actual`; are units comparable across events. Then state the blocker in one
   sentence and the exact question `D3` has to answer.

Two things this assignment explicitly does **not** do: it reads **no** BLS, BEA or Federal Reserve page (route

## Source and factors

- Source route `S11` "Consensus archive and publication calendars", reached through the **already subscribed**
  RapidAPI product `economic-calendar-api.p.rapidapi.com`, path `/calendar`. Working parameters, established
  2026-12-07: `countryCode`, `volatility`, `limit`, `timezone`, `startDate`, `endDate`. Parameters the API
  ignores: `from`, `to`, `date`, `fromDate`, `toDate`. The API reports a page limit of 500.
- Factors: **F23** `calendar.known-releases-between-cutoff-and-endpoint` (`CH-F23`, `UNRESOLVED`), **F24**
  `calendar.days-since-and-until-high-impact-events` (`CH-F24`, `UNRESOLVED`), and the evidence side of **F7**
  `live.f7-economic-surprise` (`CH-F7`, `UNRESOLVED`) and **F25** `macro.release-surprise-at-first-print`
  (`CH-F25`, `UNRESOLVED`).
- The register's own findings you must not re-derive from scratch, only test and extend: *"no consensus_as_of or
  pre-release vintage field"*, *"no schedule-vintage or reschedule record"*, *"no storage or redistribution terms
  were retrieved; a 200 is a retrieval fact, not a licence"*, and *"units are not uniform"*.
- No factor becomes ready from this work. `D4` gates `CH-F23`/`CH-F24` and `D3` gates `CH-F7`/`CH-F25`; both have
  `owner_decision: null`.

## Requested range and warm-up

- Declared event lead, `assignment.config.json` → `warmup.events_and_calendar`: 90 **calendar** days, retrieval
  start **2024-09-03**, *"Prior comparators, previous-release values and schedule context only; no
  current-consensus backfill."* Capture from 2024-09-03.
- Scored sessions: 521, `2024-12-02 .. 2026-11-30`. 2024-09-03..2024-11-29 is 64 weekdays of lead; the whole
  span 2024-09-03..2026-11-30 is 585 weekdays.
- Nothing outside 2024-09-03 .. 2026-11-30 is read, and nothing after 2026-11-30 is "collected forward" — a
  forward capture is a plan in this assignment, not an action.

## Existing data to reuse (do not re-download)

- `data/usd-layer1-backtester/h1-v1/vix.json` and `.../broad.json` — shared session calendar and the UTC
  cutoff/endpoint instants per session. Do not fetch a calendar and do not build one.
- `v0.1.2/acquisition/samples/provider-subscription-audit-20261207.json` — the `rapidapi_products` block: field
  names, parameter behaviour, quota headers, and the three 2026-12-07 samples. Read-only.
- `v0.1.2/acquisition/samples/official-calendar-samples.json` and `calendar-vintage-evidence.json` — the official
  schedule reads of 2026-12-01 and the three dated-capture examples. Quote them; do not re-read the publishers.
- `v0.1.2/acquisition/samples/consensus-access-probe.json` and
  `trading-economics-point-in-time-evidence.json` — the earlier consensus probes. Read-only.
- Nothing else.

## Credential handling

The key is read from the local store, never typed, never printed:

```powershell
$key = & ./scripts/local-credentials/get-secret.ps1 -Name RAPIDAPI_KEY
# then: Invoke-RestMethod -Headers @{ 'X-RapidAPI-Key' = $key; 'X-RapidAPI-Host' = 'economic-calendar-api.p.rapidapi.com' } ...
```

Never put the key in a URL, in an argv list, in a file under the repository, in a log, or in any committed
artifact — the 2026-12-07 audit found this key already embedded in repository history and rotation is still
outstanding, so a new copy is a new leak. Never echo the body of a response to the console: write it to staging.

## Permitted requests and budget

## Owned files

You may write exactly three committed files and nothing else:

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/rapidapi-calendar-universe-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/rapidapi-calendar-importance-and-vintage-20261208.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/rapidapi-calendar-consensus-evidence-20261208.json`

plus your own gitignored `tmp/` (submission envelope) and `.local/staging/usd-25f-calendar/` (raw). If any of
those committed paths already exists, stop and report instead of overwriting it. Every `git commit` you make
goes on `workers/usd-25f-calendar-20261208` and nowhere else.

**What may be committed.** Counts, field maps, distinct value sets, coverage statements, quota log, the import
manifest (staged path, SHA-256, row count per slice) and the forward-capture plan. Plus at most ten sample rows
carrying only `name`, `dateUtc`, `potency`, `volatility`, `isAllDay`, `isTentative`, `unit`, `countryCode` — the
2026-12-07 audit already published those names, so they are not new exposure. The vendor's licensed content —
`actual`, `revised`, `consensus`, `previous` — is **not** committed; it stays staged and travels to the
coordinator through the import manifest. The audit's `values_published: 0` is the precedent and you are extending
it by ten metadata rows, not abandoning it.

## Boundaries

No storage write, no workflow, no dashboard file, no model definition, no `config/` or rulebook edit, no `lib/` or
`scripts/` edit, no schedule, no cron, no webhook, no deployment, no purchase, no subscription change, no new
credential. Do not touch `data/usd-layer1-backtester/h1-v1/*`, `datasets/*`, or any other worker's files. Do not
merge, rebase onto, or push another branch. A 200 from a licensed API is a retrieval fact, not a redistribution
licence — do not copy a body into a document.

## Evidence and validation

```powershell
node -e "JSON.parse(require('fs').readFileSync('<file>','utf8'))"   # all three committed files parse
node scripts/check_data_gatherer_package.js                          # the lane's own check still passes
git status --porcelain                                               # only your three files
Select-String -Path <committed files> -Pattern 'X-RapidAPI-Key|rapidapi-key'   # must return nothing
```

Every request is logged with URL, UTC timestamp, status, byte count, `limit` and `remaining`. State the observed
request count against the budget of 40, the captured row count against the 27 monthly slices, and the number of
page-capped slices you had to split.

## Expected return

One submission, status `ready_for_review`, containing: the full-range universe with its import manifest, the
521-session coverage with `GMT`/`BST` handling and every empty session named, the observed importance value sets
with counts, the vintage finding with its empirical check and the `D4` forward-capture plan, the F7/F25 evidence
or its precise absence, the quota log, and the three committed artifact hashes. If the product's own numbers
contradict the audit, report the contradiction and trust neither. If the API cannot be read, submit `blocked` with
what you tried — that is not a claim that no evidence can exist.

## Reporting (mandatory)

Finish only by reporting:

1. write one envelope from `docs/orchestration/templates/submission.json` into your own ignored `tmp/`;
2. `node D:/trading-agent-data-gatherer/scripts/coordination.js submit --file <that file>` — run it from the
   canonical root by absolute path;
3. stop and wait for a reply:
   `node D:/trading-agent-data-gatherer/scripts/coordination.js check --worker usd-25f-calendar`.


- **At most 40 HTTP requests**, all to `economic-calendar-api.p.rapidapi.com`. The quota header read on
  2026-12-07 was `header_limit: 1000` with `header_remaining_after_samples: 910`, and the period the limit covers
  is unstated; record `limit` and `remaining` after **every** request and stop before `remaining` falls below 100.
- Cover 2024-09-03 .. 2026-11-30 by **calendar month** (27 slices) with `countryCode=US`, `timezone` set
  explicitly, and no `volatility` filter — plus the five LOW-inclusive re-queries step 2 needs and any splits a
  capped page forces. A response returning exactly 500 rows is **page-capped**: record `page_capped: true`, split
  that slice in half, and re-request. Never present a capped response as a complete month.
- **No second marketplace product, no purchase, no trial, no subscription change, no overage.** Do not re-probe
  the Forex Factory host, which answered 403 "You are not subscribed to this API".
- Raw bodies go to staging only: `.local/staging/usd-25f-calendar/` (gitignored), one file per request named by
  date range and receipt time. Nothing raw is committed.

Gate position: `assignment.config.json` records `bulk_collection_authorised: false` and
`source_confirmation_required_before_collection: true`. This assignment is bounded sampling under the owner's
2026-12-08 dispatch instruction, not bulk collection and not a source approval; it moves no gate flag and claims
no factor readiness.

`S10` carries `needs_owner_permission: true` and this assignment does not grant it — the official pages already
read on 2026-12-01 are quoted from `official-calendar-samples.json`, read-only), and it probes **no** second
marketplace product. The Forex Factory host returned 403 "You are not subscribed to this API" and is not retried.

Do not compute a days-since/days-until distance, a surprise, a standardised score, a z-value or any factor value.
Do not decide what "high impact" means for the model.
