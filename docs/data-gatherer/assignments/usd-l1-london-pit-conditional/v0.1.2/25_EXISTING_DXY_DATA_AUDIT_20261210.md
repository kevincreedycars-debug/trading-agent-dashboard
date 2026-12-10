# Existing DXY data audit — what is held, what it is, and what F5 and F11–F13 can read from it

Written 2026-12-10 by the data-gatherer lane (`usd-25f-dollar`), on the owner's instruction to audit the
dollar-index data already held **before** any provider search or signup. No request was made, no trial
opened, no subscription added, no storage read or write performed, and no secret printed. Every figure
below is a measurement of a file already on this machine or a field already committed to this repository.

Machine-readable companion: `acquisition/samples/dxy-existing-data-audit-20261210.json`.
Measurement script (scratch, not a deliverable): `tmp/audit-dxy-existing.js`.

## 1. Bottom line

1. **There is exactly one raw dollar-index price file in this project, and it is not ICE.** It is an
   FTMO `DXY.cash` spot CFD, hourly, 2024-12-10T13:00Z → 2026-11-11T20:00Z, 10,052 bars, digest
   `c68757cb…` — identical to the digest pinned inside the committed bundle. No ICE cash index value is
   held anywhere in the repository or its cache.
2. **The file named `ice.json` is not an ICE dataset.** `ice` is the *input-lane key*. Its own bytes say
   `provider: FTMO Global Markets Ltd`, `instrument: DXY.cash (spot CFD)`, `kind: broker_cfd`,
   `is_official_cash_dxy: false`. A filename is not provenance.
3. **F5 is already satisfied by the right instrument** (DTWEXBGS, the Fed broad index the contract names),
   and its only gap is a **tail that is already captured but not imported or built**: storage stops at
   2026-09-25 and the H1 bundle stops at 2026-10-12, while the accepted H.10 capture runs to 2026-11-30.
4. **F11–F13 are buildable now, from data already held**, on the register's own DXY wording — 479 of 521
   sessions price both endpoints, 479 have a non-flat overnight range, 508 have 120 trailing bars and 448
   carry the 60-session volatility ratio. What they lack is not data but a decision (may a broker CFD stand
   as the DXY source?) plus a 42-session endpoint gap whose exact dates are listed in §7.
5. **Nothing needs buying.** Every gap below closes by importing what is already captured, by re-exporting
   the same broker account, or by an owner decision. The ICE entitlement (D2) stays open and blocked.

## 2. What exists

| # | Artefact | Provider / instrument | Coverage | Frequency | Timestamps | Recorded usage rights |
|---|---|---|---|---|---|---|
| 1 | `backtester/tmp/ftmo_dxy_cash_h1.csv` (git-ignored, outside this repo) | FTMO Global Markets Ltd, server `FTMO-Server`; **DXY.cash spot CFD**, 3 digits, index points | 2024-12-10T13:00Z → 2026-11-11T20:00Z; 10,052 bars | one-hour bars, 21 per normal day | bar **open**-labelled UTC, converted from server time (UTC+2/+3 by US DST), verified at four seasonal anchors (abs r ≈ 0.97, shifts 2/3 h as expected); no receipt, `received_at_utc` null | **none recorded** — no broker lane exists in `rights-lane-matrix.json` |
| 2 | `data/usd-layer1-backtester/h1-v1/ice.json` | same, derived | 455 records, 2024-12-12..2026-10-12 (run-v1's 725 sessions) | one return per session, 05:00→05:00 | `observed_at_utc = published_at_utc` = the cutoff; `received_at_utc` null everywhere | inherits 1 |
| 3 | `data/usd-layer1-backtester/h1-v1/candidate-dxy-cash.json` | same, derived | 480 sessions, 2024-12-10..2026-10-12 | per session | admissible read = close of the bar **ending** at the cutoff; run-v1's read = close of the bar **opening** at it, kept only to reproduce run-v1 | inherits 1 |
| 4 | `data/usd-layer1-backtester/h1-v1/broad.json` | **Federal Reserve Board H.10, DTWEXBGS**, JAN06 = 100 | 725 records, 2024-01-02..2026-10-12, from 734 observations 2023-12-04 onwards | one value per Board business day, published weekly | observed 12:00 America/New_York; published the stated Monday 16:15 ET release, reconstructed per row with the margin to the 05:00 London cutoff (7.75–175.75 h); 0 receipts | **PUBLIC_GOVERNMENT_DATA** with attribution and no endorsement |
| 5 | stored `dxy_level` (`historical_macro_series`) | DTWEXBGS per the register's own linked-series record | 996 rows, 2022-10-03..2026-09-25, 456 inside the window | business day | latest-vintage values; `clock_verified` false on every stored session | PUBLIC_GOVERNMENT_DATA |
| 6 | `acquisition/samples/dxy-broker-local-sample.json` | sample of 2 | 5 records with both operands + exclusion histogram | per session | records the clock basis and `received_at_utc: null` | inherits 1; states no right |
| 7 | `ice-official-page-evidence.json`, `ice-index-catalogue-dxy-row.json`, `ice-dxy-acquisition-options.json`, `rights-lane-matrix.json` | **ICE Data Indices, LLC** (paper only) | **no values held** | n/a | n/a | retrieval LICENCE_REQUIRED · storage LICENCE_REQUIRED · raw redistribution WRITTEN_CONSENT_REQUIRED · derived results WRITTEN_CONSENT_REQUIRED |

Nothing else in the tree is a dollar-index *price* file. The other H1 caches (`eurusd`, `gold`, `nasdaq100`,
`vix`, front-end) are different instruments, and the `oanda_*_h1.csv` tapes are absent from this checkout.

## 3. What the raw capture actually contains

Measured today, not quoted from a summary:

- **Integrity.** 770,380 bytes, sha256 `c68757cbbfb202c35cc477e71a22cb7649b54758321cd9aa138e4231bde40d5f`,
  10,052 bars. That is **exactly** the digest and count pinned in `ice.json`, so the derived bundles and the
  raw capture agree today.
- **Header.** `timestamp,server_timestamp,open,high,low,close,volume` — the bar's open instant, its server
  stamp, and OHLCV. Open-labelled: a bar stamped `05:00` covers 05:00–06:00, so the admissible 05:00 read is
  the close of the bar stamped `04:00`. This is proved on the tape (same-hour log-returns against the
  open-labelled OANDA EUR/USD correlate at r ≈ −0.97; every other shift sits at |r| < 0.02).
- **A 21-hour trading day.** 470 days carry 21 bars; the hours 21:00, 22:00 and 23:00 UTC are absent every
  day (the venue's daily break). A handful of days carry 7–20 bars around holidays and DST edges.
- **A real hole.** 2025-06-09 → 2025-06-30, **16 consecutive weekdays, zero bars**, with bars either side.
  This is an export hole, not a venue closure, and it is the largest single defect in the capture.
- **Venue closures.** 2024-12-25, 2025-01-01, 2025-04-18, 2025-12-25, 2026-01-01, 2026-04-03: zero bars
  because the market was shut. No instrument can supply those.
- **No receipt.** A retrospective export on 2026-11-11T20:50:59Z is not a publication receipt, so
  `received_at_utc` is null by construction and no record may claim a vintage.
- **Not committed.** `backtester/tmp/` is git-ignored, so the tape is in no repository. If this machine's
  cache is lost, only the 455 derived 05:00 records inside `ice.json` survive and **no intraday read
  survives at all**. That is a retention risk, not a licensing one.

## 4. F5 — the broad dollar delta

**What F5 declares.** `DTWEXBGS level` and `prior observations`; the contract's lane is `broad`, series
`h10_broad_dollar`, and the frozen rulebook's `frozen_choice` says in terms that *FRED DTWEXBGS stands in
for ICE DXY as a declared proxy*. So F5's instrument is the Fed broad index, not ICE and not the CFD.

**Verdict: compatible — reuse, no new source.** Three artefacts carry it: `broad.json` (725 records,
486 of the 521 window sessions), the stored `dxy_level` (456 in-window rows) and the accepted H.10 capture
behind `broad-dollar-coverage-20261208.json` (522 valued rows to 2026-11-30).

**The stored series reconciles exactly.** 475 weekdays from 2024-12-02 to 2026-09-25, minus 19 Board
closure days, is **456** — the register's own `inside_window` count. Nothing is missing before 2026-09-25.

**The exact gap is the tail, and it is already captured:**

| Gap | Sessions | What is actually missing |
|---|---|---|
| storage tail 2026-09-28..2026-11-30 | 46 sessions = 43 published weekdays + 3 Board closures (2026-10-12, 2026-11-11, 2026-11-26) | an import of 43 values that the accepted capture already holds |
| H1 bundle tail 2026-10-13..2026-11-30 | 35 sessions | `broad.json` was built on run-v1's population, which ends 2026-10-12 |

**Missing field.** No row carries a receipt or a verified posting instant: `broad.json` reconstructs the
Monday 16:15 ET release from the stated cadence and writes `received_at_utc: null`, and every stored session
carries `clock_verified: false`. That is a clock gap, not a value gap, and it is already named in doc 23.

**Not compatible here:** the FTMO tape. Different basket, different base, different clock, one broker's
quote. Neither the level nor the return may be carried across, and no broad-index value may be relabelled
DXY (doc 23 §4).

## 5. F11 — USD session momentum

**What F11 declares.** The feed's `required_input` is `DXY observations at trailing endpoints`. The frozen
contract (`fx.usd-session-momentum`) books `fx_eurusd_momentum_1s_pct` and `…_5s_pct`, names
`series: [eurusd_h1_tape]` and sets `h1_input: "ice"`. Those two layers disagree about the instrument, and
the disagreement is not resolved here — it is raised as **DXY-1**.

**Verdict: compatible with the broker CFD as the same source — reuse, with a label decision.** The tape is
one instrument from one source with both endpoints observable, which is exactly what "same-source DXY
observations" asks for. The stored `dxy_level` is not: the register's own note says momentum needs
same-source DXY observations, "not a broad index".

| Measure | Value |
|---|---|
| sessions in the window | 521 |
| sessions priced at the admissible 05:00 read | **479** |
| one-session change available | **471**, from 2024-12-12 |
| five-session change available | **465**, from 2024-12-18 |
| gaps between consecutive priced sessions | 24 h: 377 · 71 h: 2 · 72 h: 90 (weekends) · 73 h: 2 |

**Reuse rule.** Read the close of the bar that *ends* at the cutoff. `dxy_series.buildSessionPrices` reads
`priceAtHour(cutoff)` — the bar that *opens* at the cutoff — and the v0.1.1 candidate measured that read as
carrying a one-hour lookahead (823 of 823 boundary reads completed an hour after the boundary). Reusing this
tape through that helper would import the defect into F11, F12 and F13 at once.

## 6. F12 — USD overnight range position

**What F12 declares.** The feed asks for `DXY observations in the frozen window` and `cutoff quote C`; the
frozen realisation measures `fx_overnight_range_position` and `…_pips` over "the 12 hours before the cutoff"
(`recovered_inputs.js`: `overnight_hours: 12`, starting 17:00 Europe/London the evening before).

**Verdict: compatible at hourly resolution — reuse, with two named limitations.**

| Measure | Value |
|---|---|
| sessions with a cutoff quote and a non-flat range | **479** |
| bars inside the 12-hour window | 9 bars on 376 sessions · 4 on 94 (Mondays) · 5 on 12 · 2 on 2 · 6 on 1 · 7 on 1 · 0 on 35 |
| maximum bars ever inside the window | **9** (never 12) |

- **Limitation 1 — a 9-of-12-hour range.** The venue's 21:00–23:59 UTC break sits inside the window, so
  three hours of it are never observed. The unobserved hours are the London/New York handover, which is
  precisely when the dollar often moves. A range built on this tape is a real range, but it is not the whole
  window, and it must be described as such.
- **Limitation 2 — no sub-hourly capture exists.** No minute or tick tape for any dollar index is held
  (the boundary probes quoted in `dxy_series.js` were read-only checks, not stored). A range that needs
  finer than one hour cannot be built from what is here; that would be a new capture, not a gap in this one.

**Cutoff quote C** = the last close inside the window = the same price F11 reads as its endpoint. One read,
two factors, no second instrument.

## 7. F13 — USD session volatility regime

**What F13 declares.** `DXY observations on the frozen sampling grid`; the frozen realisation is the
standard deviation of 120 hourly log returns against the median of the previous 60 sessions' own values,
with 1.25 / 0.8 regime ratios. The rulebook marks the row **inactive** — it names no signal — so this is a
data-readiness finding, not a vote.

**Verdict: compatible on the hourly grid — reuse, with a warm-up and a contiguity caveat.**

| Measure | Value |
|---|---|
| sessions with 120 trailing bars | **508** |
| sessions with fewer than 120 bars | 6 (2024-12-11..2024-12-18, at the tape start) |
| sessions with the 60-session ratio | **448**, from 2025-03-13 |
| regime mix over those 448 | high 101 · normal 276 · low 71 |

**Contiguity caveat.** The 120 bars are not 120 contiguous hours: each day drops three break hours and a
Monday window crosses a weekend, so the window spans about 5.7 calendar days and contains multi-hour jumps
treated as one-hour returns. That biases the level of the measure upward; it does not invalidate the ratio,
which compares like with like, but the output must not be described as "120 hours of volatility".

## 8. The exact missing dates, listed

For F11–F13 on the broker tape, **42 of 521 sessions** have no admissible 05:00 read. The list is exhaustive:

| Class | Dates | Count |
|---|---|---|
| Before the instrument's first bar | 2024-12-02, 03, 04, 05, 06, 09, 10 | 7 |
| Export hole (zero bars, bars either side) | 2025-06-09..2025-06-13, 06-16..06-20, 06-23..06-27, 06-30 | 16 |
| Venue closures (no market) | 2024-12-25, 2025-01-01, 2025-04-18, 2025-12-25, 2026-01-01, 2026-04-03 | 6 |
| After the export ends (2026-11-11T20:00Z) | 2026-11-12, 13, 16, 17, 18, 19, 20, 23, 24, 25, 26, 27, 30 | 13 |
| **Total** | | **42** |

Additional factor-specific shortfalls, all inside the priced block:

| Factor | Shortfall | Sessions | Dates |
|---|---|---|---|
| F11 five-session leg | needs a price five sessions back | 5 | 2024-12-12..2024-12-18 |
| F12 range | never has 12 bars in the window (9 typical, 4 on Mondays) | structural | not a missing date |
| F13 120-bar window | needs 120 trailing bars | 6 | 2024-12-11..2024-12-18 |
| F13 ratio | needs 60 prior sessions | 60 | 2024-12-19..2025-03-12 |

For F5 the only gap is the tail: **43 published weekdays, 2026-09-28..2026-11-30**, plus three Board
closures inside it that have no value by design. The accepted H.10 capture already holds those 43 values.

## 9. Rights — what is recorded and what is not

| Source | Retrieval / private research | Storage | Raw redistribution | Derived results |
|---|---|---|---|---|
| ICE U.S. Dollar Index cash (`ice_dxy_cash` lane) | LICENCE_REQUIRED | LICENCE_REQUIRED | WRITTEN_CONSENT_REQUIRED | WRITTEN_CONSENT_REQUIRED |
| Federal Reserve H.10 (`bls_bea_federal_reserve` lane) | PUBLIC_GOVERNMENT_DATA | PUBLIC_GOVERNMENT_DATA | PUBLIC_GOVERNMENT_DATA_WITH_ATTRIBUTION | PUBLIC_GOVERNMENT_DATA_WITH_ATTRIBUTION |
| **FTMO DXY.cash broker CFD** | **not recorded** | **not recorded** | **not recorded** | **not recorded** |

The third row is the finding. `rights-lane-matrix.json` is a publisher-keyed matrix and has no broker-CFD
lane, so the tape that carries F11–F13 has **no recorded usage right at all** — not a permissive one and not
a prohibitive one. What is recorded is narrower: the tape is a private, git-ignored cache, it has never been
published raw, and `gold-and-scoring-reference-v1.json` obliges every result built on it to be labelled
`PROXY_BROKER_DXY` rather than `ICE_DXY`. **DXY-3** asks for an explicit lane rather than leaving an absence
that could be read as permission. Nothing here moves the ICE lanes or licenses redistribution of any value.

## 10. Reuse, and the four decisions this raises

**Reuse now, without a purchase:**

1. **F5** on `broad.json` + stored `dxy_level`; import the 43 tail weekdays already captured and extend
   `broad.json` by the 35 sessions it is short. No new source, no relabel.
2. **F11, F12, F13** on the existing broker tape at hourly resolution, read with the *bar-ending-at-cutoff*
   rule, carrying 479 / 479 / 508 usable sessions and the exact gap lists in §8.
3. **Never** substitute the tape into F5, and never substitute `dxy_level` into F11–F13. Both directions are
   excluded by the register, and doc 23 §4 already states why the levels are not comparable.

**Decisions raised:**

| Id | Question | Why it is an owner decision |
|---|---|---|
| **DXY-1** | May a broker CFD (`DXY.cash`) stand as the same-source DXY observation for F11–F13? | the register words those factors as DXY; the frozen contract realises them on the EURUSD H1 tape, which is absent from this checkout. Building them now means accepting the broker CFD, and that acceptance is not a data-gatherer call |
| **DXY-2** | Close the 16-session June 2025 hole and extend the 13-session tail by re-exporting the same terminal account? | it is a re-read of an existing entitlement, not a purchase; it needs the owner's yes because it touches the trading terminal |
| **DXY-3** | Record a `broker_cfd` usage-rights lane? | the absence is currently silent, and silence reads as permission to whoever comes next |
| **D2** | Licence the ICE cash index, or keep the official lane blocked? | unchanged and still open; this audit does not touch it |

**No subscription is proposed.** The four routes in `ice-dxy-acquisition-options.json` still carry
`public_cost: NOT_PUBLISHED`, and the exact-product enquiry there is still `DRAFT_ONLY_NOT_SENT`.

## 11. Reproduction

The tape is outside this repository, so the measurement is a read of an absolute path:

```powershell
node tmp/audit-dxy-existing.js "D:/trading-agent-dashboard-codex/backtester/tmp/ftmo_dxy_cash_h1.csv"
```

It prints the report block (`sha256_matches_pin: true`, `bars_match_pin: true`, `sessions_priced: 479`,
`momentum_1s_usable: 471`, `momentum_5s_usable: 465`, `sessions_with_120_trailing_bars: 508`,
`ratio_sessions_after_the_60_session_warmup: 448`, the histograms and the missing-date lists) and writes
`tmp/dxy-audit-result.json` for inspection. It writes nothing into the repository and needs no network.

Cross-checks that need no tape at all:

```powershell
git cat-file -s "origin/main:data/usd-layer1-backtester/h1-v1/ice.json"      # 716466
node -e "console.log(require('./data/usd-layer1-backtester/h1-v1/ice.json').provenance.tape_sha256_verified)"
node -e "console.log(require('./data/usd-layer1-backtester/h1-v1/broad.json').records.length)"   # 725
```

## 12. What this does not claim

- That the broker CFD is the ICE cash index, DTWEXBGS, or a substitute approved for TGT-01 / TGT-02.
- That `DXY.cash` levels are comparable with broad-index levels, or that either can be rescaled into the other.
- That the June 2025 hole is a venue closure: it is a hole, and the file has bars on both sides of it.
- That any factor value, score, regime or accuracy figure was produced here: this audit measured coverage.
- That a storage read occurred: the stored `dxy_level` figures are the register's, quoted as such.
- That the F11–F13 instrument question is settled: it is raised as DXY-1 and left to the owner.

## 13. Amendment, same day — checked against the register's own requirement text

After §1–§12 were committed, the register-side record of what each factor asks for was read in
`20_SOURCE_SETUP_RECONCILIATION_20261209.md` §1, and two of this audit's sentences need sharpening. The
measurements do not change; the reading of them does.

**The requirement, quoted.** F11 is "Official ICE DXY cash observations at trailing endpoints, **intraday
granularity**", source ICE US Dollar Index (S7), with the published methodology read as one-second
publication and a 17:00 Eastern cessation. F12 is "DXY observations in the frozen window plus the cutoff
quote C". F13 is "DXY observations on the frozen sampling grid".

**Sharpening 1 — the word "official".** §5 called F11 "compatible with the broker CFD as the same source".
That is true of the *data shape* and false of the *requirement*: a requirement that says "Official ICE"
cannot be met by a broker CFD at any granularity. Reusing the tape therefore does **not** close CH-F11,
CH-F12 or CH-F13 — it can only supply a lane that is labelled `PROXY_BROKER_DXY` under the separation rule
already enforced in `gold-and-scoring-reference-v1.json`. DXY-1 is therefore not "accept a substitute for the
requirement"; it is "build a labelled proxy lane beside an official requirement that stays UNRESOLVED".

**Sharpening 2 — "no intraday source held".** Doc 20's F12 row records "shares F11's access position; no
intraday source held". Read as a statement about *official* sources it is correct. Read literally it is now
out of date: an intraday dollar-index source **is** held — the broker H1 tape, 2024-12-10 onwards, 479 priced
sessions. What is not held is an official intraday source. The blocker on F12 is unchanged — entitlement
(access) plus the A-07 session-boundary / quote-C convention (model) — but the sentence "no intraday source
held" should be read as "no official intraday source held" from here on.

**What this changes in the bottom line.** §1.4 said F11–F13 are "buildable now, from data already held". They
are buildable as labelled proxy lanes; they are not closable as register requirements. The exact missing dates
in §8 stand, the usable counts stand, and no factor status moves from UNRESOLVED.
