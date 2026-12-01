'use strict';

// Validates every document-driven data-gatherer assignment package in this checkout.
// Read-only: no network access, no database access, no file writes.

const path = require('node:path');
const { checkAssignment, discoverAssignments } = require('../lib/data_gatherer_package');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const flagIndex = args.indexOf('--assignment');
const explicit = flagIndex >= 0 ? args[flagIndex + 1] : null;
const dirs = explicit ? [path.resolve(explicit)] : discoverAssignments(root);

if (!dirs.length) {
  console.error('No data-gatherer assignment packages found.');
  process.exit(1);
}

let failed = false;
for (const dir of dirs) {
  const result = checkAssignment(dir);
  const label = path.relative(root, dir) || dir;
  if (result.ok) {
    const summary = result.summary || {};
    const resolution = summary.resolution
      ? `, review ${summary.resolution.outcome}, resolutions ${summary.resolution.requirements}/${summary.requirements} requirements, ` +
        `${summary.resolution.questions}/${summary.questions} questions, ${summary.resolution.ambiguities}/${summary.ambiguities} ambiguities`
      : '';
    console.log(
      `PASS ${label} — ${summary.chains} chains, ${summary.requirements} requirements, ` +
      `${summary.questions} questions, ${summary.ambiguities} ambiguities, ` +
      `${summary.existing_data} existing-data entries, gate ${summary.gate}${resolution}`
    );
  } else {
    failed = true;
    console.error(`FAIL ${label}`);
    for (const error of result.errors) console.error(`  - ${error}`);
  }
}

if (failed) process.exit(1);
