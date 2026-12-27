# Astra cohort expansion — the 88-date prepared request, 2026-12-27

Status: DIAGNOSTIC_ONLY, research only. **Prepared, not sent at the close of this prep.** No model was called,
no workflow was registered, no paid request was made, no dashboard page was changed. One paid request was
ready for an explicit go-ahead, and two findings below decide what that request should carry. (The owner
clicked Execute later the same day: execution 8310, §11 last bullet, and `ASTRA_COHORT_RESULTS_20261227.md`.)

## 1. What the owner asked for and what this note answers

The priority was the expanded independent Astra comparison against the original Equal-Weighted
Programmatic Baseline over the Data Gatherer's five balanced 32-correct / 32-incorrect directional
cohorts. This note delivers the first five of the eight steps and reports where the other three stand.

| step | state |
| --- | --- |
| 1. the verified 88-date cohort manifest | **obtained**: found in the Data Gatherer's private store, committed here with its digest |
| 2. the most complete verified dataset, with eligible observations from the improved candidate | **resolved with a finding**: the candidate's extra readings are all stale under the frozen age bound, so none is eligible |
| 3. Astra with the complete final 25-factor adjudication | prepared: the adjudication is carried whole in the prompt, no voting rule, prediction or outcome |
| 4. reuse purchased assessments only where the payload is identical | **tested**: none of the 64 can be reused, for a reason this note names |
| 5. confirm the API cost and prepare the workflow | **done**: one request, about $1.11 to $1.28, workflow built and disabled |
| 6. accuracy across five markets, five conviction bands, completeness, trade days, abstentions | builder to be written once the answers exist |
| 7. the simplified Full L2L 5R and Half L2L 3R tests | **5 of the 88 mornings** fall in the 41 sessions the archived ladder can price; offline simulation after the run, on those 5 only |
| 8. integrate into the Backtest Results page without overwriting anything | not started: there is no result to publish yet, and one page change at a time |

## 2. The cohort manifest

Found at `D:/trading-agent-data-gatherer/.local/cohort-analysis-20261227/usd-l1-cohort-manifest-v1.json`,
built by the Data Gatherer's `analyze.js` / `verify.js` on 2026-12-27, 46 of 46 checks passing. Copied
byte for byte into this checkout as `data/usd-layer1-inputs/usd-l1-cohort-manifest-v1.json`
(132,941 bytes, sha256 `e27d4849b0968daa97304ab87587d83356eb7d8b233e58c08149ba366f272b9b`).

- 88 union dates, date-deduplicated across markets: the ten cohorts are five markets × hit / miss, 32
  dates each, drawn from the frozen version 12 frame of 109 engine directional calls.
- exposure of the 88: **64 already answered by Astra in execution 8308**, **16 drawn by Astra V1** on a
  different payload, **8 never put to any Astra challenger**.
- the manifest also names the 17 trade-answering mornings of the frame, of which 14 fall inside the union.
- its own limit, kept: this is not a fresh blind test — only the 8 new dates are unseen.

## 3. The payload built for the 88 mornings

`data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-pack.json` (342,478 bytes, sha256
`8399519bea6f6cbdea8de3d789145d132ffa5e593ece28e6085a3d1668df92fc`), from sealed dataset version 12
and the verified adjudication, by the identical blinding rules the V2 pack used: the same 24 fields in
the same order, values rounded to twelve significant digits, the age of every reading in business days,
the absent-field list, the staged-calendar flag and the FOMC label at the cut-off. Session ids S01 to
S88 by a committed digest, so a number says nothing about the date or the cohort.

- 88 mornings × 24 fields = 2,112 cells: **1,938 supplied, 174 absent**; 43 mornings complete, 45 with
  a gap. That is the same 24-field evidence the engine run itself reads.
- absent by field: `broad_dollar_d5_pct`, `broad_dollar_d1_pct`, `usdjpy_d1_pct`, `usdchf_d1_pct` 41
  each (164 cells), `nasdaq100_d5_pct` 6, `nasdaq100_price` 2, `fx_eurusd_momentum_1s_pct` 1,
  `fx_usdjpy_momentum_1s_pct` 1.

## 4. Finding one: the improved candidate closes nothing that is eligible

The owner was told the Gatherer's phase 20 candidate "resolves 124 of the previous 136 missing
observations". Read against the frozen rulebook, it resolves none of them:

- on the 88 mornings the sealed dataset leaves **174 cells absent**; the candidate offers a finite value
  for **164** of them (116 of those on the 64 purchased mornings — the same 124 of 136 figure the input
  audit reported, on the wider frame);
- every one of the 164 is a broad-dollar or USD-cross H.10 reading dated **5, 6 or 7 business days**
  before its morning (68, 92 and 4 readings), against the **4-business-day bound** the frozen rulebook
  declares for those four fields (`config/usd_l1_factor_rulebook_v1.json#age_profiles.fred_daily`);
- that bound is not this lane's invention: the sealed engine withholds those same four fields on 222 of
  the 521 sessions at exactly those ages (`execution.fieldsOf().withheld`), which is why the cells were
  empty in the first place. A weekly H.10 print cannot be newer than 4 business days on a Monday or a
  post-holiday Tuesday;
- so **0 of 164 candidate readings is eligible**, and 10 further absent cells the candidate does not
  fill at all.

Recorded cell by cell in `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-candidate-eligibility-v1.json`
(73,829 bytes, sha256 `0cca69d36407406cd6ce71e23870f181630f8959608f8735cfb1655199fc16cd`) with the
observation date, the age, the declared bound and the verdict for each. No candidate value was written
into any payload. `--gatherer-pack` reads the private pack through its pinned digest and never copies a
value into a committed file.

## 5. Finding two: the purchased payload anchored four lookback fields on the sample order

The reuse test the owner asked for — reuse a purchased answer only where the payload is identical — was
run by rebuilding all 64 purchased mornings from sealed version 12 and comparing each session byte for
byte with the session execution 8308 carried (`selection.reuse.rows`). **0 of 64 is identical.** The
cause is one line in the V2 build:

- `build_usd_llm_challenger_v2_workflow.js` called `execution.fieldsOf(loaded, sampleDates)` with its
  64 sample dates. `fieldsOf` treats the list it is given as the session calendar, and its lookbacks
  index that list. The engine run calls `execution.fieldsOf(loaded, execution.sessionsOf(loaded))` —
  the 521 sealed sessions;
- so on the purchased payload, `vix_d5_chg` is the change against the VIX level five **sampled**
  mornings back, `fx_eurusd_momentum_5s_pct` the cut-off close against five sampled mornings back, and
  the two one-session momentum fields the change against the previous sampled morning — a gap of days
  or weeks, not one session;
- the other 20 of the 24 fields match the engine's own values on all 64 mornings;
- mornings differing from the session-calendar reading: `vix_d5_chg` **64 of 64**,
  `fx_eurusd_momentum_5s_pct` **64 of 64**, `fx_eurusd_momentum_1s_pct` **51 of 64**,
  `fx_usdjpy_momentum_1s_pct` **51 of 64**. On 13 mornings the one-session momentum happens to be the
  same value; on the first five sampled mornings the two five-session fields were absent on the
  purchased pack and are present on this one.

What this means for the plan, plainly:

- the 64 purchased answers were given on a payload where four of the 24 fields were not the changes the
  adjudication and the field definitions describe, so they cannot be reported as "the same evidence" as
  a corrected payload;
- under the owner's rule they are therefore **not reused**, and the request carries **all 88 mornings**
  rather than the 24 unassessed ones. The 88-morning request replaces the 64-answer arm rather than
  topping it up. Cost: one request either way, about $0.20 of prompt more;
- the purchased results stay on the record as bought (`usd-llm-challenger-v2-results-v1.json`, the
  54-balanced 35.90 % and the 64-extended 34.04 % are unchanged and nothing is recomputed or withdrawn).
  This note records the defect; it does not rewrite the past result;
- the fix is one argument: the cohort pack is built from `fieldsOf(loaded, sessionsOf(loaded))`, the
  same call the engine makes. Nothing else about the payload changed.

## 6. The prepared request and its cost

- Design record: `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-selection.json` (204,367 bytes,
  sha256 `69e07bff3b5e8b313f4a011bfeef57bfa0fea64d715afd682cacdb2dcb6afdae`) — the 88 mornings, their
  exposure, their cohorts, the per-morning payload digest, the reuse rows, the chronological lookback
  verification (added 2026-12-27, §11), the candidate finding, the answer rows (engine answer plus the
  five market outcomes per morning) and the ladder overlap. The pack the prompt is built from is
  byte-identical to the one this section first pinned (342,478 bytes, same digest), so the prompt digests
  did not move when the verification block was added.
- Workflow: `automation/n8n/usd-llm-analysis-challenger-v2-cohort.workflow.json` (335,819 bytes, sha256
  `e881dc8b96e8c15e6991266feee9c08040f16bbbd2224687857fb9ff2dbcecc9`) with its manifest — inactive, one
  manual trigger, one OpenAI node (`gpt-6.3-astra`, Responses API, reasoning effort high, built-in tools
  off, no retry), no answer key, no scoring node, no schedule, no webhook, no write.
- Prompt: 287,199 characters (system 2,969 + user 284,230), the final 25-factor adjudication whole
  (140,219 characters), 88 anonymised mornings, no date, no engine answer, no outcome, no voting rule.
- **Cost, one request**: the V2 request measured 74,137 input tokens and 7,960 output tokens for
  251,908 characters and 64 mornings, $1.059764 at $10/M cache-write, $8/M plain input and $40/M
  output. At the same character-to-token rate this prompt is about 84,500 input tokens and about
  10,950 output tokens: **$1.11 at the plain input rate, $1.28 at the cache-write rate**. Budget
  **about $1.30 for one request**. The exact figure is in the usage block the run returns.

## 7. What was needed before the request can go — answered 2026-12-27

1. **The go-ahead for one paid request of about $1.30 over the 88 mornings — YES**, given 2026-12-27:
   "Proceed with the single $1.30 Astra request covering all 88 mornings." Workflow registered inactive
   and waiting for the one click (§11).
2. **How the 64 purchased answers should be reported — keep them as a separate, labelled arm**, given
   2026-12-27: "Preserve the previous 64 assessments as a separately labelled historical experiment."
3. **Whether the frozen rulebook's 4-business-day bound is to be revisited — NO**, given 2026-12-27:
   "Retain the existing four-day data-age rule so that Astra and the original baseline are assessed on
   equivalent information." The 164 candidate cells stay absent on both arms alike.

## 8. What happens after the answers exist

- **first and on its own**, a results builder: the completed 32/32 directional comparison across all
  five markets for the engine and Astra, the five conviction bands, trade-approved accuracy,
  abstentions and matched-date accuracy, over the ten balanced cohorts — the same five-market scoring
  the V2 report used. The owner's instruction of 2026-12-27 is that the ladder does not delay this;
- the 64 purchased assessments stay beside it as a separately labelled historical experiment ("V2 as
  purchased, four lookback fields sample-anchored"); they are not merged into the 88-morning arm and
  their published numbers are untouched;
- the simplified Full L2L 5R and Half L2L 3R comparison is **not** run here in its old form: the owner
  reports the Data Gatherer is resolving the expanded mathematical L2L implementation separately and it
  will be applied to these Astra predictions afterwards. The 5-morning overlap inside the 41 archived
  sessions (2026-10-05, 2026-11-02, 2026-11-06, 2026-11-12, 2026-11-19) is recorded for that later
  application;
- one additions-only entry on the Backtest Results page once the results are verified, so nothing
  already published is overwritten; that is a separate page change and waits its turn.

Two counts the comparison will be read against, both on the engine arm of the 88 from the sealed run:
14 of the 88 mornings are trade-answering mornings, and the engine's own bands are 1: 13, 2: 52, 3: 20,
4: 3, 5: 0. The ladder overlap is thin: only 5 mornings (2026-10-05, 2026-11-02, 2026-11-06, 2026-11-12,
2026-11-19) sit inside the 41 sessions the archived ladder prices, so the L2L mechanics can be quoted on
those 5 and on nothing wider from this frame.

## 9. Verification

| check | result |
| --- | --- |
| `node scripts/prepare_usd_llm_challenger_v2_cohort.js --check` | ok: design record 204,367 B, pack 342,478 B, 88 mornings, 0 reused, 352 lookback readings matched, 0 mismatches |
| `node scripts/build_usd_llm_challenger_v2_cohort_workflow.js --check` | ok: workflow 335,819 B (digest unchanged), prompt 287,199 chars, cost band $1.11–$1.28 |
| `node scripts/build_usd_llm_challenger_v2_workflow.js --check` | ok: the V2 workflow is untouched, 393,234 B, same prompt digests |
| `node --test tests/usd_llm_challenger_v2_cohort.test.js` | 12 of 12 pass |
| the five existing challenger suites | 55 of 55 pass |
| registration (2026-12-27) | cohort workflow `d4bZMtPctf0q2dh2`, `active: false`, read back node for node and connection for connection; n8n reports no execution |
| what was NOT done at the close of the prep | no paid call, no dashboard page change, no candidate value in any payload |

## 10. Not claimed

- no verdict, edge, factor approval, order or position; this is a diagnostic over five balanced cohorts;
- no fresh blind test: 80 of the 88 mornings have been seen by an Astra challenger, only the 8 new ones
  have not;
- no claim that the 88 mornings are the smallest possible union; that is the Data Gatherer's design and
  its manifest states the alternatives it rejected;
- no claim that the purchased 64 answers are void: they are what was bought, and the defect is recorded
  against their payload, not rewritten into their result;
- no claim that the age bound is wrong; it is the frozen rulebook's, and it is applied to both arms.

## 11. The owner's go-ahead, the chronological check and the registration (2026-12-27, later)

- **The owner answered all three questions**: one paid `gpt-6.3-astra` request of about $1.30 over the
  88 mornings approved; the 64 purchased assessments kept as a separately labelled historical
  experiment; the 4-business-day data-age rule retained so both arms are assessed on equivalent
  information; the completed five-market 32/32 comparison delivered first; the ladder left to the
  Data Gatherer's expanded mathematical implementation, to be applied to these Astra predictions
  afterwards.
- **The chronological check he asked for** is `lookbackAnchorsOf` in
  `lib/layer1_backtesting/usd_llm_challenger_v2_cohort.js`, run by the prep script, recorded in the
  design record as `lookback_verification` and asserted in `tests/usd_llm_challenger_v2_cohort.test.js`.
  It recomputes the four fields that are computed from a dated series — `vix_d5_chg`,
  `fx_eurusd_momentum_1s_pct`, `fx_eurusd_momentum_5s_pct`, `fx_usdjpy_momentum_1s_pct` — straight off
  the raw sealed records (the VIX level series by session date; each tape's cut-off close), at the
  position each definition names in the **complete sealed session calendar of 521 sessions**, and
  compares with the reading the pack carries. **Result: 352 readings checked (88 mornings × 4 fields),
  352 match, 0 mismatch**, none outside the calendar's lookback. The other 20 fields are read straight
  off sealed records and do not depend on the date list at all; the reuse test already showed them
  identical on all 64 purchased mornings.
- **The check is not vacuous**: the same arithmetic anchored on the mornings in their own order would
  differ on **352 of the 352 readings**, and a pack with one value nudged by 0.01 fails it — the test
  does exactly that. The pack itself did not change: 342,478 bytes on disk, same digest, same prompt
  digests (system `05e01e28…`, user `f9d5cf48…`); only the design record grew, to 204,367 bytes.
- **Registered, inactive, nothing executed**: the cohort workflow was created through
  `scripts/n8n_api_call.ps1 -Action CreateWorkflow` (body without the read-only `active` key) as **id
  `d4bZMtPctf0q2dh2`**, name "USD LLM Analysis Challenger V2 - cohort expansion (disabled, manual,
  research only)", `active: false`, version id `89a79bac-730c-4a31-b2f8-87ac13f6de3e`, URL
  `https://silver17.app.n8n.cloud/workflow/d4bZMtPctf0q2dh2`. `GetWorkflow -Full` came back with all
  eight nodes, every parameter, credential, `retryOnFail: false`, position, connection and setting
  equal to the committed file — the only differences are the node ids n8n generates itself. The
  manifest now reads `workflow_id: d4bZMtPctf0q2dh2`, `deployment_status: REGISTERED_INACTIVE` (9,978
  bytes, sha256 `b885ddf345fdf42e8409474a41ca8ca9cf76c470acfc8243caa4a6480491ea48`); the workflow file
  is byte-identical (335,819 bytes, sha256
  `e881dc8b96e8c15e6991266feee9c08040f16bbbd2224687857fb9ff2dbcecc9`).
  `ListExecutions workflowId=d4bZMtPctf0q2dh2` is an empty list: **no paid call has been made.**
- **What is waiting**: one click on Execute in n8n, because the public API has no run endpoint for a
  manual trigger. After it: read the execution back, save the `Hand back the answers` item as the
  capture, build the 88-morning compare record and the directional comparison, then the
  additions-only page entry.
- **Sent and answered (later on 2026-12-27)**: the owner clicked Execute at 23:15:27Z; execution **8310**
  finished in 120.3 s with every node success, one request, 88,656 input and 10,301 output tokens,
  **$1.298594** (about $1.30). The answers, the run record and the completed 88-morning comparison are
  in `ASTRA_COHORT_RESULTS_20261227.md`; the additions-only page entry is the one step still waiting.
