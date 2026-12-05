# Trading Model SOP &mdash; visual draft for approval

This folder holds the owner-facing, illustrated rulebook for the three live models, its
editable source, and the build that turns one into the other.

| file | what it is |
| --- | --- |
| `trade-model-sop.html` | **The editable source.** Text, page layout and every chart's numbers live here. |
| `Trading_Model_SOP_Draft_for_Approval_v1.0_20261205.pdf` | **The deliverable.** The rendered 30-page A4 document. |
| `scripts/build-trade-model-sop-pdf.js` | The reproducible build: HTML &rarr; Chromium &rarr; PDF, with layout guards. |

The PDF is committed, so it is served by GitHub Pages from this repository like any other
file: `https://kevincreedycars-debug.github.io/trading-agent-dashboard/docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.0_20261205.pdf`

## Rebuilding

```bash
npm run playwright:install   # once, if Chromium is not already on the machine
npm run sop:pdf              # writes the PDF beside the source
```

Optional flags, for reviewing rather than shipping:

```bash
node scripts/build-trade-model-sop-pdf.js --png .local/sop-preview --report .local/sop-build.json
```

`--png <dir>` writes one PNG per page, which is how the pages were inspected; `--report <file>`
writes the build's own JSON. Keep both under `.local/`, which is ignored.

## What the build refuses to do

The build fails, and writes no PDF, if:

- any page's content is taller or wider than its A4 box;
- any page's content runs into the footer band;
- any chart failed to draw, or drew smaller than 100&times;100 px;
- the file it wrote does not begin with `%PDF-`.

That is deliberate: a clipped page or a half-drawn chart is a defect the owner should never
have to find.

## How to edit it

- **Text and layout.** Each `<section class="page">` is exactly one A4 page. Adding a page means
  adding a section; the footer's "Page _n_ of _m_" is computed at render time, so nothing needs
  renumbering by hand. The Contents page holds the section page ranges &mdash; update those if
  pages move.
- **Charts.** Every chart is inline SVG drawn from the `SCENES` object near the end of the file:
  candles as `[open, high, low, close]`, the level, the straight lines (entry, stop, target),
  numbered events, markers and a stepped stop path. There are no images and no randomness, so
  the same numbers always produce the same chart. The renderer is `candleChart()` in the same
  block. A chart's caption defaults to the "Illustrative example" line.
- **Consistency.** Prices are round by design: a made-up two-decimal instrument at a 100.00 level
  in the entry examples, and a five-decimal currency-style instrument in the money example.

## What this document is, and is not

It is a teaching copy of the rulebook for approval. It is **not** the normative technical
reference: that is [`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md), which stays authoritative
until the owner approves this version. Nothing in this folder changes a strategy, a
configuration or a running process.

Section 7 lists the six decisions that need the owner's word before anything is reconciled:

1. The lane 1 versus lane 2 re-entry window (page 24 shows both readings of one morning).
2. Whether a stop-out ends a level on the called lanes, as it does on the blind lane.
3. The twice-the-risk trigger measured from the order price while the floor is measured from the fill.
4. No timed expiry on any order.
5. No daily cap on any lane.
6. The trail staying in the rulebook on FTMO 2, where the target normally answers the trade first.

## Known limits of the evidence

The document says so on its last page, and it is worth repeating here: no live trade has yet
been stopped at the small-profit floor, so the broker's acceptance of such a move and the
realised net after costs are not yet observed facts.
