# 30. The Required-inputs checklist, rebuilt from the artefacts (2026-12-11)

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2.
**Backtest:** `usd-25-factor-research`, asset USD, 521 sessions, 25 factors, 62 requirements.
**Generated:** `node scripts/build_required_inputs_checklist.js` on 2026-12-11; `--check` reproduces this file byte for byte.

Nothing in this note was typed from memory. Each cell is copied from one of four committed files, and the
builder refuses to run if any of them is missing, if the dataset seal no longer reproduces, or if a personal
action cites a file that is not in the checkout:

| Source | sha256 |
| --- | --- |
| `data/usd-layer1-inputs/usd-25f-collection-feed-v1.json` | `1f55625b887876b0442fe50c8f898c753f6e7643824d272f573397a9e933aba1` |
| `datasets/h1.v7.seal.json` | `a6368d3cf5200a799cd5cd9d7b5a7666135b45ab578bb0ce8b65d1b04d864375` |
| `data/usd-layer1-inputs/h1-dataset-v7-readback.json` | `171eb892c5fa178bc2cebd6acb111689e4679247706cb7660286dd80b4334b98` |
| `data/usd-layer1-inputs/astra-response-import-v1.json` | `dcdc7ced217f59dbcdfbf6fdc077787a083508ac833e8d82d22c3d83466fbd73` |

## 1. What this window did, and the four things it did not do

1. **Astra's return was imported as inert data.** Three answers, twelve sources and one proposed adapter field
   list were read against the export and the register: both hashes match, all three asks are the export's, all 25
   indexed factors are the export's, and the return does not claim its own import readiness. The import record is
   `data/usd-layer1-inputs/astra-response-import-v1.json`.
2. **Dataset version 7 was sealed and read back.** 14 factor rows now point at a packaged input; the seal reproduces from the bundles (REPRODUCES).
3. **The two owner-approved proxies were re-read, not re-confirmed.** OD-6 (FTMO `DXY.cash`) and H1-A03 (OANDA
   `XAU/USD`) are quoted from their own files; the return withdraws neither and the import's withdrawal check passed.
4. **Nothing was moved.** No register status, no requirement, no factor readiness, no engine input, no schema field:
   the import records 0 status change(s), and the feed still reports 0 factors ready.

## 2. The table

**Stored** counts observations the feed already records. **Packaged** names the input bundles dataset version 7
seals and the sessions each covers inside the 521-session window - a packaged input is *not* a satisfied factor.
**Engine input** is the feed's own state: an input that is packaged and an input an engine has read are two
different things, and every row reads `not_loaded` today.

| Factor | Source identified | Stored | Packaged (v7) | Engine input | Blocker - owner |
| --- | --- | --- | --- | --- | --- |
| **F1** VIX level and risk regime | evidenced_candidate - Cboe VIXCLS, the official daily close - [partial] | 472 obs of 521 sessions | vix 486/521 | not_loaded (Not loaded by the engine) | Compare ten closes including a holiday and an early close, record when each close became available, and record the Cboe storage and derived-reuse terms; the change lookback stays a model decision. - **data-gatherer, owner** |
| **F2** US 2Y yield delta | evidenced_candidate - the Federal Reserve H.15 and Treasury direct CSVs for the five stored yield keys - [collecting] | 458 obs of 521 sessions | front 486/521 | not_loaded (Not loaded by the engine) | Record the H.15 and ALFRED publication evidence the seam still needs before any other variable of this factor is read as collected. - **data-gatherer** |
| **F3** US-DE 2Y spread delta | evidenced_candidate - Bundesbank BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (the D6 decision) - [access_verified_clock_unverified] | 458 obs of 521 sessions | spread 486/521 | not_loaded (Not loaded by the engine) | Astra answers F3-CLOCK: Does the registered T-1 join count as sufficient availability evidence for the German leg, or must a per-release publication instant be obtained before any observation may be used at the 05:00 London cutoff? The source decision is recorded, so this is no longer a question about which series to collect. The inventory's own recorded action stays beside it: Reconcile the German duplicate dates and placeholder rows without deleting originals, then pair the legs under one session rule before any spread is computed. - **data-gatherer, model** *(Astra F3-CLOCK answered, recorded, 0 changes)* |
| **F4** US 10Y real yield delta | evidenced_candidate - the Federal Reserve H.15 and Treasury direct CSVs for the five stored yield keys - [collecting] | 458 obs of 521 sessions | real 486/521 | not_loaded (Not loaded by the engine) | Confirm the exact inflation-indexed series identity and its publication evidence, then extend coverage to the window end. - **data-gatherer, owner** |
| **F5** DXY / broad dollar delta | evidenced_candidate - the Board's H.10 broad dollar index (DTWEXBGS), the series the contract's F5 declares - explicitly not the ICE DXY cash index - [collecting] | 456 obs of 521 sessions | broad 486/521 | not_loaded (Not loaded by the engine) | The per-session age question is now measured and filed: of 521 scored sessions, 309 carry an H.10 print 2-4 business days old at the 05:00 London cutoff and are usable, and 212 carry one 5-7 business days old and expire by age (ages 2:101, 3:104, 4:104, 5:104, 6:105, 7:3, and no session sits on both sides). What stays open is the label itself: no entitlement to the official ICE DXY cash index is held, no enquiry is authorised, and a broad trade-weighted index is a substitute the register excludes and may not be relabelled as DXY. - **data-gatherer** |
| **F6** Gold delta | evidenced_candidate - OANDA XAU/USD one-hour candle, approved by the owner on 2026-12-10 (amendment H1-A03) - [access_verified_approved_proxy] | 456 obs of 521 sessions | gold 514/521 | not_loaded (Not loaded by the engine) | No collection is outstanding for the window. What remains is packaging and rights: seal the 514-session bundle into a dataset version, and record the broker lane's storage and derived-reuse terms. CH-F6 stays UNRESOLVED in the register, because the owner approved an instrument for this variant and not a change to the requirement. - **data-gatherer, owner** |
| **F7** US economic surprise | evidenced_candidate - the same calendar product read for its consensus, actual and revised fields - [access_verified_calendar_unverified] | 0 obs of 521 sessions | calendar 0/521 | not_loaded (Not loaded by the engine) | Decide between a licensed consensus archive and a scheduled-actuals-only restatement, then register the exact series and their clocks. The restatement is a model change, not completion: an actual series does not record what was known before the release, so F7 stays unmet under its shipped wording, and the dated capture in hand proves schedule knowledge without supplying a consensus. - **owner, model** |
| **F8** Fed bias text | evidenced_candidate - the staged FOMC statement archive with its frozen labeller (f8-fed-bias-labeller-v1) - [partial] | 0 obs of 521 sessions | none - 23 Federal Reserve statements, read read-only; no H1 bundle carries them | not_loaded (Not loaded by the engine) | Coordinator: ratify the labelling assumption or replace it. The wiring question is closed - the factor may be reported and must not be scored until it is ratified - and nothing more is collectable from this source. - **model, owner** |
| **F9** Dollar smile regime | evidenced_candidate - FRED BAMLH0A0HYM2, the ICE BofA US High Yield Index Option-Adjusted Spread - [access_not_established] | 0 obs of 521 sessions | none - derived on read from legs already held; no own series | not_loaded (Not loaded by the engine) | The model must declare which instruments form the smile and in what order; nothing is collected until that membership is written down. - **model** |
| **F10** Equity versus USD | evidenced_candidate - FRED NASDAQ100, retrieved 2026-12-10 - the Nasdaq-100 index, not the Invesco QQQ close the package names - [access_verified_identity_pending] | 458 obs of 521 sessions | qqq 486/521 | not_loaded (Not loaded by the engine) | Owner: approve NAS100 as the labelled equity input for this variant, or name an approved QQQ official-close source; Astra: confirm the QQQ-versus-Nasdaq-100 instrument. Until then the series is retrieved and withheld, and the run's equity input stays the unapproved substitution it is already declared to be. - **owner, astra** *(Astra F10-IDENTITY answered, recorded, 0 changes)* |
| **F11** USD session momentum | evidenced_candidate - FTMO DXY.cash one-hour tape, approved as PROXY_BROKER_DXY on 2026-12-10 (OD-6) - [access_verified_approved_proxy] | 456 obs of 521 sessions | none - the approved FTMO `DXY.cash` tape, which is not an H1 evidence input | not_loaded (Not loaded by the engine) | Coordinator: ratify K. The frozen row fixes no lookback; the unratified v2 draft states one session and five sessions on the EUR/USD H1 boundary close and names a USD/JPY mirror no file defines. Until K is ratified the `usd` family carries only `broad_dollar`. - **model, owner** |
| **F12** USD overnight range position | evidenced_candidate - FTMO DXY.cash cutoff observation (approved 2026-12-10), consumed by the v2 draft's range formula - [access_verified_approved_proxy] | 456 obs of 521 sessions | none - the approved FTMO `DXY.cash` tape, which is not an H1 evidence input | not_loaded (Not loaded by the engine) | Coordinator: ratify the v2 draft's window (the session's own hours, starting at the previous boundary) and RG-3's 0.70/0.30 and 10-pip values, or replace them - and settle the contradiction between RG-3 and the row's own "no band, no threshold" sentence on the record before any morning uses this factor. - **model, owner** |
| **F13** USD session volatility regime | evidenced_candidate - FTMO DXY.cash cutoff observation (approved 2026-12-10), unused while the row stays inactive - [access_verified_approved_proxy] | 456 obs of 521 sessions | none - the approved FTMO `DXY.cash` tape, which is not an H1 evidence input | not_loaded (Not loaded by the engine) | Coordinator: confirm the row stays inactive and ratify or withdraw RG-4's 1.0 gate floor. Nothing else about this factor blocks a call today. - **model** |
| **F14** VIX level and change at the cutoff | evidenced_candidate - Cboe VIXCLS, the official daily close - [partial] | 472 obs of 521 sessions | vix 486/521 | not_loaded (Not loaded by the engine) | Define the lookback and the cutoff-aggregation rule, and produce an availability record before any change is computed from the Cboe close. - **model, data-gatherer** |
| **F15** Risk-on/off cross-asset state | evidenced_candidate - FRED BAMLH0A0HYM2, the ICE BofA US High Yield Index Option-Adjusted Spread - [access_not_established] | 669 obs of 521 sessions | vix 486/521, ice 455/521 | not_loaded (Not loaded by the engine) | Define the state set and its thresholds before the components are stored; a cross-asset state is a model construction, not a series. - **model, owner** |
| **F16** USD safe-haven demand | evidenced_candidate - CFTC Commitments of Traders, USD INDEX - ICE FUTURES U.S. (Legacy Futures Only) - [access_verified_clock_unverified] | 0 obs of 521 sessions | none - CFTC positioning: route tested, contract unnamed, nothing stored | not_loaded (Not loaded by the engine) | Coordinator: name the contract F16 reads - this ICE USDX futures report, another currency futures contract, or an options-skew series - and say whether a weekly Friday print is admissible at a 05:00 London cutoff. Then a storage lane has to be recorded before any import. - **model, data-gatherer** |
| **F17** Data quality gate for abstention | none - an internal quality rule; no external source exists to collect - [internal_rule_no_external_source] | 0 obs of 521 sessions | none - an internal quality rule; no external source exists to collect | not_loaded (Not loaded by the engine) | No collection action: there is no external source to collect. The gate definition - which state abstains and at what criticality - is the model owner's decision and is published beside the factor rather than collected. - **model** |
| **F18** US front-end delta (2Y and 3M) | named_candidate - FRED DTB3 on a discount basis or DGS3MO as a constant maturity - the register's F18 does not yet say which - [source_candidate_found] | 458 obs of 521 sessions | front 486/521 | not_loaded (Not loaded by the engine) | The three-month convention must be approved before any series is renamed, converted or substituted. - **model, owner** |
| **F19** Relative front-end delta | evidenced_candidate - Bundesbank BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (the D6 decision) - [access_verified_clock_unverified] | 458 obs of 521 sessions | spread 486/521 | not_loaded (Not loaded by the engine) | Complete the German identity and revision check before any relative front-end delta is computed. - **data-gatherer** |
| **F20** Real yield delta (10Y and 5Y) | evidenced_candidate - the Federal Reserve H.15 and Treasury direct CSVs for the five stored yield keys - [collecting] | 458 obs of 521 sessions | real 486/521 | not_loaded (Not loaded by the engine) | The five-year series identity is resolved: DFII5 is the Treasury Daily Treasury Par Real Yield Curve Rates column "5 YR", republished by the Board as H.15 RIFLGFCY05_XII_N.B (INSTRUMENT=TCMII, MATURITY=Y5). What stays open is readiness, not identity: the five-year shape is not in the book: CH-F20's disposition is OPEN, so whether the 5Y real yield is used at all is a coordinator decision and not an acquisition default; the contract carries only treasury_real_yield_10y for this factor, so no dataset version packages a 5Y leg; the stored position counts observations, not sessions: 498 stored dates against 521 requested sessions, and the 23 weekday closures inherit the prior print under the registered rule. - **data-gatherer** |
| **F21** Term premium and curve | evidenced_candidate - the NY Fed ACM term-premium series - [access_verified_clock_unverified] | 458 obs of 521 sessions | front 486/521 | not_loaded (Not loaded by the engine) | Read ten ACM observations, match them to the stored legs by identity, and decide whether the premium is a factor component or an input to the slope. - **data-gatherer, model** |
| **F22** Credit spread delta | evidenced_candidate - FRED BAMLH0A0HYM2, the ICE BofA US High Yield Index option-adjusted spread, retrieved 2026-12-10 - [access_verified_storage_withheld] | 0 obs of 521 sessions | ice 455/521 | not_loaded (Not loaded by the engine) | Owner and Astra: obtain ICE Data Indices' written permission for storage and derived reuse of BAMLH0A0HYM2, or name a licensed ICE end-of-day route with its storage clause quoted. Retrieval is no longer the blocker; the right is. - **owner, astra** *(Astra F22-RIGHTS answered, recorded, 0 changes)* |
| **F23** Known releases inside the window | evidenced_candidate - the same calendar product read for its consensus, actual and revised fields - [access_verified_calendar_unverified] | 0 obs of 521 sessions | calendar 0/521 | not_loaded (Not loaded by the engine) | The 2026-12-08 dated capture puts 596 of 605 schedule rows in hand before their own 05:00 London cutoff, and the product carries no vintage field and no reschedule archive, so a schedule change cannot be detected from it; F23 stays unresolved until the owner names a second dated capture or a source that publishes vintages explicitly. - **data-gatherer** |
| **F24** Distance from high-impact events | evidenced_candidate - the same calendar product read for its consensus, actual and revised fields - [access_verified_calendar_unverified] | 0 obs of 521 sessions | calendar 0/521 | not_loaded (Not loaded by the engine) | The dated capture supplies event instants, cutoffs and a per-row verdict, but no known-from record exists for a rescheduled or revised row, so F24 stays unresolved until a schedule vintage exists or the owner accepts the dated capture as the known-from record. - **model, data-gatherer** |
| **F25** Release surprise at first print | evidenced_candidate - the same calendar product read for its consensus, actual and revised fields - [access_verified_calendar_unverified] | 0 obs of 521 sessions | calendar 0/521 | not_loaded (Not loaded by the engine) | Record the first-print rule and a vintage or archive check for each release before any actual is stored as a surprise input. - **data-gatherer, owner** |

## 3. What the owner or the coordinator has to do personally

Each item names the file that says so. The data lane cannot close any of them, and none of them is a purchase
this lane may make.

| # | The action | Whose | Where it is recorded |
| --- | --- | --- | --- |
| PA-1 | Confirm the executable and factor rules for `usd-25-factor-research`. Astra's return leaves `selected_executable` null and says the coordinator must confirm it; until it is confirmed, H1 stays a labelled research run and not this backtest's result. | **coordinator** | `astra-response-import-v1.json#not_applied.selection_action` |
| PA-2 | Decide the equity instrument: approve NAS100 as a labelled input for this variant, or name a QQQ official-close source with a split history as known at the cutoff. Astra answered F10-IDENTITY by refusing the substitution and leaving the choice with the owner. | **owner** | `feed#F10.next_action and astra-response-import-v1.json#answers[ask_id=F10-IDENTITY]` |
| PA-3 | Obtain ICE Data Indices' written permission for storage and derived reuse of `BAMLH0A0HYM2`, or name a licensed end-of-day route with its storage clause quoted. Astra answered F22-RIGHTS; the retrieval succeeded and the right is what is missing. | **owner** | `feed#F22.next_action and astra-response-import-v1.json#answers[ask_id=F22-RIGHTS]` |
| PA-4 | Name an archived pre-cutoff schedule and a consensus-with-as-of-time source for F7, F23, F24 and F25, or accept a scheduled-actuals-only restatement as a model change. Astra answered the calendar entries by pointing at captures already in hand and confirming no vendor purchase is recommended. | **owner** | `feed#F7.next_action, feed#F23.next_action, astra-response-import-v1.json#sources[plan_entry_id=existing_calendar]` |
| PA-5 | Restore a storage-side dataset seal. `datasets/front.v6.seal.json` names `scripts/seal_dataset_version.js`, which is not in this checkout, so version 7 seals the checkout's bytes and says it does not seal storage. | **coordinator** | `h1.v7.seal.json#storage` |
| PA-6 | Import the USD-L1 workflows into n8n Cloud. No cloud credential was used in this session and no workflow was published; the manifest is committed and the import is a UI or token action. | **owner** | `automation/n8n/usd-l1-cloud-workflows.manifest.json` |
| PA-7 | Relay the export and the return by hand. The export's header records `relay: the owner, by hand` and `transport: none in this checkout`, so the round trip is a hand relay and cannot be automated from here. | **owner** | `astra-requirements-export-v1.json#header.relay` |

## 4. Still short of the window, by input

| Input | Sessions packaged | Missing | Recorded reason (where the bundle records one) |
| --- | --- | --- | --- |
| vix | 486 | 35 | vix bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| front | 486 | 35 | front bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| spread | 486 | 35 | spread bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| real | 486 | 35 | real bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| broad | 486 | 35 | broad bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| gold | 514 | 7 | gold bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| calendar | 0 | 521 | no calendar bundle: the dated capture is forward-only, 2026-12-08 to 2027-03-08, so zero rows fall inside the window |
| qqq | 486 | 35 | qqq bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| vix | 486 | 35 | vix bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| vix | 486 | 35 | vix bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| ice | 455 | 66 | ice bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| front | 486 | 35 | front bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| spread | 486 | 35 | spread bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| real | 486 | 35 | real bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| front | 486 | 35 | front bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| ice | 455 | 66 | ice bundle: its own report.excluded_by_reason and the 521-run's recorded count are the reason record, not a claim made here |
| calendar | 0 | 521 | no calendar bundle: the dated capture is forward-only, 2026-12-08 to 2027-03-08, so zero rows fall inside the window |
| calendar | 0 | 521 | no calendar bundle: the dated capture is forward-only, 2026-12-08 to 2027-03-08, so zero rows fall inside the window |
| calendar | 0 | 521 | no calendar bundle: the dated capture is forward-only, 2026-12-08 to 2027-03-08, so zero rows fall inside the window |

## 5. What this note does not claim

- no factor is ready: the collection feed's own summary carries zero ready and zero collected
- no requirement moved: the Astra import records status changes at zero and the feed is unchanged
- no engine input is loaded: every row reads not_loaded, which is the feed's own state
- dataset version 7 packages input bundles, which is not the same as satisfying a factor
- no storage-side seal is claimed: the seal's storage block says it is unavailable here

## 6. How to reproduce every number above

```powershell
node scripts/import_astra_response.js --check                  # the return still answers this export
node scripts/seal_h1_dataset_version.js --check                # dataset version 7 still reproduces from the bundles
node scripts/build_required_inputs_checklist.js --check        # this note is the builder's own output
npm run check:usd-25f-collection-feed                          # the feed is unchanged by this window
```

Where a number here disagrees with an older note, this note wins for the artefacts it names and the older note
keeps its own date.

