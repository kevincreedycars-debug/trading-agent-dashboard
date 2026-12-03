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
| **Decision needed (D1)** | Approve the DGS2 component to collect the full 521-session window, independent of every other source, with raw values held as engine input evidence and not republished. |
| **Recommendation** | **Approve D1 now.** One correction must ride with it: dataset version 3 has held two different package sets (storage at 2026-12-03T06:52:28Z names six ids the published status of 2026-12-02 does not), so a version number is not an identity and the next write must go to version 4. |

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

1. Write dataset **version 4** from storage: six packages already exist under version 3, and version 3 must
   not be overwritten again.
2. Re-publish the gatherer status from storage so one version names one set of packages.
3. Continue the 521-session collection for `DGS2` only, keeping every session the assignment asks for and
   keeping `is_complete_dataset: false` until the other eight inputs exist.
4. Leave ICE, consensus, calendar vintages and everything else exactly where they are: proposed, unproved,
   unsent.


