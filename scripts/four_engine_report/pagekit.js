"use strict";
// The eleven pages of the report. Every figure is read from an artefact passed in as A; the
// only strings written here are headings, labels and the short reading notes.
const { esc, pct, signed, signedPp, num, ratio, usd, mark, bar, mixBar, NB } = require("./format");
const charts = require("./charts");
const { theme } = require("./theme");

const C = theme.colour;
const S = theme.series;
const COL = {
  engine: S.engine.colour,
  astra_v1: S.astra_v1.colour,
  astra_v2: S.astra_v2.colour,
  astra_v2_cohort: S.astra_v2_cohort.colour
};
const TOTAL = 11;
const VERSION = "v1.0";
const ISSUED = "28 December 2026";
const REPO_ROOT_FROM_REPORT = "../../..";

const SRC = {
  four: { path: "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json", text: "four-condition report" },
  p22: { path: "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json", text: "Phase 22 execution results" },
  v1: { path: "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json", text: "Astra V1 diagnostic" },
  v2: { path: "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json", text: "Astra V2 results v1" },
  v2rep: { path: "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json", text: "Astra V2 report" },
  v2l2l: { path: "data/usd-layer1-inputs/usd-llm-challenger-v2-l2l-results.json", text: "Astra V2 ladder comparison" },
  cohort: { path: "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json", text: "Astra V2 cohort results" },
  export: { path: "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-assessment-export.json", text: "cohort assessment export" },
  ladder: { path: "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json", text: "archived ladder snapshot" }
};

function href(relPath) {
  return `${REPO_ROOT_FROM_REPORT}/${relPath}`;
}

function sw(key) {
  return `<span class="eng" style="background:${COL[key]}"></span>`;
}

function page({ id, n, title, lead, content, note, noteWait, evidence }) {
  return `<section class="page" id="${id}" data-page="${id}">
<div class="eyebrow">${esc(id)} · USD session · Four-engine comparative backtest</div>
<div class="badge">Review copy</div>
<h1 class="title">${esc(title)}</h1>
<div class="rule"></div>
<p class="lead">${lead}</p>
<div class="content">${content}</div>
${note ? `<div class="note${noteWait ? " wait" : ""}"><p class="lbl">${esc(note.label)}</p><p class="txt">${note.text}</p></div>` : ""}
<div class="evidence"><span class="lbl">Evidence</span>${evidence.map((e) => `<a href="${esc(href(e.path))}">${esc(e.text)}</a>`).join(" · ")}</div>
<div class="foot"><span>Four-Engine Comparative Backtest Report · Review copy · ${VERSION} · ${ISSUED}</span><span>${id} · ${n} / ${TOTAL}</span></div>
</section>`;
}

function cellAcc({ value, hit, scored, wilson, colour, extra, status }) {
  if (status === "wait") {
    return `<span class="mid">${mark("wait")}</span>${extra ? `<div class="mini">${extra}</div>` : ""}`;
  }
  if (status === "na") {
    return `<span class="mid muted">—</span> <span class="st na">not applicable</span>${extra ? `<div class="mini">${extra}</div>` : ""}`;
  }
  return `<span class="num" style="font-size:12.4pt">${pct(value)}</span>` +
    `<div class="mini">${ratio(hit, scored)} scored${wilson != null ? ` · Wilson ≥ ${num(wilson, 2)}${NB}%` : ""}</div>` +
    bar(value, wilson, colour) +
    (extra ? `<div class="mini">${extra}</div>` : "");
}

module.exports = { C, S, COL, TOTAL, VERSION, ISSUED, REPO_ROOT_FROM_REPORT, SRC, sw, page, href, cellAcc };
