# Required Inputs window — five bounded questions (2026-12-23) — UNSENT

Prepared 2026-12-23 while the Data Gatherer executes assignment `usd-25f-collection-002`.
**This note is UNSENT.** The canonical register (`D:/trading-agent-data-gatherer/docs/orchestration/projects.json`)
has no row for a required-inputs worker, and the file mailbox is a submission-and-reply channel that starts no window.
The questions are recorded here so the answer can be given in one pass and cited, not so a second channel is opened.

Research only. Nothing here approves a rule, signs a PA-1, runs a backtest or asks for a purchase.

## What was resolved from the completed research already (no answer needed)

- The nine declared inputs the engine validates against are the published input status with H1-A01, H1-A02, H1-A03
  and H1-A04 applied: the sealed dataset version 9 validates nine of nine bundles and 306 of 521 mornings pass every
  rung (`data/usd-layer1-inputs/usd-25f-v9-engine-connection-v1.json`, built by
  `node scripts/build_usd_25f_engine_connection.js [--check]`).
- The ten unmapped targets are mapped by the window's own Phase 4 return
  (`36_PHASE4_DECISION_READY_TEN_UNMAPPED_20261221.md`, 62,728 B, LF-normalised sha256 `bb96ddd0…401d1b0d`), which
  `usd-25f-factor-resolutions-v1.json` cites as its binding research. Its per-factor dispositions are recorded: six
  factors answered by research (F8 source staged, F9, F13, F17, F21, F22), four handed back to the owner (F7, F12,
  F16, F25).
- The owner decisions that remain open are listed in `USD_25F_OWNER_DECISIONS_20261223.md`: 12 board cards waiting
  on the owner and 9 gating decisions still `decision: null` (D1–D5, D9–D11, K-3M-CONVENTION). Three are decided —
  D6 on 2026-12-07, and D7 (the gold instrument) and D8 (the equity instrument) by the five approvals of 2026-12-24,
  which settle an instrument, a label, a scope and no-cost enquiries only: none of the five confirms a data right,
  ratifies an amendment or moves a factor.

## The five questions

1. **The register's status column predates December.** `requirements.register.json` is dated `updated_at: 2026-12-01`
   and still reads 36 `UNRESOLVED`, 25 `FIXED`, 1 `CONDITIONAL` (CH-F20) over 62 rows — including rows whose answers
   are now on record in this repository (CH-F6 gold proxy H1-A03, CH-F11 dollar-index substitute H1-A01, CH-F4 real
   yield H1-A02, CH-F23/CH-F24 calendar CAL-RULE-2 H1-A04, CH-F9/CH-F17 `FIXED`, CH-F13 inactive). Should the register
   be refreshed to cite those records, and if so by which window? No row is edited here.
2. **Which UNRESOLVED rows are model rules rather than data?** The register's own statements read as definitions, not
   collection, for `X-06` (frozen constants, coefficients, thresholds, extractor versions), `X-07` (samples, splits,
   holdout, warm-up), `X-09` (purge/embargo), `X-10` (multiple-testing rule), `X-11` (DELTA_MIN, equivalence margin,
   coverage floor, calibration), `TGT-03` (the EPS_LABEL band) and `X-12` (shadow-collection issue/expiry/cohort).
   `X-06`, `X-07`, `X-11` and `TGT-03` are the four names `scoring_eligibility` carries as scoring blockers. Confirm the
   split, so each row is routed once — an owner PA-1 item, a collection item, or a closed question — instead of being
   carried as unresolved by both lanes.
3. **Does anything in the register contradict the Phase 4 dispositions?** For example CH-F13 reads `UNRESOLVED`
   where the resolutions record reads `resolved_inactive`, and CH-F9 / CH-F17 read `FIXED` where the resolutions
   record treats them as read-through. Which record governs when the two disagree?
4. **Can F17's seven-clock to state mapping (A-14) be produced from the register,** or is it a model-definition
   question for the owner? `lib/layer1_backtesting/usd_25f_quality_ledger.js` is built and takes the mapping as an
   input; if the register already names the clocks and the forced states, the mapping can be derived rather than
   asked for.
5. **Does the required-inputs checklist name any factor the collection table has settled?** The checklist reads the
   engine's own declared inputs; the 25-factor table (`usd-25f-factor-collection-table-v1.json`, 25 factors; its six
   tasks DQ-09..DQ-14 were closed on 2026-12-24, their filings accepted and the merged inputs staged into dataset
   version 10) reports 15 factors with declared inputs and 10 without. If the checklist's copy of the same list
   disagrees, the disagreement should be recorded rather than resolved in two places.

## Boundaries

- No answer needed from this window approves a rule, an instrument or a source; those stay with the owner list.
- No file owned by the Required Inputs window is edited from here, and no register row is moved.
- The engine's reading of v9 and the 25-factor intake are derived, read-only artefacts; they are unchanged by any
  answer to these five questions.
