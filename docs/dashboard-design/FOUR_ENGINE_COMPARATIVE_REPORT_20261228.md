# Four-Engine Comparative Backtest Report — review copy v1.0, 28 December 2026

Prepared by the dashboard design lane in an isolated worktree on the live tip, without touching the Coordinator's
dashboard, the Trading PDF Publisher harness or any data file. Research only: the copy is a review copy and carries no
approval, no edge and no verdict on the model beyond what the committed artefacts verify.

## What was delivered

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.0.pdf` | see `evidence/build-report.json` | see `evidence/build-report.json` |
| `docs/reports/four-engine-comparative-20261228/four-engine-comparative-report.html` | see `evidence/build-report.json` | see `evidence/build-report.json` |

- `docs/reports/four-engine-comparative-20261228/README.md` — what it is, what waits, how to rebuild, the publication
  path and link for the Coordinator.
- `docs/reports/four-engine-comparative-20261228/theme.json` — the measured Trading PDF Publisher house style (Trading
  Model SOP v1.9 tokens), copied; four engine series colours added (ink, purple, blue, teal).
- `scripts/build_four_engine_report.js` and `scripts/four_engine_report/` — the builder (Chromium print, page audit,
  pinned source digests, `--check`, page renders) and its modules.
- `tests/four_engine_report.test.js` — 7 guards: fresh render equals the committed HTML; eleven pages with their own
  furniture and REVIEW COPY badge; every headline figure equals the artefact; awaiting cells count; theme tokens;
  evidence report digests; `--check` passes.
- `docs/reports/four-engine-comparative-20261228/evidence/` — build report (`status ok`, `problems []`), HTML and PDF
  digests, page renders `pages/page-01.png` … `page-11.png`.

## Design

House style: SOP v1.9 tokens (A4 portrait, 45.4 pt measure, Segoe UI, tracked 8.4 pt eyebrow, 15.6 pt title over a 1 pt
blue rule, 11.4 pt standfirst, status badge at top right, closing callout, evidence strip, 7.8 pt footer). Engine
colours, identical on every page: 25-factor engine ink `#1B2330`, Astra V1 purple `#5B3FD1`, Astra V2 blue `#1F5FA9`,
Astra V2 cohort teal `#0F766E`. Semantic green/red are used only for target and stop and for verified/awaiting states
(the word is always printed beside the colour). Charts are inline SVG drawn from the artefacts.

## Pages

| Page | Title | State |
| --- | --- | --- |
| FEC-01 | Executive scorecard: four engines on one contract | Directional and approved-day accuracy verified; challenger L2L awaiting |
| FEC-02 | Directional performance: DXY and four traded markets | Verified, own frames and paired |
| FEC-03 | Fair same-day comparison: ten cohorts, 88 union | Engine vs cohort arm verified; V1/V2 re-scoring awaiting |
| FEC-04 | Conviction performance: two scales, kept apart | Bands verified on both scales; per-band trade performance awaiting |
| FEC-05 | Full L2L 5R: mechanics on one archived ladder | Engine verified; challengers awaiting; second source apart |
| FEC-06 | Half L2L 3R: midpoints and a 3R target | As FEC-05 on the derived grid |
| FEC-07 | Equity curves: same window, same starting R | Engine curves verified; challenger curves awaiting, own windows kept apart |
| FEC-08 | Trade validation: marks on the archived ladder | Four paths, archived and derived grid provenance, no candle invented |
| FEC-09 | Validation scorecard: proved, pending, replacement | Verdict: No replacement on the evidence available |
| FEC-10 | Method and definitions: the contract behind every figure | Reference |
| FEC-11 | Template status: what is filled and what waits | Six waiting cells mapped to pages; pinned source register |

## Sources (pinned at build time, checked on every build)

Read from this checkout: four-condition report (39,254 B), Phase 22 execution results (1,466,379 B), Astra V1 diagnostic
(15,930 B), archived ladder snapshot (47,758 B). Read from `origin/research/usd-llm-challenger-v1-20261227` at commit
`114280436` until merged to main: Astra V2 results v1 (13,224 B), Astra V2 report (144,753 B), Astra V2 ladder
comparison (109,151 B), cohort results (311,602 B), cohort assessment export (216,909 B). The full digests are in
`scripts/four_engine_report/sources.js` and in `evidence/build-report.json`.

## What the report says, in one line

Signal quality is verified for all four engines on their own samples; the challenger is below the engine on DXY accuracy
on every same-morning frame (`-5.56` pp on 20, `-14.10` pp on 54, `-8.15` pp on 64, `-1.56` pp on 88), one traded
market favours the cohort arm on the 88 union, and no challenger has an L2L trade, R multiple or curve. The evidence
does not support a model replacement; nothing here changes the engine, the seal or the dashboard.

## Next

The Coordinator wires a link from `backtest-results.html` if wanted; the Data Gatherer's comparative statistics fill
the awaiting cells with no layout change; the Astra V3 all-25-factor evaluation stays PREPARED_NOT_RUN pending the
owner's go-ahead.
