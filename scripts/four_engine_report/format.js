"use strict";
// Small formatting helpers shared by the report pages. Every figure printed is produced here
// from an artefact value; nothing in this file holds a figure of its own.

const NB = "\u00a0";

function esc(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function isNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

// House style prints a space before the percent sign, and two decimals throughout.
function pct(v, digits = 2) {
  if (!isNum(v)) return "—";
  return `${v.toFixed(digits)}${NB}%`;
}

function signed(v, digits = 2) {
  if (!isNum(v)) return "—";
  if (v === 0) return (0).toFixed(digits);
  return `${v > 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(digits)}`;
}

function signedPp(v, digits = 2) {
  if (!isNum(v)) return "—";
  if (v === 0) return `0.${"0".repeat(digits)}`;
  return `${v > 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(digits)} pp`;
}

function num(v, digits = 0) {
  if (!isNum(v)) return "—";
  return v.toFixed(digits);
}

function ratio(hit, scored) {
  if (!isNum(hit) || !isNum(scored)) return "—";
  return `${hit}/${scored}`;
}

function usd(v) {
  if (!isNum(v)) return "—";
  return `$${v.toFixed(2)}`;
}

// Status marker: the colour never carries the meaning alone; the word is printed beside it.
function mark(kind) {
  if (kind === "ok") return `<span class="st ok">verified</span>`;
  if (kind === "wait") return `<span class="st wait">awaiting</span>`;
  return `<span class="st na">not applicable</span>`;
}

// A thin accuracy bar (0-100) with a tick at the Wilson 95 % lower bound.
function bar(value, wilson, colour) {
  const w = isNum(value) ? Math.max(0, Math.min(100, value)) : 0;
  const tick = isNum(wilson) ? `<em style="left:${Math.max(0, Math.min(100, wilson)).toFixed(2)}%"></em>` : "";
  return `<span class="bar"><i style="width:${w.toFixed(2)}%;background:${colour}"></i>${tick}</span>`;
}

// Call mix: BULLISH solid, BEARISH tint, NO_CALL grey. Words accompany every bar in the tables.
function mixBar(bull, bear, noCall, colour) {
  const total = (bull || 0) + (bear || 0) + (noCall || 0);
  if (!total) return "";
  const w = (x) => `${(100 * (x || 0) / total).toFixed(2)}%`;
  return `<span class="mix"><i style="width:${w(bull)};background:${colour}"></i>` +
    `<i style="width:${w(bear)};background:${colour};opacity:.5"></i>` +
    `<i style="width:${w(noCall)};background:#C4CDD8"></i></span>`;
}

function joinWithSpace(list) {
  return list.filter(Boolean).join(" ");
}

module.exports = { esc, isNum, pct, signed, signedPp, num, ratio, usd, mark, bar, mixBar, joinWithSpace, NB };
