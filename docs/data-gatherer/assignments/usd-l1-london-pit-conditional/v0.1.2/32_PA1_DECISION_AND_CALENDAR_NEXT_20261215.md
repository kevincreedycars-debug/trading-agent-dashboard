# 32. PA-1 decision, calendar next action and the BT001/BT002 comparison rule

**Date:** 2026-12-15. **Assignment:** `usd-l1-london-pit-conditional` v0.1.2. **Window:** 2024-12-02 to 2026-11-30, 521 sessions, 05:00 Europe/London cutoff.

This note records the PA-1 decision against the existing model approvals, the next action on the release calendar, and the comparison rule to carry into any later BT001 versus BT002 work. Nothing here creates a BT002 run, buys data or changes an approval.

## 1. PA-1 decision against the existing model approvals

**Decision: BT002 remains pending.** Existing authority covers only the H1 research replay (`USD-L1-25F-H1-v0.1.0`, directional arm) over dataset v8 validator-eligible cells. It does not authorise a BT002 executable run, and the replay is not a BT002 result.

What the existing approvals and records actually cover:

- `backtester/packages/USD-L1-25F-H1-v0.1.0/RULEBOOK.md` calls every modelling choice **H1, an unvalidated hypothesis** and a pre-evaluation research hypothesis. It is not a model approval.
- `backtester/lib/usd_layer1_backtester/model_registry.js` registers `usd_l1_25f_h1` as a research challenger with `cloud: false`, not in `DEFAULT_SELECTION` or `CLOUD_SELECTION`.
- `config/usd_l1_factor_rulebook_v1.json` and `data/usd-layer1-backtester/decision-rules-v1.json` are `FROZEN_EXPERIMENTAL`; the v2 rulebook is `DRAFT_UNAPPROVED_NOT_FROZEN`, `engine_consumable: false`, with ratification `PENDING`.
- `data/usd-layer1-inputs/astra-response-import-v1.json` leaves `selected_executable: null` and states: "Coordinator must confirm the executable and factor rules for this variant. Reject legacy H1 execution and demo fallbacks. Do not infer approval from the presence of historical bundles."
- `data/usd-layer1-inputs/target-model-identity-v1.json` records that the intended candidate `USD-L1-LONDON-PIT-CONDITIONAL` has no complete executable rules; `X-06`, `X-07`, `X-11` and `TGT-03` remain unresolved. The nine-mechanism `usd-layer1-challenger-v1` is a separate vehicle and stays excluded from this 25-factor run.


**Exact approval or rule artefact still needed:** a signed PA-1 record against `astra-response-import-v1.json#not_applied.selection_action` and `required-inputs-checklist-v1.json#personal_actions[PA-1]` that names the BT002 executable and the exact frozen rule version it binds. If BT002 is the 25-factor H1 package, that record must explicitly approve/freeze the `USD-L1-25F-H1-v0.1.0` rules and its open factor bindings; if it is the v2 book, the v2 rulebook and its 23-row units table must be ratified; if it is the intended challenger, `X-06`, `X-07`, `X-11` and `TGT-03` must be closed first. No BT002 run is created before that record exists.

**Figure discipline:** the 50.46% pooled accuracy belongs to the dataset v8 directional research replay: 436 scored market-mornings, 220 hits, 216 misses, 95 flat, 165 no outcome, Wilson lower 95% 0.4578, no edge claimed. It must not be relabelled as BT002. The existing 52.97% fair comparison is an earlier research replay on its own paired basis (455 paired market-mornings over 486 shared sessions and three shared markets), not the v8 run.

## 2. Calendar: next action and what the bounded check establishes

`data/usd-layer1-backtester/release-calendar-collection-v1.json` records D-3's authorisation to collect historical release-calendar evidence from the existing authorised sources and the status `PROBED_NO_ROWS_STAGED`: the live BLS, BEA and Federal Reserve pages answered, but carried no extractable historical rows, and today's page cannot prove what was known before a cutoff. The existing `event-calendar-v1.json` stages only FOMC statements, and the dated capture is forward-only (2026-12-08 to 2027-03-08).

**Bounded availability check (2026-12-15):** Internet Archive CDX queries for the four authorised live schedule URLs returned 200-status snapshots before 2024-12-02 for all four: BLS CPI, BLS Employment Situation, BEA news schedule and the Federal Reserve FOMC calendar. This establishes that a public archive route exists; it does not yet prove per-session or per-reschedule coverage at every 05:00 London cutoff.

**Next action (Data collection, first in the seven-task batch):** run the per-session archive inventory: for each session, read the snapshot captured before its 05:00 London cutoff, record the capture instant, page last-modified value and digest, and stage a row only when that pre-cutoff record states the release date. Search the official archives and publisher PDFs for every reschedule; record `NO_CAPTURE` where coverage fails rather than inferring from a later page. No purchase or new account is needed for this archive check.

**Owner decision if coverage fails:** the fallback is a licensed historical schedule/archive for the missing categories or accepting that those categories have no window coverage. That is an owner payment/rights decision; no purchase is authorised now and no cost is quoted.

## 3. The seven already-authorised evidence-only collection tasks

The seven tasks in the PA-1 package remain authorised and run in parallel under Data collection; none needs purchase, a new account, an owner decision or a model change. The calendar inventory above is the first priority.

1. F5 - H.10 correction episodes and original pre-correction vintages.
2. F19 - Bundesbank ZAR German-leg identity and revision check.
3. F21 - NY Fed ACM term-premium read and identity match.
4. F25 - first-print archive check for the 46 stored releases.
5. F14 - Cboe close publication/availability record.
6. F23/F24 - maintain the forward dated calendar capture.
7. Validator-cell export for the five mapped inputs with reason codes.

## 4. Access, payment or rights actions that need the owner

1. **PA-1 / BT002 executable and rule version:** the coordinator must sign the PA-1 record named in section 1; until then BT002 stays pending and the replay stays labelled. If the owner is acting as coordinator, this is the signature.
2. **BT-102 freshness rule:** approve the rule that a schedule counts only if published before that morning's cutoff, with the publication date stored beside every release. The archive inventory can proceed under D-3, but the captured rows cannot be accepted without the rule.
3. **F7/F25 consensus:** authorise a licensed pre-release consensus archive with an as-of timestamp, or accept a scheduled-actuals-only restatement as a model change. No paid purchase has been made; Astra recommends no purchase on the current evidence.
4. **F22 ICE BofA HY OAS:** request or confirm written permission for storage and derived reuse of `BAMLH0A0HYM2`, or name a licensed route with its storage clause. Values remain withheld until then.
5. **F10 equity instrument:** approve a QQQ official-close source with split history as known at the cutoff, or approve a separately labelled NDX amendment; the existing NAS100 quote is not approved as a substitute.
6. **F23/F24 historical schedule:** only if the archive inventory proves incomplete, decide between a licensed historical schedule and accepting no coverage for those categories.
7. **PA-6 / PA-7:** import the USD-L1 workflows into n8n Cloud and relay the Astra pack by hand. Both are owner-only actions; no credentials or transport exist in this checkout.
8. **BT-106:** state whether any use beyond research is intended in this phase, so the rights position is recorded as intended rather than left open.

## 5. BT001 versus BT002 comparison rule

For any eventual BT001 versus BT002 comparison, use the same session dates, markets, outcomes and scoring rules for both arms. Keep partial-input days, calendar-blocked days and model abstentions visible in the coverage block; do not fold them into the paired denominator or drop them. Report the exact paired denominator and the rule that formed it before claiming an improvement.

The committed `fair-comparison-v1.json` is the existing benchmark for that rule: 486 shared sessions (2024-12-02 to 2026-10-12), three scoring markets (EURUSD, NAS100, XAUUSD), 1,458 scoring market-mornings, 455 paired market-mornings and 1,003 excluded; BT001 53.41% and the earlier research replay 52.97%, difference -0.44 pp, 95% interval -4.15 to +3.27 pp, McNemar exact p = 0.91. The v8 50.46% figure cannot be substituted into that table until a fresh same-denominator comparison is published and the paired denominator is stated.
