# Collection expansion decisions — v0.1.2

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.2
**Date:** 2026-12-03 (Europe/London) · **Gate:** `ASTRA_CONFIRMED`; next gate `SOURCES_RESOLVED`
**Source plan:** `PROPOSED_PENDING_SAMPLE_VERIFICATION` — this is a proposal, not source approval.

**Boundary:** nothing was purchased, subscribed, trialled or enquired about. No message was sent to a
provider. This sheet decides sequencing, not spending.

**Coverage wording used throughout:** *DGS2: six sessions packaged out of 521 requested.* That is one
component's packaging progress. Complete-model coverage is **0 of 521 sessions ready**: the book declares
nine H1 inputs and six-observation lookbacks, and one component over six sessions satisfies neither.

## 0. DGS2 — a separate decision, and the only one that can move now

| | |
|---|---|
| **Data required** | FRED `DGS2`, H.15 release 18: the daily 2-year constant-maturity par yield, each observation with its release instant and its ALFRED first-vintage identity, for 2024-12-02 to 2026-11-30 (521 session starts, 20-business-day warm-up retained). |
| **Recommended provider** | Federal Reserve Bank of St. Louis — FRED for the value, ALFRED for the vintage (`series/observations`, `output_type=4`). No paid route is needed. |
| **What is already proved** | Eight authenticated attempts reached the workflow; six session packages were written and read back out of storage with their digests reproduced; dataset version 3 exists; the engine's input loader selects it and reads all six with their package ids. Nothing about this is waiting on any other source. |
| **Unresolved rights** | Personal, non-commercial FRED/ALFRED terms. Internal research use is covered by the existing account; **storage is in place, public redistribution of the raw series is not established**. Each package already records `is_complete_dataset: false`. |
| **Decision needed (D1)** | Approve the DGS2 component to collect the full 521-session window, independent of every other source, with raw values held as engine input evidence and not republished. The window is the 521 session starts of 2024-12-02 to 2026-11-30 **plus** the preceding observations each session needs for its declared lookback: a six-observation lookback requires at least six observations released before the 05:00 London cutoff of the first session, so warm-up is collected from before 2024-12-02. **Warm-up observations are operands, never scored sessions**: they are retained, they are not counted in the 521, and they do not appear as sessions in any dataset version. |
| **Recommendation** | **Approve D1 now.** The correction that rode with the earlier draft is now closed from stored evidence, not restated: dataset version 3 has held exactly one stored package set (six packages, sealed as `manifest_sha256 c5fa3588…`), and the second set of ids that the published status carried was built by execution `7537`, which inserted nothing and skipped six, so those ids were never stored. Nothing renumbered, nothing overwritten: version 3 is sealed and re-exporting it reproduces the same identity, and a changed package set would need version 4. |

D1 is deliberately not coupled to anything below: no other source decision can improve it, and waiting for
ICE or consensus would stop a component that is already approved to prepare and already proved end to end.

## 1. Every other source, one row each

| Source and the factors it feeds | Exact data required · recommended provider | What access and sample verification already prove | Unresolved private-research / storage / redistribution rights | Decision needed, with recommendation |
|---|---|---|---|---|
| **Official cash DXY** — the target label (F5, F11, F12, F13, F15, F16) | ICE Data Indices U.S. Dollar Index cash index, catalogue record `NYICDX`: identity, methodology version, 05:00 London stamp convention, correction record, 10-session sample. No substitute (`DX` futures, broker `DXY.cash` and `DTWEXBGS` are different instruments). | The publisher, the catalogue row and the `DX` 14:59–15:00 ET settlement are documented. **No 05:00 London cash stamp has been found**, and no entitlement exists. | Retrieval, storage and any republication all require ICE written terms. **ACCESS/COST UNCONFIRMED** — no public price, no enquiry sent. | **D2:** authorise a written ICE enquiry for terms and a sample, or move the label to a documented alternative (a separate target decision). **Recommend: authorise the enquiry only** — nothing can be bought from it, and the alternative would change the target. |
| **Pre-release consensus** — F7, F25, EV-05 | Point-in-time consensus per release with an as-of timestamp distinct from the revised value: 3 releases across 2 families near each end of the window. Recommended provider: Trading Economics, or another archived consensus. | Trading Economics documents `Forecast`/`TEForecast`/`Actual`/`Previous`/`Revised`/`LastUpdate` but exposes **no `forecast_as_of` field**, and the historical consensus endpoint returned **HTTP 403**. No sample inside the window. | Subscription contract and storage/publication terms are not published. | **D3:** authorise one written question to Trading Economics — is `Forecast` the pre-release value, and is a historical as-of extract purchasable — or park consensus as absent. **Recommend: authorise the question; park the factor if the answer is no.** |
| **Official event calendar vintages** — F23, F24, EV-01, EV-03 | Dated captures of the official release schedules (BLS, BEA, Census, ISM, Federal Reserve, ECB) plus every reschedule and actual release time for the window. Recommended provider: the agencies themselves. | Public pages and dated captures exist for sampled events (BEA 2023-12-05, FOMC 2024-01-02), and the 2013 BLS reschedule proves the method. **No complete 2024–2026 vintage archive.** | Public government data with attribution; vendor archives are under contract. | **D4:** authorise a dated-capture schedule across the six calendars, or accept a partial calendar. **Recommend: authorise the capture schedule** — it needs no purchase. |
| **US front-end level, real yields, policy rate, credit spread** — F2 (shared), F4, F6, F14 | `DGS2`, `DGS10`, `DFII10`, `DTWEXBGS`, `BAMLH0A0HYM2`, `EFFR`/`SOFR` with release instants. Recommended provider: FRED, with ALFRED for vintages. | Access exists; `BAMLH0A0HYM2` starts 2023-12-01, which covers the window plus warm-up. `DGS2` is the one component already packaged. | Same FRED/ALFRED third-party terms as DGS2; the ICE BofA series is **not** redistributable without ICE terms even though FRED serves it. | **D5:** extend D1's approval to the remaining FRED series on the same storage-not-republication basis. **Recommend: approve D5 with D1**, and treat `BAMLH0A0HYM2` as storage-only. |
| **German 2-year leg** — F3, `rates.relative-front-end-delta` | Bundesbank `ZAR` 2.0-year derived yield (annual coupon) to pair with US `DGS2`. `ZST` is zero-coupon and has no automatic US partner. | The exact series and the ~1 bp difference between `ZAR` and `ZST` are documented; no sample stored. | Public Bundesbank data with attribution; no redistribution question identified. | **D6:** confirm `ZAR` rather than `ZST` as the pairing. **Recommend: confirm `ZAR`** — a model-definition choice, not a purchase. |
| **Gold** — F6 | LBMA Gold Price (administered by IBA) at the London session, or CME futures as a **separately specified** instrument. | The IBA licence requirement is identified; CME contract, roll and stamp would be a different instrument. | IBA licence required for the primary route; futures data under exchange terms. | **D7:** choose the spot benchmark or futures. **Recommend: defer until the model names which one it reads.** |
| **QQQ / NASDAQ** — F10 | Official fund daily NAV and market price. Recommended provider: the fund's own data. | Route identified; historical export and rights open. | Not established. | **D8:** authorise the export request or keep the factor absent. **Recommend: keep absent this cycle.** |
| **FOMC text** — F8 | Versioned official statements, projections, minutes and speeches with release timestamps. Recommended provider: the Federal Reserve. | The `D-07` archive is staged and frozen 2026-11-14 with its lexicographer; not wired. | Federal Reserve public data with attribution. | **D9:** fix the comparator and extractor version. **Recommend: defer** — the route is free but the model rule does not exist yet. |
| **Positioning / safe-haven flow** — F15, F16 | No source selected (CFTC, CME or OCC candidates only). | Nothing verified. | Not assessed. | **D10:** select a source or drop the factor. **Recommend: drop for this cycle.** |
| **VIX** — F1, `risk.vix-level-and-change-at-cutoff` | Cboe `VIXCLS` daily close, latest completed close before the cutoff. Recommended provider: Cboe, mirrored on FRED. | **Present.** Public history; one close matched against FRED. | Public with attribution. | **D11:** nothing outstanding; collect with D5. **Recommend: include in D5.** |
| **Data-quality gate** — F17 | Derived from the status fields, not a market source. | The four session fields and the missing-policy enum are enforced in the package builder. | Not a source-rights question. | **No decision needed.** |

## 2. Why these are separate

- **D1/D5 (FRED/ALFRED) cannot be improved by D2, D3, D4, D7, D8, D9 or D10**, and their absence does not
  stop FRED collection, storage, versioning or the engine's ability to read what is stored.
- **D2 (ICE) and D3 (consensus) are the two that genuinely block the target label and the surprise factor.**
  Neither blocks D1. Both are enquiries, not purchases, and neither has been sent.
- Every row is limited by its own rights question. A single "sources approved" switch would hide that,
  which is why the source plan stays `PROPOSED_PENDING_SAMPLE_VERIFICATION`.

## 3. What happens the moment D1 is approved

1. Collect the warm-up observations the first session needs, then the 521 session starts. The warm-up is
   operand evidence: it is retained beside the dataset, it is not a scored session and it does not enter
   the session count.
2. Keep dataset **version 3** exactly as it is sealed (`datasets/front.v3.seal.json`, six packages,
   `manifest_sha256 c5fa3588…`). A changed package set is written as **version 4** with its own seal;
   version 3 is never rewritten, and the two ids that were published on 2026-12-02 stay recorded as an
   attempt in `datasets/front.retrieval-attempts.json`, not as a second dataset.
3. Re-publish the gatherer status from storage so one version names one set of packages - the status
   export now carries the sealed identity, the ingestion run and each package's id and digest, and it
   carries no raw source value.
4. Continue the 521-session collection for `DGS2` only, keeping every session the assignment asks for and
   keeping `is_complete_dataset: false` until the other eight inputs exist.
5. Leave ICE, consensus, calendar vintages and everything else exactly where they are: proposed, unproved,
   unsent.

## 3a. Owner instructions recorded after the 2026-12-01 review

The gate flags in `assignment.config.json` are the reviewed state of 2026-12-01 and are not edited here. Three
owner instructions came later. They are listed together because this document is where the inventory checks that a
recorded instruction has a row; each is relayed rather than committed, and none is source approval.

| Instruction | Date | Subject | What it authorised | Carried out as | Limits |
|---|---|---|---|---|---|
| `D1` | 2026-12-05 | the DGS2 component, full 521-session window, existing access only | deployment of the collection workflow; one network collection from FRED/ALFRED already in use; the full 2024-12-01..2026-11-30 window; storage as dataset version 4 | version 4, 521 sessions, run `23402d5c-e217-4721-ac1d-fc66b167b34b`, `datasets/front.v4.seal.json` | DGS2 only; no purchase, subscription, trial or credit spend; no source approval or readiness claim; no public redistribution |
| `D1-WARMUP` | 2026-12-06 | the same window re-collected with a warm-up | one re-collection of the same window; a seven-day warm-up counted back from the first session, so the read floor is 2024-11-25 and no earlier date is read; storage as dataset version 5 | version 5, 521 sessions, run `a586f1f2-bc6d-47ed-9aae-95a61f5404ac`, `datasets/front.v5.seal.json` | as D1; explicitly no date before 2024-11-25, so the first two sessions still fell short of six operands |
| `D1-WARMUP-FLOOR` | 2026-12-06 | the read-floor correction | lowering the DGS2 observation read floor from 2024-11-25 to 2024-11-21 for one further re-collection; storage as dataset version 6, leaving versions 1 to 5 readable | version 6, 521 sessions, 521 of 521 with a computed change, run `74fe6daa-7371-4ef5-8a8b-1c148d3ae72d`, `datasets/front.v6.seal.json` | DGS2 only; no floor earlier than 2024-11-21; no change to the scored period or to any model calculation; no source approval, readiness claim or redistribution right |

`D1-WARMUP-FLOOR` widens `D1`'s read bound by four calendar days for one component and authorises no new series. The
scored window, the 521 session starts and the declared transform are unchanged by all three.



The earlier draft recorded that dataset version 3 had "held two different package sets". That was the
right thing to publish at the time - two sets of ids existed, and no evidence in the checkout said which
was stored - and it is now answered. Comparing the three recorded ingestion runs, the eight webhook
executions and the append-only package table:

| Question | Answer from storage |
|---|---|
| How many writes did version 3 receive? | One. Run `e185b357` wrote six packages at `2026-12-03T06:52:28Z`; the table holds exactly those six ids and no others. |
| Where did the other six ids come from? | Execution `7537`, ten seconds later: it rebuilt all six documents, **inserted 0 and skipped 6** because the ingest policy refuses to replace a stored key at the same version. Its ids were never stored, and the status of 2026-12-02 published them as if they were. |
| Did the source change? | No. Every observation date carries identical value bytes across the three runs (7 of 7 compared by digest), and versions 1 and 3 carry the same content identity on all six sessions; only version 2 differs, because it was the run that saw the 2026-11-30 release. |
| Was anything overwritten? | No. Version 1, version 2 and version 3 each have their own six stored rows; version 3's row set was written once. |

So the finding is a **status export that named an un-stored rebuild**, not an overwrite and not a content
change. The mechanism that allowed it is real and is now closed: the retrieval receipt
(`retrieval.retrieved_at_utc`) sits inside the document the package digest covers, so a second retrieval
of unchanged data hashes differently and produces different package ids. A version number therefore could
not be read as an identity. It can now: `datasets/front.v3.seal.json` fixes the manifest, and
`datasets/front.retrieval-attempts.json` records every attempt beside it.


