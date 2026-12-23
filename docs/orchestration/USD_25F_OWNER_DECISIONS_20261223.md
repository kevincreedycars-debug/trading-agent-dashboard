# USD 25-factor — strategy decisions that need your approval (2026-12-23)

Research only. **Nothing on this page is approved, nothing is purchased and no backtest has been run.**
The list is read from committed records, not typed: `data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json`
(43,863 B, sha256 `0fae4f76…585224b2c`, built by `node scripts/build_usd_25f_owner_decision_list.js [--check]`).
A row is listed when a record says it waits on you: a backtest-engine-board card with `status: waiting_on_you`, or a
collection-feed gating decision still carrying `decision: null`. There are 12 such cards and 11 such decisions
(D1–D5, D7–D11, K-3M-CONVENTION); D6 (Bundesbank `ZAR`) is already decided. Section 3 lists what the completed
research already answered, so it is not on your list.

## 1. The list — what only you can answer

| # | Decision | The question, in one line | What it changes |
| --- | --- | --- | --- |
| 1 | **BT-101 · D9 (F8)** — headline contract and the Fed-bias rule | Which contract is the headline (nine-input session contract or the 23-field book), and what comparator, labelling rule and extractor version does F8 use? | Your 2026-12-05 correction rules out both contracts offered as the target, so this is the same decision as PA-1. F8's archive is staged (23 statements, 521 sessions read, never votes); it cannot vote until the rule exists. |
| 2 | **BT-105** — ratify the four counting rules | Ratify the four rules the coordinator applied, or name the one you would change. | The counting behind every published morning total, including the 607 scored market mornings. |
| 3 | **F13, F9, F17, F18, F20, F12** — PA-1 model items | Confirm F13 inactive and ratify/withdraw the 1.0 gate floor (A-13); declare F9's membership, sign and coefficients (A-15); F17's critical fields and criticality (A-14); the 3M convention (K-3M-CONVENTION); whether F20 adds 5Y; F12's 0.70/0.30 and 10-pip thresholds. | Each is a rule or a definition, not a collection. None blocks the engine's reading of v9; all block a scored run. |
| 4 | **D7 (F6)** — gold instrument | LBMA/IBA benchmark or an exchange contract, and which redistribution licence applies. | Which series F6 reads. Today the approved substitute is the OANDA one-hour proxy (H1-A03); the benchmark route needs a licence. |
| 5 | **D8 / BT-103 (F10)** — equity leg | Approve a separately labelled Nasdaq-100 amendment, or a QQQ official-close source with split history as known at the cutoff and its retention right. | The QQQ input is staged (486 of 521 mornings eligible) but the instrument is unapproved, so no combination reading it can be armed. |
| 6 | **D2 / DQ-01 / BT-113 (F11, F12, F13)** — intraday dollar path | Licensed ICE DXY route or a same-source intraday dollar path for the sessions the pinned tape cannot cover (7 head, 16 hole, 13 tail), or decline and leave them as recorded gaps. | Coverage of the dollar-index and intraday range factors. The answer also covers any ICE enquiry; nothing is purchased or asked before your reply. |
| 7 | **D3 / DQ-06 / BT-108 (F7, F25)** — pre-release consensus | Authorise a licensed archive carrying an as-of timestamp, or accept a scheduled-actuals-only restatement as a model change. | Whether the surprise factors exist at all this cycle; consensus is null on all 46 stored releases. |
| 8 | **D10 (F16)** — safe-haven source | Name a positioning, skew or flow source with access terms, record F16 as dropped this cycle, or approve a declared proxy by amendment. | Whether F16 is collected or dropped. No source is named today. |
| 9 | **BT-109 (F22)** — credit-spread permission | Written permission for storage and derived reuse of ICE BofA HY OAS (`BAMLH0A0HYM2`), or a licensed route with a quoted storage clause. | The withheld values stay withheld until this exists; the row stays excluded with a reason either way. |
| 10 | **D1, D5, D11, BT-110** — terms and clocks for the free series | Record storage and derived-reuse terms for Cboe VIX, OANDA gold, the Board's H.10 and H.15 series, and decide whether to buy a receipted clock feed or approve one named assumption for historical deltas. | Every sealed historical record carries `received_at_utc: null`. Terms clear storage; the clock decision decides whether any morning can pass the strict gate as a receipted one. |
| 11 | **BT-104** — ratify H1-A02 | Record the U.S. Treasury as publisher of record for the ten-year real yield (DFII10) — the amendment is written and its status is still `proposed_pending_owner`. | The identity H1 already reads and v9 already validates; ratification puts a date on an identity in use. |
| 12 | **BT-111** — dollar-index label | Accept the Board's broad trade-weighted index as F5's declared source, labelled the Board index and never DXY, or name a licensed ICE DXY source. | A labelling decision with no licence cost; the ICE route is item 6. |
| 13 | **D4 (F23, F24)** — event calendar archive | Authorise a dated-capture schedule across the six official calendars, or accept the partial calendar as it stands. | v9 already carries a CAL-RULE-2 calendar (472 verified sessions, 49 unknown). D4 decides whether the remaining 49 are pursued and whether future captures are scheduled. |
| 14 | **BT-106** — rights beyond research | State whether use beyond research is intended in this phase. | One sentence, recorded once; every source page then cites it instead of leaving the question open. |

Not strategy and not on the list: BT-206 (relay the merged pack to Astra) and BT-209 (import the USD-L1 workflows into
n8n Cloud) are waiting on you as an operator, not as the strategy owner. The seven blocked cards (BT-107, BT-112,
BT-208, BT-301, BT-303, BT-403, BT-801) wait on a coordinator, a collector or a deployment step.

## 2. What a "yes" would not do

- No decision here approves a rule, signs PA-1, runs a backtest or makes a factor tradeable. PA-1 remains unsigned
  and the selected model (`usd_l1_25f_h1`) still declares **no** decision rule.
- No decision authorises a purchase, subscription, account or provider enquiry. Items 6 and 7 quote the route whose
  terms are open; nothing is bought from an answer.
- The engine's reading of sealed v9 (see `USD_25F_COLLECTION_DISPATCH_20261221.md` §13) is a connection record:
  306 of 521 mornings pass every rung with the calendar staged, and that count is a property of the bytes, not of
  any answer on this page.

## 3. Already answered — no approval needed

From the factor resolutions record (`usd-25f-factor-resolutions-v1.json`), by research: F8 (source staged; only its
rule is open), F9 (read-through, no collection), F13 (inactive), F17 (the quality ledger is code; only the mapping is
open), F21 and F22 (excluded). From prior owner decisions already on record: D6 (Bundesbank `ZAR`, 2026-12-07),
H1-A01 (DXY.cash proxy, 2026-11-18), H1-A03 (OANDA gold proxy, 2026-12-10) and BT-102 (the schedule-currency rule
CAL-RULE-2, now amendment H1-A04). Four factors are handed back to you and appear above: F7, F12, F16, F25.

Nothing in this note reopens a decided item and nothing drops one for difficulty.
