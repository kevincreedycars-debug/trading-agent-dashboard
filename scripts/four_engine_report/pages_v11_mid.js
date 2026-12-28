"use strict";
// Pages FEC-R04 to FEC-R06 of the v1.1 rebuild: execution, the R curves and venues, the reconciliation.
const { esc, pct, num, signed, ratio, NB } = require("./format");
const { page, sw, COL, SRC } = require("./pagekit_v11");
const { lineChart } = require("./charts");
const { ENGINES, APPENDIX, ALL, MARKETS, TRADED, FRAME, VENUE, RULE, COND, RULE_LABEL } = require("./view_v11");

const DXY = "DXY";
const R_SHORT = { [RULE.full]: "Full L2L 5R", [RULE.half]: "Half L2L 3R" };

function execTable(V, condition, caption) {
  const rows = [];
  for (const e of ENGINES) {
    for (const r of [RULE.full, RULE.half]) {
      const p = V.pooled(FRAME.union, e, VENUE.ftmo, r, condition);
      rows.push(`<tr${r === RULE.half ? ' class="alt"' : ""}><td class="k">${sw(e)}${e}</td><td>${esc(R_SHORT[r])}</td>
<td class="r">${p.eligible_opportunities}</td><td class="r">${p.orders}</td><td class="r">${p.fills}</td>
<td class="r">${p.winning} / ${p.losing} / ${p.open}</td><td class="r">${pct(p.closed_win_rate_pct)}</td>
<td class="r"><b>${signed(p.net_r)}</b></td><td class="r">${num(p.profit_factor, 3)}</td>
<td class="r">${num(p.max_drawdown_r, 2)} R <span class="mini">· ${pct(p.max_drawdown_pct)}</span></td></tr>`);
    }
  }
  return `<table class="t small xs">
<colgroup><col style="width:7%"><col style="width:11%"><col style="width:9%"><col style="width:8%"><col style="width:6%"><col style="width:14%"><col style="width:11%"><col style="width:10%"><col style="width:5%"><col style="width:19%"></colgroup>
<thead><tr><th>Engine</th><th>Rule</th><th class="r">Eligible</th><th class="r">Orders</th><th class="r">Fills</th><th class="r">Win/loss/open</th><th class="r">Closed WR</th><th class="r">Net R</th><th class="r">PF</th><th class="r">Max drawdown</th></tr></thead>
<tbody>${rows.join("\n")}</tbody></table>
<p class="sub">${caption}</p>`;
}

function page04(V) {
  const { S, pooled, root, derive } = V;
  const p = (e, r, c, venue = VENUE.ftmo) => pooled(FRAME.union, e, venue, r, c);
  const positive = ENGINES.filter((e) => p(e, RULE.full, COND.max).net_r > 0 || p(e, RULE.half, COND.max).net_r > 0 || p(e, RULE.full, COND.native).net_r > 0 || p(e, RULE.half, COND.native).net_r > 0);
  const openA = p("A", RULE.full, COND.max).open;

  const max = execTable(V, COND.max,
    `max_opportunity takes every eligible setup on the called side; arming ${esc(derive.armingMode)} caps one order per lane-session.`);
  const nat = execTable(V, COND.native,
    `native_approval takes setups only on each engine's own approved days: A ${p("A", RULE.full, COND.native).orders}, B ${p("B", RULE.full, COND.native).orders}, C ${p("C", RULE.full, COND.native).orders}, D ${p("D", RULE.full, COND.native).orders} orders at 5R against ${p("A", RULE.full, COND.max).orders}, ${p("B", RULE.full, COND.max).orders}, ${p("C", RULE.full, COND.max).orders}, ${p("D", RULE.full, COND.max).orders} at max_opportunity. Identical mechanics, identical tapes; only the eligible days differ.`);

  const alt = APPENDIX;
  const altLine = `Appendix arm ${alt} (${S.engines[alt].sessions_evaluated} mornings, never pooled with D): max-opportunity 5R ${p(alt, RULE.full, COND.max).orders} orders, ${signed(p(alt, RULE.full, COND.max).net_r)} R; 3R ${p(alt, RULE.half, COND.max).orders} orders, ${signed(p(alt, RULE.half, COND.max).net_r)} R.`;

  // Engine-by-engine band grid on the main cell (FTMO, max-opportunity, 5R): each column keeps its own scale,
  // read from that engine's highest band down.
  const bands = Object.fromEntries(ENGINES.map((e) => [e, V.exec(FRAME.union, e, VENUE.ftmo, RULE.full, COND.max).by_band || {}]));
  const scaled = ["A", "B", "D"];
  const ladder = Object.fromEntries(scaled.map((e) => [e, Object.keys(bands[e]).reverse()]));
  const rows = Math.max(...scaled.map((e) => ladder[e].length));
  const cellOf = (e, k) => {
    const b = bands[e][k];
    return `<td><b>${signed(b.net_r)}</b> <span class="mini">R · ${esc(k.replace(/_/g, " "))} · ${b.orders} ord · PF ${num(b.profit_factor, 3)}</span></td>`;
  };
  const cKey = Object.keys(bands.C)[0] || "NOT_CALIBRATED";
  const cBand = bands.C[cKey];
  const gridRows = [];
  for (let i = 0; i < rows; i += 1) {
    const cells = scaled.map((e) => (ladder[e][i] ? cellOf(e, ladder[e][i]) : "<td class=\"muted\">—</td>")).join("");
    const cCell = i === 0
      ? `<td rowspan="${rows}"><b>${signed(cBand.net_r)}</b> <span class="mini">R · ${esc(cKey.replace(/_/g, " "))} · ${cBand.orders} ord</span><div class="mini">no band emitted; one marker row, never split</div></td>`
      : "";
    gridRows.push(`<tr>${cells}${cCell}</tr>`);
  }
  const bandGrid = `<table class="t small xs">
<colgroup>${scaled.map(() => `<col style="width:28%">`).join("")}<col style="width:16%"></colgroup>
<thead><tr>${scaled.map((e) => `<th>${sw(e)}${e} · highest band first</th>`).join("")}<th>${sw("C")}C · no band</th></tr></thead>
<tbody>${gridRows.join("\n")}</tbody></table>
<p class="sub">Own scale top-down, never comparable across columns; each cell is FTMO MT5 ticks, max_opportunity, 5R, 88 sessions.</p>`;

  const content = `<div class="stack">
<h2 class="sec"><span class="num">01</span>Gate 1 — max_opportunity: every eligible setup on the called side</h2>
${max}
<h2 class="sec"><span class="num">02</span>Gate 2 — native_approval: only each engine's own approved days</h2>
${nat}
<p class="sub">${esc(altLine)} PF is over closed trades only; net R carries positions still open at the 05:00 London endpoint, marked at the last close — hence a positive R beside a PF below 1. No cost, slippage or funding is charged; the grid is the retrospective expanded grid, not the archived 22-rung ladder.</p>
<h2 class="sec"><span class="num">03</span>Where the R sits inside each engine's own bands (FTMO, max-opportunity, 5R)</h2>
${bandGrid}
</div>`;

  return page({
    id: "FEC-R04", n: 4,
    title: "Execution: one frozen rule geometry, two gates, and one positive 5R arm",
    lead: `All four engines trade the same 88 sessions on the frozen ladder grid at FTMO MT5 ticks. Under max_opportunity at 5R only ${positive.length ? esc(positive.join(", ")) : "no engine"} ends above zero; ${openA} of A's ${p("A", RULE.full, COND.max).fills} fills were still open at the window's end. ${positive.length ? `The only engines with any positive cell on this frame are ${esc(positive.join(", "))}.` : ""}`,
    content,
    note: {
      label: "What the R is, and is not",
      text: `The rule module is ${esc(V.X.execution_conventions.rule_module)}; direction ${esc(V.X.execution_conventions.direction)}; session ${esc(V.X.execution_conventions.session)}; arming ${esc(derive.armingMode)} — one setup per market-session, so eligible setups exceed orders by design. R is arithmetic on frozen paths, not a realised profit.`
    },
    evidence: [{ file: SRC.execution.file, text: SRC.execution.text }, { file: SRC.armed.file, text: SRC.armed.text }],
    root
  });
}

const VENUE_LABEL = { [VENUE.ftmo]: "FTMO MT5 ticks", [VENUE.oanda]: "OANDA M5 bid/ask" };

function ticksFor(min, max, step) {
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}

function page05(V) {
  const { S, pooled, curve, root } = V;
  const p = (e, r, c, venue = VENUE.ftmo) => pooled(FRAME.union, e, venue, r, c);

  // The two cumulative-R charts: one series per engine, FTMO ticks, max-opportunity gate, 88 sessions.
  const chartFor = (rule, height) => {
    const series = ENGINES.map((e) => ({ name: e, colour: COL[e], points: curve(FRAME.union, e, VENUE.ftmo, rule, COND.max) }));
    const all = series.flatMap((s) => s.points.map((pt) => pt.value));
    const yMin = Math.floor(Math.min(...all) / 10) * 10;
    const yMax = Math.max(10, Math.ceil(Math.max(...all) / 10) * 10);
    const dates = series.flatMap((s) => s.points.map((pt) => pt.date)).sort();
    const svg = lineChart({
      series, from: dates[0], to: dates[dates.length - 1], yMin, yMax, height, yTicks: ticksFor(yMin, yMax, 10), yUnit: "R",
      aria: `cumulative R, ${R_SHORT[rule]}, FTMO ticks, max-opportunity gate, 88 sessions`
    });
    const ends = ENGINES.map((e) => {
      const pts = curve(FRAME.union, e, VENUE.ftmo, rule, COND.max);
      return `${e} ${signed(pts[pts.length - 1].value)} R`;
    }).join(" · ");
    return `<figure class="chart">${svg}<figcaption>${esc(R_SHORT[rule])} — cumulative r_net over fills in date order: ${esc(ends)}. An open position is marked at the last close, never a win or a loss.</figcaption></figure>`;
  };

  const legend = `<div class="legend">${ENGINES.map((e) => `<span><span class="keyswatch" style="background:${COL[e]}"></span><b>${e}</b> ${esc(S.engines[e].short)}</span>`).join("")}</div>`;

  const venueTable = `<table class="t small xs">
<colgroup><col style="width:8%">${[0, 1, 2, 3].map(() => `<col style="width:23%">`).join("")}</colgroup>
<thead><tr><th>Engine</th><th class="r">5R · FTMO ticks</th><th class="r">5R · OANDA M5</th><th class="r">3R · FTMO ticks</th><th class="r">3R · OANDA M5</th></tr></thead>
<tbody>${ENGINES.map((e) => `<tr><td class="k">${sw(e)}${e}</td>${[[RULE.full, VENUE.ftmo], [RULE.full, VENUE.oanda], [RULE.half, VENUE.ftmo], [RULE.half, VENUE.oanda]].map(([r, v]) => {
    const x = p(e, r, COND.max, v);
    return `<td class="r"><b>${signed(x.net_r)}</b><div class="mini">${x.fills} fills · PF ${num(x.profit_factor, 3)} · DD ${num(x.max_drawdown_r, 2)} R</div></td>`;
  }).join("")}</tr>`).join("\n")}</tbody></table>
<p class="sub">Venues apart, never blended: outside B's 5R arm only C's 3R at OANDA M5 ends above zero (${signed(p("C", RULE.half, COND.max, VENUE.oanda).net_r)} R, ${p("C", RULE.half, COND.max, VENUE.oanda).orders} orders).</p>`;

  const positiveCells = [];
  for (const e of ALL) {
    for (const v of [VENUE.ftmo, VENUE.oanda]) {
      for (const r of [RULE.full, RULE.half]) {
        for (const c of [COND.max, COND.native]) {
          const x = pooled(FRAME.window, e, v, r, c);
          if (x.net_r > 0) positiveCells.push(`${e} ${r === RULE.full ? "5R" : "3R"} ${v === VENUE.ftmo ? "FTMO" : "OANDA"} ${c.split("_")[0]} ${signed(x.net_r)} R (${x.orders})`);
        }
      }
    }
  }
  const marketTable = `<table class="t small xs">
<colgroup><col style="width:12%">${ENGINES.map(() => `<col style="width:22%">`).join("")}</colgroup>
<thead><tr><th>Market</th>${ENGINES.map((e) => `<th class="r">${sw(e)}${e}</th>`).join("")}</tr></thead>
<tbody>${TRADED.map((m) => `<tr><td class="k">${m}</td>${ENGINES.map((e) => {
    const node = V.exec(FRAME.union, e, VENUE.ftmo, RULE.full, COND.max).by_market[m];
    return `<td class="r"><b>${signed(node.net_r)}</b> <span class="mini">${node.fills} fills · PF ${num(node.profit_factor, 3)}</span></td>`;
  }).join("")}</tr>`).join("\n")}</tbody></table>
<p class="sub">Whole 521-session window: ${positiveCells.length} positive cells (net R, orders in brackets) — ${esc(positiveCells.join("; "))}.</p>`;

  const content = `<div class="stack">
${legend}
${chartFor(RULE.full, 80)}
${chartFor(RULE.half, 80)}
<h2 class="sec"><span class="num">01</span>Both venues, both rules — net R, with its fills and drawdown</h2>
${venueTable}
<h2 class="sec"><span class="num">02</span>By traded market: FTMO ticks, max-opportunity, 5R, 88 sessions</h2>
${marketTable}
</div>`;

  const leaderNote = ENGINES.filter((e) => p(e, RULE.full, COND.max).net_r > 0).map((e) => `${e} alone ends its 5R arm above zero at ${signed(p(e, RULE.full, COND.max).net_r)} R after peaking at ${signed(Math.max(...curve(FRAME.union, e, VENUE.ftmo, RULE.full, COND.max).map((x) => x.value)))} R`).join("; ");

  return page({
    id: "FEC-R05", n: 5,
    title: "Where the R came from: paths, venues and the four traded markets",
    lead: `Cumulative R on the identical 88 sessions at FTMO MT5 ticks, max-opportunity gate. ${leaderNote}; on the OANDA second source that same arm is ${signed(p("B", RULE.full, COND.max, VENUE.oanda).net_r)} R, so the one positive 5R arm does not survive the venue swap.`,
    content,
    note: {
      label: "Venues, lanes and windows",
      text: "The two tick sources are reported apart and never blended; the frozen rule lanes only the four traded markets, so the currency index has no execution cell. The 521-session window has no rows for D and is not the like-for-like frame; its positive cells are listed with their orders so they can be read beside the 88-session table, not instead of it."
    },
    evidence: [{ file: SRC.execution.file, text: SRC.execution.text }, { file: SRC.tradeLedger.file, text: SRC.tradeLedger.text }],
    root
  });
}
function page06(V) {
  const { S, root } = V;
  const R = S.reconciliation;
  const W = R.sealed_window_521;
  const two = R.two_different_455s;
  const A = R.archived_live_workflow_window_584;
  const F = R.missing_inputs_F7_F8;

  const labelKeys = Object.keys(W.label_counts).sort((a, b) => W.label_counts[b] - W.label_counts[a]);
  const labels = `<table class="t small xs">
<colgroup>${labelKeys.map(() => `<col style="width:14%">`).join("")}<col style="width:10%"><col style="width:15%"></colgroup>
<thead><tr>${labelKeys.map((k) => `<th class="r">${esc(k.replace(/_/g, " "))}</th>`).join("")}<th class="r">Total</th><th class="r">Directional</th></tr></thead>
<tbody><tr>${labelKeys.map((k) => `<td class="r"><b>${W.label_counts[k]}</b></td>`).join("")}<td class="r"><b>${W.sessions}</b></td>
<td class="r"><b>${W.directional_including_lean}</b> incl. ${W.lean_calls} lean<div class="mini">${W.directional_non_lean_strict} non-lean</div></td></tr></tbody></table>
<p class="sub">${esc(W.identity)}. ${esc(W.counting_rule)}.</p>`;

  const twoTable = `<table class="t small xs">
<colgroup><col style="width:22%"><col style="width:15%"><col style="width:21%"><col style="width:21%"><col style="width:21%"></colgroup>
<thead><tr><th>Both totals read ${two.supported_sessions}</th><th class="r">Sessions</th><th class="r">Strict call</th><th class="r">Lean call</th><th class="r">No clear bias</th></tr></thead>
<tbody>
<tr><td class="k">All seven scoring inputs present</td><td class="r"><b>${two.supported_sessions}</b></td><td class="r">${two.supported_and_strict}</td><td class="r">${two.supported_and_lean}</td><td class="r">${two.supported_and_no_clear_bias}</td></tr>
<tr class="alt"><td class="k">Non-lean directional call</td><td class="r"><b>${two.non_lean_directional_calls}</b></td><td class="r">${two.supported_and_strict}</td><td class="r">—</td><td class="r">—</td></tr>
</tbody></table>
<p class="sub">${esc(two.note)}: ${two.strict_but_not_supported} strict calls sit on a session that is not fully supported, and ${two.supported_and_no_clear_bias} fully supported sessions carry no clear bias.</p>`;

  const arch = `<table class="t small xs">
<colgroup><col style="width:26%"><col style="width:11%"><col style="width:13%"><col style="width:13%"><col style="width:13%"><col style="width:24%"></colgroup>
<thead><tr><th>Archive, 584 matched rows</th><th class="r">Scheduled</th><th class="r">Calls</th><th class="r">Bullish</th><th class="r">Bearish</th><th class="r">No clear bias</th></tr></thead>
<tbody>
<tr><td class="k">Stored calls (engine_stored_archive)</td><td class="r">${A.engine_stored_archive.scheduled}</td><td class="r"><b>${A.engine_stored_archive.directional_calls}</b></td><td class="r">${A.engine_stored_archive.bullish_calls}</td><td class="r">${A.engine_stored_archive.bearish_calls}</td><td class="r">${A.engine_stored_archive.no_clear_bias}</td></tr>
<tr class="alt"><td class="k">Replayed as-of (engine_replayed_asof)</td><td class="r">${A.engine_replayed_asof.scheduled}</td><td class="r"><b>${A.engine_replayed_asof.directional_calls}</b></td><td class="r">${A.engine_replayed_asof.bullish_calls}</td><td class="r">${A.engine_replayed_asof.bearish_calls}</td><td class="r">${A.engine_replayed_asof.no_clear_bias}</td></tr>
<tr><td class="k">Gap, replay below stored</td><td class="r">—</td><td class="r"><b>${A.gap_directional_calls}</b></td><td class="r">−${A.engine_stored_archive.bullish_calls - A.engine_replayed_asof.bullish_calls}</td><td class="r">−${A.engine_stored_archive.bearish_calls - A.engine_replayed_asof.bearish_calls}</td><td class="r">${A.gap_pct_of_replay} % of replay</td></tr>
</tbody></table>
<p class="sub">${esc(A.window)}. ${esc(A.note)}. Stored outcomes: ${Object.entries(A.stored_result_counts).map(([k, n]) => `${k} ${n}`).join(", ")}. File digest ${esc(A.file.sha256.slice(0, 12))}… over ${A.file.bytes} bytes; per-row calls are not carried.</p>`;
  const scen = `<table class="t small xs">
<colgroup><col style="width:26%"><col style="width:8%"><col style="width:8%"><col style="width:16%"><col style="width:6%"><col style="width:11%"><col style="width:13%"><col style="width:12%"></colgroup>
<thead><tr><th>Counterfactual scenario</th><th class="r">F7</th><th class="r">F8</th><th class="r">Sessions moved</th><th class="r">Flips</th><th class="r">New calls</th><th class="r">Strict after</th><th class="r">Incl. lean</th></tr></thead>
<tbody>${F.scenarios.map((sc, i) => `<tr${i % 2 ? ' class="alt"' : ""}><td class="k">${esc(sc.id.replace(/_/g, " "))}</td>
<td class="r">${esc(sc.supplied.F7 || "—")}</td><td class="r">${esc(sc.supplied.F8 || "—")}</td><td class="r"><b>${sc.sessions_changed}</b></td><td class="r">${sc.direction_flips}</td><td class="r">${sc.from_no_call_to_call}</td><td class="r">${sc.strict_directional}</td><td class="r">${sc.directional_including_lean}</td></tr>`).join("\n")}</tbody></table>
<p class="sub">${esc(F.reading)}. Baseline: ${F.baseline.directional_including_lean} directional including lean, ${F.baseline.strict_directional} strict. ${esc(F.legacy_archive_availability)}</p>`;

  const content = `<div class="stack">
<h2 class="sec"><span class="num">01</span>The sealed 521-session window: every label adds up</h2>
${labels}
<h2 class="sec"><span class="num">02</span>Two different 455s — one a property of the inputs, one of the calls</h2>
${twoTable}
<h2 class="sec"><span class="num">03</span>The archived 584-row live window: a 14-call gap, 2.82 % of the replay</h2>
${arch}
<h2 class="sec"><span class="num">04</span>F7 and F8: what the two missing inputs could move, never scored</h2>
${scen}
</div>`;

  return page({
    id: "FEC-R06", n: 6,
    title: "Reconciliation: 507 calls, 455 strict, and two different 455s",
    lead: `The sealed window's five direction labels add to exactly ${W.sessions}: ${W.directional_including_lean} directional when the ${W.lean_calls} lean calls count, ${W.directional_non_lean_strict} strict when they do not. A second ${two.supported_sessions} counts sessions whose scoring inputs are all present — a different set. The F7/F8 counterfactual bounds what the two absent inputs could move and is never scored.`,
    content,
    note: {
      label: "The discrepancy, resolved",
      text: `${W.directional_including_lean}, ${W.directional_non_lean_strict} and ${A.engine_stored_archive.directional_calls} are three different counts: the first includes the ${W.lean_calls} lean calls, the second does not, the third sits on an older window and dataset. ${R.resolution[2]}`
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }, { file: SRC.counterfactual.file, text: SRC.counterfactual.text }],
    root
  });
}

module.exports = { page04, page05, page06 };




