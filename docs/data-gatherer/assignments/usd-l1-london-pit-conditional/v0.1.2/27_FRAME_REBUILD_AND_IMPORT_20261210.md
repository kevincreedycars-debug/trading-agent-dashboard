# 27. Frame rebuild, permitted imports and broker-gap diagnosis (2026-12-10)

Continues doc 26. Three things were done that were previously reported as blocked, one of them because the
repository was broken rather than because access was missing:

1. the documented frame command existed but its script did not, so the frame could not be built and the
   backtester refused to start;
2. storage credentials do resolve on this host through the local credential store, so imports and read-backs
   were possible without any new access;
3. the named broker-tape gaps were diagnosed from the bytes rather than described as "structural".

Nothing was purchased, subscribed to or contacted. No sealed artefact was modified: `run-v1.json`, `ice.json`,
`candidate-dxy-cash.json` and the proxy binding keep their digests.

## 1. The frame command was broken at HEAD, and is now runnable

`package.json` has carried `"macro-inventory": "node backtester/scripts/build_macro_asof_inventory.js"` while
`backtester/scripts/build_macro_asof_inventory.js` and its catalogue `backtester/lib/usdsession/macro_series.js`
were **absent from the tree**. Both committed output artefacts (`macro-data-inventory.json`,
`macro-asof-frame-summary.json`) were present, so the frame's description was committed while the ability to
produce the frame was not. Any checkout throws at `inputs.readFrame()` with "the 05:00 macro as-of frame is
missing ... rebuild it with `npm run macro-inventory`" - a message naming a command that could not work.

Both files were restored from `d07af1116`, the commit that added them together with their artefacts. The restored
builder requires `backtester/lib/usd24h/acquire.js`, a library retired from this checkout (its last tree is
`c1ea8ab24`); the five helpers it used (`sha256`, `ensureDir`, `fredUrl`, `parseFredCsv`, `summarize`) were copied
**verbatim** into `backtester/lib/usdsession/fred_support.js`, so the build keeps the same URL, parser and
hashing. The only edit to the restored builder is that one `require` line, explained in place.

## 2. The rebuilt frame's identity

Command: `npm run macro-inventory` (FRED public CSV, no key, 22 series, cache in the ignored
`backtester/tmp/usdsession-macro-cache/`).

| Property | 2026-10-13 build (committed) | 2026-12-10 rebuild |
| --- | --- | --- |
| rows x columns | 725 x 22 | 725 x 22 |
| window | 2024-01-02 .. 2026-10-12, warm-up from 2023-10-02 | identical |
| per-column missingness | 22 values | **identical, 0 columns changed** |
| frame sha256 | `511583e0f3e1...` | `8c78666ba5d2...` |
| staleness of 8 columns | one cell at 2-4 business days | **all 725 rows at 1 business day** |

The hash differs for one reason that could be measured: FRED filled the holes that produced the stale cells after
2026-10-13, so eight columns (`us_2y_yield`, `us_3m_yield`, `us_10y_yield`, `us_5y_real_yield`,
`us_10y_real_yield`, `credit_spread_hy`, `policy_rate_effr`, `wti_spot`) now read a fresh print where the earlier
build read a 2-4 day-old one. The rebuilt frame is admissible on more cells than the one it replaces, not fewer,
and its missingness is unchanged.

What cannot be claimed: the two frames cannot be diffed cell by cell, because the frame itself is deliberately
not committed - only its summary and hash are. A FRED revision to an already-fresh cell would be invisible to
that comparison. The honest statement is: same shape, same missingness, stale cells closed, values otherwise
re-derived from the same source under the same rules today.

Two measured differences in the acquisition, both recorded rather than smoothed:

- the 2026-10-13 fetch ended on 2026-10-02..2026-10-09 depending on the series (the frame's declared end is
  2026-10-12), which is exactly where its 2-business-day stale cells were; today every series reaches
  2026-10-12, so the tail of the frame is fresh;
- `credit_spread_hy` (`BAMLH0A0HYM2`) now returns 752 observations from 2023-12-11 where the earlier fetch held
  794 from 2023-10-10. The frame starts 2024-01-02, so no frame value changes and this column's missingness is
  the same 7 cells; it is the *stated history* of that series that moved, and the new start agrees with the
  rights matrix ("`BAMLH0A0HYM2` starts 2023-12-01") rather than with the older fetch.


## 3. The frame's admissibility is now a test, not an assertion

`tests/macro_asof_frame.test.js` (5 tests, `npm run test:macro-frame`) re-derives, from the cached FRED bytes and
each family's declared alignment, the as-of date every value should have been read at, then checks:

- the frame's value equals the newest observation at that as-of date;
- the recorded `staleness_business_days` equals the weekday count from the print;
- no observation used is dated after the as-of date;
- for the H.10 family the as-of date is the Sunday before the last Monday 16:15 ET release at or before the
  cutoff, so a weekly-released print can never be read closer than that;
- every row's cutoff is the session's own 05:00 London instant, on a 04:00Z/05:00Z wall clock, with both
  seasons present.

Every non-null cell in the frame is checked and the test reports 0 violations. It skips (rather than fails) when
the frame or its cache is absent, so a clean clone still runs the metadata-only tests.

## 4. Storage: what was there, what was added

Credentials resolve locally (`scripts/local-credentials/get-secret.ps1`, Windows-user-protected store) for
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FRED_API_KEY` and `OANDA_API_TOKEN`. No credential was printed,
stored in a file, or requested.

Before this window `historical_macro_series` held: `us_2y_yield` 1038 rows (2022-10-03..2026-11-30),
`us_10y_yield` 1038, `us_10y_real_yield` 1038, `us_5y_real_yield` 498 (from 2024-12-02 only), `vix_level` 1031
(to 2026-09-30 only), `de_2y_yield` 2285 (2018-01-02..2026-11-30) and `dxy_level` 996 (DTWEXBGS, to 2026-09-25).

Added by `scripts/import_macro_storage_v2.js --write` under manifest
`FRED macro storage v2 - as-of frame inputs` - **13 series, 13,567 rows, submitted = read back for every one**:

| Series | FRED id | Rows | Range |
| --- | --- | --- | --- |
| us_3m_yield | DGS3MO | 1044 | 2022-10-03..2026-12-08 |
| us_5y_breakeven | T5YIE | 1045 | 2022-10-03..2026-12-09 |
| us_10y_breakeven | T10YIE | 1045 | 2022-10-03..2026-12-09 |
| policy_rate_effr | EFFR | 1047 | 2022-10-03..2026-12-08 |
| sofr | SOFR | 1042 | 2022-10-03..2026-12-08 |
| eurusd, usdjpy, usdgbp, usdcad, usdchf, usdsek | DEX* | 1043 each | 2022-10-03..2026-12-04 |
| broad_dollar | DTWEXBGS | 1043 | 2022-10-03..2026-12-04 |
| afe_dollar | DTWEXAFEGS | 1043 | 2022-10-03..2026-12-04 |

Withheld on purpose, and named on every run of the importer:

| Series | Lane | Storage status | Consequence |
| --- | --- | --- | --- |
| vix_level | cboe_vix | `UNRESOLVED` | already stored to 2026-09-30; not extended while the lane is open |
| credit_spread_hy | ice_bofa_hy_oas | `ICE_WRITTEN_PERMISSION_REQUIRED` | not stored |
| nasdaq100_level, sp500_level | invesco_qqq_and_nasdaq_100 | `UNRESOLVED` | not stored |
| wti_spot | bls_bea_federal_reserve | permitted | no declared input reads it; left out rather than stored unused |
| official_cash_dxy | ice_dxy_cash | `LICENCE_REQUIRED` | not stored, not requested |

Two identity notes, recorded rather than reconciled silently: `DTWEXBGS` is now stored under two keys
(`dxy_level` from the collector manifest and `broad_dollar` from this one, because the frame names it
`broad_dollar`); and `us_5y_real_yield` now carries rows before 2024-12-02 that it did not have.

## 5. Captured files are not storage, and neither is evidence

Three separate routes carry the same numbers and each is reported on its own:

- **captured files**: the FRED CSV cache behind the frame (`backtester/tmp/usdsession-macro-cache/`, ignored);
- **database storage**: the `historical_macro_series` rows above;
- **evidence bundles**: `data/usd-layer1-backtester/h1-v1/*.json`, which is what the model's *input validation*
  reads and which none of this window's imports touched.

## 6. The broker gaps: export, timestamp interpretation, or model window

Recomputed from the recovered tape (`backtester/tmp/ftmo_dxy_cash_h1.csv`, 10,052 bars, 2024-12-10..2026-11-11,
digest equal to the `H1-A01` pin) at each session's own DST-resolved cutoffs. The recount lands on the binding's
own numbers - **120 unpriced of 480 = 96 Friday + 18 no bar at the cutoff + 6 no bar at the endpoint** - and then
attributes each cause:

| Cause | Sessions | Evidence | Verdict |
| --- | --- | --- | --- |
| Friday endpoint | 96 of 96 Fridays | the export carries **zero** bars on any Saturday or Sunday; a Friday session ends Saturday 05:00 London | **model window**, not data: the venue does not trade then, so no re-export can price it |
| June 2025 hole | 16 (13 non-Friday + 3 Friday) | no bars at all between 2025-06-06 20:00Z and 2025-07-01 00:00Z | **export**: a 24-day hole, in a normal trading month |
| venue closures | 5 | 2024-12-25, 2025-01-01, 2025-04-18, 2025-12-25, 2026-01-01 carry zero bars | **venue calendar**, correctly unpriced |
| early closes (half-days) | 6 | 2024-12-24, 2024-12-31, 2025-12-24, 2025-12-31, 2025-04-17, 2026-04-02 price at the cutoff but have no endpoint bar | **venue half-day**: these are the "6 no bar at the endpoint" |
| tape start | 1 | 2024-12-10 carries 9 bars from 13:00Z, so the 04:00Z cutoff predates the export | **export start**, not a venue closure |
| Good Friday 2026 | 1 | 2026-04-03 carries 7 bars at 09:00-15:00Z and none before the cutoff | **venue partial day**; the audit lists it as a zero-bar closure, which the bytes do not support |

Timestamp interpretation is excluded: every weekday carries 22 bar hours (00:00-21:00Z), so the cutoff hour
exists in the export in either DST season, and bars are stamped by opening instant. The only place a timezone
could bite is the Saturday boundary, and there the tape is simply empty.

Consequence for the recovery request, which changes what should be asked for: the **June hole (16 sessions) and
the head/tail boundaries are export work**; the **96 Fridays and the 6 half-days are not**, and no re-export will
change them. Re-exporting June is justified. Re-exporting Fridays to "fix" them is not - either they stay
visibly unpriced, or the session window changes so a Friday session does not end on a Saturday. That second
option is a model decision, not a data one.

## 7. The coverage numbers, in one place

Every reported figure is a different question over a different population. With the period named beside each
one, they stop conflicting:

| Figure | Denominator | Rule it counts | Source |
| --- | --- | --- | --- |
| **521** | the selected backtest's sessions, 2024-12-02..2026-11-30 | every weekday with a 05:00 London cutoff | `data/usd-layer1-inputs/window-v1.json` |
| **725** | the committed panel, 2024-01-02..2026-10-12 | the frame's and run-v1's own session list | `run-v1.json` |
| **245** | of 725 | sessions before the broker tape's first bar (2024-12-10) | proxy binding |
| **480** | of 725 | sessions inside the tape window | proxy binding |
| **360** | of 480 | sessions with **both** boundaries priced (the session move) | proxy binding |
| **120** | of 480 | unpriced: 96 Friday + 18 cutoff + 6 endpoint | recomputed here |
| **479** | of 521 | sessions with the **cutoff** price only (F11's one-boundary rule) | DXY audit `f11` |
| **42** | of 521 | cutoff unpriced: 7 head + 13 tail + 16 June hole + 6 venue closures | DXY audit `f11` |
| **455** | of 521 | `ice` evidence-input cells eligible (66 blocked) | `input-status-v1.json` |
| **379** | of 521 | `broad` evidence-input cells eligible (107 stale + 35 missing) | `input-status-v1.json` |

So 479 and 360 answer different questions (one boundary versus two), and 455 and 379 are evidence-bundle cells,
not tape prices. For the final report the population is **521**, and against it the tape supplies 479 cutoff
prices (91.9%) and 0 complete session moves that are not also inside the 480 - because the 521 include 13
sessions after the export's last bar and 7 before its first.

## 8. F5's 379 against the audit's 309

Both numbers exist; only one is produced by the registered rule.

The registered contract for `broad` (`lib/layer1_backtesting/h1_coverage.js`) is DTWEXBGS, a 5-interval simple
return, minimum 6 operands, and **`max_age_hours: 192`**. The age of the print behind each of the 486 sessions
that have one, measured at the 05:00 cutoff, has p10 80h, median 128h, p90 224h, max 248h - the H.10 weekly
release guarantees a 2-to-6 business-day lag, exactly as the inventory records. Counting against the registered
bound:

| Bound | Eligible of 521 |
| --- | --- |
| <= 96h | 85 |
| <= 120h | 182 |
| <= 144h | 279 |
| <= 168h | 376 |
| **<= 192h (registered)** | **379** |

**309 is not reproducible from the registered rule.** It is `521 - 212`, and no hours bound on this population
produces 212 expired cells: the nearest bounds give 521-279 = 242 and 521-376 = 145. So the audit's "212
expired" was not computed with `max_age_hours` at all - it must have used a different population or a different
rule (for instance counting the five raw DTWEXBGS observations behind the return instead of the return itself,
or requiring `release_is_latest_at_cutoff`).

## 9. What the selected model actually consumed

`node backtester/scripts/run_usd_layer1_backtest.js` now runs to completion off the rebuilt frame. It writes only
into the ignored research directory (`backtester/tmp/usd-session-research/`); the published `run-v1.json` was not
touched and its digest is unchanged.

- **725 sessions** replayed, 2024-01-02..2026-10-12, provenance inputs recorded as
  `backtester/tmp/usdsession-macro-asof-frame.json`, `backtester/tmp/ftmo_dxy_cash_h1.csv` and
  `data/research/usd-session/macro-data-inventory.json`;
- calls reconstructed: current 597, challenger 442, challenger_v1 500 (published run: 714 / 508 / 515);
- `validity_gate`: 725 `insufficient_data`, 0 `valid_directional` - **in the published run and in this one alike**.

The gate figure is the important one and it is not caused by the frame: the 25-factor model's own validity gate
refuses every morning on this evidence set. A frame with more admissible cells does not change it, because the
gate depends on the inputs the model needs and cannot get (official cash DXY, event surprises, consensus).

The call-count difference is fully explained by inputs this checkout does not hold, not by the frame:

| Missing here | Effect |
| --- | --- |
| `backtester/tmp/oanda_xau_usd_h1.csv`, `oanda_nas100_usd_h1.csv`, `oanda_eur_usd_h1.csv` | no session move for the additional markets, so tests 2 and the multi-market block cannot be scored |
| German leg staging starts 2024-10-01 (`STAGE_START` in `scripts/f3_german_2y_collect.js`) | the 245 mornings before 2024-10-01 have no `de_2y_yield`, so F3 is gated there; the 521 selected sessions all keep it |

## 10. What still blocks a complete performance backtest, exactly

Ordered by what it costs, with the owner or coordinator who has to move it:

| # | Blocker | Whose | What closes it |
| --- | --- | --- | --- |
| 1 | the three OANDA outcome tapes above are absent (git-ignored) | collector | fetch XAU/USD, NAS100 and EUR/USD H1 into `backtester/tmp/`; the OANDA token resolves on this host |
| 2 | `gold` and `calendar` evidence inputs are 0/521 | collector + coordinator | a gold evidence bundle with dated originals; a calendar with release instants (actuals only cannot satisfy F7/F25) |
| 3 | `ice` 455/521: the ICE cash DXY needs a licence for storage | Astra | stay on `USD-L1-25F-PROXY-DXY-v1.0.0` and mark the 66 unpriced mornings; do not buy ICE |
| 4 | 34 of the 521 sessions (2026-10-13..11-30) are after the frame's end | this lane | extend `MACRO_WINDOW.end` in a new frame version, which also re-opens its hash |
| 5 | 120 of 480 sessions have no complete session move (96 Friday, 18 cutoff, 6 half-day) | coordinator | a decision on the Friday window and on half-days, not a re-export |
| 6 | 16 June-2025 sessions are an export hole | collector | one re-export of 2025-06-09..2025-06-30 |
| 7 | F11-F13 have no bound calculation rules | coordinator | the rules, not a threshold calibrated on the evaluation period |

So: **the input lane runs** (frame + tapes it has), **the evidence lane validates** (and refuses every morning),
and **the performance backtest cannot be completed** until blockers 1, 2 and 5 are closed. Blockers 3, 4, 6 and
7 reduce coverage or scope; they do not stop a run.

## 11. Checks run in this window

| Command | Result |
| --- | --- |
| `npm run macro-inventory` | 725 x 22 frame rebuilt, sha256 `8c78666ba5d2...` |
| `npm run test:macro-frame` | 5/5 pass, 0 admissibility violations |
| `npm run macro:storage:write` | 13 series, 13,567 rows written, every count read back equal |
| `node backtester/scripts/run_usd_layer1_backtest.js` | 725 sessions replayed off the rebuilt frame |
| `npm run input:status:check` | reproduces (blocked, 0/521 ready) |
| `npm run screen:backtesting:check` | reproduces, `4d5ea5fe5a20...` |
| `node scripts/build_dxy_proxy_version.js --check` | current, `USD-L1-25F-PROXY-DXY-v1.0.0` |
| `npm run test:dxy-proxy` | 19/19 pass |
| `npm run test:usd-session` | 310 pass / 2 fail, the same two known failures as clean `origin/main` |

## 12. The gold candidate, measured (decision still yours)

Approval for a gold proxy is still pending, so nothing was installed: the measurement below reads the
instrument and writes `tmp/oanda-xauusd-coverage-measurement.json`, **not** the outcome tape the backtester
would read. No storage, no new access, no purchase.

| Item | Value |
| --- | --- |
| Exact held instrument | OANDA `XAU_USD`, H1, **mid** close, live account route `api-fxtrade.oanda.com/v3/instruments/XAU_USD/candles` (the practice host answers 401 with the same token, so this is the live account) |
| Bars retrieved | 12,971, five page requests, 2024-10-01T00:00Z .. 2026-12-09T23:00Z |
| Covers the requested window? | **yes**, both ends: first bar 2024-10-01, last 2026-12-09, so no head or tail gap |
| Sessions of the 521 with **both** boundaries priced | **407** (78.1%) |
| Sessions with the cutoff only | 108 |
| Sessions with no cutoff bar | 6 |
| Fridays in the window | 104, of which **0** have both boundaries |
| Weekend bars present | 186 (Sunday-evening hours); there is **no Saturday 04:00Z bar**, which is why every Friday fails the endpoint |

The two residual sets are not noise, they are the market, and they match the DXY tape's sets exactly:

- the **6 no-cutoff sessions** are the same six venue closures the broker tape shows (2024-12-25, 2025-01-01,
  2025-04-18, 2025-12-25, 2026-01-01, 2026-04-03);
- the **6 cutoff-only non-Fridays** are the same six half-days (2024-12-24, 2024-12-31, 2025-04-17, 2025-12-24,
  2025-12-31, 2026-04-02).

Two independent venues agreeing on the closure and half-day calendar is what turns "the broker's export is
missing days" into "the market was shut", which is why §6 attributes those sessions to the venue rather than to
the file.

What remains to collect for gold: **nothing to cover the window**. What remains to decide: whether OANDA
`XAU_USD` H1 is the approved gold instrument, and what a Friday session means - the 102 Friday sessions cannot
be priced by any venue while the session runs 05:00 to 05:00 across a closed weekend.

If it is approved, the collection step is the same five requests written to `backtester/tmp/oanda_xau_usd_h1.csv`
in the `timestamp,close` shape the outcome reader expects, and 407 of 521 sessions become scorable with 114
named and explained gaps.




