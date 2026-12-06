# Which model this work is for: the target identity, corrected

2026-12-05 · research only · `usd-l1-target-model-identity-v1` · no accuracy claim · nothing ratified

**Target:** `USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0) through
`usd-layer1-challenger-v1`, frozen 2026-11-10.

## The correction

The target is USD-L1-LONDON-PIT-CONDITIONAL (specification 0.1.0) with usd-layer1-challenger-v1 as its executable research vehicle, frozen 2026-11-10. The twenty-five-factor book with the 23-input table and the nine-series H1 package are separate work and are not the target, although both declare voting rules.

| Artefact | Field | What it said | What it says now |
| --- | --- | --- | --- |
| `docs/research/usd-session/v2/DECISION_PACK_20261205.md` | D-1 | the 25-factor book is taken as the candidate implementation | the target is the adjudication's candidate with the challenger v1 vehicle; the book is separate, unratified work |
| `docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md` | title and D-1 | the intended USD model, twenty-five factors, and a recommendation to ratify the book | a proposal for ratification that is not the target identity; its recommendation is not an identity decision |
| `data/usd-layer1-inputs/contract-v1.json` | U1 | the run subject is one of the 25-factor book or the nine-series H1 package | neither is the target; the target is USD-L1-LONDON-PIT-CONDITIONAL / usd-layer1-challenger-v1 |
| `data/usd-layer1-inputs/gatherer-collection-request-v1.json` | acceptance A5 and the authorisation conditions | one component is not a dataset because DGS2 is one of the nine declared H1 inputs | one component is not a dataset because the candidate's own register names 4 requirements that read DGS2, all unresolved, and this component is one series |

The two older artefacts are corrected by being cited, not rewritten: the draft proposal and the H1 package stay
exactly as they were and are named as separate work below.

## The target, as two named artefacts

| Candidate | Value |
| --- | --- |
| Id | `USD-L1-LONDON-PIT-CONDITIONAL` |
| Specification | 0.1.0 |
| Name | USD Layer 1, 05:00 London, point-in-time conditional candidate |
| Session | 05:00 Europe/London → 05:00 Europe/London on the next local date |
| Research status | `RESEARCH_FROZEN_NOT_VALIDATED` |
| Config status | `CONFIG_BLOCKED` |
| Declares an executable rule | **no** |

| Executable vehicle | Value |
| --- | --- |
| Id | `usd-layer1-challenger-v1` |
| Label | Shared-source weighting experiment |
| Parent | `usd-layer1-challenger-v0` |
| Frozen | 2026-11-10 |
| Registry key | `challenger_v1` |
| Source | `backtester/lib/usd_layer1_backtester/challenger_v1.js` |
| Mechanisms / families / inputs | 9 / 7 / 9 |
| Total weight | 7 |
| Is the candidate | **no** |

Shared-source weighting experiment (challenger v1): the 2026-11-04 adjudication applied to the book, with one unit of say per shared source. Research only. The adjudication validates no sign, weight or threshold, and its own candidate returns CONFIG_BLOCKED until the requirements below are met.

| Assignment | Value |
| --- | --- |
| Id / version | `usd-l1-london-pit-conditional` v0.1.2 |
| Requirements / chains | 62 / 25 |
| Source document | `USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md`, sha256 `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` |
| Period | 2024-12-01 → 2026-11-30, 521 session starts |
| Gate | `ASTRA_CONFIRMED`, next `SOURCES_RESOLVED` |

## Does the target have complete executable rules?

**No. USD-L1-LONDON-PIT-CONDITIONAL leaves the sign, weight, threshold, fallback and gate of every factor undefined and its own register says so; usd-layer1-challenger-v1 runs, but on usd-layer1-challenger-v0's inherited thresholds, so it cannot stand in for the candidate's rules.**

The missing rules, in the candidate's own register's words:

| Requirement | Status | What is missing |
| --- | --- | --- |
| `X-06` | `UNRESOLVED` | The confirmed model requires frozen centring/scaling constants, coefficients, ordered thresholds, optional gate artefact, fallback priority, extractor versions and threshold artefacts. These are build inputs, not market data, and all are unresolved. |
| `X-07` | `UNRESOLVED` | Sample dates, splits, untouched holdout, exposure registry and warm-up are unresolved and belong in assignment configuration. No start date, observation count or power claim may be invented. |
| `X-11` | `UNRESOLVED` | DELTA_MIN, equivalence margin, coverage floor and calibration criterion are unresolved and must be frozen before validation/holdout. This version reports confidence metrics as not applicable, not zero error. |
| `TGT-03` | `UNRESOLVED` | r = log(P1/P0); UP if r > EPS_LABEL, DOWN if r < -EPS_LABEL, otherwise FLAT. EPS_LABEL is a nonnegative band justified from quote precision and frozen before final testing. |

| Requirement | Fields the specification names |
| --- | --- |
| `X-06` | mu_j; sigma_j>0; intercept/beta/gamma; THETA_DOWN/THETA_UP; gate artefact; FALLBACK_PRIORITY; model hashes |
| `X-07` | sample dates; development/validation/holdout split; exposure registry; warm-up |
| `X-11` | DELTA_MIN; equivalence margin; coverage floor; calibration criterion |
| `TGT-03` | P0; P1; EPS_LABEL |

The model's own record of what is unresolved, unchanged from the adjudication:

- the sign of every factor: no direction survives the adjudication as established
- the weight of every factor, and therefore any combined score
- every threshold, including the regime boundaries the implemented book inherits from v0
- the fallback for each input, and which inputs are optional rather than critical
- the conditional and abstention gates, including the release-window logic
- a registered sample, holdout, multiplicity and pass/fail plan

And the requirements the challenger itself carries as blocked:

- independent fresh-session review (the 2026-11-04 package adjudicates a same-session review)
- verified official ICE DXY methodology, source and exact 05:00 and next-05:00 endpoint coverage
- source clocks, vintages and system-receipt evidence for every selected input
- archived consensus, first actuals, prior revisions and positioning where a release factor is selected
- verified gold, equity, foreign-rate and funding instrument identity
- learned-model information bounds, and the actual duplicate and identity audit
- resolved model, fallback and optional-gate artefacts, with every coefficient estimated on development data
- a registered sample, holdout, multiplicity and pass/fail plan

| Executable vehicle: mechanism | Factor | Threshold |
| --- | --- | --- |
| `vix_regime` | `live.f1-vix-level` | 25 / 16 |
| `vix_momentum` | `live.f1-vix-level` | 1 index point |
| `us_2y` | `live.f2-us-2y-delta` | 5 bp |
| `us_10y_real` | `live.f4-real-yield-delta` | 5 bp |
| `broad_dollar_momentum` | `live.f5-dxy-delta` | 0.15% |
| `gold` | `live.f6-gold-delta` | 0.5% |
| `equities` | `live.f10-equity-versus-usd` | 0.5% |
| `eurusd_mirror` | `fx.usd-session-momentum` | 0.15% |
| `usdjpy_mirror` | `fx.usd-session-momentum` | 0.15% |

Every one of those numbers is inherited from `usd-layer1-challenger-v0` without a fitted parameter:
6 usable mechanisms minimum, a 0.2 agreement deadband,
5 conviction bands and 7 shared-source families holding one unit each.
That is why the vehicle can run and still not be the candidate's rule.

Closing rule: the missing rules close only through the candidate's own artefacts (frozen coefficients, thresholds, gates and a registered evaluation plan) or a new versioned specification - never by adopting another book's numbers.

## The two books that are not the target

### `usd-l1-factor-rulebook-v2.0.0-draft` — the twenty-five-factor book and its 23-input table

A proposal drafted 2026-12-05: twenty-five rows, twenty-three prepared inputs, six voting families, five bands and a family-balanced vote, awaiting ratification.

Why it is refused as the target:

- it is a proposal, not a ratified model: its own file records status DRAFT_UNAPPROVED_NOT_FROZEN and ratification PENDING, and that nothing in it is approved, frozen or consumed
- ratifying or implementing it as the challenger would change the target identity by declaration, which is the owner's decision and not a builder's
- the candidate's own register forbids filling an unresolved numeric parameter, weight, threshold or lookback, which is what adopting a draft's thresholds would do

Kept, not merged: it stays reviewable and unratified as separate work, and its 23-row table stays out of the target's rule set.

Where it lives:

- `config/usd_l1_factor_rulebook_v2_draft.json`
- `data/usd-layer1-inputs/model-candidate-v2-proposal.json`
- `data/usd-layer1-inputs/units-and-operands-v2-review.json`
- `docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md`
- `docs/research/usd-session/v2/UNITS_AND_OPERANDS_REVIEW_20261205.md`

### `USD-L1-25F-H1-v0.1.0` — the nine-series H1 package

A pre-evaluation research hypothesis over twenty-five adjudicated rows and nine declared features, with three voting families and its own thresholds and conviction bands.

Why it is refused as the target:

- its own rulebook states that its choices change the model relative to the original intended specification
- its thresholds (5 bp, 0.30%, 0.15%, 1%) and its bands are H1 design choices, not the candidate's
- selecting it would make a different model the subject of the run, which is the substitution the owner corrected

Kept, not merged: it remains a benchmark contract over nine audited series as separate work, and is not the target.

Where it lives:

- `backtester/packages/USD-L1-25F-H1-v0.1.0/RULEBOOK.md`
- `backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json`

## The contract's run subject does not offer the target

`U1` asks which contract is the subject of the run. The contract offers `usd_candidate_25f_v1` and `usd_l1_25f_h1`, and neither of them is the target.

The contract offers the twenty-five-factor book and the nine-series H1 package, and neither is the target; the correction names the target here so a run subject is chosen from the intended model rather than from what carried rules.

## The DGS2 collection stays compatible, and nothing is collected again

| Field | Value |
| --- | --- |
| Primary requirement | `CH-F2` on `live.f2-us-2y-delta` |
| Also names DGS2 | `CH-F2`, `CH-F3`, `CH-F18`, `CH-F21` |
| Compatible with the target | **yes** |
| Collection required again | **no** |
| Stored set | 6 sealed sessions of dataset version 3, `24f6fc13835a4fcb…` |

DGS2 is the series CH-F2 names on live.f2-us-2y-delta, an unresolved series requirement of the candidate's own specification; collecting it closes a data gap the specification already states, and it assumes no sign, weight, threshold or gate.

Packaging DGS2 answers a data requirement; it does not give the candidate a rule, and it must not be reported as progress toward a call.

The register names 4 requirements that read DGS2 (CH-F2, CH-F3, CH-F18, CH-F21), all UNRESOLVED, out of 62; one series is not the model.

The 6 stored sessions are sealed and unchanged, the request still targets dataset version 4, and correcting the identity rewrites no data and issues no new retrieval plan.

## Standing instruction, recorded rather than re-asked

- **independent_review_before_accuracy** — independent review before headline accuracy publication was instructed on 2026-12-05 and is a standing constraint, not an open question and not something to re-ask (`GIVEN_2026_12_05`)

## What this does not establish

- that the candidate has a rule: rule_defined stays false and CONFIG_BLOCKED stands
- that the challenger v1 book is the candidate: it runs, on challenger v0's inherited thresholds, and is labelled a research proxy
- that either older book is ratified, withdrawn or changed: both stay exactly where they were, as separate work
- that any accuracy, readiness or coverage claim may be published: none is made here and the independent review stands
- that the authorised DGS2 collection has started, or that it is a step toward a call

## Where to check each claim

- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/assignment.config.json`
- `data/usd-layer1-inputs/contract-v1.json`
- `config/usd_l1_factor_rulebook_v2_draft.json`
- `backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json`
- `backtester/packages/USD-L1-25F-H1-v0.1.0/RULEBOOK.md`
- `data/usd-layer1-backtester/gatherer/front.v3.seal.json`

Rebuild and check: `node scripts/build_target_model_identity.js [--check]`. It is a derived artefact: it refuses to
render if the assignment records name different assignments, if the draft rulebook is no longer a draft, if the H1
rulebook no longer carries the sentence quoted in its refusal, or if the candidate ever declares executable rules.
