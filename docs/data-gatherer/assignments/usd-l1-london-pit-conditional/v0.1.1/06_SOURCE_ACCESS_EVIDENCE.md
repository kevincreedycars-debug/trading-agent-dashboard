# Source access evidence — 2026-12-01

**Assignment:** `usd-l1-london-pit-conditional` · **Version:** v0.1.1
**Status:** `PROPOSED_PENDING_SAMPLE_VERIFICATION` — this is evidence, not source approval.
**Boundary:** read-only checks and bounded samples only. No purchase, no new licence, no API-credit
spend, no workflow deployment, no bulk collection and no warehouse write. The requested period remains
pending and is not shortened to match any sample below.

## 1. What was run

- Credentials were read through `scripts/local-credentials/get-secret.ps1`; values were never printed.
  `FRED_API_KEY`, `RAPIDAPI_KEY`, `ALPHA_VANTAGE_API_KEY` and `OANDA_API_TOKEN` are present.
- New read-only adapters were added under `lib/data_gatherer_adapters/` (`fred`, `treasury`,
  `forex_factory`, `dxy_guard`) and tested without network access.
- FRED/ALFRED: 6 series metadata pairs, 6 five-row observation windows, 1 vintage-date list and 1
  vintage matrix.
- Treasury: 1 official daily yield-curve CSV read (228 rows).
- Cboe: 1 public VIX history CSV read; only five rows stored.
- Forex Factory: 1 bounded request for 2024-01-11; it returned HTTP 403.
- Official calendars: BLS CPI, BLS Employment Situation, BEA schedule and the Federal Reserve FOMC
  calendar were read; prior-year pages were checked for HTTP 200.
- ICE: 1 official product page read. The local broker bundle was read as a file; its raw tape is not
  present in this checkout.

Samples are evidence slices, not a dataset. They are stored under `acquisition/samples/` with hashes.
None of the dates below is the requested period.

## 2. Source decision table

| # | Requirement(s) | Exact publisher / series or instrument | Access already exists? | Bounded sample and what it proves | Remaining limitation | Specific owner action |
|---|---|---|---|---|---|---|
| P0-1 | `TGT-01`, `TGT-02`, `TGT-05`, `CH-F11`, `CH-F12`, `CH-F13` | ICE Data Indices, LLC — U.S. Dollar Index cash index. `DX` is the futures contract, not the cash index. | **No official cash access in this checkout.** The public ICE page is readable, but no licensed history or export is present. | ICE product page 194 (HTTP 200) establishes the official provider, `DX` contract, proprietary rights and the futures settlement convention (14:59–15:00 Eastern). The local `DXY.cash` bundle has 455/725 returns at 05:00 London, but is a broker CFD, `official_cash_dxy: false`, `received_at_utc: null`, and its raw tape is absent. | No official cash history, methodology version with effective dates, cash-index stamp convention, correction record or 05:00 London sample. A futures or broker print cannot substitute. | Supply ICE Data Indices entitlement, the exact cash series, methodology/stamp/rights and a 05:00 Europe/London sample, or confirm the official lane stays blocked. No purchase is authorised. |
| P0-2 | `LED-04`, `CH-F7`, `CH-F25`, `EV-05` | Historical pre-release consensus archive. The source document names no vendor. | **No.** `RAPIDAPI_KEY` is present, but the configured Forex Factory host returns HTTP 403 “You are not subscribed to this API.” | One request for 2024-01-11 returned no rows. It proves the credential exists but the calendar/consensus subscription does not. | No archived consensus, no as-of timestamp, no first-print identity. A current vendor `forecast` field would not prove what was known before the release. | Supply a licensed archived-consensus export with pre-release timestamps, or approve opening a vendor subscription; do not purchase without approval. The consensus definition remains a source/model decision, not a technical guess. |
| P0-3 | `Q-06`, `CH-F23`, `CH-F24`, `EV-01`, `EV-03` | BLS CPI and Employment Situation, BEA PCE/GDP, Federal Reserve FOMC calendars. | **Yes, current and prior-year pages.** No vendor needed for the page read. | Exact rows were captured: CPI Nov. 10 2026 08:30 AM, Dec. 10 2026 08:30 AM; Employment Nov. 06 2026 08:30 AM, Dec. 04 2026 08:30 AM; BEA PCE/GDP Dec. 23 2026 8:30 AM; FOMC 2027 dates. BLS 2024/2025 pages and BEA 2025/2027 pages return HTTP 200. | The pages are current renderings, not dated schedule vintages. There is no as-of timestamp, effective-dated version or reschedule log, so they cannot prove what the calendar said before a historical release. | Supply archived schedule snapshots or a vendor export with schedule-vintage timestamps and at least one reschedule. Confirm the event universe separately. |
| P1 | `CH-F2`, `CH-F4`, `CH-F18`, `CH-F20`, `CH-F21`; `A-02`, `A-03` | FRED/ALFRED `DGS2`, `DGS10`, `DFII10`; U.S. Treasury daily yield curve. | **Yes.** FRED key present; Treasury CSV public. | FRED maps all three series to release **H.15 Selected Interest Rates** (release 18). ALFRED has **5,160 vintage dates** for `DGS10`; a 20-column vintage matrix was read. The 5-day sample includes the 2026-11-26 null (Thanksgiving) rather than filling it. Treasury’s official 2026 CSV has 228 rows (first 11/30/2026, last 01/02/2026). H.15 is posted daily at **4:15pm**; H.10 on Mondays at **4:15 p.m.** | No value revision was found in the tested 2024 and 2020 windows, so a revised-vintage example is not available for `DGS10`; the archive itself is present. FRED/ALFRED redistribution terms and the warehouse re-measurement remain open. | No owner action is needed on publisher identity: the official metadata establishes H.15/H.10 and the 4:15pm release. Confirm the source plan and rights. Do not ask for a technical choice that the official series metadata already answers. |
| P1 | `CH-F1`, `CH-F14`; `A-01` | Cboe Global Markets — official VIX daily close (`VIX_History.csv`). | **Yes, public CSV.** | HTTP 200, 475,420 bytes, coverage 1990-01-02 to 2026-11-30. The 2026-11-27 close is **23.81**, exactly the FRED `VIXCLS` value in the same sample. | Redistribution rights are unresolved; no intraday VIX assumption is made. | Confirm redistribution rights and record Cboe, not FRED, as the official close. This resolves the identity question technically; it is not a model choice. |
| P2 | `CH-F5` | FRED `DTWEXBGS` — Federal Reserve H.10 nominal broad dollar index. | **Yes.** | Five daily observations from 2026-11-23 to 2026-11-27 (124.0404, 123.9998, 124.1034, null, 123.9881). H.10 release is Mondays at 4:15 p.m. | This is explicitly **not DXY**; it is a separate feature. | No technical action. Keep it separate from the official DXY target. |
| P1 | `CH-F22` | FRED `BAMLH0A0HYM2` — ICE BofA US High Yield Index Option-Adjusted Spread. | **Yes.** | Five daily observations from 2026-11-23 to 2026-11-27 (3.63, 3.72, 3.77, 3.77, 3.68); release mapped to **ICE BofA Indices**. | Index composition, rating/maturity basis and redistribution rights remain unresolved. | Confirm the ICE BofA licence/redistribution term; this is a rights decision, not a series-identity question. |

## 3. What is established, what is still a decision

**Established from official pages and samples (no owner answer needed):**

- ICE Data Indices is the official provider; `DX` is a futures contract, not the cash index; the index
  and its values are proprietary.
- H.15 carries `DGS2`, `DGS10` and `DFII10` in FRED’s release mapping; H.10 carries `DTWEXBGS`; Cboe
  publishes the official VIX close; the Cboe and FRED closes match on 2026-11-27.
- BLS, BEA and the Federal Reserve publish current and prior-year schedules with printed dates/times.
- The configured Forex Factory host is not subscribed for the stored key.

**Still source-owner or adjudicator decisions:**

- ICE entitlement, official cash export, cash-index stamp convention and redistribution terms.
- A historical consensus archive with pre-release timestamps.
- A schedule-vintage archive with effective dates and reschedule records.
- Licence and redistribution terms for FRED/ALFRED, Cboe, ICE BofA and every other source.
- The event universe, and final confirmation of the source plan.

**Not source-access questions; not asked here:** RV grid/print frequency, range identity, surprise
scaling or consensus estimator, event-window choice, model coefficients and evaluation design. Those
remain coordinator or evaluation-owner decisions.

## 4. Evidence files

| File | Bytes | SHA-256 |
|---|---|---|
| `acquisition/samples/ice-official-page-evidence.json` | 2,362 | `af9442bb83f36d7830b334249d4dba1637cc74fb8af0bfc8f2bb9b8587e91bdb` |
| `acquisition/samples/dxy-broker-local-sample.json` | 12,247 | `f8f3ef11278831ff5afa9ab8045d09a2ddc7e40057c63389ad3f0f3ffdd2bf3a` |
| `acquisition/samples/consensus-access-probe.json` | 562 | `34980455456c477b6bb337205be3b99fcaa19884c452e298ca6bf734bb01f7b2` |
| `acquisition/samples/official-calendar-samples.json` | 4,255 | `25e7eab21d1ddcefa9cc8dd22a45df780b921116d93870cb4f51a287551e5dbf` |
| `acquisition/samples/fred-series-metadata.json` | 14,312 | `021c036cef2be6d519693ea4ea3776f28c08193655cbfbeef52175f08d4bfe15` |
| `acquisition/samples/fred-public-macro-sample.json` | 9,182 | `7646128019dc08aeacf85686da55f1000c7ed0430a72af711c97fe8efa7a87a4` |
| `acquisition/samples/fred-alfred-dgs10-vintage-sample.json` | 4,536 | `822d1988a549a1b72e8effd50b273f228c58b76011870e052417292f2b94a8be` |
| `acquisition/samples/treasury-yield-curve-sample.json` | 3,288 | `5e9b5917547d5c726a4a08d0bf524fafe58f0ec85622c87592e6ff0c0c8fb491` |
| `acquisition/samples/cboe-vix-history-sample.json` | 1,496 | `9417e3ed8a5d9d96fe090a5215d724cba6157923599934935bc2c6652e774874` |

## 5. What remains unchanged

The source plan is still `PROPOSED_PENDING_SAMPLE_VERIFICATION`, the target is still unresolved, the
requested period is still pending confirmation, and bulk collection and source-plan finalisation remain
disabled. This evidence narrows what is missing; it does not approve a source or start a dataset.
