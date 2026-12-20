#!/usr/bin/env node
// Re-read every number the Data Gathering manual prints, and fail if one has moved.
//
//   node scripts/check-data-gathering-manual-claims.js
//   node scripts/check-data-gathering-manual-claims.js --report .local/manual-claims.json
//
// Section J of the manual says each figure has one meaning, one denominator and one
// place it came from. This script is that sentence made mechanical. For every number in
// the guide it reads the committed artefact that publishes it and compares the value with
// the value the manual states. Then it reads the manual itself as data, and checks the
// promises that are about the document rather than about the store:
//
//   R-A1  every figure names what it counts, and Appendix 4 names the page it is on
//   R-A2  a number that is quoted has a file behind it (the sources below)
//   R-P1  every path in Appendix 1 exists in this checkout, or is marked absent
//   R-P3  the R-* tokens in the source and the rows of Appendix 3 agree, both ways
//   R-P4  every command in Appendix 4 names a file or npm script that exists
//   R-P5  every term of art is defined once in the glossary
//   R-J1  Section J's counting table has no row with a missing cell
//   R-P2  the dated-read phrase is still on the pages that make the promise
//
// Each number is printed with the first page of the manual that prints its value. That page
// is read out of the document on every run, never typed into this file, so it cannot drift.
//
// Exit code is 0 when every claim holds, 1 when any does not. Nothing is written to the
// document; the manual is read, never repaired.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");
const DOCUMENT = "docs/data-gatherer/data-gathering-manual-v1.html";

// The manual says "twenty-two pages, five figures, thirty-one promises". Those three
// numbers are the contract; the checks below measure them rather than repeat them.
const EXPECTED_PAGES = 22;
const EXPECTED_FIGURES = 5;

const FILES = {
  manual: DOCUMENT,
  request: "data/usd-layer1-inputs/gatherer-collection-request-v1.json",
  authorisation: "data/usd-layer1-inputs/gatherer-collection-authorisation-v1.json",
  delivery: "data/usd-layer1-inputs/gatherer-delivery-note-v1.json",
  statusV3: "data/usd-layer1-inputs/gatherer-status-v2.json",
  seal: "datasets/front.v6.seal.json",
  statusExport: "automation/n8n/data-gatherer-dgs2-status-export.v1.json",
  workflow: "automation/n8n/data-gatherer-dgs2-first-slice.workflow.json",
  executions: "automation/n8n/data-gatherer-dgs2-first-slice.executions.json",
  register: "backtester/assets/component-requirements.register.json",
  handoff:
    "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/inventory/usd-25f-handoff-20261206.json",
  packageJson: "package.json"
};

// Appendix 1 names these as absent from this checkout: two on the collection lane, one
// written only at run time. Anything else it names must be present.
const KNOWN_ABSENT = [
  ".local/data-gatherer/engine-input/front.v6.engine-input.json",
  "lib/data_gatherer_identity_core.js",
  "lib/data_gatherer_identity.js"
];

// The words this manual cannot use loosely. Each must be defined exactly once in the
// Appendix 5 glossary; the count below is what the glossary must add up to.
const TERMS_OF_ART = [
  "ALFRED",
  "Vintage",
  "Realtime bound",
  "Release instant",
  "Input cutoff",
  "Observation interval",
  "Operand",
  "Session package",
  "Identity digest",
  "Seal",
  "Finding",
  "Receipt",
  "Delivery note",
  "Readiness",
  "clock_verified"
];

// A figure is a claim about the pipeline, so its caption has to say what it counts
// before it draws anything.
const MIN_CAPTION_LENGTH = 80;

function readText(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

function readJson(relativePath) {
  return JSON.parse(readText(relativePath));
}

function exists(relativePath) {
  return fs.existsSync(path.join(REPO_ROOT, relativePath));
}

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : fallback;
}

function stripTags(value) {
  return String(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/&mdash;/g, "-")
    .replace(/&ndash;/g, "-")
    .replace(/&rsquo;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const manual = readText(FILES.manual);
const request = readJson(FILES.request);
const authorisation = readJson(FILES.authorisation);
const delivery = readJson(FILES.delivery);
const statusV3 = readJson(FILES.statusV3);
const seal = readJson(FILES.seal);
const statusExport = readJson(FILES.statusExport);
const workflow = readJson(FILES.workflow);
const executions = readJson(FILES.executions);
const register = readJson(FILES.register);
const handoff = readJson(FILES.handoff);
const packageJson = readJson(FILES.packageJson);
const exportRows = statusExport.sessions;
const workflowNodes = workflow.nodes;
const nodeType = name => (workflowNodes.find(node => node.name === name) || {}).type;
const nodeCount = type => workflowNodes.filter(node => node.type === type).length;

// Every number the manual prints, with the file that decides it. `expect` is what the
// manual says; `actual` is what the artefact says now. A number with no file behind it is
// not a claim, it is an opinion. `anchor`, where given, is the literal string the manual
// prints, so the checker can report the page without anyone typing a page number.
const CLAIMS = [
  {
    id: "request-window",
    anchor: "521 mornings",
    states: "521 mornings requested, 2 December 2024 to 30 November 2026",
    expect: "521",
    actual: String(request.window.total_sessions),
    where: FILES.request
  },
  {
    id: "request-held",
    anchor: "six mornings",
    states: "six mornings already held at version 3",
    expect: "6 / 3",
    actual: `${request.held.sessions} / ${request.held.dataset_version}`,
    where: FILES.request
  },
  {
    id: "request-gap",
    anchor: "515",
    states: "515 outstanding, and 521 = 6 + 515",
    expect: "515 / 521",
    actual: `${request.gap.sessions} / ${request.gap.held_plus_missing}`,
    where: FILES.request
  },
  {
    id: "request-by-year",
    anchor: "261",
    states: "the 515 split 22, 261, 232 across three calendar years",
    expect: "22 / 261 / 232",
    actual: Object.values(request.gap.by_year).join(" / "),
    where: FILES.request
  },
  {
    id: "request-status",
    states: "the request is authorised and not started",
    expect: "AUTHORISED_NOT_STARTED",
    actual: request.status,
    where: FILES.request
  },
  {
    id: "request-series",
    states: "one series, DGS2, is what every actor is talking about",
    expect: "DGS2",
    actual: request.component.series_key,
    where: FILES.request
  },
  {
    id: "request-coverage-today",
    anchor: "0 ready",
    states: "six sessions packaged, no series ready, before the full window",
    expect: "6 / 0",
    actual: `${request.coverage_today.sessions_packaged} / ${request.coverage_today.ready_series}`,
    where: FILES.request
  },
  {
    id: "authorisation-grants",
    anchor: "four grants",
    states: "four grants, every one authorised",
    expect: "4 / all authorised",
    actual: `${Object.keys(authorisation.grants).length} / ${
      Object.values(authorisation.grants).every(grant => grant.authorised === true)
        ? "all authorised"
        : "one or more not authorised"
    }`,
    where: FILES.authorisation
  },
  {
    id: "authorisation-scope",
    states: "the grants are bound to CH-F2 over live.f2-us-2y-delta",
    expect: "CH-F2 / live.f2-us-2y-delta",
    actual: `${authorisation.scope_binding.requirement} / ${authorisation.scope_binding.requirement_chain}`,
    where: FILES.authorisation
  },
  {
    id: "authorisation-recorded",
    anchor: "5 December",
    states: "the authorisation was recorded on 5 December",
    expect: "2026-12-05",
    actual: authorisation.instruction.recorded_at,
    where: FILES.authorisation
  },
  {
    id: "delivery-status",
    states: "delivered and not consumed, and it does not count as engine input",
    expect: "DELIVERED_NOT_CONSUMED / false",
    actual: `${delivery.status} / ${delivery.counts_as_engine_input}`,
    where: FILES.delivery
  },
  {
    id: "delivery-packages",
    anchor: "521 packages",
    states: "521 packages stored at version 6, each with a digest",
    expect: "521 / 521",
    actual: `${delivery.delivery.packages_stored} / ${delivery.delivery.digests_reproduced}`,
    where: FILES.delivery
  },
  {
    id: "delivery-prepared-values",
    anchor: "prepared value",
    states: "521 packages carry a prepared value, with no cutoff leak",
    expect: "521 / 0",
    actual: `${delivery.delivery.records_carrying_a_prepared_value} / ${delivery.delivery.cutoff_leak_rows}`,
    where: FILES.delivery
  },
  {
    id: "delivery-version-and-date",
    anchor: "7 December",
    states: "version 6, note written 7 December",
    expect: "6 / 2026-12-07",
    actual: `${delivery.delivery.dataset_version} / ${delivery.note_date}`,
    where: FILES.delivery
  },
  {
    id: "delivery-earlier-measurement",
    anchor: "517",
    states: "the earlier version 4 measurement was 517 records, kept for comparison",
    expect: "4 / 517",
    actual: `${delivery.comparable_earlier_delivery.dataset_version} / ${delivery.comparable_earlier_delivery.records_carrying_a_prepared_value}`,
    where: FILES.delivery
  },
  {
    id: "delivery-refusals",
    anchor: "offered a gatherer dataset twice",
    states: "the consumer refused the dataset twice, and both refusals are recorded",
    expect: "2",
    actual: String(delivery.consumer_refusals_recorded.length),
    where: FILES.delivery
  },
  {
    id: "seal-version-and-count",
    anchor: "sealed at version 6",
    states: "the seal covers 521 packages at version 6",
    expect: "6 / 521",
    actual: `${seal.dataset_version} / ${seal.identity.package_count}`,
    where: FILES.seal
  },
  {
    id: "seal-scope",
    anchor: "521 stored of 521 declared",
    states: "521 sessions stored, 521 expected, 521 digests, no duplicates",
    expect: "521 / 521 / 521 / 0",
    actual: `${seal.scope.sessions_stored} / ${seal.scope.sessions_expected} / ${seal.scope.digests_reproduced} / ${seal.scope.duplicate_sessions.length}`,
    where: FILES.seal
  },
  {
    id: "seal-identity-prefix",
    states: "the seal's identity digest begins a0ec8618",
    expect: "a0ec8618",
    actual: seal.identity.identity_sha256.slice(0, 8),
    where: FILES.seal
  },
  {
    id: "seal-manifest-prefix",
    anchor: "4b988fb8",
    states: "the source manifest digest begins 4b988fb8",
    expect: "4b988fb8",
    actual: seal.identity.manifest_sha256.slice(0, 8),
    where: FILES.seal
  },
  {
    id: "seal-session-set-prefix",
    anchor: "96894af3",
    states: "the session set digest begins 96894af3",
    expect: "96894af3",
    actual: seal.scope.session_set_sha256.slice(0, 8),
    where: FILES.seal
  },
  {
    id: "status-export-version",
    anchor: "version 6",
    states: "the status export of 6 December names version 6 and the same identity",
    expect: "6 / a0ec8618",
    actual: `${statusExport.dataset.version} / ${statusExport.dataset.identity_sha256.slice(0, 8)}`,
    where: FILES.statusExport
  },
  {
    id: "status-export-coverage",
    anchor: "521 of 521",
    states: "521 packaged of 521 requested, and the dataset is not complete",
    expect: "521 / 521 / false",
    actual: `${statusExport.coverage.packaged_sessions} / ${statusExport.coverage.requested_sessions} / ${statusExport.coverage.complete_dataset}`,
    where: FILES.statusExport
  },
  {
    id: "status-export-ready-wording",
    anchor: "0 of 521",
    states: "the export's own words are 0 of 521 sessions ready",
    expect: "0 of 521 sessions ready",
    actual: /0 of 521 sessions ready/.test(statusExport.coverage.model_coverage_wording)
      ? "0 of 521 sessions ready"
      : statusExport.coverage.model_coverage_wording,
    where: FILES.statusExport
  },
  {
    id: "status-export-rows",
    anchor: "export of 6 December",
    states: "521 session rows, every one partially verified, clock_verified false",
    expect: "521 / 521 / 521",
    actual: `${exportRows.length} / ${
      exportRows.filter(row => row.input_verification === "PARTIALLY_VERIFIED").length
    } / ${exportRows.filter(row => row.clock_verified === false).length}`,
    where: FILES.statusExport
  },
  {
    id: "status-export-release-split",
    anchor: "473",
    states: "the export's own rows are 473 current and 48 superseded",
    expect: "473 / 48",
    actual: `${
      exportRows.filter(row => row.source_status === "PUBLISHED_CURRENT").length
    } / ${
      exportRows.filter(row => row.source_status === "PREVIOUS_RELEASE_STILL_CURRENT").length
    }`,
    where: FILES.statusExport
  },
  {
    id: "status-v3-version",
    anchor: "names version 3",
    states: "the engine's copy of the status names version 3, six packages",
    expect: "3 / 6",
    actual: `${statusV3.identity.dataset.version} / ${statusV3.package_identity.storage.packages}`,
    where: FILES.statusV3
  },
  {
    id: "release-split",
    anchor: "473",
    states: "473 current and 48 superseded, split inside the same 521",
    expect: "473 / 48",
    actual: `${handoff.current_state.dataset.status_counts.PUBLISHED_CURRENT} / ${handoff.current_state.dataset.status_counts.PREVIOUS_RELEASE_STILL_CURRENT}`,
    where: FILES.handoff
  },
  {
    id: "release-split-sums",
    anchor: "473 + 48",
    states: "473 + 48 = 521, so the split is one population and not two",
    expect: "521",
    actual: String(
      handoff.current_state.dataset.status_counts.PUBLISHED_CURRENT +
        handoff.current_state.dataset.status_counts.PREVIOUS_RELEASE_STILL_CURRENT
    ),
    where: FILES.handoff
  },
  {
    id: "workflow-items",
    anchor: "thirteen",
    states: "thirteen items in the committed workflow, two of them notes",
    expect: "13 / 2",
    actual: `${workflowNodes.length} / ${nodeCount("n8n-nodes-base.stickyNote")}`,
    where: FILES.workflow
  },
  {
    id: "workflow-shape",
    anchor: "thirteen items",
    states: "two ways in, five reads, four computes, one write, no schedule",
    expect: "1 / 1 / 5 / 4 / 0",
    actual: `${nodeCount("n8n-nodes-base.manualTrigger")} / ${nodeCount("n8n-nodes-base.webhook")} / ${nodeCount("n8n-nodes-base.httpRequest")} / ${nodeCount("n8n-nodes-base.code")} / ${nodeCount("n8n-nodes-base.scheduleTrigger")}`,
    where: FILES.workflow
  },
  {
    id: "workflow-write-node",
    states: "the one step that writes is Persist slice, and it is the only POST",
    expect: "Persist slice",
    actual: nodeType("Persist slice") ? "Persist slice" : "(missing)",
    where: FILES.workflow
  },
  {
    id: "execution-attempts",
    anchor: "eight attempts",
    states: "eight attempts against the webhook on 3 December, two stored something",
    expect: "8 / 2",
    actual: `${executions.attempts.length} / ${
      executions.attempts.filter(attempt => attempt.ok === true).length
    }`,
    where: FILES.executions
  },
  {
    id: "register-shape",
    anchor: "62",
    states: "62 requirements and 25 chains in the model's own register",
    expect: "62 / 25",
    actual: `${register.identity.requirements.requirements} / ${register.identity.requirements.chains}`,
    where: FILES.register
  },
  {
    id: "handoff-export",
    anchor: "1,547,853",
    states: "a 1,547,853-byte private export over 521 records",
    expect: "1547853 / 521",
    actual: `${handoff.current_state.engine_handoff.private_export.bytes} / ${handoff.current_state.engine_handoff.private_export.records}`,
    where: FILES.handoff
  },
  {
    id: "handoff-identity-guard",
    anchor: "eight words the identity guard",
    states: "eight refusals by the identity guard",
    expect: "8",
    actual: String(handoff.identity_guard.refusals.length),
    where: FILES.handoff
  },
  {
    id: "deployed-workflow",
    states: "the deployment is z86AFKZOhXoE3VxU, active on demand, no schedule",
    expect: "z86AFKZOhXoE3VxU / ACTIVE_ON_DEMAND / none",
    actual: `${handoff.collection_paths.deployed_workflow.workflow_id} / ${handoff.collection_paths.deployed_workflow.deployment_status} / ${handoff.collection_paths.deployed_workflow.schedule}`,
    where: FILES.handoff
  },
  {
    id: "deployed-executions",
    anchor: "7636",
    states: "7636 collected, 7637 refused on the model, 7638 refused on a partial identity",
    expect: "7636 / 7637 / 7638",
    actual: `${handoff.collection_paths.deployed_workflow.executions.collected} / ${handoff.collection_paths.deployed_workflow.executions.refused_wrong_model} / ${handoff.collection_paths.deployed_workflow.executions.refused_partial_identity}`,
    where: FILES.handoff
  }
];

// ---------------------------------------------------------------------------
// The manual, read as data.
// ---------------------------------------------------------------------------
// Everything below measures the document rather than the store: the promises it makes
// about its own shape, its appendix map, its file references and its own glossary.
const sections = manual
  .split(/<section class="page">/)
  .slice(1)
  .map((chunk, index) => ({ page: index + 1, html: chunk.split("</section>")[0] }));

function pageContaining(...needles) {
  return sections.find(section => needles.every(needle => section.html.includes(needle)));
}

const appendix1 = pageContaining('<p class="kick">Appendix 1</p>');
const appendix3 = pageContaining('<p class="kick">Appendix 3</p>');
const appendix4 = pageContaining('<p class="kick">Appendix 4</p>');
const appendix5 = pageContaining('<p class="kick">Appendix 5</p>');
const sectionJ = pageContaining("Counting rules:");
const sectionM = pageContaining("Open decisions, and the artefact");

const documentChecks = [];
function record(id, states, ok, detail) {
  documentChecks.push({ id, states, ok, detail: String(detail) });
}

// R-A1, first half: the document is the size it says it is, and each figure is numbered
// where the reader is told to find it.
const figures = [];
for (const section of sections) {
  for (const match of section.html.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)) {
    const caption = stripTags(match[1]);
    const numbered = caption.match(/^Figure (\d)\./);
    figures.push({
      page: section.page,
      number: numbered ? Number(numbered[1]) : null,
      caption
    });
  }
}

record(
  "R-A1 pages",
  "the manual is twenty-two pages",
  sections.length === EXPECTED_PAGES,
  `${sections.length} page(s), expected ${EXPECTED_PAGES}`
);
record(
  "R-A1 figures",
  "the manual carries five figures, numbered one to five in reading order",
  figures.length === EXPECTED_FIGURES &&
    figures.every((figure, index) => figure.number === index + 1),
  `${figures.length} caption(s): ${figures.map(figure => figure.number).join(", ")}`
);
record(
  "R-A1 captions",
  "every figure caption says what it counts before it draws anything",
  figures.every(figure => figure.caption.length >= MIN_CAPTION_LENGTH),
  figures
    .map(figure => `${figure.number}:${figure.caption.length}`)
    .join(" ")
);

// R-A1, second half: Appendix 4 lists the same five figures with a page for each, and
// the page it names is the page the figure is printed on.
const listedFigures = [
  ...stripTags(appendix4.html).matchAll(/Figure (\d), page (\d+)\./g)
].map(match => ({ number: Number(match[1]), page: Number(match[2]) }));
record(
  "R-A1 figure pages",
  "Appendix 4 names the page of every figure, and the page is right",
  listedFigures.length === figures.length &&
    listedFigures.every(listed => {
      const figure = figures.find(candidate => candidate.number === listed.number);
      return figure && figure.page === listed.page;
    }) &&
    figures.every(
      figure => listedFigures.find(listed => listed.number === figure.number) !== undefined
    ),
  listedFigures.map(listed => `F${listed.number}=p${listed.page}`).join(" ")
);

// R-P3: the promise tokens printed in the source and the rows of the Appendix 3 map are
// the same set, in both directions, and the manual's own count of thirty-one is right.
const promiseTokens = [...new Set(manual.match(/\bR-[A-Z]\d\b/g) || [])].sort();
const mapRows = [];
for (const section of sections) {
  if (!section.html.includes("Appendix 3")) continue;
  for (const match of section.html.matchAll(/<tr><td><strong>(R-[A-Z]\d)<\/strong>([\s\S]*?)<\/tr>/g)) {
    const cells = match[2].split(/<td(?:\s[^>]*)?>/);
    mapRows.push({
      id: match[1],
      page: section.page,
      artefact: stripTags(cells[1] || ""),
      check: stripTags(cells[2] || "")
    });
  }
}
const mappedTokens = mapRows.map(row => row.id);
const unmapped = promiseTokens.filter(token => !mappedTokens.includes(token));
const orphaned = mappedTokens.filter(token => !promiseTokens.includes(token));
const duplicated = mappedTokens.filter((token, index) => mappedTokens.indexOf(token) !== index);
record(
  "R-P3 map both ways",
  "every promise token has one Appendix 3 row, and every row has a token",
  unmapped.length === 0 && orphaned.length === 0 && duplicated.length === 0,
  unmapped.length || orphaned.length || duplicated.length
    ? `unmapped: ${unmapped.join(",") || "-"}; orphaned: ${orphaned.join(",") || "-"}; duplicated: ${
        duplicated.join(",") || "-"
      }`
    : `${promiseTokens.length} tokens, ${mapRows.length} rows`
);
record(
  "R-P3 promise count",
  "the manual says thirty-one promises, and the map has thirty-one rows",
  promiseTokens.length === 31 && mapRows.length === 31,
  `${promiseTokens.length} tokens, ${mapRows.length} rows`
);
record(
  "R-P3 map rows carry evidence",
  "every map row names an appendix and a check, not just a promise number",
  mapRows.every(row => row.artefact.length > 0 && row.check.length > 0),
  `${mapRows.filter(row => !row.artefact || !row.check).length} row(s) with an empty cell`
);

// R-P1: every path Appendix 1 names is either in this checkout or listed as absent. The
// list of absent paths is not a comment, it is the claim: a file that comes back must be
// taken off the list, and a file that leaves must be put on it.
const appendix1Code = [...appendix1.html.matchAll(/<code>([\s\S]*?)<\/code>/g)].map(match =>
  stripTags(match[1])
);
const pathCandidates = [];
for (const value of appendix1Code) {
  for (const token of value.split(/\s+/)) {
    const trimmed = token.replace(/[,;]$/, "");
    const looksLikePath =
      /^(data|lib|scripts|automation|datasets|docs)\//.test(trimmed) ||
      /^\.local\//.test(trimmed);
    const looksLikeBareFile = /^[\w.-]+\.(js|json)$/.test(trimmed);
    if (looksLikePath || looksLikeBareFile) pathCandidates.push(trimmed);
  }
}
const resolvedCandidates = [
  ...new Set(
    pathCandidates.map(candidate => {
      if (candidate.includes("/")) return candidate;
      if (candidate.endsWith(".js")) return `scripts/${candidate}`;
      return `datasets/${candidate}`;
    })
  )
].sort();

const absentButPresent = [];
const namedButMissing = [];
for (const candidate of resolvedCandidates) {
  const present = exists(candidate);
  const declaredAbsent = KNOWN_ABSENT.includes(candidate);
  if (declaredAbsent && present) absentButPresent.push(candidate);
  if (!declaredAbsent && !present) namedButMissing.push(candidate);
}
const unclassified = KNOWN_ABSENT.filter(candidate => !resolvedCandidates.includes(candidate));
record(
  "R-P1 appendix 1 paths",
  "every path named in Appendix 1 exists, and every missing path is named as missing",
  absentButPresent.length === 0 && namedButMissing.length === 0 && unclassified.length === 0,
  absentButPresent.length || namedButMissing.length || unclassified.length
    ? `declared absent but present: ${absentButPresent.join(", ") || "-"}; named but missing: ${
        namedButMissing.join(", ") || "-"
      }; absent list not cited by Appendix 1: ${unclassified.join(", ") || "-"}`
    : `${resolvedCandidates.length} path(s) named, ${KNOWN_ABSENT.length} declared absent`
);

// R-P4: a command in Appendix 4 is only a command if the file or script it names exists,
// and every artefact row says whether running it writes.
const appendix4Code = [...appendix4.html.matchAll(/<code>([\s\S]*?)<\/code>/g)].map(match =>
  stripTags(match[1])
);
const npmScripts = [
  ...new Set(appendix4Code.flatMap(value => [...value.matchAll(/npm run ([\w:-]+)/g)].map(m => m[1])))
].sort();
const nodeScripts = [
  ...new Set(
    appendix4Code.flatMap(value => [...value.matchAll(/node (scripts\/[\w.-]+\.js)/g)].map(m => m[1]))
  )
].sort();
const missingNpmScripts = npmScripts.filter(script => !(packageJson.scripts || {})[script]);
const missingNodeScripts = nodeScripts.filter(script => !exists(script));

const commandRows = [
  ...appendix4.html.matchAll(/<tr><td class="k">(\d+)<\/td>([\s\S]*?)<\/tr>/g)
].map(match => {
  const cells = match[2].split(/<td(?:\s[^>]*)?>/).slice(1);
  return {
    row: Number(match[1]),
    artefact: stripTags(cells[0] || ""),
    command: stripTags(cells[1] || ""),
    writes: stripTags(cells[2] || ""),
    refuses: stripTags(cells[3] || "")
  };
});
const rowsWithoutWriteFlag = commandRows.filter(
  row => row.writes.length === 0 || row.writes === "-" || row.writes === "\u2014"
);
record(
  "R-P4 appendix 4 commands",
  "every command names a script that exists, and every row says whether it writes",
  missingNpmScripts.length === 0 &&
    missingNodeScripts.length === 0 &&
    commandRows.length === 8 &&
    rowsWithoutWriteFlag.length === 0,
  `${npmScripts.length} npm, ${nodeScripts.length} node, ${commandRows.length} row(s); missing: ${
    [...missingNpmScripts, ...missingNodeScripts].join(", ") || "-"
  }; rows without a write flag: ${rowsWithoutWriteFlag.map(row => row.row).join(", ") || "-"}`
);

// R-P5: the glossary defines each term of art exactly once, and nothing else twice.
const glossaryTables = [...appendix5.html.matchAll(/<table[\s\S]*?<\/table>/g)].map(m => m[0]);
const glossaryRows =
  glossaryTables
    .map(table =>
      [...table.matchAll(/<tr><td class="k"[^>]*>([\s\S]*?)<\/td>/g)].map(match =>
        stripTags(match[1])
      )
    )
    .find(terms => terms.includes("ALFRED")) || [];
const glossaryDuplicates = glossaryRows.filter(
  (term, index) => glossaryRows.indexOf(term) !== index
);
const undefinedTerms = TERMS_OF_ART.filter(
  term => !glossaryRows.some(entry => entry.toLowerCase() === term.toLowerCase())
);
record(
  "R-P5 glossary",
  "every term of art is defined once, and the glossary defines nothing twice",
  glossaryRows.length === TERMS_OF_ART.length &&
    glossaryDuplicates.length === 0 &&
    undefinedTerms.length === 0,
  undefinedTerms.length || glossaryDuplicates.length
    ? `undefined: ${undefinedTerms.join(", ") || "-"}; duplicated: ${
        glossaryDuplicates.join(", ") || "-"
      }`
    : `${glossaryRows.length} entries, all unique`
);

// R-J1: the counting table has no row with a missing cell, and every row says what its
// figure must not be read as. An empty last column is the exact mistake the page exists
// to prevent. Only the counting table is read; the four-sums table below it is a pair of
// columns and is not the subject of this promise.
const countingTable =
  [...sectionJ.html.matchAll(/<table[\s\S]*?<\/table>/g)]
    .map(match => match[0])
    .find(table => table.includes("Where it came from")) || "";
const countingRows = [
  ...countingTable.matchAll(/<tr><td class="k">([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/g)
].map(match => [
  stripTags(match[1]),
  ...match[2]
    .split(/<td(?:\s[^>]*)?>/)
    .slice(1)
    .map(cell => stripTags(cell))
]);
const countingIncomplete = countingRows.filter(
  row => row.length !== 4 || row.some(cell => cell.length === 0)
);
record(
  "R-J1 counting table",
  "every counting rule has a figure, a meaning, a false reading and a source",
  countingRows.length >= 12 && countingIncomplete.length === 0,
  `${countingRows.length} row(s), ${countingIncomplete.length} incomplete`
);

// R-M1: every open decision names the artefact that would close it. The fourth cell has
// to name something a person can write and date, not a hope.
const decisionRows = [
  ...sectionM.html.matchAll(/<tr><td class="k">([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/g)
].map(match => [
  stripTags(match[1]),
  ...match[2]
    .split(/<td(?:\s[^>]*)?>/)
    .slice(1)
    .map(cell => stripTags(cell))
]);
const decisionsWithoutArtefact = decisionRows.filter(
  row =>
    row.length !== 4 ||
    row[3].length < 30 ||
    !/dated|written|recorded|statement|decision|entry|register|credential|export/i.test(row[3])
);
record(
  "R-M1 open decisions",
  "four open decisions, and each names what would close it",
  decisionRows.length === 4 && decisionsWithoutArtefact.length === 0,
  `${decisionRows.length} decision(s), ${decisionsWithoutArtefact.length} without an artefact`
);

// R-P2: the pages that make the dated-read promise still carry the phrase. The promise is
// about wording, so the check is about wording.
const datedRead = "dated read";
record(
  "R-P2 dated read",
  "Section J and the Appendix 3 map still say every storage figure is a dated read",
  Boolean(sectionJ && sectionJ.html.includes(datedRead)) &&
    manual.includes("every storage figure is a dated read"),
  `Section J: ${Boolean(sectionJ && sectionJ.html.includes(datedRead))}; map row: ${manual.includes(
    "every storage figure is a dated read"
  )}`
);

// ---------------------------------------------------------------------------
// Report.
// ---------------------------------------------------------------------------
// The page printed beside a number is derived, not typed: it is the first page of the
// manual that prints the value, which is why it can never go stale.
function firstPagePrinting(needle) {
  const hit = sections.find(section => section.html.includes(needle));
  return hit ? hit.page : null;
}

const claims = CLAIMS.map(claim => {
  const lead = String(claim.expect).split(" / ")[0];
  const needle = claim.anchor || (/^[A-Za-z]/.test(lead) ? lead : null);
  const page = needle ? firstPagePrinting(needle) : null;
  return {
    id: claim.id,
    page,
    states: claim.states,
    expect: claim.expect,
    actual: claim.actual,
    where: claim.where,
    ok: claim.actual === claim.expect
  };
});

const failedClaims = claims.filter(claim => !claim.ok);
const failedChecks = documentChecks.filter(check => !check.ok);
const status = failedClaims.length === 0 && failedChecks.length === 0 ? "ok" : "failed";

console.log("");
console.log("Numbers  (p = first page that prints the value, read from the manual)");
const idWidth = Math.max(...claims.map(claim => claim.id.length));
const actualWidth = Math.max(...claims.map(claim => String(claim.actual).length), 8);
for (const claim of claims) {
  const page = claim.page === null ? "-" : `p${claim.page}`;
  const source = path.basename(claim.where);
  console.log(
    `${claim.ok ? "ok  " : "FAIL"} ${claim.id.padEnd(idWidth)}  ${String(claim.actual).padEnd(
      actualWidth
    )}  ${page.padEnd(3)} ${source}`
  );
  if (!claim.ok) {
    console.log(
      `${" ".repeat(5 + idWidth + 2 + actualWidth + 2)}  expected ${claim.expect}; the manual states: ${
        claim.states
      }`
    );
  }
}

console.log("");
console.log("Document");
const checkWidth = Math.max(...documentChecks.map(check => check.id.length));
for (const check of documentChecks) {
  console.log(
    `${check.ok ? "ok  " : "FAIL"} ${check.id.padEnd(checkWidth)}  ${check.detail}`
  );
}

console.log("");
console.log(
  `${status === "ok" ? "OK" : "FAILED"}: ${claims.length - failedClaims.length}/${
    claims.length
  } numbers, ${documentChecks.length - failedChecks.length}/${documentChecks.length} document checks.`
);

const reportPath = argValue("--report", null);
if (reportPath) {
  const report = {
    schema_version: "data-gathering-manual-claims-v1",
    checked_at: new Date().toISOString(),
    document: DOCUMENT,
    status,
    numbers: { total: claims.length, failed: failedClaims.length },
    document_checks: { total: documentChecks.length, failed: failedChecks.length },
    sources: Object.values(FILES).sort(),
    claims,
    checks: documentChecks
  };
  fs.mkdirSync(path.dirname(path.resolve(REPO_ROOT, reportPath)), { recursive: true });
  fs.writeFileSync(
    path.resolve(REPO_ROOT, reportPath),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );
  console.log(`Report written to ${reportPath}`);
}

process.exitCode = status === "ok" ? 0 : 1;





