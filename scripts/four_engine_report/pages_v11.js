"use strict";
// The v1.1 document: eight pages rendered from the sealed 2026-12-28 Data Gatherer package.
//
// Nothing here reads the v1.0 artefacts: the pages are rebuilt from the sealed JSON and the theme tokens
// are shared unchanged, so the two reports can sit side by side without the new one inheriting a figure.

const { css, theme } = require("./theme");
const { buildView } = require("./view_v11");
const { TOTAL, VERSION, ISSUED } = require("./pagekit_v11");
const front = require("./pages_v11_front");
const mid = require("./pages_v11_mid");
const back = require("./pages_v11_back");

const TITLE = "Four-Engine Comparative Backtest Report — review copy v1.1, 28 December 2026";

function renderReport({ sealed, view }) {
  const V = view || buildView(sealed);
  const list = [
    front.page01(V), front.page02(V), front.page03(V),
    mid.page04(V), mid.page05(V), mid.page06(V),
    back.page07(V), back.page08(V)
  ];
  if (list.length !== TOTAL) throw new Error(`the v1.1 document renders ${list.length} pages, expected ${TOTAL}`);
  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<title>${TITLE}</title>
<meta name="description" content="Four-engine comparative backtest report v1.1: the answer, the cross-market view, the strength labels, execution on the identical 88 sessions, the R curves, the reconciliation and the limits — rebuilt from the sealed 2026-12-28 Data Gatherer package.">
<meta name="generator" content="scripts/build_four_engine_report_v11.js">
<style>${css()}</style>
</head>
<body>
${list.join("\n")}
</body>
</html>
`;
  return { html, pages: list.length, theme, view: V };
}

module.exports = { renderReport, TITLE, VERSION, ISSUED, TOTAL };
