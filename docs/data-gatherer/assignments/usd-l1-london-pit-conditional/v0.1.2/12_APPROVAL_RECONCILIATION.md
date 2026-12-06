# Approval reconciliation — D1–D11, and the four factors with no question — 2026-12-06

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Model:** `usd-layer1-challenger-v1`
**Window:** 2024-12-01..2026-11-30, 521 session starts, first eligible 2024-12-02
**Why this file exists:** the inventory prints `owner_decision: null` for every decision and
`authorised_collections: 0`. Both were accurate about *the reviewed configuration* and both were being read as
"nothing has ever been authorised". One thing has: the DGS2 collection was authorised on 2026-12-05 and was
carried out. This file separates the two statements instead of letting a null speak for both.

**Boundary:** nothing here grants anything. It reconciles what was recorded against what was done, and it does not
edit the requirements register, the decision sheet or the gate flags.

---

## 1. The two kinds of record, kept apart

| Record | Where it lives | What it can say | What it cannot say |
|---|---|---|---|
| **Reviewed configuration** | `assignment.config.json#gate`, `09_COLLECTION_EXPANSION_DECISIONS.md`, the inventory's decision table | what the 2026-12-01 review withheld | what the owner decided later |
| **Owner instruction** | `DGS2_FULL_WINDOW_COLLECTION_20261206.md` §2 and the collection's own run record | what was authorised on 2026-12-05, for which component, with what limits | source approval, or anything about another series |

**A defect this reconciliation found.** The collection record cites
`data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json` as its authority. That path is **not in the
committed tree**: `git ls-files data/usd-layer1-inputs` returns nothing, and the only copy on this machine is
`tmp/_main_gatherer-collection-authorisation-v1.json`, which `.gitignore:19` excludes. The instruction is
therefore **recorded here as relayed, not ratified**, and the inventory now names the gap instead of treating an
uncommitted file as authority. Committing that record is the owning lane's act, not this one's.

---

## 2. D1–D11, reconciled

`Effective` is what a reader should now conclude. It is not a new decision.

| Id | Recommendation in the decision sheet | Gate flags in the reviewed configuration | Recorded authorisation | Effective status | What it authorises today | What still blocks it |
|---|---|---|---|---|---|---|
| **D1** | approve now — DGS2 component, full 521-session window | all false | **yes**, owner instruction 2026-12-05 (`OWNER_INSTRUCTION`), for the DGS2 component, deployment + network collection + version-4 storage, existing access only | **AUTHORISED AND DONE** — run `23402d5c-…`, 521 packages, sealed as `front-v4` | nothing further: the window is collected | quality limits only: `clock_verified` false, 4 sessions lack 6 operands (§5), and no source approval |
| **D2** | authorise the written ICE enquiry only | false | none | **NOT AUTHORISED** | nothing | no ICE entitlement, no cash-index stamp, no enquiry sent |
| **D3** | authorise the question; park the factor if the answer is no | false | none | **NOT AUTHORISED** | nothing | RapidAPI host `NOT_ENTITLED` (403 today), Trading Economics unproven and no account |
| **D4** | authorise the dated-capture schedule | false | none | **NOT AUTHORISED** | nothing | no capture schedule approved; the capture method is free but unstarted |
| **D5** | approve D5 with D1 — remaining FRED series, storage-only | false | none | **NOT AUTHORISED** | nothing beyond DGS2 | the instruction covered DGS2 only; it does not extend to `DFII10`, `DTWEXBGS`, `BAMLH0A0HYM2`, `VIXCLS`, `DTB3` |
| **D6** | confirm Bundesbank `ZAR` as the German leg | false | none | **NOT AUTHORISED (model choice)** | nothing | convention decision; the series itself is public and reachable |
| **D7** | defer until the model names the gold instrument | false | none | **NOT AUTHORISED (deferred)** | nothing | instrument choice + IBA licence or a declared CME alternative |
| **D8** | keep QQQ absent this cycle | false | none | **NOT AUTHORISED (deferred)** | nothing | official fund export and rights; Alpha Vantage is an alternative, not the record |
| **D9** | defer the FOMC text rule | false | none | **NOT AUTHORISED (deferred)** | nothing | comparator and extractor version do not exist |
| **D10** | drop the positioning source for this cycle | false | none | **NOT AUTHORISED (dropped)** | nothing | — |
| **D11** | include VIX in D5 | false | none | **NOT AUTHORISED** | nothing | rides on D5 |

**Two sentences that had to be corrected, not softened.**

1. The inventory's authorisation statement ended "…so the authorised gap list is empty and **no retrieval was run
   against it**". The second clause became false at 2026-12-06T15:50Z. It now says that no *gap* is authorised,
   names the one recorded instruction and what it covered, and states that 11 gaps remain uncollected.
2. `build_data_gatherer_status_export.js` carried `blocked: "collection beyond the six packaged sessions is not
   authorised: decision D1 … is open"`. D1 is neither open nor unanswered; the status now says that one component
   of nine is packaged and that the other sources remain unauthorised.

**What did not change, deliberately.** `owner_decision` stays `null` for all eleven and
`authorises_collection` stays `false`. Filling in D1 there would have rewritten the 2026-12-01 review and would
have advertised an authorisation to the eleven gaps it does not cover. The recorded instruction lives in its own
block (`recorded_authorisations`), with its citation and its limits, and the matrix prints both side by side.

---

## 3. The four factors with no numbered question

`F9`, `F14`, `F17` and `F20` are not unanswered — they are **unasked**. The register holds fifteen questions
(`Q-01`…`Q-15`) and none covers these four chains, while every other factor's chain is tied to at least one. Two
consequences follow, and they differ: the review package says "no question in the register", and the inventory
cannot mark the chain as waiting on an answer, because there is no question to wait on.

Each of the four does carry a **requirement statement**, and three are `FIXED`, so the register is not silent
about what the factor is — only about what remains to be decided. The four statements, read against the evidence:

| Factor | Register status and what it already says | What the evidence establishes | Is a question genuinely needed? |
|---|---|---|---|
| `F14` VIX level and change at the cutoff | **FIXED.** "adds no independent raw series: it is a level and change transform over the same VIX lineage as F1. A close-to-cutoff measure requires a genuinely obtainable observation at both times." | VIX is an end-of-day close (Cboe, redistributed by FRED). No reachable source prints an intraday VIX, so "at both times" can only mean two closes. | **Yes, one definition question.** The statement asks for an observation "at the cutoff" and nothing reachable prints one. |
| `F20` Real yield delta (10Y and 5Y) | **CONDITIONAL.** "A 5Y real yield and real-curve shape are the only possible additions to F4; the same 10Y real series duplicates F4 and must not be counted twice." | `DFII5` exists on FRED under the same H.15 release as `DFII10`; both are reachable on the existing account. | **Yes, one scope question.** "Only possible additions" does not say whether both legs are required, and the double-count rule needs an owner. |
| `F9` Dollar smile regime | **FIXED.** "has no independent raw series. It may use registered interactions among retained VIX, policy, relative-growth or funding coordinates; no separate historical smile weight or vote exists." | VIX and policy/rates coordinates are reachable; **relative-growth and funding coordinates are not in the source plan** (`Q-04` covers sources, not this transform). | **Yes, one scope question.** Which interactions, and what happens when a coordinate is absent. |
| `F17` Data-quality gate | **FIXED.** "A per-source timing, identity and completeness ledger plus declared model criticality is required. It is categorical integrity metadata with no directional weight." | The four session fields and the missing-policy enum are implemented and enforced by `lib/data_gatherer_first_slice/session_package.js` on every stored package. | **Almost none.** One residual question: criticality is "declared" by whom, and what the gate records before it is declared. |

### 3.1 Proposed clarifications — **PROPOSED, not adopted**

These are written as questions *for Astra or the owner*. They are **not** in `requirements.register.json`, they
do not change a requirement status, and the review package and inventory continue to report the four chains as
having no registered question. They exist so the ambiguity is visible with a recommendation attached, rather than
being resolved silently by whoever writes the code first.

| # | For | Proposed question | Recommendation |
|---|---|---|---|
| **P-1** | `F14` | Is the VIX "change at the cutoff" the difference between the last **completed close** before 05:00 London and the close `K` business days earlier — with no intraday VIX value assumed — or is some other pair of instants intended? | **Adopt the close-to-close definition** and declare `K` with the F1 lookback. The decision sheet already says "close basis only; no intraday VIX assumption", so this states that sentence as a definition instead of inventing one. |
| **P-2** | `F20` | Is `F20` the pair (`DFII5` delta, `DFII10` delta) with the 10Y leg shared with `F4` and counted once, or is it a curve-shape term computed from the two legs? | **Record both deltas and mark the 10Y leg `shared_with: CH-F4`.** That satisfies "must not be counted twice" without deciding the model's weight. If the model only ever reads the 10Y leg, `F20` collapses into `F4` and should not be scored as a separate sensor. |
| **P-3** | `F9` | Which registered interactions constitute the smile — the retained VIX, US 2Y/policy and broad-dollar coordinates only, or must foreign relative-growth and funding coordinates also exist? | **Scope `F9` to VIX + `DGS2` + `DTWEXBGS` for this cycle**, and emit `regime: UNKNOWN` when any retained coordinate is absent. That is an abstention, not a proxy, and it keeps the factor from acquiring a source nobody approved. |
| **P-4** | `F17` | Who declares per-source criticality, and what should the gate record before it is declared? | **The gatherer records `criticality: UNDECLARED`** and never infers it; the gate may not abstain *because* of criticality until the model config declares it. |

**Why a proposal and not an edit.** Writing these into the register would repeat the defect the H1-era inventory
was corrected for: letting the code that reads a requirement decide what the requirement says. `Q-01`…`Q-15` are
Astra's or the owner's to extend, and an extension that arrives from the implementing lane is not a clarification.

---

## 4. What this reconciliation changes

| Artefact | Before | Now |
|---|---|---|
| `inventory/usd-25f-central-inventory.json` | `authorisation.statement` ended "no retrieval was run against it" | states that no *gap* is authorised, names D1's recorded instruction and its coverage, and keeps `owner_decision: null` |
| `10_CENTRAL_INVENTORY_MATRIX.md` §1 | "Authorised collections: 0" only | adds "Recorded owner instructions: D1 (2026-12-05, OWNER_INSTRUCTION)" |
| `10_CENTRAL_INVENTORY_MATRIX.md` §8 | eleven "not recorded" rows | the same rows, a paragraph explaining that "not recorded" is about the configuration, and a table of the recorded instruction with its uncommitted citation |
| `automation/n8n/data-gatherer-dgs2-status-export.v1.json` | `blocked` said D1 "is open" | says one component of nine is packaged and the remaining sources are unauthorised |
| `scripts/build_data_gatherer_status_export.js` | pinned to `datasets/front.v3.seal.json` and the six-session window | reads the version storage holds, then that version's seal and its scope |
| This file | — | the reconciliation, the four-factor review and four **proposed** clarifications |

## 5. What this does not do

- It does not approve a source, and it does not move the source plan off
  `PROPOSED_PENDING_SAMPLE_VERIFICATION`.
- It does not ratify the authorisation file: that record is absent from the committed tree and is named as
  absent, not copied in.
- It does not extend D1 to `DFII10`, `DTWEXBGS`, `BAMLH0A0HYM2`, `VIXCLS` or `DTB3`. D5 is still unauthorised,
  and what was collected is one series.
- It does not add, remove or reword a requirement or a question in the register.
- It does not resolve `P-1`…`P-4`. Until Astra or the owner answers, the four chains stay "no registered
  question", and the proposals stay proposals.


