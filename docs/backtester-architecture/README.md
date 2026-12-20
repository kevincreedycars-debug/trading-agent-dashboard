# Backtest Engine architecture — source of truth

The user manual and source of truth for the Backtest Engine, its evidence, and the scripts that regenerate both.

| File | What it is |
| --- | --- |
| `backtest-engine-architecture-v2.0.html` | **The SSOT.** Thirty landscape pages: a main guide for the reader, then the appendices an implementer needs. Version 2.0. |
| `backtest-engine-architecture-v2.0.pdf` | The rendered manual: A4 landscape, 30 pages, byte-for-byte reproducible from the HTML. |
| `backtest-engine-architecture-v1.0.html` / `.pdf` | **History, unchanged.** The fourteen-page technical document (version 1.1 inside the file) that v2.0 was rewritten from. |
| `evidence/shots.json` | Every figure: file, URL, selector, clip, crop note and timestamp. Re-take a capture from this alone. |
| `evidence/states.json` | The live page's own words at capture time — the sentences the manual quotes. |
| `evidence/baseline.json` | The source baseline: commit, live responses, published run count, manifest pin, deployed bundle. |
| `evidence/claims-v2.0.json` | The last claims check: all 44 numbers the manual prints, the file each was read from, and every cited board card. |
| `evidence/pdf-report-v2.0.json` | The last build report: page count, figure sizes, `problems` (must be empty) and the PDF digest. |
| `evidence/pages-v2.0/page-NN.png` | One image per page of the current PDF, written by the build, for review. |
| `evidence/01…07-*.png` | The seven captures the manual is allowed to call photographs. Everything else is drawn and labelled as drawn. |

## Rebuild

```bash
node scripts/build-backtest-engine-architecture-pdf.js \
  --png docs/backtester-architecture/evidence/pages-v2.0 \
  --report docs/backtester-architecture/evidence/pdf-report-v2.0.json
node scripts/check-backtest-engine-manual-claims.js \
  --report docs/backtester-architecture/evidence/claims-v2.0.json
```

The build refuses to be called clean while any page overflows or runs into its footer:
`problems` in the report must be `[]` and `status` must be `ok`. The claims check refuses to be
called clean while any number in the manual disagrees with the artefact that publishes it, or while
a task-board card the manual cites no longer exists.

To rebuild the older document, pass it explicitly:
`node scripts/build-backtest-engine-architecture-pdf.js --source docs/backtester-architecture/backtest-engine-architecture-v1.0.html --out <pdf>`.

## What the manual states, and how to check it

Every numeric claim is attributed to a committed artefact rather than to prose, so a reader can
re-read the source instead of trusting a sentence. `scripts/check-backtest-engine-manual-claims.js`
does exactly that, claim by claim:

- the period, its coverage and the 521-session accounting — `data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json`
- readiness and the blocked gate — `data/usd-layer1-backtester/input-status-v1.json`,
  `data/usd-layer1-backtester/market-readiness-v1.json`
- the delivered dataset and its refusal — `data/usd-layer1-inputs/gatherer-delivery-note-v1.json`
- the identity the page and the engine share — `backtester/assets/component-requirements.register.json`
- the published register — `data/usd-layer1-backtester/engine-runs/index.json`
- the open items the manual names — `data/backtest-engine-board/lanes/*.json`

Where a surface could not be observed, the manual says so and draws nothing; Appendix 4 lists the
three surfaces left undrawn and why. `tests/backtest_engine_manual.test.js` holds the manual to its
own promises: thirty closed pages, thirteen captioned figures, no identifiers in the main guide, one
Appendix 3 row per green box, and the claims check passing.

The other side of the boundary — how the gatherer builds and seals the dataset this engine reads, and
why it refuses to hand over one it cannot vouch for — is the
[Data Gathering manual](../data-gatherer/data-gathering-manual-v1.pdf), built and checked by
`npm run build:data-gathering-manual` and `npm run check:data-gathering-manual`.

