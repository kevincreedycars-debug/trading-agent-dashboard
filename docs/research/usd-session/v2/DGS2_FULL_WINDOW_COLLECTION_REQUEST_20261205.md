# The full-window DGS2 collection request

**Authorised, and not started** · research only · `AUTHORISED_NOT_STARTED` · nothing collected, no storage write

Dataset version 3 holds **6 of 521** requested sessions
(2026-11-23 → 2026-11-30). This request names the remaining **515** sessions
(2024-12-02 → 2026-11-20), the version they should be written as, and the checks that
will decide whether the collection is accepted. It does not collect anything.

## The window

| Field | Value |
| --- | --- |
| Requested period | 2024-12-01 → 2026-11-30 (730 calendar days) |
| Sessions | 2024-12-02 → 2026-11-30, 521 sessions |
| Input cutoff | 05:00 Europe/London on the next local date |
| Cutoff mix | GMT 221, BST 300 |
| Component | `us_2y_yield` (`DGS2`), FRED DGS2 (H.15 release 18), with ALFRED vintage evidence for the as-of bound |

## Which model this data is for

The window is collected for `USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0) through `usd-layer1-challenger-v1`, frozen 2026-11-10. The candidate declares an executable rule: **no**.

| Field | Value |
| --- | --- |
| Candidate | `USD-L1-LONDON-PIT-CONDITIONAL` (0.1.0), `CONFIG_BLOCKED` |
| Executable vehicle | `usd-layer1-challenger-v1`, parent `usd-layer1-challenger-v0`, 9 mechanisms, is the candidate: **no** |
| Requirement answered | `CH-F2` on `live.f2-us-2y-delta`, `UNRESOLVED` |
| Also names DGS2 | `CH-F2`, `CH-F3`, `CH-F18`, `CH-F21` |
| Compatible with the target | **yes** |
| Collection required again | **no** |

DGS2 is the series CH-F2 names on live.f2-us-2y-delta, an unresolved series requirement of the candidate's own specification; collecting it closes a data gap the specification already states, and it assumes no sign, weight, threshold or gate.

Packaging DGS2 answers a data requirement; it does not give the candidate a rule, and it must not be reported as progress toward a call.

The register names 4 requirements that read DGS2 (CH-F2, CH-F3, CH-F18, CH-F21), all UNRESOLVED, out of 62; one series is not the model.

The 6 stored sessions are sealed and unchanged, the request still targets dataset version 4, and correcting the identity rewrites no data and issues no new retrieval plan.

The authorisation's own scope names requirement `CH-F2` and `USD-L1-LONDON-PIT-CONDITIONAL` / `usd-layer1-challenger-v1`; it does not transfer to `usd_candidate_25f_v1`, `usd-l1-factor-rulebook-v2.0.0-draft`, `usd_l1_25f_h1`, `USD-L1-25F-H1-v0.1.0`. If a different model is assigned, this authorisation is not resumed under it: that model needs its own request and its own recorded authorisation.

The rule gap itself - what the candidate's own specification still requires before a call can be issued - is
published separately in `docs/research/usd-session/v2/TARGET_MODEL_IDENTITY_20261205.md`. This request does not
close any part of it.

## Held, and missing

| Set | Sessions | Where |
| --- | --- | --- |
| Sealed in version 3 | 6 | 2026-11-23 → 2026-11-30 |
| Missing from the window | 515 | 2024-12-02 → 2026-11-20 |
| Requested in total | 521 | 2024-12-02 → 2026-11-30 |

The held set is the one storage returned (`24f6fc13835a4fcb…`, read at 2026-12-03T20:42:24.988Z).
The run record's 6 identities are named and marked superseded, not deleted:

- `us_2y_yield-831060aee41e3e39`
- `us_2y_yield-9211aee8aa23be28`
- `us_2y_yield-ad41aee97eab442f`
- `us_2y_yield-c9d439c218b3a276`
- `us_2y_yield-d44ae9ff07d7bfa3`
- `us_2y_yield-f89d7b649e00b533`

Missing sessions by year: 2024: 22, 2025: 261, 2026: 232.

## How the six stored sessions join the 515 missing ones

Version 4 is **one dataset of 521 sessions**, not a six-session export beside a 515-session one:

| Set | Sessions | Where |
| --- | --- | --- |
| Already stored, derived again | 6 | 2026-11-23 → 2026-11-30 |
| Missing, collected in the same run | 515 | 2024-12-02 → 2026-11-20 |
| Version 4 | 521 | 2024-12-02 → 2026-11-30 |

Version 4 is one dataset of 521 sessions: the 6 stored sessions and the 515 missing ones are derived together in one run under one vintage bound, so a 515-session export is the increment and is refused as a complete dataset.
Copying the 6 stored packages into version 4 beside 515 newly collected ones would put two ALFRED bounds inside one dataset, so the stored sessions are derived again with the rest while version 3 stays readable and unmodified.

Warm-up: the ALFRED observation range starts 2024-11-25, which gives the first session (2024-12-02) 5 prior observations before its own, so the five-interval transform has the 6 observations it needs. The assignment's own 20-business-day warm-up from 2024-10-28 is retained beside it and is not scored.

## The version this writes

Target **version 4**, not version 3.
Version 3 is stored and its 6 identities keep their meaning; a stored version is not overwritten, so the new set is written as version 4.
Versions 1, 2, 3 stay readable.

## The ALFRED request the slice's own rule produces

| Field | Value |
| --- | --- |
| Series | `DGS2` |
| Observations | 2024-11-25 → 2026-11-30 |
| Realtime start | 2024-12-02 |
| Vintage bound | last 10 vintages, desc |
| Requests | 1 |

The vintage window closes on the last requested session's 05:00 Europe/London input cutoff, never on the newest published vintage.
One request for the whole window, so every session is packaged against the same vintage bound.

| Lead | Value |
| --- | --- |
| Slice observation lead | 7 days, from 2024-11-25 |
| Window collection lead | 30 days, from 2024-11-04 |
| Assignment warm-up | 20 business days, from 2024-10-28 |

Three leads already exist in the repository and none is widened here: the slice's observation lead, the window's collection lead and the assignment's warm-up. The request names all three so a collection can satisfy the widest one instead of the request quietly redefining one of them.

## Authorisation, as the two records state it

| Flag | Reviewed configuration, 2026-12-01 | Owner instruction, recorded 2026-12-05 | Effective |
| --- | --- | --- | --- |
| `deployment_authorised` | **no** | yes | **yes** |
| `network_collection_authorised` | **no** | yes | **yes** |
| `bulk_collection_authorised` | **no** | yes | **yes** |
| `supabase_write_authorised` | **no** | yes | **yes** |

The reviewed configuration of this assignment withholds deployment_authorised, network_collection_authorised, bulk_collection_authorised, supabase_write_authorised and the owner's recorded instruction of 2026-12-05 grants deployment_authorised, network_collection_authorised, bulk_collection_authorised, supabase_write_authorised for this window on existing access with raw values kept private; the instruction authorises a collection, and no collection has been run from here.

Recorded instruction: “Full-window DGS2 collection, using existing access and keeping raw values private, was already authorised.”

Conditions carried with the instruction:

- raw values stay private: they are stored as engine input evidence and are not republished in raw form; this record does not move the redistribution lane, which stays UNRESOLVED_PER_SOURCE
- existing access only: no purchase, no subscription, no trial, no credit spend and no message to a provider is authorised by this record
- one dataset: version 4 holds all 521 sessions from one run under one vintage bound; the 515 missing sessions are the increment, not the dataset, and a 515-session export is refused as incomplete
- versions 1, 2 and 3 stay readable; the six version 3 identities keep their meaning and are not overwritten or deleted
- one component is not a dataset: is_complete_dataset stays false, because the target's own requirement register names four requirements that read DGS2 (CH-F2, CH-F3, CH-F18, CH-F21), all unresolved, and this component is one series
- packaging is not readiness: 521 packaged sessions are still 0 of 521 ready mornings until every declared input exists and is verified
- the source plan stays PROPOSED_PENDING_SAMPLE_VERIFICATION: being authorised to collect is not source approval, and no candidate source is promoted by collection

What the instruction does not authorise:

- purchase_authorised and api_credit_spend_authorised stay false: nothing is bought, trialled or subscribed
- public raw redistribution of any series: the redistribution lane stays UNRESOLVED_PER_SOURCE
- a Supabase schema change, a migration or a new table
- a change to the Historical data interface or to the engine's existing consumer contract
- collection of any series other than DGS2 (the FRED/ALFRED extension, ICE DXY, consensus, calendar vintages, gold, QQQ, FOMC text and positioning remain where their own decisions left them)
- any accuracy, readiness or 'sources approved' claim
- a ratification of the 23-row units table, the draft v2 rulebook or any model decision

Authorisation to collect is not a collection. The command is printed here and never run by this builder; it still needs live credentials:

```
node scripts/run_data_gatherer_dgs2_first_slice.js --window-start 2024-12-02 --window-end 2026-11-30 --package-version 4 --persist
```

Printed, not run: the command needs live FRED and Supabase credentials, and the authorisation it cites is the owner's recorded instruction of 2026-12-05; this module never executes it.

## What will be checked when the set lands

| # | Check | Detail |
| --- | --- | --- |
| A1 | every requested session is packaged | one package per session date for all 521 sessions of 2024-12-02..2026-11-30; a session with no value keeps its package and states why, and no session is dropped to raise the count |
| A2 | the stored level is present, not the derived transform | `stored_level.value` is a number and `value_present` is true per record; `records_with_a_value` counts the derived transform and is not a data-presence figure |
| A3 | the five-interval transform is computed or null with a reason | null where the observations the transform needs are absent, never zero-filled and never carried forward; the declared unit is basis points |
| A4 | availability is declared, not printed as verified | `clock_verified` stays false unless the H.15 publication instant itself is recorded; the ALFRED first-vintage date bounds availability, it does not prove the cutoff |
| A5 | one component is not a dataset | `is_complete_dataset` stays false: the register names 4 requirements that read DGS2 (CH-F2, CH-F3, CH-F18, CH-F21), all UNRESOLVED, out of 62; one series is not the model |
| A6 | dataset version 4 names the new set and version 3 stays readable | the write goes to version 4; the six version 3 identities remain resolvable, so the earlier set keeps its meaning |
| A7 | the seal reproduces from a fresh storage read | `node scripts/build_gatherer_seal.js` then `--check`: the sealed set digest must be recomputable from what storage returns, and the identities must include every session the run claims |
| A8 | the status is republished from the seal, and packaging is not readiness | `package_ids_source: storage_read` per packaged series; the state stays `building` until all 521 sessions and the other seven series exist, whatever the package count says |
| A9 | the cutoff is honoured per session | the ALFRED bound is the last requested session's 05:00 Europe/London cutoff, so a publication after that instant cannot enter the payload |

## What the collection must not do

- version 3 is not overwritten, and neither are versions 1 and 2: a new set writes version 4
- the identity source is the storage read, not the run record: the run record's six ids are named and marked superseded, never sealed as current
- a package is not a ready morning, and six packaged sessions are not six scorable ones
- the 3 sessions already stored are not copied into version 4 beside newly collected ones: two ALFRED bounds inside one dataset is not one dataset, so all 521 are derived in one run and version 3 stays readable and unmodified beside it
- authorisation is not execution: the command is printed, never run by a builder, and running it needs live FRED and Supabase credentials this repository does not hold
- `data/usd-layer1-backtester/gatherer/front.v3.json` is not rewritten by hand: it is the evidence the seal certifies
- no value is invented for a session the source does not cover: an absent print stays absent, with its reason
- the collection is not a step toward another book: it is bound to USD-L1-LONDON-PIT-CONDITIONAL through usd-layer1-challenger-v1, and neither the 23-input draft nor the H1 package becomes the target by being the only books with voting rules

## Open questions for the owning gatherer

- **Q1 · the data gatherer (n8n workflow Bt1TfA0XXUNqiysi)** — Does `data_gatherer_ingest_slice` accept one payload of 521 packages, or must the packages be sent in chunks while a single run receipt is kept?
  Why it matters: a chunked write that opens one run per chunk would make the run count, not the session count, the thing a reader has to reconcile
- **Q2 · the data gatherer** — If the payload is chunked, does each chunk keep the whole window's vintage bound, or its own?
  Why it matters: a per-chunk bound changes the source fingerprint per chunk, so the same session could be packaged from a different vintage depending on the chunking
- **Q3 · the data gatherer, with the source-access work** — Can the H.15 publication instant be captured for each release, so `clock_verified` stops being false everywhere?
  Why it matters: it is the difference between availability bounded by a first-vintage date and availability proved before the 05:00 cutoff

## What this request does not establish

- that the collection has happened, is scheduled or is cheap: it records what is authorised, what would be asked and what would be checked, and `collected` stays false
- that a 515-session export is the dataset: the increment and the whole window are different objects, and version 4 is refused unless all 521 sessions are in it
- that 521 packaged sessions are 521 ready mornings: one requirement of the target's own register, with `is_complete_dataset: false`
- that the sealed six are final: the seal binds them until a fresh storage read is sealed, and version 4 is where the next set lands
- that this is progress under another model: the window is bound to one candidate and one executable book, and neither older book inherits it

## Sources

- `data/usd-layer1-inputs/window-v1.json`
- `data/usd-layer1-backtester/gatherer/front.v3.json`
- `data/usd-layer1-backtester/gatherer/front.v3.seal.json`
- `data/usd-layer1-inputs/gatherer-status-v2.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/assignment.config.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json`
- `data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/first-slice/dgs2-session-package.fixture.json`

State today: `building` — 6 of 521 requested sessions are packaged; the dataset is building, not complete;
6 of 521 sessions packaged and
0 of 8 series ready.

Render and check: `node scripts/build_gatherer_collection_request.js [--check]`. Nothing is fetched: the request is
derived from the window, the assignment configuration, the slice's ALFRED rule and the sealed identities, and it
refuses to render if any of them disagrees with the others.
