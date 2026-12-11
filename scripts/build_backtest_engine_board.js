'use strict';

// Builds the Backtest Engine task board from the task register and writes it into the published page.
//
//   node scripts/build_backtest_engine_board.js --write   write data/backtest-engine-board/register.json and the page
//   node scripts/build_backtest_engine_board.js --check   fail if either is behind the register
//
// The register is one file per lane under data/backtest-engine-board/lanes/. A lane edits its own file and nothing
// else, so two agents cannot overwrite each other's cards; the coordinator's lane file carries the reconciliation
// date and the disclosed limits. This script is the only writer of register.json and of the page's generated
// regions, and it refuses to write a card that is incomplete, contradictory or that looks like it holds a secret.
//
// The page is generated rather than fetched so it reads without JavaScript, and so a stale page fails --check.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const REGISTER_DIR = path.join(ROOT, 'data', 'backtest-engine-board');
const LANES_DIR = path.join(REGISTER_DIR, 'lanes');
const REGISTER = path.join(REGISTER_DIR, 'register.json');
const PAGE = path.join(ROOT, 'backtest-engine-board.html');

const STATUS = ['todo', 'in_progress', 'waiting_on_you', 'blocked', 'ready_to_verify', 'done'];
const STATUS_LABEL = {
  todo: 'To do',
  in_progress: 'In progress',
  waiting_on_you: 'Waiting on you',
  blocked: 'Blocked',
  ready_to_verify: 'Ready to verify',
  done: 'Done',
};
const STATUS_RULE = {
  todo: 'Agreed and not started.',
  in_progress: 'Active work with a named owner.',
  waiting_on_you: 'A concrete action from you is required.',
  blocked: 'Names the dependency and the owner who can clear it.',
  ready_to_verify: 'The work exists; acceptance is not finished.',
  done: 'Finished, with evidence that suits the task.',
};
const WORKSTREAM = {
  research: 'Research and model decisions',
  sources: 'Source access and data gathering',
  dataset: 'Dataset preparation and engine consumption',
  controller: 'Controller and n8n integration',
  modules: 'Backtest modules and accounting',
  controls: 'Visual controls',
  reporting: 'Storage, analysis and reporting',
  deployment: 'Deployment and verification',
  docs: 'Architecture documentation',
};
const SCOPE = {
  selected: 'USD 25-factor backtest',
  shared: 'Shared engine',
  optional: 'Optional or future',
};
const PRIORITY = ['P1', 'P2', 'P3'];

const REGION = /<!-- BOARD:([A-Z]+):START -->[\s\S]*?<!-- BOARD:\1:END -->/g;
function fail(problems) {
  const head = `the task register is not publishable (${problems.length} problem${problems.length === 1 ? '' : 's'}):`;
  throw new Error([head, ...problems.map(problem => `  - ${problem}`)].join('\n'));
}

function laneFiles() {
  return fs.readdirSync(LANES_DIR)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => path.join(LANES_DIR, name));
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// A card is the unit a reader acts on, so its text has to stay short enough to read in a column and its evidence has
// to point at something that exists. These limits are the whole of the style rule: plain English, one next action.
const LIMITS = { title: 84, why: 470, next_action: 350, acceptance: 230, what: 350, unblocks: 240, route: 330, note: 200 };

// `sentence` is false for a title: a title is a heading on the card's face, not a sentence, and a full stop on
// every heading would make the board read like a paragraph. Every other field is prose and has to end as one.
function checkText(problems, where, field, value, max, { sentence = true } = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    problems.push(`${where}: ${field} is empty`);
    return;
  }
  if (value.length > max) problems.push(`${where}: ${field} is ${value.length} characters, over the ${max} allowed`);
  if (/\s{2,}/.test(value)) problems.push(`${where}: ${field} has a run of spaces`);
  if (sentence && !/[.!?)\]"'0-9]$/.test(value.trim())) problems.push(`${where}: ${field} does not end as a sentence`);
  if (/[A-Za-z0-9_-]{32,}/.test(value)) problems.push(`${where}: ${field} carries a 32-character token, which is what a secret or a full hash looks like`);
  if (/\beyJ|sk-/.test(value)) problems.push(`${where}: ${field} looks like it holds a credential`);
}

function checkEvidence(problems, where, evidence) {
  if (!Array.isArray(evidence) || !evidence.length) {
    problems.push(`${where}: evidence is empty`);
    return;
  }
  evidence.forEach((item, index) => {
    const label = `${where}: evidence[${index}]`;
    if (!item || typeof item !== 'object') {
      problems.push(`${label} is not an object`);
      return;
    }
    checkText(problems, label, 'note', item.note, LIMITS.note);
    const hasPath = typeof item.path === 'string' && Boolean(item.path.trim());
    const hasHref = typeof item.href === 'string' && Boolean(item.href.trim());
    if (!hasPath && !hasHref) problems.push(`${label} names neither a path nor a link`);
    if (hasPath && hasHref) problems.push(`${label} must use a path or a link, not both`);
    if (hasPath) {
      if (path.isAbsolute(item.path)) problems.push(`${label}.path must be relative to the repository root`);
      else if (!fs.existsSync(path.join(ROOT, item.path))) problems.push(`${label}.path does not exist: ${item.path}`);
    }
    if (hasHref && !/^https?:\/\//.test(item.href)) {
      problems.push(`${label}.href must be an absolute web address (use path for a file in this repository)`);
    }
  });
}
function checkCard(problems, lane, card, seen) {
  const where = `${lane}/${card && card.id ? card.id : 'card'}`;
  if (!card || typeof card !== 'object') {
    problems.push(`${lane}: a card is not an object`);
    return;
  }
  if (!/^BT-\d{3}$/.test(String(card.id))) {
    problems.push(`${where}: id must look like BT-101`);
    return;
  }
  if (seen.has(card.id)) problems.push(`${where}: id is used twice`);
  seen.add(card.id);

  checkText(problems, where, 'title', card.title, LIMITS.title, { sentence: false });
  if (/_|\.json\b|\bsha256\b/i.test(String(card.title))) problems.push(`${where}: title carries a technical identifier, which belongs in the detail`);

  if (!WORKSTREAM[card.workstream]) problems.push(`${where}: workstream must be one of ${Object.keys(WORKSTREAM).join(', ')}`);
  if (!card.scope || !SCOPE[card.scope.kind]) problems.push(`${where}: scope.kind must be one of ${Object.keys(SCOPE).join(', ')}`);
  if (!card.owner || typeof card.owner !== 'string') problems.push(`${where}: owner is empty`);
  if (!PRIORITY.includes(card.priority)) problems.push(`${where}: priority must be one of ${PRIORITY.join(', ')}`);
  if (!STATUS.includes(card.status)) problems.push(`${where}: status must be one of ${STATUS.join(', ')}`);
  if (typeof card.needed_for_first_run !== 'boolean') problems.push(`${where}: needed_for_first_run must be true or false`);

  checkText(problems, where, 'why', card.why, LIMITS.why);
  checkText(problems, where, 'next_action', card.next_action, LIMITS.next_action);

  if (!Array.isArray(card.acceptance) || card.acceptance.length < 2) {
    problems.push(`${where}: acceptance needs at least two testable lines`);
  } else {
    card.acceptance.forEach((line, index) => checkText(problems, where, `acceptance[${index}]`, line, LIMITS.acceptance));
  }

  if (!isDate(card.updated_at)) problems.push(`${where}: updated_at must be a date, YYYY-MM-DD`);
  checkEvidence(problems, where, card.evidence);

  const dependency = card.dependency;
  if (dependency) {
    checkText(problems, where, 'dependency.text', dependency.text, LIMITS.next_action);
    if (!dependency.owner) problems.push(`${where}: a dependency must name the owner who can clear it`);
  }
  if (card.status === 'blocked' && !dependency) {
    problems.push(`${where}: a blocked card must name its dependency and that dependency's owner`);
  }

  if (card.status === 'waiting_on_you') {
    const action = card.user_action || {};
    checkText(problems, where, 'user_action.what', action.what, LIMITS.what);
    checkText(problems, where, 'user_action.unblocks', action.unblocks, LIMITS.unblocks);
    checkText(problems, where, 'user_action.route', action.route, LIMITS.route);
  } else if (card.user_action) {
    problems.push(`${where}: only a card waiting on you may carry a user action`);
  }

  if (card.status === 'ready_to_verify') {
    const check = card.verification || {};
    checkText(problems, where, 'verification.what', check.what, LIMITS.next_action);
    if (!Array.isArray(check.steps) || check.steps.length < 2) problems.push(`${where}: ready to verify needs at least two verification steps`);
  } else if (card.verification) {
    problems.push(`${where}: only a card ready to verify may carry verification steps`);
  }

  if (card.status === 'done') {
    const completion = card.completion || {};
    checkText(problems, where, 'completion.summary', completion.summary, LIMITS.why);
    if (!isDate(completion.accepted_at)) problems.push(`${where}: completion.accepted_at must be a date`);
    checkEvidence(problems, where, completion.evidence);
  } else if (card.completion) {
    problems.push(`${where}: only a done card may carry a completion record`);
  }
}
function load() {
  const problems = [];
  const lanes = [];
  const cards = [];
  const limits = [];
  const seen = new Set();
  let subject = null;
  let reconciledAt = null;

  laneFiles().forEach(file => {
    const lane = readJson(file);
    const name = path.basename(file);
    if (lane.schema_version !== 'backtest-engine-board-lane-v1') problems.push(`${name}: schema_version must be backtest-engine-board-lane-v1`);
    if (!lane.lane || !lane.owner) problems.push(`${name}: lane and owner are required`);
    if (!isDate(lane.updated_at)) problems.push(`${name}: updated_at must be a date`);
    lanes.push({ file: `data/backtest-engine-board/lanes/${name}`, lane: lane.lane, owner: lane.owner, owns: lane.owns || '', updated_at: lane.updated_at });
    if (lane.lane === 'coordinator') {
      subject = lane.subject || null;
      reconciledAt = lane.reconciled_at || null;
      (lane.limits || []).forEach(limit => limits.push(limit));
    }
    (lane.cards || []).forEach(card => {
      checkCard(problems, name, card, seen);
      cards.push({ ...card, lane: lane.lane });
    });
  });

  if (!subject) problems.push('the coordinator lane must carry a subject block');
  if (!isDate(reconciledAt)) problems.push('the coordinator lane must carry reconciled_at as a date');
  limits.forEach((limit, index) => {
    const where = `limits[${index}]`;
    if (!/^LP-\d$/.test(String(limit.id))) problems.push(`${where}: id must look like LP-1`);
    checkText(problems, where, 'title', limit.title, LIMITS.title, { sentence: false });
    checkText(problems, where, 'text', limit.text, LIMITS.why);
    checkText(problems, where, 'forbids', limit.forbids, LIMITS.why);
  });
  ['asset', 'backtest', 'backtest_label', 'model', 'research_model', 'period', 'sessions'].forEach(field => {
    if (subject && (subject[field] === undefined || subject[field] === null || subject[field] === '')) problems.push(`subject.${field} is empty`);
  });

  if (problems.length) fail(problems);

  const order = { P1: 0, P2: 1, P3: 2 };
  cards.sort((left, right) => (
    STATUS.indexOf(left.status) - STATUS.indexOf(right.status)
    || order[left.priority] - order[right.priority]
    || left.id.localeCompare(right.id)
  ));

  const by_status = {};
  STATUS.forEach(status => { by_status[status] = cards.filter(card => card.status === status).length; });
  const counts = {
    by_status,
    total: cards.length,
    needed_for_first_run: cards.filter(card => card.needed_for_first_run && card.status !== 'done').length,
    your_actions: cards.filter(card => card.status === 'waiting_on_you').length,
    done: by_status.done,
  };

  return { lanes, cards, limits, subject, reconciledAt, counts };
}
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function evidenceList(items) {
  return `<ul class="bd-evidence">${items.map(item => {
    const note = escapeHtml(item.note);
    if (item.path) {
      const href = item.path.split('/').map(encodeURIComponent).join('/');
      return `<li><a href="${href}">${escapeHtml(item.path)}</a> &mdash; ${note}</li>`;
    }
    return `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.href)}</a> &mdash; ${note}</li>`;
  }).join('')}</ul>`;
}

function cardHtml(card) {
  const firstRun = card.needed_for_first_run ? '<span class="bd-tag bd-tag-run">First real run</span>' : '';
  const dependency = card.dependency
    ? `<div class="bd-field"><dt>Dependency</dt><dd>${escapeHtml(card.dependency.text)}<span class="bd-owner">${escapeHtml(card.dependency.owner)}</span></dd></div>`
    : '';
  const action = card.user_action
    ? `<div class="bd-action"><p class="bd-action-head">Your action</p><p class="bd-action-what">${escapeHtml(card.user_action.what)}</p><div class="bd-field"><dt>What it unblocks</dt><dd>${escapeHtml(card.user_action.unblocks)}</dd></div><div class="bd-field"><dt>How to answer</dt><dd>${escapeHtml(card.user_action.route)}</dd></div></div>`
    : '';
  const verification = card.verification
    ? `<div class="bd-field"><dt>To verify</dt><dd>${escapeHtml(card.verification.what)}<ol class="bd-steps">${card.verification.steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol></dd></div>`
    : '';
  const completion = card.completion
    ? `<div class="bd-field"><dt>Completed ${escapeHtml(card.completion.accepted_at)}</dt><dd>${escapeHtml(card.completion.summary)}</dd></div>${evidenceList(card.completion.evidence)}`
    : '';
  // Only the fields the card actually carries are emitted, so an empty conditional leaves no blank line inside
  // the body and the committed page's diff shows a sentence changing rather than whitespace moving.
  const body = [
    `<p class="bd-card-scope">${escapeHtml(SCOPE[card.scope.kind])} &middot; updated ${escapeHtml(card.updated_at)}</p>`,
    `<div class="bd-field"><dt>Why it matters</dt><dd>${escapeHtml(card.why)}</dd></div>`,
    `<div class="bd-field"><dt>Next action</dt><dd>${escapeHtml(card.next_action)}</dd></div>`,
    dependency,
    `<div class="bd-field"><dt>Acceptance</dt><dd><ul class="bd-acceptance">${card.acceptance.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul></dd></div>`,
    action,
    verification,
    completion,
    '<p class="bd-evidence-head">Evidence</p>',
    evidenceList(card.evidence),
  ].filter(Boolean).join('\n    ');
  return `<details class="bd-card" id="${card.id}" data-status="${card.status}" data-owner="${escapeHtml(card.owner)}" data-workstream="${card.workstream}" data-scope="${card.scope.kind}" data-first-run="${card.needed_for_first_run ? 'yes' : 'no'}">
  <summary class="bd-card-face">
    <span class="bd-card-top"><span class="bd-id">${escapeHtml(card.id)}</span><span class="bd-pri bd-pri-${card.priority.toLowerCase()}">${card.priority}</span>${firstRun}</span>
    <span class="bd-card-title">${escapeHtml(card.title)}</span>
    <span class="bd-card-meta">${escapeHtml(WORKSTREAM[card.workstream])} &middot; ${escapeHtml(card.owner)}</span>
  </summary>
  <div class="bd-card-body">
    ${body}
  </div>
</details>`;
}
function renderSummary(data) {
  const counts = data.counts.by_status;
  const tiles = STATUS.map(status => (
    `<a class="bd-tile bd-tile-${status.replace(/_/g, '-')}" href="#col-${status}"><span class="bd-tile-n">${counts[status]}</span><span class="bd-tile-l">${STATUS_LABEL[status]}</span></a>`
  )).join('');
  return `<div class="bd-tiles">${tiles}</div>
    <p class="bd-meta-line">Reconciled <strong>${escapeHtml(data.reconciledAt)}</strong> &middot; ${data.counts.total} cards &middot;
      <strong>${data.counts.needed_for_first_run}</strong> block the first real run &middot;
      <strong>${data.counts.your_actions}</strong> need you &middot; <strong>${data.counts.done}</strong> done</p>`;
}

function renderActions(data) {
  const actions = data.cards.filter(card => card.status === 'waiting_on_you');
  const firstRun = actions.filter(card => card.needed_for_first_run);
  const later = actions.filter(card => !card.needed_for_first_run);
  const group = (title, list) => (list.length
    ? `<p class="bd-actions-group">${title}</p><ol class="bd-actions-list">${list.map(card => (
      `<li><a href="#${card.id}">${escapeHtml(card.title)}</a><span class="bd-actions-what">${escapeHtml(card.user_action.what)}</span><span class="bd-actions-card">${escapeHtml(card.id)} &middot; ${escapeHtml(card.owner)}</span></li>`
    )).join('')}</ol>`
    : '');
  // The list is built up and joined so an empty group leaves no blank line in the rendered region: the page is a
  // committed file and its diff should show a card changing, not whitespace moving.
  const parts = [
    `<div class="bd-actions-head"><h2>Your actions</h2><p>${actions.length} cards need a decision or a credential from you. Nothing else on this board can move them.</p></div>`,
    group('Blocks the first real run', firstRun),
    group('Needed later, not for the first run', later),
  ].filter(Boolean);
  if (!actions.length) parts.push('<p class="bd-empty">Nothing is waiting on you.</p>');
  return parts.join('\n');
}

function renderFilters(data) {
  const owners = Array.from(new Set(data.cards.map(card => card.owner))).sort();
  const workstreams = Object.keys(WORKSTREAM).filter(key => data.cards.some(card => card.workstream === key));
  const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  return `<div class="bd-controls">
      <label class="bd-control"><span>Owner</span><select id="bdOwner">${option('all', 'Anyone')}${owners.map(owner => option(owner, owner)).join('')}</select></label>
      <label class="bd-control"><span>Workstream</span><select id="bdWorkstream">${option('all', 'Every workstream')}${workstreams.map(key => option(key, WORKSTREAM[key])).join('')}</select></label>
      <label class="bd-control"><span>Backtest or model</span><select id="bdScope">${option('all', 'Everything')}${Object.keys(SCOPE).map(key => option(key, SCOPE[key])).join('')}</select></label>
      <label class="bd-control bd-control-toggle"><input type="checkbox" id="bdFirstRun"><span>Needed for first real run</span></label>
      <button type="button" class="bd-reset" id="bdReset">Clear filters</button>
      <p class="bd-count" id="bdCount" role="status" aria-live="polite">Showing ${data.counts.total} of ${data.counts.total} cards</p>
    </div>`;
}

function renderBoard(data) {
  return STATUS.map(status => {
    const cards = data.cards.filter(card => card.status === status);
    const empty = status === 'in_progress'
      ? 'No lane is holding a card here right now: every open card is waiting, blocked or not started.'
      : 'Nothing here.';
    const body = cards.length ? cards.map(cardHtml).join('\n') : `<p class="bd-empty">${empty}</p>`;
    return `<section class="bd-col bd-col-${status.replace(/_/g, '-')}" id="col-${status}" aria-labelledby="h-${status}">
  <header class="bd-col-head"><h2 id="h-${status}">${STATUS_LABEL[status]}<span class="bd-col-n">${cards.length}</span></h2><p>${STATUS_RULE[status]}</p></header>
  <div class="bd-col-body" data-col="${status}">
${body}
  </div>
</section>`;
  }).join('\n');
}

function renderLimits(data) {
  return data.limits.map(limit => `<li><span class="bd-id">${escapeHtml(limit.id)}</span> <strong>${escapeHtml(limit.title)}</strong><p>${escapeHtml(limit.text)}</p><p class="bd-limit-forbids">What it rules out: ${escapeHtml(limit.forbids)}</p></li>`).join('\n');
}
function registerDocument(data) {
  return {
    schema_version: 'backtest-engine-board-register-v1',
    generated_by: 'scripts/build_backtest_engine_board.js',
    read_only_host: true,
    reconciled_at: data.reconciledAt,
    subject: data.subject,
    lanes: data.lanes,
    counts: data.counts,
    statuses: STATUS.map(status => ({ key: status, label: STATUS_LABEL[status], rule: STATUS_RULE[status] })),
    workstreams: Object.keys(WORKSTREAM).map(key => ({ key, label: WORKSTREAM[key] })),
    cards: data.cards,
    limits: data.limits,
  };
}

function renderPage(html, data) {
  const regions = {
    SUMMARY: renderSummary(data),
    ACTIONS: renderActions(data),
    FILTERS: renderFilters(data),
    CARDS: renderBoard(data),
    LIMITS: renderLimits(data),
  };
  // The page is a committed file with its own line endings, and the regions are written into it rather than
  // beside it, so the block takes the page's ending: a CRLF page that gained LF regions would show as rewritten
  // from the first region to the last on every rebuild, and the shared-navigation guard fails a mixed file.
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  let seen = 0;
  const next = html.replace(REGION, (match, name) => {
    if (!regions[name]) throw new Error(`the page carries an unknown region: ${name}`);
    seen += 1;
    return `<!-- BOARD:${name}:START -->${eol}${regions[name].split('\n').join(eol)}${eol}<!-- BOARD:${name}:END -->`;
  });
  if (seen !== Object.keys(regions).length) {
    throw new Error(`the page must carry all five board regions, found ${seen}`);
  }
  return next;
}

// Git hands a Windows checkout CRLF where the repository holds LF, so the register is compared with its line endings
// normalised: a file that differs only in its endings is the same register, and a register that is genuinely behind
// the lanes still fails. The page is compared as it is, because its own endings are what the render is built from.
function sameText(left, right) {
  return left.replace(/\r\n/g, '\n') === right.replace(/\r\n/g, '\n');
}

function main(argv) {
  const mode = argv[0] || '--check';
  if (mode !== '--check' && mode !== '--write') throw new Error('usage: build_backtest_engine_board.js [--check|--write]');
  const data = load();
  const json = `${JSON.stringify(registerDocument(data), null, 2)}\n`;
  const html = renderPage(fs.readFileSync(PAGE, 'utf8'), data);

  if (mode === '--write') {
    fs.writeFileSync(REGISTER, json);
    fs.writeFileSync(PAGE, html);
    console.log(`board:write: ${data.counts.total} cards, ${data.counts.needed_for_first_run} needed for the first run, ${data.counts.by_status.done} done`);
    return;
  }

  const stale = [];
  if (!fs.existsSync(REGISTER) || !sameText(fs.readFileSync(REGISTER, 'utf8'), json)) stale.push('data/backtest-engine-board/register.json');
  if (fs.readFileSync(PAGE, 'utf8') !== html) stale.push('backtest-engine-board.html');
  if (stale.length) {
    console.error(`board:check: stale, run npm run board:build: ${stale.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`board:check: ${data.counts.total} cards, register and page agree`);
}

module.exports = { ROOT, REGISTER, PAGE, LANES_DIR, STATUS, STATUS_LABEL, WORKSTREAM, SCOPE, load, registerDocument, renderPage };

if (require.main === module) {
  try {
    main(process.argv.slice(2).filter(argument => argument !== '--'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
