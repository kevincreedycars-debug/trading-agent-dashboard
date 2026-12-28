"use strict";
// Assemble the eleven pages into one HTML document — the report's editable source.
const { css, theme } = require("./theme");
const front = require("./pages_front");
const mid = require("./pages_mid");
const back = require("./pages_back");
const close = require("./pages_close");

const TITLE = "Four-Engine Comparative Backtest Report — review copy v1.0, 28 December 2026";

function renderReport({ A, sources, researchRef }) {
  const list = [
    front.page01(A), front.page02(A), front.page03(A),
    mid.page04(A), mid.page05(A), mid.page06(A),
    back.page07(A), back.page08(A), back.page09(A),
    close.page10(A), close.page11(A, sources, researchRef)
  ];
  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<title>${TITLE}</title>
<meta name="description" content="Four-engine comparative backtest report: the frozen 25-factor engine and three Astra arms on one USD-session contract, with verified figures and the cells awaiting the Data Gatherer.">
<meta name="generator" content="scripts/build_four_engine_report.js">
<style>${css()}</style>
</head>
<body>
${list.join("\n")}
</body>
</html>
`;
  return { html, pages: list.length, theme };
}

module.exports = { renderReport, TITLE };
