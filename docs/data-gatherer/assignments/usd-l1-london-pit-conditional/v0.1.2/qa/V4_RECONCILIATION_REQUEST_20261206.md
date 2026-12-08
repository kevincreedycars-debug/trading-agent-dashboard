# Dataset version 4: reconciliation request, and what the engine measured

2026-12-06 · coordinator → data gatherer · research only · read-only on the gatherer's tables and workflow

> **Update, 2026-12-07 — see §9.** The gatherer answered §3 and §4 in its own records
> (`DGS2_WARM_UP_COLLECTION_V6_20261206.md`, `DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md`) without waiting for this
> note. §1 and §2 — reconciliation and republication — are still open, and now concern **version 6** rather than
> version 4. Sections 1 to 8 are left as written on 2026-12-06; §9 records what arrived and what did not.

This note asks for one thing: **reconcile version 4 against live storage and republish its exact package
identities and matching status through the gatherer's existing build process.** It is not a request to change a
version field. Nothing here edits the gatherer's artefacts, and the writer of this note has not regenerated,
deployed or hand-edited any of them.

## 1. What the engine measured, and how

A full-window read of the gatherer's stored packages, pinned to dataset version 4, over the requested period:

```
node scripts/export_engine_input_dataset.js --window full --dataset-version 4 --out <private path>
```

The read goes to `data_gatherer_current_session_packages` with `assignment_id`, `assignment_version`,
`component_id`, `session_date` inside 2024-12-01..2026-11-30 and `package_version=eq.4`. Result, 2026-12-06:

| Fact | Value |
| --- | --- |
| packages returned | 521 |
| dataset versions present in the result | one, `4` |
| content digests reproduced inside the export | 521 of 521 |
| records carrying a derived value | 517 |
| records without a derived value | 4 — 2024-12-02, 2024-12-03, 2024-12-04, 2024-12-05 |
| recorded reason on each of the four | `2/3/4/5 observation(s) behind the reading, 6 required by the declared "5 completed observation intervals, bp" transform` |
| window and session count | 2024-12-01..2026-11-30, 521 session starts |

The same command pinned to version 3 over the same window returned **no rows**. That is the only claim the
measurement supports, and section 3 explains why it is weaker than it looks.

## 2. What is requested

1. **Reconcile version 4 against live storage.** Row count by `package_version` and `session_date` over
   2024-12-01..2026-11-30; confirmation that one window carries one version; per-session `package_id` and
   `content_sha256`. If any session holds two versions or a version other than 4, say so rather than resolving it.
2. **Publish the exact 521 identities through the existing process**, in the shape the engine already joins on:
   `runtime_evidence.manifest.packages.rows` entries of `{session_date, package_id, dataset_version, sha256,
   status}`, with `packages.count`, `packages.identities_published`, `packages.sessions_covered`,
   `packages.dataset_version` and `runtime_evidence.manifest.dataset_version` all agreeing, and
   `gatherer-status-v2.json`'s `identity.dataset.version` set by the status builder rather than edited.
3. **Confirm that everything else still agrees before the version is switched**, because the engine's consumer
   refuses on the first disagreement and names one field at a time:
   - candidate `USD-L1-LONDON-PIT-CONDITIONAL`, specification 0.1.0, and its requirement register unchanged —
     including the twenty-five adjudicated chains and the `X-06`, `X-07`, `X-11`, `TGT-03` rows this work does
     not touch;
   - assignment `usd-l1-london-pit-conditional` version `v0.1.2`, executable vehicle `usd-layer1-challenger-v1`;
   - component `us_2y_yield` from series `DGS2`, one component per record;
   - period 2024-12-01..2026-11-30, 521 session starts, not shortened to what the source covers.
4. **Answer the warm-up question (section 4)** in the same reply.
5. **Report on version-3 retention (section 3)** in the same reply.

## 3. Version 3: the engine's earlier statement was too strong

The engine previously reported that version 3 "no longer exists" over the full window. That is wrong as stated.
The read names one relation, `data_gatherer_current_session_packages`, which is a **view**; a view that returns no
version-3 rows shows that no version-3 row is *current*, not that no version-3 row is *retained*. The base table
`data_gatherer_session_packages` is the one that would hold history, and nothing in this work read it.

A second measurement makes the distinction concrete. The sealed engine copy of version 3
(`data/usd-layer1-backtester/gatherer/front.v3.json`) resolves and reproduces all six of its content digests, but
its six package ids are **disjoint** from the six ids published in `gatherer-assignment-v1.json`'s run manifest
under version 3 (`overlap: 0`). The number 3 identifies a run, not a set of packages. The previously published
consumption record already said so; this note carries that forward rather than reopening it.

So please state, from the gatherer's own side:

- whether version-1, -2 and -3 packages are **retained** in `data_gatherer_session_packages`, and for which sessions;
- which run wrote the version-3 rows now in storage, and whether the manifest rows published here came from that
  same run;
- if anything was overwritten or dropped, which sessions, and what the loss is.

The engine's copy of version 3 stays untouched and readable either way; nothing in this request replaces it.

## 4. The four missing calculations

Report these as **521 packages; 517 derived values available** — not as complete usable coverage. The four
sessions at the start of the window have no derived value because the package at 2024-12-02 embeds two
observations dated on or before that session, against the six operands the declared transform requires; the next
three sessions carry three, four and five. The value is absent by the declared rule and is recorded as absent;
nothing is interpolated, back-filled or zeroed.

Which of these it is, the engine cannot tell from outside the gatherer:

- **insufficient history** — the 20-business-day rates warm-up recorded in `assignment.config.json` was not
  collected, or was collected but not attached to each package's observation list;
- **publication timing** — the earlier observations existed at the source but were not published at the
  collection moment, so a package could not carry them;
- **transformation logic** — the packages do carry enough history, and the six-operand requirement is being
  applied to a list truncated somewhere between storage and the package document.

Please answer with the operand count each of the four packages actually carries and where those operands came
from. No value is to be invented, and the requested period is not to be shortened to the part that computes; a
correction, if one is needed, replaces a package under the established versioning rules as a new version with the
old one retained.

## 5. Ordering, and what stays as it is

1. Reconciliation and republication (the gatherer).
2. The engine exports version 4 again into a **private** location, never into a committed file. Raw packages
   carrying values live under `.local/engine-input/` (ignored by git); only identities, digests and statuses are
   published in this repository.
3. The engine rebuilds its controller record and re-runs the consumer against version 4, and only then is
   `data/usd-layer1-inputs/challenger-input-consumption-v1.json` replaced.

Until step 3 passes, the version-3 consumption record stays exactly as it is and remains the published record. No
step is skipped because the version number matches.

## 6. How the coordinator will know it worked

Runnable on this side, and the same evidence a reviewer can repeat:

```
node scripts/export_engine_input_dataset.js --window full --dataset-version 4 --out .local/engine-input/gatherer/front.v4.json
npm run consume:gatherer-dataset -- --dataset-version 4 --dataset-dir .local/engine-input/gatherer
```

Passing means: `ok: true`; `rows` 521; the loader's `status_agreement.matched` 521 with `unidentified` 0 and
`mismatched` 0; the four absent values still absent with their recorded reasons; `scoring.allowed` still `false`
because `X-06`, `X-07`, `X-11` and `TGT-03` remain unresolved. Successful consumption would prove the connection
between the gatherer's store and the engine, and nothing about model readiness or historical accuracy.

## 7. What this note deliberately does not do

It does not edit `gatherer-status-v2.json` or the run manifest, does not write identity rows on the gatherer's
behalf, does not regenerate the gatherer's workflow (see `WORKFLOW_STALENESS_FINDING_20261206.md` in this folder),
does not overwrite a sealed dataset, does not change the requested period, does not run a duplicate collection,
and does not clear the engine's guard by changing the version number it compares against.

## 8. Delivery status of this note, and what has already arrived (2026-12-06, later the same day)

**This note is not yet delivered in the sense that matters.** It is committed on branch
`codex/challenger-input-consumer` and carried by an open pull request, so at the time of writing it is **not on `main`**,
which is the surface the gathering agent reads. A search of every tracked file finds this note, its companion finding
and the engine's brief, and **no gatherer document replying to any of them** — there is no acknowledgment to read.

**Delivery is also not required for the part that has arrived.** The collection asked for by the earlier full-window
request (`data/usd-layer1-inputs/gatherer-collection-request-v1.json`) has been carried out by the gatherer
independently. The evidence is in the engine's own read, not in a claim:

| Fact | Value, from the same version-4 read |
| --- | --- |
| packages returned | 521 |
| `received_at_utc` on the records | `2026-12-06T15:50:48Z` and immediately after — the rows were written that afternoon |
| read instant | `2026-12-06T17:44:48Z` |
| `status_agreement` / digests | 521 of 521 reproduced |
| published status `published_at` | `2026-12-02`, unchanged |
| published `identity.dataset.version` | `"3"`, unchanged |
| published `state` and packages | `building`, "6 of 521 requested sessions are packaged" |

So the split is precise: **collection is fulfilled; republication is outstanding.** The engine's guard reports it as a
single disagreement rather than as a missing dataset:

```
ok: false; refused at: identity
rows drawn: 0; scoring allowed: false
  dataset.version: expected "3", received "4" - the status and the dataset document disagree about which version holds these packages
```

That is the identity join doing its job, and it is not cleared from this side.

**What remains outstanding is unchanged and smaller than when the note was written.**

1. Reconciliation of version 4 against live storage and republication of the 521 identities through the gatherer's own
   status builder (§2) — the only item that blocks the engine's next step.
2. The retention answer (§3), which the row count by `package_version` in §1 would settle directly.
3. The operand counts behind the four absent values (§4).

**No instruction is issued here, and nothing above restarts or duplicates the gatherer's work.** No re-collection is
asked for, no table is written on its behalf, no status field is edited, and the workflow finding stays with its owner.
If the gatherer's own republication lands first, it satisfies this note on its own terms and the note closes without
anything being re-asked.

## 9. What has arrived since, and what is still outstanding (2026-12-07)

**Sections 3 and 4 have been answered by the gatherer, on its own initiative, in its own records.** Sections 1 and 2
have not, and they are the item that blocks the engine. This section records both, so the request is not re-sent and is
not read as fully open.

### §4 (the four missing calculations) — answered: insufficient warm-up history, corrected by collection

The gatherer's `DGS2_CUTOFF_OPERAND_REPAIR_V6_20261206.md` identified two causes rather than one: the warm-up was too
short for the first sessions, **and** the engine-input export was choosing operands by observation date where the
package builder holds the level to the session's release instant. The export rule was replaced in one place.
`DGS2_WARM_UP_COLLECTION_V6_20261206.md` then records the collection the owner authorised on 2026-12-06 under
`D1-WARMUP-FLOOR`: read floor lowered to **2024-11-21**, dataset **version 6** created, versions 1 to 5 retained.

```
package version: 6, warm-up 11 day(s) from 2024-11-21 to 2024-12-01
declared operands: 521/521 session(s) reach 6 none short
storage: 521 packages, 527 observations, 1,054 availability rows, run 74fe6daa-7371-4ef5-8a8b-1c148d3ae72d
seal: 521 stored of 521 declared, 0 duplicates, 0 missing, 0 outside, 521 digests reproduced
verify:dataset-identity-earlier  v3 6/6, v4 521/521, v5 521/521, v6 521/521
export:engine-input-dataset      521 packages; 521 hashes reproduced; records carrying a value: 521
audit:gatherer-operand-cutoff    cutoff leak: 0; rule B sessions short of 6 = 0; operandsFor departs from rule B: 0
```

The two added observations were checked against each affected session's 05:00 London cutoff before use (released
`2024-11-22T05:00:00Z` and `2024-11-25T05:00:00Z`, seven and ten days before the earliest session that reads them), so
neither is a look-ahead. **`521 of 521` records now carry a derived value.** No value was interpolated, back-filled or
zeroed, the scored window and the declared transform did not change, and the stored levels did not move — the dataset
identity is the same `a0ec8618...` version 5 was sealed with.

### §3 (retention) — answered for the sealed sets

`verify:dataset-identity-earlier` reports every seal reproducing from its own archived rows, `v3 6/6, v4 521/521,
v5 521/521` (and v6 521/521), so versions 1 to 5 are retained and readable. The version-3 finding in §3 is unchanged
and now stands on its own: the six package ids of the sealed `front.v3.json` are disjoint from the six ids published
in the version-3 run manifest, so the number identifies a run and not a set of packages. That is a statement about the
version number, not evidence of loss.

### §1 and §2 (reconciliation and republication) — still outstanding, unchanged

Measured in this repository on 2026-12-07, the published evidence still describes the 2026-12-02 state:

```
gatherer-status-v2.json  published_at 2026-12-02, state building, "6 of 521 requested sessions are packaged"
  identity.dataset.version          "3"
  package_identity.dataset_version  "3"   storage 6 packages, run record 6 packages, overlap 0
gatherer-assignment-v1.json  runtime_evidence.reported_at 2026-12-03
  runtime_evidence.manifest.packages.rows  6 rows
```

and the engine's consumer refuses version 6 at two stages:

```
$ npm run consume:gatherer-dataset -- --dataset-version 6
ok: false; refused at: dataset
  dataset: "data/usd-layer1-backtester/gatherer/front.v6.json" - absent, so nothing is selected

$ npm run consume:gatherer-dataset -- --dataset-version 4 --dataset-dir .local/engine-input/gatherer
ok: false; refused at: identity
  dataset.version: expected "3", received "4" - the status and the dataset document disagree
```

The first refusal is a missing export on this side, not a gatherer fault: this checkout holds no storage credential, so
it cannot write `front.v6.json`, and it does not invent one. The second is the gate that will still stand once an
export exists. So the request is now precise: **reconcile version 6 against live storage and publish its 521 package
identities through the status builder**, in the shape §2 names, so that `identity.dataset.version`,
`package_identity.dataset_version`, `runtime_evidence.manifest.dataset_version` and the 521 manifest rows all agree.
Until that lands, this side keeps `data/usd-layer1-inputs/challenger-input-consumption-v1.json` exactly as published
(version 3, six packages) and does not relabel it, does not edit the status, and does not select the highest stored
version because it is the highest.

**The export, asked for as a route rather than as data.** What this side needs is not the dataset: it is a way to read
it. Any of these closes it, and the gatherer owns the choice: an export the gatherer already produces and can place
where a private transfer is already supported; a signed or otherwise time-limited read the gatherer's own tooling
issues; or a copy delivered out of band that this checkout reads from `.local/engine-input/gatherer/`, which git
ignores. **No credential, token or connection string travels in a message**, and the export is never committed, never
attached to a pull request and never copied into `data/`; only identities, digests, counts and the consumer's record are
published, and a run of the acceptance step before `--write` publishes nothing at all. If none of those routes exists
yet, that is a useful answer: the engine stays on version 3 and this note says so, rather than the gap being filled with
a dataset committed to make the numbers appear.

### Ordering, restated for version 6

1. Reconciliation and republication of the version-6 identities (the gatherer, §2).
2. The dataset reaches this side by whichever private route the gatherer already supports, and the engine reads it from
   `.local/engine-input/gatherer/` — private, never committed.
3. The engine runs the acceptance step against that exact selection (2026-12-07):

   ```
   npm run accept:gatherer-dataset -- --dataset-version 6 --dataset-dir .local/engine-input/gatherer
   ```

   It checks the candidate, the executable model, the 62-requirement/25-chain register, the confirmed period, the
   dataset version in all three places the status records it, the manifest rows, the stored package identities and
   their reproduced digests, and only then reads a value through the consumer the published record comes from. It
   writes nothing; `--write` regenerates `challenger-input-consumption-v1.json` and is refused unless every check
   passes. Its scoring check reads the register rather than assuming a list: while a rule requirement is `UNRESOLVED`
   the verdict must be `false` and the requirement must be named, and once the register carries a resolution the verdict
   is reported as the rules' own evidence - dataset acceptance neither waits for that day nor stands in for it.
   `tests/accept_gatherer_dataset.test.js` holds both outcomes, including the accept path on a store whose manifest rows
   carry the gatherer's own digest field name.

4. Only then does the published consumption record change.

A pass means `ok: true`, `rows` 521, `status_agreement.matched` 521 with `unidentified` 0 and `mismatched` 0, every
record carrying a prepared value, and a scoring verdict that agrees with the register - `false` while `X-06`, `X-07`,
`X-11` and `TGT-03` are `UNRESOLVED`, and read from the register rather than required to stay that way. Loading 521
packages proves the connection between the gatherer's store and the engine, and nothing about model readiness or
historical accuracy.
