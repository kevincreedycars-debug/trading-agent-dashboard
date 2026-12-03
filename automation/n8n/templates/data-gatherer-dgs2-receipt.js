// Appended below the generated bundle, so nothing here needs require().
//
// Node: "Slice receipt". The ingest RPC has answered; this node refuses a receipt that does not
// describe the run that was just built, and prints the counts an operator needs. It writes nothing.
const built = $("Build and validate").first().json;
const stored = $input.first().json;

if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
  throw new Error("the ingest RPC returned no jsonb receipt: " + JSON.stringify(stored).slice(0, 400));
}
if (!stored.run_id || !stored.run_key) {
  throw new Error("the ingest RPC returned no run identity: " + JSON.stringify(stored).slice(0, 400));
}
if (stored.run_key !== built.run_key) {
  throw new Error(
    "the stored run key " + stored.run_key + " is not the run this workflow built; the slice was not stored"
  );
}

const expectedPackages = built.summary.sessions.length;
const expectedObservations = built.payload.observations.length;
const expectedEvidence = built.payload.evidence.length;
const mismatches = [];
if (stored.checkpoints_upserted !== expectedPackages) {
  mismatches.push("checkpoints " + stored.checkpoints_upserted + " != sessions " + expectedPackages);
}
if (stored.packages_stored !== expectedPackages) {
  mismatches.push("stored packages " + stored.packages_stored + " != sessions " + expectedPackages);
}
if (stored.observations_upserted !== expectedObservations) {
  mismatches.push("observations " + stored.observations_upserted + " != payload " + expectedObservations);
}
if (stored.evidence_upserted !== expectedEvidence) {
  mismatches.push("evidence " + stored.evidence_upserted + " != payload " + expectedEvidence);
}
if (mismatches.length > 0) {
  throw new Error("the stored slice does not match the built slice: " + mismatches.join("; "));
}

return [
  {
    json: {
      ok: true,
      run_id: stored.run_id,
      run_key: stored.run_key,
      deployment_status: built.payload.run.deployment_status,
      package_version: built.package_version,
      package_version_policy: built.payload.run.package_version_policy,
      bundle_version: built.bundle_version,
      bundle_sha256: built.bundle_sha256,
      payload_sha256: built.payload_sha256,
      realtime_end: built.realtime_end,
      input_cutoff_at_utc: built.input_cutoff_at_utc,
      input_cutoff_session: built.input_cutoff_session,
      vintage_columns: built.vintage_columns,
      initial_row_count: built.initial_row_count,
      released_in_window: built.released_in_window,
      status_counts: built.summary.status_counts,
      observation_summary: built.summary.observation_summary,
      sessions: built.summary.sessions,
      storage: {
        observations_upserted: stored.observations_upserted,
        evidence_upserted: stored.evidence_upserted,
        packages_inserted: stored.packages_inserted,
        packages_skipped: stored.packages_skipped,
        packages_stored: stored.packages_stored,
        checkpoints_upserted: stored.checkpoints_upserted
      },
      workflow: { id: $workflow.id, name: $workflow.name, execution_id: $execution.id }
    }
  }
];
