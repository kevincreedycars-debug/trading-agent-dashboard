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

`main` is at `4a32a3cec6`. **Every one of the ten worker branches is unmerged into `main`**, and the branches form one linear ancestor chain in the order below: each branch contains the one before it, checked pairwise with `git merge-base --is-ancestor`. Nothing any lane produced is on `main`, and `main` therefore lacks every sample the ten lanes added.

| Lane | Branch head | Ahead of `main` | Samples on branch | Reply verdict(s) | Byte claims verified against objects |
|---|---|---|---|---|---|
| acm | `f1fb9e7f67` | 329 | 24 | accepted | yes |
| calendar | `aa51d3cb9e` | 330 | 26 | accepted | yes |
| cboe | `7f9679de09` | 330 | 26 | accepted | yes |
| credit | `c62e80fb4a` | 338 | 39 | accepted (re-published this session) | yes, after correction |
| dollar | `2d1471daf5` | 341 | 39 | acknowledged, accepted (r2), changes_requested (superseded) | yes for current objects; two historical replies cite versions that are no longer objects |
| fedtext | `cafad08b51` | 339 | 41 | accepted x2, accepted (erratum) | yes, after correction |
| german | `568e403da3` | 338 | 39 | accepted | yes |
| gold | `7699118042` | 338 | 39 | accepted | yes, after correction |
| nominal | `28ab0c8733` | 329 | 25 | accepted (re-published this session) | yes, after correction |
| real | `d71bb4da7b` | 329 | 25 | accepted | yes |

### A.1 What was corrected in this session

1. **Six superseded reply files were deleted and eight published**, because `coordination.js reply` is write-once and a corrected verdict needs a new file rather than an edit. `coordination.js check` now reports pending 0, errors 0, and a reply path for every submission.
2. **Credit and nominal were re-published** with the byte convention stated plainly: credit identity is `29,429 B` `978dd2aa...` and rights `34,790 B` `029fd45f...` as objects, against `29,852` and `35,271` for the checkouts (423 and 481 CRLF pairs); nominal identity is `61,040 B` `a9a1b0a3...`, coverage `543,211 B` `fc19496c...` and bill-3m `698,209 B` `5379a7f1...` as objects. Each reply quotes a checkout figure only to name it as the checkout figure.
3. **The credit `e3b0c442...` question is closed.** That digest is the sha256 of zero bytes; the four staged `.body` files in `tmp/requests` are empty, so the receipts are honest about empty bodies rather than contradictory. Nothing is claimed to have been retrieved through them.
4. **The fedtext erratum was accepted on the object**, not the checkout: the markdown index is `6,282 B` `79b91fb4...` as a committed object and `6,377 B` `49b8e7af...` on disk, exactly 95 CRLF pairs apart.
5. **The dataset seal is unchanged by any lane.** `datasets/front.v6.seal.json` is `266,086 B` `2f97d4bc...` at HEAD and on the nominal branch alike; the `271,890 B` `41dbd65c...` file in the worktree is the checkout, 5,804 CRLF pairs larger.
6. **The panel legend was landed** in commit `120ebbd6e` on `agent/usd-25f-f8-bodies`: one legend under the four Required-inputs column names defining exactly the three source words and the one engine word, with each meaning drawn from the requirement set's own declared sentences rather than written fresh, and no legend at all when a requirement set declares no meanings. Tests: `required_inputs_source_state.test.js` 9/9, browser `defines its four words` 1/1.

### A.2 Two findings to read before trusting a status word

- **"Accepted and integrated" is nine-tenths stated and wholly unmerged.** The registry at `docs/orchestration/projects.json` marks nine lanes `submission_accepted_evidence_integrated` and one (`usd-25f-dollar`) still `instructions_published_awaiting_worker`. The registry text is what a reader sees; it is not derived from the tree. Since **no branch is merged**, "integrated" is not true at the tree level for any lane, and the dollar row is stale in the other direction: all three of its submissions have replies (acknowledged, accepted, and a superseded changes_requested). Neither inaccuracy was papered over here by editing the registry to match a claim the tree does not support. Two honest repairs exist and both are the owner's to choose: merge the linear chain into `main`, which makes the nine existing words true, or change the word for all ten to `submission_accepted_pending_integration`.
- **Two dollar replies quote bytes that no longer exist as objects.** The `changes_requested` reply on `broad-dollar-identity-and-coverage-20261208` cites a 383,748-byte coverage artefact at `32de2588...`, and the `acknowledged` reply on `broad-dollar-coverage-usability-20261208` cites `7b3e17f6...`. Neither digest exists in this repository's object database, and the current object is `397,836 B` `eb5400b7...`. Both replies are historical verdicts written about versions that the r2 amendment or a rebase replaced, so they are not errors about the present file; but a reader who resolves them today will find nothing, which is worth knowing before anyone quotes them again.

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
| F4 | US 10Y real yield delta | Collecting | 458 `us_10y_real_yield` | Exact inflation-indexed series identity with publication evidence, and coverage to the window end | FRED/ALFRED (S1) and H.15/Treasury direct (S2) | FRED key | identity, coverage | D5 |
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
| F18 | US front-end delta (2Y and 3M) | Source candidate found | 458 `us_2y_yield` | An approved three-month convention: `DGS3MO` constant maturity, `DTB3` discount basis, or the bill file's coupon equivalent | FRED (S3, S2, S1) offers three published bases and the register does not yet say which; nothing failed, the convention is unapproved | FRED key | model, identity | D5 |
| F19 | Relative front-end delta | Access tested, clock unverified | 458 `us_2y_yield` | The German identity and revision check before any relative delta | Bundesbank `BBSIS` `ZAR` (S5) | - | clock | - |
| F20 | Real yield delta (10Y and 5Y) | Collecting | 458 `us_10y_real_yield` | Whether the 5Y leg is used at all, and coverage: 498 stored dates against 521 requested sessions, with 23 weekday closures inheriting the prior print | FRED/ALFRED (S1) and Treasury direct (S2); the 5Y identity is resolved, the disposition is open | FRED key | coverage, model | coordinator (CH-F20 disposition) |
| F21 | Term premium and curve | Access tested, clock unverified | 458 `us_2y_yield` | Ten ACM observations matched to the stored legs by identity, and whether the premium is a component or an input to the slope | NY Fed ACM (S8) answers; the publication clock is unverified | - | clock, model | D5 |
| F22 | Credit spread delta | Access not established | 0 | A named HY OAS series with composition and version, a release age, and a storage clause | FRED `BAMLH0A0HYM2` (S9) returned four zero-byte bodies: a route failure at this host rather than an absent series; no ICE licence | FRED key (for the S9 identifier) | route, rights | D5; F22-ROUTE with Astra |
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

**Combined added monthly total: US$0.00.** Nothing was bought, nothing was trialled, no paid term was accepted and no secret was printed; the four credentials in play were read through `scripts/local-credentials/get-secret.ps1` and appear only as ids. The number moves when, and only when, a vendor quotes a price together with a storage and redistribution clause: the consensus archive (F7, F25), the ICE US Dollar Index cash index (F5, F11, F12, F13), the LBMA/IBA gold benchmark (F6), and the ICE BofA high-yield OAS (F22). Until then the honest total for this book is zero and the honest statement is that four factors are blocked on a licence rather than on a budget.

## D. Decisions the owner and the coordinator owe

Nobody in this chain closes a decision: `owner_decision` stays `null` until the owner writes it, and a rights page read is not a licence. The gates below are the register's own, taken from each factor's `gating` field.

| Decision | Factors it gates | The one question it has to answer |
|---|---|---|
| **D1** | F2, and the FRED component generally | Approve the `DGS2` component to collect the full 521-session window independently of every other source, with raw values held as engine input evidence and not republished. |
| **D2** | F5, F11, F12, F13 | Does this book proceed without the ICE US Dollar Index cash index, and if it does, which substitute is permitted and what may it be called? |
| **D3** | F7, F25 | Licensed consensus archive, or a scheduled-actuals-only definition of surprise? |
| **D4** | F23, F24 | Name a schedule-vintage source, or accept the dated capture as the known-from record? |
| **D5** | F4, F5, F18, F21, F22 | Does the book proceed under the FRED and ICE storage terms, and which three-month bill convention is approved? |
| **D6** | F3, F19 | **Decided 2026-12-07** in favour of Bundesbank `ZAR`; the open residue is F3-CLOCK, which is Astra's, not the owner's. |
| **D7** | F6 | Is OANDA `XAU_USD` the gold instrument, or does the book require an LBMA/IBA benchmark or a specified futures contract? |
| **D8** | F10 | Authorise a licensed official-close route for the equity leg, and say whether that leg is the Nasdaq-100 index or QQQ. |
| **D9** | F8 | Declare the text-scoring rule, with the archive frozen at its recorded scope and date. |
| **D10** | F15, F16 | Select a positioning or flow source for safe-haven demand, or drop the factor. |
| **D11** | F1, F14 | What lookback and cutoff-aggregation rule define the VIX change? |

Two of these carry most of the weight. **D2 and D5 between them gate eight factors** (F4, F5, F11, F12, F13, F18, F21, F22), so a single sentence from the owner on licensing moves more of this book than any further collection would. Three questions are **not the owner's**: F3-CLOCK and F22-ROUTE are with Astra, and F20's 5Y disposition is a coordinator decision.

## E. What this packet does not claim, and what happens next

### E.1 Not claimed

- **No factor is collected, verified, permitted or loaded.** All 25 rows read "Not loaded by the engine". Nine factors hold 0 observations (F7, F8, F9, F16, F17, F22, F23, F24, F25), and where a level is stored it is a substitute at best: `dxy_level` is a broad trade-weighted index and not DXY, `xauusd_spot` is a broker metal quote and not the register's gold instrument.
- **Nothing is merged.** All ten branches are unmerged into `main` at `4a32a3cec6`, and no dataset version packages any sample the ten lanes added. The nine registry rows that say `submission_accepted_evidence_integrated` are registry text, not a tree fact.
- **The withdrawn coverage claim stays withdrawn.** "All 521 sessions read a stale dollar value" was replaced by the measured split of 309 usable and 212 expired inside the four-business-day bound, and it will not be restated in its retired form.
- **A broad trade-weighted index is not DXY**, and no output of this book may relabel it as one.
- **No purchase, trial or paid term**, and no rights page read has been treated as a licence.
- **No calendar vintage exists** for F23 or F24, so no claim of point-in-time event knowledge is made.
- **The abstention gate (F17) is a ledger without a threshold** until the model declares which fields force abstention.
- **Two historical dollar replies cite digests that no longer resolve**; they are not evidence about the current files.

### E.2 Next actions, in the order that unblocks the most

1. **Owner: choose one of the two honest registry repairs** - merge the linear ten-branch chain into `main`, or reword all ten statuses to `submission_accepted_pending_integration`. Until one is done, "accepted and integrated" is a phrase the tree does not support.
2. **Owner: answer D2 and D5.** Eight factors wait on licensing and on the three-month convention, and no amount of further collection substitutes for the answer.
3. **Astra: F3-CLOCK and F22-ROUTE.** One asks whether a T-1 join is availability evidence at the 05:00 cutoff; the other asks for an alternative route to `BAMLH0A0HYM2` or a licensed ICE end-of-day route with its storage clause quoted.
4. **Coordinator: the CH-F20 5Y disposition**, which decides whether the five-year real leg is used at all, and the F5 label decision that follows from D2.
5. **Owner: one quote and one rights sentence** for the consensus archive, which is the only route that would move the added monthly total above US$0.00 and the only one that can unblock F7 and F25 together.
6. **Data-gatherer: import the staged captures as a dataset version** once step 1 makes the samples reachable from `main`, so that "merged" can become "stored" for the artefacts the ten lanes added, which today exist only on unmerged branches.
7. **Then, and only then, the engine load**, which is the first step that would let any of these 25 factors affect a backtest at all.

**One sentence of summary.** Ten lanes produced real, hash-verified evidence that reconciles cleanly against committed objects, and none of it is on `main`, none of it is loaded, and the eight factors gated by D2 and D5 wait on a licence decision rather than on data.
