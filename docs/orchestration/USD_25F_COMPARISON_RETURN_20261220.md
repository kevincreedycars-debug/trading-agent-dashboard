# USD 25-factor Phase 3 return — private inventory comparison, adjudication trace, timing fixtures

**Date:** 2026-12-20. **Research only.** No collection, no H1 rerun, no score, no call, no PA-1 signature and no
approval. `NO_APPROVED_READER` stays visible. The private comparison is **not** an engine receipt.

## Deliverable

- Request: `data/usd-layer1-inputs/usd-25f-collection-request-v1.json`
  — `usd-25f-collection-request` v1, fingerprint
  `4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f`.
- Private comparison (gitignored, not committed):
  `D:/trading-agent-data-gatherer/.local/usd25f/out/usd-25f-inventory-comparison-20261220.json`
  sha256 `2fd9b1977d84b2a28748be30d55918890900da63b0449c27db20eede8c8cb30a`,
  with a human-readable table beside it at
  `D:/trading-agent-data-gatherer/.local/usd25f/out/usd-25f-inventory-comparison-20261220.md`
  sha256 `da2748f96e247335f44019e95f8d95c9992564fe0f0a223a4243023a8e9de8c9`.
- Rebuild/check: `node scripts/build_usd_25f_inventory_comparison.js` and `--check`.
- G8/G9 trace: `data/usd-layer1-inputs/usd-25f-adjudication-trace-v1.json`
  (10 unmapped factors, F21 role and vintage, 2 supported requirement/input mappings; zero approved model mappings).
- Briefs: `docs/orchestration/UNSENT_BRIEFS_20261220.md` now holds four UNSENT briefs, including
  `usd-25f-research-adjudication-001 v1`; start prompts are in `docs/orchestration/START_PROMPTS_20261220.md`.

## What the comparison contains

- 521 dated starts at 05:00 Europe/London (`GMT` 221, `BST` 300), each with the eligible/blocked state and reason
  code for each of the nine inputs; no raw market value is copied.
- 25 factor rows: factor, mapping/quarantine, required observations or internal rule, declared and held source,
  usable dates, unverified dates, missing dates with reason counts, blocker codes, owner and next action.
- Verified claims: 80 observations (9 data_feed, 2 model_rule, 69 data_feed_requirement; 10 shared),
  16 distinct source ids (all proposed; 0 accepted; 0 factors ready), 62 requirements (25 by chain, 37 without).
- 80 grouped work items (22 unverified, 58 missing; 10 shared), 0 reused, 0 downloads. Existing v8 evidence is
  recorded as unverified because it predates this fingerprint and permission/clock/vintage stay unverified; the
  D1/D4 evidence is preserved and not reused as a factor value.
- Environment: credential variables absent in this process; `scripts/config/credential-manifest.json` absent in
  both worktrees; Supabase/n8n checks named with the responsible host. The six stored shared-store packages are the
  2026-12-03 recorded read, not a live check (G14).
- Outcomes kept separate: 3 tapes on the run record, 4 markets listed absent, 486 sessions with an outcome,
  35 (2026-10-13..2026-11-30) without; G13 stays open.

## One example traced through real existing evidence (F1 / VIX)

- Request F1 requires `input:vix`: Cboe VIX spot close, 05:00 Europe/London cutoff, max age 96h, min operands 1.
- Held v8 bundle `.local/usd25f/dataset/h1-v8/vix.json` records source Cboe, instrument VIX spot close, 521
  records, 0 blocked, receipts 0; the preserved capture is Cboe `VIX_History.csv` (sha256 `ed206c6b…`, rows
  1990-01-02..2026-12-07).
- Validator cells `.local/usd25f/out/validation-v8-cells.json`: vix 521/521 eligible, first session 2024-12-02
  eligible with no reason code; comparison dated row 2024-12-02 has `cutoff_at_utc` `2024-12-02T05:00:00.000Z`.
- Factor coverage gives F1 521 eligible / 0 missing, reason codes `PERMISSION_UNVERIFIED` and `VINTAGE_UNVERIFIED`,
  `factor_ready: false`. The comparison keeps F1 at `usable_dates` 521 for the existing observation but
  `unverified_dates` 521, missing 0; work item `work:input:vix` is `unverified`, shared by F1, F14 and F15;
  reused 0; next action records permission/clock evidence and the approved rule before it may vote.

## Blockers recorded, not resolved

- G2/G8/G9/G10/G13/G16/G19 remain open as recorded in the request; the trace states the smallest decision for each
  of the ten unmapped factors and does not sign PA-1 or promote a draft.
- The historic H1 521-run test discrepancy is documented at
  `docs/orchestration/KNOWN_TAPE_DISCREPANCY_20261220.md`; no H1 record or tape was changed.
- The unrelated research-library browser test still fails on a stage registry hash mismatch; no file in that area
  was changed by this pass.
