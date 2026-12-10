# Dollar evidence provenance — the two historical references and the accepted bytes

Written 2026-12-10 by the data-gatherer lane. Scope: the broad-dollar artefacts behind
`usd-25f-dollar-001`, the three committed versions of the coverage file, and the two digests that an
earlier reconciliation note said could not be resolved. **The acceptance records are preserved and no
hash was replaced.** Every size and digest below was read from `git cat-file blob`, never from a
checkout. A CRLF checkout of the coverage file is 409,620 bytes against a 397,836-byte object, which is
why the numbers in this file are object numbers: the two differ by 21,792 converted line endings, and a
recomputation from a checkout on another machine would report a different digest for the same artefact.

## 1. What the two references actually are

Both quoted values are **sha256 digests of a file's bytes at a named commit**, not git object ids. An
earlier note in `21_RECONCILIATION_AND_DELIVERABLES_20261210.md` searched the object database for them
as object ids, found nothing, and concluded they no longer resolved. That conclusion was wrong, and it
is corrected in that file's A.2. A file digest and an object id are different things; a file digest is
resolved by reading the blob at the commit and hashing it.

| Version | Commit | Bytes | sha256 of the bytes | Cited by | Reviewer decision at this version |
|---|---|---|---|---|---|
| first committed coverage | `a147e26ca` | 383,748 | `32de2588ed3f42c7fc8f639cc544514db80bd3a9260aa9d0631625eed9e89720` | `.local/orchestration/replies/usd-25f-dollar/broad-dollar-identity-and-coverage-20261208.json` | `changes_requested` — evidence accepted, one finding had to be reworded |
| amended coverage | `9a954ef94` | 397,760 | `7b3e17f6197208217d4c5e1ed92c05bfdb0944de7e536e47f04acaf6e76c9a19` | `.local/orchestration/replies/usd-25f-dollar/broad-dollar-coverage-usability-20261208.json` | `acknowledged` — not decided here, because the r2 envelope carries the decision |
| accepted coverage | `2d1471daf` | 397,836 | `eb5400b72139fa17202e8bb40eb623444b5f78d2f3fd17eeeabe3c51bce6d878` | `.local/orchestration/replies/usd-25f-dollar/broad-dollar-coverage-usability-20261208-r2.json` | `accepted` |

The companion identity artefact is unchanged across all three: 42,742 bytes, sha256
`2468297b27ef6ceabb1838f6660fa7f08282c4c3998c1de09ee1e1535ff2ae56`, first committed at `94d52700` and
identical at `2d1471daf`.

Reproduction, from the repository root:

```powershell
$p = 'docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/broad-dollar-coverage-20261208.json'
git cat-file -s "a147e26ca:$p"; git cat-file blob "a147e26ca:$p" | node -e "let b=[];process.stdin.on('data',d=>b.push(d)).on('end',()=>console.log(require('crypto').createHash('sha256').update(Buffer.concat(b)).digest('hex')))"
```

The same two commands against `9a954ef94` and `2d1471daf` reproduce the other two rows. Nothing needs a
network, a key or a checkout.

## 2. What changed between the versions, recorded rather than folded away

**`a147e26ca` to `9a954ef94`** — 135 leaf values added, 12 removed, 8 changed. The bulk is the
re-measurement: 57 added leaves under `board_defers_a_holiday_monday_release`, the age tables
(`usable_sessions_by_age_business_days`, `expired_sessions_by_age_business_days`,
`usable_observation_dates`, `expired_observation_dates`, 3 leaves each), and the `what_changed`,
`what_did_not_change`, `the_rule_applied` and `superseded_submission` blocks. This is the edit that
replaced "all 521 sessions read a stale value" with the measured split of 309 usable and 212 expired
inside the four-business-day bound, and the rule that a publication delay is not by itself an invalid
observation. It is the substance the r2 reply accepted.

**`9a954ef94` to `2d1471daf`** — 2 scalar values changed and nothing added or removed:
`generated_at_utc` (2026-12-08T20:25:58.439Z to 2026-12-08T20:27:53.136Z) and the sentence at
`observation_age_and_usability_under_the_f5_rule.what_a_consumer_should_do`. The sentence grew by 76
characters, which is the whole of the 76-byte object growth: "the Monday after a closure-Friday Thursday
reads 7" became "a Monday whose release week ended on a Board closure day reads the Thursday of that week
instead of its Friday and therefore 7". The first wording described the worst case as a Monday reading a
Thursday column without saying why the Thursday, which is exactly the kind of sentence that gets quoted
out of context.

## 3. What was preserved

- **The replies were not edited.** `coordination.js reply` is write-once and hash-bound: each reply file
  names the `submission_sha256` of the envelope it answered (`c4413bec...`, `2ffb4954...`, `8ff85967...`
  respectively), and those files are byte-for-byte as published.
- **The accepted bytes are the accepted bytes.** The coverage file integrated on
  `agent/usd-25f-batch2-integration-20261210` has blob `b016993c10`, identical to the blob at
  `2d1471daf`, and the identity file has blob `faaeb08eb9`, identical to `94d52700`. Integration copied
  the accepted objects; it did not re-generate, re-hash or re-save them.
- **The superseded versions remain reachable** from the worker branch `workers/usd-25f-dollar-20261208`,
  so the earlier verdicts can always be read against the bytes they judged.

## 4. What this does not claim

No storage write, no import, no FRED call, no ICE contact and no factor value occurred in producing this
record. **D2 stays open with `owner_decision` null**: no entitlement to the ICE US Dollar Index cash
index is held, and the broad trade-weighted index in the file may not be relabelled DXY. F5 stays
`In progress` at Collecting on access, not Identified and not Ready, and the 309/212 split is a
measurement of age, not a statement that the factor can be scored.
