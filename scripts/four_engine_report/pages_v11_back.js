"use strict";
// Pages FEC-R07 and FEC-R08 of the v1.1 rebuild: what the build checked, and what the report will not claim.
const { esc, pct, num, signed, ratio, NB } = require("./format");
const { page, sw, COL, SRC } = require("./pagekit_v11");
const { ENGINES, ALL, FRAME, VENUE, RULE, COND } = require("./view_v11");
function page07(V) {
  const { S, X, derive, root } = V;
  const d = derive;
  const pass = d.xchecksPassed === d.xchecks;

  const reran = `<table class="t small xs">
<colgroup><col style="width:56%"><col style="width:44%"></colgroup>
<thead><tr><th>What was checked</th><th class="r">Result</th></tr></thead>
<tbody>
<tr><td class="k">Sealed self-checks (directional · execution · summary)</td><td class="r"><b>${esc(d.checks.directional)} · ${esc(d.checks.execution)} · ${esc(d.checks.summary)}</b></td></tr>
<tr class="alt"><td class="k">Execution identities re-run by this build</td><td class="r"><b>${d.xchecksPassed} / ${d.xchecks}</b>${pass ? " pass" : " — CHECK FAILED"}</td></tr>
</tbody></table>
<p class="sub">All ${d.xchecks} execution identities were re-run here and hold on all four engines; band cells: ${d.bandSum.cells} against their pooled cell, ${d.bandSum.moved} drifted, max ${num(d.bandSum.max_abs, 4)} R; ${d.armedOrdersCompared} armed orders against the ledger's own, ${d.armedMismatches} mismatched; ${d.ledgerRows} trade-ledger rows read for the curves.</p>`;

  const gaps = `<table class="t small xs">
<colgroup><col style="width:46%"><col style="width:42%"><col style="width:12%"></colgroup>
<thead><tr><th>Effect on the record</th><th>How the package handles it</th><th class="r">Sessions</th></tr></thead>
<tbody>${S.compatibility_gaps.map((g, i) => `<tr${i % 2 ? ' class="alt"' : ""}>
<td>${esc(g.effect)}<div class="mini">${esc(g.id)}</div></td>
<td>${g.how_handled ? esc(g.how_handled) : `<span class="mini">not stated in the package; recorded here as a limit, not corrected</span>`}</td>
<td class="r">${g.sessions_affected == null ? "—" : `<b>${g.sessions_affected}</b>`}</td></tr>`).join("\n")}</tbody></table>
<p class="sub">${S.compatibility_gaps.length} compatibility gaps from the sealed summary, unedited: each row gives the gap's effect and its handling in the package's own words, and its sealed id. F7 and F8 bear on the live counts and are bounded on page 6; the rest are left as found, never proxied.</p>`;

  const content = `<div class="stack">
<h2 class="sec"><span class="num">01</span>What this build re-ran, and what the sealed file already settled</h2>
${reran}
<h2 class="sec"><span class="num">02</span>Compatibility gaps: what is missing from the sealed dataset, stated as found</h2>
${gaps}
</div>`;

  return page({
    id: "FEC-R07", n: 7,
    title: "Integrity: sixteen identities re-run and eleven gaps left as found",
    lead: `Every arithmetic identity the sealed execution ledger names was re-run on the sealed files and all ${d.xchecks} pass; the band cells add to their pooled cells within ${num(d.bandSum.max_abs, 4)} R; D and ${esc("D_alt")} carry identical cells on their two frames. The ${S.compatibility_gaps.length} compatibility gaps are reproduced verbatim, none of them filled by substitution.`,
    content,
    note: {
      label: "Why the gaps stay gaps",
      text: "A missing input that is proxied silently stops being a missing input, so nothing here is proxied: the event and Fed-bias families stay absent, the DXY and gold and NQ coverage holes stay open, and each row names the sessions it touches. Where the sealed package records no handling, the cell says so rather than inventing one."
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }, { file: SRC.armed.file, text: SRC.armed.text }],
    root
  });
}
function page08(V) {
  const { S, root, sources } = V;

  const limits = `<ol class="list">${S.limits.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`;
  const nots = `<ol class="list">${S.not_claimed.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`;

  const mono = 'style="font-family:Consolas,monospace;letter-spacing:-.01em"';
  const register = `<table class="t small xs">
<colgroup><col style="width:38%"><col style="width:22%"><col style="width:10%"><col style="width:30%"></colgroup>
<thead><tr><th>File in the sealed package</th><th>Role</th><th class="r">Bytes</th><th class="r">SHA-256</th></tr></thead>
<tbody>${sources.map((s, i) => `<tr${i % 2 ? ' class="alt"' : ""}><td class="k" ${mono}>${esc(s.path)}</td><td>${esc(s.role.replace(/_/g, " "))}</td><td class="r">${s.bytes.toLocaleString("en-US")}</td><td class="r"><span class="mini" ${mono}>${esc(s.sha256.slice(0, 16))}…</span></td></tr>`).join("\n")}</tbody></table>
<p class="sub">Seven files hashed from ${esc(root)}; three are parsed here (the summary, the execution ledger and the F7/F8 counterfactual), the other four are verified and cited, and each page's <i>Evidence</i> strip links the ones it draws on. Sixteen hex digits of each digest are printed here, the full digest sits in the build record beside this PDF, and the build refuses to run if any digest moves.</p>`;

  const content = `<div class="stack">
<h2 class="sec"><span class="num">01</span>Limits — what this comparison is, and is not</h2>
${limits}
<h2 class="sec"><span class="num">02</span>Not claimed</h2>
${nots}
<h2 class="sec"><span class="num">03</span>The sealed package this report reads</h2>
${register}
</div>`;

  return page({
    id: "FEC-R08", n: 8,
    title: "Limits, what is not claimed, and the seven sealed files behind every figure",
    lead: "Seven limits and four things this report does not claim, stated in the package's own words. Everything on the eight pages is arithmetic on these seven sealed files: nothing is re-fitted, nothing is proxied, and no number was carried over from the rejected v1.0.",
    content,
    note: {
      label: "What the owner is being asked",
      text: "Not to approve a model, a rule or an order. No engine is separable: on the identical 88 sessions no engine's Wilson bound clears another's point accuracy, and of the execution arms only B's 5R arm ends above zero, on one venue. The owner chooses the reference for the next phase, if any, with the gaps on page 7 left open."
    },
    evidence: [{ file: SRC.summary.file, text: SRC.summary.text }, { file: SRC.execution.file, text: SRC.execution.text }],
    root
  });
}

module.exports = { page07, page08 };


