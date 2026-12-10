# 26. The PROXY_BROKER_DXY binding, and what it does not close

**Date:** 2026-12-10
**Version:** `USD-L1-25F-PROXY-DXY-v1.0.0` (`data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json`)
**Decision:** `OD-6`, owner, 2026-12-10
**Supersedes:** nothing. Doc 25's audit stands; this document acts on its rulings.
**Research only.** No purchase, no trial, no enquiry, no credential, no storage write.

## 1. The decision, quoted

> FTMO DXY is approved as the labelled PROXY_BROKER_DXY input for this backtest variant. Record this decision
> and coordinate the versioned model/requirements binding. Preserve the original official-ICE requirement and
> its historical results. No ICE purchase or enquiry is needed for this variant. This is not blanket approval
> to substitute other instruments.

The five sentences are stored verbatim in the binding (`owner_decision.quoted`), so they cannot be softened in one
place and quoted from another. The decision is **not** added to the screen's five-decision panel: `OD-1`…`OD-5` is
a published artefact whose length is asserted by `tests/backtesting_screen.test.js`, and this decision binds a
version rather than adding a dashboard section. It is recorded here, in the binding, and in `OD-6`'s own fields
inside that artefact.

## 2. What the version binds

| Field | Value | Why it is there |
| --- | --- | --- |
| `variant` | `usd_25f_research_backtest__proxy_broker_dxy` | the approval names one variant, not a class of substitutions |
| `label` | `PROXY_BROKER_DXY` | the register says a proxy "may be named but cannot become the label", so the name travels with the value |
| `lineage` | `USD-L1-25F-H1-v0.1.2` | the contract the existing amendment set reaches |
| `preserves` | `v0.1.0`, `v0.1.1-dxy-cash`, `v0.1.2` | a new version adds a lane; it does not rewrite what was already published |
| `instrument.is_official_cash_dxy` | `false` | the one field that decides whether a figure may be called the ICE index |
| `storage.overwrites` | `null` | "do not overwrite sealed datasets" is a machine-checked field, not a promise |

Nothing in the supplied package is edited. The binding is a new artefact beside it, and the sealed set it leaves
untouched (`datasets/front.v6.seal.json`, `run-v1.json`, `ice.json`, `candidate-dxy-cash.json`) is pinned by
SHA-256 inside the artefact and re-verified by `tests/dxy_proxy_version.test.js`.

## 3. The one-hour lookahead is fixed, and the fix is measured

`run-v1` read the close of the bar that *opens* at the 05:00 London cutoff. That bar covers 05:00–06:00, so every
boundary price it used completed an hour after the boundary. `h1_candidate_dxy_cash.js` had already measured the
defect (823 of 823 boundary reads completing an hour late) and published a corrected lane beside it; the shared
helper was never fixed.

* `inputs.priceAtCompletedBar` is new: it returns the last bar whose close is at or before the instant asked about,
  walks backwards only, and reports `lag_minutes`. It is impossible for it to return the bar that opens at the cutoff.
* `inputs.priceAtHour` is kept, unchanged, with a header that says it is for sealed-artefact reproduction only.
* `dxy_series.READ_RULES` versions both readings. `buildSessionPrices` now **defaults to the admissible rule** and
  records, per session, the rule id, the bar used, that bar's close instant and `leak_hours`.
* `dxy_series.assertNoLookahead` is an assertion a caller can run: zero violations on the admitted read.

**Daylight saving** is resolved by construction, not by an offset table. Cutoffs are absolute UTC instants resolved
per date from `Europe/London`; the bar grid is UTC; so the read is always one hour before the cutoff. Under BST the
05:00 local cutoff is `04:00Z` and the read is the `03:00Z` bar; under GMT it is `05:00Z` and the read is the
`04:00Z` bar. `tests/dxy_proxy_cutoff_rule.test.js` pins both switch sessions (2025-03-28 → 03-31 and 2025-10-24 →
10-27) and asserts each chosen bar closes exactly at its boundary.

Measured on the held tape over the panel's own population: **360 of 360 priced boundaries move** when the rule is
corrected, and the admissible read chains exactly (the close of one session *is* the open of the next, 277 adjacent
pairs today). The correction is not cosmetic.


## 4. Coverage the version actually reaches

Derived every build from the tape and the committed `run-v1.json`, never typed:

| Measure | Value |
| --- | --- |
| population | `run-v1`'s 725 declared sessions, 2024-01-02…2026-10-12 |
| before the instrument's first bar | 245 (structure: the broker serves nothing before 2024-12-10) |
| inside the tape window | 480 |
| priced | **360** |
| unpriced inside the window | 120 — 96 Fridays, 18 no bar at the cutoff, 6 no bar at the endpoint |
| first priced | 2024-12-11 (2024-12-10's first bar is 13:00Z, after that day's cutoff) |
| last priced | 2026-10-12 (the panel's own last session) |

Genuine holes, as runs rather than as a list of dates: `2024-12-10`, `2024-12-24..25`, `2024-12-31..2025-01-01`,
`2025-04-17..18` (Good Friday), the June-2025 hole in four runs, `2025-12-24..25`, `2025-12-31..2026-01-01`,
`2026-04-02`. The 24th and 31st of December carry no bar at the cutoff while the 25th and the 1st are venue
closures: the current rule reports both as "no completed bar" and does not distinguish a half day from a closure.
That distinction is worth having before the numbers enter a factor, because one is a market that opened late and
the other is a market that did not open.

Two arithmetic points that have been confused elsewhere:

* The June-2025 hole is **16 sessions** (5+5+5+1, Monday-to-Friday weeks). The runs list shows 13, because the
  three Fridays inside it are counted once under the structural Friday cause. The binding states both numbers so
  the smaller one cannot be mistaken for a recovered hole.
* `run-v1`'s population ends on 2026-10-12 while the tape runs to 2026-11-11 and the request window to 2026-11-30.
  The 13-session tail (2026-11-12…11-30) is therefore **not** a coverage gap for this panel: it is history for the
  *next* run, and it still has to be recovered from the broker.

## 5. The requirements do not move

The register's own wording for `CH-F11` is the reason this section exists:

> Momentum must be measured on the same official DXY source as the label … A proxy feature may be named but
> cannot become the label.

So the binding records, for `CH-F5`, `CH-F11`, `CH-F12` and `CH-F13`, `register_status: UNRESOLVED`,
`official_status_unchanged: true`, `closes_requirement: false`. Approving the proxy input does not convert any of
them. What the proxy does buy is a *second, labelled* lane that can be measured now, with its own figure reported
under its own name — never as test 1's official answer.

The historical results produced against the official requirement are preserved: `run-v1.json` and
`candidate-dxy-cash.json` are byte-identical to their pre-change digests, and that equality is a test, not a claim.

## 6. Rights: the approval is the owner's, not the broker's

`rights-lane-matrix.json` has eleven sources and no broker lane. The tape therefore has **no recorded usage right
for any of the four lanes** — retrieval/private research, Supabase storage, raw redistribution, derived publication.
The binding says exactly that (`rights.lane_recorded: false`, `terms_document_held: false`,
`owner_approval_is_not_third_party_permission: true`) rather than letting an internal approval read as an external
permission. Recording the broker's own terms is still an open action, and it is the owner's or the collector's to
take, not something this document can manufacture.


## 7. Source routes tested today (F10, F22)

Four public GETs, all logged with instant, status, byte count and digest in
`acquisition/samples/fred-route-test-20261210.json`. No key, no account, no trial, no purchase.

| Factor | Series | CSV | Rows | Range | Page | Window covered |
| --- | --- | --- | --- | --- | --- | --- |
| F10 | `NASDAQ100` | 200, 209,280 B | 10,678 | 1986-01-02…2026-12-09 | 200, 74,402 B | yes (9,809 warm-up rows before 2024-12-01) |
| F22 | `BAMLH0A0HYM2` | 200, 12,686 B | 793 | 2023-12-11…2026-12-08 | 200, 90,404 B | yes (257 warm-up rows) |

The earlier zero-byte behaviour **does not reproduce from this host**: both CSV endpoints and both series pages
returned bodies. The receipt therefore separates the two questions it can answer — retrieval succeeded; whether a
value may be stored and republished is the rights lane's answer, and for `BAMLH0A0HYM2` that lane is
`ICE_WRITTEN_PERMISSION_REQUIRED` for storage. A 200 is not a licence.

For F10 the cutoff arithmetic is recorded rather than assumed: the series is an end-of-day index close stamped with
its trading date, published after the US close, so at the 05:00 London cutoff the freshest usable observation is the
**previous** trading date's close — age ≥ 1 business day, never the same date. The bodies are cached under
`.local/probe/` so a rebuild costs no further request.

## 8. Recovery of the broker history: routed, not attempted here

The MT5 python package is installed in this window (`5.0.6231`) and three terminals are on disk, but no session
connects (`terminal_info()` is `None` after launching the FTMO terminal and waiting 25 s; no account, no symbols).
So recovery is routed to the credential-equipped collector with the exact windows, from the audit's own gap list:

* head `2024-12-02..2024-12-10` — the instrument has no bars before 2024-12-10T13:00Z, so a re-export cannot help;
* export hole `2025-06-09..2025-06-30` — 16 sessions, zero bars in the export: a re-read of an existing entitlement;
* tail `2026-11-12..2026-11-30` — 13 sessions after the export stops at 2026-11-11T20:00Z;
* venue closures `2024-12-25`, `2025-01-01`, `2025-04-18`, `2025-12-25`, `2026-01-01`, `2026-04-03` — no value
  exists for any instrument, so these are not a broker failure and must not be counted as one.

## 9. What can run now, and what cannot

**Can run (proved today):** the read rule, the session contract, the daylight-saving resolution, the coverage
derivation, the gap accounting and the rights position — 19 new assertions plus the pre-existing suites.
`node backtester/scripts/run_usd_l1_engine_v1.js --check` reproduces `engine-v1.json` from committed data, and
`node scripts/build_dxy_proxy_version.js --check` proves the binding on disk matches the tape and panels.

**Cannot run here:** a performance backtest. Two independent blockers, neither of them a data-source question: the
window holds no storage credentials, so no sealed dataset can be imported or read back; and the 05:00 macro as-of
frame (`backtester/tmp/usdsession-macro-asof-frame.json`) is absent, so no input package can be built. The binding
records this as `engine_handoff.input_validation_only: true` rather than letting an input check stand in for a
result.

## 10. The standing test failure was a missing input, not a regression

`tests/h1_candidate_dxy_cash.test.js` had a standing failure ("reproduces from run-v1"). It was **not** a code
regression: the broker tape is git-ignored, so in this checkout the candidate was scored against a null series and
could not reproduce anything. Placing the held export at `backtester/tmp/ftmo_dxy_cash_h1.csv` (digest
`c68757cb…`, the digest `H1-A01` pins) turns the suite green: 7 of 7 pass. Any future run of that lane needs the
same precondition, and a null series must fail loudly rather than read as a reproduction error.

## 11. What this does not close

`CH-F5`, `CH-F11`, `CH-F12`, `CH-F13`, `D2` (ICE licensing) and `D5` (a broad index cannot be relabelled DXY) all
keep their status. The proxy lane is measurable; the official lane is not. Nothing here may be quoted as the ICE
index.
