# Confirmed specification — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional`
**Status:** `ASTRA_CONFIRMED` with corrections applied; v0.1.2 adds the owner's two-year period instruction
**Confirmed at:** 2026-12-01
**Review outcome:** `ACCEPT_WITH_CORRECTIONS`
**Predecessor:** v0.1.1, preserved; v0.1.0 also preserved
**Companions:** `requirements.register.json`, `04_RESOLUTION_LOG.md`, `05_SOURCE_ACCESS_CHECKLIST.md`, `06_SOURCE_ACCESS_EVIDENCE.md`, `07_SOURCE_DECISION_SHEET.md`, `08_FIRST_SLICE_PLAN.md`, `confirmed.spec.json`

**v0.1.2 note.** The requirements and review corrections are unchanged from v0.1.1. The owner fixed a
two-year scope on 2026-12-01; the exact bounds and first-slice plan are recorded here. The source plan
remains proposed and no source or licence is approved.


## 1. What is confirmed

The requirements extraction is the confirmed build input after the corrections recorded in `02_ASTRA_REVIEW_RETURN.md` and `04_RESOLUTION_LOG.md`.

| Item | Confirmed value |
|---|---|
| Source document | `USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md`, sha256 `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` |
| Requirements | 62, across 25 chains |
| Open questions | 13, each with a disposition and an attribution |
| Ambiguities | 16, each with a disposition and an attribution |
| Existing-data entries | 11, inventoried with limitations and not promoted |
| Session | 05:00 Europe/London to 05:00 Europe/London on the next local calendar date, resolved separately, never +24 hours |
| Cohort | `RETROSPECTIVE_RECONSTRUCTION`, a proposed historical cohort, not an authentic issued forecast |
| Period | `FIXED_RANGE`, **2024-12-01 to 2026-11-30**; first eligible session 2024-12-02; last completed session 2026-11-30; 730 days; 521 weekday session starts; achieved coverage separate and unmeasured |
| Session retention | Every requested session retained; `UNKNOWN` or failed retrieval does not delete or block it |
| Session status | Four independent fields: input completeness, input verification, decision status and label availability; all 36 value combinations valid; no field implies another |
| Reporting | Verified, unverified and combined counts separate; no-call and unscorable reasons separate |
| Pooling | Authentic replay and prospective shadow are never pooled into the retrospective combined results |
| Clock policy | A historical system receipt may be `UNKNOWN` where public first availability is established; an unknown clock is not zero |
| Adapters | Source adapters may be prepared independently of unresolved model coefficients |
| Gate | `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED` |

### 1.1 Review acceptance is not source approval

`ACCEPT_WITH_CORRECTIONS` confirms the requirements extraction and the corrections listed in the
resolution log. It does not confirm the 7 open questions, the 3 open-priority questions, the 11 proposed
implementation decisions, the 9 ambiguities marked proposed pending confirmation, the source plan,
source access, samples, licences or redistribution rights. The config records
`review.source_approval: false`; the gate keeps bulk collection and source-plan finalisation false.

## 2. What is not confirmed

The review confirms the requirements, not the sources. The following remain open and blocking:

- **Source plan:** `PROPOSED_PENDING_SAMPLE_VERIFICATION`, with no plan version.
- **Target source:** the official ICE DXY publisher, licence, index version, stamp convention, quote precision and correction history.
- **Access and samples:** publisher/distributor, existing entitlement, sample export, publication/vintage evidence, coverage and warm-up limits for every source.
- **Licences and redistribution:** no purchase, API-credit spend or overage is authorised.
- **Consensus and calendar archives:** no historical pre-release consensus archive and no complete vintage calendar is confirmed.
- **Model artefacts:** all coefficients, scales, thresholds, gate artefacts, fallback priority and extractor versions remain unresolved and coordinator-owned.
- **Evaluation design:** sample splits, holdout, exposure registry, dependence blocks, multiplicity rule, margins and calibration remain unresolved and evaluation-owner owned.
- **Dataset build:** not started and not authorised.

### 2.1 Access evidence read on 2026-12-01

`06_SOURCE_ACCESS_EVIDENCE.md` records bounded reads and hashes. It establishes that official ICE
DXY cash access is absent, the configured consensus path returns HTTP 403, official calendar pages are
readable but have no schedule vintages, and FRED/ALFRED, Treasury and Cboe public series are readable.
Those are access findings, not source approval; the source plan is still proposed and the requested
period is fixed at 2024-12-01 to 2026-11-30.

## 3. Build-readiness conditions

The package may move to source acquisition only when all of the following are recorded:

1. A named publisher of record, series or instrument, licence and redistribution term for every required source.
2. A bounded, hash-checked sample that establishes identity, timestamp convention, publication clock and vintage availability.
3. A confirmed source plan version, replacing `PROPOSED_PENDING_SAMPLE_VERIFICATION`.
4. Exact requested period bounds, eligible-start population and holiday policy.
5. Written confirmation that no source is a proxy for the declared target.

Until then, the pipeline reports `CONFIG_BLOCKED` or `SOURCE_UNCONFIRMED`; it does not invent values, promote a candidate, drop a session or begin bulk collection.

## 4. Preservation of v0.1.0

The v0.1.0 folder is unchanged. Its register hash `ff4b78ecf51f3703774184e05ac53d5fa5a5f599c2e005b2ec5c042d58a52e3a`, its config hash `5fdbb3b0bafc22f6bf6ad652084e44dc24e7b69d507b5596273fe72899535a7c` and its package hash `127690b03735fe2034156361d874250fc4f64082053fae68713f20ad3afba906` still match the bytes on disk.

## 5. The v0.1.2 first slice is not the dataset

`07_SOURCE_DECISION_SHEET.md` records the proposed source configuration. `08_FIRST_SLICE_PLAN.md`
records the DGS2 component workflow and storage plan. The fixture tests exercise one component only.
No DXY, consensus, calendar, gold, QQQ, ISM or positioning source is approved by them, and no
deployment, Supabase write or network collection is authorised.

