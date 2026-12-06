// Appended below the generated bundle, so nothing here needs require().
//
// Node: "Slice receipt". The ingest RPC has answered for every batch; this node refuses a receipt
// that does not describe the run that was just built, and prints the counts an operator needs. It
// writes nothing.
const built = $("Build and validate").first().json;
const responses = $("Persist slice").all().map(item => item.json);
const stored = responses[responses.length - 1];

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
const wrongBatch = responses.find(entry => entry && entry.run_key !== built.run_key);
if (wrongBatch) {
  throw new Error("a batch was stored under a different run key: " + JSON.stringify(wrongBatch).slice(0, 400));
}

// A batched write reports its own batch, so the totals are summed across the answers rather than read
// from the last one. packages_stored is cumulative in the database and is read from the last answer.
const sum = field => responses.reduce((total, entry) => total + (Number(entry && entry[field]) || 0), 0);
const expectedPackages = built.summary.sessions.length;
const expectedObservations = built.payload.observations.length;
const expectedEvidence = built.payload.evidence.length;
const totals = {
  observations_upserted: sum("observations_upserted"),
  evidence_upserted: sum("evidence_upserted"),
  packages_inserted: sum("packages_inserted"),
  packages_skipped: sum("packages_skipped"),
  packages_stored: Number(stored.packages_stored) || 0,
  checkpoints_upserted: sum("checkpoints_upserted")
};
const mismatches = [];
if (totals.checkpoints_upserted !== expectedPackages) {
  mismatches.push("checkpoints " + totals.checkpoints_upserted + " != sessions " + expectedPackages);
}
if (totals.packages_stored !== expectedPackages) {
  mismatches.push("stored packages " + totals.packages_stored + " != sessions " + expectedPackages);
}
if (totals.observations_upserted !== expectedObservations) {
  mismatches.push("observations " + totals.observations_upserted + " != payload " + expectedObservations);
}
if (totals.evidence_upserted !== expectedEvidence) {
  mismatches.push("evidence " + totals.evidence_upserted + " != payload " + expectedEvidence);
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
      identity: built.identity,
      identity_claims: built.identity_claims,
      deployment_status: built.payload.run.deployment_status,
      package_version: built.package_version,
      evidence_window_days: built.evidence_window_days,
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
      chunks: responses.length,
      storage: totals,
      workflow: { id: $workflow.id, name: $workflow.name, execution_id: $execution.id }
    }
  }
];
