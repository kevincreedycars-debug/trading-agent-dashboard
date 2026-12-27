# USD LLM Analysis Challenger V1 - prompt audit: was Astra asked to reproduce the engine?

Status: audit only, DIAGNOSTIC_ONLY, research only. Branch `research/usd-llm-challenger-v1-20261227`.
Date: 2026-12-27. Nothing in this audit edits the V1 experiment, its sample, its workflow, its
manifest, its notes or execution 8307, and no model, network or paid call was made. The twenty V1
assessments were read from the stored execution 8307 payload.

## The question

The owner asked three things: whether the exact prompt given to `gpt-6.3-astra` effectively
instructed it to replicate the frozen programmatic 25-factor engine's votes, weighting and decision
rules, or genuinely permitted independent macro interpretation; why the two agreed on 17 of 20
directions; and what a V2 should change. The V2 proposal is in
`LLM_CHALLENGER_V2_PROPOSAL_20261227.md`. This file answers the first two.

## What was compared, and how it was verified

- The frozen programmatic rules: `config/usd_l1_decision_rules_v1.json` (usd-l1-decision-rules-v1.0.0,
  frozen 2026-11-14) with `config/usd_l1_factor_rulebook_v1.json` (usd-l1-factor-rulebook-v1.0.0).
- The exact prompt: rebuilt from the sealed dataset version 12 by re-running the shipped Prepare node
  (`automation/n8n/templates/usd-llm-challenger-v1-prepare-prompt.js`) over the committed pack through
  `scripts/build_usd_llm_challenger_v1_workflow.js`. Both rebuilt strings match the registered digests
  in `automation/n8n/usd-llm-analysis-challenger-v1.manifest.json`: system 2,341 characters, sha256
  `ba7a568e...c71fd`; user 45,695 characters, sha256 `ec4d6015...c041a`. Execution 8307's own stored
  `Prepare blinded prompt` output carries both strings, and they hash to the same two digests, so what
  is audited here is exactly what was sent.
- The twenty answers: execution 8307, node `Compare against the engine`, `model.raw_reply`, parsed to
  the twenty assessments with `repairs: []`.
- The engine answers: `data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json`, rows S01 to S20
  (engine direction, band, net_score, usable signals, usable families, gate, failed checks).
- The research record: `backtester/lib/usd_layer1_backtester/adjudication_review.js` (the 25 factor
  adjudications joined to the 2026-11-04 final adjudication, `REVIEW` rows with disposition, verdict,
  candidate, reason).

One cross-check first: taking the engine's own recorded `net_score` and usable counts from the
selection record and applying only the band table printed in the prompt (`min_agreement` and
`min_participation` per band, plus the two caps) reproduces the engine's recorded band on **20 of 20**
rows. So the arithmetic in the prompt is exactly the engine's arithmetic, not a paraphrase.

## The frozen programmatic rules, in one block

The engine answers one of three ways per morning, from 24 supplied fields and one FOMC statement
label at the 05:00 Europe/London cut-off:

- Twelve voting signals sit in six families, each family weighted 1. Every signal votes by a stated
  sign convention: sign of the five-session change in US 2Y, US 10Y real yield and the US-DE 2Y
  spread; the VIX level and five-session VIX change; safe-haven (gold and JPY both move more than
  0.25%); broad dollar five-session momentum; the mean of the EUR/USD and USD/JPY one-session
  mirrors; overnight range position at least 0.70 or at most 0.30 (undefined below 10 pips); gold
  five-session change; equity five-session change; and the Fed statement shift (+1 hawkish, -1
  dovish, 0 neutral).
- Family vote = arithmetic mean of that family's usable signal votes. Net score = sum of usable
  family votes. Agreement = |net score| / usable families. Participation = usable signals / 12.
- Direction = sign of the net score; **no call when agreement is below 0.20** (RG-8 deadband).
- A morning needs at least 6 usable signals, at least 4 usable families and an open RG-4 volatility
  gate (60-session volatility ratio at least 1.0) before a direction may be issued.
- Bands 1 to 5 are a lookup on (agreement, participation): (0.20, 0.30), (0.25, 0.40), (0.45, 0.60),
  (0.65, 0.75), (0.85, 0.90), with a cap at band 3 when fewer than six families are usable and band 4
  when the release calendar is not staged.
- Trade = band at least 3, gate open, event family usable, **all twelve signals usable**.
- Ten interaction rules (IR-1 to IR-10) fix which rows vote, which never vote, which share one vote,
  and that missing data is recorded, never imputed.

## What the prompt actually carried

The user prompt is one JSON object, 45,695 characters. Its parts, by size:

| part | chars | share |
| --- | --- | --- |
| sessions (the twenty blinded mornings) | 29,853 | 65.3% |
| `adjudicator` (the frozen rulebook) | 8,381 | 18.3% |
| `field_definitions` (24 field wordings) | 4,309 | 9.4% |
| `what_you_receive` | 921 | 2.0% |
| `output_contract` | 654 | 1.4% |
| `value_presentation` | 472 | 1.0% |
| `band_scale` | 357 | 0.8% |
| `task`, `what_is_withheld`, ids | 562 | 1.2% |

The `adjudicator` block is the complete scoring recipe, key for key: `direction` (family_vote,
net_score, agreement, participation, bullish, bearish, deadband), `eligibility` (6 signals, 4
families), `gate`, `volatility_gate` (RG-4, floor 1.0, its field name), `families` (six families, each
`weight: 1`, each signal with its `vote_rule` including every threshold: 0.25% for safe-haven,
0.70/0.30 and 10 pips for the range, the sign conventions for yields, gold, equities, VIX, dollar
momentum and Fed shift), `bands` (all five rows with both thresholds), `caps` (band 3 and band 4),
`trade_rule` (min band 3 and the four requirements), `event_rule`, and `interaction_rules` IR-1 to
IR-10. Nothing in the arithmetic was left out.

Two more parts of the prompt are the rulebook in other words:

- `band_scale` defines the five bands in the formula's own vocabulary: band 1 "the book is close to
  its deadband", band 3 "the inherited research floor", band 4 "broad agreement across most families
  and most signals", band 5 "near-unanimous agreement with the release calendar staged".
- `output_contract.trade` is a mechanical rule, not a judgement: "true only when direction is not
  NO_CALL, band is at least 3, and release_calendar_staged is true". `release_calendar_staged` is
  **true on all twenty V1 mornings**, so in V1 the trade column is `band at least 3` and nothing else.
  It is also not the engine's trade rule: the engine's rule additionally needs all twelve signals
  usable, which failed check E6 on 18 of the 20 mornings; the engine traded on 2 mornings (S04, S06)
  and Astra on 4.
- `key_factors` is constrained to "field names from field_definitions", so the attribution had to be
  made in the rulebook's own input vocabulary.

The one counter-instruction is a single sentence of the system prompt (2,341 characters): "You are
not asked to reproduce the frozen rulebook in the payload; it is given so that the band numbers and
the trade answer mean the same thing to you as they do in this book." It is contradicted in the same
message by the band scale, the trade rule and the 8,381-character rulebook it refers to.

## What the prompt did not carry: the research adjudication

The prompt carried the rulebook and **none** of the research record it descends from. The 25 factor
adjudications in `adjudication_review.js` are 23 "Blocked", 1 "Partial" (known releases inside the
window) and 1 "Addressed" (the data-quality gate). Their verdicts say, of the very factors the
rulebook votes with fixed signs and equal family weights:

- F2 US 2Y: "A plausible policy channel does not establish next-session direction; **no fixed sign or
  weight survives**." F4 real yield: "the adjudication ... refuses to call the sign established."
  F10 equities: "sign unresolved". F1 VIX: "signs unresolved", and it "votes because the published
  rule states a direction, not because the research measured one".
- F5 broad dollar: the adjudication "rejects every broad-index or futures substitution for the
  declared endpoint" — the vote is read from DTWEXBGS. FX session momentum: the implemented vote reads
  EUR/USD and USD/JPY "instead ... they are not evidence for this factor's own definition". Overnight
  range: "A EUR/USD-only range would be a different instrument and is not adopted under the dollar's
  name" — RG-3 votes exactly that range.
- VIX duplication: "consolidate ownership and **remove any independent duplicate vote**" — the
  decision rules give the risk family two VIX votes (level and change).
- F8 Fed bias: "an unversioned hawkish/dovish word is explicitly excluded" — the pack supplies that
  label as `fed_bias_at_cutoff` and the rulebook votes it as the only event signal.

So on the evidence of the two records, the prompt handed Astra the engine's fixed signs, equal family
weights, family averaging, deadband and band lookup, and withheld the research programme's own
statements that those signs, weights and thresholds were never validated.

## The answer to the question

**Not in words; yes in effect.** Astra was told it was not asked to reproduce the rulebook, and then
given every rule it needed to compute the engine's answer exactly from the same 24 fields, the
engine's own band vocabulary to express conviction in, and a trade column that was a formula. The
only way the prompt's own definitions of "band" and "trade" acquire meaning is through the engine's
rulebook. That is "effectively instructed to replicate", with one sentence of permission to differ.

It was not a copy exercise: Astra's bands differ from the formula's on 11 of 18 mornings, one
direction is opposite, and two abstentions are mornings the formula would have called. It was a model
given the recipe, applying it with judgement over the same inputs. V1 therefore does not measure
whether an LLM can read this macro context independently of the frozen rulebook; it measures how a
model applies the rulebook when handed it.

## Why the two agreed on 17 of 20 directions: the evidence

V1's headline "direction same on 17 of 20 mornings" is 17 of the 18 mornings on which Astra gave a
direction; the other two were NO_CALL. Six findings from the twenty assessments explain it.

**1. Astra's direction equals the sign of the engine's own net score on 17 of 18 calls.** The engine's
net score is recorded per morning in the selection record. Where it is positive Astra said BULLISH,
where negative BEARISH, on 17 of 18. The single exception is S07: engine net score -1.333, agreement
0.222, band 1, and Astra BULLISH band 1 — its own weakest band, on one of the five mornings (S01,
S07, S09, S11, S14) whose engine agreement is at or below 0.25, that is, at the edge of the
rulebook's deadband. Even there it cites the same two momentum fields the rulebook signs, and its
rationale is a rulebook-shaped weighing: "Recent dollar gains against both the euro and yen provide a
tentative bullish signal, but a narrowing yield advantage and weaker broad dollar readings undermine
confirmation."

**2. Every one of the 60 key-factor citations is a field the rulebook's vote rules read.** The pack
supplies 24 fields. Twelve voting signals read 14 of them (13 plus CHF as confirmation), the gate
reads 2, and 8 fields the rulebook never reads (the yield levels, broad dollar one-day, the EUR/USD
five-session momentum, the 120-hour volatility, gold price, the Nasdaq price). All 60 citations in
`key_factors` across the twenty assessments are among the 14 vote inputs; **none** is one of the 8
never-read fields, **none** is a gate field, and the CHF confirmation field is never cited. The
distribution is the rulebook's vote structure: USD/JPY one-session momentum 11, US-DE 2Y spread
five-session 11, gold five-session 10, US 2Y five-session 9, US 10Y real five-session 8 (those five
fields are 56 of 60 citations, 93%), EUR/USD one-session momentum 7, broad dollar five-session 2,
gold one-day 1, Nasdaq five-session 1. Nine of the 14 vote fields are cited; the eight fields the
rulebook ignores never are.

**3. Every rationale uses the rulebook's sign conventions, including the ones a macro analyst would
not otherwise assume.** "Yield" appears in 20 of 20 rationales; higher yields and a widening US-DE
spread are read bullish (S02, S03, S14, S15, S20), falling yields and a narrowing spread bearish
(S12, S13, S19), rising gold bearish (S01, S10, S13, S19) and falling gold bullish (S02, S03, S17,
S20), dollar gains against the euro and yen bullish (S06, S07, S14, S20). Two conventions are the
rulebook's and not general macro priors: **falling equities are read as dollar-supportive**
("simultaneous declines in equities and gold favour the dollar", S05; "declining equities ...
providing additional support", S14), which is the frozen equity vote; and the **Fed statement shift
is cited with exactly the polarity and only
on the mornings the pack carries that shift**: hawkish_shift on S05 ("fresh hawkish Fed shift ... favour
the dollar"), dovish_shift on S11 and S12 (against the dollar), the dovish stance on S18 as a caution
inside a bullish call. No rationale cites any factor with the sign opposite to its rulebook sign.

**4. The two abstentions are the rulebook's deadband, thought out loud.** S08 (engine BULLISH, net
score +2.83, agreement 0.472, band 3) and S16 (engine BEARISH, net score -1.83, agreement 0.306,
band 2) were the two NO_CALLs. Both rationales are a list of votes in conflict: S08 "Higher US yields
and falling gold conflict with a narrowing relative yield spread and pronounced dollar weakness
against the yen, leaving no convincing directional advantage"; S16 "The widening US yield advantage and
strong dollar performance against the yen conflict with euro appreciation, rising gold and slightly
lower domestic yields." Both mornings had four absent fields and both NO_CALLs carry three key factors,
so neither is the "empty list" missing-data abstention the contract describes. Astra did not abstain
where the formula's deadband was closest (S07, S09 and S14 at agreement 0.222 all got calls, S14 with
band 3) and did not abstain where the formula was most one-sided; it abstained twice on its own
reading of conflict among rulebook votes.

**5. Bands follow the formula's scale but not its lookup.** Astra's band equals the engine's on 7 of
18 calls; mean absolute difference 0.72; it moved 7 calls down and 4 up. Its distribution (band 1:
3, band 2: 11, band 3: 2, band 4: 2, no band 5) has the shape the rulebook's thresholds produce
(engine over the 18: band 1: 3, band 2: 11, band 3: 6, band 4: 0). Where it differed it was neither
systematically bolder nor more cautious: it raised S06 (3 to 4), S14 (1 to 3), S19 (2 to 3) and S20
(2 to 4), and cut S04, S10, S12 (3 to 2), S11, S17 (2 to 1) and S15 (3 to 2).

**6. The trade column is arithmetic, not judgement.** All 20 trade answers equal the contract rule
`direction is not NO_CALL and band at least 3 and release_calendar_staged`, which on these 20 mornings
(all staged) is `band at least 3`. Astra's 4 trades are exactly its 4 band 3 or 4 calls. The column
carries no independent view, and its disagreement with the engine (both traded S06; the engine alone
S04; Astra alone S14, S19 and S20) comes from the contract omitting the engine's twelve-signal
requirement, not from a different judgement.

## What the evidence does and does not show

It does not show a model copying the formula blindly: 11 of 18 bands differ, one direction is
opposite, two mornings the formula would have called became NO_CALL, and the band-3 trade floor was
applied generously. It shows a model whose entire attribution vocabulary, sign conventions and
conflict test were the rulebook's, applied with consistent judgement. The 17 of 20 agreement is what
that design should produce: where the rulebook's votes point one way the model says so, where they
pull against each other it says so.

Consequences for reading V1's accuracy numbers (recorded in
`../llm-challenger-v1/LLM_CHALLENGER_V1_BUILD_20261227.md`): Astra's 8 of 18 against the engine's 10
of 20 is a comparison between the formula and a model given the formula, on ten engine misses and ten
engine hits chosen by the seed. It is not evidence about independent LLM macro reasoning, and it
should not be quoted as such. The V1 record, its DIAGNOSTIC_ONLY status, its numbers and execution
8307 are unchanged by this audit.

## How each number here can be checked

- The prompt: `node -e` over `scripts/build_usd_llm_challenger_v1_workflow.js` (`buildInputs()`, then
  `promptsOf(pack)`), comparing `sha256(system_prompt)` and `sha256(user_prompt)` with the manifest.
  The `adjudicator` block is `JSON.parse(user_prompt).adjudicator`, 8,381 bytes.
- The twenty answers: `scripts/n8n_api_call.ps1 -Action GetExecution -Id 8307 -Query
  'includeData=true' -OutputFile ...`, then `data.resultData.runData['Compare against the engine'][0]
  .data.main[0][0].json.model.raw_reply`.
- The engine side: `data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json`, rows S01 to S20;
  agreement = |net_score| / usable_families, participation = usable_signals / 12.
- The research record: `backtester/lib/usd_layer1_backtester/adjudication_review.js`, `REVIEW`.
