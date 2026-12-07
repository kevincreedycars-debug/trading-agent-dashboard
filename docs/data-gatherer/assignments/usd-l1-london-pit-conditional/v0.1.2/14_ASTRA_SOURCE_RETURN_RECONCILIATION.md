# Astra source return — reconciliation — 2026-12-07

**Assignment:** `usd-l1-london-pit-conditional` v0.1.2 · **Model:** `usd-layer1-challenger-v1`
**Window:** 2024-12-01..2026-11-30, 521 session starts, first eligible 2024-12-02
**Why this file exists:** a source review arrived, and a source review is the easiest thing in this package to
misread as an approval. It names publishers, series and tests; it grants nothing. This file records what was
received, what it changed, what it corrected and what it leaves open — so that the amber now painted on the
checklist is read as "someone is looking", not as "this factor has a source".

**Boundary:** nothing here approves a source, authorises a collection, spends a credit, accepts a licence,
reseals a dataset or moves a gate flag. The requirements register, `assignment.config.json#gate` and every
`owner_decision` are unchanged. The register this file reconciles is
`inventory/usd-25f-source-research-20261207.json`, and its header state is `NOT_APPROVED`.

---

## 1. What arrived, and how it was recorded before anyone read it

| Item | Value |
|---|---|
| Return | `acquisition/astra/USD_25_FACTOR_SOURCE_RETURN_20261207.md` |
| SHA256 | `45b58fdcfa007996cb222529e4994c84f4dd67a2b3110eca2e605b2d55e752cd` |
| Size | 47,357 bytes, 349 lines |
| Received via | owner manual return, copied from the local Downloads folder with no character changed (`Copy-Item`, no edits, no reformatting, no re-encoding) |
| Manifest | `acquisition/astra/return-manifest-20261207.json` — path, origin, digest, size, line count, copy method and how to recheck |
| Status as the return writes it | "source recommendations for sample verification, not collection approval" |
| Status as this package records it | `SOURCE_RECOMMENDATIONS_NOT_COLLECTION_APPROVAL` |

The manifest was written **before** the content was interpreted, and it carries a `not_claimed` list: that the
return is correct on every point (twelve of its statements are corrected or qualified, §3), that any route in it
is approved, licensed or tested, and that its coverage counts were independently remeasured — the return
disclaims that itself, and this package has not remeasured them either.

Recheck the copy with:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/astra/USD_25_FACTOR_SOURCE_RETURN_20261207.md
```

---

## 2. The register, and the rules it was built under

`inventory/usd-25f-source-research-20261207.json` (schema `usd-25f-source-research-v1`, sha256
`9bacd2812751bc2c8465f8e2b74bcc2523c41c220f03fbcc572792ff196c4439`) is evidence, not permission. It holds:

- **13 routes** (S1–S13) — publisher, series or instrument, access stage, whether it spends credits, whether it
  needs owner permission, what evidence exists today, the blocking action, the checklist rows it answers;
- **25 factor rows** (F1–F25) — the chain each route serves, the stage, the blocking action, the next-step owner,
  and whether a model clock is open;
- **7 open model clocks**, **12 corrections** (C1–C12), **5 owner decisions** (Q1–Q5), a **permissions** block and
  a **four-part answer**.

Five rules were applied to every row, and they are what keep the register from becoming a wish list:

1. **A stage is not a permission.** `checking_access` says a route exists and names the check; it does not say
   the check passed. `source_candidate_found` says a publisher and a series are identified; it does not say the
   series fits the requirement.
2. **A stage is not a licence.** No route is marked licensed, and the register carries no licence acceptance.
3. **A stage is not a collected row.** No series was retrieved for this review, no stored row was relabelled and
   no dataset was resealed. The one collected component in the package predates this return by a day.
4. **`confirmed` is reserved.** It means every variable the factor declares is collected and verified for the
   requested window. No factor reaches it, so nothing in this register is green on collection grounds.
5. **A model clock is not resolved by a source review.** Seven questions are model definitions, not access
   questions; all seven stay `open`.

**Route count, re-counted from the return's own thirteen routes** (an earlier draft of this reconciliation carried
a different split; it was arithmetic, not evidence, and it is corrected here):

| Stage | Routes | Which |
|---|---|---|
| `partial` | 3 | S4 Cboe VIX close, S5 Bundesbank two-year derived yield, S12 Federal Reserve text archive |
| `checking_access` | 6 | S1 existing FRED/ALFRED, S6 OANDA gold and Alpha Vantage QQQ, S7 official ICE DXY cash, S8 NY Fed ACM, S9 ICE BofA OAS, S10 BLS/BEA actuals |
| `source_candidate_found` | 4 | S2 Federal Reserve and Treasury direct, S3 three-month bill convention, S11 consensus archive and calendars, S13 CFTC Commitments of Traders |

**Factor stages:** 15 `partial`, 7 `checking_access`, 2 `source_candidate_found`, 1 `collecting` (F2, whose DGS2
component is the collected one). Sum: 25. One of the 25 rows names no external route at all: F17, the data-quality
gate for abstention, is defined by this package's own four required session fields rather than by a publisher. It
carries `internal_source: true`, cites no route, and stays amber through its open clock `K-ABSTENTION-FIELDS`
rather than through a source. The builder allows a factor to name no route only when it carries that flag, and
still demands a blocking action and a next-step owner from it; F17 is the only row that uses the flag.

---

## 3. Corrections C1–C12 — where the return was right, and where it was not

Each correction is accepted as written in the register, with its disposition and its effect on this package
recorded beside it. None of them changes a gate flag.

| Id | Item | The correction | Effect on this package |
|---|---|---|---|
| **C1** | H.15 real yields | H.15 carries inflation-indexed constant-maturity yields, so "H.15 has no real-yield column" is wrong; originating publisher, release publisher and distributor are three separate fields | The P1 real-yield row in `05_SOURCE_ACCESS_CHECKLIST.md` is rewritten and a dated C1 note added; the real-yield rows stay `partial` |
| **C2** | Three-month bill | A discount-basis bill rate is not an investment-basis yield and not a constant-maturity three-month yield | No series renamed or converted; the convention becomes clock `K-3M-CONVENTION` |
| **C3** | Gold | The requirement allows a declared XAU/USD stream or a declared contract or auction; a broker contract is not automatically bullion | The existing paid access (S6) is the first route to test; the stored gold series stays a substitute |
| **C4** | QQQ | The requirement asks for a verified ETF payload with a frozen return convention, not specifically fund NAV; market close and NAV differ | The stored equity rows keep their identity mismatch (F10) |
| **C5** | Alpha Vantage | A compact hundred-row sample does not prove the provider holds only a hundred rows; raw and adjusted endpoints differ | Nothing is concluded about history depth; the account test is the evidence |
| **C6** | OANDA probe | An account-list response proves the route works, not that XAU/USD history or any synthetic dollar symbol exists | The probe stays connectivity evidence only |
| **C7** | Credit history | The published credit series describes a rolling window, not a fixed start date | No start date is asserted; the oldest observation must be measured |
| **C8** | Official dollar clock | The cash-index methodology governs the target, not the futures settlement specification; Friday-to-Saturday stays a genuine closed-market problem | Such a session keeps an unavailable label; no substitution |
| **C9** | Historical calendars | "No complete archive exists" is not established; "no complete archive has been verified" is | Calendar rows stay staged and unusable without a known-from time |
| **C10** | FRED rights | Public-domain observations and permission to use a distribution API are different questions; private storage is not automatically cleared | Conclusion kept, reasoning corrected — §5 |
| **C11** | Denominators | The inherited nine-input denominator must not appear in this model's status; the scope is 25 chains and 62 requirements | This file and the handoff say "one of 25 chains, one of 62 requirements" |
| **C12** | Requirement population | 25 chains and 62 requirements, 37 of them cross-cutting, against the supplied requirements hash | Recorded as the research scope; the requirements register is unchanged |

Two corrections reach outside the register. C1 edits the real-yield row of `05_SOURCE_ACCESS_CHECKLIST.md` and
adds a dated note beside it; C11 is applied in the current handoff and in this file, which say "one of 25 chains,
one of 62 requirements" and never a nine-input denominator. The superseded real-yield sentence still stands in
`04_RESOLUTION_LOG.md` (A-03) and in the 2026-12-06 assignment as what was proposed then, because rewriting a
resolution log would destroy the record of the error; the checklist now carries the correction and a pointer to
the register.

---

## 4. What changed in the package because of this return — and what did not

**Changed.** The central inventory builder (`scripts/build_usd_25f_central_inventory.js`) now reads the register,
validates it strictly and publishes it as a checklist feed:

- every one of the 25 factor rows in `inventory/usd-25f-central-inventory.json` carries `research_stage`,
  `source_route_ids`, `blocking_action`, `next_step_owner`, `research_rag`, `model_decision_open` and a
  `rag_reason`, all quoted from the register;
- `collection_progress` moves to schema `usd-25f-collection-progress-v2` and gains a `source_research` block:
  register path and state, route stages, factor stages, the seven open clocks, the twelve corrections, the FRED
  permission state and the note that this is not a permission;
- the register's own sha256 is recorded in the inventory's `inputs`, so a later edit to the research cannot pass
  unnoticed;
- `10_CENTRAL_INVENTORY_MATRIX.md` gains section 3a, the checklist feed in prose;
- the builder now refuses a register that is approved, that describes a different assignment or version, that
  misses or adds a chain, that invents a stage, that leaves a factor without a blocking action, that cites an
  unknown route, or that closes a model clock.

**Painted today:** 25 amber, 0 red, 0 ready. Eighteen of the 25 are amber because a component is collected
(the four requirements that name DGS2, and the factors that share their chains); the other seven are amber
because a route is under research. `rag_reason` distinguishes the two, so a grey-looking "everything is amber"
dashboard can still be read correctly. Amber is not readiness, and it is not permission.

**Unchanged, deliberately.** No gate flag, no `owner_decision`, no `authorises_collection`, no requirements
register row, no assignment configuration value, no model version, no stored row, no seal and no readiness claim.
`checklist` still prints `0 ready`, and the inventory's own not-ready claims now include the sentence that a
source review makes a factor collectable, never ready.

---

## 5. The FRED question — partly resolved, and deliberately not closed

The return asserted that the FRED terms forbid storage and name artificial intelligence. Two published pages were
read on 2026-12-07T10:35Z — the API terms of use and the FRED legal page — and the assertion is **not reproduced**
by them. The recorded state is `PARTLY_RESOLVED_COMMERCIAL_USE_NOT_ESTABLISHED`:

**Established by the pages as read.**

- No clause of the API terms forbids storing retrieved observations, and no clause names artificial intelligence,
  machine learning or model training.
- The API terms do license developing and distributing applications that interoperate with the API, and they
  require the St. Louis Fed notice prominently on the application: "This product uses the FRED® API but is not
  endorsed or certified by the Federal Reserve Bank of St. Louis."
- The legal-page FAQ scopes free use to personal, non-commercial use with attribution, and expressly forbids
  "data mining, scraping or extraction of FRED data".
- Series carrying a copyright notice are owned by third parties; the Bank states it cannot grant permission to use
  them beyond personal use, and that hosting them on FRED is not permission.

**Not established.**

- That repeated, systematic extraction of many series into a private database, as input to a traded product, is
  permitted. The FAQ's non-commercial limitation and its no-extraction sentence cut against it, and the API terms
  do not clear it.
- That any copyright-noted series — a credit-spread mirror, for instance — may be stored and derived from without
  the owner's permission.
- That the existing DGS2 dataset is unlawful. Nothing in this reading withdraws evidence or invalidates a
  completed collection, and the return says the same.

**Consequences applied.** No new FRED or ALFRED acquisition is authorised by this record; any future FRED-sourced
surface must carry the notice and per-series attribution with a recorded copyright flag; the direct Federal
Reserve and Treasury routes (S2) are pursued as primary publishers rather than as a way around the terms; and a
written position from the Bank is an owner action, not a gatherer one.

**What would settle it:** a written answer from the Bank covering methodical API retrieval into a private database
and its use in a product; written permission from each third-party owner for any copyright-noted series retained;
or a decision to source each series from its primary publisher, which removes FRED from that chain.

This is a reading of two published pages with quotations, recorded so the owner can decide. It is not legal advice
and it is not a permission. The full clause set and both lists live in `permissions.fred_api` of the register.

---

## 6. The four-part answer the owner asked for

| Question | Answer |
|---|---|
| **What is confirmed?** | Nothing. No route in this record is approved, licensed or sampled end to end, and the return describes itself as recommendations for sample verification. |
| **What is being collected?** | Only DGS2, sealed as version 6 with 521 of 521 sessions, and it is not re-collected for this report. Research — not collection — is under way on thirteen routes: three `partial`, six `checking_access`, four `source_candidate_found`. |
| **What is ready for engine testing?** | Nothing new. No factor becomes ready because a route was named, and the retained engine inputs are unchanged. The engine still has the one DGS2 component it had before this return. |
| **What does the owner need to decide?** | Q1–Q5, below. |

| Id | Decision | Default if unanswered |
|---|---|---|
| **Q1** | Approve or decline a written FRED position on methodical extraction into private storage for a trading product | No new FRED or ALFRED acquisition; the D5 FRED series plan stays unauthorised beyond DGS2 |
| **Q2** | Confirm that testing XAU/USD history on the existing OANDA plan and QQQ history on the existing Alpha Vantage plan is inside those plans and authorised | No test is run; S6 stays `checking_access` and gold and QQQ stay uncollected |
| **Q3** | Approve or decline a licensed consensus archive, or redefine F7 as scheduled actuals only | No purchase, no trial, no archive; F7 stays uncollected |
| **Q4** | Authorise or decline a provider enquiry to ICE on official cash history, precision, corrections and storage rights | No enquiry is sent; the DXY target stays unverified and F11–F13 stay uncollected |
| **Q5** | Settle the seven model clocks: VIX lookback, three-month convention, ACM role, smile membership, dollar session boundary, event-distance definition, abstention fields | All seven stay `open`; no factor can be specified, collected or graded around them |

Q2 spends no new money and Q4 spends nothing but a message; both still wait for the owner, because "the account
exists" has never been the same statement as "this pull is inside the plan".

---

## 7. Left open on purpose

| Open item | State | Who closes it |
|---|---|---|
| Version-6 DGS2 identity evidence | the seal is reproduced: `npm run verify:dataset-identity` returns `SEALED_IDENTITY_REPRODUCED` over 521 of 521 sessions with digest `a0ec8618…`, and `npm run check:data-gatherer-dgs2-status` reports the same identity against 521 stored sessions (both re-run 2026-12-07). What this return does not touch is the provider-side identity — which FRED series, at which release clock, is the one the requirement means — which stays open in S1 | gatherer, then a note here |
| FRED written position | `PARTLY_RESOLVED_COMMERCIAL_USE_NOT_ESTABLISHED`, reading recorded, no permission | owner (Q1) |
| OANDA and Alpha Vantage historical test | `EXISTING_PAID_ACCESS_TO_TEST`, nothing run | owner (Q2) |
| Consensus archive versus actuals-only for F7 | `PURCHASE_DECISION`, no trial, no account | owner (Q3) |
| ICE official cash enquiry and entitlement | `NO_ENTITLEMENT_KNOWN`, enquiry unsent | owner (Q4) |
| Seven model clocks | all `open` | model lead (Q5) |
| Checklist rows awaiting a sample or a decision | unchanged by this return | owner, per row in `05_SOURCE_ACCESS_CHECKLIST.md` |

The register's own `not_done` list states the same negatives: no provider contacted, no subscription bought, no
trial started, no API credit spent, no new series collected, no stored row relabelled, no change to the
requirements register, assignment configuration, gate flags or any owner decision, no dataset resealed and no
readiness claimed.

---

## 8. How to check this file

```powershell
npm run check:usd-25f-inventory        # rebuilds and refuses drift; prints the checklist line above
npm run test:usd-l1-platform           # includes tests/usd_25f_central_inventory.test.js and the Astra package
npm run check:usd-25f-astra            # the Astra-facing package still refuses to promote a candidate
```

The inventory test asserts, among other negatives, that the register is `NOT_APPROVED`, that its route and factor
stages are quoted not invented, that every open clock is still open, that no factor is green, that amber is
explained by `rag_reason`, and that a factor with no route may only be the internal one.

**What a reader should conclude.** A source review arrived; it was copied intact, hashed, registered as
`NOT_APPROVED`, corrected in twelve places, wired into the checklist so the work in progress is visible as amber,
and read against the FRED terms without settling them. No source was approved, no series was collected, no gate
flag moved and nothing became ready.
