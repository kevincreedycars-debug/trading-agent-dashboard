// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Build and validate". Both ALFRED bodies, the bound window and the source manifest are
// already in the run; this node maps them through the same code the CLI uses, validates the result
// and refuses the run before any database call if anything disagrees.
const plan = $("Bind the vintage window").first().json;
const initialBody = $("ALFRED initial releases").first().json;
const matrixBody = $("ALFRED vintage matrix").first().json;

let manifestRows = [];
try {
  manifestRows = $("Resolve source manifest").all().map(item => item.json);
} catch (error) {
  manifestRows = [];
}
const manifest = manifestRows.find(row => row && row.id) || null;
if (!manifest) {
  throw new Error(
    'no historical_source_manifests row named "' +
      plan.source_manifest_name +
      '"; the slice cannot record its provenance and must not be stored without it'
  );
}

// The vintage matrix must have been read at the same vintage as the initial releases, or the two
// bodies would describe different archives.
if (matrixBody.realtime_end && matrixBody.realtime_end !== plan.realtime_end) {
  throw new Error(
    "the vintage matrix was read at " + matrixBody.realtime_end + " but the window is bound to " + plan.realtime_end
  );
}

// The retrieval receipt is the instant this run read the ALFRED responses. The run key does not
// depend on it, so a re-retrieval is a replay of the same run and not a new one.
const retrievedAtUtc = new Date().toISOString();
const responses = DataGathererDgs2Runtime.normalize({
  seriesId: plan.series_id,
  initialRelease: initialBody,
  vintageMatrix: matrixBody,
  initialReleaseRequest: {
    url: DataGathererDgs2Runtime.describeUrl(plan.initial_release_path, plan.initial_release_query),
    retrieved_at_utc: retrievedAtUtc
  },
  vintageMatrixRequest: {
    url: DataGathererDgs2Runtime.describeUrl(plan.vintage_matrix_path, plan.vintage_matrix_query),
    retrieved_at_utc: retrievedAtUtc
  }
});

const result = DataGathererDgs2Runtime.build({
  definition: plan.definition,
  sessions: plan.sessions,
  window: plan.window,
  initialRelease: responses.initialRelease,
  vintageMatrix: responses.vintageMatrix,
  retrieval: {
    status: "OK",
    retrieved_at_utc: retrievedAtUtc,
    request_id: "alfred:dgs2:" + plan.window.start + ".." + plan.window.end
  },
  sourceManifestId: manifest.id,
  generatedAtUtc: new Date().toISOString(),
  workflow: { id: $workflow.id, name: $workflow.name, execution_id: $execution.id },
  requestCount: 4,
  // Versions 1 and 2 stay as they are stored; this run writes version 3 beside them.
  packageVersion: plan.package_version
});

if (!result.verdict.ok) {
  throw new Error("the slice refused itself: " + JSON.stringify(result.verdict.errors));
}

return [
  {
    json: {
      bundle_version: result.bundle_version,
      bundle_sha256: result.bundle_sha256,
      package_version: result.package_version,
      run_key: result.run_key,
      payload_sha256: result.payload_sha256,
      realtime_end: result.realtime_end,
      input_cutoff_at_utc: result.input_cutoff_at_utc,
      input_cutoff_session: result.input_cutoff_session,
      vintage_columns: result.vintage_columns,
      initial_row_count: result.initial_row_count,
      released_in_window: result.released_in_window,
      summary: result.summary,
      verdict: result.verdict,
      source_manifest_id: manifest.id,
      source_manifest_name: manifest.manifest_name || plan.source_manifest_name,
      request_id: "alfred:dgs2:" + plan.window.start + ".." + plan.window.end,
      payload: result.payload
    }
  }
];
