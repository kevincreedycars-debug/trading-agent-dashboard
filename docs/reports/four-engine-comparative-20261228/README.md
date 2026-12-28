# Four-Engine Comparative Backtest Report — review copy v1.0

> Rebuilt as **v1.1** from the sealed 2026-12-28 Data Gatherer package: see
> `four-engine-comparative-report-v1.1.pdf`, `four-engine-comparative-report-v1.1.html` and `evidence-v1.1/`, built by
> `scripts/build_four_engine_report_v11.js`. The v1.0 files below are untouched.

Issued 28 December 2026 by the dashboard design lane. Research only: status `REVIEW COPY`, not an owner-approved
reference. Nothing here calls a model, runs a workflow, changes a data file, changes a published figure or edits the
Coordinator's dashboard.

## What is here

| File | What it is |
| --- | --- |
| `four-engine-comparative-report-v1.0.pdf` | The report: 11 A4 portrait pages, rendered from the HTML below by Chromium print |
| `four-engine-comparative-report.html` | The editable source of truth — every figure generated from committed artefacts, no figure typed by hand |
| `theme.json` | The measured Trading PDF Publisher house style (Trading Model SOP v1.9 tokens) copied for this report; four series colours added |
| `evidence/build-report.json` | Last build: page IDs, HTML and PDF bytes and digests, pinned sources, `problems` must be `[]` |
| `evidence/pages/page-NN.png` | One render per page, written by the build |
| `../../../scripts/build_four_engine_report.js` | The builder; `--check` verifies this copy byte for byte |
| `../../../scripts/four_engine_report/` | Its modules: `sources.js` (pins), `theme.js`, `format.js`, `charts.js`, `pagekit.js`, `pages_*.js` |
| `../../../tests/four_engine_report.test.js` | Guards: the report's figures still match the artefacts and the PDF is the one the evidence names |

## The eleven pages

| Page | Title | Filled with |
| --- | --- | --- |
| FEC-01 | Executive scorecard: four engines on one contract | Directional and approved-day DXY accuracy, trade approvals, and the engine's own L2L execution |
| FEC-02 | Directional performance: DXY and four traded markets | Calls (bullish/bearish), hit/miss, NO_CALL and accuracy, each with its denominator |
| FEC-03 | Fair same-day comparison: ten cohorts, 88 union | The ten balanced 32/32 cohorts and the 88-session union: engine against the Astra V2 cohort arm |
| FEC-04 | Conviction performance: two scales, kept apart | Rulebook band (engine, V1) and analyst conviction (V2 arms); approved days; what is uncalibrated or unavailable |
| FEC-05 | Full L2L 5R: mechanics on one archived ladder | The engine's 41-session simulation, pooled and per market; the four-engine × two-gate frame; the second source apart |
| FEC-06 | Half L2L 3R: midpoints and a 3R target | The same, on the derived midpoint grid |
| FEC-07 | Equity curves: same window, same starting R | Pooled and per-market cumulative-R curves at 100 units start; windows kept apart |
| FEC-08 | Trade validation: marks on the archived ladder | Four representative paths (a win and a loss per rule) on the archived ladder, with grid provenance |
| FEC-09 | Validation scorecard: proved, pending, replacement | What is verified, what waits, and the replacement verdict (No) |
| FEC-10 | Method and definitions: the contract behind every figure | The words, polarity, flat bands, frames, and what is not claimed |
| FEC-11 | Template status: what is filled and what waits | The six cells awaiting the Data Gatherer and the pinned source register |

## What is verified and what waits

Verified from committed artefacts: the four engines' published directional figures (engine 521-session window; Astra V1
20-morning diagnostic; Astra V2 54 balanced and 64 extended; Astra V2 cohort 88-morning union and ten paired cohorts);
conviction bands; approved-day hit rates where published; the engine's Phase 22 Full 5R and Half L2L 3R simulations on
41 ladder-eligible sessions, primary FTMO ticks and the OANDA second source filed apart; the archived ladder snapshot.

Awaiting the Data Gatherer (each marked `awaiting` on its page, no estimate substituted): expanded L2L execution for the
challengers (both gates, pooled and per market); same-frame re-scoring of V1 (16 exposed mornings) and V2 (64 exposed) on
the ten cohorts and the 88 union; the engine's native-approval L2L arm on the 41 ladder sessions; engine approved-day
accuracy on the 521-session window; trade performance by conviction band; challenger equity curves. The Astra V3
all-25-factor evaluation is specified and PREPARED_NOT_RUN — separate from this report and not executed.

## Rebuild and check

```bash
node scripts/build_four_engine_report.js                 # write HTML, PDF, evidence and page renders
node scripts/build_four_engine_report.js --check         # verify the committed copy byte for byte
node --test tests/four_engine_report.test.js             # the report's guards
```

The v1.1 rebuild has its own builder, evidence folder and guards, and reads only the sealed 2026-12-28 package
(`FOUR_ENGINE_SEALED_DIR` points the build at a copy of it elsewhere):

```bash
node scripts/build_four_engine_report_v11.js             # write the v1.1 HTML, PDF, evidence-v1.1 and page renders
node scripts/build_four_engine_report_v11.js --check     # verify the committed v1.1 copy byte for byte
node --test tests/four_engine_report_v11.test.js         # the rebuild's ten guards
```

The builder reads nine committed artefacts and refuses to build on a digest mismatch. The challenger arms
(`usd-llm-challenger-v2-results-v1.json`, `usd-llm-challenger-v2-report.json`, `usd-llm-challenger-v2-l2l-results.json`,
`usd-llm-challenger-v2-cohort-results-v1.json`, `usd-llm-challenger-v2-cohort-assessment-export.json`) are read from
`origin/research/usd-llm-challenger-v1-20261227` at their pinned digests until they are merged to main, and from the
checkout first once they are. Fetch the ref with
`git fetch origin research/usd-llm-challenger-v1-20261227:refs/remotes/origin/research/usd-llm-challenger-v1-20261227`.

## Publication path for the Coordinator

- Repository path: `docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.0.pdf`
- Once merged to `main`, the project's GitHub Pages site serves the same path:
  `https://kevincreedycars-debug.github.io/trading-agent-dashboard/docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.0.pdf`
- This report adds no link to any dashboard page and changes no dashboard file. Wiring a link from `backtest-results.html`
  is the Coordinator's step; the dashboard pages are not touched here.

## Standing

Review copy. Research only — no edge, no approval, no rule or model change, no position or order. The challenger results
stay DIAGNOSTIC_ONLY; the engine's sealed record, seal and four-condition report are unchanged. The owner approves a
particular version before it becomes the reference for the next phase.
