# Backtest Engine architecture — source of truth

The reconciled architecture document for the Backtest Engine, its evidence and the
scripts that regenerate both.

| File | What it is |
| --- | --- |
| `backtest-engine-architecture-v1.0.html` | **The SSOT.** 14 landscape pages, built to be read on screen and printed. Version 1.1. |
| `backtest-engine-architecture-v1.0.pdf` | The rendered document: A4 landscape, 14 pages, byte-for-byte reproducible from the HTML. |
| `evidence/shots.json` | Every figure: file, URL, selector, clip, crop note and timestamp. Re-take a capture from this alone. |
| `evidence/states.json` | The live page's own words at capture time — the sentences the document quotes. |
| `evidence/baseline.json` | The source baseline: commit, live responses, published run count, manifest pin, deployed bundle. |
| `evidence/pdf-report.json` | The last build report: page count, figure sizes, `problems` (must be empty) and the PDF digest. |
| `evidence/01…07-*.png` | The seven captures the document is allowed to call photographs. Everything else is drawn or left undrawn on purpose. |

## Rebuild

```bash
node scripts/record-backtest-engine-architecture-baseline.js   # refresh evidence/baseline.json
node scripts/capture-backtest-engine-architecture-shots.js     # refresh evidence/01…07 + shots.json
node scripts/build-backtest-engine-architecture-pdf.js \
  --report docs/backtester-architecture/evidence/pdf-report.json
```

The build refuses to be called clean while any page overflows or runs into its footer:
`problems` in the report must be `[]` and `status` must be `ok`. Add `--png <dir>` to
write per-page images as well.

## What the document states, and how to check it

Every numeric claim is attributed to a committed artefact rather than to prose, so a
reader can re-read the source instead of trusting a sentence:

- readiness and the blocked gate — `data/usd-layer1-backtester/input-status-v1.json`,
  `data/usd-layer1-backtester/market-readiness-v1.json`
- the 521-session accounting — `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`
- the deployed boundary — `data/usd-layer1-backtester/n8n/cloud-deployed-source-20261210.json`,
  `data/usd-layer1-backtester/n8n/cloud-parity-readback-20261210.json`
- the published register — `data/usd-layer1-backtester/engine-runs/index.json`
- the delivery note and registers — `data/usd-layer1-inputs/gatherer-delivery-note-v1.json`,
  `backtester/assets/component-requirements.register.json`,
  `backtester/assets/backtest-engine-v2.manifest.json`
- the engine and its module catalogue — `lib/layer1_backtesting/engine.js`,
  `lib/layer1_backtesting/test_modules.js`
- the assignment and its requirements — `docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/`

Where a surface could not be observed, the document says so and draws nothing;
§14 lists the three surfaces left undrawn and why.
