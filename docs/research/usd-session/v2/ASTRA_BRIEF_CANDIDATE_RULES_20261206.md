# Astra brief: the four choices that stand between the candidate and a first honest run

2026-12-06 · model-research handoff · research only · the gatherer's collection plan is not reopened by this note
(updated 2026-12-07 with the version-6 delivery recorded in "What the store holds today", and with three corrections:
the holdout audit now separates coverage work from reading an outcome and marks unverified exposure as unverified;
model design is stated as the expected answer, with fabrication and silent inheritance as the prohibitions; and
dataset acceptance is separated from model-rule approval. No decision in this brief moves.)

## What is being asked, in one paragraph

`USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0, 05:00 London to 05:00 London) remains `CONFIG_BLOCKED`: no
accepted artefact gives it a sign, a weight, a threshold, a gate, a sample split, an evaluation margin or a label band.
Its own requirement register leaves four rows unresolved - `X-06`, `X-07`, `X-11`, `TGT-03` - and
`usd-layer1-challenger-v1`, the frozen executable vehicle, runs on `usd-layer1-challenger-v0`'s inherited numbers. The
engine can read the packages the gatherer has published and refuses to score; the ones it has sealed but not yet
published it also refuses, at the identity join. So the blocker is a decision, not plumbing.
This note states, for each row, what the missing choice controls, what the research already fixes, what has to be
decided, what may only be estimated on development data, what has to be frozen before any holdout is examined, and
where to read it.

**Designing the model is the expected answer; two prohibitions bound how a design may be supported.** A proposal may
choose anything the register leaves open - fitted or rule-based, the centring and scaling, the coefficients, the cut
points, the gate, the fallback order, the split, the margins, the band - and it may put forward a number with no
evidence behind it **provided it says so**: "this is a prior and I have no measurement for it yet" is a complete,
reviewable proposal, and it is a better answer than a number dressed in support it does not have. What is refused is
support that does not exist, and inheritance nobody admits to:

- **No fabricated support.** An invented citation, a reference to work that does not say what it is claimed to say, a
  backtest nobody ran, or a statistic with no producing record is worse than an admitted prior, because there is
  nothing to review and a false authority behind it.
- **No silent inheritance.** `usd-layer1-challenger-v0`'s equal weights, VIX 25/16, 5 bp, 0.15%/0.5%, the
  six-mechanism floor, the 0.2 deadband and its five bands are the vehicle's labelled proxy; the twenty-five-factor
  draft is `DRAFT_UNAPPROVED_NOT_FROZEN` with ratification `PENDING`; `USD-L1-25F-H1-v0.1.0` records that its own
  choices change the model. Carrying any of those numbers into the candidate **without saying that is what happened**
  is the substitution the 2026-12-05 correction refused. Carrying one **while naming it as adopted, giving its own
  justification and the argument for why it transfers to this candidate**, is a proposal that can be reviewed on its
  merits - and the review may still refuse it, or refuse the transfer argument while accepting the number.

Decisions already given are not reopened here; this brief only collects the open ones.

### How to read this brief: four kinds of statement, kept apart

Everything below is one of four kinds, and the labels are not interchangeable:

- **Observed** - a measurement someone made and can re-run, reported with the command or file that produced it.
  Nothing observed is a choice, and a measurement of the past is not a forecast.
- **Proposed** - a choice put forward for review. It carries no force until it is reviewed, registered and frozen; a
  proposal written in this brief or anywhere else is still a proposal.
- **Fitted** - a number estimated from development data. It exists only with the estimation record that produced it,
  the window it was estimated on, and the version of the rule it belongs to.
- **Validated** - a frozen artefact evaluated on data not used to build it, against margins declared before the
  evaluation ran. **Nothing about this candidate is in this class**, and this brief publishes no accuracy figure.

A sentence without one of these labels is a requirement or a definition, not a result.

### What Astra is invited to do, and what a proposal is worth

Astra is invited to **design the candidate's model and its development procedure**, and to do so across all four open
rows rather than only the first: a rule-based scoring scheme with declared cut points, or a fitted one with its
centring, scaling and coefficients; the gate and the fallback order; the dated split, embargo and warm-up the rules are
to be estimated and evaluated on; the margins and the comparison family they sit inside; and the label band with the
quote precision behind it. A view on `X-09` and `X-10`, which `X-11` inherits, is part of the same answer. It is welcome
in whatever form is easiest to review - a written rule, a versioned configuration, or a draft artefact with its
reasoning - and a partial answer is useful: one row settled, or a design that names what it still needs, is progress
this brief can record and the register can hold.

Three limits apply to it, and none of them is a reason not to propose:

- **A proposal is not an approval.** It is reviewed independently, and it becomes the candidate's rule only when it is
  registered against `X-06`/`X-07`/`X-11`/`TGT-03` and frozen with the digests of the files that carry it.
- **Support must be real, or explicitly absent.** A proposal states what it rests on - a mechanism, a published
  regularity, a structural argument, or an explicit "this is a prior with no evidence yet, and here is why I would still
  start there". All four are reviewable; only the first three are evidence, and the brief will label them as such. An
  invented citation or a fabricated backtest is not reviewable at all.
- **Adoption must be named.** A proposal that reuses `usd-layer1-challenger-v0`'s thresholds, the draft v2 book's rules
  or the H1 package's inputs is a proposal to adopt a substitute: it is reviewable **when it says so**, gives the
  transfer argument and carries its own justification, and it is refused as the candidate's rule when it arrives
  unlabelled. Silence about provenance is the failure, not the act of borrowing.


### What the store holds today, measured rather than assumed (version 6, delivered 2026-12-06)

**Observed, in the gatherer's records rather than in this brief's earlier read.** The authoritative delivery is dataset
**version 6**, sealed as `datasets/front.v6.seal.json`: **521 stored of 521 declared, 0 duplicates, 0 missing,
0 outside, 521 digests reproduced**, run `74fe6daa-7371-4ef5-8a8b-1c148d3ae72d`, storage read back as 521 packages,
527 observations and 1,054 availability rows. The engine-input export over those stored rows reports **521 records
carrying a value** (519 under version 5), the cutoff audit reports `cutoff leak: 0`, `rule B operand-count
distribution [[6,521]]` and `operandsFor departs from rule B: 0`, and every earlier seal still reproduces from its own
rows (`v3 6/6, v4 521/521, v5 521/521, v6 521/521`). The dataset identity is unchanged from version 5 -
`a0ec8618...` - which is the machine-checkable statement that the stored source levels did not move; the manifest
digest moved because each package's id covers its retrieval receipt. Sources:
`docs/data-gatherer/DGS2_WARM_UP_COLLECTION_V6_20261206.md` §6 and `DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md` §3a.

**What the earlier four absences were, now that the repair is on the record.** Under version 4 the sessions
2024-12-02 to 2024-12-05 carried no derived value, and this brief listed three possible causes and refused to choose
between them from outside the gatherer. The gatherer has since established which one applies, and it is the first:
**insufficient warm-up history**. Version 5's seven-day warm-up reached only five DGS2 business days because
2024-11-28 was Thanksgiving, so 2024-12-02 was two observations short of the six its declared transform reads and
2024-12-03 one. Under the owner's `D1-WARMUP-FLOOR` instruction of 2026-12-06 the DGS2 observation read floor moved to
2024-11-21, and the two added observations were checked against each affected session's 05:00 London cutoff before
use: the observation dated 2024-11-21 was first released `2024-11-22T05:00:00Z` and the one dated 2024-11-22 on
`2024-11-25T05:00:00Z`, seven and ten days ahead of the earliest session that reads them, so neither is a look-ahead.
Separately, the export had been choosing operands by observation **date** where the package builder holds the level to
the session's release **instant**; that date rule was replaced rather than kept beside the cutoff rule, which is why
the comparable figure under version 5 is 519 of 521 and not the 520 first reported. Nothing was interpolated,
back-filled or zeroed: every session now computes a change from operands that had been published before its cutoff.

#### Version 4, kept as the measurement that motivated the warm-up request (superseded)

**Observed, 2026-12-06.** A full-window export pinned to dataset version 4, read from
`data_gatherer_current_session_packages` at 2026-12-06T17:44:48Z: **521 packages; 517 derived values available** over
2024-12-01 to 2026-11-30, one version and nothing mixed into it, 521 of 521 content digests reproduced. The four
sessions without a value - 2024-12-02, 2024-12-03, 2024-12-04, 2024-12-05 - each carried fewer than the six operands
their declared transform reads. Those four absences are **closed in version 6, by measurement**. The paragraph is kept
because it is the measurement the warm-up request rests on, not because it describes the current store.

Three consequences follow, and none of them is a decision.

- The 521 sessions are collection scope carried through to measurement, not a development, validation or holdout
  split. X-07's dates, embargo and warm-up stay open. Version 6 removes the four-session absence; a complete value
  column is a data fact and not a sample design, and it does not turn 521 collection-scope sessions into 521
  development sessions.
- One stored component is what the executable vehicle declares, and it is not a count of the candidate's factors.
  `usd-layer1-challenger-v1`, the frozen proxy, declares **nine inputs** across its nine mechanisms, and this dataset
  carries one of them (`us_2y_d5_bps`). The candidate's own checklist is its register's **twenty-five adjudicated
  factor chains** (`chains`, ids such as `live.f1-vix-level`) and its **62 requirements**. **No mapping from those
  chains to the 23-row units table, to `contract-v1.json`'s nine H1 inputs, or to the draft v2 book's inputs appears
  in the register**, and this brief supplies none: those are other models' contracts. One of nine is not one of
  twenty-five, and a prepared field inside another book's contract is not one of the candidate's inputs.
- The engine's consumer still refuses version 6, and it refuses at two stages rather than one. Measured in this
  checkout on 2026-12-07: `--dataset-version 6` refuses at the **dataset** stage for both directories it can read
  (`data/usd-layer1-backtester/gatherer/front.v6.json` and `.local/engine-input/gatherer/front.v6.json` are absent, so
  nothing is selected), and the version-4 run shows the second gate that would follow: `refused at: identity`,
  `dataset.version: expected "3", received "4"`, because the published `gatherer-status-v2.json` still names
  `identity.dataset.version: "3"` with six packages of a 521-session period. Two gates, one cause: the store has
  moved to version 6 and the published identity has not been republished since 2026-12-02. That is the identity join
  working as intended. It clears when the gatherer republishes the 521 identities through its own status builder, and
  it is not cleared here by writing the gatherer's identity on its behalf, by relabelling a file, or by exporting a
  newer version into the private directory.

One earlier statement is corrected. The version-3 pin over the full window returned no rows, and that was reported
as version 3 no longer existing; it does not establish that. The read goes to `data_gatherer_current_session_packages`,
a **view**, so the result shows that no version-3 row is *current*, not that none is *retained* in
`data_gatherer_session_packages`. Measured in this repository, the sealed version-3 document
(`data/usd-layer1-backtester/gatherer/front.v3.json`) still resolves and reproduces its six digests, while its six
package ids are disjoint from the six ids published in the version-3 run manifest — the number identifies a run, not
a set of packages. Retention was the gatherer's to confirm, and its version-6 record answers the part that matters
here: `verify:dataset-identity-earlier` reports `v3 6/6, v4 521/521, v5 521/521, v6 521/521` digests reproduced from
each version's own archived rows, so versions 1 to 5 are retained and readable. The disjoint-ids fact therefore stands
as a statement about the version number, not about loss. Of the two asks in
`.../v0.1.2/qa/V4_RECONCILIATION_REQUEST_20261206.md`, this one and the warm-up cause are answered in the note's own §9;
reconciliation and republication of the 521 version-6 identities are what remain open.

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
input. A rule-based declaration is a **complete** answer here - it is not a weaker answer than a fitted one - and it is
the cheaper thing to review first.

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
match source availability. Measured in the gatherer's own records on 2026-12-06, dataset version 6 holds 521 session
packages and 521 derived values; that is the scope arriving complete, still not a split. The version-4 read of the same
window (521 packages, 517 derived values) is superseded and is kept above as the measurement that motivated the
warm-up request.

**A holdout audit: what the stored evidence shows, and what it cannot show.** The distinction this audit turns on is
between *touching a series* and *reading an outcome*, and then between *reading an outcome* and *using it to choose a
rule*. Fetching a tape, pricing it at the session boundaries, checking that a requested window is filled: every one of
those is collection and preparation, and none of them establishes that anyone looked at what the market did. A fetch
that reproduces 35 candles says the candles exist, not that a move was inspected. The presence of an outcome artefact
is the same kind of statement: it records that an outcome was committed, not that a person read it. So this audit
records two separate exposures per date range - **were the outcomes inspected**, and **were they used to choose this
candidate's rules** - and writes `UNVERIFIED` where the repository holds no record either way. Measured here on
2026-12-06:

| What exists | On which dates | By what | Outcomes inspected? | Used to choose this candidate's rules? | Evidence |
|---|---|---|---|---|---|
| 486 committed outcome sessions; the run stops at 2026-10-12 | 2024-12-02 → 2026-10-12 | the proxy's control contract, recording coverage and readiness (0 of 521 mornings ready) | **UNVERIFIED** - the artefact records that an outcome is committed and what was not ready, not that anyone read the moves | **NO** - the candidate has no rule, so no rule of its own has been selected against anything | `data/usd-layer1-backtester/input-status-v1.json`, blocks `outcome_coverage` and `valid` |
| A 35-session outcome tape priced at both 05:00 London boundaries; 35 of 35 start boundaries carry a candle, 27 of 35 end boundaries do | 2026-10-13 → 2026-11-30 | the tape fetch of 2026-12-05, which is a coverage check | **NO, by the fetch itself** - boundary coverage says the candles exist | **NO** - no rule existed to select | `data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json`; `DECISION_PACK_20261205.md` row D-10 |
| A split over the same mornings, by another model | 725 mornings, 2024-01-02 → 2026-10-12 (325 development, 400 "unseen") | the 25-factor engine's own run, which did read outcomes over its development set | **YES, by that model** - a fact about its exposure, not this candidate's | **NO** - its rules are not this candidate's rules, and its "unseen" label is not this candidate's holdout | `data/usd-layer1-backtester/run-v1.json`, `sessions[].split` |
| Stored inputs, no outcomes | 6 sessions 2026-11-23 → 2026-11-30 (version 3); 521 sessions (versions 4, 5 and 6) | the gatherer, read back by the engine's consumer | **NO** - values only | **NO** | `data/usd-layer1-backtester/gatherer/front.v3.json`; `data/usd-layer1-inputs/challenger-input-consumption-v1.json`; `docs/data-gatherer/DGS2_WARM_UP_COLLECTION_V6_20261206.md` |

Four statements follow, and the first corrects this brief's earlier wording.

- **Price coverage is not contamination.** Downloading a series, confirming that a boundary carries a print, or
  reconciling a coverage count does not make a range contaminated, and this brief no longer writes a fetch up as if it
  did. What contaminates is an outcome entering a choice: a coefficient estimated on it, a cut point picked because of
  it, a split moved to suit it.
- **The earlier claim was stronger than its evidence.** This brief previously said the outcome of every session had
  "been looked at at least once", citing the 486 committed outcomes and the 35-session fetch. Those artefacts support
  something narrower: 486 outcomes are committed, and 35 were fetched and priced. Neither records a reading, and
  neither records a dependent choice. The exposure on those ranges is `UNVERIFIED`, and unverified is the word for it -
  not "contaminated" and not "clean".
- **Inspection that did happen is recorded as somebody's, not as a blanket fact.** The only evaluation in the table
  that demonstrably read outcomes is the 25-factor engine's, on its own development set, for its own rules. That is a
  disclosed exposure over the same calendar dates, and it is why a range cannot be called untouched merely because
  *this* candidate never fitted on it: the data has been through another book, and that book's label cannot be
  inherited without its numbers.
- **So no date range inside 2024-12-01 to 2026-11-30 can be asserted untouched today** - not because everything has
  been examined, but because the examination is not fully recorded and one range is known to have been read by another
  model. X-07 therefore has three honest shapes: record the exposure per range and per rule, marking the unknown parts
  `UNVERIFIED`; freeze a holdout defined by **independence from the candidate's rule** - dates never used to fit,
  select or revise it - while disclosing the calendar's re-use; or declare the first evaluation **retrospective** and
  publish it under X-11's margins. What is unavailable is a certificate of virginity. What is not required is one:
  independence is the property a holdout has to have, and it is written down in the exposure registry rather than
  inferred from who downloaded what.

**What requires a design decision.** The three sets of dates and their boundaries; whether any embargo or purge separates
them; what the exposure registry counts and where it lives, including which of its entries are `UNVERIFIED`; and the
eligible-start population and holiday policy that table 8 of the resolution log still names as open (`TGT-04`, `X-07`,
owner and Astra).

**What may only be estimated on development data.** Power and any observation-count claim. A proposed start date, count
or power figure is welcome as a proposal and must arrive labelled as one; what is refused is one presented as if it had
been computed, and a split chosen because it makes a particular result significant.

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

## What an answer has to contain to be usable

The run binds to fields, not to prose, so each answer has to arrive in the terms the code already checks. The
minimum for each row:

| Row | The answer arrives as | Where a run binds to it |
| --- | --- | --- |
| X-06 | one versioned artefact: either fitted parameters (`mu_j`, `sigma_j > 0`, `intercept`/`beta`/`gamma`) with ordered `THETA_DOWN < THETA_UP`, or declared cut points and no fitting; plus a gate artefact or an explicit "no gate", `FALLBACK_PRIORITY` or an explicit "none", and the digests of the files that carry them | `CANDIDATE.rule_defined` and `config_status` in `target_model_identity`, and the artefact digest a run seals under |
| X-07 | dated development / validation / holdout boundaries inside 2024-12-01..2026-11-30, the embargo or purge rule, the per-source warm-up, and the exposure registry's recorded contents at the moment of freezing | the split written into `assignment.config.json` before the holdout is read once |
| X-11 | `DELTA_MIN`, the equivalence margin, the coverage floor, the calibration criterion, and the comparison family with its error level | `scoringVerdict`'s `allowed` flag and the frozen evaluation record |
| TGT-03 | `EPS_LABEL` with the quote-precision evidence that justifies it, and the instrument that supplies `P0` and `P1` | the label the stored sessions are scored against, and `scoringVerdict`'s `label_unresolved` blocker |

Two dependencies cannot be designed away: X-11 inherits the open `X-09` and `X-10`, and TGT-03 inherits the
quote-precision evidence. An answer that arrives without them is recorded as pending rather than applied.

## What the engine will do when these are answered

`lib/layer1_backtesting/challenger_input_consumer.js` already validates the whole selection and publishes what it read.
When a frozen X-06 artefact exists it stops reporting `CONFIG_BLOCKED`; when X-07 and X-11 exist a split and a margin
can be applied to the sessions it consumes; when TGT-03 exists the 25 chains have an outcome to be scored against. Until
then it prints `scoring.allowed: false` with those four requirement ids, which is the honest state:
`data/usd-layer1-inputs/challenger-input-consumption-v1.json`.

**Dataset acceptance and model-rule approval are two permissions, and neither one is the other.** Accepting a dataset
says the store and the engine agree on 521 package identities and digests; it says nothing about whether a rule may be
used, and it does not make one. Approving a rule is the register's decision, taken per row, reviewed and frozen. So the
gate that stands between them is written to read rather than to assume: while any of the four rows is `UNRESOLVED`, the
acceptance step requires `scoring.allowed: false` and requires that requirement to be named among the blockers; once the
register carries a resolution for all four, it reports the verdict as the rules' own evidence and accepts the dataset
either way. Nothing in this tree requires `X-06`, `X-07`, `X-11` or `TGT-03` to **stay** open - a check that did would
make resolving them break the engine, and would quietly turn "not yet" into "never". Equally, nothing in it may be read
as approval: a green acceptance run is a connection between two stores on the day it ran.

The question "could a given stored version be consumed?" is answerable without writing anything. The export pins the
version and refuses rows that carry another one:

    node scripts/export_engine_input_dataset.js --window full --dataset-version 6 --out .local/engine-input/gatherer/front.v6.json

and the consumer reports the version it would select, its own refusal if it has one, and writes nothing:

    npm run consume:gatherer-dataset -- --dataset-version 6 --dataset-dir .local/engine-input/gatherer

Run on 2026-12-07 in this checkout, both commands refuse, and each refusal is a different stage of the same finding:

```
$ npm run consume:gatherer-dataset -- --dataset-version 6
dataset version 6 selected for consumption; nothing was written
ok: false; refused at: dataset
rows drawn: 0; scoring allowed: false
  dataset: "data/usd-layer1-backtester/gatherer/front.v6.json" - no gatherer dataset version 6 exists for front:
  data/usd-layer1-backtester/gatherer/front.v6.json is absent, so nothing is selected

$ npm run consume:gatherer-dataset -- --dataset-version 6 --dataset-dir .local/engine-input/gatherer
dataset version 6 selected for consumption; nothing was written
ok: false; refused at: dataset
rows drawn: 0; scoring allowed: false
  dataset: ".local/engine-input/gatherer/front.v6.json" - no gatherer dataset version 6 exists for front:
  .local/engine-input/gatherer/front.v6.json is absent, so nothing is selected
dataset directory read: .local/engine-input/gatherer/front.v6.json

$ npm run consume:gatherer-dataset -- --dataset-version 4 --dataset-dir .local/engine-input/gatherer
dataset version 4 selected for consumption; nothing was written
ok: false; refused at: identity
rows drawn: 0; scoring allowed: false
  dataset.version: expected "3", received "4" - the status and the dataset document disagree about which version
  holds these packages
dataset directory read: .local/engine-input/gatherer/front.v4.json
```

The first two need an export this checkout cannot make, because it holds no storage credential: the version-6 document
belongs to the gatherer's own export. The third needs nothing and shows the gate that will still stand once an export
exists — the published status has not named a version since 2026-12-02. Neither refusal was cleared here.

A full-window export carries every stored value, so it lives in a private directory that git ignores and never in
`data/`; `--dataset-dir` is how it is read from there, and the published directory remains the default so an absent
flag reads exactly what it read before. Only identities, digests, counts and the consumer's record are published.

Both commands are readers. Neither scores, and neither may be pointed at a version whose identity has not been
republished by the gatherer.

### What consuming version 6 will and will not prove

When the gatherer's republication lands, the engine-side check is repeatable and it separates two things that are
easy to blur:

- **What loading proves.** That the store and the engine agree on 521 package identities — session date, package id
  and content digest each matched, `status_agreement.matched` 521 with none unidentified or mismatched — that every
  digest reproduces from the stored document, and that all 521 records arrive carrying a prepared value rather than a
  filled gap (521 of 521 under version 6; 517 of 521 under version 4, with the difference explained by the warm-up
  repair and not by a change to any stored level).
- **What loading does not prove.** Model readiness, historical accuracy, or even that a run could start: scoring stays
  `false` while X-06, X-07, X-11 and TGT-03 are unresolved - a state the gate reads from the register rather than
  assuming - and no split, margin or label exists to score against. A complete value column does not supply any of the
  four, and it does not make a holdout untouched.
- **Recorded separately.** The limitations travel with the result as their own list — one component of the vehicle's
  nine inputs, release clocks recorded as unverified (`clock_verified: false` on the stored packages), no DXY label,
  no development/holdout split — so a successful load is not later read as a successful test.

The version-3 consumption record already published
(`data/usd-layer1-inputs/challenger-input-consumption-v1.json`) stays as it is until that check passes against a
republication the gatherer owns; a pass is not assumed from the version number agreeing.

## Review, testing and publication - what gates what

Three permissions are separate, and none of them may be inferred from another:

- **Implementation and testing need no profitability demonstration.** A model with a declared rule may be built,
  wired and run over the period the moment its rules are frozen. Requiring a candidate to show a profit before it may
  be implemented would mean only pre-selected survivors are ever tested, which is the opposite of an honest
  development procedure. A losing, flat or blocked result is a result and is reported as one.
- **No headline accuracy figure before independent review.** Any accuracy, hit-rate or comparison number stays internal
  until a reviewer independent of the development has seen the frozen artefact, the split, the denominator, the
  coverage and X-11's margins beside it. The figure that travels is the reviewed one; the working figure is not
  published as a headline.
- **Loading is not readiness.** The consumer reading 521 packages is an input-plumbing result. It says nothing about
  whether a morning is ready, whether the candidate can call, or whether a score is permitted - and the consumer keeps
  reporting `scoring.allowed: false` while `X-06`, `X-07`, `X-11` and `TGT-03` are unresolved. That condition is the
  register's, not this brief's preference: resolving a row is the outcome everyone is working towards, and the moment the
  register carries a resolution the verdict follows it. Dataset acceptance neither waits for that day nor grants it.

`X-06`, `X-07`, `X-11` and `TGT-03` stay `UNRESOLVED` until each is answered **and registered** against its row. A
proposal that arrives before that is welcome and is recorded as a proposal; a proposal that arrives with a supporting
argument is still not an answer until it is reviewed and frozen.

## What this brief does not do

It does not choose any value, estimate anything, ratify the twenty-five-factor draft, promote `USD-L1-25F-H1-v0.1.0`, or
give the gatherer a new task: `usd-l1-london-pit-conditional` v0.1.2 keeps its collection and preparation plan, and the
open questions in its resolution log stay with the owners the log already names.
