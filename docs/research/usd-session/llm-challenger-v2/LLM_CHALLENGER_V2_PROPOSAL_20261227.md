# USD LLM Analysis Challenger V2 - proposal for approval, 2026-12-27

Status: **SUPERSEDED IN PART by the owner's build instruction of 2026-12-27 and the built workflow.** This note
is kept as the proposal that was put for approval; what was built is
`LLM_CHALLENGER_V2_BUILD_20261227.md`. Where this proposal differs from the build, the build follows the owner's
instruction: the payload carries the registered research adjudication **whole** (not the projected
`factor_guidance` block), the sample is the **whole 64-morning pool** with a **balanced primary subset of 54**
(not 32), the answer contract adds `counter_narrative`, and the four testing conditions include both L2L
simulations through an offline export. Branch `research/usd-llm-challenger-v1-20261227`; V1, its sample,
workflow, manifest, notes and execution 8307 stay as recorded. The audit behind the proposal is
`LLM_CHALLENGER_V1_PROMPT_AUDIT_20261227.md`.

## What V2 is for

V1 handed Astra the frozen rulebook (votes, equal family weights, deadband, band lookup, trade
formula) and its answers followed it. V2 asks the same kind of question without the recipe: the same
point-in-time inputs on a fresh, prespecified set of sealed mornings, with the research programme's own
factor adjudications as guidance and no scoring formula anywhere in the message, so the answer is the
model's own macro read, its own conviction, its own trade view and its own abstention, scored by the
same outcome rule as V1.

## What changes, and what stays

Stays, unchanged:

- the sealed dataset (series `usd-l1-london-pit-conditional` version 12, seal `h1-v12`) and the
  05:00 Europe/London cut-off;
- the 24 supplied fields, their definitions and proxy notes, the observation ages, the absent fields,
  `release_calendar_staged`, and the `fed_bias_at_cutoff` label: the same information per morning;
- the blinded session shape, the date/forbidden-key/whitelist guard on the prompt, the blinding order,
  the answer key held only inside the compare node;
- the model and call shape: `gpt-6.3-astra`, OpenAI Responses API, high reasoning, no tools, one
  request per execution, manual trigger only, workflow registered inactive;
- the outcome scoring: DXY primary, one polarity and one flat band on both sides, identical benchmark
  set and Wilson lower bounds, `DIAGNOSTIC_ONLY`, no verdict;
- the reporting of corrections and retentions against the engine's own misses and hits.

Changes:

- the prompt: no `adjudicator` block, no rulebook, no band lookup, no trade formula, no vote rules,
  no family weights, no deadband, no gate numbers, no interaction rules. In its place a
  `factor_guidance` block projected from the registered adjudication review;
- the answer contract: conviction measured on the analyst's own 1 to 5 scale, trade answered by the
  analyst rather than derived, and an explicit `abstention_reason` on every NO_CALL;
- the sample: a fresh, prespecified, untouched draw from the same frame, excluding V1's twenty, from
  a new committed seed, with no outcome stratification;
- the report: abstentions reported as a first-class line (count, rate, reasons, cover) beside the hit
  rates, and the engine's accuracy on the same mornings reported as a measurement rather than a
  design.

## The prompt boundary

### System message (draft, to be frozen by digest)

> You are the USD LLM Analysis Challenger V2, a blinded research forecaster.
>
> You receive anonymised weekday mornings labelled S01 onward, drawn from a sealed research dataset.
> For each morning you are given only the point-in-time inputs that were supplied at its 05:00
> Europe/London cut-off: the observation values, the age of each reading in business days, whether a
> release calendar was staged, and the FOMC statement label that had been released at or before the
> cut-off. The calendar date of each morning, every later market outcome and every other forecaster's
> answer are withheld. Do not guess dates or years, do not use outside knowledge of what markets did,
> and do not treat one session as evidence about another.
>
> For each morning reach your own view of the US dollar against its main peers over the following 24
> hours. The payload carries `factor_guidance`: the research programme's own adjudications on the
> factors this dataset measures. They are guidance, not rules. No voting rule, weight, threshold, band
> formula or trade formula is supplied, and none is expected of you: weigh the evidence as you judge
> it, discount what you think is weak or double-counted, and say NO_CALL where the evidence does not
> support a call either way.
>
> Answer rules: raw JSON only; one answer per session in order; direction is BULLISH to expect the
> dollar to strengthen against its main peers over the following 24 hours, BEARISH to expect it to
> weaken, NO_CALL when the evidence does not support a call either way; band is your own conviction on
> the 1 to 5 scale in `conviction_scale`, null when NO_CALL; trade is your own yes or no; key_factors
> are at most three field names from `field_definitions` (empty when nothing was decisive);
> `abstention_reason` is null unless direction is NO_CALL, and otherwise one of `conflicting_evidence`,
> `missing_inputs`, `no_clear_edge`; rationale is one plain sentence of at most 40 words naming no date
> and no year; a null observation is absent evidence, never zero; never invent a value, never mention
> any outcome or any scoring.

### User message parts (one JSON object, same shape as V1)

- `experiment_id`, `research_only`, `task`, `what_you_receive`, `what_is_withheld`: same role as V1,
  reworded to remove the "shared band scale" and "the rulebook this book reads" framing.
- `conviction_scale`: replaces `band_scale`. 1 = a slight lean you would not act on; 2 = a modest
  lean; 3 = a considered call; 4 = a strong call; 5 = as confident as this dataset allows. No
  deadband, no families, no signals, no calendar-staging formula.
- `value_presentation`, `field_definitions`: unchanged from V1 (same 24 fields, same wordings, same
  proxy notes).
- `factor_guidance`: new. Projected from the registered research record, not hand-typed:
  `backtester/lib/usd_layer1_backtester/adjudication_review.js` (`REVIEW.verdict` and
  `REVIEW.candidate` verbatim, plus `disposition`) and `config/usd_l1_factor_rulebook_v1.json` for
  the field list of each factor. One entry per factor, 23 entries covering all 24 supplied fields
  (the USD/JPY one-session mirror is carried as the pair mirror of the FX momentum entry), plus the
  five factors this dataset carries no field for (F7, F8, the two calendar factors, macro surprise),
  each with an empty field list. Preview: 8,917 bytes, 23 entries, sha256 `654755d6...712d`, and the
  preview script shows every entry. Examples, verbatim:
  - US 2Y yield delta: "A plausible policy channel does not establish next-session direction; no
    fixed sign or weight survives."; candidate: "FRED/H.15 DGS2: level and delta(K) in bp, sign
    unresolved, publication and receipt required."
  - F8 Fed bias: "No exact-session role is established for a timeless bias string; dated text
    innovation is a separate candidate."
  - Safe-haven demand: "Haven and funding mechanisms do not establish a universal or exact-session
    USD sign."
  The block contains no digits at all, no thresholds, no weights, no bands, no trade rule, no
  interaction rules; the only occurrences of "vote" and "weight" are the adjudication's own findings
  ("remove any independent duplicate vote", "no fixed sign or weight survives").
- `guidance_legend`: one short paragraph saying what `disposition` means (Blocked = no exact-session
  directional evidence accepted; Partial = context valid if archived, effects unmeasured; Addressed =
  addressed as a design question) and that nothing in the block is a rule.
- `output_contract`: the V2 shape below.
- `sessions`: the blinded mornings, same keys and same guard as V1.

### Answer contract (draft)

```json
{"sessions":[{"session_id":"S01","direction":"BULLISH","band":2,"trade":false,
  "key_factors":["us_2y_d5_bps"],"abstention_reason":null,
  "rationale":"One plain sentence."}]}
```

Validation keeps V1's discipline: order and ids checked; band integer 1 to 5, null on NO_CALL, out of
range clamped and recorded; `key_factors` filtered to supplied field names and trimmed to three;
`trade` read as given and never derived; `abstention_reason` must be null unless NO_CALL and one of
the three values otherwise (repaired and recorded); every repair listed as V1 lists them.

### What V2 must not contain, enforced by a test

A token assertion over both built prompts, failing the build if any of these appear: `net_score`,
`agreement`, `participation`, `min_agreement`, `min_participation`, `deadband`, `vote_rule`,
`trade_rule`, `volatility_gate`, `eligibility`, `weight: 1`, `RG-1` to `RG-8`, `E6`, `adjudicator`,
"at least 3", "the rulebook". Checked against the previewed guidance block: all zero except "family"
once (F7's verdict, "the highest-weight family", research wording, not a scoring rule). The blinding
guard (forbidden keys, calendar-date scan, closed vocabulary) is kept as is.

## The evaluation sample

- Frame: the same one V1 used, so outcome scoring is identical: every morning of the sealed version 12
  run on which the engine issued a direction, was not blocked, and the DXY outcome scored as a hit or
  a miss. 84 mornings, 37 engine hits, 44.05% (Wilson lower 33.92%, published in the v12 record).
- Exclusion: the twenty V1 mornings, by session id only, read from the committed V1 selection record.
  64 mornings remain (37 engine misses, 27 engine hits).
- Draw: uniform over the 64. No stratification on engine hit or miss, so the engine's accuracy on the
  sample is a measurement and not a design, and no choice in the draw depends on any outcome. Rank by
  `sha256(seed|sample|date)`, take the lowest N, then order and number the N by
  `sha256(seed|blinding|date)`.
- Seed (new, committed, never sent to a model): `USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27`.
- Size: N = 32 (half the remaining pool). At the default the draw gives 14 engine hits of 32 (43.75%,
  against 44.05% on the frame); sample digest `3c244ddf...61e4f7`; the full list is printed by
  `node scripts/preview_usd_llm_challenger_v2.js --dates`.
- Untouched means four things, all of them checkable: never sent to a model (V1 sent only its own
  twenty, which are excluded); not chosen by any outcome (seed only, no stratification); not used to
  write the prompt (the V2 prompt wording is settled before the draw is fetched and is fixed by digest
  in the manifest before the one call); and rebuilt by `--check` from the seal and the seed, so the
  committed record cannot drift.
- Nothing about the new sample's dates, cohorts or outcomes reaches the prompt: the pack builder and
  the blinding guard are V1's, unchanged.

## Scoring and reporting

Identical to V1's compare node, reused: one polarity and one flat band per benchmark on both sides
(the same sealed outcome rule the engine's own record uses), DXY primary with EURUSD, XAUUSD and
NAS100 shown beside it, hits, misses, scored, accuracy and Wilson lower bound, corrections and
retentions against the engine's misses and hits, band comparison, `DIAGNOSTIC_ONLY` heading, no
verdict. Two reporting blocks are added, and neither changes the arithmetic:

- **Abstention block.** NO_CALL count and rate (NO_CALL / N); the tally of `abstention_reason`
  values; covered = N minus NO_CALL; hit rate among covered with its Wilson lower bound. A NO_CALL is
  never scored as a hit or a miss, and the report says so on the line. The session table shows the
  reason beside each NO_CALL. V1's abstention handling (excluded from the denominator, reported) is
  the same rule, now printed on its own line.
- **Trade block.** Trades taken, hit and miss among the trades under the same polarity, and the
  engine's trades on the same mornings. Because the V2 trade answer is the analyst's own, the report
  prints how often the trade answer differs from band 3, which V1 could never show.

The engine's line on the same N mornings is the sealed v12 record, printed as measured (not a
stratified 10-and-10 as in V1) beside the published 84-morning frame record.

## Guardrails against fitting to the V1 twenty

1. The V1 twenty are excluded by session id and never re-scored.
2. The V2 design changes are structural, taken from the prompt audit (formula in the payload), not
   from any V1 morning's answer, hit or miss: no band, threshold, wording or sample parameter is
   chosen by comparing alternatives against the V1 answers.
3. The prompt strings and the contract are frozen and digested in the manifest before the one call;
   the sample record and blinded pack are rebuilt by `--check` from the seal and the seed.
4. One paid request, one execution, no retry loop on content. A failed call is reported, not
   re-prompted.
5. V1's record, numbers, status and execution 8307 stand as they are; this worktree only adds files.
6. If the owner later asks for a V3, the V1 and V2 twenty-plus-N mornings become the design set and
   the next sample is drawn from what remains.

## What would be built, and in what order

On approval only; nothing below exists yet except the preview script.

1. `lib/layer1_backtesting/usd_llm_challenger_v2.js`: the sample, the blinded pack and the answer key,
   built from the sealed version 12 and the frozen configs exactly as V1's module does, with V2's
   seed, the V1-date exclusion, the `conviction_scale` text and the `factor_guidance` projection. No
   model, network or clock; `assertBlinded` reused.
2. `scripts/select_usd_llm_challenger_v2_sample.js`: writes
   `data/usd-layer1-inputs/usd-llm-challenger-v2-{selection,snapshots}.json`, with `--check`.
3. `scripts/build_usd_llm_challenger_v2_workflow.js` and the three node templates
   (`automation/n8n/templates/usd-llm-challenger-v2-{prepare-prompt,validate-assessment,compare}.js`):
   the same eight-node chain as V1, the model node unchanged (`gpt-6.3-astra`, Responses API, high
   reasoning, one request, no tools), the compare node V1's plus the abstention and trade blocks.
4. `automation/n8n/usd-llm-analysis-challenger-v2.workflow.json` and `.manifest.json`, named as V1's
   files are: registered inactive, manual trigger only, prompt digests, sample digest, guidance
   digest, seal id.
5. `tests/usd_llm_challenger_v2.test.js`: build equals committed files; the N mornings are on the
   record and blinded; the prompt carries no formula token (the list above); the guidance
   is the projection of the review and no hand-typed copy; the shipped nodes run blinded end to end
   over the real sample; the compare node scores both sides and re-derives the engine answer.
6. `scripts/preview_usd_llm_challenger_v2.js` (already in this branch): prints the guidance block and
   the sample draw; reads V1, writes nothing.
7. Register in n8n inactive; one manual execution on the owner's go-ahead; read back the execution;
   record the run, its size and digest, and an assertion that fails if the prompt drifts back to V1's.

## Cost, risk, limits

- Cost: one request. V1's execution 8307 used 16,605 input tokens and 2,074 output tokens for twenty
  mornings (about 830 input tokens a morning, mostly the sessions; 25 cents at the published rates).
  Thirty-two mornings with the same shape and an 8.9 KB guidance block is roughly 23,000 input tokens
  and 3,300 output tokens: about 35 to 45 cents. Budget asked: under one US dollar, one call.
- Risk: the model could return an off-spec answer; V1's validator and its repair log are reused, and a
  reply that cannot be repaired fails the execution without a second call.
- Limits: 32 mornings cannot establish an edge — a 50% rate on 32 has a Wilson lower bound near 33%
  — and one model, one prompt, one run is a diagnostic, not a validation. The guidance still anchors
  the model to the same 25 factors, so V2 measures "independent reading with research guidance and no
  formula", not "with no priors at all". The engine's 84-morning record stays the reference line.
- Not in scope: no engine change, no dataset change, no dashboard change, no workflow of another
  lane, no live line, no publication of a verdict.

## Questions for approval

1. Sample size: 32 of the remaining 64 (default), 20 (cheaper, wider interval), or all 64 (about 80
   cents, half the interval)?
2. Frame: V1's 84-morning DXY-scored frame minus V1's twenty (default), or widen to all 521 sealed
   sessions, which would put the engine's blocked and abstained mornings on the same footing but has
   no engine call to compare against?
3. Guidance content: the adjudication's verdict and candidate verbatim (default), or also its `reason`
   field, which is richer but names the engine's counting rules in places?
4. Trade answer: the analyst's own yes or no, not scored against any rule (default), or keep V1's
   mechanical band-3-and-calendar rule so the trade column stays comparable with V1?
5. Model and call: the same `gpt-6.3-astra`, high reasoning, one request, no tools (default), or a
   different model for this arm?
6. Budget: approve one paid request of under one US dollar on the answers above (default: yes, then
   build, register inactive, and run once on a separate go-ahead)?
