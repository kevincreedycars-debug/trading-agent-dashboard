# Trading Model SOP &mdash; visual draft for approval

This folder holds the owner-facing, illustrated rulebook for the three live models, its
editable source, and the build that turns one into the other.

| file | what it is |
| --- | --- |
| `trade-model-sop.html` | **The editable source.** Text, page layout and every chart's numbers live here. |
| `Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf` | **The deliverable.** The rendered 32-page A4 document, revised after the owner's review of 1.0. |
| `Trading_Model_SOP_Draft_for_Approval_v1.0_20261205.pdf` | Version 1.0, kept unchanged as the record of what was first reviewed. |
| `scripts/build-trade-model-sop-pdf.js` | The reproducible build: HTML &rarr; Chromium &rarr; PDF, with layout guards. |

The PDF is committed, so it is served by GitHub Pages from this repository like any other
file: `https://kevincreedycars-debug.github.io/trading-agent-dashboard/docs/live-trading/sop/Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf`

## What changed in 1.1, and why

The owner reviewed 1.0 on 5 December 2026 and accepted it apart from the changes below. Each one is recorded, dated, in
[`../TRADE_MODEL_SOP.md`](../TRADE_MODEL_SOP.md) §4.5, marked as intent rather than deployment.

1. **FTMO 1 is named the reference model.** FTMO 2 uses the same entry and re-entry rule on its half grid, with no
   separate crossing-after-exit window. Page 24, which used to show the two lanes reading one morning differently, now
   shows the single rule; the lane-1-versus-lane-2 decision is withdrawn.
2. **FTMO 2's stop steps are 1R and 1.5R** in its own R, with the trailing distance halved to match. Two pages were
   added to section 6: page 26 for those rungs and their chart, page 27 for the FTMO 1 / FTMO 2 price comparison and the
   one question the word "half" still leaves open (decision A, the trailing distance).
3. **The numbered chart markers are lighter**: the numerals inside the gold circles are drawn at normal weight with no
   white outline, so they read at viewing size instead of thickening into blobs. Nothing else about the style moved.

Pages 30&ndash;32 carry the revised checklist and decisions: A (FTMO 2's trailing distance), B (does a stop-out end a
level), C (trigger from the order price, floor from the fill), D (no timed expiry), E (no daily cap).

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

**The rebuild is content-identical, not byte-identical.** Chromium stamps a creation instant and a
document id into the file, so two builds of the same source differ in their sha256 while every page
stays the same. The hash below therefore identifies *the committed file*, and a published copy is
checked by comparing it with that committed file rather than with a fresh build:

```text
Trading_Model_SOP_Draft_for_Approval_v1.1_20261205.pdf
32 pages, 3,712,458 bytes, sha256 2087c94537f5426aeb20ab7d2cea20767a2bea97566a4595d2a1547c616e64ca
```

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

Section 7 lists the decisions that need the owner's word before anything is reconciled:

1. **A. FTMO 2's trailing distance:** 1.5R in its own R (page 27), or half of FTMO 1's price distance?
2. **B.** Whether a stop-out ends a level on the called lanes, as it does on the blind lane.
3. **C.** The trigger measured from the order price while the floor is measured from the fill.
4. **D.** No timed expiry on any order.
5. **E.** No daily cap on any lane.

Settled at the review of 5 December 2026 and no longer asked: the lane 1 versus lane 2 re-entry window (FTMO 1 is the
reference and both called lanes follow it), and whether FTMO 2's trail is reachable at all (its activation is now 1.5R,
below the 3R target).

## Known limits of the evidence

The document says so on its last page, and it is worth repeating here: no live trade has yet
been stopped at the small-profit floor, so the broker's acceptance of such a move and the
realised net after costs are not yet observed facts.
