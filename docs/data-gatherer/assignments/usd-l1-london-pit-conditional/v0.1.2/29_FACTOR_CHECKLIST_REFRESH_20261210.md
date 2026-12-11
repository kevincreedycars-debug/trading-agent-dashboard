# 29. The 25-factor checklist, refreshed from current evidence (2026-12-10)

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2.
**Backtest:** `usd-25-factor-research`, asset `USD`, period 2024-12-02 → 2026-11-30, 521 sessions.
**Checklist refreshed:** `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json`, rebuilt by
`node scripts/build_usd_25f_collection_feed.js` and reproduced by its `--check`.

This note does one thing the owner asked for: it updates the existing checklist and nothing else. No new
dashboard section, no run of another model, no approval re-requested. Every fact below is re-checked at build
time against the artefact named beside it, and the build refuses rather than falling back to a withdrawn
sentence.

---

## 1. Four facts that moved, and the paragraphs they withdraw

| # | What moved | Evidence | Withdrawn |
| --- | --- | --- | --- |
| 1 | **Gold instrument approved.** OANDA XAU/USD is bound as the `gold` input by amendment `H1-A03` (2026-12-10), and the bundle measures **514 of 521** sessions | `data/usd-layer1-backtester/h1-v1/gold.json#report` (records 514, excluded 7, all venue closures) | "Access tested, instrument not accepted", "Decide D7", "Full collection has not started" |
| 2 | **DXY proxy approved.** FTMO `DXY.cash` is the labelled `PROXY_BROKER_DXY` input for this variant by owner decision **OD-6** (2026-12-10), binding `USD-L1-25F-PROXY-DXY-v1.0.0` | `data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json#owner_decision` | "Access not established, no entitlement and no enquiry authorised", "no candidate identity on record" for F11/F12/F13 |
| 3 | **F22 retrieval succeeded, storage did not.** FRED served `BAMLH0A0HYM2`: 793 rows, 528 inside the window, and the importer withheld it | `acquisition/samples/fred-route-test-20261210.json#routes.1` and `macro-storage-import.json#withheld.1` (`ICE_WRITTEN_PERMISSION_REQUIRED`) | "four zero-byte GETs are a route failure", "Astra answers F22-ROUTE for an alternative route" |
| 4 | **F17 needs no external provider.** CH-F17 is `FIXED` and reads the gatherer's own identity, clock, completeness and age states | `inventory/usd-25f-central-inventory.json#factors[code=F17]` | "Not started / access not established", "check the download route" |

Three further corrections ride with them, because the same evidence contradicts the row text:

- **F10** is no longer "route rejected": FRED served `NASDAQ100` on 2026-12-10 (10,678 rows, **507** inside the
  window) and the index lane refused storage. The instrument — Nasdaq-100 versus the Invesco QQQ close the
  package names — is what is open, and NAS100 is still declared `approved: false` on the run's own input row.
- **F8** is no longer "no staged input": 23 FOMC statements are archived and the run resolved the factor on
  **521 of 521** mornings with `counts_in_score: false`. The labelling rule is a development assumption.
- **F6's coverage is factor coverage.** The same tape prices a session *outcome* from two boundaries and this
  factor from six, so 514/521 must never be read as 514 scorable outcomes.

**And one route was tested, not re-described.** F16 was the only factor whose public source had never been
called. The CFTC's public reporting API answered on 2026-12-10 with no key, account or purchase: **104 weekly
reports** inside the window for the contract `USD INDEX - ICE FUTURES U.S.` (2024-12-03 → 2026-11-24, no month
missing, open interest and dealer positions), recorded with status, bytes and sha256 in
`acquisition/samples/cftc-cot-route-test-20261210.json`. Nothing was stored — the rights matrix records no lane
for CFTC data — and the register names no contract for the factor, so the route is answered and the instrument
is open. The release clock is declared, not measured: positions of a Tuesday, printed the following Friday, so a
05:00 London session reads a report two to nine days old.

### What was deliberately not changed

- **No requirement moved off `UNRESOLVED`.** CH-F6, CH-F10, CH-F11, CH-F12, CH-F13 and CH-F22 keep their
  register status: an owner approved *instruments*, not requirements. `tests/usd_25f_collection_feed.test.js`
  now asserts this.
- **No factor is "Identified" and none is ready.** The page's word is reserved for artefacts that name the exact
  source of every declared series. Eight refreshed rows read amber with their blocker printed; F17 reads grey,
  because the panel has three Source words and none of them means "needs no external source" — a page change
  handed to the coordinator, not made here.
- **`backtest.model` in the feed still reads `usd-layer1-challenger-v1`.** That is the recorded defect from note
  28 §4, and it stays until the manifest binding is corrected by the coordinator. The new selection guard (§4)
  refuses the mismatch rather than describing it.


---

## 2. The table

Coverage is **stored or evidenced sessions of the 521 requested**. "Packaged?" asks whether a *dataset version*
carries the series, and version 6 carries exactly one component (`us_2y_yield`), so a packaged component never
satisfies a factor.

| Factor | Approved source | Stored coverage | Packaged? | Remaining action | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 VIX level / risk regime | Cboe VIXCLS close (storage lane `UNRESOLVED`) | 486/521 evidence cells; 1,031 rows stored, ending 2026-09-30 | No | extend the stored series to the window end and record Cboe storage/derived-reuse terms | data-gatherer, owner |
| F2 US 2Y delta | H.15 `DGS2` (FRED/ALFRED) | 486/521; DGS2 packaged 521/521 in v6 | Component only | nothing to collect for DGS2; the factor's other declared legs are not packaged | data-gatherer |
| F3 US–DE 2Y spread | H.15 `DGS2` − Bundesbank `BBSIS` `ZAR` (D6) | 486/521; German leg stored to 2026-11-30, 521 usable under T-1 | No | Astra answers F3-CLOCK; record Bundesbank storage/reuse terms | astra, owner |
| F4 US 10Y real yield | U.S. Treasury `DFII10` (H1-A02 publisher-of-record) | 486/521; 1,038 rows stored | No | the 35 tail sessions (frame rebuild) | data-gatherer |
| F5 DXY / broad dollar | FRED H.10 `DTWEXBGS` — explicitly not ICE DXY | 486/521 evidence; 1,043 rows stored to 2026-12-04 | No | record the H.10 release clock; no entitlement question for this factor's own series | data-gatherer |
| **F6 Gold delta** | **OANDA XAU/USD H1 — approved 2026-12-10 (H1-A03)** | **514/521** (7 venue closures, no 05:00 bar) | No | seal the 514-session bundle into a dataset version; record the broker lane's storage and derived-reuse terms; CH-F6 stays `UNRESOLVED` | data-gatherer, owner |
| F7 US economic surprise | none — needs a pre-release consensus **and** a first print | 0/521 | No | a new source; not recoverable from anything in this checkout | owner (Astra to name) |
| **F8 Fed bias text** | Federal Reserve statements — 23 archived, read read-only | 521/521 resolved, not scored | No | ratify the labelling rule or replace it; it may not be scored until then | coordinator |
| F9 Dollar smile regime | derived from legs already held; no own series | n/a | No | no collection and no source question; derived on read | — |
| **F10 Equity vs USD** | FRED `NASDAQ100` — an **unapproved** proxy for the QQQ close | 486/521 on the `qqq` input; 507 in-window retrieved, 0 stored | No | approve NAS100 for this variant or name a QQQ official-close source; record the index lane's storage terms | owner, astra |
| **F11 USD session momentum** | **FTMO `DXY.cash` — approved 2026-12-10 (OD-6)** | 455/521 evidence cells; 479/521 cutoff prices | No | ratify K ∈ {1 session, 5 sessions} on the EUR/USD H1 boundary close, and define or drop the USD/JPY mirror | coordinator |
| **F12 Overnight range position** | same approved tape, read at the closing boundary | 455/521 | No | ratify the v2 window and RG-3's 0.70/0.30 + 10-pip floor, and settle RG-3 against the row's own "no band, no threshold" | coordinator |
| **F13 Session volatility regime** | same approved tape; the row is `inactive` | 455/521 | No | confirm the row stays inactive and ratify or withdraw RG-4's 1.0 floor | coordinator |
| F14 VIX level / change at cutoff | Cboe (as F1) | 486/521 | No | as F1: extend the series and record the terms | data-gatherer, owner |
| F15 Risk-on / risk-off state | shares F1's VIX; the credit leg is F22 | 486/521 on the VIX leg; 0 on credit | No | blocked on F22's rights question, not on a new source | owner |
| F16 Positioning / safe-haven demand | CFTC Commitments of Traders `USD INDEX - ICE FUTURES U.S.` — **route tested 2026-12-10, contract not named by the register** | 104 weekly reports retrieved in-window, 0 stored | No | name the contract the factor reads; record a storage lane for CFTC public data; measure or keep declaring the Friday clock | coordinator, data-gatherer |
| **F17 Data-quality gate** | **no external source: an internal rule (CH-F17 `FIXED`)** | the ledger exists as data | n/a | define the gate (which state abstains, at what criticality) from the existing fields | coordinator |
| F18 Front-end (2Y + 3M) | H.15 `DGS2`; the 3M convention is open | DGS2 486/521; `us_3m_yield` 1,044 rows stored (`DGS3MO`) | Component only | decide `K-3M-CONVENTION` (recommendation: `DGS3MO`); CH-F18 stays `UNRESOLVED` until then | owner |
| F19 Relative front-end | `DGS2` − Bundesbank (as F3) | 486/521 | No | as F3 | astra, owner |
| F20 Real yield (10Y + 5Y) | `DFII10`; `DFII5` identity resolved to the same Treasury curve | 486/521 on the 10Y leg; 498 rows stored on the 5Y leg | No | decide whether the 5Y leg is used at all (CH-F20 `OPEN`); no dataset version packages it | coordinator |
| F21 Term premium / curve | NY Fed ACM series | 498 observations read in-window, 0 stored | No | settle the model's ACM role (`K-ACM-ROLE`) before anything is stored | coordinator |
| **F22 Credit spread** | FRED `BAMLH0A0HYM2` — **retrieved 2026-12-10, storage withheld** | 528 in-window rows retrieved, 0 stored | No | ICE written permission for storage and derived reuse, or a licensed end-of-day route | owner, astra |
| F23 Known releases in the session | BLS/BEA/Census/ISM/Fed schedules | 0/521 (only the 23 FOMC statement instants) | No | an archived pre-cutoff schedule for the window; the 605-row capture is forward-only (2026-12-08 → 2027-03-08) | owner |
| F24 Distance to high-impact events | same calendar | 0/521 | No | as F23 — the same rows serve both factors | owner |
| F25 Release surprise at first print | consensus + first print (as F7) | 0/521 | No | as F7 | owner |

---

## 3. The four lists the owner asked for

### 3.1 Data preparation complete

**Strictly: none.** No factor is collected, packaged in a dataset version and rights-recorded all at once.
Three are complete *as collection* — there is nothing left to fetch or import for the 521-session window:

- **F6 gold** — 514/521 with seven named venue closures; the seven cannot be collected from any venue.
- **F8 Fed bias** — 23 statements is the source's whole population for the window; 521/521 mornings resolve.
- **F17 data-quality gate** — no external source exists to collect.

Their remaining work is packaging, rights and ratification, and each is named in the table and in §3.3.

### 3.2 Still needing collection

| What | Sessions affected | Whose |
| --- | --- | --- |
| the 35 tail sessions after 2026-10-12 (vix, front, spread, real, broad, qqq) | 35 of 521 | data-gatherer — frame rebuild, `MACRO_WINDOW.end` |
| the VIX series' stored tail past 2026-09-30 | 35+ | data-gatherer — `vix_level` extension, Cboe lane |
| the `ice` proxy's 66 mornings | 66 of 521, **16 recoverable** (the June 2025 export hole); 96 Fridays, 6 half-days and 5 closures are the venue's calendar | data-gatherer for the June re-export; coordinator for the Friday window |
| the F18/F19/F20/F21 legs in a dataset version | 486 evidenced, none packaged | data-gatherer — packaging, after the decisions in §3.3 |

**One correction to note 28 §6 item 4.** The tail extension does **not** need `FRED_API_KEY`: the frame builder
reads FRED's public CSV with no key (`backtester/scripts/build_macro_asof_inventory.js`, as note 27 §2 recorded).
What it does need is a decision about the population. `MACRO_WINDOW.end` is `2026-10-12`
(`backtester/lib/usdsession/macro_series.js:20`), the committed frame is 725 rows, and `run-v1.json` publishes
figures against those 725 — so extending the window to 2026-11-30 produces a **new** frame, new evidence bundles
and a new run, and supersedes the published panel rather than adding rows to it. That is a dataset-version
change with the coordinator, not a collection task, and it is not made here for that reason.

### 3.3 Waiting on coordinator definitions (not missing data)

| Factor | The decision | Not a data request because |
| --- | --- | --- |
| F11 | K ∈ {1, 5} on the EUR/USD H1 boundary close; the USD/JPY mirror and averaging rule | the tape and the read rule are approved and measured; the arithmetic is undefined |
| F12 | the v2 window/anchor, and RG-3's 0.70/0.30 + 10-pip floor against the row's "no band, no threshold" | 455 sessions carry a value; two records disagree about the rule |
| F13 | the row stays inactive; RG-4's 1.0 floor ratified or withdrawn | the row imposes no requirement; nothing is collected *for* it |
| F8 | the labelling rule (policy action ±3, phrase weights, bias at 2, shift at 2) | the archive is complete and read on every morning; only the interpretation is unvalidated |
| F16 | which contract the factor reads (the ICE USDX futures report just tested, another currency contract, or an options-skew series), and whether a weekly Friday print is admissible at a 05:00 cutoff | 104 weekly reports already answer the route; the register names no contract |
| F17 | which ledger state abstains, at what criticality | the ledger exists; no provider is involved |
| F18 | `K-3M-CONVENTION` (recommendation `DGS3MO`) | both bases are stored and captured unconverted |
| F20 | whether the 5Y real leg is used | the 5Y identity is resolved; using it is a model choice |
| F21 | the ACM role | 498 in-window observations are read; the role is open |

The feed publishes six of these on the rows that carry the decision —
`summary.refresh.awaiting_a_coordinator_definition` = `F8, F11, F12, F13, F16, F17`. F18, F20 and F21 are open in the
register's own decision rows (`K-3M-CONVENTION`, CH-F20's `OPEN` disposition, `K-ACM-ROLE`), which the feed
already publishes on those rows, so they are listed here rather than duplicated as refresh flags.

### 3.4 Exact source questions for Astra — through the owner

1. **F3-CLOCK.** Is the registered T-1 join sufficient availability evidence for the Bundesbank `BBSIS`
   2.0-year `ZAR` leg, or must a per-release publication instant be obtained before the leg may be read at the
   05:00 London cutoff?
2. **F10 / the equity instrument.** Is the Nasdaq-100 index acceptable as a *labelled* equity input for this
   variant, or must the book hold the Invesco QQQ official close? If QQQ is required, which public or licensed
   export carries the official close with a split history as known at the cutoff?
3. **F22 / ICE.** Which ICE Data Indices written permission covers (a) storage of `BAMLH0A0HYM2` and (b) derived
   reuse in a private engine input — and does a licensed ICE end-of-day route exist at a price the owner would
   consider? **No purchase or enquiry is open, and none is opened by this question.**
4. **F23 / F24 / the release calendar.** Which archived source supplies *pre-cutoff* schedule knowledge for
   2024-12-02 → 2026-11-30? The product already in use returns forward events only: its 605 rows run
   2026-12-08 → 2027-03-08, so **zero** fall inside the window.
5. **F7 / F25 / consensus and first print.** Which archive supplies a pre-release consensus with an as-of
   timestamp **and** the first print for CPI, PCE, NFP, FOMC, GDP, retail sales and ISM? Named candidates only:
   Bloomberg ECO, LSEG I/B/E/S, Haver Analytics, Econoday. No account, trial or price is requested here.
6. **F1 / F14 / Cboe.** Do Cboe's terms allow the stored `VIXCLS` series to be extended and used as a private
   engine input, and what must be recorded to say so?
7. **F21 / NY Fed ACM.** Is the published ACM series' own as-of reading the clock the factor may use, or is a
   parameter vintage required? (`K-ACM-ROLE` stays with the coordinator; the clock question is Astra's.)


---

## 4. Handoff A — enforce the selection contract at the four gates

**The incident.** The page detected H1 progress under the selected model, and H1 was executed. The detection was
a rendering decision: nothing refused the run, so the mismatch produced a 521-session artefact instead of a
refusal. A valid registration of `usd_l1_25f_h1` is exactly what must **not** be enough.

**What now exists, and what is still the coordinator's.**

- `lib/layer1_backtesting/target_model_identity.js` gains `selectionBinding()` (reads the manifest's
  `requirements.binding` plus the registered window — it restates neither), `assessSelection({stage, selection,
  executable})` and `requireSelection()`.
- The stages are closed and named: **`collection`, `dataset_assembly`, `engine_start`, `result_publication`**.
- It refuses: an executable that is not the selection's model (naming both identities and the refusal reasons
  from `REFUSED_SUBSTITUTES`), an unregistered model key, an adapter whose `input_keys` are another book's, a
  dataset version other than the bound one, and a period other than the registered 521.
- `tests/usd_25f_selection_identity.test.js` (7 tests) reproduces the incident: selecting
  `usd-25-factor-research` and supplying H1 is refused **at all four stages**; the H1 registration is asserted
  valid (identity, role, nine input keys, registry lookup) and the refusal survives it; the bound executable
  passes, so the guard is a contract and not a stop.

**Not done here, on purpose:** the guard is not wired into `run.js`, `input_path.js`, the collection request or
the publication path. Wiring it is a coordinator change across four call sites, and doing it silently from the
data lane would be the same unilateral move in reverse. The test is the acceptance criterion: when the four
sites call `requireSelection`, the incident cannot recur.

**One consequence to decide with it.** The manifest binding names `usd-layer1-challenger-v1`, and the owner's
direction is that the 25-factor book is the subject of this research. Until the binding is updated by the
coordinator, **every** H1 run refuses — including the 521-session run of note 28, which therefore stands as a
labelled research run and not as a result for the selected backtest. That is the honest state, and the guard is
what makes it visible instead of silent.

---

## 5. Handoff B — incomplete days vs "every session must be packaged"

The owner permits a run to continue with **individually recorded incomplete days**. Two rules in the tree say
otherwise, and both are coordinator-owned:

| Rule | Where | What it does |
| --- | --- | --- |
| `state: available` only when `built >= requested` | `lib/layer1_backtesting/gatherer_status.js` (`complete`, and its `state_note`) | a dataset with any unpackaged session reads `building`, never `available` |
| a factor is `complete` only when every declared series covers every requested session | `backtester/assets/required-inputs-model.js` (`complete`, and `engineReady`) | a factor with one missing morning can never read ready, whatever the missing reason |

What the data lane now carries, so the reconciliation can be made without losing anything:

- **coverage counts per input** — `486 / 486 / 486 / 486 / 486 / 455 (ice) / 514 (gold) / 486 (qqq)` of 521, in
  `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json#coverage.missing_by_input`;
- **a named reason per missing morning** — venue closure, no completed bar at the cutoff, no completed bar at the
  endpoint, the June 2025 export hole, the 35 tail sessions after the frame's end;
- **the factor rows** — "stored coverage" and "packaged" are separate columns, as §2 shows.

**The question for the coordinator:** does "the run may continue with incomplete days" replace `built >=
requested` as the gate for *running*, while `complete` keeps its meaning for *claiming*? The two must be
separated explicitly: **data completeness** (a count with reasons) and **permission to run** (the owner's
instruction). Until that is written down, a 455-of-521 run is reported as `building`, which is accurate but is
not what the owner authorised.

**Unaffected by that reconciliation:** undefined model rules. F11's K, F12's thresholds, F13's floor, F8's
labelling and F17's gate are not missing-data days, they are absent definitions, and no incomplete-day
permission may let a morning through them. `counts_in_score: false` on F8 is the pattern: report, never score.


---

## 6. Child-agent work recovered, not re-collected

Six worker branches staged the samples this refresh relies on, and every file is already in the tree — the
recovery is a read, not a re-download:

| Branch | Files recovered |
| --- | --- |
| `workers/usd-25f-credit-20261208` | `us-credit-spread-identity-20261208.json`, `us-credit-spread-rights-and-sample-20261208.json` |
| `workers/usd-25f-calendar-20261208` | the 605-row dated schedule capture, its universe, importance/vintage and consensus-evidence files |
| `workers/usd-25f-cboe-20261208` | the Cboe close comparison, cutoff alignment, missing-observation and storage-terms files |
| `workers/usd-25f-fedtext-20261208` | the Federal Reserve document archive, bodies index and release instants |
| `workers/usd-25f-gold-20261208` | the gold instrument-identity and London-benchmark sample files |
| `workers/usd-25f-acm-20261208` | the NY Fed ACM source-convention and term-premium sample files |

Twenty files, all present; nothing was re-fetched to build this note. What was **not** recovered, because it
does not exist: any pre-cutoff calendar vintage for the window, and any first-print/consensus pair for F7/F25.

---

## 7. What is preserved, and not claimed as progress

- **The 521-session run of note 28 is preserved and is not progress towards this model's performance.** It is a
  labelled research run of `USD-L1-25F-H1-v0.1.0`, which this selection does not bind (§4). Its numbers —
  pooled 607 scored, Wilson lower 0.4710 — stay as diagnostics and are not a result for
  `usd-25-factor-research`.
- **No factor is ready, no requirement moved, no engine input loaded.** The feed says so in its own summary and
  a test holds it.
- **No purchase, subscription, trial or provider enquiry** was made or implied by this note. F22's permission
  and F23's archive are questions, not spend. The only network calls in this window were **two public GETs to the
  CFTC's own reporting API**, recorded in `acquisition/samples/cftc-cot-route-test-20261210.json` with their
  status, bytes and sha256.

---

## 8. Checks run in this window

| Command | Result |
| --- | --- |
| `node scripts/build_usd_25f_collection_feed.js` | 25 factors, 14 routes, feed rewritten |
| `node scripts/build_usd_25f_collection_feed.js --check` | exit 0 — the committed feed is the builder's own output |
| CFTC public reporting API, one bounded query for F16 | HTTP 200, 22,334 bytes, sha256 `0ae2b118…`, 104 weekly reports 2024-12-03 → 2026-11-24 |
| `node --test tests/usd_25f_collection_feed.test.js` | 22/22, including the withdrawn-sentence guards and a broken-claim build refusal |
| `node --test tests/usd_25f_selection_identity.test.js` | 7/7 — the incident is refused at all four stages |
| `node --test tests/target_model_identity.test.js` | 8/8 — the existing identity contract still holds |
| `node --test backtester/tests/required_inputs_source_state.test.js backtester/tests/required_inputs_identity.test.js` | 24/24 — the source words, the engine words, both bottlenecks and the five-word legend |
| `node --test tests/required_inputs_handoff_contract.test.js backtester/tests/required_inputs_dataset_reconciliation.test.js` | 11/11 — the handoff contract and the version-3/6 reconciliation |
| `node --test backtester/tests/backtest_engine_v2.browser.test.js` | 19/19 — the five-word legend, the engine sentence under its word, both bottlenecks in an open row, the owner-only note, and no horizontal overflow at 390px |

---

## 9. The Required inputs panel now prints this checklist's own two bottlenecks

The panel is the reader's view of the feed, and until this window it paraphrased: a row carried the register's
advice ("name one provider and one series"), and the engine column printed a word with nothing under it. Both are
now the feed's own record, quoted.

- **The feed's next action wins.** `backtester/assets/required-inputs-model.js` copies the printed fields of each feed
  factor onto the row (`recorded`: the access word, the engine-input state, word and sentence, the owners, the next
  action and the decision status), keyed by the factor number, so a feed for another requirement set matches no row.
  Where the feed records an action, that sentence is the row's next action; the register's fallback advice is printed
  only where the feed has no record, and a test holds both halves. F3's row now reads "Astra answers F3-CLOCK...", not
  the withdrawn advice to name a provider.
- **Both bottlenecks, side by side.** An open row draws "The two bottlenecks, in the feed's words": the Source word,
  the Engine input word and the owners the feed records, mapped to this requirement set's own agent labels
  (`data-gatherer` -> Data gathering agent, `model`/`astra` -> Astra, `coordinator` -> Coordinator). Where the feed
  lists `owner` among the owners, the row says plainly that part of the next action is an owner decision the gatherer
  and the model cannot take for that factor; where it does not, the note is absent, and a browser test holds both.
- **The engine sentence is quoted, never inferred.** The engine column carries the feed's own sentence under its word,
  so "nothing is packaged" and "nothing has read what is packaged" no longer read the same. All 25 rows carry one, and
  a browser test asserts each is the feed's own text rather than a sentence derived from the source column.
- **The legend defines every word a row prints, and no more.** Five terms, not four: the three source words and both
  engine words, because "Not ready" is the word every row of this requirement set prints today. Every definition is
  the manifest's declared sentence (`source_words.means`, `engine_words.means`), and the title counts its own list.
- **The whole record is behind the one disclosure.** The unabridged access and engine sentences, the decision status
  and the recorded action sit inside the row's single "Technical details" disclosure, so the open state stays three
  short answers plus the two bottlenecks.
- **Nothing was re-worded to make this work.** No source word, engine word or register status changed: F17 still reads
  grey, because the panel has no word meaning "needs no external source", and the feed's record of that fact is
  printed as no action rather than as an invented one.

