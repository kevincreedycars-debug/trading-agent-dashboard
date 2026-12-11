'use strict';

// The task board is generated from lane-owned JSON files, so the two things that can go wrong are a register that
// publishes something it should refuse and a page that falls behind the register. This guard proves both, and it
// proves them in a throwaway copy of the repository: the builder finds its own root from its own location, so a
// workspace with the script, a page shell and a lane file is a complete board, and no test here can touch the
// committed register while it checks a refusal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILDER = path.join(ROOT, 'scripts', 'build_backtest_engine_board.js');
const PAGE = path.join(ROOT, 'backtest-engine-board.html');
const LANES = path.join(ROOT, 'data', 'backtest-engine-board', 'lanes');
const REGISTER = path.join(ROOT, 'data', 'backtest-engine-board', 'register.json');

// The shell the builder fills. It is the page's own five regions and nothing else: what the real page draws round
// them is the page's business, and a test that copied it would fail every time the drawing changed.
const SHELL = [
  '<!doctype html>',
  '<html lang="en"><head><meta charset="utf-8"><title>A board</title></head><body>',
  '<!-- BOARD:SUMMARY:START --><!-- BOARD:SUMMARY:END -->',
  '<!-- BOARD:ACTIONS:START --><!-- BOARD:ACTIONS:END -->',
  '<!-- BOARD:FILTERS:START --><!-- BOARD:FILTERS:END -->',
  '<!-- BOARD:CARDS:START --><!-- BOARD:CARDS:END -->',
  '<!-- BOARD:LIMITS:START --><!-- BOARD:LIMITS:END -->',
  '</body></html>',
  '',
].join('\n');

const EVIDENCE = 'a file in the workspace';

function card(overrides = {}) {
  return {
    id: 'BT-101',
    title: 'A card that names its own work',
    workstream: 'docs',
    scope: { kind: 'selected', asset: 'USD', backtest: 'usd-25-factor-research' },
    owner: 'Coordinator',
    priority: 'P1',
    status: 'todo',
    needed_for_first_run: false,
    why: 'Because the board has to say what is left rather than being read as a status report.',
    next_action: 'Write the card and rebuild the page.',
    acceptance: ['The card appears once in its column.', 'Its evidence resolves to a committed file.'],
    updated_at: '2026-12-11',
    evidence: [{ path: EVIDENCE, note: 'A file the workspace holds.' }],
    ...overrides,
  };
}

// A lane file as the builder reads it: the coordinator lane carries the subject, the date and the disclosed
// limits, and every lane carries its own cards.
function lane(name, cards) {
  return {
    schema_version: 'backtest-engine-board-lane-v1',
    lane: 'coordinator',
    owner: 'Coordinator',
    owns: name,
    updated_at: '2026-12-11',
    subject: {
      asset: 'USD',
      backtest: 'usd-25-factor-research',
      backtest_label: 'The USD 25-factor research backtest',
      model: 'the current model',
      research_model: 'usd_l1_current',
      period: '2024-01-01 to 2024-12-31',
      sessions: 521,
    },
    reconciled_at: '2026-12-11',
    limits: [{
      id: 'LP-1',
      title: 'No archived tape',
      text: 'The data was never stored as a replayable tape with measured spreads.',
      forbids: 'Any trade-path score over this period.',
    }],
    cards,
  };
}

function workspace(cards = [card()], laneOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(BUILDER, path.join(dir, 'scripts', 'build_backtest_engine_board.js'));
  fs.mkdirSync(path.join(dir, 'data', 'backtest-engine-board', 'lanes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'backtest-engine-board.html'), SHELL);
  fs.writeFileSync(path.join(dir, EVIDENCE), 'evidence\n');
  const laneFile = { ...lane('the board', cards), ...laneOverrides };
  fs.writeFileSync(path.join(dir, 'data', 'backtest-engine-board', 'lanes', '00-coordinator.json'), `${JSON.stringify(laneFile, null, 2)}\n`);
  return dir;
}

function run(dir, mode) {
  return spawnSync(process.execPath, [path.join(dir, 'scripts', 'build_backtest_engine_board.js'), mode], { cwd: dir, encoding: 'utf8' });
}

// The builder refuses rather than publishes, and it says which card and which field: a bare exit code would leave
// a lane owner guessing which of two dozen rules they broke.
function refusal(cards, laneOverrides) {
  const dir = workspace(cards, laneOverrides);
  try {
    const result = run(dir, '--write');
    assert.notEqual(result.status, 0, 'the builder must refuse this register');
    return `${result.stdout}${result.stderr}`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('the committed register and the published page agree', () => {
  const result = spawnSync(process.execPath, [BUILDER, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, `--check must find no drift, it said: ${result.stdout}${result.stderr}`);
});

test('each card is owned by one lane and appears once in the register and once on the page', () => {
  const files = fs.readdirSync(LANES).filter(name => name.endsWith('.json')).sort();
  assert.ok(files.length >= 8, `the board is built from its lane files, found ${files.length}`);
  const ids = new Set();
  files.forEach(name => {
    const laneFile = JSON.parse(fs.readFileSync(path.join(LANES, name), 'utf8'));
    assert.equal(laneFile.schema_version, 'backtest-engine-board-lane-v1', `${name} must declare the lane schema`);
    assert.ok(laneFile.lane && laneFile.owner, `${name} must name its lane and its owner`);
    (laneFile.cards || []).forEach(entry => {
      assert.equal(ids.has(entry.id), false, `${entry.id} is carried by two lane files`);
      ids.add(entry.id);
    });
  });

  const register = JSON.parse(fs.readFileSync(REGISTER, 'utf8'));
  assert.equal(register.read_only_host, true, 'the register is published as read-only');
  assert.equal(register.cards.length, ids.size, 'the register holds every lane card and no others');
  assert.equal(register.counts.total, ids.size, 'the register counts the cards it carries');

  const page = fs.readFileSync(PAGE, 'utf8');
  ['SUMMARY', 'ACTIONS', 'FILTERS', 'CARDS', 'LIMITS'].forEach(region => {
    assert.equal(page.split(`<!-- BOARD:${region}:START -->`).length - 1, 1, `the page must carry the ${region} region once`);
    assert.equal(page.split(`<!-- BOARD:${region}:END -->`).length - 1, 1, `the page must close the ${region} region once`);
  });
  ids.forEach(id => {
    assert.equal(page.split(`id="${id}"`).length - 1, 1, `${id} must appear once on the page`);
  });
  // Read without JavaScript: the page is generated, not fetched, so nothing on it loads a script from a file.
  assert.doesNotMatch(page, /<script\b[^>]*\bsrc=/i, 'the page must not load a script from outside itself');
});

test('a register that would mislead a reader is refused, card by card', () => {
  const cases = [
    ['a blocked card with no dependency', card({ status: 'blocked' }), /a blocked card must name its dependency and that dependency's owner/],
    ['a card waiting on you with no action', card({ status: 'waiting_on_you' }), /user_action\.what is empty/],
    ['a done card with no completion', card({ status: 'done' }), /completion\.summary is empty/],
    ['a to-do card carrying a user action', card({ user_action: { what: 'Say yes.', unblocks: 'The card.', route: 'Here.' } }), /only a card waiting on you may carry a user action/],
    ['ready to verify with one step', card({ status: 'ready_to_verify', verification: { what: 'It is checked.', steps: ['Open the page.'] } }), /ready to verify needs at least two verification steps/],
    ['a to-do card carrying a completion', card({ completion: { summary: 'It is done.', accepted_at: '2026-12-11', evidence: [{ path: EVIDENCE, note: 'A file.' }] } }), /only a done card may carry a completion record/],
    ['the same id twice', [card(), card({ title: 'Another card' })], /BT-101: id is used twice/],
    ['a title over the length limit', card({ title: `A card ${'that goes on and on '.repeat(6).trim()}` }), /title is \d+ characters, over the 84 allowed/],
    ['a title naming a file', card({ title: 'Publish the board from register.json' }), /title carries a technical identifier/],
    ['evidence naming a file that is not there', card({ evidence: [{ path: 'no/such/file.md', note: 'A file that is missing.' }] }), /evidence\[0\]\.path does not exist/],
    ['evidence naming an absolute path', card({ evidence: [{ path: path.join(ROOT, 'package.json'), note: 'A file in the repository.' }] }), /must be relative to the repository root/],
    ['a link that is not a web address', card({ evidence: [{ href: 'docs/thing.html', note: 'A page in the repository.' }] }), /href must be an absolute web address/],
    ['a credential-shaped string', card({ why: 'The run needs eyJhbGciOiJIUzI1NiJ9 before it can call anything.' }), /why looks like it holds a credential/],
    ['one acceptance line', card({ acceptance: ['It appears once.'] }), /acceptance needs at least two testable lines/],
    ['an unknown status', card({ status: 'parked' }), /status must be one of/],
    ['an unknown priority', card({ priority: 'P9' }), /priority must be one of/],
    ['an unknown workstream', card({ workstream: 'vibes' }), /workstream must be one of/],
    ['prose with no full stop', card({ why: 'The board has to say what is left' }), /why does not end as a sentence/],
    ['prose with a run of spaces', card({ next_action: 'Write the card  and rebuild.' }), /next_action has a run of spaces/],
    ['a completion with no date', card({ status: 'done', completion: { summary: 'It is done.', accepted_at: 'last week', evidence: [{ path: EVIDENCE, note: 'A file.' }] } }), /completion\.accepted_at must be a date/],
    ['a dependency with no owner', card({ status: 'blocked', dependency: { text: 'It waits on the export.' } }), /a dependency must name the owner who can clear it/],
    ['a lane that forgets its reconciliation date', card(), /the coordinator lane must carry reconciled_at as a date/, { reconciled_at: 'soon' }],
  ];
  cases.forEach(([name, cards, pattern, overrides]) => {
    const message = refusal(Array.isArray(cards) ? cards : [cards], overrides).replace(/\s+/g, ' ');
    assert.match(message, pattern, `${name} must be refused with its own reason, the builder said: ${message}`);
  });
});

test('--check fails when the page or the register is behind the lanes', () => {
  const dir = workspace();
  const page = path.join(dir, 'backtest-engine-board.html');
  const register = path.join(dir, 'data', 'backtest-engine-board', 'register.json');
  try {
    assert.equal(run(dir, '--write').status, 0, 'a complete register must publish');
    const first = fs.readFileSync(page, 'utf8');
    assert.equal(run(dir, '--write').status, 0, 'a second write must be idempotent');
    assert.equal(fs.readFileSync(page, 'utf8'), first, '--write must not rewrite a page already current');
    assert.equal(run(dir, '--check').status, 0, 'a fresh write must check clean');

    // Git hands a Windows checkout CRLF where the repository holds LF, so the register is compared with its endings
    // normalised: a register that differs only in its line endings is still the same register, and a Windows clone
    // must not read as stale the moment it is made.
    fs.writeFileSync(register, fs.readFileSync(register, 'utf8').replace(/\n/g, '\r\n'));
    assert.equal(run(dir, '--check').status, 0, 'a register with CRLF endings must still check clean');
    fs.writeFileSync(register, fs.readFileSync(register, 'utf8').replace(/\r\n/g, '\n'));
    assert.equal(run(dir, '--check').status, 0, 'the register written back with LF still checks clean');

    fs.writeFileSync(page, first.replace('A card that names its own work', 'A card renamed by hand'));
    const stalePage = run(dir, '--check');
    assert.notEqual(stalePage.status, 0, 'a hand-edited page must fail --check');
    assert.match(`${stalePage.stdout}${stalePage.stderr}`, /backtest-engine-board\.html/, 'the failure must name the stale page');

    fs.writeFileSync(page, first);
    fs.rmSync(register);
    const missing = run(dir, '--check');
    assert.notEqual(missing.status, 0, 'a missing register must fail --check');
    assert.match(`${missing.stdout}${missing.stderr}`, /register\.json/, 'the failure must name the missing register');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a title is a heading, so it need not end as a sentence, but prose must', () => {
  const dir = workspace([card({ title: 'A heading with no full stop' })]);
  try {
    const written = run(dir, '--write');
    assert.equal(written.status, 0, `the write must accept a heading: ${written.stdout}${written.stderr}`);
    assert.match(fs.readFileSync(path.join(dir, 'backtest-engine-board.html'), 'utf8'), /A heading with no full stop/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
