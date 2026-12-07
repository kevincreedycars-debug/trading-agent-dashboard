# Coordinator handoff: the F3 model question, then the ZAR generator correction

**From:** historical data gatherer · **To:** coordinator · **Date:** 2026-12-08
**Subject, part 1:** the selected USD 25-factor research requirement includes F3, but the currently
named executable model has no bound F3 mechanism. Parts 1 and 2 are deliberately one handoff: part 2's
edits land in files whose ownership part 1 decides.

No collection, no calculation and no storage write is requested or performed by this note. The German
history was fetched once, on 2026-12-07, and is not to be fetched again.

## 0. Ask first: reconcile the intended 25-factor model with its executable implementation

| | |
|---|---|
| **What the requirement says** | The selected research requirement is a **USD 25-factor** book over `USD-L1-LONDON-PIT-CONDITIONAL`, 2024-12-02 .. 2026-11-30, 521 session starts. **F3** (`rates.relative-front-end-delta`, the US-DE 2Y spread delta) is one of those 25. It has not been dropped, silently excluded, or replaced. |
| **What the executable model contains** | The feed's named model `usd-layer1-challenger-v1` implements **nine** mechanisms and no spread mechanism. Its own text records F3's spread as *missing data* and says the factor is no longer read through EUR/USD. It reads no German leg at all. |
| **Why RG-1 does not close the gap** | `RG1` exists in `backtester/lib/usd_layer1_backtester/rule_wiring.js`, which describes itself as *experimental, for the intended USD model* and says *nothing here votes in the published challenger*. `config/usd_l1_decision_rules_v1.json` names RG-5, RG-3, RG-2, RG-4 and RG-8 and never RG-1. `config/usd_l1_factor_rulebook_v1.json` carries no model id and attributes the sign-only choice to RG-1 by date only, on F2's row. `backtester/packages/USD-L1-25F-H1-v0.1.0` computes its own spread vote with a 5 bp threshold and calls those two config files *the old experiment*. **RG-1 is not explicitly bound to the selected model, so it must not be run as that model's F3 calculation.** |
| **What is being asked** | 1. Reconcile the **intended 25-factor model** with the **executable implementation**: which of the 25 does the named model actually read, and is F3 intended to be read by it at all? 2. If it is, **name the owner of the missing calculation definition** — who binds RG-1 and the rulebook to a named model version, and in which artefact that binding becomes checkable before any value is computed. |
| **What must not happen instead** | Silently adding RG-1 to the model; changing the model id to one that happens to contain a spread; substituting the H1 package (a different, older book with a 62-requirement register of its own); or shrinking the requirement set to the nine mechanisms that already exist. Each of those answers the paperwork question by changing the question. |
| **What does not block** | Collection of **independently specified raw inputs** for the intended 25-factor backtest. Owner questions `Q1`-`Q5` in `v0.1.2/inventory/usd-25f-source-research-20261207.json` gate specific routes, and `Q5` says in terms that the open model clocks *none blocks a source test*. Sources that need no owner permission and spend no credit (routes `S4` Cboe and `S8` NY Fed ACM) are being worked now, by the two pilot workers, while this question is open. |
| **Current F3 position** | Collected raw data: 521 of 521 session starts usable, duplicate rows reconciled, source decided (D6 = ZAR). Blocked on `input_verification` (availability before each 05:00 London cutoff unverified; no established historical vintage) and on `model_binding` (above). Not verified, not engine-ready, not excluded, timestamps not invented. See `f3_closure_20261208` in the collection record. |

**Ownership and scope check before part 2.** The ZAR correction below touches `lib/layer1_backtesting/h1_acquire.js`
and `lib/layer1_backtesting/h1_coverage.js`, which are **H1-named shared files**: `h1_acquire.js#SOURCES` is also
what `scripts/build_usd_l1_input_contract.js` reads, so a change there re-describes the contract for every model
that reads it, not just H1. Before editing either file the coordinator should decide, and record:

1. whether the contract generator should keep reading a file named for another package at all (the alternative is
   a contract-side source table, not an edit to H1's), and
2. whether H1's own 62-requirement register (`v0.1.2/requirements.register.json`) needs a matching note, because
   the file being corrected belongs to that package's paperwork.

Until that is decided the identity correction is **named, not performed**: no H1-named file, no shared generator
and no generated contract was edited by this pass.

## Part 2 — the ZAR generator correction

`data/usd-layer1-inputs/contract-v1.json` still describes the German leg as a Svensson zero-coupon spot
(`D.I.ZST…`) although the owner's decision **D6** selected the annual-coupon derived yield (`D.I.ZAR…`). The
correction is a generator change, not a hand edit of the generated file. It is recorded as
`action_for_the_coordinator` in `acquisition/samples/bundesbank-german-2y-collection-record-20261207.json`
(decision block, `reconciliation_named_not_performed[0]`), and it is subject to the ownership check above.

## 1. What is wrong, and where it comes from

`data/usd-layer1-inputs/contract-v1.json` is generated by `scripts/build_usd_l1_input_contract.js`,
which reads its per-input descriptions from `lib/layer1_backtesting/h1_acquire.js#SOURCES`. Both
carry the pre-decision ZST literals, so the contract cannot be fixed by editing the JSON: the next
build would overwrite it.

Generated lines that are stale today (each says some form of "Svensson zero-coupon spot" plus the
`D.I.ZST…` instrument):

| file | line | field |
| --- | --- | --- |
| `data/usd-layer1-inputs/contract-v1.json` | 187 | `label` |
| | 189 | `instrument` |
| | 200 | `urls[0]` |
| | 204 | `clock.statement` |
| | 224 | `derived_us_de_2y_spread.instrument` |
| | 236 | `derived_us_de_2y_spread.urls[0]` |

## 2. The generator edits (exact literals)

**(a) `lib/layer1_backtesting/h1_acquire.js`, `SOURCES.spread` (around line 404):**

```diff
-    required: "H.15 DGS2 minus Bundesbank Svensson 2.0-year zero-coupon spot, five common intervals in bp",
+    required: "H.15 DGS2 minus Bundesbank BBSIS 2.0-year annual-coupon derived yield (ZAR), five common intervals in bp",
-    series: "H.15 RIFLGFCY02_N.B and Bundesbank BBSIS 2.0-year Svensson spot",
+    series: "H.15 RIFLGFCY02_N.B and Bundesbank BBSIS 2.0-year derived yield (annual coupon)",
     fetch: [ …, {
-        url:
-          "https://api.statistiken.bundesbank.de/rest/download/BBSIS/" +
-          "D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A?format=csv&lang=en",
+        url:
+          "https://api.statistiken.bundesbank.de/rest/download/BBSIS/" +
+          "D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A?format=csv&lang=en",
         file: "bundesbank-bbsis-2y.csv",
     } ],
```

In the same block, `clock.statement` opens "The Bundesbank serves the daily Svensson curve with its
own `last update` stamp" and cites the 2026-11-20 read of `2026-11-19 12:22:17`. Change the wording
from "daily Svensson curve" to "daily yield curve", and re-state the observed stamp on the **decided**
series, which is the 2026-12-07 read: `last update,2026-12-07 12:18:17` (Europe/Berlin), with the
same-day observation present in the same file. **Keep the bound itself** (`published: [23, 59]`,
`published_lag_days: 1`, "a value dated T is treated as available only at 23:59 Europe/Berlin on
T+1") and recompute `margin_over_observed_update_hours` from the new stamp instead of copying
35.62 hours.

**(b) `scripts/build_usd_l1_input_contract.js`:**

```diff
   {
     id: "bundesbank_bbsis_2y",
-    label: "German 2-year Svensson zero-coupon spot",
+    label: "German 2-year derived yield, annual coupon (ZAR)",
     source: "Deutsche Bundesbank BBSIS",
-    instrument: "D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (2.0-year)",
+    instrument: "D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (2.0-year)",
     …
   },
   {
     id: "derived_us_de_2y_spread",
     label: "US minus Germany 2-year spread",
     source: "derived from h15_dgs2 and bundesbank_bbsis_2y",
-    instrument: "DGS2 minus Bundesbank Svensson 2.0-year spot",
+    instrument: "DGS2 minus Bundesbank 2.0-year derived yield (annual coupon, ZAR)",
```

`urls` needs no edit in (b): it is filtered from `SOURCES.spread.fetch` on `includes("bundesbank")`,
so (a) moves the URL.

**(c) `lib/layer1_backtesting/h1_coverage.js` (prose only, lines 101 and 114):** "DGS2 minus DE
sovereign Svensson 2.0-year zero-coupon spot" and "Bundesbank BBSIS 2.0-year Svensson zero-coupon
spot histories" describe the German leg the same stale way. Update the wording to the derived
yield; do not touch the operands or the five-common-date rule.

## 3. What must **not** change

- **The convention must not be smoothed over.** The decided series is annual-coupon and
  model-derived; DGS2 is a semi-annual par constant maturity. The new label has to keep saying so,
  and no conversion or re-basing may be introduced to make the two look identical.
- **The clock must not be strengthened.** No publication instant was found for the backtest window:
  the Bundesbank statistical release calendar is issue-level, date-only and holds no entry for
  2024-11-01..2025-01-31 (a filtered query returns 0 results), the BBSIS dataflow and its DSD carry
  no annotation, and the API's vintage parameters apply to real-time flows only. The conservative
  T+1 bound stays exactly as it is.
- **Leave the historical ZST records alone.** `acquisition/samples/bundesbank-german-2y-sample.json`
  and `bundesbank-german-2y-convention-sample.json` are the 2026-12-01 ZST evidence, and
  `tests/data_gatherer_package.test.js:197` asserts that sample's `D.I.ZST…` key. The decision text
  and feed words that quote ZST as the **rejected** option (`scripts/build_usd_25f_collection_feed.js`
  lines 184, 213 and 216, and the feed's `decision.options`) are correct as history and stay.
- **No recollect.** `backtester/importers/germany_2y/import_germany_2y.js` already defaults to the
  ZAR URL; nothing in the importer needs this change.

## 4. Regenerate, then re-read

```
node scripts/build_usd_l1_input_contract.js          # or: npm run input:contract
node scripts/build_usd_l1_input_contract.js --check  # or: npm run input:contract:check
node --test tests/usd_l1_input_contract.test.js tests/h1_acquire.test.js tests/h1_evidence.test.js tests/input_validation.test.js
```

`h1_coverage.js` is exercised through `tests/h1_evidence.test.js`, `tests/input_validation.test.js`,
`tests/h1_acquire.test.js` and `tests/backtesting_screen.test.js` (it has no test file of its own);
`tests/backtesting_screen.test.js` also rebuilds the screen that quotes these words, so run it if any
of its text changes.

The build writes `contract-v1.json` **and** `window-v1.json`; both carry digests of their inputs, so
both move together. Then re-read the spread row:

```
node -e "const c=require('./data/usd-layer1-inputs/contract-v1.json'); const s=c.series.find(x=>x.id==='bundesbank_bbsis_2y'); const d=c.series.find(x=>x.id==='derived_us_de_2y_spread'); console.log(s.label, s.instrument, s.urls, d.instrument, d.urls, s.clock && s.clock.published_lag_days)"
```

Expected: `ZAR` in both instruments, the `…/rest/download/BBSIS/D.I.ZAR…` URL, the label naming the
annual coupon, and `published_lag_days` still `1`.

## 5. What this correction does not do

It does not accept the source (storage, derived-reuse and redistribution terms are still
unrecorded), it does not establish the publication clock, and it does not bind RG-1 or the 25-row
rulebook to the selected model — `astra_followup_20261208.model_binding` in the collection record
shows why that is a separate decision. No dashboard file is edited by this work.
