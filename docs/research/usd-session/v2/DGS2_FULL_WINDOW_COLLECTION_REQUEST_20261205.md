# The full-window DGS2 collection request

Staged, and not authorised · research only · `STAGED_NOT_AUTHORISED` · nothing collected, no storage write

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

## Authorisation, as the configuration states it

| Flag | Value |
| --- | --- |
| `deployment_authorised` | **no** |
| `network_collection_authorised` | **no** |
| `bulk_collection_authorised` | **no** |
| `supabase_write_authorised` | **no** |

The reviewed configuration does not authorise a window wider than the six-session slice: deployment_authorised, network_collection_authorised, bulk_collection_authorised, supabase_write_authorised.

The command is printed here and not run; it needs live credentials and an authorisation that does not exist yet:

```
node scripts/run_data_gatherer_dgs2_first_slice.js --window-start 2024-12-02 --window-end 2026-11-30 --package-version 4 --persist
```

Printed, not run: the command needs live FRED and Supabase credentials plus a recorded authorisation, and it is refused while the configuration leaves any collection flag false.

## What will be checked when the set lands

| # | Check | Detail |
| --- | --- | --- |
| A1 | every requested session is packaged | one package per session date for all 521 sessions of 2024-12-02..2026-11-30; a session with no value keeps its package and states why, and no session is dropped to raise the count |
| A2 | the stored level is present, not the derived transform | `stored_level.value` is a number and `value_present` is true per record; `records_with_a_value` counts the derived transform and is not a data-presence figure |
| A3 | the five-interval transform is computed or null with a reason | null where the observations the transform needs are absent, never zero-filled and never carried forward; the declared unit is basis points |
| A4 | availability is declared, not printed as verified | `clock_verified` stays false unless the H.15 publication instant itself is recorded; the ALFRED first-vintage date bounds availability, it does not prove the cutoff |
| A5 | one component is not a dataset | `is_complete_dataset` stays false: DGS2 is one of the nine declared H1 inputs and the other eight are not in this component |
| A6 | dataset version 4 names the new set and version 3 stays readable | the write goes to version 4; the six version 3 identities remain resolvable, so the earlier set keeps its meaning |
| A7 | the seal reproduces from a fresh storage read | `node scripts/build_gatherer_seal.js` then `--check`: the sealed set digest must be recomputable from what storage returns, and the identities must include every session the run claims |
| A8 | the status is republished from the seal, and packaging is not readiness | `package_ids_source: storage_read` per packaged series; the state stays `building` until all 521 sessions and the other seven series exist, whatever the package count says |
| A9 | the cutoff is honoured per session | the ALFRED bound is the last requested session's 05:00 Europe/London cutoff, so a publication after that instant cannot enter the payload |

## What the collection must not do

- version 3 is not overwritten, and neither are versions 1 and 2: a new set writes version 4
- the identity source is the storage read, not the run record: the run record's six ids are named and marked superseded, never sealed as current
- a package is not a ready morning, and six packaged sessions are not six scorable ones
- a collection wider than the six-session slice is not run while the reviewed configuration withholds authorisation; the runner refuses the window rather than collecting quietly
- `data/usd-layer1-backtester/gatherer/front.v3.json` is not rewritten by hand: it is the evidence the seal certifies
- no value is invented for a session the source does not cover: an absent print stays absent, with its reason

## Open questions for the owning gatherer

- **Q1 · the data gatherer (n8n workflow Bt1TfA0XXUNqiysi)** — Does `data_gatherer_ingest_slice` accept one payload of 521 packages, or must the packages be sent in chunks while a single run receipt is kept?
  Why it matters: a chunked write that opens one run per chunk would make the run count, not the session count, the thing a reader has to reconcile
- **Q2 · the data gatherer** — If the payload is chunked, does each chunk keep the whole window's vintage bound, or its own?
  Why it matters: a per-chunk bound changes the source fingerprint per chunk, so the same session could be packaged from a different vintage depending on the chunking
- **Q3 · the data gatherer, with the source-access work** — Can the H.15 publication instant be captured for each release, so `clock_verified` stops being false everywhere?
  Why it matters: it is the difference between availability bounded by a first-vintage date and availability proved before the 05:00 cutoff

## What this request does not establish

- that the collection is authorised, scheduled or cheap: it records what would be asked and what would be checked
- that 521 packaged sessions are 521 ready mornings: one component of nine declared inputs, with `is_complete_dataset: false`
- that the sealed six are final: the seal binds them until a fresh storage read is sealed, and version 4 is where the next set lands

## Sources

- `data/usd-layer1-inputs/window-v1.json`
- `data/usd-layer1-backtester/gatherer/front.v3.json`
- `data/usd-layer1-backtester/gatherer/front.v3.seal.json`
- `data/usd-layer1-inputs/gatherer-status-v2.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/assignment.config.json`
- `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/first-slice/dgs2-session-package.fixture.json`

State today: `building` — 6 of 521 requested sessions are packaged; the dataset is building, not complete;
6 of 521 sessions packaged and
0 of 8 series ready.

Render and check: `node scripts/build_gatherer_collection_request.js [--check]`. Nothing is fetched: the request is
derived from the window, the assignment configuration, the slice's ALFRED rule and the sealed identities, and it
refuses to render if any of them disagrees with the others.
