# Build tree: the status interface the historical data gatherer publishes

Written 2026-12-01 for the lane building the historical data gatherer, and for the page that reads it
(`backtest-engine-v2.html`). This is the whole contract: one JSON file at one path, one schema version, four
identity blocks, four independent session fields, and the rules that decide what the page is allowed to say
about each of them.

The gatherer is a separate lane with its own implementation, its own tests and its own data. This page does
not run it, call it, or guess at its progress. A status file is published at the declared path, generated from the
gatherer's own recorded run manifest by `npm run status:gatherer` (`lib/layer1_backtesting/gatherer_status.js`),
and it reports `building`: six packaged sessions of 521 requested. `Required inputs` and `Historical data`
therefore sit at **Element missing** or **In progress**, never green: the deployment is verified by named
execution ids, and the dataset is not complete. Neither element can turn green while either dependency is
unresolved.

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
| `identity.gatherer_assignment` | `id`, `version` | Exact strings, including the assignment's own version (for the current assignment, `v0.1.2`). |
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
| `gatherer_assignment.version` | `v0.1.2` |
| `executable_model.id` | `usd-layer1-challenger-v1` |
| `executable_model.version` | `usd-layer1-challenger-v1` |
| `executable_model.frozen_on` | `2026-11-10` |

The digest is pinned twice. It is the `content_sha256` the recorded registration used
(`data/usd-layer1-backtester/run-v1.json#factor_review.registration.output.content_sha256`), and it is the
`source_document.sha256` in the gatherer assignment's
`docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json`. The manifest's
`build.gatherer.provenance` block records both, together with the assignment package and the executable
model's input contract. The source document itself (`USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md`)
is not copied into either repository, so the two independent records are the local corroboration.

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
single dependency. A green deployment can sit beside a red dataset, and vice versa.

Dataset completeness is **identity coverage**, not a count. The executable model
`usd-layer1-challenger-v1` consumes nine input keys resolved from eight named source series. The page holds
that contract in `build.gatherer.coverage_contract`, derived from
`data/usd-layer1-backtester/input-retrieval-v1.json#models.challenger_v1.keys`:

| Provider | Series | Input keys |
| --- | --- | --- |
| `fred` | `VIXCLS` | `vix_level`, `vix_d5_chg` |
| `fred` | `DGS2` | `us_2y_d5_bps` |
| `fred` | `DFII10` | `us_10y_real_d5_bps` |
| `fred` | `DTWEXBGS` | `broad_dollar_d5_pct` |
| `oanda` | `oanda_xau_usd_h1.csv` | `gold_d5_pct` |
| `oanda` | `oanda_nas100_usd_h1.csv` | `nasdaq100_d5_pct` |
| `fred` | `DEXUSEU` | `eurusd_d5_pct` |
| `fred` | `DEXJPUS` | `usdjpy_d5_pct` |

`coverage` must name those identities and their achieved span, not just a total:

```json
{
  "required_series": 8,
  "ready_series": 8,
  "series": [
    {
      "provider": "fred",
      "series": "DGS2",
      "status": "READY",
      "start": "2024-10-28",
      "end": "2026-11-30",
      "sessions": 521
    }
  ]
}
```

Only one entry is shown. A complete status carries all eight required pairs; extra pairs are allowed but are
ignored by the completeness decision.

The page requires all of the following for a complete dataset:

- `coverage.required_series` is exactly the eight model-required identities;
- `coverage.series` is an array with one entry per required `provider`/`series` pair, with no duplicates;
- every required entry has `status: "READY"`;
- every required entry starts on or before `2024-10-28`, the common warm-up start recorded by the
  assignment for its 5- and 20-business-day lookbacks;
- every required entry ends on or after `2026-11-30`;
- every required entry reports `sessions: 521`. `sessions` counts covered sessions in the **confirmed
  period**; observations retrieved only for warm-up do not increase or decrease that count;
- `coverage.ready_series` equals the number of model-required entries that are actually `READY`.

An absent, duplicate, malformed or non-`READY` required entry is not compensated by anything else. A ninth,
twenty-fifth or hundredth extra series is ignored for completeness and cannot make a missing required series
green. A count that disagrees with the entries is malformed evidence (`dataset_coverage_invalid`), not a
green dataset. The eight-series rule is the model's input contract; the assignment's other catalogue
requirements, including unresolved identities, are not part of this dataset check.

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

The owner fixed the two-year scope on 2026-12-01. The gatherer assignment v0.1.2 records it as:

- mode `FIXED_RANGE`;
- start `2024-12-01`, end `2026-11-30`;
- 521 session starts, first eligible session `2024-12-02`, last session `2026-11-30`;
- confirmed at `2026-12-01`.

Those values are pinned in `build.gatherer.period`. `period` is accepted for an `available` dataset only when
all of the following hold:

- `period.mode` is `FIXED_RANGE` and is **not** `build.gatherer.period.pending_mode`
  (`REQUESTED_RANGE_PENDING_CONFIRMATION`);
- `period.requested_period_confirmed` is exactly `true`;
- `period.start` is `2024-12-01` and `period.end` is `2026-11-30`;
- `period.sessions` is `521`;
- `period.confirmed_at` is a real ISO date.

Any failure is `dataset_period_invalid` and the dataset is missing, even if every series is ready. The page
does not infer bounds from existing coverage, and a source's own span never selects or rewrites the requested
period.

`coverage.series[].sessions` uses the confirmed period as its denominator, not the warm-up. A source may
retrieve from `2024-10-28` to supply the lookback, but only the 521 sessions from `2024-12-01` through
`2026-11-30` count towards completeness; observations before or after that cohort do not substitute for a
missing session inside it.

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
| `coverage` cannot be reconciled with the eight model-required identities | not affected | `invalid` (`dataset_coverage_invalid`), **Element missing** |
| `state` is `building` | unverified: `building`, **In progress**; verified: `verified`, **Available** | `building`, **In progress** |
| `state` is `available`, deployment not verified or evidence empty | `reported`, **Element missing** - self-report alone is not availability | judged on its own fields below |
| `state` is `available`, dataset identity incomplete | not affected | `dataset_identity_invalid`, **Element missing** |
| `state` is `available`, period not confirmed | not affected | `dataset_period_invalid`, **Element missing** |
| `state` is `available`, any required identity is missing, not `READY`, short on warm-up, short on period or short on sessions | not affected | `invalid` (`dataset_invalid`), **Element missing** |
| `state` is `available`, dataset identity + period + all eight identities + session all valid | `verified`, **Available** if verified with evidence | `available`, **Available** |

The distinction the page exists to make: **reported development** is a lane saying what it is doing,
**verified deployment** is a claim with named evidence behind it, and **dataset completeness** is achieved
coverage of every model-required source identity over the confirmed period, not a self-reported total. Only
evidence can turn the deployment green; only a valid dataset identity, the confirmed period, all eight required
identities `READY` across warm-up and period, and a valid session record can turn the dataset green. A missing,
unreadable, contradictory or wrongly-identified artefact never produces a green dependency, and no element is
greener than its worst dependency.

## 7a. The `progress` block: the five answers the page shows first

The status also carries `progress`, a copy of the Historical data panel's own block
(`data/usd-layer1-backtester/backtesting-screen-v1.json#data_sources.progress`). It answers the five questions the
page now puts above the diagram - what data we need, what we have, what is missing, whether the engine has
consumed it, and who moves next - and it carries the scored counts behind the verified, unverified and combined
win rates. The block is copied, never recomputed: `tests/gatherer_status.test.js` fails if the status and the
panel disagree, and `npm run status:gatherer:check` fails if a rebuild changes the file.

`progress.ready` is true only when every blocker list is empty. It is false today, and one blocker names the
515 sessions that carry no package. A rate with no scored session is `null`, never `0%`; the no-call and
unavailable outcomes are counted apart from a win or a loss; the legacy book's consumption is published on its
own `legacy` block and never enters the engine answer.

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
    "gatherer_assignment": { "id": "usd-l1-london-pit-conditional", "version": "v0.1.2" },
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
  "coverage": {
    "required_series": 8,
    "ready_series": 8,
    "series": [
      { "provider": "fred", "series": "VIXCLS", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "fred", "series": "DGS2", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "fred", "series": "DFII10", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "fred", "series": "DTWEXBGS", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "oanda", "series": "oanda_xau_usd_h1.csv", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "oanda", "series": "oanda_nas100_usd_h1.csv", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "fred", "series": "DEXUSEU", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 },
      { "provider": "fred", "series": "DEXJPUS", "status": "READY", "start": "2024-10-28", "end": "2026-11-30", "sessions": 521 }
    ]
  },
  "period": {
    "mode": "FIXED_RANGE",
    "start": "2024-12-01",
    "end": "2026-11-30",
    "sessions": 521,
    "requested_period_confirmed": true,
    "confirmed_at": "2026-12-01"
  },
  "session_status": { "...": "as in section 4" }
}
```

Read as a real status - that is, with both 64-hex placeholders filled in and a valid session block - the
payload above would show a green deployment and a green dataset. The committed building example, read instead,
shows a yellow deployment (building, unverified) beside a yellow dataset (building, 0 of the eight required
identities ready, no session recorded, period not confirmed).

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
7. **Publish the confirmed period, not a nearby one.** Assignment v0.1.2 fixed `2024-12-01` to `2026-11-30`
   with 521 sessions. A status that reports a wider, narrower or unconfirmed range is `dataset_period_invalid`
   however complete its coverage looks.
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
artefacts, gatherer assignment v0.1.2 and the executable model's input contract. These expectations are
corroborated locally:

- `USD-L1-LONDON-PIT-CONDITIONAL`, specification version `0.1.0`, model `usd-layer1-challenger-v1` and
  `frozen_on 2026-11-10` appear together in `data/usd-layer1-backtester/spec-check-v1.json`, and the model
  module `backtester/lib/usd_layer1_backtester/challenger_v1.js` declares `FROZEN_ON = "2026-11-10"`.
- `7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76` appears in
  `data/usd-layer1-backtester/run-v1.json` as the verified `content_sha256` of the 2026-11-04 final
  adjudication, the document that defines the candidate. The same digest is the
  `source_document.sha256` in the gatherer assignment's
  `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json`, so the
  specification source is no longer an open question.
- The eight source identities and nine input keys come from
  `data/usd-layer1-backtester/input-retrieval-v1.json#models.challenger_v1.keys`. The Node test
  `the coverage contract is the executable model input contract, source by source` fails if the manifest
  drifts from that file or from the digest pinned in `run-v1.json`.

`build.gatherer.provenance` records the assignment package, the confirmed spec, the executable model and its
input-contract digest. The assignment's `gatherer_assignment.version` is `v0.1.2`; the executable model has its
own identity and version, and neither may stand in for the other.

The source document itself is not copied into this repository. Pinning the digest twice, in two independent
records, is the local corroboration; a wrong expectation still produces a red dependency and a named mismatch,
never a false green.

`data/usd-layer1-inputs/gatherer-status-v2.json` is published, and it is generated rather than typed: the identity
comes from `spec-check-v1.json`, the gatherer assignment and the executable module's own `VERSION`/`FROZEN_ON`
constants; the coverage comes from the six package identities in the run manifest; the deployment evidence is the
workflow id plus executions 7536 and 7537; the period and the four session fields come from the assignment. It
reports `state: building`. The file required to close the connection, at the path above, is:

- `schema_version`: `usd-l1-input-gatherer-status-v2`;
- `state`: `building`, `blocked` or `available`;
- `identity.research_specification`: `id`, `version`, `source_sha256`;
- `identity.gatherer_assignment`: `id`, `version`;
- `identity.executable_model`: `id`, `version`, `frozen_on`;
- `identity.dataset`: `id`, `version`, `manifest_sha256` (required once `state` is `available`);
- `deployment`: `verified` plus a non-empty `evidence` list to turn the deployment green;
- `coverage`: `required_series`, `ready_series` and a `series` array with `provider`, `series`, `status`,
  `start`, `end` and `sessions` for each of the eight model-required identities;
- `period`: `FIXED_RANGE`, `start` `2024-12-01`, `end` `2026-11-30`, `sessions` `521`,
  `requested_period_confirmed`, `confirmed_at`;
- `session_status`: `schema_version`, `recorded_sessions`, `latest`, and `counts` for all four fields.
