"use strict";

/**
 * The export's window and dataset-version selection.
 *
 * The first slice was exported from a window that held one version, so the export could read whatever
 * storage returned. The full requested period does not have that property: it spans sessions stored under
 * earlier versions, and the gatherer has since written a later version over the window. These tests hold
 * the two things that make the difference safe - a window that is read from the committed period rather
 * than retyped, and a version pin that is checked against the rows instead of written over them.
 *
 * They read committed files and synthetic rows. Nothing here calls the network, the store or a model.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const exporter = require("../scripts/export_engine_input_dataset");

const ROOT = path.resolve(__dirname, "..");

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

const DEFINITION = Object.freeze({
  assignment: { id: "usd-l1-london-pit-conditional", version: "v0.1.2" },
  component: { id: "us_2y_yield", series_key: "DGS2" }
});

/** A stored row with no observation: enough for the selection rules, and carrying no value. */
function storedRow({ sessionDate = "2024-12-02", version = 4, packageId = null } = {}) {
  return {
    session_date: sessionDate,
    package_version: version,
    package_id: packageId || `dgs2-session-${sessionDate}-v${version}`,
    content_sha256: `sha256-of-${sessionDate}-v${version}`,
    package: {
      package: { value: null, source_status: "PUBLISHED_CURRENT" },
      observations: []
    }
  };
}

test("the first slice stays the default window, and `full` is read from the committed period", () => {
  assert.deepEqual(exporter.windowFromArgv([]), { start: "2026-11-23", end: "2026-11-30" });
  const recorded = readJson(exporter.WINDOW_PATH).window;
  assert.deepEqual(exporter.windowFromArgv(["--window", "full"]), { start: recorded.start, end: recorded.end });
  assert.deepEqual(exporter.fullWindow(), { start: "2024-12-01", end: "2026-11-30" });
});

test("a named window is parsed, and one that cannot be read is refused by name", () => {
  assert.deepEqual(exporter.windowFromArgv(["--window", "2025-01-02..2025-03-04"]), { start: "2025-01-02", end: "2025-03-04" });
  assert.deepEqual(exporter.windowFromArgv(["--window=2025-01-02..2025-03-04"]), { start: "2025-01-02", end: "2025-03-04" });
  assert.throws(() => exporter.windowFromArgv(["--window", "two years"]), /is neither "full" nor "<start>\.\.<end>"/);
  assert.throws(() => exporter.windowFromArgv(["--window", "2025-03-04..2025-01-02"]), /ends before it starts/);
});

test("a pinned dataset version is a whole number, and no version is invented from another spelling", () => {
  assert.equal(exporter.datasetVersionFromArgv([]), null);
  assert.equal(exporter.datasetVersionFromArgv(["--dataset-version", "4"]), 4);
  assert.equal(exporter.datasetVersionFromArgv(["--dataset-version=4"]), 4);
  assert.throws(() => exporter.datasetVersionFromArgv(["--dataset-version", "four"]), /is not a whole number/);
});

test("the read asks the store for the pinned version, and asks for no version when none is pinned", () => {
  const pinned = exporter.storedPackagesQuery({
    definition: DEFINITION,
    component: DEFINITION.component,
    window: exporter.fullWindow(),
    datasetVersion: 4
  });
  assert.match(pinned, /package_version=eq\.4/);
  assert.match(pinned, /session_date=gte\.2024-12-01/);
  assert.match(pinned, /session_date=lte\.2026-11-30/);
  const unpinned = exporter.storedPackagesQuery({ definition: DEFINITION, component: DEFINITION.component, window: exporter.fullWindow() });
  assert.doesNotMatch(unpinned, /package_version/);
});

test("an export handed another version's rows is refused rather than labelled with the pin", () => {
  assert.throws(
    () =>
      exporter.buildDataset({
        rows: [storedRow({ version: 3 })],
        definition: DEFINITION,
        window: { start: "2024-12-01", end: "2026-11-30" },
        readAt: "2026-12-06T00:00:00.000Z",
        datasetVersion: 4
      }),
    /dataset version 4 was pinned but the stored rows carry version 3/
  );
});

test("a window holding two versions is refused: one export is one version", () => {
  assert.throws(
    () =>
      exporter.buildDataset({
        rows: [storedRow({ version: 3 }), storedRow({ sessionDate: "2024-12-03", version: 4 })],
        definition: DEFINITION,
        window: { start: "2024-12-01", end: "2026-11-30" },
        readAt: "2026-12-06T00:00:00.000Z"
      }),
    /the window holds more than one dataset version \(3, 4\); one export is one version/
  );
});

test("an empty read names the version and the window that were asked for", () => {
  assert.throws(
    () =>
      exporter.buildDataset({
        rows: [],
        definition: DEFINITION,
        window: { start: "2024-12-01", end: "2026-11-30" },
        readAt: "2026-12-06T00:00:00.000Z",
        datasetVersion: 4
      }),
    /no stored package rows were returned for dataset version 4 in 2024-12-01\.\.2026-11-30/
  );
});

test("the dataset records whether its version was pinned, without assigning the version itself", () => {
  const pinned = exporter.buildDataset({
    rows: [storedRow({ version: 4 })],
    definition: DEFINITION,
    window: { start: "2024-12-01", end: "2026-11-30" },
    readAt: "2026-12-06T00:00:00.000Z",
    datasetVersion: 4
  });
  assert.equal(pinned.dataset.dataset_version, 4);
  assert.equal(pinned.dataset.pinned_version, 4);
  assert.deepEqual(pinned.dataset.window, { start: "2024-12-01", end: "2026-11-30", sessions: 1 });
  assert.equal(pinned.records.length, 1);

  const read = exporter.buildDataset({
    rows: [storedRow({ version: 3 })],
    definition: DEFINITION,
    window: { start: "2026-11-23", end: "2026-11-30" },
    readAt: "2026-12-06T00:00:00.000Z"
  });
  assert.equal(read.dataset.dataset_version, 3, "the version is the stored one");
  assert.equal(read.dataset.pinned_version, null, "no pin was given, so none is recorded");
});
