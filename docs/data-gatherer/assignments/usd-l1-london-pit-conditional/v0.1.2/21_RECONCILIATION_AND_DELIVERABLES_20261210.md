# 21 - Reconciliation of the ten worker lanes, and deliverables A-E

**Date:** 2026-12-10
**Assignment:** `usd-l1-london-pit-conditional` v0.1.2, USD 25-factor London point-in-time backtest
**Window requested:** 2024-12-01 to 2026-11-30, 521 scored sessions over 730 calendar days, first eligible session 2024-12-02, last completed session 2026-11-30, 05:00 Europe/London cutoff (`confirmed.spec.json`).
**Status of this file:** reconciliation and gap report. It buys nothing, requests nothing, stores nothing and contacts no provider.

## 0. What A-E are here, and what they are not

The brief defines B and C inside itself (B: factor number, name, missing dataset or instrument, period/frequency/warm-up, sources tried and how each failed, subscriptions already held that help, blocker class. C: cost order, combined added monthly total, no purchases, no trials, no secrets). A, D and E were named but not specified, so they are defined here in the narrowest way the evidence supports. If the owner meant something else by A, D or E, only those sections change; the measurements they rest on do not.

| # | Deliverable | Definition used here |
|---|---|---|
| **A** | Reconciliation of the ten lanes | Per lane: branch, head, commits ahead of `main`, samples the lane added, the verdict its reply files carry, and whether the bytes those replies quote exist as committed objects. Plus what was corrected this session and what "accepted" does and does not mean. |
| **B** | 25-factor gap analysis | One row per factor: the missing dataset or instrument, the sources tried and how each failed, the subscription already held that helps, the blocker class and the decision that gates it. |
| **C** | Costed source order | The route order existing subscription -> free -> under US$20/month -> excluded on evidence, with the combined added monthly total and the constraint that nothing here was bought, trialled or paid. |
| **D** | Decision sheet for the owner and the coordinator | Every open decision D1-D11, the factors it gates, and the one question it has to answer. |
| **E** | What is not claimed, and the next actions | The claims this packet deliberately does not make, and the ordered next actions with their owners. |

**Byte convention.** Every size and digest in this file that describes a committed artefact was read from `git cat-file blob`, never from a checked-out file. Checkouts on this host carry CRLF, so a file's on-disk size is larger than its object and its sha256 differs; where a checkout figure is quoted it says so. Several artefacts in the packet have already been mis-cited from checkouts (gold, the fedtext markdown index, the dataset seal, credit identity and rights, nominal identity, coverage and bill-3m, broad dollar), which is why the rule is stated here rather than assumed.

## A. Reconciliation of the ten lanes

**Correction, 2026-12-10 second pass.** The first version of this section compared the lanes against a stale local `main` at `4a32a3cec6` and concluded that nothing was merged. `git fetch --all` shows `origin/main` at `113f7fcd9`, and `4a32a3cec6` is an ancestor of it 341 commits back, so the measurement was against the wrong reference: the "583 ahead" figure counted the whole old chain, not unreviewed work. The passing squash merges are PR #77 to #83. Branch ancestry is still not the test, because a squash merge produces no shared commit; the test applied here is **content**: for each lane, take every file the lane added since its merge base with `origin/main` and compare its blob id with the blob at the same path on `origin/main`.

| Lane | Branch head | Files the lane added | Identical blob on `origin/main` | Absent from `origin/main` | Reply verdict(s) |
|---|---|---|---|---|---|
| acm | `f1fb9e7f67` | 2 | 2 | 0 | accepted |
| calendar | `aa51d3cb9e` | 4 | 4 | 0 | accepted |
| cboe | `7f9679de09` | 4 | 4 | 0 | accepted, acknowledged |
| credit | `c62e80fb4a` | 2 | 0 | 2 | accepted |
| dollar | `2d1471daf5` | 2 | 0 | 2 | acknowledged, accepted (r2), changes_requested (superseded) |
| fedtext | `cafad08b51` | 4 | 2 | 2 | accepted x3 |
| german | `568e403da3` | 2 | 0 | 2 | accepted |
| gold | `7699118042` | 2 | 0 | 2 | accepted |
| nominal | `28ab0c8733` | 3 | 3 | 0 | accepted |
| real | `d71bb4da7b` | 3 | 3 | 0 | accepted |

**28 files added, 18 already identical on `origin/main`, 10 genuinely absent.** The eighteen belong to the five batch-1 lanes (acm, calendar, cboe, nominal, real) and to two of fedtext's four files, which the F8 body-index commit `3e95fb6dc` had already put on the mainline. The ten absent files were credit identity and rights, fedtext's document archive and release instants, German 2Y identity and coverage, gold instrument identity and the London benchmark sample, and the two broad-dollar artefacts. No file differed in content: there were no "same path, different bytes" cases, so nothing reviewed had been overwritten on the mainline.

**The ten missing files are now integrated** in `91f2e8783` on `agent/usd-25f-batch2-integration-20261210`, a branch cut from `origin/main` rather than from the old chain, carrying only the four reviewed commits the mainline lacked plus the eight batch-2 artefacts. Each integrated file is byte-identical to its worker-branch blob, verified by comparing blob ids after the commit, not by reading the checkout. The two broad-dollar files arrived with `be408d27b`; the other eight were added from their branches. `rapidapi-dated-schedule-capture-20261208.json`, which existed on the mainline and not on the old branch, is preserved.

### A.1 What was corrected in this session

1. **Six superseded reply files were deleted and eight published**, because `coordination.js reply` is write-once and a corrected verdict needs a new file rather than an edit. `coordination.js check` now reports pending 0, errors 0, and a reply path for every submission.
2. **Credit and nominal were re-published** with the byte convention stated plainly: credit identity is `29,429 B` `978dd2aa...` and rights `34,790 B` `029fd45f...` as objects, against `29,852` and `35,271` for the checkouts (423 and 481 CRLF pairs); nominal identity is `61,040 B` `a9a1b0a3...`, coverage `543,211 B` `fc19496c...` and bill-3m `698,209 B` `5379a7f1...` as objects. Each reply quotes a checkout figure only to name it as the checkout figure.
3. **The credit `e3b0c442...` question is closed.** That digest is the sha256 of zero bytes; the four staged `.body` files in `tmp/requests` are empty, so the receipts are honest about empty bodies rather than contradictory. Nothing is claimed to have been retrieved through them.
4. **The fedtext erratum was accepted on the object**, not the checkout: the markdown index is `6,282 B` `79b91fb4...` as a committed object and `6,377 B` `49b8e7af...` on disk, exactly 95 CRLF pairs apart.
5. **The dataset seal is unchanged by any lane.** `datasets/front.v6.seal.json` is `266,086 B` `2f97d4bc...` at HEAD and on the nominal branch alike; the `271,890 B` `41dbd65c...` file in the worktree is the checkout, 5,804 CRLF pairs larger.
6. **The panel legend was landed** in `120ebbd6e` on the old chain and carried onto the integration branch as `e16331b88`: one legend under the four Required-inputs column names defining every word a row prints - the three source words and the engine words - with each meaning drawn from the requirement set's own declared sentences rather than written fresh, and no legend at all when a requirement set declares no meanings. The list is counted from the manifest, so it stood at four terms (the three source words, `Ready`) until 2026-12-10, when a browser check showed every row of this set printing `Not ready` and the second engine word was declared as well: five terms, titled "What the five words mean". Tests: `required_inputs_source_state.test.js` (five-term legend, the engine words, the grey-row actions) and browser `defines every word its rows print` 1/1; the panel change itself is note 29 §9.

### A.2 The registry, corrected to the tree

- **Nine rows said `submission_accepted_evidence_integrated` while the tree said otherwise for five of them.** The registry at `docs/orchestration/projects.json` is prose, not a derived view. Content comparison shows the five batch-1 rows (acm, calendar, cboe, nominal, real) are now evidenced rather than asserted: each row's added files are identical blobs on `origin/main`, and each row says so. The five batch-2 rows (credit, dollar, fedtext, german, gold) are reworded to `submission_accepted_pending_integration` with the integration commit named, because their files are on the scoped branch and not yet on the mainline. The dollar row was stale in the other direction as well: it still read `instructions_published_awaiting_worker` although all three of its submissions carry hash-bound replies, and it is corrected on the same evidence.
- **The two historical dollar digests resolve, and this file's earlier statement that they did not was wrong.** `32de2588...` is the sha256 of the 383,748-byte coverage artefact at `a147e26c`; `7b3e17f6...` is the sha256 of the 397,760-byte artefact at `9a954ef94`; the accepted r2 version at `2d1471daf` is 397,836 bytes with sha256 `eb5400b7...`. All three are recoverable from the named commits with `git cat-file blob`. The earlier check searched the object database for those hashes as *object ids*, which they were never claimed to be: they are file digests, and a file digest is not an object id. Provenance, review history and the diff between the three versions are recorded in `23_DOLLAR_EVIDENCE_PROVENANCE_20261210.md`; the acceptance record itself is untouched, and no hash was replaced.

### A.3 What "accepted" means here

Submitted is not accepted, accepted is not merged, and merged is not stored. A reply that says `accepted` records that the reviewer read the committed artefacts and did not send them back. It does not say the factor is collected, that the values are loaded by the engine, that any provider's terms permit storage, or that a dataset version packages the series. The staged captures named in those replies remain importable and are still not imported.

## B. The 25 factors: what each one still lacks

**Period, frequency and warm-up, stated once where it is shared.** The requested period is 2024-12-01 to 2026-11-30: 521 scored sessions over 730 calendar days, first eligible session 2024-12-02, last completed session 2026-11-30. Every factor in this book is a session-level variable evaluated at the 05:00 Europe/London cutoff; **no factor is intraday**, so the frequency of a factor is "one value per scored session" and a sampling grid inside a session appears only where a factor names it (F12, F13). Warm-up is per family: a **delta** factor (F2, F3, F4, F5, F19, F20, F21, F22) needs one prior observation of each leg under one session rule before its first session can be scored, and F5's registered rule carries a print across non-print days until it is four business days old; a **level-plus-change** factor (F1, F6, F14) needs one prior close for the change while the lookback itself stays a model decision; an **event** factor (F23, F24, F25) needs the calendar universe from the session's own known-from date to that session; a **declared construction** (F9, F15, F17) has no warm-up that can be stated until the construction exists. Where a warm-up is still a decision it appears in the row's gate column rather than being guessed.

**Blocker classes** used in the last column: `rights` storage or redistribution terms unrecorded; `clock` a publication instant or availability record unverified; `identity` two identities on record, or the instrument not accepted; `route` the tested route failed or answered insufficiently; `vintage` no calendar or consensus vintage exists; `model` a construction, threshold, lookback or first-print rule must be declared before anything is collected; `coverage` stored dates fall short of the 521 requested sessions.

| F | Factor | Access word | Stored in v6 | Missing dataset or instrument | Sources tried, and how each failed | Existing subscription that helps | Class | Gate |
|---|---|---|---|---|---|---|---|---|
| F1 | VIX level and risk regime | Partially collected | 472 `vix_level` | Ten closes spanning a holiday and an early close, each with its availability instant; Cboe storage and derived-reuse terms | Cboe `VIXCLS` (S4) and FRED `VIXCLS` (S1) both answer; nothing failed, the availability record and the terms are absent | FRED key (S1) | clock, rights | D11 |
| F2 | US 2Y yield delta | Collecting | 458 `us_2y_yield` | H.15 and ALFRED publication evidence for the FRED keys the seam still needs | FRED/ALFRED (S1) answers; H.15 and Treasury direct (S2) not yet probed for this seam | FRED key | clock | D1 |
| F3 | US-DE 2Y spread delta | Access tested, clock unverified | 458 `us_2y_yield` | A per-release publication instant for the German `ZAR` leg, or an accepted T-1 join; duplicate dates and placeholder rows reconciled | Bundesbank `BBSIS` `ZAR` (S5) answers; only a T-1 join is evidenced, no publication clock | - | clock | D6 decided; F3-CLOCK with Astra |
| F4 | US 10Y real yield delta | Collecting | 458 `us_10y_real_yield` | Exact inflation-indexed series identity with publication evidence, and coverage to the window end | FRED/ALFRED (S1) and H.15/Treasury direct (S2) | FRED key | identity, coverage | D5-a |
| F5 | DXY / broad dollar delta | Collecting | 456 `dxy_level` | An entitlement to the ICE US Dollar Index cash index; a broad trade-weighted index may not be relabelled DXY | H.10 `DTWEXBGS` (S2) measured 309 usable and 212 expired of 521 sessions; ICE (S7) not contacted, no entitlement | - | rights, identity | D2 |
| F6 | Gold delta | Access tested, instrument not accepted | 456 `xauusd_spot` | Instrument class, units, price convention, timezone and history depth for the gold leg; LBMA/IBA benchmark terms | OANDA `XAU_USD` (S6) answers on timing and coverage but is a broker metal quote, not the register's instrument; LBMA/IBA licence identified, not held | OANDA v20 account (S6) | identity, rights | D7 |
| F7 | US economic surprise | Access tested, calendar and consensus not verified | 0 | Point-in-time pre-release consensus with an as-of, and a standardisation scale | RapidAPI calendar (S11) carries no `consensus_as_of` and no vintage field; BLS/BEA (S10) give scheduled actuals only | RapidAPI key, 1,000/month quota with 910 left (S11) | vintage, model | D3 |
| F8 | Fed bias text | Partially collected | 0 | Scope and freeze date of the staged archive, and a scoring rule before wiring | Federal Reserve Board document pages (S12) staged; no extractor, and no failure to report | - | model | D9 |
| F9 | Dollar smile regime | Access not established | 0 | Which instruments form the smile, and in what order | FRED `BAMLH0A0HYM2` (S9) named, four zero-byte GETs, nothing collected | FRED key (for the S9 identifier) | model, route | - |
| F10 | Equity versus USD | Route rejected on evidence | 458 `qqq_nq_proxy` | A licensed official-close route, and a decision between the Nasdaq-100 index and QQQ | Alpha Vantage (S6b) returned 100 raw rows only and its adjusted endpoints are premium: rejected on evidence | Alpha Vantage free tier, 25 requests/day (insufficient) | route, identity | D8 |
| F11 | USD session momentum | Access not established | 456 `dxy_level` | Official cash DXY observations at trailing endpoints | ICE (S7) is the only named route; no candidate, nothing contacted | - | rights, identity | D2 |
| F12 | USD overnight range position | Access not established | 456 `dxy_level` | DXY inside the frozen window plus the cutoff quote C, and a session-boundary definition | ICE (S7); no candidate | - | rights, model | D2 |
| F13 | USD session volatility regime | Access not established | 456 `dxy_level` | DXY on the frozen sampling grid, and a volatility estimator | ICE (S7); no candidate | - | rights, model | D2 |
| F14 | VIX level and change at the cutoff | Partially collected | 472 `vix_level` | The lookback and the cutoff-aggregation rule, and an availability record before a change is computed | Cboe `VIXCLS` (S4) and FRED (S1) answer; the two model rules are undeclared | FRED key | model, clock | D11 |
| F15 | Risk-on/off cross-asset state | Access not established | 669 `btc_usd_spot` | The state set and its thresholds; the component ages | FRED `BAMLH0A0HYM2` (S9) zero-byte; Cboe (S4) answers; a cross-asset state is a construction, not a series | FRED key | model, route | - |
| F16 | USD safe-haven demand | Source candidate found | 0 | Whether the positioning report is the intended variable, with two releases sampled for lag and revision | CFTC Commitments of Traders (S13) named, no sample taken, no failure to report | - | model, vintage | D10 |
| F17 | Data quality gate for abstention | Not started | 0 | Which critical fields, when absent, force an abstention | No route: the gate is a ledger without a threshold until the model declares one | - | model | - |
| F18 | US front-end delta (2Y and 3M) | Source candidate found | 458 `us_2y_yield` | An approved three-month convention: `DGS3MO` constant maturity, `DTB3` discount basis, or the bill file's coupon equivalent | FRED (S3, S2, S1) offers three published bases and the register does not yet say which; nothing failed, the convention is unapproved | FRED key | model, identity | D5-b |
| F19 | Relative front-end delta | Access tested, clock unverified | 458 `us_2y_yield` | The German identity and revision check before any relative delta | Bundesbank `BBSIS` `ZAR` (S5) | - | clock | - |
| F20 | Real yield delta (10Y and 5Y) | Collecting | 458 `us_10y_real_yield` | Whether the 5Y leg is used at all, and coverage: 498 stored dates against 521 requested sessions, with 23 weekday closures inheriting the prior print | FRED/ALFRED (S1) and Treasury direct (S2); the 5Y identity is resolved, the disposition is open | FRED key | coverage, model | coordinator (CH-F20 disposition) |
| F21 | Term premium and curve | Access tested, clock unverified | 458 `us_2y_yield` | Ten ACM observations matched to the stored legs by identity, and whether the premium is a component or an input to the slope | NY Fed ACM (S8) answers; the publication clock is unverified | - | clock, model | D5-a |
| F22 | Credit spread delta | Access not established | 0 | A named HY OAS series with composition and version, a release age, and a storage clause | FRED `BAMLH0A0HYM2` (S9) returned four zero-byte bodies: a route failure at this host rather than an absent series; no ICE licence | FRED key (for the S9 identifier) | route, rights | D5-a; F22-ROUTE with Astra |
| F23 | Known releases inside the window | Access tested, calendar unverified | 0 | A schedule vintage, or a second dated capture, and a record of reschedules | RapidAPI calendar (S11) put 596 of 605 rows in hand before their own cutoff and carries no vintage field and no reschedule archive | RapidAPI key | vintage | D4 |
| F24 | Distance from high-impact events | Access tested, calendar unverified | 0 | A known-from record for a rescheduled or revised row | The dated capture (S11) supplies instants, cutoffs and per-row verdicts, but no known-from record | RapidAPI key | vintage, model | D4 |
| F25 | Release surprise at first print | Access tested, calendar unverified | 0 | The first-print rule and a vintage or archive check per release | BLS/BEA (S10) and the calendar (S11); no pre-release consensus, and units are not uniform across events | RapidAPI key | vintage, model | D3 |

Two rows deserve a sentence each because they are the ones most easily misread. **F20 is not an identity problem**: `DFII5` is the Treasury Par Real Yield Curve "5 YR" column, republished as H.15 `RIFLGFCY05_XII_N.B`, and what is missing is a coordinator decision plus a coverage shortfall of 23 sessions, not a series. **F5 is not a coverage problem either**: the age question is measured and filed at 309 usable and 212 expired, and what remains is a label question, because no entitlement to the ICE cash index is held and a broad index may not be renamed DXY.

## C. Costed source order

The order is the standing one: an existing subscription first, then a free public route, then a route costing under US$20/month. Every dollar figure below is either absent because nothing in the packet quotes a price, or a quota already granted; **no price has been retrieved for any vendor in this assignment**, so no paid term is asserted anywhere.

**Tier 1 - already held, adds nothing.** FRED/ALFRED key (S1: F1, F2, F3, F4, F5, F14, F18, F20, F21, F22), OANDA v20 with four accounts (S6: F6), the RapidAPI key with the economic-calendar product at 1,000 requests a month and 910 remaining after the audits (S11: F7, F23, F24, F25), the Alpha Vantage free tier at 25 requests a day (S6b: F10, insufficient for the window), and the existing Supabase storage holding dataset version 6.

**Tier 2 - free public routes, no key and no spend.** Cboe `VIXCLS` history (S4), Bundesbank `BBSIS` (S5), Federal Reserve H.15 and H.10 direct downloads and Treasury direct CSVs (S2, S3), the NY Fed ACM series (S8), CFTC Commitments of Traders (S13), Federal Reserve Board document pages (S12), and BLS/BEA scheduled actuals (S10). These are free to read; none of them is free to store or redistribute without terms that have not been read.

**Tier 3 - under US$20/month.** Empty as written. The routes that could plausibly sit here are a paid consensus-archive product for F7 and F25 and an Alpha Vantage premium tier for F10, and neither can be entered: F10 was rejected on evidence (100 raw rows) rather than on price, and no consensus product has been identified that carries a `consensus_as_of` field, with or without a price.

**Excluded on evidence, not on cost.** `forex-factory-scraper1.p.rapidapi.com` answers 403 with "You are not subscribed to this API", so the route the events importer calls is not in the subscription set. Alpha Vantage's raw history is 100 rows. Neither is a money question.

**Combined added monthly total: US$0.00 spent, price not known.** Nothing was bought, nothing was trialled, no paid term was accepted and no secret was printed; the four credentials in play were read through `scripts/local-credentials/get-secret.ps1` and appear only as ids. Zero is a record of what was spent, **not a verified price for what is missing**: no vendor in this packet has quoted a price, and for the consensus archive no product carrying a pre-release `consensus_as_of` field has been identified at any price. The number moves when, and only when, a vendor quotes a price together with a storage and redistribution clause: the consensus archive (F7, F25), the ICE US Dollar Index cash index (F5, F11, F12, F13), the LBMA/IBA gold benchmark (F6), and the ICE BofA high-yield OAS (F22). Until then the honest statements are two: the spend so far is zero, and eight factors are blocked on a licence or on an unidentified product rather than on a budget.

## D. Decisions the owner and the coordinator owe

Nobody in this chain closes a decision: `owner_decision` stays `null` until the owner writes it, and a rights page read is not a licence. The gates below are the register's own, taken from each factor's `gating` field.

| Decision | Factors it gates | The one question it has to answer |
|---|---|---|
| **D1** | F2, and the FRED component generally | Approve the `DGS2` component to collect the full 521-session window independently of every other source, with raw values held as engine input evidence and not republished. |
| **D2** | F5, F11, F12, F13 | Does this book proceed without the ICE US Dollar Index cash index, and if it does, which substitute is permitted and what may it be called? |
| **D3** | F7, F25 | Licensed consensus archive, or a scheduled-actuals-only definition of surprise? |
| **D4** | F23, F24 | Name a schedule-vintage source, or accept the dated capture as the known-from record? |
| **D5-a** | F4, F5, F21, F22 | Does this book proceed under the FRED and ICE storage and derived-reuse terms as recorded, series by series, and if not, which of those series is dropped? |
| **D5-b** | F18 | Which three-month bill convention is approved: the constant-maturity par yield `DGS3MO`, the discount-basis rate `DTB3`, or the bill file's own coupon-equivalent column? |
| **D6** | F3, F19 | **Decided 2026-12-07** in favour of Bundesbank `ZAR`; the open residue is F3-CLOCK, which is Astra's, not the owner's. |
| **D7** | F6 | Is OANDA `XAU_USD` the gold instrument, or does the book require an LBMA/IBA benchmark or a specified futures contract? |
| **D8** | F10 | Authorise a licensed official-close route for the equity leg, and say whether that leg is the Nasdaq-100 index or QQQ. |
| **D9** | F8 | Declare the text-scoring rule, with the archive frozen at its recorded scope and date. |
| **D10** | F15, F16 | Select a positioning or flow source for safe-haven demand, or drop the factor. |
| **D11** | F1, F14 | What lookback and cutoff-aggregation rule define the VIX change? |

**D5 is one register id answered as two separate questions.** `D5-a` is a legal question about storing and reusing provider data; `D5-b` is a model question about which published basis the three-month leg means. They are recorded as `D5-a` and `D5-b` so that neither answer can be read into the other: approving a storage arrangement says nothing about the bill convention, and choosing a convention grants no storage right. The register's `gating` field still reads `D5` on the factors involved, so the split changes no factor status; it changes what an answer has to contain.

Two of these carry most of the weight. **D2 and D5-a/D5-b between them gate eight factors** (F4, F5, F11, F12, F13, F18, F21, F22), so a single sentence from the owner on licensing moves more of this book than any further collection would. Three questions are **not the owner's**: F3-CLOCK and F22-ROUTE are with Astra, and F20's 5Y disposition is a coordinator decision. **F16's gate is D10 and not a price**: the CFTC report is free; the question is whether weekly positioning is the variable the model means. **F17 is a rule the model owes** (which missing fields force an abstention), not a feed anyone can buy, so no source question is attached to it.

## E. What this packet does not claim, and what happens next

### E.1 Not claimed

- **No factor is collected, verified, permitted or loaded.** All 25 rows read "Not loaded by the engine". Nine factors hold 0 observations (F7, F8, F9, F16, F17, F22, F23, F24, F25), and where a level is stored it is a substitute at best: `dxy_level` is a broad trade-weighted index and not DXY, `xauusd_spot` is a broker metal quote and not the register's gold instrument.
- **Nothing was merged when this file was first written; the position is now known exactly.** The four reviewed commits that the mainline lacked, and the eight batch-2 artefacts, are integrated on `agent/usd-25f-batch2-integration-20261210` at `91f2e8783`, cut from `origin/main` and not from the old chain. Until that branch merges, the five batch-2 registry rows say `submission_accepted_pending_integration`; the five batch-1 rows say `evidence_integrated` because their added files are identical blobs on `origin/main`. No dataset version packages any sample the ten lanes added.
- **The withdrawn coverage claim stays withdrawn.** "All 521 sessions read a stale dollar value" was replaced by the measured split of 309 usable and 212 expired inside the four-business-day bound, and it will not be restated in its retired form.
- **A broad trade-weighted index is not DXY**, and no output of this book may relabel it as one.
- **No purchase, trial or paid term**, and no rights page read has been treated as a licence. US$0.00 is the spend, not a quoted cost of what is missing.
- **No calendar vintage exists** for F23 or F24, so no claim of point-in-time event knowledge is made.
- **The abstention gate (F17) is a ledger without a threshold** until the model declares which fields force abstention. It is a quality rule inside this lane, not a missing external feed.
- **No publisher observation was discarded for landing on a holiday**, and no index was replaced by an ETF, no bill by a constant-maturity yield, and no gold benchmark by a broker quote, in any artefact this session touched.
- **The two historical dollar replies do resolve**, and the correction is stated in A.2 rather than left standing: they quote file digests at named commits, not object ids, and the accepted version was not replaced.

### E.2 Next actions, in the order that unblocks the most

1. **Owner: merge the scoped integration branch.** `agent/usd-25f-batch2-integration-20261210` carries only the four reviewed commits the mainline lacked and the eight batch-2 artefacts, and leaves `main`'s own work untouched. The registry already states the pre-merge and post-merge positions separately.
2. **Owner: answer D2, then D5-a and D5-b as two answers.** Eight factors wait on licensing and on the three-month convention. D5-a (storage and derived-reuse terms) and D5-b (bill convention) must not be answered together: one is legal, one is model, and neither answer implies the other.
3. **Astra: F3-CLOCK and F22-ROUTE**, plus the source gaps listed in `22_ASTRA_SOURCE_HANDOFF_20261210.md`, which is the relay-ready packet and carries the full 25-row table.
4. **Coordinator: the CH-F20 5Y disposition**, which decides whether the five-year real leg is used at all, and the F5 label decision that follows from D2.
5. **Owner: a price and a rights sentence for every route that turns out to cost money**, starting with the consensus archive for F7 and F25. It is not the only input that might cost money: the ICE cash index, the LBMA benchmark and the ICE BofA OAS are the other three, and none of their prices has been obtained either.
6. **Data-gatherer: import the staged captures as a dataset version** once step 1 lands, so that "merged" can become "stored" for the artefacts the ten lanes added. Evidence acceptance is not import permission, so each import still needs the route's own recorded permission.
7. **Then, and only then, the engine load**, which is the first step that would let any of these 25 factors affect a backtest at all.

**One sentence of summary.** Ten lanes produced real, hash-verified evidence; eighteen of their 28 added files were already on `origin/main` and the other ten are now integrated on a scoped branch that preserves the mainline; none of it is stored or loaded, and the eight factors gated by D2 and D5 wait on a licence answer and a convention answer rather than on more data.
