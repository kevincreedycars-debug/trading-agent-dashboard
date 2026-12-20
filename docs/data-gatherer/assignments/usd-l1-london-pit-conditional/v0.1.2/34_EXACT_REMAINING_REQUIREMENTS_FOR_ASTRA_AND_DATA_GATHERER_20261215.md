# 34. Exact remaining requirements for Astra and the Data Gatherer

**Date:** 2026-12-15. **Assignment:** `usd-l1-london-pit-conditional` v0.1.2. **Basis:** dataset v8 close-out and 521-session rerun (`33_BT002_CLOSEOUT_RECEIPT_AND_ACCEPTANCE_20261215.md`).

**Already established and not requested again:** the v8 package is readable and reproducible (8/9 bundles present, `calendar` absent; 8/8 seal hashes match; 521 rows; 3,886 supplied values checked against bundle records with 0 mismatches; 19/19 checks; run sha256 `041aa4cb5bf3a5e9e2b47e098907d25ce8ea2179d3d1804f1800403ca145153c`). The validator-cell export exists at `.local/usd25f/out/validation-v8-cells.json` (sha256 `efe2fb2a683f38bb85e2341ab6c2a03a37a949e010d37f1a8b3567132cc5b17a`). The calendar-gap outcome is already proven: 521/521 `MISSING_AT_SOURCE`, 0 filled, 0 substituted, 0 rows dropped, 0 declared calls, 0 trade claims. Do not ask for any of those again.

## 1. Send to Astra — exact source/model questions still missing

Only these unresolved fields go to Astra; each names the factors it blocks.

1. **F3/F19 spread binding and clock:** confirm the model binding of `spread` to the recorded D6 Bundesbank ZAR annual-coupon derived yield together with DGS2, or state that the legacy Svensson ZST stays. The F3-CLOCK answer already received says to reuse captures, record each leg with publication, receipt, vintage and age, mark timing unverified where absent, and let the coordinator decide whether a labelled reconstruction is admissible. The remaining questions are: the model binding, the coordinator's labelled-reconstruction admissibility decision, and the German identity/revision check (Data Gatherer, item D3 below). Blocks F3, F18, F19.
2. **F20 five-year real yield:** decide whether the 5Y real yield is used at all. DFII5 identity is resolved, but the 5Y shape is not in the book, only the 10Y real input is mapped, and the stored position is 498 dates against 521 requested sessions. Blocks F20 (conditional).
3. **F14 cutoff rule:** define the lookback and cutoff-aggregation rule and specify what availability record is required before a change is computed from the Cboe close. The publication/availability record itself is a Data Gatherer item (D6). Blocks F14.
4. **F18 3M convention:** ratify `DGS3MO` or `DTB3` for the 3M leg. Blocks F18.
5. **F21 term premium:** decide whether the NY Fed ACM premium is a factor component or an input to the slope, and which vintage is admissible. The ten-observation read and identity match are Data Gatherer item D4. Blocks F21.
6. **F8 labelling assumption:** ratify the Fed-bias labelling rule. The archive is staged but deliberately excluded from the H1 score and gates; no vote may be added without this decision. Blocks F8.
7. **F9 dollar smile:** define membership and thresholds. Blocks F9.
8. **F11 session momentum:** ratify the K lookback and mirror set; the tail tape extension is a Data Gatherer/entitlement item (D7). Blocks F11.
9. **F12 overnight range position:** define the window and the 0.70/0.30 thresholds, and the cutoff observation. Blocks F12.
10. **F13 session volatility regime:** ratify inactive status and the 1.0 gate floor. Blocks F13.
11. **F15 cross-asset state:** define the risk-on/off state set. Blocks F15.
12. **F16 safe-haven demand:** name the positioning contract/category (ICE USDX futures, another currency futures contract, or an options-skew series) and say whether a weekly Friday print is admissible at the 05:00 London cutoff; access terms are an owner/Data Gatherer item. Blocks F16.
13. **F17 quality gate:** define the criticality gate for abstention. Blocks F17.
14. **F1/F2/F4/F6/F14 terms and clocks (jointly with owner):** confirm which clock evidence — receipts or an approved assumption — certifies historical deltas for Cboe VIX, H.15/H.10 and OANDA XAU/USD; record storage/derived-reuse terms. All rebuilt bundles currently carry receipts 0. Blocks F1, F2, F4, F6, F14, F15.
15. **F10 equity identity (owner/Astra):** approve a separately labelled Nasdaq-100 amendment, or a QQQ official-close source with split history as known at the cutoff and its retention right. Existing NAS100 is not an approved substitute. Blocks F10.
16. **F22 credit-spread rights (owner/Astra):** obtain written permission for storage and derived reuse of ICE BofA HY OAS (`BAMLH0A0HYM2`), or name a licensed route with its storage clause quoted. Values remain withheld. Blocks F22.
17. **F7/F25 consensus (owner/Astra):** name a licensed pre-release consensus archive with an as-of timestamp, or accept a scheduled-actuals-only restatement as a model change. Consensus is null on all 46 stored releases; no purchase is authorised. Blocks F7, F25.
18. **F5 DXY label (owner/Astra/coordinator):** accept Board H.10 broad (`DTWEXBGS`) as the declared F5 series (it is not the ICE DXY cash index and must not be relabelled DXY), or name a licensed ICE DXY source. Blocks F5.

## 2. Send to the Data Gatherer — exact evidence work still missing

All items below are public or already-authorised evidence work: no purchase, no new account and no model change. The calendar inventory is first.

1. **D1 — F23/F24 calendar archive inventory (priority; blocks the declared arm on all 521 sessions).** For each session from 2024-12-02 to 2026-11-30, read the Internet Archive snapshot captured before that session's 05:00 Europe/London cutoff for the four authorised URLs and stage a row only when the pre-cutoff snapshot itself states the release date:
   - `https://www.bls.gov/schedule/news_release/cpi.htm` (CPI)
   - `https://www.bls.gov/schedule/news_release/empsit.htm` (Employment Situation)
   - `https://www.bea.gov/news/schedule` (BEA: advance GDP, Personal Income and Outlays, PCE)
   - `https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm` (FOMC)
   Record for every accepted row: snapshot capture instant, page last-modified value if present, and digest; for every gap record `NO_CAPTURE` and leave the session's event state unknown rather than assumed empty. Search official archives and publisher schedule PDFs for every reschedule and record both the original and replacement schedule, each with its own evidence instant. The bounded CDX check on 2026-12-15 returned 200-status snapshots before 2024-12-02 for all four URLs, but that only establishes a public archive route; it does not prove per-session or per-reschedule coverage. Blocks F23, F24 and the declared arm.
2. **D2 — F5 H.10 correction episodes and vintages.** Establish the exact series and dates touched by the 1 May 2026 G.5 correction, the 3 Aug 2026 observation (5 sessions, 2026-08-11..2026-08-17) and the 30 Nov/7 Dec 2026 files; check public Federal Reserve H.10 archives for original pre-correction vintages and report whether they exist. The coverage detail records 115 sessions from 2026-05-01 onward with the G.5 scope unestablished. `broad` remains missing on 142 sessions (107 `stale_or_unproven`, 35 `missing_value`). Blocks F5.
3. **D3 — F19/F3 German leg identity and revision evidence.** Match the `spread` German leg to the D6 Bundesbank ZAR annual-coupon series, record the ZAR identity and revision history, expose the T-1 join availability evidence for F3-CLOCK, and reconcile the German duplicate dates and placeholder rows without deleting originals. The model binding and admissibility decision remain with Astra/coordinator. Blocks F3, F19.
4. **D4 — F21 ACM term-premium read and identity match.** Read ten NY Fed ACM term-premium observations, match them by identity to the stored model legs, and return the evidence for the model decision on role and vintage. Do not store the premium as a factor input until that decision is made. Blocks F21.
5. **D5 — F25 first-print archive check.** For the 46 stored releases, verify the BLS/BEA/Fed first-print archive rule and record whether a first-print or vintage record exists. Do not collect consensus: it is a paid source and remains null on all 46 rows. Blocks F25.
6. **D6 — F14 Cboe close availability record.** Produce a publication/availability record for Cboe VIX closes without claiming receipts; the lookback and cutoff-aggregation rule stays a model decision. Blocks F14.
7. **D7 — F23/F24 forward capture maintenance.** Keep extending the dated calendar capture (2026-12-08 to 2027-03-08) and record schedule changes. Historical 2024-2026 coverage cannot be rebuilt from this forward-only source, so D1 or an owner-licensed fallback is required. Blocks F23, F24.
8. **D8 — F11/F12/F13 intraday tail.** Using the existing FTMO/OANDA export entitlement, extend the pinned `DXY.cash` export past its 2026-11-11 end and the `eurusd`/`usdjpy` frame past 2026-10-12 if tail coverage is required; confirm export entitlement with the owner. Blocks F11, F12, F13.

**Not outstanding:** the validator-cell export is already produced at `.local/usd25f/out/validation-v8-cells.json` (521 dated cells with per-input eligibility and reason codes). Publish or commit it only if the receiving lane needs it outside this checkout.

## 3. Owner or coordinator decisions — do not send to Astra or the Data Gatherer as collection work

| Decision or field | Exact item still open | Owner | Factors / result blocked |
| --- | --- | --- | --- |
| PA-1 | Sign a PA-1 record against `astra-response-import-v1.json#not_applied.selection_action` naming the BT002 executable and exact frozen rule version, with open factor bindings ratified or listed as blockers. | Coordinator | BT002 run; all 25 factors remain unaccepted for BT002; 50.46% stays on the research replay only |
| BT-102 freshness rule | Approve the rule that a schedule counts only if published before that morning's cutoff, with the publication date stored beside every release. | Owner | F23, F24 and acceptance of any captured calendar row; the declared arm on all 521 mornings |
| F7/F25 consensus | Authorise a licensed pre-release consensus archive with an as-of timestamp, or accept scheduled actuals only as a model change. No purchase authorised. | Owner | F7, F25 |
| F22 credit-spread rights | Written permission for storage/derived reuse of `BAMLH0A0HYM2`, or a licensed route with storage clause quoted. Values withheld. | Owner | F22 |
| F10 equity instrument | Approve a separately labelled NDX amendment, or a QQQ official-close source with split history as known at the cutoff and retention right. | Owner | F10 |
| F23/F24 historical schedule fallback | Only if D1 archive inventory proves incomplete: buy a licensed historical schedule or accept no coverage for those categories. No purchase authorised now. | Owner | F23, F24 |
| F1/F2/F4/F6/F14 terms and clocks | Record storage/derived-reuse terms for Cboe VIX, OANDA XAU/USD and Board H.10/H.15 series; decide whether to buy a receipted clock feed or approve an assumption. | Owner | F1, F2, F4, F6, F14, F15 |
| F16 positioning access | If a contract or options-skew source is chosen, record access terms and the weekly-print admissibility decision before collection. | Owner | F16 |
| F5 DXY label | Accept H.10 broad (`DTWEXBGS`) as the declared F5 series and record it is not ICE DXY, or name a licensed ICE DXY source. | Owner / coordinator | F5 |
| PA-5 dataset publication and seal | Decide whether v8 becomes a committed gatherer-schema dataset (private seal under `.local/`; published status still names v3) and restore a storage-side seal without overwriting earlier versions. | Coordinator | Dataset identity for the 25-factor engine read; not a factor-ready claim |
| PA-6 / PA-7 | Import the USD-L1 workflows into n8n Cloud and relay the Astra export/return by hand; no credential or transport exists in this checkout. | Owner | Transport/import only; no factor value changes |
| BT-106 intended use | State whether use beyond research is intended in this phase so the rights position is recorded as intended rather than open. | Owner | Rights framing for the source plan; no factor ready claim |

No purchase, new account, entitlement change or model change is authorised by this note. Each owner item above remains a blocking input until recorded in its own artefact; a chat instruction is not a substitute for the signed PA-1 or BT-102 record.

