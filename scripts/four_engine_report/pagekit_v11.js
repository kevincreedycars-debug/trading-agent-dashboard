"use strict";
// Chrome for the eight v1.1 pages: the page frame, the engine colour swatch, the evidence strip and the
// two cell helpers the pages share. It reuses theme.js (the v1.0 theme.json tokens) unchanged; the four
// series colours already in that file are mapped to engines A-D here, and the appendix arm is grey.
const { esc, pct, num, ratio, bar, NB } = require("./format");
const { theme } = require("./theme");

const C = theme.colour;
const SERIES = theme.series;
const COL = {
  A: SERIES.engine.colour, // ink
  B: SERIES.astra_v1.colour, // purple
  C: SERIES.astra_v2.colour, // blue
  D: SERIES.astra_v2_cohort.colour, // teal
  D_alt: "#8A98A8" // appendix only, never in a headline chart
};
const TOTAL = 8;
const VERSION = "v1.1";
const ISSUED = "28 December 2026";
const EDITION = "rebuild from the sealed package";

const SRC = {
  summary: { file: "usd-l1-four-engine-evidence-summary-v1.json", text: "sealed evidence summary" },
  directional: { file: "usd-l1-four-engine-directional-v1.json", text: "directional ledger" },
  execution: { file: "usd-l1-four-engine-execution-v1.json", text: "execution ledger" },
  sessionLedger: { file: "usd-l1-four-engine-session-ledger-v1.json", text: "session ledger" },
  tradeLedger: { file: "usd-l1-four-engine-trade-ledger-v1.json", text: "trade ledger" },
  counterfactual: { file: "live-f7-f8-counterfactual-v1.json", text: "F7/F8 counterfactual" },
  armed: { file: "armed-counts-v1.json", text: "armed counts" }
};

function href(root, file) {
  return `file:///${String(root).replace(/\\/g, "/")}/${file}`;
}

function sw(engine) {
  return `<span class="eng" style="background:${COL[engine]}"></span>`;
}

function page({ id, n, title, lead, content, note, noteWait, evidence, root }) {
  return `<section class="page" id="${id}" data-page="${id}">
<div class="eyebrow">${esc(id)} · USD session · Four-engine comparative · rebuild</div>
<div class="badge">Review copy</div>
<h1 class="title">${esc(title)}</h1>
<div class="rule"></div>
<p class="lead">${lead}</p>
<div class="content">${content}</div>
${note ? `<div class="note${noteWait ? " wait" : ""}"><p class="lbl">${esc(note.label)}</p><p class="txt">${note.text}</p></div>` : ""}
<div class="evidence"><span class="lbl">Evidence</span>${evidence.map((e) => `<a href="${esc(href(root, e.file))}">${esc(e.text)}</a>`).join(" · ")}</div>
<div class="foot"><span>Four-Engine Comparative Backtest Report · Review copy · ${VERSION} · ${ISSUED} · ${EDITION}</span><span>${id} · ${n} / ${TOTAL}</span></div>
</section>`;
}

// An accuracy cell: the figure, its hit/scored denominator, the Wilson lower bound and the thin bar.
// The compact form keeps all three on one line so a long table stays inside the page box.
function cellAcc({ value, hit, scored, wilson, colour, extra, compact }) {
  const head = compact ? `<b>${pct(value)}</b>` : `<span class="num" style="font-size:11.4pt">${pct(value)}</span>`;
  const tail = compact
    ? `<span class="mini"> ${ratio(hit, scored)}${wilson != null ? ` · ≥ ${num(wilson, 2)}${NB}%` : ""}</span>`
    : `<div class="mini">${ratio(hit, scored)} scored${wilson != null ? ` · Wilson ≥ ${num(wilson, 2)}${NB}%` : ""}</div>${bar(value, wilson, colour)}`;
  return `${head}${tail}${extra ? `<span class="mini"> ${extra}</span>` : ""}`;
}

// A key/decision row for the "answers at a glance" table on page 1.
function answerRow(question, answer, pages) {
  return `<tr><td class="k">${question}</td><td>${answer}</td><td class="r"><span class="mini">${pages}</span></td></tr>`;
}

module.exports = { C, SERIES, COL, TOTAL, VERSION, ISSUED, EDITION, SRC, sw, href, page, cellAcc, answerRow };
