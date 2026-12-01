# Build tree: the status interface the historical data gatherer publishes

Written 2026-11-30 for the lane building the historical data gatherer, and for the page that reads it
(`backtest-engine-v2.html`). This is the whole contract: one JSON file, eight fields the page reads, and the
rules that decide what the page is allowed to say about it.

The gatherer is a separate lane with its own implementation, its own tests and its own data. This page does
not run it, call it, or guess at its progress. Until the file below exists, the page says **not connected**
and both gatherer dependencies - **deployment availability** and **dataset completeness** - are
**Element missing** (red) under `Required inputs` and `Historical data`. Neither element can turn green while
either dependency is unresolved.

The page asks two questions of one file and keeps the answers apart:

- is the gatherer **deployed**, with evidence that can be checked?
- is its **dataset complete** for the declared window?

A status can establish one without the other, so the page draws two dependencies. A verified deployment with
an unfinished collection shows a green deployment beside a yellow dataset; a complete dataset with no verified
deployment shows a green dataset beside a red deployment. Neither stands in for the other.

## 1. One file, one path

```
data/usd-layer1-inputs/gatherer-status-v1.json
```

The address is declared once, in `backtester/assets/backtest-engine-v2.manifest.json`
(`build.gatherer.url`), together with `build.gatherer.schema_version`. Publishing the file is the entire
integration: no page edit, no manifest edit, no workflow change.

## 2. The fields the page reads

| Field | Type | Read how |
| --- | --- | --- |
| `schema_version` | string | Must be `usd-l1-input-gatherer-status-v1`. Any other value is refused unread, and both dependencies stay missing. |
| `published_at` | ISO 8601 string | Printed as the artefact's own stamp. The page never types a date. |
| `state` | `"building"` or `"blocked"` or `"available"` | The publisher's own overall state. `available` is the only value that can make the dataset green; `building` reads in progress; `blocked` reads missing; anything else reads missing. It never turns the deployment green on its own. |
| `deployment.verified` | boolean | Must be exactly `true` for a green deployment. The only input that can make the deployment green. |
| `deployment.evidence` | array of strings | Must be non-empty. Each entry names where the deployment can be checked (a workflow id, an execution id, a committed record). A claim of verification with no evidence is not verification. |
| `coverage.required_series` | number | How many series the window needs. Must be a positive number for the dataset to be judged at all. |
| `coverage.ready_series` | number | How many series are collected. The dataset is complete only when this is at least `required_series`. |
| `state_note` | string | Free text, for a reader of the file. No state on the page is derived from it. |

Everything else in the file is the publisher's own business and is ignored by the page. `publisher`, `window`,
`self_reported` and `coverage.series` are welcome - they document the lane's work for a reader of the file -
but no state on the page is derived from them.

## 3. How the page decides

Each row is a rule for one dependency. The two columns are separate dependencies, drawn one after the other,
because a single state can answer one question and not the other.

| Condition | Deployment dependency | Dataset dependency |
| --- | --- | --- |
| no file (HTTP 4xx) | `not_connected`, **Element missing** | `not_connected`, **Element missing** |
| file present, will not parse | `unreadable`, **Element missing** | `unreadable`, **Element missing** |
| `schema_version` is not the one above | `unsupported`, **Element missing** | `unsupported`, **Element missing** |
| `state` is `blocked` | `blocked`, **Element missing** | `blocked`, **Element missing** |
| `deployment.verified` is not `true`, or `deployment.evidence` is empty, `state` is `building` | `building`, **In progress** - reported development, never verified | `building`, **In progress** |
| `deployment.verified` is not `true`, or `deployment.evidence` is empty, any other `state` | `reported`, **Element missing** - self-report alone is not availability | depends on `state`: `available` with a complete coverage count is green, otherwise **Element missing** |
| `deployment.verified` is `true` with evidence, `state` is `building` | `verified`, **Available** | `building`, **In progress** |
| `deployment.verified` is `true` with evidence, `state` is `available`, coverage complete | `verified`, **Available** | `available`, **Available** |
| `deployment.verified` is `true` with evidence, `state` is `available`, `coverage` absent or short | `verified`, **Available** | `invalid`, **Element missing** |
| `deployment.verified` is `true` with evidence, any other `state` | `verified`, **Available** | `invalid` (unrecognised `state`), **Element missing** |

The distinction the page exists to make: **reported development** is a lane saying what it is doing,
**verified deployment** is a claim with evidence behind it, and **dataset completeness** is the publisher's
own coverage count. Only evidence can turn the deployment green; only `state: "available"` *and* a coverage
count that reaches `required_series` can turn the dataset green. A missing, unreadable or contradictory
artefact never produces a green dependency, and no element is greener than its worst dependency.

## 4. Two example payloads

A lane that is building, and says so:

```json
{
  "schema_version": "usd-l1-input-gatherer-status-v1",
  "publisher": "historical-data-gatherer",
  "published_at": "2026-11-30T20:00:00.000Z",
  "self_reported": true,
  "state": "building",
  "state_note": "Collecting the declared series into the input store; no deployment verification is published yet.",
  "deployment": { "verified": false, "evidence": [] },
  "window": { "start": "2024-01-02", "end": "2026-10-12", "sessions": 725 },
  "coverage": { "required_series": 17, "ready_series": 0, "series": [] }
}
```

The same file once the collection is deployed **and** the deployment can be checked:

```json
{
  "schema_version": "usd-l1-input-gatherer-status-v1",
  "publisher": "historical-data-gatherer",
  "published_at": "2026-12-04T09:30:00.000Z",
  "self_reported": false,
  "state": "available",
  "state_note": "Every declared series is collected for the window and the receipts are committed.",
  "deployment": {
    "verified": true,
    "evidence": ["n8n workflow <id> active", "execution <id> on 2026-12-04 wrote the store", "data/usd-layer1-inputs/manifest-v1.json"]
  },
  "window": { "start": "2024-01-02", "end": "2026-10-12", "sessions": 725 },
  "coverage": { "required_series": 17, "ready_series": 17, "series": [] }
}
```

`backtester/tests/fixtures/gatherer-status-example.json` is the first payload, committed as a test fixture. It
is never served to the page and is never offered as a research option. Read as a published status it would
show a yellow deployment (building, unverified) beside a yellow dataset (building, 0 of 17 series).

## 5. Rules for the publisher

1. **Publish the file through a pull request**, like every other artefact in this repository. The page reads it
   from the served site, so committing it is how the status becomes readable - not how the gatherer is deployed.
   `deployment.verified: true` still needs the named evidence behind it.
2. **Write your own timestamp.** Do not copy the page's read time or another artefact's `generated_at`.
3. **Never write `verified: true` without evidence.** An empty evidence list reads as reported development,
   never as a verified deployment. `backtester/tests/backtest_engine_v2.build_tree.test.js` holds the page to it.
4. **Keep `state` to the three values.** `building` covers everything under way; do not add a fourth state and
   expect the page to understand it.
5. **Do not publish a fixture or a placeholder as `available`.** A fixture is not a dataset; if the store is
   populated from fixtures, say `building` and say why in `state_note`.
6. **Keep `coverage` honest.** The dataset only reads green when `ready_series` reaches `required_series`. If
   `state` says `available` and the count does not, the page reports invalid evidence and stays red, because
   those two claims contradict each other.
7. **One file, replaced in place.** No per-run files: the page reads one address, and a reader needs the
   current state, not a history. Commit history is the history.

## 6. What the page does with it, and what it does not

- It adds **two dependencies** - deployment availability and dataset completeness - to two elements,
  `Required inputs` and `Historical data`, beside the artefacts this repository already publishes
  (`input-retrieval-v1.json`, `n8n-execution-evidence-v1.json`). They are never a separate tree, a second
  score or a competing backtest.
- It prints each dependency's state, the same `published_at` stamp and the sentence that matches its row in
  section 3, on the card, in the hover/focus card and in the inspector. The two rows are labelled
  `Historical data gatherer` (deployment) and `Gatherer dataset` (completeness) so neither is mistaken for
  the other.
- It does **not** read the gatherer's data files, execute its workflow, write to its store or change any model,
  rule or score.
- It reads on open and on **Refresh evidence**; there is no polling.

## 7. Recording the connection

When the file is first published, the lane that owns this page records it in
`docs/dashboard-design/BUILD_TREE_ASSET_SELECTION_20261130.md` with the stamp the file carries and the state the
page then shows. No page code changes: the manifest already names the address.
