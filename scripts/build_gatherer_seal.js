"use strict";

/**
 * Seal dataset version 3 to the six identities storage holds, and record the finding that says so.
 *
 * The seal fix that exists on `agent/gatherer-input-path-v3` (`317b3e70`, `a2fac051`) points the seal at the run
 * record, whose six identities storage has never held. Bringing it forward unchanged would make the wrong set
 * official. This script brings the same idea forward pointed at the storage read, keeps the run record's set in the
 * seal as superseded, and leaves `front.v3.json` untouched, byte for byte.
 *
 * Writes:
 *   data/usd-layer1-backtester/gatherer/front.v3.seal.json   the seal itself
 *   data/usd-layer1-inputs/gatherer-dataset-identity-finding-v1.json   the finding, in machine form
 *   docs/research/usd-session/v2/GATHERER_IDENTITY_SEAL_20261205.md   the same finding, for a reader
 *
 * `--check` writes nothing and exits non-zero if any of the three differs from a fresh build, or if the seal no
 * longer reproduces from the files it is drawn from.
 *
 * Research only. Nothing is recollected, no package is re-derived, no storage row is written.
 */

const fs = require("node:fs");
const path = require("node:path");

const {
  SEAL_PATH,
  FINDING_PATH,
  DATASET_FILE,
  STORAGE_SOURCE,
  RUN_RECORD_SOURCE,
  buildSeal,
  assessSeal,
  assertPointsAtStorage,
} = require("../lib/layer1_backtesting/gatherer_seal");

const { STATUS_PATH, main: publishStatus } = require("../lib/layer1_backtesting/gatherer_status");

const DOC_PATH = "docs/research/usd-session/v2/GATHERER_IDENTITY_SEAL_20261205.md";
const ROOT = path.join(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

function publishedStorageIds(status) {
  const series = (status && status.coverage && status.coverage.series) || [];
  const sealed = series.filter((entry) => entry.package_ids_source === "storage_read");
  return sealed.length === 1 ? sealed[0].package_ids : null;
}

function buildFinding({ front, gatherer, seal, status }) {
  const dataset = front.dataset;
  const published = publishedStorageIds(status);
  const sealedIds = seal.storage.identities.map((entry) => entry.package_id);
  const statusNamesStorageSet = Array.isArray(published) && JSON.stringify(published) === JSON.stringify(sealedIds);
  return {
    schema_version: "data-gatherer-dataset-identity-finding-v1",
    status: "SETTLED_AGAINST_STORAGE",
    question:
      "Which package identities does dataset version 3 name: the six the published status and execution manifest carry, or the six the controller read from storage?",
    answer:
      "Storage. A read of `supabase:data_gatherer_current_session_packages` for 2026-11-23..2026-11-30 returned six identities, and the controller artefact reproduces all six with their digests. The run record names six different identities that storage has never held.",
    records: [
      {
        record: "storage read",
        file: STORAGE_SOURCE,
        read_at_utc: dataset.read_at_utc,
        packages: seal.storage.packages,
        names_the_storage_set: true,
      },
      {
        record: "controller artefact",
        file: DATASET_FILE,
        read_at_utc: dataset.read_at_utc,
        packages: seal.storage.packages,
        names_the_storage_set: true,
        note: "the same read, written to the file the loader selects; it is current, not stale",
      },
      {
        record: "execution manifest",
        file: RUN_RECORD_SOURCE,
        run_id: seal.run_record.run_id,
        packages: seal.run_record.packages,
        names_the_storage_set: false,
        note: "what the run wrote down, kept and marked superseded",
      },
      {
        record: "published status",
        file: STATUS_PATH,
        packages: Array.isArray(published) ? published.length : 0,
        names_the_storage_set: statusNamesStorageSet,
        note: statusNamesStorageSet
          ? "republished from the seal, so it names the storage set and keeps the run record's set named beside it as superseded"
          : "names neither the sealed set nor a set this finding can identify; republish it from the seal",
      },
    ],
    comparison: {
      storage_against_controller: { matched: seal.storage.packages, of: seal.storage.packages },
      storage_against_run_record: { matched: seal.run_record.overlap, of: seal.run_record.packages },
      run_record_status: seal.run_record.status,
    },
    seal: {
      file: SEAL_PATH,
      point_at: seal.point_at,
      dataset_version: seal.dataset_version,
      storage_set_sha256: seal.storage.set_sha256,
      run_record_set_sha256: seal.run_record.set_sha256,
    },
    the_earlier_fix: {
      commits: ["317b3e70", "a2fac051"],
      branch: "agent/gatherer-input-path-v3",
      on_this_branch: false,
      why_it_was_not_applied_unchanged: "it seals the run record's identities, which storage has never held, so merging it as-is would have made the wrong set official",
      what_was_brought_forward: "the seal itself, the finding record and the status republishing, all pointed at the storage read",
    },
    does_not_overwrite: [
      `${DATASET_FILE} is read for its identities and left byte for byte as committed`,
      "`data/usd-layer1-inputs/gatherer-assignment-v1.json` keeps every identity the run published; none is deleted or rewritten",
      "no row in `data_gatherer_current_session_packages` is written, and no package is re-derived",
    ],
    what_this_does_not_establish: [
      "that the dataset is complete: six sessions of 521 are packaged and `is_complete_dataset` is false on every package",
      "that the release clock is verified: `clock_verified` is false on all six and availability rests on the ALFRED first-vintage boundary",
      "that six package identities are a readiness claim: `records_with_a_value: 0` counts an uncomputable derived transform over 2-5 observations, not missing data",
    ],
  };
}

function renderDoc({ seal, finding }) {
  const cell = (value) => String(value === null || value === undefined ? "" : value).replace(/\|/g, "\\|").trim();
  const lines = [
    "# Dataset version 3, sealed to the six packages storage holds",
    "",
    `Dataset version ${seal.dataset_version} · research only · \`${finding.status}\` · nothing recollected, nothing overwritten, no storage write`,
    "",
    "Three records describe the same six packaged sessions and, until now, two of them named different packages. This",
    "seal settles which set is real, keeps the other set in full, and lets the published status cite the same six",
    "identities the engine-facing file carries.",
    "",
    "## The four records",
    "",
    "| Record | File | Names the storage set | Packages |",
    "| --- | --- | --- | --- |",
  ];
  for (const row of finding.records) {
    lines.push(`| ${cell(row.record)} | \`${cell(row.file)}\` | ${row.names_the_storage_set ? "yes" : "**no**"} | ${cell(row.packages)} |`);
  }
  lines.push(
    "",
    `Storage and the controller artefact agree on **${finding.comparison.storage_against_controller.matched} of ${finding.comparison.storage_against_controller.of}** identities,`,
    `digests included. Storage and the run record agree on **${finding.comparison.storage_against_run_record.matched} of ${finding.comparison.storage_against_run_record.of}**:`,
    "the two sets do not intersect at all.",
    "",
    "## The sealed identities",
    "",
    `Sealed set digest \`${seal.storage.set_sha256}\` over ${seal.storage.packages} rows, read at ${seal.storage.read_at_utc}.`,
    "",
    "| Session | Package | Content sha256 |",
    "| --- | --- | --- |"
  );
  for (const row of seal.storage.identities) {
    lines.push(`| ${cell(row.session_date)} | \`${cell(row.package_id)}\` | \`${cell(row.content_sha256)}\` |`);
  }
  lines.push(
    "",
    `The run record's ${seal.run_record.packages} identities are kept in the seal under \`run_record\``,
    `(\`${seal.run_record.set_sha256}\`, \`${seal.run_record.status}\`, overlap ${seal.run_record.overlap}):`,
    "named, not deleted. A record that turns out to be stale is reconciled by name, so a reader can see what was",
    "believed before the storage read.",
    "",
    "## What was brought forward, and what was not",
    "",
    `The earlier seal fix is commits ${finding.the_earlier_fix.commits.join(" and ")} on \`${finding.the_earlier_fix.branch}\`,`,
    "off this branch, and it was not applied unchanged:",
    "",
    `> ${finding.the_earlier_fix.why_it_was_not_applied_unchanged}.`,
    "",
    "What came forward is the shape of that work, not its subject:",
    `${finding.the_earlier_fix.what_was_brought_forward}.`,
    "",
    "## What this does not do",
    ""
  );
  for (const line of finding.does_not_overwrite) lines.push(`- ${line}`);
  lines.push("", "## What this does not establish", "");
  for (const line of finding.what_this_does_not_establish) lines.push(`- ${line}`);
  lines.push(
    "",
    "Rebuild and check: `node scripts/build_gatherer_seal.js [--check]`. The seal is read by",
    "`node lib/layer1_backtesting/gatherer_status.js`, which publishes the storage identities and refuses to run",
    "against a seal that no longer reproduces.",
    ""
  );
  return lines.join("\n");
}

function writeOrCompare(file, text, check, drift) {
  const absolute = path.join(ROOT, file);
  const relative = file.replace(/\\/g, "/");
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
    if (current.replace(/\r\n/g, "\n") !== text) {
      drift.push(relative);
      process.stdout.write(`drift ${relative}\n`);
    } else {
      process.stdout.write(`unchanged ${relative}\n`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, "utf8");
  process.stdout.write(`wrote ${relative}\n`);
}

function main(argv) {
  const check = argv.includes("--check");
  const front = read(DATASET_FILE);
  const gatherer = read("data/usd-layer1-inputs/gatherer-assignment-v1.json");
  const seal = assertPointsAtStorage(buildSeal({ front, gatherer }));
  const assessment = assessSeal(seal, { front, gatherer });
  if (!assessment.ok) {
    process.stderr.write(`the seal would not be readable: ${assessment.problems.join("; ")}\n`);
    return 1;
  }
  const drift = [];
  writeOrCompare(SEAL_PATH, `${JSON.stringify(seal, null, 2)}\n`, check, drift);
  // The status publishes the sealed identities, so it is republished before the finding judges it.
  const statusCode = publishStatus(check ? ["--check"] : []);
  if (statusCode !== 0) {
    process.stderr.write("the status could not be republished from the seal, so the finding would describe a status that is not there\n");
    return 1;
  }
  const status = read(STATUS_PATH);
  const findingFromStatus = buildFinding({ front, gatherer, seal, status });
  writeOrCompare(FINDING_PATH, `${JSON.stringify(findingFromStatus, null, 2)}\n`, check, drift);
  writeOrCompare(DOC_PATH, renderDoc({ seal, finding: findingFromStatus }), check, drift);
  process.stdout.write(
    `dataset version ${seal.dataset_version} sealed to ${seal.storage.packages} storage identities ` +
      `(${seal.storage.set_sha256.slice(0, 8)}…), ${seal.run_record.packages} run-record identities superseded, overlap ${seal.run_record.overlap}\n`
  );
  if (check && drift.length) {
    process.stderr.write(`drift: ${drift.join(", ")}\n`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildFinding, renderDoc, main, DOC_PATH };
