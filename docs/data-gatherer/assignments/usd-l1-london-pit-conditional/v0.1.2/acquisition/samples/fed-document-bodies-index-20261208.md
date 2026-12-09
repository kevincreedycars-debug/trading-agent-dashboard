# F8 Fed document bodies — index and covering note

Assignment `usd-25f-fedtext-002`, a follow-up to the accepted `001` catalogue. Branch
`workers/usd-25f-fedtext-20261208`. Companion file: `fed-document-bodies-index-20261208.json`.

This note records what the documents are and where their bytes are. It does not read tone, does not
label anything hawkish or dovish and does not propose a rule: `D9` stays open with `owner_decision: null`.

## Two premises in the dispatch that did not survive checking

Both were checked against the worktree before this session wrote anything, and both change what can be
delivered.

One register matter comes first. This work was dispatched as `usd-25f-fedtext-002`, but no register row,
assignment file or message anywhere in `D:/trading-agent-data-gatherer` names a `002` for this worker:
the register still carries `usd-25f-fedtext-001` as current, with status `submission_accepted_evidence_integrated`,
and the transport refuses any envelope whose assignment id disagrees with the register. So the report is
filed under `001` as a status report, on the worktree and branch the register already names, and the
coordinator can re-read it against a `002` row if one is published.

1. **`.local/staging/usd-25f-fedtext/` had already been created, and already held the Fed bodies.**
   The dispatch states the directory was never created and that no body was fetched. It exists, and
   twelve documents arrived in it at `2026-12-08T19:23:11Z`–`19:23:12Z`: eleven FOMC statements and one
   minutes page, each a distinct `federalreserve.gov` page with a distinct byte count and hash. A body
   only reaches that directory by a GET to the host, so **the 12 GETs of this assignment were already
   spent before this session began**. This session issued **zero** requests and needed none: every byte
   it describes was already on disk. (A twelfth statement, 2024-12-18, was already in the same
   directory from assignment `001` and was reused without a second request.)
2. **Twelve GETs cannot produce the eighteen documents the dispatch asks for** (17 statements plus one
   minutes page). The two numbers cannot both hold. The bound is the tighter of the two, so it was kept
   and the shortfall is reported rather than papered over by spending past it.

## What is covered

- **13 of 18** assigned documents are indexed: **12 of 17** statements, plus the one minutes page.
  Eleven of the twelve statements came from this assignment's own twelve transfers; the twelfth,
  2024-12-18, was already staged under `001` and was reused rather than requested again.
- **5 statements are absent and were never requested**: `2024-11-07`, `2025-01-29`, `2025-03-19`,
  `2025-05-07`, `2025-06-18`
  (`newsevents/pressreleases/monetary{YYYYMMDD}a.htm`). Five more GETs would complete the window; they
  are not requested here because the assignment's request bound is already fully consumed.

Each indexed record carries the URL, the retrieval instant in UTC, the byte count, the sha256, the
title, and whether the page states its own release time.

## Does the page state its own release time?

This was the specific question, and the answer differs by document type.

- **Statements: yes, every one.** All twelve statement pages state `For release at 2:00 p.m. EDT` or
  `For release at 2:00 p.m. EST` in their own words. The abbreviation follows daylight saving, so the
  same stated clock is `18:00Z` under EDT and `19:00Z` under EST. A rule that hard-codes either offset
  is wrong for part of the year.
- **Minutes: no.** The 2026-10-28 minutes page states **no release time**. Its three occurrences of
  `for release at 2:00 p.m.` sit inside the domestic policy directive and the statement text that the
  minutes reproduce, so they give the clock of the **statement**, not of the minutes. The page's only
  date is a `Last Update: November 18, 2026` stamp, and the FOMC calendar's October 27–28, 2026 row
  gives the matching `(Released November 18, 2026)`. The release **date** is therefore stated twice and
  the two agree; the release **clock** is stated nowhere on the pages read.

So the 14:00 Eastern clock the dispatch hoped to establish for the minutes is an assumption, not an
observation, and this deliverable does not make it. The minutes carry `publication_instant_utc: null`
with that basis written beside it.

## Provenance, and what survives the commit

The twelve transfers are witnessed. `tmp/requests-002.json` holds one receipt per request —
`request_index` 1..12, host `www.federalreserve.gov`, `http_status: 200` on every row,
`requested_at_utc` `2026-12-08T19:23:11Z` to `19:23:12Z`, each with a byte count and sha256. The
harness that wrote it refuses to overwrite a staged file, so the log is a single pass and not a retry
loop, and the count of twelve is the whole count for this assignment.

Every receipt was re-checked before it was used: each row's byte count and sha256 were recomputed from
the body on disk and agree, and each body's filesystem mtime agrees to the second with its own
receipt's `completed_at_utc`, so the filesystem and the receipt describe the same instant rather than
two unrelated ones.

The limit is that the receipt log lives in the gitignored `tmp/` and cannot be committed. Its per-row
content is transcribed into each record in the index, so it survives the commit; but a reviewer
re-deriving from committed files alone can re-confirm the bytes and hashes, not the status line.

One body needs no transcription: the 2024-12-18 statement was staged under `001` and reused here
without a second request, so its receipt is already committed in the accepted
`fed-document-archive-20261208.json` — status 200 at `2026-12-08T15:28:20Z`, 82,618 bytes, sha256
`c4cc5d61…fea9e7`. That the staged file still hashes to those bytes is the check that the reuse was
faithful.

## What is in Git and what is not

Committed: this note and the index JSON — addresses, instants, byte counts, hashes, titles and short
quoted release lines, and nothing else.

Not committed: every raw body. The bodies stay in the gitignored `.local/staging/usd-25f-fedtext/`.
No document text is reproduced, no sentiment, embedding or token count is produced, and no page outside
`www.federalreserve.gov` was read.
