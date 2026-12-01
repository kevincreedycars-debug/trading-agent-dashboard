# Astra review return — v0.1.0 to v0.1.1

**Assignment:** `usd-l1-london-pit-conditional`
**Review of:** v0.1.0 requirements extraction
**Outcome:** `ACCEPT_WITH_CORRECTIONS`
**Date recorded:** 2026-12-01
**Stored by:** the owner-relayed review record. The full Astra return document was not supplied in the transcript, so this file records the outcome and the correction instructions exactly as relayed and does not reconstruct or invent any additional Astra wording.

## 1. Outcome

The review accepted the extraction and required corrections before the package could be treated as the confirmed build input. Acceptance is of the **requirements extraction**, not of the source plan, source access, licences, samples, model artefacts or evaluation design.

Verbatim outcome statement relayed by the owner:

> Create v0.1.1 of the `usd-l1-london-pit-conditional` data-gatherer assignment package, preserving v0.1.0, applying Astra's "accept with corrections" review, and adding a resolution log covering all 62 requirements, 13 questions and 16 ambiguities — without claiming source approval or starting the dataset build.

## 2. Correction instructions relayed verbatim

The following correction requirements were relayed by the owner. They are the review material applied in v0.1.1. Process instructions about how the agent should read, copy or test files are omitted from this quote; nothing substantive is omitted.

> 3. Write the resolution log with per-item attribution to exactly one of: adjudicator / subsequent owner instruction / proposed implementation decision.
>
> 4. Restructure into four sections: (1) raw-data acquisition, (2) coordinator-owned model/feature decisions, (3) evaluation decisions, (4) source access & evidence gaps.
>
> 5. Encode required corrections: retain every session; UNKNOWN/failed retrieval must not delete/block a session package; keep verified/unverified classifications and downstream no-call/unscorable reasons separate; `RETROSPECTIVE_RECONSTRUCTION` as proposed historical cohort with system receipt optionally unknown; do not pool authentic replay or prospective shadow into its combined results; record requested period separately from achieved coverage with exact bounds pending; do not auto-select an availability-driven window.
>
> 6. Convert the source plan into the access checklist (publisher/distributor + series/instrument; existing access; sample needed; publication/vintage evidence; coverage & warm-up limits; owner-supplied inputs; remaining decision + responsible owner), prioritising DXY identity/timestamp evidence and historical consensus/calendar samples; keep other adapters independent of unresolved model coefficients.
>
> 8. Report the corrected package plus a short list of remaining source decisions — explicitly not full source approval, no dataset build.

## 3. What the review accepted

- The source-document identity and hashes.
- The 25-chain, 62-requirement extraction and its document references.
- The 13 unresolved questions and 16 flagged ambiguities as the correct open set.
- The separation of data requirements from model artefacts and evaluation design.
- The existing-data inventory D-01 to D-11 with its limitations.
- The fixed session, label, range, event-boundary, surprise and revision formulas.

## 4. What the review corrected

1. **Session retention.** Every requested session is retained. An `UNKNOWN` status or a failed retrieval may not delete or block a session package.
2. **Outcome separation.** Verified, unverified and combined classifications stay separate, and downstream no-call and unscorable-label reasons stay separate from each other and from retrieval status.
3. **Cohort.** `RETROSPECTIVE_RECONSTRUCTION` is the proposed historical cohort. A historical system receipt may remain unknown where public availability is otherwise established. Authentic replay and prospective shadow are not pooled into its combined results.
4. **Period.** No automatic availability-driven window. The requested period is recorded separately from achieved coverage, and exact bounds stay pending confirmation.
5. **Source plan.** The proposed source plan becomes a practical access checklist with publisher/distributor, series/instrument, existing access, sample, publication/vintage evidence, coverage/warm-up, owner-supplied inputs, and the remaining decision with its responsible owner.
6. **Priority evidence.** DXY identity and timestamp evidence and historical consensus/calendar samples come first because they affect several requirements.
7. **Adapter independence.** Other source adapters may be prepared without waiting for unresolved model coefficients; those coefficients are not a universal collection blocker.
8. **No source approval.** The review does not confirm any source, licence or sample, does not authorise a purchase, and does not authorise the dataset build.

## 5. Effect on the gate

The review gate moves from `AWAITING_ASTRA_REVIEW` to `ASTRA_CONFIRMED` with the corrections applied. The next gate is `SOURCES_RESOLVED`. Bulk collection, source-plan finalisation, live workflow changes, Supabase schema changes and Historical data interface changes remain false in `assignment.config.json`.

## 6. What was not supplied

- The full Astra return document, its own id, date and hash.
- Any confirmed source, licence, access route or sample.
- Any value for a numeric parameter, weight, threshold or lookback.
- Any model artefact or evaluation design.

These absences are recorded rather than filled.
