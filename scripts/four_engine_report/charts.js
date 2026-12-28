"use strict";
// SVG charts for the report. All charts are drawn from artefact values only; the SVG width in
// user units is the printed width in points (viewBox 500 wide = 178 mm measure), so a font size
// of 7.4 inside the SVG prints at 7.4 pt.
const { esc } = require("./format");
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MUTED = "#5D6B7A";
const GRID = "#DBE2EA";
const INK = "#1B2330";

function txt(x, y, s, opts = {}) {
  const { size = 7.2, fill = MUTED, weight = 400, anchor = "start", opacity = 1 } = opts;
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family='${FONT}' font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}" opacity="${opacity}">${esc(s)}</text>`;
}

// Horizontal grouped bars: one row per category, one bar per series.
// rows: [{ label, sub, series: [{ value, colour, text }] }]
function groupedBars({ rows, width = 500, labelW = 86, rightW = 56, rowH = 30, max = 100, ticks = [0, 25, 50, 75, 100], suffix = "%", title = "" }) {
  const top = title ? 14 : 4;
  const plotX = labelW;
  const plotW = width - labelW - rightW;
  const height = top + rows.length * rowH + 14;
  const x = (v) => plotX + (plotW * Math.max(0, Math.min(max, v)) / max);
  let out = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title || "chart")}">`;
  if (title) out += txt(4, 10, title, { size: 7.6, fill: INK, weight: 700 });
  ticks.forEach((t) => {
    const tx = x(t);
    out += `<line x1="${tx.toFixed(1)}" y1="${top}" x2="${tx.toFixed(1)}" y2="${(height - 12).toFixed(1)}" stroke="${GRID}" stroke-width="0.6"/>`;
    out += txt(tx, height - 4, `${t}${suffix}`, { size: 6.6, anchor: "middle" });
  });
  rows.forEach((row, i) => {
    const y0 = top + i * rowH;
    const n = row.series.length;
    const barH = Math.min(6.4, (rowH - 8) / n - 1.6);
    out += txt(4, y0 + 9.4, row.label, { size: 8, fill: INK, weight: 700 });
    if (row.sub) out += txt(4, y0 + 18.4, row.sub, { size: 6.6 });
    row.series.forEach((s, j) => {
      const by = y0 + 4 + j * (barH + 1.6);
      const bw = Math.max(0, x(s.value) - plotX);
      out += `<rect x="${plotX}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${barH.toFixed(1)}" rx="0.8" fill="${s.colour}"${s.opacity ? ` opacity="${s.opacity}"` : ""}/>`;
      out += txt(Math.min(x(s.value) + 3, width - rightW + 2), by + barH - 0.6, s.text, { size: 6.9, fill: INK, weight: 600 });
    });
    out += `<line x1="4" y1="${(y0 + rowH - 1.5).toFixed(1)}" x2="${width - 4}" y2="${(y0 + rowH - 1.5).toFixed(1)}" stroke="#EEF1F5" stroke-width="0.5"/>`;
  });
  out += "</svg>";
  return out;
}

const DAY = 24 * 3600 * 1000;
function parseDate(s) {
  return Date.parse(`${s}T00:00:00Z`);
}

// Line chart of cumulative R against date. series: [{ name, colour, dash, points: [{ date, value }] }]
function lineChart({ series, from, to, yMin, yMax, width = 500, height = 150, yTicks, yUnit = "R", aria = "equity curve" }) {
  const left = 34;
  const right = width - 8;
  const top = 8;
  const bottom = height - 20;
  const x0 = parseDate(from);
  const x1 = parseDate(to);
  const x = (d) => left + ((parseDate(d) - x0) / (x1 - x0)) * (right - left);
  const y = (v) => bottom - ((v - yMin) / (yMax - yMin)) * (bottom - top);
  let out = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(aria)}">`;
  const ticks = yTicks || [yMin, (yMin + yMax) / 2, yMax];
  ticks.forEach((t) => {
    const ty = y(t);
    out += `<line x1="${left}" y1="${ty.toFixed(1)}" x2="${right}" y2="${ty.toFixed(1)}" stroke="${t === 0 ? "#B9C4D0" : GRID}" stroke-width="${t === 0 ? 0.8 : 0.6}"/>`;
    const label = `${t > 0 ? "+" : t < 0 ? "\u2212" : ""}${Math.abs(t).toFixed(Number.isInteger(t) ? 0 : 1)}`;
    out += txt(left - 3, ty + 2.4, `${label}${yUnit ? ` ${yUnit}` : ""}`, { size: 6.4, anchor: "end" });
  });
  // x labels: first day, month starts, last day
  const months = [];
  const d = new Date(x0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  while (d.getTime() < x1) {
    const iso = d.toISOString().slice(0, 10);
    if (parseDate(iso) > x0 && parseDate(iso) < x1) months.push(iso);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  const xl = [from, ...months, to];
  xl.forEach((iso, i) => {
    const tx = x(iso);
    out += `<line x1="${tx.toFixed(1)}" y1="${bottom}" x2="${tx.toFixed(1)}" y2="${(bottom + 2.6).toFixed(1)}" stroke="${GRID}" stroke-width="0.6"/>`;
    out += txt(tx, bottom + 10.5, iso.slice(5), { size: 6.4, anchor: i === 0 ? "start" : i === xl.length - 1 ? "end" : "middle" });
  });
  series.forEach((s) => {
    if (!s.points.length) return;
    const pts = [{ date: from, value: s.startValue || 0 }, ...s.points.map((p) => ({ date: p.date, value: p.value }))];
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    out += `<path d="${path}" fill="none" stroke="${s.colour}" stroke-width="${s.width || 1.5}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}${s.opacity != null ? ` stroke-opacity="${s.opacity}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = pts[pts.length - 1];
    out += `<circle cx="${x(last.date).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="1.7" fill="${s.colour}"/>`;
  });
  out += "</svg>";
  return out;
}

// A trade on its own price axis: the committed ladder rungs that cross the trade's range drawn as
// lines, and the four marks the artefact publishes (entry, stop, target, exit) with their times.
// No candle is drawn: the five-minute tape is not in this repository, so nothing between the marks
// is invented. path: a Phase 22 path object; rungs: the snapshot's prices for the market.
function tradeDiagram({ path: p, rungs, width = 500, height = 196 }) {
  const left = 10;
  const right = width - 66;
  const top = 16;
  const bottom = height - 26;
  const pad = (v) => v;
  const values = [p.entry, p.stop, p.target, p.exit].filter((v) => typeof v === "number");
  const span0 = Math.max(...values) - Math.min(...values);
  const lo = Math.min(...values) - span0 * 0.16;
  const hi = Math.max(...values) + span0 * 0.16;
  const inRange = rungs.filter((r) => r > lo && r < hi).sort((a, b) => a - b);
  const t0 = Date.parse(p.armed_at_utc);
  const t1 = Date.parse(p.exit_at_utc);
  const padT = Math.max(60000, (t1 - t0) * 0.12);
  const x = (ms) => left + ((ms - (t0 - padT)) / ((t1 + padT) - (t0 - padT))) * (right - left);
  const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  let out = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`${p.market} ${p.rule} ${p.date} trade diagram`)}">`;
  out += `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#FCFDFE" stroke="${GRID}" stroke-width="0.6"/>`;
  // ladder rungs across the range
  inRange.forEach((r) => {
    const ry = y(r);
    const isTarget = Math.abs(r - p.target) < 1e-9 || Math.abs(r - p.target_level) < 1e-9;
    out += `<line x1="${left}" y1="${ry.toFixed(1)}" x2="${right}" y2="${ry.toFixed(1)}" stroke="${GRID}" stroke-width="0.6"/>`;
    out += txt(right + 2.5, ry + 2.1, `${isTarget ? "\u25b8 " : ""}${r}`, { size: 5.9, fill: isTarget ? "#1F7A44" : MUTED });
  });
  // the four marks
  const lines = [
    { v: p.target, colour: "#1F7A44", label: `target ${p.target}` },
    { v: p.stop, colour: "#B3261E", label: `stop ${p.stop}` },
    { v: p.entry, colour: "#5B3FD1", label: `entry / line ${p.entry}` }
  ];
  lines.forEach((l) => {
    const ly = y(l.v);
    out += `<line x1="${left}" y1="${ly.toFixed(1)}" x2="${right}" y2="${ly.toFixed(1)}" stroke="${l.colour}" stroke-width="1" stroke-dasharray="${l.v === p.entry ? "" : "3 2"}"/>`;
  });
  // markers at armed, fill and exit
  const marks = [
    { ms: Date.parse(p.armed_at_utc), v: p.line, colour: "#7A4D00", label: "armed" },
    { ms: Date.parse(p.fill_at_utc), v: p.entry, colour: "#5B3FD1", label: "fill" },
    { ms: Date.parse(p.exit_at_utc), v: p.exit, colour: p.outcome === "target" ? "#1F7A44" : "#B3261E", label: `exit (${p.outcome})` }
  ];
  marks.forEach((m, i) => {
    if (!Number.isFinite(m.ms)) return;
    const mx = x(m.ms);
    const my = y(m.v);
    out += `<line x1="${mx.toFixed(1)}" y1="${top}" x2="${mx.toFixed(1)}" y2="${bottom}" stroke="${m.colour}" stroke-width="0.6" opacity=".45"/>`;
    out += `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="2.6" fill="${m.colour}" stroke="#fff" stroke-width="1"/>`;
    const labelY = i === 1 ? Math.min(bottom - 2, my + 12) : Math.max(top + 7, my - 4);
    out += txt(mx, labelY, `${m.label} ${new Date(m.ms).toISOString().slice(11, 16)}`, { size: 6.3, fill: m.colour, weight: 700, anchor: mx > right - 46 ? "end" : "start" });
  });
  // x time axis: armed and exit plus whole hours inside the window
  const ticks = [t0, t1];
  const hour = 3600000;
  for (let ms = Math.ceil((t0 + padT) / hour) * hour; ms < t1 + padT; ms += hour) ticks.push(ms);
  ticks.sort((a, b) => a - b).forEach((ms) => {
    const tx = x(ms);
    out += `<line x1="${tx.toFixed(1)}" y1="${bottom}" x2="${tx.toFixed(1)}" y2="${(bottom + 2.4).toFixed(1)}" stroke="${GRID}" stroke-width="0.6"/>`;
  });
  out += txt(left, height - 6, `UTC ${new Date(t0).toISOString().slice(11, 16)}`, { size: 6.4 });
  out += txt(right, height - 6, `UTC ${new Date(t1).toISOString().slice(11, 16)}`, { size: 6.4, anchor: "end" });
  out += txt((left + right) / 2, height - 6, `${esc(p.market)} · ${esc(p.direction)} · ${p.date}`, { size: 6.8, fill: INK, weight: 700, anchor: "middle" });
  out += txt(4, 9, "price", { size: 6.4 });
  out += "</svg>";
  return out;
}

module.exports = { groupedBars, lineChart, tradeDiagram, txt, FONT, MUTED, GRID, INK, DAY, parseDate };
