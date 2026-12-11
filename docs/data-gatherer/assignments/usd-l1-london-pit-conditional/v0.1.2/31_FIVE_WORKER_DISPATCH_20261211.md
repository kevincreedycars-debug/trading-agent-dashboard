# 31. Five workers, dispatched against what Astra's return leaves open (2026-12-11)

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`
**Authority:** this lane's own collection instruction — reuse captures before any new retrieval, keep the 521
sessions, and do not mark a factor ready from a returned document.
**Relayed return:** `evidence/astra-response-20261211.json`, sha256 `8df68259…`, imported as inert data at
`data/usd-layer1-inputs/astra-response-import-v1.json` (`RECORDED_NOT_APPLIED`).
**Boundary:** no purchase, no subscription, no provider enquiry, no new credential, no storage write, no workflow
change, no schedule. **Writing this note started no worker.** It publishes five assignments and records that the
ten earlier lanes are already integrated.

## 1. What changed since the 2026-12-08 dispatch

| | Then (note 18) | Now |
| --- | --- | --- |
| Worker lanes | 5 opened, 5 more opened by note 19 | all 10 are `submission_accepted_evidence_integrated` in `docs/orchestration/projects.json` |
| The question set | 13 open questions, 25 asks | Astra answered three asks (`F3-CLOCK`, `F10-IDENTITY`, `F22-RIGHTS`) and named twelve sources; nothing moved |
| Packaging | version 6 sealed one component (`us_2y_yield`) | version 7 seals all eight evidence bundles and states that it does not seal storage |
| What is left | "collect the nine inputs" | five narrow gaps, each with a blocker that is **not** a data request this lane can close alone |

Every lane below is therefore a **bounded evidence** lane, not a bulk collection lane. Each one returns files; none
of them imports, seals, purchases or renames anything.

## 2. Series ownership — no two lanes may touch the same series

| Series | Lane | Nobody else may |
| --- | --- | --- |
| the 35-session tail after 2026-10-12 (vix, front, real, spread, broad, qqq) | `tail` | re-derive or re-import an evidence bundle |
| consensus and first-print evidence (F7, F25) | `f7consensus` | fetch an actual-only series and call it a surprise |
| pre-cutoff schedule vintage (F23, F24) | `calendar-vintage` | reuse the forward-only 605-row capture as a vintage |
| QQQ official close and split history (F10) | `equity` | substitute NAS100, NQ futures or a broker quote |
| storage and derived-reuse terms (F1, F6, F22) | `rights` | send an enquiry, accept terms for the owner, or delete a capture |

## 3. The five assignments

### 3.1 `usd-25f-tail-001` — the 35 sessions after the frame's end

- **Factors:** F1, F2, F14, F18, F20 — the legs whose frame stops at `MACRO_WINDOW.end = 2026-10-12`.
- **Route:** the public CSVs already routed in `lib/layer1_backtesting/h1_acquire.js` — Cboe `VIX_History.csv`, the
  Treasury real-yield CSV, the H.10 weekly release pages, the Nasdaq quote table. No key, no account.
- **Task:** measure exactly which of the 35 sessions each source covers to 2026-11-30, and record the byte count and
  sha256 of every file read. **Do not rebuild the frame and do not import a bundle**: note 29 §3.2 records that a
  frame extension is a dataset-version change with the coordinator, and this lane may not make it.
- **Budget:** ≤ 6 GETs, all public, all cached to `backtester/tmp/h1-raw/` (gitignored).
- **Owns (2 files):** `acquisition/samples/tail-extension-coverage-20261211.json`,
  `acquisition/samples/tail-extension-provenance-20261211.json`.
- **Returns:** per input, the last covered session, the sessions still missing, and the reason each is missing.

### 3.2 `usd-25f-f7consensus-001` — consensus with an as-of time, and the first print

- **Factors:** F7, F25, and the F15 credit leg indirectly.
- **Route:** read-only audit of what is already in the checkout first — the `rapidapi-calendar-*` samples, the
  605-row dated capture, the FOMC statement archive. Only then bounded reads of the official release documents Astra
  named (BLS CPI archive, BEA news archive).
- **Task:** state, per release family (CPI, Employment Situation, advance GDP, Personal Income and Outlays, FOMC),
  whether a **pre-release consensus with a known-at timestamp** exists anywhere in hand, and whether the **first
  print** can be separated from a revision. A present-day response carrying a consensus number is not evidence of
  what was known before the release; say so where that is the case.
- **Budget:** ≤ 8 GETs; no purchase, no trial, no account. Astra's `financecalendar_optional` entry is $9.99/month
  and is explicitly `no_purchase`.
- **Owns (2 files):** `acquisition/samples/f7-consensus-evidence-20261211.json`,
  `acquisition/samples/f7-first-print-evidence-20261211.json`.
- **Returns:** one row per release family with `consensus_known_at` (present/absent) and `first_print_separable`.

### 3.3 `usd-25f-calendar-vintage-001` — the schedule as it was known at each cutoff

- **Factors:** F23, F24.
- **Route:** the official archived schedule pages Astra named — BLS archived schedules, the BLS CPI release archive,
  the BEA news archive, the Federal Reserve FOMC calendars. Public HTML, no key.
- **Task:** establish whether a *dated* schedule (announced before the event, archived since) can be reconstructed
  for 2024-12-02 → 2026-11-30. The capture in hand is forward-only (2026-12-08 → 2027-03-08), so it answers nothing
  inside the window and must not be relabelled as a vintage.
- **Budget:** ≤ 10 GETs, one per archived page, cached.
- **Owns (2 files):** `acquisition/samples/calendar-schedule-vintage-20261211.json`,
  `acquisition/samples/calendar-archive-index-20261211.json`.
- **Returns:** the earliest and latest reconstructable schedule date per publisher, and the exact gap.

### 3.4 `usd-25f-equity-001` — the QQQ close, kept apart from the index

- **Factors:** F10 only.
- **Route:** the Nasdaq quote route already registered as `S6b` in `h1_acquire.js` (`api.nasdaq.com` QQQ historical),
  read only to test availability; the official close history Astra named is a candidate reference, not a source.
- **Task:** answer two separate questions — (a) does a public route carry the **Invesco QQQ official close** with a
  split/distribution history as known at the cutoff; (b) is **Nasdaq-100** obtainable as a *separately registered*
  series. QQQ, NDX and NQ futures are not interchangeable, and Astra's answer forbids the substitution; a broker
  NAS100 quote is a third thing again.
- **Budget:** ≤ 4 GETs. Store nothing: the index lane has no recorded storage right.
- **Owns (2 files):** `acquisition/samples/f10-qqq-close-route-20261211.json`,
  `acquisition/samples/f10-ndx-identity-20261211.json`.
- **Returns:** for each of the three instruments, the route, the HTTP status, the columns, and whether the close is
  the issuer's official print or a venue quote.

### 3.5 `usd-25f-rights-001` — the terms that decide whether a series may be stored

- **Factors:** F1, F14 (Cboe), F6 (OANDA), F22 (ICE Data Indices via FRED).
- **Route:** the publishers' own terms pages, already named by Astra, plus this lane's record of what was agreed
  when each capture was taken.
- **Task:** quote, verbatim and with the page's own date, the clause that governs (a) private storage, (b) derived
  reuse in a private engine input, and (c) publication — for each of the three. Where no clause exists, say absent.
  For F22, draft the single permission request the owner would send; **do not send it**.
- **Budget:** ≤ 6 GETs to terms pages only; no enquiry, no account action, no deletion of any capture.
- **Owns (2 files):** `acquisition/samples/rights-quotes-20261211.json`,
  `acquisition/samples/ice-permission-request-draft-20261211.json`.
- **Returns:** per publisher, three clauses or three absences, and a one-page draft the owner may send unchanged.

## 4. What every lane returns, and what it may not

Each submission is one JSON file per owned path with: the route and URL, the HTTP status, the byte count and sha256
of every response, the exact rows read, and one sentence per claim. A lane that finds nothing returns
`{"status":"nothing_found","why":"…"}` — an empty answer recorded is worth more than a filled one invented.

No lane may: import a bundle, seal a dataset version, write a storage row, change a source word or a register
status, approve a substitution, send an enquiry, or claim a factor ready.

## 5. How a return is integrated

1. The submission is filed through `node scripts/coordination.js submit --file <json>` from the canonical root; the
   reply is hash-bound, so a report cannot be replaced by a resubmission of the same id.
2. This lane reads it, checks the hashes it claims against the bytes in the tree, and records acceptance in the next
   data-gatherer note — not in the register.
3. Accepted evidence becomes an input to the **next** frame rebuild, which stays a coordinator change.
4. `docs/orchestration/projects.json` moves a lane's status only on a filed submission or a recorded reply, never
   because this note was written.

## 6. Not dispatched, and why

- **The storage-side seal.** It is not a worker task: the builder `scripts/seal_dataset_version.js` is absent from
  this checkout and no storage read is available to this lane (see `datasets/h1.v7.seal.json#storage`).
- **The n8n Cloud import.** It needs a credential or a UI action, neither of which a collection lane may take.
- **The executable selection and the F10 / F22 decisions.** They are the coordinator's and the owner's, and a worker
  that "resolved" them would be answering a question it does not own.


