# Four-Engine Comparative Backtest Report — review copy v1.1 (rebuild), 28 December 2026

The v1.0 copy in `docs/reports/four-engine-comparative-20261228/` was rejected as a decision document: eleven pages
carried six `awaiting` cells, and the figures behind them were read from artefacts on different frames. This rebuild
answers the same four owner questions in eight pages from **one** source — the Data Gatherer's sealed package of
28 December 2026 — and leaves every v1.0 file exactly as it was.

## What was delivered

| File | What it is |
| --- | --- |
| `docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.1.pdf` | The rebuild: 8 A4 portrait pages, Chromium print, zero margins |
| `docs/reports/four-engine-comparative-20261228/four-engine-comparative-report-v1.1.html` | Its source of truth — every figure generated from the sealed JSON |
| `docs/reports/four-engine-comparative-20261228/evidence-v1.1/build-report.json` | Build record: page IDs, HTML and PDF bytes and digests, the seven pins, the re-run checks, `problems: []` |
| `docs/reports/four-engine-comparative-20261228/evidence-v1.1/pages/page-0N.png` | One render per page |
| `scripts/build_four_engine_report_v11.js` | The builder; `--check` verifies the committed copy byte for byte |
| `scripts/four_engine_report/{sources,view,pagekit,pages}_v11*.js` | Its modules; the theme, the formatting helpers, the charts and the page ID contract are shared with v1.0 |
| `tests/four_engine_report_v11.test.js` | 10 guards (below) |

Bytes and digests of the PDF and HTML are in `evidence-v1.1/build-report.json`; the PDF digest changes with each
Chromium print, so the record is the authority rather than this note.

## The eight pages

| Page | Question answered |
| --- | --- |
| FEC-R01 | The answer: no separable winner, and of the eight execution arms only one ends above zero |
| FEC-R02 | Cross-market: the DXY order does not carry into a stable ranking |
| FEC-R03 | Strength labels: three scales, none harmonised, and the top band is not the best |
| FEC-R04 | Execution on the identical 88 sessions: one frozen rule geometry, two gates, one positive 5R arm |
| FEC-R05 | Where the R came from: paths, venues and the four traded markets |
| FEC-R06 | Reconciliation: 507 calls, 455 strict, two different 455s, the 14-call archive gap, F7/F8 |
| FEC-R07 | Integrity: sixteen identities re-run, eleven compatibility gaps left as found |
| FEC-R08 | Limits, what is not claimed, and the seven sealed files behind every figure |

## Sources (pinned at build time, checked on every build)

Seven JSON files at `D:/trading-agent-data-gatherer/.local/comparative-evidence-20261228`, each hashed on the way in:
the evidence summary (1,352,884 B), directional ledger (985,547 B), execution ledger (13,106,423 B), session ledger
(724,822 B), trade ledger (6,817,814 B), F7/F8 counterfactual (5,073 B) and armed counts (902,537 B). Three are parsed
for figures — summary, execution ledger, counterfactual; the other four are verified, pinned and cited. A missing file
or a digest that disagrees stops the build before a byte is rendered, and the summary's own hand-off register must name
the same files at the same digests.

## Guards (`tests/four_engine_report_v11.test.js`, 10, all pass)

Fresh render equals the committed HTML byte for byte; eight pages FEC-R01…R08 with their furniture, REVIEW COPY badge
and footer; the 88-session accuracies and the Wilson non-separation on both frames and all five markets; the execution
anchors (A −19.90 R / 152 orders, B +4.39 R / 149, C −9.23 R / 141, D −47.20 R / 132, C 3R at OANDA +1.09 R / 156) and
the four positive arms of forty; 507 / 455 / 455 with the 14-call archive gap and its 2.82 %; the six positive cells on
the 521-session window and the page printing those six and no more; the seven pins and which three are parsed; refusal
on a tampered or missing sealed file; the evidence report's digests and page IDs; `--check` passes.

## What the rebuild says, in one line

On the identical 88-session union the four engines' DXY accuracies run from 42.19 % to 49.35 %, no engine's Wilson 95 %
lower bound clears another's point accuracy on any of the five markets, and on the sealed execution ledger only B's 5R
FTMO arm ends above zero (+4.39 R over 149 orders); the engine's own gate still takes 152 orders for −19.90 R. No
engine is separable, no rule or model is approved, and nothing here is an edge claim.

## Next

The Coordinator chooses the reference for the next phase from this evidence; the v1.0 file set is untouched and stays
where it was.
