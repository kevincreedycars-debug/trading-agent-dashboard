# Build tree: the status interface the historical data gatherer publishes

Written 2026-12-01 for the lane building the historical data gatherer, and for the page that reads it
(`backtest-engine-v2.html`). This is the whole contract: one JSON file at one path, one schema version, four
identity blocks, four independent session fields, and the rules that decide what the page is allowed to say
about each of them.

The gatherer is a separate lane with its own implementation, its own tests and its own data. This page does
not run it, call it, or guess at its progress. No status file is published in this repository today, so the
page says **not connected** and both gatherer dependencies - **deployment availability** and **dataset
completeness** - stay missing, leaving `Required inputs` and `Historical data` at **Element missing** (red).
Neither element can turn green while either dependency is unresolved.

The page asks two questions of one file and keeps the answers apart:

- is the gatherer **deployed**, with evidence that can be checked?
- is its **dataset complete** for the declared, confirmed period?

A status can establish one without the other, so the page draws two dependencies. A verified deployment with
an unfinished collection shows a green deployment beside a yellow dataset; a complete dataset with no verified
deployment shows a green dataset beside a red deployment. Neither stands in for the other.

## 1. One file, one path, one schema

```
data/usd-layer1-inputs/gatherer-status-v2.json
```

The address and the expected schema are declared once, in
`backtester/assets/backtest-engine-v2.manifest.json` (`build.gatherer`). Publishing the file is the entire
integration: no page edit, no manifest edit, no workflow change.

`schema_version` must be exactly `usd-l1-input-gatherer-status-v2`. The earlier
`usd-l1-input-gatherer-status-v1` is refused unread: both dependencies stay missing and the inspector names
the schema version the page requires.

## 2. Identity: four blocks, compared field by field

The status has to say *which build* it is reporting. A name that looks familiar is not compatibility, and a
dataset called after the assignment is not the assignment. The page compares every declared field of the
three build identities with the identity the manifest expects, and validates the dataset's own identity
before it can stand behind a green dataset:

| Block | Fields | Compared how |
| --- | --- | --- |
| `identity.research_specification` | `id`, `version`, `source_sha256` | `id` and `version` are exact strings. `source_sha256` must be upper- or lower-case 64-character hex and is compared case-insensitively. |
| `identity.gatherer_assignment` | `id`, `version` | Exact strings, including the assignment's own version (for the current assignment, `v0.1.1`). |
| `identity.executable_model` | `id`, `version`, `frozen_on` | Exact strings, plus a real `YYYY-MM-DD` freeze date. |
| `identity.dataset` | `id`, `version`, `manifest_sha256` | Required only for a dataset claimed `available`. The digest must be 64-character hex. |

The dataset block is self-identification, not a digest check: the page requires a 64-character hex manifest
hash but does not fetch the dataset or recompute that manifest. The three build identities are compared with
the expectations below.

The expected values live in `build.gatherer.identity` and are printed in the inspector when a field differs:

| Expectation | Value |
| --- | --- |
| `research_specification.id` | `USD-L1-LONDON-PIT-CONDITIONAL` |
| `research_specification.version` | `0.1.0` |
| `research_specification.source_sha256` | `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` |
| `gatherer_assignment.id` | `usd-l1-london-pit-conditional` |
| `gatherer_assignment.version` | `v0.1.1` |
| `executable_model.id` | `usd-layer1-challenger-v1` |
| `executable_model.version` | `usd-layer1-challenger-v1` |
| `executable_model.frozen_on` | `2026-11-10` |

A missing required field is `identity_invalid`; a different value is `mismatched_identity`. Both make the
deployment and the dataset missing, whatever the payload's own coverage says. Identity is checked before
`state`, so a status cannot use a familiar assignment name to stand in for a different specification version
or a different executable model.

## 3. `state` and the two dependencies

`state` is the publisher's own overall state and may only be:

- `building` - work is under way;
- `blocked` - work cannot proceed;
- `available` - the publisher claims its part is complete.

`available` never turns the deployment green on its own: deployment green needs `deployment.verified: true`
**and** a non-empty `deployment.evidence` list. `building` reads as **In progress** only for the dependency
whose question it answers; it never reads as a verified deployment.

`deployment` and `coverage`/`period`/`session_status` answer different questions and are never combined into a
single dependency. A green deployment can sit beside a red dataset, and vice versa. Coverage is complete when
`required_series` is a positive integer and `ready_series` is an integer at least as large; a larger ready
count is not treated as a failure.

## 4. The session contract: four fields, never inferred

`session_status` carries the gatherer's per-session record. It has to be structurally valid even while the
dataset is building:

```json
{
  "schema_version": "data-gatherer-session-status-v1",
  "recorded_sessions": 2,
  "latest": {
    "session_date": "2026-10-12",
    "input_completeness": "INCOMPLETE",
    "input_verification": "PARTIALLY_VERIFIED",
    "decision_status": "DIRECTIONAL_CALL",
    "label_availability": "SCORABLE"
  },
  "counts": {
    "input_completeness": { "COMPLETE": 1, "INCOMPLETE": 1 },
    "input_verification": { "VERIFIED": 0, "PARTIALLY_VERIFIED": 2, "UNVERIFIED": 0 },
    "decision_status": { "DIRECTIONAL_CALL": 1, "NO_CALL": 1 },
    "label_availability": { "SCORABLE": 1, "UNSCORABLE": 1, "PENDING": 0 }
  }
}
```

The page reads the four fields independently, using the allowed values declared in
`build.gatherer.session_status.fields`:

| Field | Allowed values |
| --- | --- |
| `input_completeness` | `COMPLETE`, `INCOMPLETE` |
| `input_verification` | `VERIFIED`, `PARTIALLY_VERIFIED`, `UNVERIFIED` |
| `decision_status` | `DIRECTIONAL_CALL`, `NO_CALL` |
| `label_availability` | `SCORABLE`, `UNSCORABLE`, `PENDING` |

It validates, and refuses the session block as `session_invalid` if any of these fail:

1. `schema_version` is `data-gatherer-session-status-v1`;
2. `recorded_sessions` is a non-negative integer;
3. `latest` is `null` exactly when `recorded_sessions` is zero, and an object otherwise;
4. `latest.session_date` is a real `YYYY-MM-DD` date and each of the four fields is one of its allowed values;
5. every `counts.<field>` contains only allowed values, with non-negative integer counts that sum exactly to
   `recorded_sessions`.

**The four fields are never inferred from one another.** Incomplete inputs may still carry a directional call
and a scorable label; a no-call is not read as an unscorable label; partial verification is not rewritten as
either verified or unverified. The page prints each value as published and says so in the inspector.

## 5. The period: confirmed, not inferred from coverage

The gatherer assignment v0.1.1 leaves the requested range **pending**. The status must say so, and must not
let the page infer bounds from whatever series happen to exist.

`period` is accepted for an `available` dataset only when all of the following hold:

- `period.mode` is published and is **not** `build.gatherer.period.pending_mode`
  (`REQUESTED_RANGE_PENDING_CONFIRMATION`);
- `period.requested_period_confirmed` is exactly `true`;
- `period.start` and `period.end` are real ISO dates, with `start <= end`;
- `period.sessions` is a positive integer;
- `period.confirmed_at` is a real ISO date.

Any failure is `dataset_period_invalid` and the dataset is missing, even if every series is ready. This is the
v0.1.1 pending-period warning: until the requested range is explicitly confirmed, the dataset cannot be green.

## 6. How the page decides

The two columns are separate dependencies, drawn one after the other. Identity and schema are checked first;
neither dependency can be greener than those checks allow.

| Condition | Deployment dependency | Dataset dependency |
| --- | --- | --- |
| no file (HTTP 4xx) | `not_connected`, **Element missing** | `not_connected`, **Element missing** |
| file present, will not parse | `unreadable`, **Element missing** | `unreadable`, **Element missing** |
| `schema_version` is not `usd-l1-input-gatherer-status-v2` | `unsupported`, **Element missing** | `unsupported`, **Element missing** |
| a required identity field is absent or not valid | `identity_invalid`, **Element missing** | `identity_invalid`, **Element missing** |
| an identity field differs from the expectation | `mismatched_identity`, **Element missing** | `mismatched_identity`, **Element missing** |
| `state` is outside `building`/`blocked`/`available` | `invalid`, **Element missing** | `invalid`, **Element missing** |
| `state` is `blocked` | `blocked`, **Element missing** | `blocked`, **Element missing** |
| `session_status` fails validation | not affected | `session_invalid`, **Element missing** |
| `coverage.required_series` / `ready_series` are not usable | not affected | `invalid` (`dataset_missing`), **Element missing** |
| `state` is `building` | unverified: `building`, **In progress**; verified: `verified`, **Available** | `building`, **In progress** |
| `state` is `available`, deployment not verified or evidence empty | `reported`, **Element missing** - self-report alone is not availability | judged on its own fields below |
| `state` is `available`, dataset identity incomplete | not affected | `dataset_identity_invalid`, **Element missing** |
| `state` is `available`, period not confirmed | not affected | `dataset_period_invalid`, **Element missing** |
| `state` is `available`, `ready_series < required_series` | not affected | `invalid` (`dataset_invalid`), **Element missing** |
| `state` is `available`, dataset identity + period + coverage + session all valid | `verified`, **Available** if verified with evidence | `available`, **Available** |

The distinction the page exists to make: **reported development** is a lane saying what it is doing,
**verified deployment** is a claim with named evidence behind it, and **dataset completeness** is the
publisher's own coverage count for a confirmed period. Only evidence can turn the deployment green; only a
valid dataset identity, a confirmed period, complete coverage **and** a valid session record can turn the
dataset green. A missing, unreadable, contradictory or wrongly-identified artefact never produces a green
dependency, and no element is greener than its worst dependency.

## 7. A payload, marked synthetic

The following is invented to show the shape. It is **not** a real status and must not be published. The
committed fixtures are `backtester/tests/fixtures/gatherer-status-example.json` and
`backtester/tests/fixtures/gatherer-status-v2-cases.json`; both carry a `_fixture` disclaimer and neither is
served to the page.

```json
{
  "schema_version": "usd-l1-input-gatherer-status-v2",
  "publisher": "historical-data-gatherer",
  "published_at": "2026-12-01T11:00:00.000Z",
  "state": "available",
  "state_note": "Synthetic shape only.",
  "identity": {
    "research_specification": {
      "id": "USD-L1-LONDON-PIT-CONDITIONAL",
      "version": "0.1.0",
      "source_sha256": "<64 hex characters>"
    },
    "gatherer_assignment": { "id": "usd-l1-london-pit-conditional", "version": "v0.1.1" },
    "executable_model": {
      "id": "usd-layer1-challenger-v1",
      "version": "usd-layer1-challenger-v1",
      "frozen_on": "2026-11-10"
    },
    "dataset": {
      "id": "usd-l1-london-pit-conditional-dataset",
      "version": "2026-12-01-r1",
      "manifest_sha256": "<64 hex characters>"
    }
  },
  "deployment": {
    "verified": true,
    "evidence": ["n8n workflow id <id> revision <n>", "n8n execution id <id>"]
  },
  "coverage": { "required_series": 17, "ready_series": 17, "series": [] },
  "period": {
    "mode": "REQUESTED_RANGE_CONFIRMED",
    "start": "2024-01-02",
    "end": "2026-10-12",
    "sessions": 725,
    "requested_period_confirmed": true,
    "confirmed_at": "2026-12-01"
  },
  "session_status": { "...": "as in section 4" }
}
```

Read as a real status - that is, with both 64-hex placeholders filled in and a valid session block - the
payload above would show a green deployment and a green dataset. The committed building example, read instead,
shows a yellow deployment (building, unverified) beside a yellow dataset (building, 0 of 17 series, no session
recorded, requested period pending).

## 8. What the publisher has to guarantee

The page cannot repair, infer or wait, so the publisher carries the burden:

1. **Publish atomically.** Write the complete document and rename it into place. A reader that sees a
   half-written file will report `unreadable` and both dependencies will be red; that is the correct response
   to partial evidence.
2. **Keep the file at the declared path.** `data/usd-layer1-inputs/gatherer-status-v2.json` is the address the
   page reads on open. A status published somewhere else is invisible.
3. **Use the v2 schema.** Do not point the page at a v1 file, and do not publish v1 under the v2 name.
4. **State identity, not resemblance.** Fill all three required identity blocks from the actual artefacts. A
   matching assignment name cannot compensate for a different specification version or model freeze date.
5. **Only claim verified deployment with evidence.** `deployment.verified: true` must name concrete evidence
   (for example a workflow id and revision, or an execution id) that a reader could check.
6. **Publish the four session fields as recorded.** Do not derive `decision_status` from
   `input_completeness`, `input_verification` from `label_availability`, or any other pair. Counts must add up
   to `recorded_sessions`.
7. **Do not confirm the period by accident.** The assignment leaves the requested range pending; only an
   explicit confirmation may set `requested_period_confirmed: true` and a non-pending `mode`.
8. **Never publish the synthetic fixtures.** Files marked `_fixture` in `backtester/tests/fixtures/` are test
   inputs, not status.

## 9. What this page does and does not do

It reads one status file when it opens, with `cache: "no-store"`, and judges two dependencies from it. It does
not poll, retry, backfill, reconcile series, infer session fields, infer a period, or read any other gatherer
artefact. A `building` status is not treated as a promise and an `available` status is not treated as proof of
deployment.

Nothing on this page claims the dataset is complete because a build tree node is green. The gatherer's two
dependencies only say whether the gatherer is deployed with checkable evidence and whether its own dataset
record is complete and bound to the declared identity and period.

## 10. Provenance and connection status

This document and the expected identity constants were written from `spec-check-v1.json`, the frozen research
artefacts and the manifest in this worktree. These expectations are corroborated locally:

- `USD-L1-LONDON-PIT-CONDITIONAL`, specification version `0.1.0`, model `usd-layer1-challenger-v1` and
  `frozen_on 2026-11-10` appear together in `data/usd-layer1-backtester/spec-check-v1.json`, and the model
  module `backtester/lib/usd_layer1_backtester/challenger_v1.js` declares `FROZEN_ON = "2026-11-10"`.
- `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` appears in
  `data/usd-layer1-backtester/run-v1.json` as the verified `content_sha256` of the 2026-11-04 final
  adjudication, the document that defines the candidate.

One point still needs confirmation from the gatherer assignment itself: that the adjudication output is the
artefact the assignment calls the **research specification source**. The page compares whatever digest the
manifest declares, so if the assignment names a different source file, recompute that file's digest and correct
`build.gatherer.identity` and the fixtures together.

This is visible by design: a wrong expectation produces a red dependency and a named mismatch, never a false
green.

No `data/usd-layer1-inputs/gatherer-status-v2.json` is published in this repository today. The connection is
therefore missing, and the page states exactly that rather than filling the gap. The file required to close
it, at the path above, is:

- `schema_version`: `usd-l1-input-gatherer-status-v2`;
- `state`: `building`, `blocked` or `available`;
- `identity.research_specification`: `id`, `version`, `source_sha256`;
- `identity.gatherer_assignment`: `id`, `version`;
- `identity.executable_model`: `id`, `version`, `frozen_on`;
- `identity.dataset`: `id`, `version`, `manifest_sha256` (required once `state` is `available`);
- `deployment`: `verified` plus a non-empty `evidence` list to turn the deployment green;
- `coverage`: `required_series` (positive integer) and `ready_series` (non-negative integer);
- `period`: confirmed mode, `start`, `end`, `sessions`, `requested_period_confirmed`, `confirmed_at`;
- `session_status`: `schema_version`, `recorded_sessions`, `latest`, and `counts` for all four fields.
