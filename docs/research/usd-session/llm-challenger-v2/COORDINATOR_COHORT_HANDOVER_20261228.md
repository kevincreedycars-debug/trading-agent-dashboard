# Handover: the 88-morning Astra cohort artefacts and the next evaluation, 2026-12-28

For the Coordinator, the dashboard line, the Data Gatherer and the owner. Three files were prepared on 2026-12-28
from the completed paid request (execution 8310) and the committed cohort report. None of them runs anything,
calls a model, spends anything, touches the dashboard or rewrites a published figure.

## What was prepared

| file | builder | bytes | sha256 |
| --- | --- | --- | --- |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json` | `scripts/build_usd_llm_challenger_v2_cohort_results_v1.js [--check]` | 311,602 | `54c5aa4c6cfa80474ca340d0c75f908e4dde474316b232289f931ac203c21d91` |
| `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-assessment-export.json` | `scripts/export_usd_llm_challenger_v2_cohort_assessments.js [--check]` | 216,909 | `1f98836975be9be4f36270a1160ba0be1fdefc6a0c695bf375ae0ff67374d753` |
| `data/usd-layer1-inputs/usd-llm-challenger-v3-all25-evaluation-spec-v1.json` | `scripts/build_usd_llm_challenger_v3_all25_spec.js [--check]` | 30,183 | `c3499382bf5d098d93fe616ebe685e79580c97e389216d9c7ea5bbd9cf4f7561` |

Each builder reads only committed files (the cohort report, the cohort selection, the run record, the frozen
rulebook, the published results) and each rebuilds byte for byte under `--check`. Tests:
`tests/usd_llm_challenger_v2_cohort_results.test.js`, 13 of 13 pass; the nine challenger suites with it, 95 of 95.

## 1. Dashboard line: the additions-only Backtest Results page entry

1. Load `usd-llm-challenger-v2-cohort-results-v1.json` as a second optional arm beside the existing
   `usd-llm-challenger-v2-results-v1.json`. The existing file is untouched — 13,224 bytes, sha256
   `cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb` — and the new file records that pin.
2. Its shape is the contract's own (`docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md`
   section 2): `schema_version`, `status: published`, one engine block with `engines[0].id =
   "astra_v2_cohort_expansion"`, `l2l: null` (the page prints "no trade"), `headline`, `cohorts` (ten balanced
   32/32 comparisons), `conviction` (bands 1–5), `trades` (both arms' trade-approved accuracy), `abstention`,
   `completeness`, `agreement`, `sessions` (the 88 per-morning assessments).
3. Wire it additively: a second optional fetch, a filter on the new engine id, a new engine-filter option
   labelled as the 88-morning cohort expansion. Do not re-use the `astra_v2` id, do not merge the two arms and
   do not touch the sealed engine's figures.
4. Keep the browser suite green (`node scripts/test-local.js browser`) and add an assertion that fails if the
   page drops the cohort block or blends it with another arm. If the dashboard workstream has an open page
   change, prepare and wait — one writer on the page at a time.
5. Nothing on the page was changed by this lane. The preview is `node scripts/research-library-server.js
   --serve-repo` from the dashboard-design worktree once the wiring is done.

## 2. Data Gatherer: the session-level directional export for the expanded L2L

- `usd-llm-challenger-v2-cohort-assessment-export.json` (schema
  `usd-l1-llm-challenger-v2-cohort-assessment-export-v1`) carries 88 `per_session` rows. Engine side, in the
  sealed executable record's field names, read from the cohort selection's answer key (`outcome`, `direction`,
  `band`, `net_score`, `failed_checks`, `usable_signals`, `usable_families`, `gate`, `gate_value`,
  `calendar_staged`, `trade`); challenger side under `challenger` (`direction`, `band` = conviction, `trade`,
  `key_factors`, `counter_narrative`, `rationale`, `abstention_reason`); the five market outcomes on every row
  so either arm can be scored offline with one side rule.
- `l2l` block: status `DEFERRED_TO_EXPANDED_IMPLEMENTATION`, `simplified_ladder_run_here: false` (the old
  Full 5R / Half 3R rules are recorded as not run), side rule and arming from
  `lib/layer1_backtesting/usd_llm_challenger_v2_l2l.js` (`BULLISH` dollars → short every USD-quoted lane,
  `BEARISH` → long, `NO_CALL` → nothing armed; `first_per_pair`), gates `directional` (primary) and `trade`
  (secondary), lanes `EURUSD`, `XAUUSD`, `NAS100`, `BTCUSD`, DXY as benchmark only.
- Ladder eligibility: 41 archived-ladder sessions; the overlap with the 88 mornings is **5**: S20 2026-11-02,
  S29 2026-11-19, S31 2026-11-06, S51 2026-11-12, S84 2026-10-05, each with both arms' direction and trade
  answer in `l2l.overlap_sessions`. The 5 are recorded for comparison, not scored here.
- What is asked of the Data Gatherer: apply the expanded mathematical implementation to these 88 predictions
  and return results as their own arm, never merged with the engine's sealed run or the 64-morning purchased
  arm. If the implementation needs a different field name or a wider lane list, send the request back to this
  lane rather than editing the export. No tape was read and no simulation was run here.

## 3. Owner: the next Astra evaluation, specified and not executed

- `usd-llm-challenger-v3-all25-evaluation-spec-v1.json` (schema
  `usd-l1-llm-challenger-v3-all25-evaluation-spec-v1`, `status: PREPARED_NOT_RUN`, `executed: false`) and its
  reading note `ASTRA_V3_ALL25_EVALUATION_SPEC_20261228.md` in this folder.
- Requirement: `factor_views` on every morning, keyed by exactly the frozen rulebook's 25 factor ids, each with
  a `stance` from the role's own vocabulary and a 5–25 word `note`; a missing, unknown, duplicated or
  out-of-vocabulary view fails the whole reply and nothing is repaired.
- Cost band from the measured execution 8310 (88,656 in / 10,301 out, $1.298594): $2.18–$3.23 for one request,
  budget $3.25, hard cap $4.00. No workflow was built or registered, no prompt generated, no call made.
- On the owner's go-ahead: build the workflow in the cohort style with a validation node that enforces 25/25,
  register it inactive, read it back, then one manual click. The word "V3" is a proposal; the owner names it.

## Verified, and not done

- Verified: three builders rebuild byte for byte (`--check`); 13 of 13 new tests pass; 95 of 95 challenger
  tests pass; the results file records the published 64-morning arm's bytes and digest and leaves it untouched.
- Not done: no n8n call, no paid request, no dashboard change, no file outside this checkout, no change to the
  cohort report, the cohort selection, the run record or the published results.
- Not claimed: no edge, no approval, no position; the 88 mornings are preselected and 80 of them have been seen
  by an Astra challenger before; the cost band is an estimate off one measured request.

