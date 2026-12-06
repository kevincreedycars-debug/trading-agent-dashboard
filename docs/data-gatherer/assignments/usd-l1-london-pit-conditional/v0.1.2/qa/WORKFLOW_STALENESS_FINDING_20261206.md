# The committed DGS2 first-slice workflow is stale against its builder

2026-12-06 · coordinator → owner of the gatherer's workflow builder · **finding only, not a fix**

The committed workflow and its builder disagree, so the repository's own check fails. This predates the version-4
work described in `V4_RECONCILIATION_REQUEST_20261206.md`: it reproduces in a clean worktree of `HEAD` with none of
that work applied. The coordinator has not regenerated, edited, committed or deployed the workflow.

## Reproduction

```
git stash list                      # nothing applied from this delivery is required
npm run check:data-gatherer-dgs2
```

```
> node scripts/build_data_gatherer_dgs2_workflow.js --check
automation\n8n\data-gatherer-dgs2-first-slice.workflow.json is stale; run node scripts/build_data_gatherer_dgs2_workflow.js
exit code 1
```

```
npm run test:data-gatherer-dgs2
```

```
not ok 43 - the generated workflow matches its builder
not ok 50 - every Code node carries the bundle and the bundle hash is honest
# tests 82
# pass 80
# fail 2
```

Both failures name the same cause. Test 50 is the same staleness seen from the bundle side: the Code nodes in the
committed file do not carry the bundle the builder now emits, so the digest it asserts cannot be honest.

## What it does not affect

- The gatherer's own published evidence: `npm run status:gatherer:check` passes, and
  `npm run check:consume-gatherer-dataset` reports no drift.
- The dataset version 4 read: the engine reads stored packages through PostgREST, not through this workflow file.
- The live gatherer's executions: this is a repository artefact check, not a statement about what the deployed
  workflow does.

## What is requested of the owner

1. Regenerate `automation/n8n/data-gatherer-dgs2-first-slice.workflow.json` from its builder (or correct the builder,
   if the builder is the side that drifted) and commit the result with the two failing tests green.
2. Say in the commit whether the deployed n8n workflow differs from the committed file, because only the owner knows
   what is running.
3. If the mismatch is deliberate — a local deployment pinned to an older bundle — record that as a decision rather
   than leaving the check red.

Until then the check stays red and is reported as red. It is not worked around by loosening the assertion, and it is
not folded into the version-4 reconciliation.
