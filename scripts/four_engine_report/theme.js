"use strict";
// CSS for the Four-Engine Comparative Backtest Report, built from the report's theme.json,
// which carries the measured Trading PDF Publisher house style (Trading Model SOP v1.9).
const fs = require("node:fs");
const path = require("node:path");

const THEME_PATH = path.join(__dirname, "..", "..", "docs", "reports", "four-engine-comparative-20261228", "theme.json");
const theme = JSON.parse(fs.readFileSync(THEME_PATH, "utf8"));

function css() {
  const p = theme.page;
  const t = theme.type_pt;
  const c = theme.colour;
  return `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: ${c.ink}; font-size: ${t.body}pt; line-height: 1.44;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; width: ${p.width_mm}mm; height: ${p.height_mm}mm; overflow: hidden; background: #fff;
  page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.eyebrow { position: absolute; left: ${p.margin_mm}mm; top: ${p.eyebrow_top_mm}mm; right: ${p.margin_mm}mm;
  font-size: ${t.eyebrow}pt; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: ${c.label}; line-height: 1.2; }
.badge { position: absolute; right: ${p.margin_mm}mm; top: ${p.eyebrow_top_mm - 1.6}mm; font-size: 7.6pt; font-weight: 700;
  letter-spacing: .1em; text-transform: uppercase; padding: 1.1mm 2.4mm; border: 1.2px solid ${c.amber}; color: ${c.amber};
  background: #fdf3e3; border-radius: 1mm; line-height: 1.1; }
.badge.blue { border-color: ${c.blue}; color: ${c.blue}; background: ${c.blue_fill}; }
h1.title { position: absolute; left: ${p.margin_mm}mm; top: ${p.title_top_mm}mm; right: 46mm; margin: 0;
  font-size: ${t.title}pt; line-height: 1.25; font-weight: 700; color: ${c.ink}; }
.rule { position: absolute; left: ${p.margin_mm}mm; top: ${p.rule_top_mm}mm; width: ${p.width_mm - p.margin_mm * 2}mm; height: 1pt; background: ${c.blue}; }
.lead { position: absolute; left: ${p.margin_mm}mm; top: ${p.lead_top_mm}mm; width: ${p.width_mm - p.margin_mm * 2}mm;
  font-size: ${t.lead}pt; line-height: 1.42; color: ${c.lead}; margin: 0; }
.content { position: absolute; left: ${p.margin_mm}mm; top: ${p.content_top_mm}mm; width: ${p.width_mm - p.margin_mm * 2}mm;
  height: ${p.content_height_mm}mm; overflow: hidden; }
.note { position: absolute; left: ${p.margin_mm}mm; top: ${p.note_top_mm}mm; width: ${p.width_mm - p.margin_mm * 2}mm; height: ${p.note_height_mm}mm;
  border-left: 2pt solid ${c.blue}; background: ${c.blue_fill}; padding: 2.2mm 3mm; overflow: hidden; }
.note.wait { border-left-color: ${c.amber}; }
.note .lbl { font-size: ${t.note_label}pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: ${c.blue}; margin: 0 0 .9mm; }
.note.wait .lbl { color: ${c.amber}; }
.note .txt { font-size: ${t.note_body}pt; line-height: 1.38; color: ${c.ink}; margin: 0; }
.evidence { position: absolute; left: ${p.margin_mm}mm; top: ${p.evidence_top_mm}mm; width: ${p.width_mm - p.margin_mm * 2}mm;
  font-size: ${t.evidence}pt; line-height: 1.35; color: ${c.muted}; }
.evidence .lbl { font-size: ${t.label}pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: ${c.label}; margin-right: 1.6mm; }
.evidence a { color: ${c.blue}; text-decoration: none; font-weight: 700; }
.foot { position: absolute; left: ${p.margin_mm}mm; right: ${p.margin_mm}mm; top: ${p.footer_rule_top_mm}mm; padding-top: 1.1mm;
  border-top: 1px solid ${c.footer_rule}; display: flex; justify-content: space-between; font-size: ${t.footer}pt; color: ${c.quiet}; }
h2.sec { font-size: ${t.h3}pt; font-weight: 700; color: ${c.ink}; margin: 0 0 1.2mm; letter-spacing: .01em; }
h2.sec .num { display: inline-block; min-width: 6.4mm; color: ${c.blue}; font-size: ${t.table_head}pt; letter-spacing: .1em; vertical-align: .4mm; }
p.sub { font-size: ${t.caption}pt; color: ${c.muted}; margin: 0 0 1.6mm; line-height: 1.35; }
.stack > * + * { margin-top: 2.6mm; }
.legend { display: flex; gap: 4mm; align-items: center; font-size: ${t.table_small}pt; color: ${c.muted}; margin: 0 0 1.8mm; flex-wrap: wrap; }
.legend b { color: ${c.ink}; }
.keyswatch { display: inline-block; width: 2.6mm; height: 2.6mm; border-radius: .6mm; margin-right: 1.1mm; vertical-align: -.2mm; }
table.t { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${t.table}pt; line-height: 1.3; }
table.t th, table.t td { border-bottom: 0.6pt solid ${c.rule}; padding: 1.35mm 1.4mm; vertical-align: top; text-align: left; }
table.t thead th { background: ${c.panel}; font-size: ${t.table_head}pt; font-weight: 700; letter-spacing: .07em; text-transform: uppercase;
  color: ${c.label}; border-bottom: 1pt solid #C9D3DE; padding: 1.2mm 1.4mm; }
table.t td.r, table.t th.r { text-align: right; }
table.t td.c, table.t th.c { text-align: center; }
table.t tr.alt td { background: #FAFBFD; }
table.t td.k { font-weight: 600; color: ${c.ink}; }
table.t .num { font-weight: 700; font-size: 9.6pt; }
table.t.small { font-size: ${t.table_small}pt; }
table.t.small th, table.t.small td { padding: 1.05mm 1.2mm; }
.cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2.2mm; }
.card { border: 0.8pt solid ${c.rule}; border-left: 2pt solid ${c.ink}; border-radius: 1.4mm; padding: 2mm 2.2mm 1.8mm; background: #fff; }
.card .en { font-size: 9.6pt; font-weight: 700; color: ${c.ink}; line-height: 1.2; }
.card .es { font-size: 7.2pt; color: ${c.muted}; line-height: 1.3; margin-top: .5mm; min-height: 5.2mm; }
.card .em { font-size: 7.2pt; color: ${c.muted}; line-height: 1.34; margin-top: 1mm; }
.card .em b { color: ${c.ink}; font-weight: 600; }
.tag { display: inline-block; font-size: 6.4pt; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; padding: .45mm 1.3mm;
  border-radius: .7mm; margin-top: 1.2mm; border: 0.7pt solid; }
.tag.ok { color: ${c.green}; border-color: ${c.green}; background: #EAF4EE; }
.tag.wait { color: ${c.amber}; border-color: #A5720A; background: #FDF3E3; }
.tag.na { color: ${c.muted}; border-color: ${c.muted}; background: ${c.panel}; }
.st { font-size: 6.4pt; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; }
.st.ok { color: ${c.green}; } .st.wait { color: ${c.amber}; } .st.na { color: ${c.muted}; }
.muted { color: ${c.muted}; } .quiet { color: ${c.quiet}; }
.big { font-size: ${t.big}pt; font-weight: 700; line-height: 1.05; color: ${c.ink}; }
.mid { font-size: 10pt; font-weight: 700; line-height: 1.1; color: ${c.ink}; }
.mini { font-size: ${t.table_small}pt; color: ${c.muted}; line-height: 1.3; }
.tiny { font-size: 7pt; color: ${c.muted}; line-height: 1.32; }
.bar { position: relative; height: 1.5mm; background: ${c.grid}; border-radius: .4mm; margin-top: .8mm; width: 100%; }
.bar > i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: .4mm; }
.bar > em { position: absolute; top: -0.35mm; bottom: -0.35mm; width: 0.5mm; background: ${c.ink}; }
.mix { display: flex; height: 1.5mm; width: 100%; border-radius: .4mm; overflow: hidden; background: ${c.grid}; margin-top: .8mm; }
.mix > i { display: block; height: 100%; }
figure.chart { margin: 0; border: 0.6pt solid ${c.footer_rule}; border-radius: 1.4mm; padding: 1.4mm 1.6mm 1mm; }
figure.chart svg { display: block; width: 100%; height: auto; }
figcaption { font-size: ${t.caption}pt; color: ${c.muted}; padding: 1mm .4mm .2mm; line-height: 1.32; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; }
.grid2wide { display: grid; grid-template-columns: 1.25fr 1fr; gap: 3mm; }
.tags { display: flex; gap: 1.4mm; flex-wrap: wrap; align-items: center; }
.eng { display: inline-block; width: 2.4mm; height: 2.4mm; border-radius: .5mm; vertical-align: -.25mm; margin-right: 1mm; }
.list { margin: 0; padding-left: 3.6mm; }
.list li { margin-bottom: 1.5mm; font-size: 7.8pt; line-height: 1.36; }
.card .en { font-size: 9.2pt; }
.kv { display: grid; grid-template-columns: 34mm 1fr; gap: 1.1mm 2.4mm; font-size: 8.2pt; margin: 0; }
.kv dt { color: ${c.muted}; } .kv dd { margin: 0; color: ${c.ink}; }
.callout { border-left: 2pt solid ${c.blue}; background: ${c.blue_fill}; padding: 2mm 3mm; }
.callout.wait { border-left-color: ${c.amber}; }
.callout .lbl { font-size: ${t.note_label}pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: ${c.blue}; margin: 0 0 .8mm; }
.callout.wait .lbl { color: ${c.amber}; }
.callout .txt { font-size: 8.4pt; line-height: 1.38; color: ${c.ink}; margin: 0; }
table.t.tight th, table.t.tight td { padding: .8mm 1.1mm; }
table.t.tight { font-size: 7.2pt; }
table.t.xs { font-size: 7pt; }
table.t.xs th, table.t.xs td { padding: .7mm 1mm; }
table.t thead th { white-space: normal; }
`;
}
module.exports = { theme, css, THEME_PATH };
