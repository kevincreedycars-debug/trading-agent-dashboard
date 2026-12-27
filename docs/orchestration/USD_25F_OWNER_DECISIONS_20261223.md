# USD 25-factor — strategy decisions that need your approval (2026-12-23, updated 2026-12-24)

Research only. **Nothing on this page is approved, nothing is purchased and no backtest has been run.**
The list is read from committed records, not typed: `data/usd-layer1-inputs/usd-25f-owner-decision-list-v1.json`
(45,381 B, sha256 `396ad6af…c9e84a3d`, built by `node scripts/build_usd_25f_owner_decision_list.js [--check]`).
A row is listed when a record says it waits on you: a backtest-engine-board card with `status: waiting_on_you`, or a
collection-feed gating decision still carrying `decision: null`. There are 12 such cards and 9 such decisions
(D1–D5, D9–D11, K-3M-CONVENTION). Three gating decisions are decided: D6 (Bundesbank `ZAR`, 2026-12-07),
D7 (the gold instrument) and D8 (the equity instrument), the last two by the five approvals of 2026-12-24 quoted in
section 3. Section 3 lists what the completed research and those approvals already answered, so it is not on your
list. Two cards stay on the list with their question answered in part — BT-103 (#10) and BT-111 (§3) — because a
card is closed by editing the board, not by being answered here.

## 1. The list — what only you can answer

| # | Decision | The question, in one line | What it changes |
| --- | --- | --- | --- |
| 1 | **BT-101 · D9 (F8)** — headline contract and the Fed-bias rule | Which contract is the headline (nine-input session contract or the 23-field book), and what comparator, labelling rule and extractor version does F8 use? | Your 2026-12-05 correction rules out both contracts offered as the target, so this is the same decision as PA-1. F8's archive is staged (23 statements, 521 sessions read, never votes); it cannot vote until the rule exists. |
| 2 | **BT-105** — ratify the four counting rules | Ratify the four rules the coordinator applied, or name the one you would change. | The counting behind every published morning total, including the 607 scored market mornings. |
| 3 | **F13, F9, F17, F18, F20, F12** — PA-1 model items | Confirm F13 inactive and ratify/withdraw the 1.0 gate floor (A-13); declare F9's membership, sign and coefficients (A-15); F17's critical fields and criticality (A-14); the 3M convention (K-3M-CONVENTION); whether F20 adds 5Y; F12's 0.70/0.30 and 10-pip thresholds. | Each is a rule or a definition, not a collection. None blocks the engine's reading of v9; all block a scored run. |
| 4 | **D2 / DQ-01 / BT-113 (F11, F12, F13)** — intraday dollar path | A licensed ICE DXY route for the sessions the pinned tape cannot cover (7 head, 16 hole, 13 tail), or accept them as recorded gaps. | OD-20261224-3 keeps the official ICE DXY cash index and declines the broker tape, and OD-20261224-4 authorises a no-cost enquiry that has not been sent, so this is now a licensed route or the recorded gaps. Coverage of the dollar-index and intraday range factors. |
| 5 | **D3 / DQ-06 / BT-108 (F7, F25)** — pre-release consensus | Authorise a licensed archive carrying an as-of timestamp, or accept a scheduled-actuals-only restatement as a model change. | DQ-13 surveyed the captures already held and found no free pre-release archive, so the choice stays yours. Consensus is null on all 46 stored releases. |
| 6 | **D10 (F16)** — safe-haven source | Name a positioning, skew or flow source with access terms, record F16 as dropped this cycle, or approve a declared proxy by amendment. | Whether F16 is collected or dropped. No source is named, and OD-20261224-3 states that the OANDA XAU/USD proxy is not extended to F16. |
| 7 | **BT-109 (F22)** — credit-spread permission | Written permission for storage and derived reuse of ICE BofA HY OAS (`BAMLH0A0HYM2`), or a licensed route with a quoted storage clause. | DQ-14 filed the three rights records and 28 quotations and no rights conclusion is approved. The withheld values stay withheld; the row stays excluded with a reason either way. |
| 8 | **D1, D5, D11, BT-110** — terms and clocks for the free series | Record storage and derived-reuse terms for Cboe VIX, OANDA gold, the Board's H.10 and H.15 series, and decide whether to buy a receipted clock feed or approve one named assumption for historical deltas. | OD-20261224-1 settles F5's label (the Board's broad dollar index, DTWEXBGS, never DXY) and OD-20261224-5 limits this phase to research and backtesting; the storage terms for the other series and the clock decision stay open. Every sealed historical record carries `received_at_utc: null`. |
| 9 | **BT-104** — ratify H1-A02 | Record the U.S. Treasury as publisher of record for the ten-year real yield (DFII10) — the amendment is written and its status is still `proposed_pending_owner`. | The identity H1 already reads and v9 already validates; ratification puts a date on an identity in use. None of the five approvals of 2026-12-24 ratifies an amendment. |
| 10 | **BT-103 · D8 (F10)** — equity leg | D8 is answered on the instrument: the Nasdaq-100 index, subject to confirmed data rights (OD-20261224-2). | The card stays open: no route has confirmed those rights, no separately labelled Nasdaq-100 amendment is approved, and F10 stays `NOT_COLLECTED\|PERMISSION_UNVERIFIED` on all 521 sessions. |
| 11 | **D4 (F23, F24)** — event calendar archive | Authorise a dated-capture schedule across the six official calendars, or accept the partial calendar as it stands. | DQ-11 filed a row for all 49 unknown sessions and cleared none of them; the calendar is staged in dataset version 10 at 472 verified and 49 unknown under H1-A04. D4 decides whether the remaining 49 are pursued and whether future captures are scheduled. |
| 12 | **BT-106** — rights beyond research | State whether use beyond research is intended in this phase. | One sentence, recorded once; every source page then cites it instead of leaving the question open. OD-20261224-5 limits this phase to research and backtesting, which answers the phase and not the intent beyond it. |

Not strategy and not on the list: BT-206 (relay the merged pack to Astra) and BT-209 (import the USD-L1 workflows into
n8n Cloud) are waiting on you as an operator, not as the strategy owner. The seven blocked cards (BT-107, BT-112,
BT-208, BT-301, BT-303, BT-403, BT-801) wait on a coordinator, a collector or a deployment step.

## 2. What a "yes" would not do

- No decision here approves a rule, signs PA-1, runs a backtest or makes a factor tradeable. PA-1 remains unsigned
  and the selected model (`usd_l1_25f_h1`) still declares **no** decision rule.
- No decision authorises a purchase, subscription, account or paid enquiry. The five approvals of 2026-12-24
  authorise **no-cost** enquiries only (OD-20261224-4) and none has been sent; items 4, 6 and 7 quote the routes
  whose terms are open; nothing is bought from an answer.
- The five approvals of 2026-12-24 name an instrument, a label, an enquiry and a scope. They approve no model rule,
  coefficient, threshold, gate floor or membership, sign no PA-1, confirm no data right, ratify no amendment
  (H1-A02 included) and leave every factor where it was: none is ready and none is collected.
- The engine's reading of sealed v9 (see `USD_25F_COLLECTION_DISPATCH_20261221.md` §13) is a connection record:
  306 of 521 mornings pass every rung with the calendar staged, and that count is a property of the bytes, not of
  any answer on this page.

## 3. Already answered — no approval needed

**The five approvals of 2026-12-24.** Quoted verbatim in
`data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json` (9,736 B, sha256 `644b467c…b2f7f7574`), carried
with what each does and does not establish in the factor resolutions record and the collection feed:

| Id | Your words | What it settles | What it does not settle |
| --- | --- | --- | --- |
| OD-20261224-1 | "F5: Use the Federal Reserve broad dollar index, correctly labelled as DTWEXBGS." | F5's source and its label, and BT-111's question with it. | the storage and derived-reuse terms of the other FRED series: D5 stays open for CH-F4, CH-F18, CH-F21 and CH-F22. |
| OD-20261224-2 | "F10: Use the Nasdaq-100 index, subject to confirmed data rights." | D8 on the instrument. | any right or route: no index route has answered and F10 stays `NOT_COLLECTED\|PERMISSION_UNVERIFIED`. |
| OD-20261224-3 | "Retain official DXY and the research-specified gold instrument, without unapproved broker substitutes." | D7: F6 keeps the LBMA Gold Price PM USD auction the supplied contract names, no CME contract was named, and the official ICE DXY cash index stays the dollar-index instrument; the broker DXY.cash tape is declined. | an entitlement: the LBMA/IBA licence and the ICE DXY terms stay open, the H1-A03 OANDA proxy is not extended to F6 or to F16, and D2's seven head sessions stay open. |
| OD-20261224-4 | "Authorise no-cost commercial data and licensing enquiries." | that no-cost enquiries may be put to the publishers the feed names. | any purchase, subscription, trial or account; no enquiry has been sent and the quotations already held settle no right. |
| OD-20261224-5 | "Restrict this phase to research and backtesting." | the scope of this phase, and with it how the Cboe and ICE questions are read. | BT-106: what is intended beyond research is still a sentence only you can write. |

None of the five approves an amendment, confirms a data right, collects a value or makes a factor ready.

**D7 (the gold instrument)** — decided on 2026-12-24 by OD-20261224-3: F6 reads the LBMA Gold Price PM USD auction
the supplied contract names, with no broker substitute. The LBMA/IBA licence is still open, and the seven gold
absences DQ-10 filed stay absent rather than zero.

**D8 (the equity instrument)** — decided on 2026-12-24 by OD-20261224-2: F10's equity leg is the Nasdaq-100 index,
subject to confirmed data rights. No right is confirmed, no separately labelled amendment is approved, and the card
BT-103 stays on the list above until the board says otherwise.

From the factor resolutions record (`usd-25f-factor-resolutions-v1.json`), by research: F8 (source staged; only its
rule is open), F9 (read-through, no collection), F13 (inactive), F17 (the quality ledger is code; only the mapping is
open), F21 and F22 (excluded). From prior owner decisions already on record: D6 (Bundesbank `ZAR`, 2026-12-07),
H1-A01 (DXY.cash proxy, 2026-11-18), H1-A03 (OANDA gold proxy, 2026-12-10) and BT-102 (the schedule-currency rule
CAL-RULE-2, now amendment H1-A04). Four factors are handed back to you and appear above: F7, F12, F16, F25.

Nothing in this note reopens a decided item and nothing drops one for difficulty.
