# The next Astra evaluation: explicit consideration of all 25 factors, specified and not executed (2026-12-28)

**State:** prepared, nothing run. The machine-readable specification is
`data/usd-layer1-inputs/usd-llm-challenger-v3-all25-evaluation-spec-v1.json` (schema
`usd-l1-llm-challenger-v3-all25-evaluation-spec-v1`, `status: PREPARED_NOT_RUN`, `executed: false`), written by
`scripts/build_usd_llm_challenger_v3_all25_spec.js [--check]`. No n8n workflow was built, registered or called;
no prompt was generated; nothing was paid for. The word "V3" is a proposal — the owner names the evaluation
before any workflow is built.

## Why, and what changes against the cohort expansion

The 88-morning cohort expansion (execution 8310) asked for a direction, a conviction, a trade answer and two or
three `key_factors`, so the analyst said which factors it leaned on, not how it weighed all 25. This evaluation
asks the same analyst, on the same 88 dates, to account for **every one of the frozen rulebook's 25 factors on
every morning**: a `factor_views` object whose keys are exactly the 25 rulebook factor ids, each with a stance
and a short note. Everything else — the payload, the polarity rule, the flat bands, the scoring, one paid
request — stays as it was, so the only move is the explicit 25-factor record.

## The 25 factors and the stance each role allows

Read from `config/usd_l1_factor_rulebook_v1.json` (the frozen rulebook, 25 rows); the builder copies the ids,
roles, inputs, applicability and usability rules straight from it.

| role | count | factors | stances allowed |
| --- | --- | --- | --- |
| direction | 11 | `live.f1-vix-level`, `live.f2-us-2y-delta`, `live.f4-real-yield-delta`, `rates.relative-front-end-delta`, `live.f5-dxy-delta`, `live.f6-gold-delta`, `live.f10-equity-versus-usd`, `live.f8-fed-bias`, `fx.usd-session-momentum`, `fx.usd-overnight-range-position`, `risk.usd-safe-haven-demand` | `supports_usd_up`, `supports_usd_down`, `neutral`, `not_usable` |
| counted_elsewhere | 6 | `risk.vix-level-and-change-at-cutoff`, `live.f3-us-de-2y-spread-delta`, `rates.us-front-end-delta`, `rates.real-yield-delta`, `live.f9-dollar-smile`, `risk.risk-on-off-cross-asset-state` | `reflected_in_counted_factor`, `not_usable` |
| excluded | 2 | `rates.term-premium-and-curve`, `rates.credit-spread-delta` | `excluded_by_rulebook`, `not_usable` |
| event_missing | 2 | `live.f7-economic-surprise`, `macro.release-surprise-at-first-print` | `no_data_at_cutoff`, `not_usable` |
| inactive | 1 | `fx.usd-session-volatility-regime` | `inactive_by_rulebook`, `not_usable` |
| calendar_window | 2 | `calendar.known-releases-between-cutoff-and-endpoint`, `calendar.days-since-and-until-high-impact-events` | `clear`, `risk_inside_window`, `not_usable` |
| gate | 1 | `data.quality-gate-for-abstention` | `usable`, `not_usable` |

Each view is `{ stance, note }`: the stance from that role's vocabulary and one sentence, 5 to 25 words, naming
the value(s) read or the rulebook usability rule that withholds the factor.

## The answer contract and its validation

- Per morning: `session_id`, `direction` (BULLISH / BEARISH / NO_CALL), `conviction` (1–5, null on NO_CALL),
  `trade` (true / false), `factor_views` (exactly the 25 rulebook ids).
- A reply is valid only if every morning carries **one view for each of the 25 ids**: a missing factor, an
  unknown id, a duplicated id or a stance outside the role's vocabulary on any morning fails the whole reply.
- An empty note, or a note naming no value and no usability rule, fails the whole reply.
- Nothing is repaired. A failed reply is recorded as failed and is not re-requested without a fresh go-ahead.

## Sample, request and cost

- **Sample:** the same 88-morning balanced union as the cohort expansion (dates digest in the spec), so every
  morning already has a paid V2 answer and the engine's answer to read the 25-factor record against. Exposure
  V2 64 / V1 16 / NEW 8; splits dev 17 / val 24 / holdout 47.
- **Request:** one `gpt-6.3-astra` request, OpenAI Responses API, reasoning effort high, built-in tools
  disabled, no retry, no schedule, no webhook, no write; one manual Execute click after the owner's go-ahead.
- **Cost, computed from the measured execution 8310** (88,656 input tokens, 10,301 output tokens, $1.298594,
  117.06 output tokens per morning): the input side is carried at its measured cost and the output side adds
  one factor view per factor per morning at 10–22 output tokens each — **32,301–58,701 output tokens**,
  **$2.18–$3.23** for the one request; **budget $3.25, hard cap $4.00**. A 40-morning half sample would roughly
  halve the figure and is the cheaper alternative, not the proposal.

## Scoring, and what is read first

1. Factor coverage: mornings with all 25 views — must be 88 of 88 for a valid reply.
2. Per factor and per role: stance tallies across the 88 mornings; the `not_usable` rate beside that factor's
   rulebook usability rule.
3. Direction alignment on the 11 direction-role factors: share of counted stances that agree with the morning's
   own direction (`supports_usd_up` on BULLISH, `supports_usd_down` on BEARISH).
4. The same five-market scoring as the cohort expansion: polarity rule, flat bands, hits over scored mornings,
   Wilson lower bound, conviction bands 1–5, trade-approved accuracy by market, abstentions by reason.
5. Read beside the published cohort expansion and engine figures; never merged into one number with them.

## Gates before anything runs, and what is not authorised

- The owner's go-ahead for one paid request at the budget above comes first.
- Then a workflow in the cohort style: prompt check, validation node enforcing 25/25 with no repair, registered
  inactive, read back node for node, one manual click.
- Not authorised by this specification: any n8n workflow, credential, prompt build or model call; any spend;
  any change to the published 64-morning arm, the 88-morning cohort arm, the engine or the dashboard page.
- Not claimed: no edge, no approval, no position; the 88 mornings are preselected and 80 have been seen by an
  Astra challenger before; the cost band is an estimate off one measured request; whether 25 explicit views help
  accuracy is exactly what the evaluation would test.

## Verification today

| check | result |
| --- | --- |
| `node scripts/build_usd_llm_challenger_v3_all25_spec.js --check` | ok, 30,183 B, byte for byte |
| `node --test tests/usd_llm_challenger_v2_cohort_results.test.js` | 13 of 13 pass (also covers the results file and the export) |
| the nine challenger suites | 95 of 95 pass |
| what was NOT done | no workflow, no registration, no prompt build, no model call, no spend |

