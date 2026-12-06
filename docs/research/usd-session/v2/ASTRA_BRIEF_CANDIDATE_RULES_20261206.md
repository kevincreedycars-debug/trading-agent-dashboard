# Astra brief: the four choices that stand between the candidate and a first honest run

2026-12-06 · model-research handoff · research only · the gatherer's collection plan is not reopened by this note

## What is being asked, in one paragraph

`USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0, 05:00 London to 05:00 London) remains `CONFIG_BLOCKED`: no
accepted artefact gives it a sign, a weight, a threshold, a gate, a sample split, an evaluation margin or a label band.
Its own requirement register leaves four rows unresolved - `X-06`, `X-07`, `X-11`, `TGT-03` - and
`usd-layer1-challenger-v1`, the frozen executable vehicle, runs on `usd-layer1-challenger-v0`'s inherited numbers. The
engine can now read the gatherer's prepared packages and refuses to score, so the blocker is a decision, not plumbing.
This note states, for each row, what the missing choice controls, what the research already fixes, what has to be
decided, what may only be estimated on development data, what has to be frozen before any holdout is examined, and
where to read it.

**Two prohibitions bound every answer below.** No coefficient, weight, threshold, lookback or band may be invented, and
no other book's numbers may be inherited into the candidate: `usd-layer1-challenger-v0`'s equal weights, VIX 25/16,
5 bp, 0.15%/0.5%, six-mechanism floor, 0.2 deadband and five bands are the vehicle's labelled proxy, the
twenty-five-factor draft is `DRAFT_UNAPPROVED_NOT_FROZEN` with ratification `PENDING`, and `USD-L1-25F-H1-v0.1.0`
records that its own choices change the model. Adopting any of them is the substitution the 2026-12-05 correction
refused. Decisions already given are not reopened here; this brief only collects the open ones.

## X-06 - the model artefact

**What the missing choice controls.** Everything that turns a factor reading into a vote. The register names the missing
pieces: `mu_j` and `sigma_j > 0` (how each factor is centred and scaled), `intercept/beta/gamma` (how the conditional
combination is formed), `THETA_DOWN`/`THETA_UP` (the ordered cut points that map a score to DOWN, FLAT or UP), the
optional gate artefact (the condition that must hold before the model speaks at all), `FALLBACK_PRIORITY` (the order in
which factors stand in for one another, or that none does), and the model hashes (which artefact version a run is bound
to). Without them the pipeline cannot produce a direction; with borrowed ones it produces another model's direction.

**What the candidate's own research already establishes.** The structural rules, which are not thresholds: one source
print feeds one vote however many chains name it; a missing value is absent and never zero; nothing observed or
published after 05:00 London may price the cutoff; a factor the research excludes is not required and must not block a
call. The 2026-11-04 adjudication validates no sign, weight or threshold for any factor - that is a finding, not an
omission.

**What requires a design decision.** Whether the candidate is a fitted model at all (in which case `mu_j`, `sigma_j`,
`intercept/beta/gamma` and the `THETA` cut points are its parameters) or a rule-based one with declared cut points and
no fitting (in which case X-06 reduces to the cut points, the gate and the fallback order). Whether a gate artefact
exists, and whether `FALLBACK_PRIORITY` permits any substitution given that a declared substitute is a proxy and not the
input.

**What may only be estimated on development data.** If the candidate is fitted: the centring and scaling constants and
the coefficients, estimated on the development window only. If it is rule-based: the cut points may be calibrated on
development data, but the rule that produces them has to be declared first. Nothing here may be estimated on, tuned
against, or revised after seeing validation or holdout outcomes.

**What must be fixed before any holdout is examined.** The full artefact - parameters or cut points, gate, fallback
order and the hashes of the files that carry them - frozen as a versioned file, together with the extractor versions the
register names. The `CONFIG_BLOCKED` status changes only when that artefact exists.

**What to read.** `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json`
(row `X-06`, question `Q-10`), `.../04_RESOLUTION_LOG.md` (row 93: model artefacts stay unresolved but are not a
universal collection blocker), `backtester/lib/usd_layer1_backtester/model_identity.js` (`INTENDED_MODEL`,
`CONDITIONAL_FACTORS`, `INPUT_FRESHNESS_BUSINESS_DAYS`), `backtester/lib/usd_layer1_backtester/challenger_v1.js`
(`MECHANISMS`, `MECHANISM_SPECS`, `RULES`, `STATUS`) for what the proxy currently does, and
`docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md` for the proposal that must **not** be ratified as the
candidate.

## X-07 - the sample and its splits

**What the missing choice controls.** Which mornings the model is developed on, which are validation, and which are
holdout and may be looked at once. It also controls the exposure registry (how many times a given factor or rule has
already been tried on the same data) and the warm-up (how many observations precede the first scored morning). Without
it, any accuracy figure is a figure about an unknown sample.

**What the candidate's own research already establishes.** The requested collection window is recorded independently of
what the sources turn out to cover: 2024-12-01 to 2026-11-30, 521 session starts, confirmed 2026-12-01 by owner
instruction, with per-source warm-up declared in the assignment configuration (20 business days for rates, 5 for VIX,
90 calendar days for events). That is a collection scope, not a development/holdout split, and it is not shortened to
match source availability.

**What requires a design decision.** The three sets of dates and their boundaries; whether any embargo or purge separates
them; what the exposure registry counts and where it lives; and the eligible-start population and holiday policy that
table 8 of the resolution log still names as open (`TGT-04`, `X-07`, owner and Astra).

**What may only be estimated on development data.** Power and any observation-count claim. No start date, observation
count or power claim may be invented, and the split may not be chosen because a particular split makes a result
significant.

**What must be fixed before any holdout is examined.** The dated split, the embargo rule, the registry's recorded
contents at the moment of freezing, and the warm-up - all written into the assignment configuration before the holdout is
read once. The resolution log's correction stands: no availability-driven auto-selection.

**What to read.** `.../v0.1.2/requirements.register.json` (row `X-07`, question `Q-10`),
`.../v0.1.2/assignment.config.json` (`period`, `period.warmup`, `session`), `.../04_RESOLUTION_LOG.md` (row 94 and
table 8, line 255), `docs/research/usd-session/v1/session_contract_v1.json` for the cutoff and endpoint contract that
dates the sessions, and `data/usd-layer1-inputs/window-v1.json` / `gatherer-status-v2.json#period` for the window the
gatherer is collecting against.

## X-11 - the evaluation margins

**What the missing choice controls.** When an evaluation may say anything at all. `DELTA_MIN` is the smallest
difference worth reporting; the equivalence margin is the band inside which a result is treated as no evidence of value;
the coverage floor is how much of the requested period must be present before a comparison is admissible; the
calibration criterion is what a probability has to satisfy before it is published as one. Without them, "accuracy" and
"no value" are both unfalsifiable.

**What the candidate's own research already establishes.** An insignificant coefficient alone is not evidence of no
value, and this version therefore reports confidence metrics as not applicable rather than as zero error. That is the
register's own wording and it is the standard the margins have to meet.

**What requires a design decision.** The four values themselves, and the multi-comparison rule they sit inside: the
resolution log keeps `X-09` (purge/embargo blocks) and `X-10` (family and error level) open as evaluation-owner
decisions, so `X-11` cannot be settled in isolation from them.

**What may only be estimated on development data.** The scale of the outcome distribution that makes a margin meaningful
- the dispersion of the label the model predicts - and nothing else. The margins themselves are chosen and frozen, not
fitted to a holdout result.

**What must be fixed before any holdout is examined.** All four values, the comparison family they are judged in, and the
statement of what would count as failure, frozen in one evaluation record before the holdout is read.

**What to read.** `.../v0.1.2/requirements.register.json` (row `X-11`, question `Q-10`), `.../04_RESOLUTION_LOG.md`
(row 98, and rows 95-97 for `X-09`/`X-10`), `docs/research/usd-session/v2/OUTCOME_SESSION_SCORABILITY_20261205.md` for
which outcome sessions can be scored at all, and `data/usd-layer1-backtester/input-retrieval-v1.json` for the
availability rule an evaluation inherits.

## TGT-03 - the label band

**What the missing choice controls.** What counts as an outcome. The register fixes the formula - `r = log(P1/P0)`, UP
if `r > EPS_LABEL`, DOWN if `r < -EPS_LABEL`, otherwise FLAT - and leaves `EPS_LABEL` open: a nonnegative band that
separates a real move from quote noise. Every accuracy, hit rate and abstention comparison is measured against it, so a
band that is too tight turns noise into signal and a band that is too wide turns signal into FLAT.

**What the candidate's own research already establishes.** The formula itself, and the rule that FLAT is an outcome
class rather than an automatic no-call. `P0` and `P1` are the 05:00 London quotes one local day apart
(`session_contract_v1.json`); the label is a USD move, priced in the same instrument as the DXY target, and the
resolution log accepts the formula unchanged while recording that `EPS_LABEL` is a label decision and not a
data-acquisition value.

**What requires a design decision.** The band's value, justified from quote precision (tick size and bid-ask at the
05:00 quote) rather than from a target hit rate, and which instrument supplies the quotes. If the DXY target is
unavailable and a proxy is used, that is stated as a proxy and not as the label.

**What may only be estimated on development data.** The quote-precision measurement that justifies the band. No band is
chosen because it improves a development hit rate.

**What must be fixed before any holdout is examined.** `EPS_LABEL`, the quote instrument and its precision evidence,
frozen in the label configuration before the holdout is read once.

**What to read.** `.../v0.1.2/requirements.register.json` (row `TGT-03`, question `Q-03`, fields `P0`, `P1`,
`EPS_LABEL`), `.../04_RESOLUTION_LOG.md` (row 40: label formula accepted, `EPS_LABEL` is a label/coordinator decision),
`docs/research/usd-session/v1/session_contract_v1.json`, and
`docs/research/usd-session/v2/OUTCOME_SESSION_SCORABILITY_20261205.md`.

## What the engine will do when these are answered

`lib/layer1_backtesting/challenger_input_consumer.js` already validates the whole selection and publishes what it read.
When a frozen X-06 artefact exists it stops reporting `CONFIG_BLOCKED`; when X-07 and X-11 exist a split and a margin
can be applied to the sessions it consumes; when TGT-03 exists the 25 chains have an outcome to be scored against. Until
then it prints `scoring.allowed: false` with those four requirement ids, which is the honest state:
`data/usd-layer1-inputs/challenger-input-consumption-v1.json`.

## What this brief does not do

It does not choose any value, estimate anything, ratify the twenty-five-factor draft, promote `USD-L1-25F-H1-v0.1.0`, or
give the gatherer a new task: `usd-l1-london-pit-conditional` v0.1.2 keeps its collection and preparation plan, and the
open questions in its resolution log stay with the owners the log already names.
