# Decision pack: the 23-row table, the remaining model choices, the package reconciliation

2026-12-05 · research only · nothing here is ratified by being written down · no headline accuracy figure

## What the owner's answers changed

| Decision | What was done |
| --- | --- |
| D-1 | The 25-factor book is taken as the candidate implementation. The nine-input H1 contract no longer defines its scope; every factor and input is carried in `config/usd_l1_factor_rulebook_v2_draft.json`, marked unapproved |
| D-2 | The 23-row table exists three times: machine-readable at `data/usd-layer1-inputs/units-and-operands-v2-review.json`, rendered at `docs/research/usd-session/v2/UNITS_AND_OPERANDS_REVIEW_20261205.md`, and carried into the draft v2 rulebook. It is `FOR_REVIEW_NOT_RATIFIED` |
| D-3 | The four authorised calendar sources were probed. All answer; none supplies a pre-cutoff vintage, so no release row is staged (`data/usd-layer1-backtester/release-calendar-collection-v1.json`) |
| D-4 / D-5 | XAU/USD is carried as an explicitly labelled proposed F6 proxy; ICE DXY is named as the intended scoring reference with the proxy kept under a different label (`data/usd-layer1-inputs/gold-and-scoring-reference-v1.json`) |
| D-10 | The three outcome tapes were fetched for the 35 sessions after run-v1's last outcome, with both session boundaries checked (`data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json`) |
| D-11 | The independent-review blocker stays. Nothing here is an accuracy claim |

### Identity correction, 2026-12-05 — it supersedes D-1's identity claim

The owner's clarification of 2026-12-05 corrects which model D-1 named. The target is the adjudication's candidate
**`USD-L1-LONDON-PIT-CONDITIONAL`** (specification 0.1.0) with **`usd-layer1-challenger-v1`** as its executable
research vehicle, frozen 2026-11-10 — not the twenty-five-factor book. The book and its 23-input table are **separate
work**: they are not to be ratified or implemented as this challenger merely because they already carry voting rules,
and the D-1 row above records what was written on 2026-12-05 rather than a ratification.

The answer to the question this pack was built around is in
`docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md` and
`data/usd-layer1-inputs/target-model-identity-v1.json`: **the target has no complete executable rules.** Its own
register names what is missing — `X-06` (frozen centring/scaling constants, coefficients, `THETA_DOWN/THETA_UP`, the
gate artefact, fallback priority, model hashes), `X-07` (sample split, holdout, exposure registry, warm-up), `X-11`
(`DELTA_MIN`, equivalence margin, coverage floor, calibration criterion) and `TGT-03` (`EPS_LABEL`) — all
`UNRESOLVED`. `usd-layer1-challenger-v1` runs on nine mechanisms, but on challenger v0's inherited thresholds, so it is
a labelled research proxy and not the candidate's rule.

D-2 keeps its question and changes its role: the 23-row table stays `FOR_REVIEW_NOT_RATIFIED` as separate work, and
ratifying it does not give the target a rule. D-11 was already instructed — independent review before headline accuracy
publication — and is a standing constraint, not a permission request. The DGS2 collection authorisation is bound to the
candidate and `CH-F2`: it does not transfer to either older book, and no data is collected again.

## The 23 inputs, with units and operand depths (D-2, for ratification)

| # | Input | Unit | Operand depth | Calculation | Required history | Timing category | Research reference (rulebook rows) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | vix_level | index points | 1 observations | read directly, no transform | fred_daily, max 4bd | declared_only | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile, risk.risk-on-off-cross-asset-state |
| 2 | vix_d5_chg | index points | 6 observations | last value minus the value five observations earlier | fred_daily, max 4bd | declared_only | live.f1-vix-level, risk.vix-level-and-change-at-cutoff, live.f9-dollar-smile |
| 3 | us_2y_yield | percent | 1 observations | read directly, no transform | fred_daily, max 4bd | declared_only | live.f2-us-2y-delta, live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| 4 | us_2y_d5_bps | basis points | 6 observations | (last minus five back) times 100 | fred_daily, max 4bd | declared_only | live.f2-us-2y-delta, rates.us-front-end-delta |
| 5 | us_10y_real_yield | percent | 1 observations | read directly, no transform | fred_daily, max 4bd | declared_only | live.f4-real-yield-delta |
| 6 | us_10y_real_d5_bps | basis points | 6 observations | (last minus five back) times 100 | fred_daily, max 4bd | declared_only | live.f4-real-yield-delta, rates.real-yield-delta |
| 7 | broad_dollar_d1_pct | percent | 2 observations | one-observation percentage change | fred_daily, max 4bd | verified | live.f5-dxy-delta |
| 13 | gold_d5_pct | percent | 6 observations | five-observation percentage change of the cached close | intraday_bar, max 1bd | declared_only | live.f6-gold-delta, risk.risk-on-off-cross-asset-state |
| 14 | nasdaq100_price | index points | 1 observations | read directly, no transform | intraday_bar, max 1bd | declared_only | live.f10-equity-versus-usd |
| 15 | nasdaq100_d5_pct | percent | 6 observations | five-observation percentage change of the cached close | intraday_bar, max 1bd | declared_only | live.f10-equity-versus-usd, risk.risk-on-off-cross-asset-state |
| 16 | usdjpy_d1_pct | percent | 2 observations | one-observation percentage change | fred_daily, max 4bd | verified | risk.usd-safe-haven-demand |
| 17 | usdchf_d1_pct | percent | 2 observations | one-observation percentage change | fred_daily, max 4bd | verified | risk.usd-safe-haven-demand |
| 18 | fx_eurusd_momentum_1s_pct | percent | 1 sessions | one-session percentage change of the EUR/USD H1 close | intraday_bar, max 1bd | not measured | fx.usd-session-momentum |
| 19 | fx_eurusd_momentum_5s_pct | percent | 5 sessions | five-session percentage change of the EUR/USD H1 close | intraday_bar, max 1bd | not measured | fx.usd-session-momentum |
| 20 | fx_overnight_range_position | dimensionless | 1 sessions | (close minus low) divided by (high minus low), requiring a positive span | intraday_bar, max 1bd | not measured | fx.usd-overnight-range-position |
| 21 | fx_overnight_range_pips | pips | 1 sessions | high minus low of the same window | intraday_bar, max 1bd | not measured | fx.usd-overnight-range-position |
| 22 | fx_eurusd_volatility_120h_pct | percent | 120 observations | realised volatility of hourly log returns over 120 observations, unannualised | intraday_bar, max 1bd | not measured | fx.usd-session-volatility-regime |
| 23 | fx_eurusd_volatility_ratio_60s | dimensionless ratio | 60 observations | short-window realised volatility divided by a longer window of the same returns | intraday_bar, max 1bd | not measured | fx.usd-session-volatility-regime, data.quality-gate-for-abstention |

**Reading the timing column.** `verified` means the publication instant itself is verified for that source in the
retrieval artefact. `declared_only` means only a declared lag places the value before the cutoff: usable for
reconstruction, and never describable as verified. `not measured` means the retrieval artefact does not measure that
key at all — 6 of the 23 inputs are in that state, and they are the six EUR/USD session features. Counts: 4
verified, 13 declared-only, 6 not measured out of 23; 7 distinct units.

**What ratification of this table would do.** It closes contract U10 and gate M2, and it lets the checker reject a
wrong-instrument or short-lookback record. It does not approve a single sign, weight, band or threshold.

## The remaining model choices (D-6 to D-9), answered 2026-12-05

The owner's directions of 2026-12-05 took the recommendation on each of these four. Nothing in the checkout had to
move to adopt them - the recommendations described what the draft already does - so what changed is the label and the
baseline, not a number. The draft rulebook stays `DRAFT_UNAPPROVED_NOT_FROZEN`; adopting a recommendation is not
ratifying a model, and D-2 below is still the ratification that has not happened.

| Id | Choice | Owner direction, 2026-12-05 | What it changes here | What it does not close |
| --- | --- | --- | --- | --- |
| D-6 | Does the rates family gain a 3M bill leg, making `rates.us-front-end-delta` distinct from F2? | **No for version 2.** Keep the row counted elsewhere and register the bill residual as a variant only | The rates family keeps three signals and one unit of say; no `DGS3MO` row is added and no collection is asked for | The bill question stays measurable as a variant; it is not answered by being deferred |
| D-7 | Do the inherited thresholds (TH-1, TH-2, TH-3, TH-5) stay while T1–T3 ablations run? | **Yes.** Keep them exactly as inherited and labelled, and run the ablations on the same mornings | Every inherited number stays visibly inherited, so a result can be attributed to a change | It does not freeze the thresholds, and it is not a baseline result |
| D-8 | Is a missing factor an abstention, an absence, or a neutral vote? | **An absence with its reason**, counted in the family mean only if that family still has a usable signal; an integrity abstention when the six-signal or four-family floor is missed. Never a neutral vote | No-call counts and coverage denominators are reported beside every accuracy figure | It does not license filling a missing factor with zero, and it does not turn an abstention into a calm morning |
| D-9 | Is the conviction band published as an agreement count, with no confidence number? | **Yes.** Publish direction, band, agreement, participation and the list of absent factors; confidence stays `null` with reason `NOT_CALIBRATED` | No probability or edge can be read off the band | It does not calibrate anything, and it does not create a confidence figure to publish |

Two of the four (D-7, D-9) were reporting-and-baseline choices that can be reversed cheaply; D-6 changes the vote
geometry and D-8 changes the no-call arithmetic, so applying either differently later would need a new rulebook
version and a fresh comparison rather than an edit in place.

**Still open after these four:** D-2 (ratification of the 23-row units table — separate work after the identity
correction above, since ratifying it does not give the target a rule), D-11 (the independent-review blocker that keeps
every accuracy statement out of reach, already instructed), and the source decisions in
`09_COLLECTION_EXPANSION_DECISIONS.md` (D2–D4, D7–D10 there: ICE, consensus, calendar vintages, gold, QQQ, FOMC
text, positioning) which are a different numbering and a different question - access and cost, not model geometry.

## The package mismatch, reconciled (item 8)

Read-only, 2026-12-05T16:35:06.986Z, no write to storage:

| Record | Identity of the six v3 packages | Agrees with storage |
| --- | --- | --- |
| Storage `data_gatherer_current_session_packages` | `96a35cb2…`, `08193fab…`, `09036924…`, `d85fba9d…`, `5145c62c…`, `61a25084…`, one `created_at` 2026-12-03T06:52:28.693128Z | — |
| Controller / engine-facing `front.v3.json` | the same six ids and digests | **6 of 6** |
| Execution manifest `runtime_evidence.manifest.packages.rows` | `831060ae…`, `9211aee8…`, `ad41aee9…`, `c9d439c2…`, `f89d7b64…`, `d44ae9ff…` | **0 of 6** |
| Published status `gatherer-status-v2.json#coverage` | the manifest's six ids | **0 of 6** |

Verdict: **the export does not disagree with storage; the run record does.** The earlier sealed-identity fix
(`317b3e70`, `a2fac051`) is not on this branch and not on `origin/main` — only on `agent/gatherer-input-path-v3` —
and it sealed v3 to the *run's own* package rows, which storage has never held. So this checkout is current and the
fix is incomplete and off-branch. Details, digest by digest: `PACKAGE_IDENTITY_RECONCILIATION_20261205.md`.

**`records_with_a_value: 0` (item 9).** It counts derived transform outputs, not stored data and not redaction: the
level is present on 6 of 6 records (`stored_level.value: 4.63` on 2026-11-23, `value_present: true`), while the
declared "5 completed observation intervals, bp" transform is null on 6 of 6 because each session holds 2–5
observations of the 6 it needs. Nothing was withheld and nothing is missing privately.

**Declared versus verified timing (item 10).** `2,070` verified and `4,154` declared-only belong to the nine
declared H1 inputs, not to this 23-input book, and no artefact calls the declared ones verified. The 23-row table
carries the category per input; the gatherer's own rows are a third category — `clock_verified: false` with an
ALFRED first-vintage *bound*. The state name `historical_availability_supported` says "supported", not "verified",
and is left as it is.

## Next collection milestone

1. **Outcome scoring on the fetched tapes (D-10 closure).** 35 sessions, 2026-10-13..2026-11-30, now priced at both
   05:00 London boundaries: `--from` continues from the tape's last candle (`2026-10-13T23:00Z`) and `--to` is
   `2026-12-01T05:00Z`, the last session's own end boundary, so the 2026-10-13 session's endpoint is inside the
   fetch. 35 of 35 start boundaries carry a candle; 27 of 35 end boundaries do, and the other eight are the seven
   Friday-into-Saturday closes plus the final session's closing hour — an absent print, not a missing fetch. The
   requested window stays 2024-12-01..2026-11-30 and no session is dropped.
2. **Release-calendar vintage archive (D-3 closure).** Archived copies of the four authorised schedule pages, each
   captured before the session whose knowledge it reconstructs, including a second copy wherever a date moved.
3. **Status re-publication (package fix).** Re-publish `gatherer-status-v2.json` from a storage read so one dataset
   version names the six packages storage holds, then merge the seal fix forward pointed at the storage set.

## What is local and what is published

- **Local, not published:** the outcome candles (licensed quote history in the gitignored `backtester/tmp` cache;
  only the provenance record is committed), and the draft v2 rulebook, which no engine or shadow run reads.
- **Published in this repository, unratified:** the 23-row review table, the draft rulebook, the gold/scoring
  reference, the release-calendar collection record, the two reconciliation notes and this pack.
- **Untouched:** the published Required-inputs table, `config/usd_l1_factor_rulebook_v1.json`,
  `config/usd_l1_decision_rules_v1.json`, `event-calendar-v1.json`, the gatherer status, the assignment record and
  storage.

| 8 | broad_dollar_d5_pct | percent | 6 observations | five-observation percentage change | fred_daily, max 4bd | verified | live.f5-dxy-delta |
| 9 | de_2y_yield | percent | 1 observations | read directly, no transform | bundesbank_daily, max 5bd | declared_only | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| 10 | us_de_2y_spread_d5_bps | basis points | 6 observations | five-observation change of (DGS2 minus BBSIS 2Y), times 100 | derived_spread, max 5bd | declared_only | live.f3-us-de-2y-spread-delta, rates.relative-front-end-delta |
| 11 | gold_price | USD per ounce | 1 observations | read directly, no transform | intraday_bar, max 1bd | declared_only | live.f6-gold-delta |
| 12 | gold_d1_pct | percent | 2 observations | one-observation percentage change of the cached close | intraday_bar, max 1bd | declared_only | risk.usd-safe-haven-demand |
