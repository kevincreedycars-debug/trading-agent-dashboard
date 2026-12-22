# Phase 4 - decision-ready mapping, USD 25-factor request v1 (ten unmapped targets)

Read-only research mapping. Prepared 2026-12-21 from evidence already in the checkout and in the
adjudication trace `as_of 2026-12-20`. Nothing here is an approval. Nothing was collected, stored,
imported, dispatched or committed.

- Worktree: `D:/trading-agent-data-gatherer.wt/required-inputs` @ `dcbc690de`, `git status` clean before
  and after this work; no repository file was edited. The five hashed source files that exist here match
  the trace's recorded sha256 byte-for-byte; four hashed paths are absent (section 7.2).
- Trace: `usd-l1-25f-adjudication-trace-v1`, `authority: trace_only_no_rule_approved_no_pa1_signed`,
  `research_only: true`, `request_unchanged: true`, `approved_mappings_supported` = F5 and F6 only
  (both `approved_for_model: false`), nothing for the ten targets.
- Request: `usd-25f-collection-request` v1, `PENDING_MODEL_APPROVAL`, `collected: false`,
  `collection_authorised: false`, `inventory_comparison_permitted: true`.
- Targets: F7, F8, F9, F12, F13, F16, F17, F21, F22, F25 (trace `count`: `unmapped_factors: 10`,
  `with_approved_mapping: 0`, `internal_rule: 5`, `missing_source_data: 3`, `mixed: 2`).

Citation convention: `file:line` where a line was read; `file#json-path` where the artefact is JSON and
the value is addressed by key; `v1 rows[<id>]` = `config/usd_l1_factor_rulebook_v1.json`;
`v2 inputs[<key>]` = `config/usd_l1_factor_rulebook_v2_draft.json` (the draft exists only on the unmerged
branch `c029eb080`, `DRAFT_UNAPPROVED_NOT_FROZEN`, `engine_consumable: false`, `drafted_on 2026-12-05`,
`frozen_on null`, `ratification.status PENDING`).

---

## 1. Request-level facts that govern all ten rows

| Fact | Value | Source |
|---|---|---|
| Request status | `PENDING_MODEL_APPROVAL`; "nothing is collected, and inventory comparison is permitted while approval is pending" | `request.json#status_note` |
| Collected / authorised | `collected: false`, `collection_authorised: false` | `request.json` |
| Assignment | `usd-l1-london-pit-conditional` v0.1.2, review `ACCEPT_WITH_CORRECTIONS` | `request.json#subject.assignment` |
| Research subject | `usd_l1_25f_h1` / `USD-L1-25F-H1-v0.1.0` | `request.json#subject.research` |
| Model selection | `state: PENDING`, `pa1_signed: false`, `selected_executable: null`, `frozen_rule_version: null`; `usd-layer1-challenger-v1` and `usd_candidate_25f_v1` are **not** selected defaults | `request.json#subject.model_selection` |
| Rule approval | `approved_factor_rules: 0`, `source_accepted: 0`; rulebook v1 `FROZEN_EXPERIMENTAL`, `approved: false`; v2 draft `DRAFT_UNAPPROVED_NOT_FROZEN`, `engine_consumable: false`, `approved: false`; `bt002.state: PENDING_PA1`, `advanced: false` | `request.json#subject.approval`, `#subject.bt002` |
| Dates | requested 2024-12-01..2026-11-30 (730 calendar days); sessions 2024-12-02..2026-11-30, **521**; Mon-Fri rule, `holiday_exclusions: 0` | `request.json#dates` |
| Clock | decision 05:00 Europe/London (`GMT: 221`, `BST: 300`); endpoint 05:00 Europe/London next local date | `request.json#dates.decision` |
| Lookback | `collection_lead_days: 30`, `collection_lead_start: 2024-11-04`; `unresolved: ["U11"]` | `request.json#dates.lookback` |
| Delivered dataset | private v8, seal `h1-v8`, `set_sha256 ef734c12...7763`, bundles 8 of 9, `calendar_present: false`, readback `REPRODUCES` (2026-12-14); engine's last read is **v3** over 6 sessions (2026-12-03) | `request.json#delivered_dataset` |
| Outcomes | 486 sessions with outcome, 35 without (2026-10-13..2026-11-30); outcomes are scoring only, never factor inputs | `request.json#dates.outcome_coverage`, `#outcome_prices` |
| Requirement register | 62 requirements: 36 UNRESOLVED, 25 FIXED, 1 CONDITIONAL; 25 chains, one per factor | `request.json#requirements_reconciliation` |
| Sources | 25 factors draw on 16 distinct source ids, 14 routes in the feed | `request.json#sources` |
| Calendar evidence | `bundle_present: false`; the v8 "sha256_matches: true" for the absent calendar input is vacuous and is not evidence; 35 rows unverified, 60 unresolved source-session pairs | `request.json#calendar_evidence` |
| Missing-data rule (all ten) | absent is not zero; no fill/default/carry-forward beyond a declared age policy; absent factor does not vote; unverified stays unverified; no proxy votes until an approved amendment exists | `request.json#factors[*].missing_data_rule` |
| Status of the ten rows | all ten: `mapped_model_input: null`, `unmapped: true`, `optional: false`, evidence `version 8, sessions 521, eligible 0, missing 521`, `unresolved.rule_approved: false`, `unresolved.observation_mapped: false` | `request.json#factors`, `summary_10.txt` |
| Recipient | dispatch `UNSENT`, `channel_available: false`, `worker_created: false` | `request.json#recipient.dispatch` |

---

## 2. Provenance of the ten evidence documents (what is verifiable, what is not held)

For every one of the ten the manifest row, the `documents.json` record and the trace carry the **same**
sha256 and `all_match: true` (`sha_crosscheck_10.txt`, 11 lines; manifest lists 27 rows, `documents.json`
69 rows, storage `referenced`, `versions: 1`). What is **not** held is the byte content: the F7 record
reads `document_type: synthesis`, `storage: referenced`, `public_download: false`, `bytes_held: false`,
`parent_held: false`, `package_id: usd-final-adjudication-20261104`, `source_commit: ce300a2c`, registered
2026-11-10. `bytes` is `undefined`/`null` for all ten. The trace states it plainly:
`final_adjudication_registration.note` - "the adjudication output document is not in this checkout".

| Factor | Chain | doc_id | registered sha256 (manifest = documents.json = trace) |
|---|---|---|---|
| F7 | live.f7-economic-surprise | `8625b5dc-0937-4d2b-a275-892f8881cc80` | `5ad24eaf1e3e7ae3b875f311290474bd9763632337083548991016a026ea7308` |
| F8 | live.f8-fed-bias | `e15d2fb7-9659-4d70-986b-886a35b2cbc6` | `9c5d127e6fe0a8df56bc13a72c6210c38cdc78305beaec0a52a4f74dd1b911a8` |
| F9 | live.f9-dollar-smile | `76212f55-bfde-4784-a5fd-e3e8794dee00` | `4afd50b9c83a0cc54c29b0fc1f4650d3688a16889392a51a5ff3cf500d2c5a86` |
| F12 | fx.usd-overnight-range-position | `0c65b608-842d-4817-9eca-69cb78061c4c` | `847659c4fc59259be86d2fe75afb3acd887e53afa8b765ac572da1101b0e56ca` |
| F13 | fx.usd-session-volatility-regime | `ab69c64a-49c0-4d78-b312-307f8d7e06a9` | `c3b124e01bf6aa59dbb3d9b1bd906cdaf82f8b778b9233ac899e175a06182103` |
| F16 | risk.usd-safe-haven-demand | `6d44fd4c-5c17-4889-a663-e9f692fb5652` | `2945f9bc1e88934e06aa198d13ba5c66e421b3802bd00fa071b5058c0b52402b` |
| F17 | data.quality-gate-for-abstention | `07b2542c-6997-49ad-b382-21a470ebb9d7` | `d7f7d1632680ab460e98827cd4ce097ef51c98f9d9d2908188cb7cb62c41fdf2` |
| F21 | rates.term-premium-and-curve | `e04b0402-8edb-43d3-98c5-3a9101a08a2e` | `2c4de1988f1fa2c9ce568e5cdcfb81e0ecd0a4a38d3dc2e987aeddd9eb5853a8` |
| F22 | rates.credit-spread-delta | `a3e7bdd6-51bb-4c7d-9316-0871acf38adb` | `e2fd5188d0026134f1c1bbc6ad0351414af5a6cca14bbc84204c613a575d25da` |
| F25 | macro.release-surprise-at-first-print | `f25c5c9e-2b5e-4f67-975d-d1f91cfc8d53` | `80e1f1ed4d636350f046fa4c737a35d53d8c9446053435615eb6c05a37496aa7` |

The *content* of each adjudication record is readable in code
(`backtester/lib/usd_layer1_backtester/adjudication_review.js`, sha `ab751921...c3f`) and was extracted
per factor; the registered document that binds those fields to the hash is the missing artefact, and
nothing else may substitute for it.
Adjudication date for all ten: 2026-11-04, and `approved: false` on every record.

**Where the cited assignment documents were read.** This working tree
(`d:/trading-agent-data-gatherer.wt/required-inputs`, HEAD `dcbc690de`) holds
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/` files **03**, **04** and **09**.
Files **24**, **28** and **34** of the same directory are not present anywhere in this checkout; they
exist only in the canonical worktree `d:/trading-agent-data-gatherer` (HEAD `40cae8a5a`, branch
`workers/usd-25f-521-run-20261210`) at the same relative path, and were read there. Of those three, 24 and
28 are tracked (`9bce58d23`, `6d3c7a4b1`, both 2026-12-10) and **34 is untracked** - present on disk,
absent from every commit - which is why a clone will not contain it. Nothing was copied into either tree
and no file in either tree was modified. The two code citations (`adjudication_review.js`, sha
`ab751921...c3f`, and `rule_wiring.js`, sha `F64A856B...`) are byte-identical in both worktrees, so those
line numbers hold in this checkout as well.

---

## 3. The ten at a glance

| F | Adjudication (disp / treat / gap / data_class) | Rulebook v1 role (signals; inputs) | Wiring rule | Trace class | Request status / role | Request unresolved codes | Approved mapping |
|---|---|---|---|---|---|---|---|
| F7 | Blocked / missing / data / absent | `event_missing` (none; none), `open_judgement OJ-3` | none | missing_source_data | UNRESOLVED / event_missing | CONSENSUS_AS_OF_MISSING, FIRST_PRINT_UNVERIFIED, WINDOW_COVERAGE_MISSING, RULE_NOT_APPROVED, MODEL_BINDING_MISSING | none |
| F8 | Blocked / missing / data / absent | `direction` (`fed_bias`; none), OJ-2 | RG-2 (+1/-1/0) | internal_rule_with_staged_archive | UNRESOLVED / direction | MODEL_BINDING_MISSING, RULE_NOT_APPROVED | none |
| F9 | Blocked / counted_elsewhere / exclusion / derived_only | `counted_elsewhere` (`vix_level`,`vix_change`; `vix_level`,`vix_d5_chg`) | none (read through F1) | internal_rule | FIXED / counted_elsewhere | MODEL_BINDING_MISSING, RULE_NOT_APPROVED | none |
| F12 | Blocked / missing / data / absent | `direction` (`overnight_range`; `fx_overnight_range_position`,`fx_overnight_range_pips`) | RG-3 (+1/-1/0, 10-pip floor) | internal_rule_and_missing_source | UNRESOLVED / direction | MODEL_BINDING_MISSING, CUTOFF_OBSERVATION_MISSING, RULE_NOT_APPROVED | none |
| F13 | Blocked / missing / data / absent | `inactive` (none; `fx_eurusd_volatility_ratio_60s`,`fx_eurusd_volatility_120h_pct`) | RG-4 floor 1.0 (gate use only) | internal_rule_inactive | UNRESOLVED / inactive | MODEL_BINDING_MISSING, RULE_NOT_APPROVED | none |
| F16 | Blocked / direction / code / daily_close | `direction` (`safe_haven`; `gold_d1_pct`,`usdjpy_d1_pct`,`usdchf_d1_pct`) | RG-5 (+1/-1/0, 0.25% on both legs) | internal_rule_and_missing_source | UNRESOLVED / direction | MODEL_BINDING_MISSING, SOURCE_ACCESS_UNVERIFIED, RULE_NOT_APPROVED | none |
| F17 | Addressed / no_call / code / register_metadata | `gate` (none; `fx_eurusd_volatility_ratio_60s`) | non-voting gate, fails closed | internal_rule | FIXED / gate | MODEL_BINDING_MISSING, RULE_NOT_APPROVED | none |
| F21 | Blocked / excluded / exclusion / daily_close | `excluded` (none; none) | none | internal_rule | UNRESOLVED / excluded | MODEL_BINDING_MISSING, PUBLICATION_CLOCK_UNVERIFIED, RULE_NOT_APPROVED | none |
| F22 | Blocked / excluded / code / daily_close | `excluded` (none; none) | none | missing_source_data | UNRESOLVED / excluded | PERMISSION_UNVERIFIED, RULE_NOT_APPROVED, MODEL_BINDING_MISSING | none |
| F25 | Blocked / missing / data / absent | `event_missing` (none; none), OJ-3 | none | missing_source_data | UNRESOLVED / event_missing | CONSENSUS_AS_OF_MISSING, FIRST_PRINT_UNVERIFIED, RULE_NOT_APPROVED, MODEL_BINDING_MISSING | none |

Reading note: **five of the ten are decisions about the model book, not acquisitions.** F9, F13, F17, F21
and F22 carry no voting signal in the frozen rulebook (`signals: []`); F8's archive is already staged and
only the labelling rule is unratified; only F7, F12, F16 and F25 would need a new feed, and each of those
is blocked first by a rights or source-naming decision.

No factor has `approved_for_model: true`; the model-binding half of every row stays open until PA-1 is
signed and a rulebook version is ratified (currently 7 retained open / 3 priority / 3 partial open
questions, `04_RESOLUTION_LOG.md:135-139`).

---

## 4. Per-factor cards

### F7 - `live.f7-economic-surprise` (US economic surprise)

- **Role.** Rulebook v1 and v2 draft: `event_missing`; signals `[]`; inputs `[]`; `open_judgement: OJ-3`.
  The event family therefore cannot vote beyond F8, band 5 is defined but unreachable, and every result
  carries the band-4 cap (`config/usd_l1_decision_rules_v1.json#decision_rules.caps`, lines 198-209).
- **Observation or internal rule.** Not a rule: adjudication 2026-11-04, Blocked / missing / data / absent.
  Candidate: "Official first actual against genuinely earlier archived consensus; the opaque `usd_signal`
  is excluded". Reason: no first print, no pre-release consensus, no release clock at 05:00.
- **Formula/inputs.** None in either rulebook. The only stated form is F7/F25's
  `surprise = first actual - prior consensus` (F25 adjudication candidate), with the **standardisation
  scale undefined** (`remaining_ambiguity`).
- **Timing.** Becomes usable "when a release calendar with consensus and first print is staged before the
  cutoff"; expires: not applicable; 05:00 Europe/London cutoff rule (`request.json#factors`, the entry with
  `factor_id: F7`, `.timing`).
- **Lookback.** Request: UNRESOLVED (`max_age_hours: null`, `min_operands: null`), lead 30 days from
  2024-11-04 (U11). No v2 input object exists, so no age profile can be cited.
- **Missing policy.** Absent, not zero; the event family stays absent and band 5 unreachable until staged
  (OJ-3, `oj_dump.txt:14-23`; D-3, `oj_dump.txt:102-111`).
- **Request row.** UNRESOLVED / `event_missing` / `data_feed`; 5 observations (`req:first-actual`,
  `req:pre-release-consensus-and-as-of-time`, `req:prior-value-known`, `req:event-component-unit-period`,
  `req:standardisation-scale`); sources `official_releases`, `existing_calendar`, `te_release_vintage`,
  `financecalendar_limited`, `econoday_history`; `source_access_state`
  `identified_primary_access_vintage_open`; evidence 0 eligible / 521 missing; reason codes
  CONSENSUS_AS_OF_MISSING, FIRST_PRINT_UNVERIFIED, WINDOW_COVERAGE_MISSING.
- **Evidence.** `adjudication_review.js:303`; CH-F7 "Accepted and prioritised" (`04_RESOLUTION_LOG.md:70`);
  doc 09 line 33 (Trading Economics exposes no `forecast_as_of`, historical endpoint HTTP 403, no sample in
  window, D3: authorise one written question, park if the answer is no); doc 34 item 17 line 27 (consensus
  null on all 46 stored releases; **no purchase is authorised**); registered doc sha `5ad24eaf...7308`.
- **Status.** Trace `missing_source_data`; no approved mapping; v1 `approved: false`.
- **Conflict.** CH-F7 carries an accepted surprise definition and a priority access request while the
  rulebook role is `event_missing`; the request lists F7 as one of the 25 required factors with no mapping.
- **Smallest owner decision.** OD-1 below.

### F8 - `live.f8-fed-bias` (Fed bias text)

- **Role.** `direction`; signal `fed_bias`; rulebook inputs `[]`; `open_judgement: OJ-2` (a morning with
  no statement before its cutoff books the signal **absent, not neutral**; closure is counting how many
  mornings are absent, `oj_dump.txt:9-13`). Wiring rule RG-2 (+1 / -1 / 0) is named in the decision rules
  (`#decision_rules.event_context`, lines 221-227) but `fed_bias_wired_into_artefact: false`.
- **Observation or internal rule.** Blocked / missing / data / absent at 2026-11-04: "No exact-session role
  is established for a timeless bias string". Candidate: "Versioned statement, projections or minutes with
  a prior comparator and a frozen extractor".
- **What has changed since.** A **23-statement FOMC archive is staged** (`D-07`, frozen 2026-11-14 with its
  lexicographer; `09_COLLECTION_EXPANSION_DECISIONS.md:39`), namely
  `data/usd-layer1-backtester/f8-fomc-statements-v1.json`, 23 statements 2024-01-31..2026-10-28
  (`28_...md:128`), and `f8_fed_bias.js` applies a labelling rule that is a **development assumption**,
  deliberately excluded from the H1 score and gates (`28_...md:124`). The archive does not ratify the rule.
- **Timing.** Becomes usable: a policy statement whose release instant is at or before the cutoff;
  expires: **never by age** - the label describes the last stance and a newer statement replaces it.
- **Lookback.** Request UNRESOLVED; v2 draft declares no inputs and no age profile for F8.
- **Request row.** UNRESOLVED / `direction` / `data_feed`; 5 observations (official statements/projections/
  minutes/speeches, release timestamps, prior comparator, extractor id/version, expectation reference);
  source `fed_text`; `source_access_state` `statement_archive_reconciled_extractor_open`; evidence 0 / 521; reason code
  MODEL_BINDING_MISSING.
- **Evidence.** `adjudication_review.js:320`; CH-F8 Retained open, comparator and model boundary A-04
  (`04_RESOLUTION_LOG.md:71`); doc 34 item 6 line 16 ("no vote may be added without this decision");
  doc 09 line 39 (D9: fix the comparator and extractor version; **recommend defer**, the route is free but
  the model rule does not exist); `09` also records Federal Reserve public data with attribution.
- **Status.** Trace `internal_rule_with_staged_archive`; no approved mapping; `approved: false`.
- **Conflict.** The adjudication says no statement archive exists at the cutoff; doc 28 section 3.4 records
  the archive is staged and the calculation exists - and the archive does not ratify the rule.
- **Smallest owner decision.** OD-2 below. No acquisition; the feed is already in hand.

### F9 - `live.f9-dollar-smile` (Dollar smile regime)

- **Role.** `counted_elsewhere`. Its rulebook v1 **signals are F1's**: `vix_level`, `vix_change`; inputs
  `vix_level`, `vix_d5_chg`. It has no vote, no rule of its own, and no independent series.
- **Observation or internal rule.** Adjudication: Blocked / counted_elsewhere / exclusion / derived_only.
  "A deterministic smile built from the VIX level adds no raw information conditional on its own inputs.
  It is read inside F1's mechanisms and carries no vote of its own, and neither the historical weight 12
  nor the coded 1 is validated." Candidate: "No independent raw series: interactions among retained VIX,
  policy, growth or funding coordinates only."
- **Inputs and depth (v2 draft, unapproved).** `vix_level`: index points, FRED VIXCLS, 1 print per US
  business day, depth 1, age profile `fred_daily` max 4 business days, timing `declared_only` (717 values
  declared only, 0 verified). `vix_d5_chg`: `VIX[t] - VIX[t-5]`, depth 6 prints, same source and age
  profile. Both `PROPOSED_NOT_RATIFIED`.
- **Timing.** Becomes usable "with F1's VIX print"; expires "with F1".
- **Lookback.** Request UNRESOLVED; v2 would inherit `fred_daily` (4 business days, 6 observations for the
  change) if ratified.
- **Missing policy.** Absent, not zero; it cannot vote on its own in any case.
- **Request row.** **FIXED** / `counted_elsewhere` / `model_only_rule`; 1 observation
  `model_rule:live.f9-dollar-smile`; `evidence.source_ids` are `vix_cboe`, `fed_h15`, `h10_broad`,
  `ice_hy_oas` - F1's and F22's inputs, i.e. the evidence block is inherited, not F9's own;
  `source_access_state` `derived_model_binding_open`; evidence 0 / 521; reason code MODEL_BINDING_MISSING.
- **Evidence.** `adjudication_review.js:271`; CH-F9 Retained open, membership/signs/coefficients A-15
  (`04_RESOLUTION_LOG.md:68`); doc 34 item 7 line 17 ("define membership and thresholds").
  **FIXED here means the requirement wording is settled, not that the factor is usable**: the row still
  reads `mapped_model_input: null`.
- **Status.** Trace `internal_rule`; no approved mapping; `approved: false`.
- **Smallest decision.** OD-3 below. No acquisition, no new feed.

### F12 - `fx.usd-overnight-range-position` (USD overnight range position)

- **Role.** `direction`; signal `overnight_range`; inputs `fx_overnight_range_position`,
  `fx_overnight_range_pips`. Wiring rule RG-3 (`rule_wiring.js:107-121`; v1 row `effect.direction`,
  `usd_l1_factor_rulebook_v1.json:465`): `pips < 10` -> undefined (the TH-5 data-sufficiency floor,
  v2 draft `thresholds[TH-5]`); `position >= 0.70` -> +1; `<= 0.30` -> -1; otherwise neutral 0
  (v2 draft `thresholds[TH-2]`, both inherited openly from RG-3).
- **Observation or internal rule.** Adjudication: Blocked / missing / data / absent. Candidate
  `RP = (C - L)/(H - L)` and `RW = (H - L)/C` from same-source admissible observations in
  `(t0 - L_RANGE, t0]`. Reason: the range needs an intraday same-source dollar path **and** an admissible
  cutoff quote; neither exists, and "a EUR/USD-only range would be a different instrument and is not
  adopted under the dollar's name".
- **Inputs and depth (v2 draft, unapproved).** Both legs: cached EUR/USD H1 tape, `hourly_bar`, 24 bars
  over the session window, depth 1 session, age profile `intraday_bar` max 1 business day, lookback 1
  session, `first_usable`: the hourly bar that opens at or before the cutoff, never carried. Position
  form: `(C[t] - min(low)) / (max(high) - min(low))` over bars timestamped inside the session, with the
  count being the bars actually printed (14-24) and a non-positive span undefined rather than neutral.
  Pips form: `(max(high) - min(low)) / 0.0001`, rounded to 0.1 pip. Both `not_measured_in_retrieval`:
  publication clock unmeasured, no value may be called verified.
- **Timing.** Becomes usable: the overnight window's high, low and last price, all from bars opening at or
  before the cutoff. Expires: a tape end earlier than the previous session, an empty or flat range.
- **Lookback.** Request UNRESOLVED; v2 would fix 1 session / 24 bars (14-24 printed) if ratified.
- **Missing policy.** Absent, not zero; a flat or short tape is undefined, not neutral.
- **Request row.** UNRESOLVED / `direction` / `data_feed`; 2 observations
  (`req:dxy-observations-in-the-frozen-window`, `req:cutoff-quote-c`); source `ftmo_dxy` (the same source
  the request lists for F5, F10, F11, F12, F13); `source_access_state`
  `raw_source_variant_conflict`; evidence 0 / 521; reason codes MODEL_BINDING_MISSING,
  CUTOFF_OBSERVATION_MISSING.
- **Evidence.** `adjudication_review.js:367`; CH-F12 "Accepted with a proposed operational rule"
  (`04_RESOLUTION_LOG.md:74`); doc 34 item 9 line 19 (define window, 0.70/0.30 thresholds and the cutoff
  observation); doc 28 section 3.2 line 96 ("definition exists in the draft, thresholds in the ledger,
  nothing wired").
- **Status.** Trace `internal_rule_and_missing_source`; no approved mapping; `approved: false`.
- **Conflicts (two, both on the record).** (1) The frozen row text says "no band, no threshold and no size
  weighting" while RG-3 sets 0.70/0.30 and the 10-pip floor. (2) CH-F12 names **DXY observations** in the
  frozen window while the rulebook v1 row and the v2 draft both name the **cached EUR/USD tape**.
- **Smallest owner decision.** OD-4 below.

### F13 - `fx.usd-session-volatility-regime` (USD session volatility regime)

- **Role.** `inactive`; signals `[]`; inputs `fx_eurusd_volatility_ratio_60s`,
  `fx_eurusd_volatility_120h_pct`. Its only live use is the RG-4 volatility gate
  (`rule_wiring.js:123-132`): `tradeable = ratio >= 1.0` (VOLATILITY_FLOOR), vote always 0, status
  open/closed, and `undefined` when the ratio is missing. The 1.0 floor therefore still reaches the
  decision although its input has never been present.
- **Observation or internal rule.** Adjudication: Blocked / missing / data / absent; verdict "Dispersion
  evidence is not evidence of superior no-call decisions for the exact session". Candidate
  `RV = sqrt(sum(r_i^2))` over same-source past DXY log returns on a frozen sampling grid. Reason:
  realised volatility needs same-source intraday dollar returns; the daily broad index cannot supply
  them, and an equity or gold volatility proxy would describe a different asset.
- **Inputs and depth (v2 draft, unapproved).** `fx_eurusd_volatility_120h_pct`: depth 120 returns,
  `sigma = sqrt(sum((r - mean(r))^2)/(N-1)) * 100` unannualised over 120 hourly log returns (121
  consecutive printed bars, weekend gaps consumed as consecutive bars). `fx_eurusd_volatility_ratio_60s`:
  depth 60, `sigma_60 / sigma_120`, undefined when `sigma_120` is zero, consuming 121 bars in total. Both
  `hourly_bar`, `intraday_bar`, max age 1 business day, `not_measured_in_retrieval`.
- **Timing.** Becomes usable: "not applicable until a signal is attached to it in a later version";
  expires: not applicable.
- **Lookback.** Request UNRESOLVED; v2 would fix 120 and 60 observations respectively if ratified.
- **Request row.** UNRESOLVED / `inactive` / `data_feed`; 1 observation
  `req:dxy-observations-on-the-frozen-sampling-grid`; source `ftmo_dxy`; `source_access_state`
  `raw_source_variant_conflict`; evidence 0 / 521; reason code MODEL_BINDING_MISSING (note: no
  CUTOFF_OBSERVATION_MISSING code here, unlike F12).
- **Evidence.** `adjudication_review.js:382`; CH-F13 "Accepted and prioritised" on owner instruction
  (`04_RESOLUTION_LOG.md:75`: RV definition accepted, grid feasibility depends on the priority DXY
  print-frequency sample, A-13); doc 34 item 10 line 20 (ratify inactive status and the 1.0 gate floor);
  doc 28 section 3.3 line 111 ("no model decision needed: the row is inactive").
- **Status.** Trace `internal_rule_inactive`; no approved mapping; `approved: false`.
- **Conflict.** CH-F13 is "Accepted and prioritised" while the frozen row is inactive and imposes no
  requirement on this model.
- **Smallest owner decision.** OD-5 below. No acquisition until a signal is attached (A-13 is a
  print-frequency feasibility question, not a purchase).

### F16 - `risk.usd-safe-haven-demand` (USD safe-haven demand)

- **Role.** `direction`; signal `safe_haven`; inputs `gold_d1_pct`, `usdjpy_d1_pct`, `usdchf_d1_pct`.
  Wiring rule RG-5 (`rule_wiring.js:192-220`): `gold <= -0.25` and `usdjpy >= +0.25` -> +1;
  `gold >= +0.25` and `usdjpy <= -0.25` -> -1; otherwise neutral 0. CHF is a **confirmation flag only**
  and never changes the number; a missing gold or USDJPY leg makes the factor undefined. The 0.25% pair is
  recorded as inherited openly in v2 draft `thresholds[TH-3]` (ablation T3).
- **Observation or internal rule.** Adjudication: Blocked / direction / code / daily_close. Verdict: haven
  and funding mechanisms do not establish a universal or exact-session USD sign. Candidate: "A funding
  basis, an option-skew series or timestamped positioning flow, all sources unresolved".
- **What exists instead.** The adjudication reason states the gold/JPY/CHF combination "is reconstructible
  from series this checkout already holds", RG-5 (frozen 2026-11-13) votes once on the two agreeing legs
  with CHF as confirmation, and "the research's own candidate is a funding basis, skew or positioning
  series, which we do not hold, so the staged legs are declared proxies and the instrument rung stays
  unverified". Gold additionally rests on the owner amendment H1-A03 approving the OANDA XAU/USD proxy
  for F6 (`28_...md:182`), and v2 decision D-4 keeps it as a **declared proxy labelled on every row**.
- **Inputs and depth (v2 draft, unapproved).** `gold_d1_pct`: cached OANDA XAU/USD H1 tape reduced to one
  close per session, `(C[t]/C[t-1] - 1) * 100`, depth 2 observations, `intraday_bar`, max age 1 business
  day, `declared_only` (706 declared only). `usdjpy_d1_pct`: FRED DEXJPUS,
  `(DEXJPUS[t]/DEXJPUS[t-1] - 1) * 100`, depth 2 prints, `fred_daily`, max 4 business days, timing
  **verified** (706). `usdchf_d1_pct`: FRED DEXSZUS, same form, confirmed **verified** (706). All
  `PROPOSED_NOT_RATIFIED`.
- **Timing.** Becomes usable: the gold, USDJPY and USDCHF one-session changes, each from its own series.
  Expires: when any leg expires, because the composite needs all three.
- **Lookback.** Request UNRESOLVED; v2 would fix 2 observations per leg with the age profiles above.
- **Request row.** UNRESOLVED / `direction` / `data_feed`; 3 observations
  (`req:basis-source-and-tenor-convention`, `req:skew-source-pair-tenor-delta-orientation`,
  `req:or-timestamped-flow-positioning`); source `cftc_conditional` (F16 only); `source_access_state`
  `specific_positioning_candidate_verified_variable_open`; evidence 0 / 521; reason codes
  MODEL_BINDING_MISSING, SOURCE_ACCESS_UNVERIFIED.
- **Evidence.** `adjudication_review.js:398`; CH-F16 Retained open, A-05 (`04_RESOLUTION_LOG.md:76`); doc
  34 item 12 line 22 (name the positioning contract/category, or an options-skew series, and say whether a
  weekly Friday print is admissible at the 05:00 London cutoff; access terms are owner/Data Gatherer);
  doc 09 line 40 (no source selected, CFTC/CME/OCC candidates only, nothing verified, **D10: select a
  source or drop the factor; recommend drop for this cycle**).
- **Status.** Trace `internal_rule_and_missing_source`; no approved mapping; `approved: false`.
- **Conflict.** CH-F16 and doc 09 name positioning/skew/flow with no source selected while the rulebook
  row defines a gold/JPY/CHF composite; putting a different instrument set under the same factor is a
  declared proxy, not an approved mapping - and no proxy may vote until an approved amendment exists
  (`request.json#missing_data_rules`).
- **Smallest owner decision.** OD-6 below.

### F17 - `data.quality-gate-for-abstention` (Data quality gate for abstention)

- **Role.** `gate`; signals `[]` (non-voting); rulebook input `fx_eurusd_volatility_ratio_60s`, which has
  never been present. Fails closed: with the ratio missing the gate is `undefined` with `tradeable: null`
  (`rule_wiring.js:123-132`). v2 D-8 would make a missing factor "an absence with its reason ... and an
  integrity abstention when the six-signal or four-family floor is missed. Never a neutral vote"
  (v2 draft `thresholds[TH-6]` = six usable signals and four usable families).
- **Observation or internal rule.** This is the one row already written as an internal rule. Adjudication:
  **Addressed** / no_call / code / register_metadata; verdict "Reject invalid indispensable inputs or use
  a prespecified fallback; integrity is required, predictive gain unmeasured". Candidate: "The per-source
  timing, identity and completeness ledger with declared model criticality". Reason: "the only factor the
  adjudication certifies as required, and it is not a directional sensor ... a per-source age ledger is
  the missing code".
- **Timing.** Becomes usable: when the quality diagnostics for the morning can be computed at all;
  expires: not applicable.
- **Lookback.** Request UNRESOLVED; not a market observation, so no age profile applies to the gate itself.
- **Request row.** **FIXED** / `gate` / `model_only_rule`; the factor row lists **1** observation
  (`model_rule:data.quality-gate-for-abstention`) while the observation catalogue names five more rows
  `required_by_factors: ["F17"]` - `req:age-in-seconds`, `req:clock-states`, `req:completeness-state`,
  `req:criticality`, `req:source-identity-state`; `source_ids: []`;
  `source_access_state` `internal_ledger_model_binding_open`; evidence 0 / 521; reason code
  MODEL_BINDING_MISSING.
- **Evidence.** `adjudication_review.js:461`; CH-F17 **Corrected** on owner instruction
  (`04_RESOLUTION_LOG.md:80`: integrity ledger accepted, exposes the four independent session-status
  fields so retention is never inferred from a no-call or unscorable reason, clock mapping remains A-14);
  doc 34 item 13 line 23 ("define the criticality gate for abstention"); doc 09 line 42 ("derived from the
  status fields, not a market source ... not a source-rights question. **No decision needed**"); the four
  independent fields are confirmed spec (`03_CONFIRMED_SPECIFICATION.md:30`: input completeness, input
  verification, decision status, label availability; all 36 combinations valid, no field implies another).
- **Status.** Trace `internal_rule`; no approved mapping; `approved: false`.
- **Smallest decision.** OD-7 below: build the ledger as code, and close A-14's clock mapping.

### F21 - `rates.term-premium-and-curve` (Term premium and curve)

- **Role.** `excluded` in rulebook v1 **and** in the v2 draft; signals `[]`; inputs `[]`; no open judgement.
  Nothing in the book reads it, yet the request carries it as a required factor and the open gap G9 is
  "F21 ACM role and vintage decision" (Research owner / Astra, `request.json#gaps[G9]`).
- **Observation or internal rule.** Adjudication: Blocked / excluded / exclusion / daily_close. Candidate:
  "Matched DGS10/DGS2 slope and delta; an optional term-premium model with period-available parameters".
  Reason: the slope is determined by its own two legs, which F2 and F4 already read, and a term-premium
  model cannot be backdated with full-sample estimates; counting the curve as a third directional input
  would count the same two observations twice.
- **What the D4 read already established.** Ten same-date identity matches against the NY Fed ACM
  (`ACMTP10`) file on the stored model legs; **498 in-window rows** exist; the publisher **re-estimates
  monthly with no release clock**; **nothing was stored**, and D4 says the premium must not be stored as a
  factor input until the role/vintage decision is made (`oj_dump.txt` D-1..D-4 context; doc 34 item D4
  line 42). Doc 24 S8 line 36 records the source as NY Fed ACM, 521 weekday observations available over
  2024-10-28..2026-11-30, status "**not recorded**", and closure as "store the 521 observations, then read
  back" plus "terms (Astra) and the F21 clock question".
- **Timing.** Becomes usable: "not applicable: no proposed definition survived adjudication"; expires:
  not applicable. If a term-premium component were adopted it would carry the monthly re-estimation clock,
  which is not a publication clock at 05:00 London and is unverified (`PUBLICATION_CLOCK_UNVERIFIED`).
- **Lookback.** Request UNRESOLVED; no v2 input object exists for F21, so no age profile can be cited.
- **Request row.** UNRESOLVED / `excluded` / `data_feed`; 3 observations (`req:dgs10`, `req:dgs2`
  (the H.15 curve), `req:optional-term-premium-model-output-and-parameters`); sources `fed_h15`, `acm`;
  `source_access_state` `identified_stored_original_vintage_open`; evidence 0 / 521; reason codes
  MODEL_BINDING_MISSING, PUBLICATION_CLOCK_UNVERIFIED.
- **Evidence.** `adjudication_review.js:206`; CH-F21 "Accepted unchanged" - "Slope and optional term-premium
  model accepted; model vintage remains unresolved" (`04_RESOLUTION_LOG.md:64`); doc 34 item 5 line 15
  (decide whether the ACM premium is a factor component or an input to the slope, and which vintage is
  admissible; the ten-observation read and identity match are item D4); doc 09 line 35 places the curve
  legs (`DGS2`, `DGS10`) and `BAMLH0A0HYM2` in the US rates/credit row served by FRED/ALFRED; note the
  related Treasury-publisher-of-record items A-02/A-03 are still **proposed**
  (`04_RESOLUTION_LOG.md:145-160`).
- **Status.** Trace `internal_rule`; no approved mapping; `approved: false`.
- **Conflict.** The adjudication treatment is `excluded`, the rulebook v1 row is `excluded`, and CH-F21 is
  accepted unchanged in the research register; the request lists F21 among the 25 required factors with no
  approved mapping.
- **Smallest owner decision.** OD-8 below.

### F22 - `rates.credit-spread-delta` (Credit spread)

- **Role.** `excluded` in rulebook v1 and in the v2 draft; signals `[]`; inputs `[]`; no open judgement.
  Nothing in the decision book reads it; the request still carries it as required.
- **Observation or internal rule.** Adjudication: Blocked / excluded / code / daily_close. Candidate: "ICE
  BofA US High Yield Index option-adjusted spread (`BAMLH0A0HYM2`) level and delta(K) in bp; sign
  unresolved". Reason: the series is present at the cutoff, "so this is not a data gap but a sign and
  exclusion decision"; the sign is unresolved and there is no pre-registered coefficient, so it is
  "recorded as an exclusion". The adjudication is a decision on the definition, not a finding that the
  data is missing.
- **Inputs and depth.** None (no v2 input object). The only series named is `BAMLH0A0HYM2` on FRED, which
  doc 09 line 35 enumerates in the US front-end/real-yield/policy/credit row for F2, F4, F6 and F14 - F22
  itself is **not** named there; its route is tracked separately as `F22-ROUTE`.
- **Timing.** Becomes usable: "not applicable: the credit channel was not accepted at this horizon";
  expires: "not applicable: the credit channel was not accepted at this horizon".
- **Lookback.** Request UNRESOLVED.
- **Rights position (the operative fact).** Doc 24 S9 line 37: identity only, **no entitlement**; ICE terms
  are internal-use only with **written permission required for storage**; nothing held; four zero-byte GET
  attempts; collection stays off until `F22-ROUTE` returns a working route with a quoted storage clause.
  Doc 34 item 16 line 26: obtain written permission for storage and derived reuse, or name a licensed
  route whose storage clause is quoted; **values withheld** until then. This is the same rights wall that
  blocks F9's `ice_hy_oas` leg (see the F9 card).
- **Request row.** UNRESOLVED / `excluded` / `data_feed`; 3 observations
  (`req:named-hy-oas-series`, `req:index-composition-version`, `req:release-age`); source `ice_hy_oas`;
  `source_access_state` `identified_public_history_permission_open`; evidence 0 / 521; evidence reason
  code **`PERMISSION_UNVERIFIED`**; unresolved codes PERMISSION_UNVERIFIED, RULE_NOT_APPROVED,
  MODEL_BINDING_MISSING.
- **Evidence.** `adjudication_review.js:222`; CH-F22 "Accepted unchanged" - "HY OAS candidate accepted;
  rights and index composition unresolved" (`04_RESOLUTION_LOG.md:65`); doc 34 item 16 line 26; doc 24
  section S9 line 37 (`F22-ROUTE`, Astra, decision D5-a).
- **Status.** Trace `missing_source_data` - the trace files F22 there because the series is not held and
  its permission is unverified, while the adjudication text itself is a definition decision ("not a data
  gap but a sign and exclusion decision"); no approved mapping; `approved: false`.
- **Conflict.** Research accepts the HY OAS candidate unchanged while the adjudication and both rulebook
  versions exclude the factor; and the only candidate source carries `PERMISSION_UNVERIFIED`, so the
  treatment question ("excluded") and the rights question ("may we store it at all") must be answered in
  that order - approving a route does not ratify a role, and ratifying a role does not grant storage.
- **Smallest owner decision.** OD-9 below.

### F25 - `macro.release-surprise-at-first-print` (Release surprise at first print)

- **Role.** `event_missing`; signals `[]`; inputs `[]`; open judgement **OJ-3** (the same judgement as
  F7). Nothing is wired, and the adjudication says so explicitly: "The adjudication keeps the definition
  and rejects memory-based or revised values as substitutes, so **no number is manufactured for this
  row**."
- **Observation or internal rule.** Adjudication: Blocked / missing / data / absent. Verdict: "A sound
  surprise definition survives, but the exact-session effect and the complete dataset are unmeasured."
  Candidate: "`surprise = first actual - prior consensus`, plus separate revision news, standardisation
  unresolved." Reason: "**the same missing archive as F7**".
- **Timing and lookback.** Becomes usable: "when a release calendar with consensus and first print is
  staged before the cutoff"; expires: not applicable. Lookback UNRESOLVED, `collection_lead_days: 30`
  from 2024-11-04. Because the input is an event, the 05:00 Europe/London cutoff is a zero-tolerance
  stamping question (Q-13, section 6.2; A-06, A-07 and A-12, section 6.1).
- **Request row.** UNRESOLVED / `event_missing` / `data_feed`; 4 observations
  (`req:first-actual`, `req:pre-release-consensus`, `req:component-unit-period`,
  `req:release-timestamps`); 5 sources - `official_releases`, `existing_calendar`, `te_release_vintage`,
  `financecalendar_limited`, `econoday_history` (all five serve F7 and F25 identically);
  `source_access_state` `identified_primary_access_vintage_open`; evidence 0 / 521; evidence reason codes
  CONSENSUS_AS_OF_MISSING, FIRST_PRINT_UNVERIFIED (unlike F7, **no** WINDOW_COVERAGE_MISSING);
  unresolved codes add RULE_NOT_APPROVED, MODEL_BINDING_MISSING.
- **Evidence.** `adjudication_review.js:336`; CH-F25 "Accepted and prioritised" on owner instruction -
  "First-print surprise accepted; the historical consensus sample is a priority access request; **this is
  not a second dataset**" (`04_RESOLUTION_LOG.md:72`); doc 34 section 1 item 17 line 27 (name a licensed
  pre-release consensus archive with an as-of timestamp, or accept a scheduled-actuals-only restatement
  as a model change; consensus is null on all 46 stored releases and **no purchase is authorised**; blocks
  F7 and F25); doc 34 section 2 item D5 line 43 (for the 46 stored releases verify the BLS/BEA/Fed
  first-print archive rule and record whether a first-print or vintage record exists - do not collect
  consensus); doc 09 line 33 (Trading Economics documents `Forecast`/`TEForecast` but exposes **no
  `forecast_as_of` field**; the historical consensus endpoint returned **HTTP 403**; D3 would authorise
  one written question to the vendor or park consensus as absent).
- **Status.** Trace `missing_source_data`; no approved mapping; `approved: false`; request status
  UNRESOLVED with `mapped_model_input: null`.
- **Conflict.** None recorded in the trace (`conflicts: []`). The tension is with F7's card only in degree
  - F25 carries no window-coverage code - and with the rulebook row that is role `event_missing` while
  CH-F25 is accepted and prioritised.
- **Smallest owner decision.** OD-10 below: authorise or refuse a licensed pre-release consensus archive
  with an as-of timestamp and a first-print archive; the coordinator then confirms the component, unit and
  period mapping. **F25 is not a second dataset** - it shares F7's archive, and neither F7 nor F25 may be
  bought before the owner answers doc 34 item 17.

## 5. The ten owner decisions, rolled up (OD-1 to OD-10)

Each OD-n is the trace's own `smallest_decision` for the factor named in the card above. Nothing here
authorises collection; several of them authorise nothing at all because the answer may be "drop the
factor".

| OD | Factor | The single question | Owner | What it closes | What it does **not** do |
|---|---|---|---|---|---|
| OD-1 | F7 | Authorise or refuse a licensed historical consensus archive with an as-of timestamp; coordinator states the standardisation scale | Owner (rights) / coordinator | OJ-3; blocks F7 | Buys nothing on its own - doc 34 item 17 records that **no purchase is authorised** and consensus is null on all 46 stored releases |
| OD-2 | F8 | Ratify or replace the Fed-bias labelling rule, prior comparator and model-information boundary; report the factor only and do not score it | Owner / coordinator | A-04; CH-F8 retained open | Acquires nothing: the statement archive is already staged |
| OD-3 | F9 | Confirm F9 carries no separate vote and is read only through F1's VIX coordinates; if a separate rule is wanted, name membership, signs and coefficients | Coordinator | A-15; CH-F9 retained open | Does not lift `ice_hy_oas` `PERMISSION_UNVERIFIED` |
| OD-4 | F12 | Confirm the instrument (**DXY, not EURUSD**), the window and cutoff quote, and ratify or replace the 0.70/0.30 and 10-pip thresholds while resolving the row-text contradiction | Owner / model definition | A-07; the two conflicts on the F12 card | Does not settle F5/F10/F11 DXY identity (Q-01, priority) |
| OD-5 | F13 | Confirm the row stays inactive and ratify or withdraw the 1.0 gate floor; no acquisition until a signal is attached | Owner / model definition | A-13; CH-F13 | Prepares no grid and assumes no print frequency |
| OD-6 | F16 | Name a positioning, skew or flow source and its access terms, or record F16 as dropped or as a declared proxy; no proxy may vote until an approved amendment exists | Owner / Data Gatherer | A-05, Q-12, doc 09 D10 | Does not make the OANDA gold leg (H1-A03 / D-4) an accepted safe-haven source |
| OD-7 | F17 | Confirm the seven-clock to F17 state mapping (A-14) and the declared model criticality; build the ledger as code rather than acquiring a new feed | Coordinator / Owner | A-14; the only factor adjudication certifies as required | Is not a source-rights question (doc 09 line 42) |
| OD-8 | F21 | State F21's role (excluded or slope-only, or a term-premium component or slope input) and the admissible historical vintage rule for the ACM series; if a component, name ACMTP10 and its clock. **No premium is stored until that record exists** | Owner / coordinator | G9 (`request.json#gaps[G9]`); `trace.json#f21_role_and_vintage` | Does not approve storing the 498 in-window ACM rows |
| OD-9 | F22 | Record whether F22 is excluded from the 25-factor book (as the adjudication treatment and rulebook row say) or pursue written storage/derived-reuse permission for BAMLH0A0HYM2 plus the index composition version; **no value is stored before that** | Owner | CH-F22; `F22-ROUTE` (D5-a) | An approved route would not by itself ratify a role, nor a role a right to store |
| OD-10 | F25 | Authorise or refuse a licensed pre-release consensus archive with an as-of timestamp and a first-print archive; coordinator confirms the component, unit and period mapping. **F25 is not a second dataset** | Owner (rights) / Research owner | OJ-3; blocks F25; doc 34 item D5 (first-print archive check on the 46 stored releases) | Same archive as F7 - answering OD-1 answers both, and answering one without the other leaves the pair blocked |

**Read in one line.** Three of the ten (OD-2, OD-3, OD-7) are internal work with no rights question and
no acquisition; two (OD-5, OD-9) can close with the factor left inactive or recorded as excluded; two
(OD-1, OD-10) are the **same** rights question asked twice - a "no" leaves F7 and F25 absent and band 5
defined but unreachable, with the book otherwise unchanged; two (OD-4, OD-8) are role/instrument
decisions that decide whether anything is ever collected at all; one (OD-6) names an acquisition the
Data Gatherer would then have to cost and terms-check.

## 6. Cross-cutting decisions and register items that touch these ten

These are **not** new decisions invented here. They are the register and draft items that the ten cards
depend on, quoted from `04_RESOLUTION_LOG.md` and the unapproved v2 draft so the owner can see the whole
dependency in one place.

### 6.1 Ambiguities (register section 3, `04_RESOLUTION_LOG.md:143-166`: 6 retained open, 9 proposed
pending confirmation, 1 resolved by scope)

| Item | Disposition | Text (abbreviated) | Bears on |
|---|---|---|---|
| A-04 | Retained open | The prior comparator (statement, expected path or projections) and reference expectation remain coordinator decisions | F8, OD-2 |
| A-05 | Retained open | No basis, skew or flow source exists; the chain is blocked until one is named | F16, OD-6 |
| A-06 | Proposed, pending confirmation | Use the newest schedule vintage known at t0 with explicit coverage and no short-freshness cut-off; owner confirmation required | F7, F25 (calendar) |
| A-07 | Proposed, pending confirmation | C is the observation stamped at t0 under the frozen convention, tolerance zero unless a registered variant; bar-close substitution is not allowed | F12, OD-4 |
| A-13 | Retained open | RV grid feasibility is tested against the priority DXY print-frequency sample; no grid is assumed | F13, OD-5 |
| A-14 | Proposed, pending confirmation | Explicit seven-clock to F17 state mapping; the integrity state machine requires review | F17, OD-7 |
| A-15 | Retained open | F9 membership, signs and coefficients are coordinator-owned and remain unregistered | F9, OD-3 |

Adjacent items that are **not** among the ten but gate the same inputs: A-01 (Cboe spot vs FRED `VIXCLS`
- F9's leg), A-02/A-03 (Treasury H.15 publisher of record and DFII10 - the curve legs F21 and F4 use),
A-12 (estimator, window and missing-prior treatment for surprises), A-16 (per-source still-current rule).
None is confirmed.

### 6.2 Questions (register section 2, `04_RESOLUTION_LOG.md:119-139`: 7 retained open, 3 retained open
priority, 3 partially resolved)

- **Q-01** (priority) - DXY identity, methodology, stamp convention and a timestamped sample are requested
  from the owner and **not answered**. F12 and F13 both point at `ftmo_dxy`; F5, F10, F11 share it.
- **Q-06** (priority) - event universe remains open; a historical calendar sample is a priority access
  request. F7, F25.
- **Q-12** - no basis, skew, flow or positioning source is selected; the chain remains blocked. F16.
- **Q-13** - "a t0-stamp rule with zero tolerance is proposed unless a registered tolerance variant is
  confirmed; **owner decision outstanding**". This is the sharpest single question behind F7, F8 and F25:
  an event printed at the cutoff is either inside or outside the session, and the request's rule is that
  nothing after 05:00 Europe/London may enter the session. It also fixes what "as-of" must mean for any
  consensus archive the owner authorises under OD-1/OD-10.
- **Q-05 / Q-07 / Q-10** are the three partial resolutions; Q-07 fixes verified/unverified separation and
  leaves the per-source age rule open, which is F17's ledger.

### 6.3 The v2 draft's own open decisions (unapproved branch `c029eb080`; `ratification.status: PENDING`,
`ratifies` D-1 and D-2 only)

| D-n | Owner | Question (abbreviated) | Why it matters to these ten |
|---|---|---|---|
| D-1 | Owner | Is the frozen 25-factor book the model this programme is trying to finish, rather than the nine-input H1 contract? Recommendation: yes | Until D-1 is answered the subject of the run is unresolved, so a rating of "excluded" (F21, F22) has no book to be excluded from |
| D-2 | Model definition | Are the 23 stated units and operand depths the ones a checker should enforce? Recommendation: yes | Every depth quoted in the cards - 24 bars (F12), 120/60 returns (F13), 2 prints per leg (F16) - is a **proposal** pending D-2 |
| D-3 | Data collection | Which release calendar closes the event gap and makes band 5 reachable? Recommendation: stage BLS/BEA/Fed schedules with pre-cutoff vintages, twelve highest-impact series | F7, F25; on the draft's own account the calendar rows become populated and the **band-4 cap lifts** |
| D-4 | Owner | Which gold series does F6 read? Recommendation: keep the cached XAU/USD quote as a declared proxy, label it on every row, never substitute for LBMA | F16's gold leg (a declared proxy, not a safe-haven observation) |
| D-5 | Owner | Which instrument is the label the model is scored against? Recommendation: the declared ICE DXY 05:00 endpoint once methodology is verified | F12, F13 (both DXY-shaped); recorded because both cards point at DXY |
| D-8 | Coordinator | What does an absent factor do? Recommendation: an absence with its reason, and an integrity abstention when the six-signal or four-family floor is missed; never a neutral vote | F17's gate and the missing policy repeated in every card |

D-7 (keep TH-1, TH-2, TH-3, TH-5 inherited and labelled, run T1-T3 as variants), D-9 (publish confidence
as null, `NOT_CALIBRATED`), D-10 (fetch the three outcome tapes under an authorised credential) and D-11
(keep the independent-review blocker) are recorded here only because they are the draft's other open
items; none of them is answered and none is acted on.

## 7. Named-missing artefacts (named, never substituted)

### 7.1 The ten synthesis documents behind the adjudication passages

All ten are `origin: hosted_research_store`, `storage: referenced`, `public_download: false`,
`bytes_held: false`, `parent_held: false`, one version each with `bytes: null`, registered 2026-11-10
from package `usd-final-adjudication-20261104` (`source_commit` `ce300a2c`, branch
`research/usd-f2-stage1-20261103`, stage document
`docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md`).
The ids and SHA-256s below are the ones the manifest, `documents.json` and the trace agree on
(`all_match: true`); the bytes are not in this checkout and were not retrieved:

| Factor | document_id | registered sha256 |
|---|---|---|
| F7 | `8625b5dc-0937-4d2b-a275-892f8881cc80` | `5ad24eaf1e3e7ae3b875f311290474bd9763632337083548991016a026ea7308` |
| F8 | `e15d2fb7-9659-4d70-986b-886a35b2cbc6` | `9c5d127e6fe0a8df56bc13a72c6210c38cdc78305beaec0a52a4f74dd1b911a8` |
| F9 | `76212f55-bfde-4784-a5fd-e3e8794dee00` | `4afd50b9c83a0cc54c29b0fc1f4650d3688a16889392a51a5ff3cf500d2c5a86` |
| F12 | `0c65b608-842d-4817-9eca-69cb78061c4c` | `847659c4fc59259be86d2fe75afb3acd887e53afa8b765ac572da1101b0e56ca` |
| F13 | `ab69c64a-49c0-4d78-b312-307f8d7e06a9` | `c3b124e01bf6aa59dbb3d9b1bd906cdaf82f8b778b9233ac899e175a06182103` |
| F16 | `6d44fd4c-5c17-4889-a663-e9f692fb5652` | `2945f9bc1e88934e06aa198d13ba5c66e421b3802bd00fa071b5058c0b52402b` |
| F17 | `07b2542c-6997-49ad-b382-21a470ebb9d7` | `d7f7d1632680ab460e98827cd4ce097ef51c98f9d9d2908188cb7cb62c41fdf2` |
| F21 | `e04b0402-8edb-43d3-98c5-3a9101a08a2e` | `2c4de1988f1fa2c9ce568e5cdcfb81e0ecd0a4a38d3dc2e987aeddd9eb5853a8` |
| F22 | `a3e7bdd6-51bb-4c7d-9316-0871acf38adb` | `e2fd5188d0026134f1c1bbc6ad0351414af5a6cca14bbc84204c613a575d25da` |
| F25 | `f25c5c9e-2b5e-4f67-975d-d1f91cfc8d53` | `80e1f1ed4d636350f046fa4c737a35d53d8c9446053435615eb6c05a37496aa7` |

The adjudication **output** document itself (the stage-3 package that carries the ten diagnoses) is not in
this checkout either; only its manifest (`data/research/usd-session/final-adjudication-manifest.json`,
sha256 `fce682ae8f40d64a629d1868225a6707ec2f86d496a037fa135c097e1c21ba14`) is here. Every adjudication
sentence quoted in section 4 therefore comes from the trace's verbatim passage for that factor, not from
the hosted document.

### 7.2 Documents the trace hashes but this checkout does not contain

Of the nine paths in `trace.json#source_hashes`, five are present here and match byte-for-byte:
`04_RESOLUTION_LOG.md` (`8203953f...`), `09_COLLECTION_EXPANSION_DECISIONS.md` (`47c504e0...`),
`adjudication_review.js` (`ab751921...`), `usd_l1_factor_rulebook_v1.json` (`31d78a68...`) and the
manifest above. Four do not exist in the working tree:

- `config/usd_l1_factor_rulebook_v2_draft.json` (`7ecb64af8925032ef0de91d5cd11f56f81eeda2be7479d7775a7f3da3470ff87`)
  - present only at commit `c029eb080` on branch `docs/backtest-engine-manual-v2`, which is checked out in
  another worktree (`git status` here is clean; nothing was checked out, merged or written). The git blob
  at that commit is `7ecb64af...` and 101,048 bytes, shorter than the on-disk file because the blob is LF
  (see the hash-convention note below).
- docs 24, 28 and 34 (`24_COLLECTION_AND_IMPORT_STATUS_20261210.md` `8516cbf1...`,
  `28_SELECTED_MODEL_RUN_AND_RULE_GAPS_20261210.md` `8befbafe...`,
  `34_EXACT_REMAINING_REQUIREMENTS_FOR_ASTRA_AND_DATA_GATHERER_20261215.md` `04f7aac7...`) - absent from
  this checkout, but present in the canonical worktree `d:/trading-agent-data-gatherer` at the same
  relative path, where the three files hash to those trace values **exactly** (re-checked 2026-12-22).
  Their item and line numbers are therefore read from the hashed documents themselves, not quoted
  second-hand from the trace. 24 and 28 are tracked there (`9bce58d23`, `6d3c7a4b1`); **34 is untracked**
  in that worktree, so the item 5-17 list this document quotes as the owner's remaining decisions exists
  on one machine only and no commit binds the hash the trace records.

**Hash convention (matters for anyone re-checking this).** For the five files that are present here, the
trace's sha256 equals the sha256 of the **on-disk bytes in this Windows checkout** (CRLF), and does *not*
equal the sha256 of the LF git blob returned by `git show HEAD:<path>`; all five were re-hashed both ways
and agree only on the on-disk form. For the v2 draft the reverse holds: the trace value is the LF blob at
`c029eb080`, while the file in the canonical checkout is CRLF on disk. A re-check must therefore compare
like with like, and a mismatch on line endings is not a content mismatch (`git status` reports all these
files clean).

### 7.3 Hosted-store data the ten rows would need and nobody holds

Consensus and first print for 46 stored releases (F7, F25), the ICE BofA HY OAS values (F22), the NY Fed
ACM premium (F21), a positioning/skew/flow series (F16), publishable DXY observations (F12, F13) - none
of these exists in the working tree, and no attempt was made to obtain any of them.

## 8. What this document does not establish, and what was not done

### 8.1 The four things the trace explicitly refuses to establish (`trace.json#what_this_does_not_establish`)

1. That any of the ten unmapped factors has an approved model mapping: **none does**.
2. That the experimental rulebook or the unapproved v2 draft is an approved rule.
3. That PA-1 is signed, a model is selected or a factor rule is ratified.
4. That any evidence is stored, imported or collected.

The request adds the same guardrails from its side (`request.json#what_this_does_not_establish`, 7 items):
no model, executable or rule version is approved; no factor rule is approved; no dataset is current
readiness (v8 delivered privately and not published, the engine last read v3); 25 factors are not 25
sources and an unmapped factor is not optional; no gap is filled, defaulted or carried forward to raise
coverage; **no task has been dispatched and no worker started (recipient dispatch is UNSENT)**; outcome
prices are not factor inputs.

### 8.2 What was actually done in this phase

- Read, in this checkout: `config/usd_l1_factor_rulebook_v1.json`, `backtester/lib/usd_layer1_backtester/`
  `rule_wiring.js` and `adjudication_review.js`, `docs/.../v0.1.2/03_CONFIRMED_SPECIFICATION.md`,
  `04_RESOLUTION_LOG.md`, `09_COLLECTION_EXPANSION_DECISIONS.md`,
  `data/research-library/documents.json`, `data/research/usd-session/final-adjudication-manifest.json`.
- Read, from the temp working set and the request/trace payload: the request v1 (`request.json`,
  sha256 `4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f`), the trace
  (`usd-l1-25f-adjudication-trace-v1`, `as_of 2026-12-20`), the v1 register `oj_dump`, and the sha
  cross-check.
- Read, in the canonical worktree `d:/trading-agent-data-gatherer` only because they are absent here:
  `docs/.../v0.1.2/24_COLLECTION_AND_IMPORT_STATUS_20261210.md`,
  `28_SELECTED_MODEL_RUN_AND_RULE_GAPS_20261210.md`,
  `34_EXACT_REMAINING_REQUIREMENTS_FOR_ASTRA_AND_DATA_GATHERER_20261215.md`; and the v2 draft as the git
  blob at `c029eb080` (branch `docs/backtest-engine-manual-v2`). That worktree carries eight uncommitted
  entries of its own (two modified scripts, a test, and five untracked files including doc 34); none was
  read as a state to report and none was touched.
- Re-hashed `trace.json#source_hashes` against the working tree, the git blobs and the canonical
  worktree (`check_source_hashes.js`, `check_hash_convention.js`, `probe_v2_blob.js` in the temp
  directory): 5 of 9 paths match on disk here, 3 of the 4 remaining match in the canonical worktree, and
  the v2 draft matches as a blob; the one line-ending caveat is recorded in section 7.2.
- All writing was confined to the temp directory `C:/Users/A17/AppData/Local/Temp/p4-research/`: this file
  and the small node scripts used to read the request, the trace and the register.

### 8.3 What was **not** done

- No approval of any rule, mapping, role or vintage; no signature on PA-1.
- No collection, no network retrieval, no storage, no import of any value.
- No dispatch to any worker and no assignment file written.
- No repository file edited, staged, committed, merged or checked out; `git status` clean at
  `dcbc690de`; the v2 draft stayed on its own branch.

### 8.4 Two out-of-scope observations, recorded so they are not mistaken for phase-4 findings

- **Scoring tapes.** `request.json#outcome_prices.markets_on_tape` names
  `backtester/tmp/ftmo_dxy_cash_h1.csv`, `oanda_eur_usd_h1.csv` and `oanda_xau_usd_h1.csv`. None of the
  three is present in **this** worktree (`backtester/tmp/` here holds `btcusd_daily_coinbase.csv` and
  `eurusd_daily_alpha_vantage.csv`); all three are present in the canonical worktree
  `D:/trading-agent-data-gatherer/backtester/tmp/`. They are outcome-scoring tapes only, are never factor
  inputs, and none of the ten rows depends on them.
- **Dispatch.** The request's `dispatch_channel` is UNSENT, with three planned briefs (`G5,G6,G7,G11,G14`;
  `G2,G16,G19`; `G3,G4,G17,G18`) all in state `UNSENT`; the dispatch channel reports
  `can_dispatch_new_work: false`; the request points to `docs/orchestration/UNSENT_BRIEFS_20261220.md` for
  copy-ready instructions, and that file is present in neither this worktree nor the canonical one
  (checked while writing this section).

### 8.5 What would change this assessment

In order of leverage: an owner answer to OD-1/OD-10 (the consensus archive - one answer, two factors);
the t0-stamp rule (Q-13) and A-07, which decide whether an event or a quote printed at 05:00 is
inside the session at all; D-1 and D-2 in the v2 draft, which decide whether the "excluded" and "inactive"
rows have a book to be excluded from and whether any depth quoted here can be enforced; and written
rights answers for `ice_hy_oas` (OD-9) and `ftmo_dxy` (Q-01), the two permissions this checkout shows as
open. Until any of them lands, the honest state of all ten rows is the one recorded above: **unmapped,
zero eligible sessions, absent rather than zero, and no approved rule.**

Housekeeping, not an assessment change: doc 34 - the list the OD column paraphrases - should be committed
in the worktree that holds it, because today it exists only as an untracked file (section 7.2).
