# The intended USD model, written out: twenty-five factors, one direction, five conviction bands

2026-12-05 · proposal for ratification · research only · companion artefact
`data/usd-layer1-inputs/model-candidate-v2-proposal.json`

> **Identity correction, 2026-12-05.** This document is **not the target**. The target is the adjudication's candidate
> `USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0) with `usd-layer1-challenger-v1` as its executable research
> vehicle, frozen 2026-11-10 — see `TARGET_MODEL_IDENTITY_20261205.md`. The twenty-five-factor book and its 23-input
> table are preserved here as **separate work**: they are not to be ratified or implemented as this challenger merely
> because they already carry voting rules, and D-1 below is a recommendation about a proposal, not a decision about the
> target. The target's own register still leaves `X-06`, `X-07`, `X-11` and `TGT-03` unresolved.

## What this is, and what it is not

The 25-factor research programme ended in a complete adjudication with **no validated sign, weight or
threshold** for any factor at the 05:00-to-05:00 London horizon. What the research does support is a set of
structural rules (one print, one vote; a missing value is not a zero; the cutoff is 05:00 and nothing later can
price it) and a set of conditional mechanisms worth testing.

This document does the next job, which the adjudication deliberately left open: it writes the model out so it
can be run and be wrong in public. Every rule is tagged **research-supported**, **proposed** or **unresolved**,
and every threshold states where it came from and which ablation tests it. Nothing here changes a deployed rule,
a live call or a recorded result.

Reachable today: the vote arithmetic, the twenty-three input definitions, the abstention and missing-data
behaviour. Not reachable today: the release calendar (so band 5 cannot be reached), the declared ICE DXY label
(so accuracy is measured against a proxy), the last 35 outcome sessions, and an independent review.

## The one distinction that matters most

| Rule | Tag | Consequence |
| --- | --- | --- |
| A factor with no usable reading at the cutoff is **absent**, named, and does not vote | research-supported | a blocked morning is an abstention, never a neutral zero |
| A missing value is never replaced by zero, a later print, a shorter lookback or another instrument | research-supported | the model cannot trade on data it could not verify |
| One source print feeds one vote, however many chains name it | research-supported (structural identity) | eleven direction rows, twelve signals, six families |
| The direction is a family-balanced vote, not a fitted score | proposed | equal say per family, frozen before any accuracy result |
| The conviction band is an agreement count, not a probability | proposed | confidence is published as null with the reason NOT_CALIBRATED |

## The twenty-five factors

Roles are the audit plan's, unchanged; a row that does not vote is kept visible so a duplicate or a gap can be
seen rather than disappearing. `Vote` is what the row contributes to its family.

| # | Factor | Family | Role | Data and calculation | Vote |
| --- | --- | --- | --- | --- | --- |
| F1 | `live.f1-vix-level` | risk | direction | VIXCLS level and its five-session change; level -1 above 25 with a rising change, +1 below 16 with a falling change; change -1 rising, +1 falling | level + change, averaged |
| F14 | `risk.vix-level-and-change-at-cutoff` | risk | counted elsewhere | the same two VIX signals | none |
| F2 | `live.f2-us-2y-delta` | rates | direction | DGS2 five-session change in bp | sign: +1 higher |
| F3 | `live.f3-us-de-2y-spread-delta` | rates | counted elsewhere | the US-DE differential the relative row votes | none |
| F4 | `live.f4-real-yield-delta` | rates | direction | DFII10 five-session change | sign: +1 higher |
| F18 | `rates.us-front-end-delta` | rates | counted elsewhere | the same DGS2 print as F2 | none |
| F19 | `rates.relative-front-end-delta` | rates | direction | US-DE 2Y spread, five-session change, each leg at its own as-of instant | sign: +1 widening |
| F20 | `rates.real-yield-delta` | rates | counted elsewhere | the same DFII10 print as F4 | none |
| F21 | `rates.term-premium-and-curve` | rates | excluded | no definition survived adjudication | none |
| F22 | `rates.credit-spread-delta` | rates | excluded | refused at this horizon; the series is collected and does not vote | none |
| F5 | `live.f5-dxy-delta` | usd | direction | DTWEXBGS five-session change, declared as a stand-in for ICE DXY | sign: +1 higher |
| F6 | `live.f6-gold-delta` | commodities | direction | cached XAU/USD five-session change, labelled a priced proxy | sign inverted for USD |
| F9 | `live.f9-dollar-smile` | risk | counted elsewhere | a reading of the two VIX coordinates | none |
| F10 | `live.f10-equity-versus-usd` | cross-asset | direction | NAS100 five-session change, declared proxy for QQQ | sign inverted for USD |
| F7 | `live.f7-economic-surprise` | event | missing data | needs a first print and a pre-cutoff consensus; neither is staged | none |
| F8 | `live.f8-fed-bias` | event | direction | newest official statement released at or before the cutoff, against its predecessor | +1 hawkish, -1 dovish |
| F25 | `macro.release-surprise-at-first-print` | event | missing data | the same gap as F7 | none |
| F11 | `fx.usd-session-momentum` | usd | direction | EUR/USD and USD/JPY one-session mirror votes | mean of two |
| F12 | `fx.usd-overnight-range-position` | usd | direction | (close - low) / (high - low) over the overnight window; >=0.70 +1, <=0.30 -1; under 10 pips undefined | banded |
| F13 | `fx.usd-session-volatility-regime` | usd | inactive | staged as a quality diagnostic, no signal attached | none |
| F16 | `risk.usd-safe-haven-demand` | risk | direction | gold and JPY both stronger or weaker than 0.25 % in the dollar's direction; CHF confirms only | banded composite |
| F15 | `risk.risk-on-off-cross-asset-state` | risk | counted elsewhere | a summary of the VIX, equity and gold votes | none |
| F23 | `calendar.known-releases-between-cutoff-and-endpoint` | event | calendar window | events in (t0, t1] from the pre-cutoff schedule | none |
| F24 | `calendar.days-since-and-until-high-impact-events` | event | calendar window | signed seconds to the next and from the last known release | none |
| F17 | `data.quality-gate-for-abstention` | - | gate | timing, identity and completeness diagnostics, checked first | none, fails closed |

The full per-factor text - what each row does, its exact calculation, its missing-data behaviour and its
evidence tag - is in the JSON artefact, one object per factor, in the audit plan's order.

## How the factors combine

Six families carry **one unit of say each**: rates, risk, usd, commodities, cross-asset, events. A family with
two usable signals averages them; a family with none is absent and is never re-weighted into the others.

```
family_vote   = mean of the family's usable signal votes     (each vote in [-1, +1])
net_score     = sum of the usable family votes
agreement     = |net_score| / usable families
participation = usable signals / 12
direction     = BULLISH if net_score > 0, BEARISH if net_score < 0
no call       = net_score == 0 or agreement < 0.20
```

Five conviction bands follow from agreement and participation together:

| Band | Label | Agreement | Participation |
| --- | --- | --- | --- |
| 1 | Watch | >= 0.20 | >= 0.30 |
| 2 | Weak | >= 0.25 | >= 0.40 |
| 3 | Provisional trade | >= 0.45 | >= 0.60 |
| 4 | Strong | >= 0.65 | >= 0.75 |
| 5 | Full book | >= 0.85 | >= 0.90 |

Two caps apply: at most band 3 when fewer than six families are usable, and at most band 4 while the release
calendar is not staged. Band 5 is therefore **defined and unreachable today** - it needs F7, F25 and both
calendar rows, which need D-3.

## When the model makes no call

| Kind | When | How it is counted |
| --- | --- | --- |
| `ABSTAIN_INTEGRITY` | fewer than 6 usable signals, fewer than 4 usable families, or the quality gate closed or undefined | a no call, kept in the no-call denominator |
| `ABSTAIN_MODEL` | the family vote nets exactly zero or agreement is below 0.20 | a no call; no coin flip, no direction-priority tie-break |
| `CONFIG_BLOCKED` | an unresolved unit, operand depth, source identity or evaluation choice | nothing: never in accuracy or coverage, reported separately |
| `UNSCORABLE_LABEL` | the declared endpoint quote is missing or invalid after the call was issued | a data exclusion, never a successful abstention |

## What happens when data is missing

1. The factor is booked absent with its reason and does not vote.
2. No value is carried from a later print, no horizon is substituted, no second instrument stands in.
3. No family is topped up to reach a band; a family with no usable signal is simply absent.
4. Each input has a maximum age: FRED daily 4 business days, Bundesbank daily 5, an intraday bar 1, a derived
   spread 5 and never fresher than its older leg.
5. The quality gate is evaluated before any vote is counted and fails closed.

## Thresholds: inherited, and labelled as inherited

| Id | Threshold | Inherited from | Evidence | Ablation |
| --- | --- | --- | --- | --- |
| TH-1 | VIX above 25 / below 16 | deployed nine-input book | no accepted exact-session advantage | T1: continuous level against the pair |
| TH-2 | range position >= 0.70 / <= 0.30 | rulebook RG-3 | no accepted threshold | T2: 2 x (position - 0.5) |
| TH-3 | 0.25 % on both safe-haven legs | rulebook RG-5 | no accepted threshold | T3: sign agreement, no band |
| TH-4 | 0.20 deadband and the five bands | decision rules v1.0.0 | a design choice, frozen before evaluation | sensitivity only, never retuned on the holdout |
| TH-5 | 10-pip minimum range | rulebook RG-3 | a data-sufficiency floor, not alpha | none: below it the feature is invalid |
| TH-6 | 6 signals / 4 families | rulebook RG-8 | a design choice | counted in coverage, not fitted |

Nothing is silently inherited: each row names its source, states that no measurement supports it, and names the
test that would change it.

## Decisions needed, with a recommendation each

| Id | Decision | Recommendation | Closes |
| --- | --- | --- | --- |
| D-1 | Is the 25-factor book the intended model, or is the nine-input H1 contract? | ratify the book: it is the only candidate with a vote rule and accounts for all 25 chains | U1, gate M1 |
| D-2 | Are these units and operand depths the ones the checker enforces? | ratify: 23 inputs, each with a unit and an operand depth | U10, gate M2 |
| D-3 | Which release calendar closes the event gap? | stage BLS/BEA/Fed schedules with pre-cutoff vintages; until then band 5 stays unreachable | U6, U7, OJ-3 |
| D-4 | Which gold series does F6 read? | keep the cached XAU/USD quote as a declared proxy; keep LBMA for H1; never substitute | U2, S5 |
| D-5 | Which instrument is the label? | score against the declared ICE DXY endpoint once verified; publish proxies separately | U3 |
| D-6 | Does the rates family gain a 3M bill leg? | not in version 2; add the bill residual as a registered variant | - |
| D-7 | Do inherited thresholds stay while ablations run? | yes; T1-T3 compare against them on the same mornings | - |
| D-8 | Is a missing factor an abstention, an absence or a neutral? | an absence with its reason, and an integrity abstention at the floor | IR-6, IR-10 |
| D-9 | Is the band published without a confidence number? | yes; confidence null with NOT_CALIBRATED until calibrated | - |
| D-10 | What closes the 35 missing outcome sessions? | fetch the three tapes for 2026-10-14T04:00Z to 2026-12-01T05:00Z; do not shorten the period | U5, gate M5 |
| D-11 | Is an independent review required before publishing accuracy? | yes; keep the blocker | adjudication D17 |

## What this does not claim

No directional edge for any factor at this horizon. No validated sign, weight, lookback or band threshold. No
calibrated confidence and no probability. No pooling of reconstruction, authentic-replay and shadow cohorts into
one accuracy figure.

## Where to check each claim

- `data/usd-layer1-inputs/model-candidate-v2-proposal.json` - the machine-readable rules, one object per factor.
- `backtester/lib/usd_layer1_backtester/daily_audit_v1.js#FACTOR_PLAN` - the twenty-five ids, roles and inputs.
- `config/usd_l1_factor_rulebook_v1.json`, `config/usd_l1_decision_rules_v1.json` - the frozen version 1 this
  proposal would supersede.
- `docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md` - the
  per-factor dispositions and the candidate logic this document operationalises.
- `data/usd-layer1-inputs/contract-v1.json#unresolved` - U1-U12, the open items each decision closes.
- `tests/model_candidate_v2_proposal.test.js` - the checks that keep this document and the artefact honest.


