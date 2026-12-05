# Build tree: the history dependency snapshot has drifted (recorded 2026-12-05)

Two tests in `backtester/tests/backtest_engine_v2.build_tree.browser.test.js` fail on `main` for a reason that has
nothing to do with the Required inputs table. They are recorded here on their own so the failure is not counted as a
regression of that delivery, and so nobody edits a readiness check to make a stale snapshot pass.

## What fails

`asset-specific build tree at 1440px` and `asset-specific build tree at 390px`, both at the same assertion
(`backtester/tests/backtest_engine_v2.build_tree.browser.test.js:60`):

```js
assert.equal(await page.locator('[data-node="history"] .cr-dep[data-status="in_progress"]').count(), 0);
```

Expected `0`, actual `1`. The next assertion would fail as well:

```js
assert.equal(await page.locator('[data-node="history"] .cr-dep[data-status="missing"]').count(), 3);
```

The History card publishes two dependencies, not three, so it counts `1`, not `3`.

The whole pair (`...build_tree.browser.test.js` + `...build_tree.test.js`) reads **17 of 19**: the two browser cases
above fail, the unit file and the other three browser cases pass.

## Why it drifted

Read from the page itself, the History card's dependencies are now:

```text
panel: available · cutoff: available · receipts: missing · gatherer: available · gatherer-data: in progress
```

The snapshot the test was written against predates the History element being bound to the gatherer's two published
dimensions. Since then the gatherer status verifies a deployment (`gatherer: available`) and reports a partial dataset
(`gatherer-data: in progress`), so there is exactly one in-progress dependency and one missing one. Nothing about the
evidence is wrong; the committed expectation is simply older than the evidence.

## Reproduction, independent of this session's branch

A clean worktree of the pre-delivery `main` reproduces it without any of the Required inputs table changes:

```powershell
git worktree add --detach .local/wt/drift-20261205 e62ccff9
cd .local/wt/drift-20261205
$env:NODE_PATH='d:\trading-agent-dashboard-codex\node_modules'
node --test backtester/tests/backtest_engine_v2.build_tree.browser.test.js
```

Result there: `not ok 1 - asset-specific build tree at 1440px` and `not ok 2 - asset-specific build tree at 390px`,
both `expected: 0, actual: 1`, `# pass 3`, `# fail 2`.

## What it is not

It is not caused by, and does not weaken, the required-inputs table delivered in `57165808` (PR #51). That table reads
the same gatherer status but renders no `.cr-dep` element and takes no part in any element's state: the History card
was in this state before the table existed, and remains judged by the same four readiness dependencies.

## What a fix would need

Updating the two assertions to the published evidence - one `in_progress` (`gatherer-data`), one `missing` (`receipts`)
- rather than changing any readiness rule, threshold or evidence path. Written as a separate change; recorded here
unfixed so it is visible in the meantime.

## Resolution (2026-12-05, later the same day)

The two assertions were updated to the published evidence, and nothing else in the readiness contract moved. The
history card's rows are now pinned **by id** rather than by count, so a row cannot change state without the page
saying which one:

```js
assert.deepEqual(historyDeps, {
  panel: "available", cutoff: "available", receipts: "missing",
  gatherer: "available", "gatherer-data": "in_progress"
});
```

Two further stale expectations were found behind the first failure and fixed the same way, because a failing
assertion had been stopping the test before they ran:

- the tree's status map expected `required: "Element missing"`; the Required inputs card is now **In progress**
  (its availability row is green and the gatherer dataset is explicitly building), and
- the inspector expected both gatherer rows to be `missing` with `Status connection missing`; the published status
  now verifies the deployment (`available`) and reports the dataset as building (`in_progress`).

No readiness rule, threshold or evidence path was changed to make any of these pass: the status artefact moved,
and the expectations followed it. Full file: `5 of 5` browser cases pass, and the unit file stays `15 of 15`.

