// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Bind the vintage window". ALFRED refuses a realtime_end that is not a real vintage date, so
// the two observation requests are closed on a published DGS2 vintage. Which one is decided by the
// last requested session's 05:00 Europe/London input cutoff, not by the newest vintage in the
// archive: a publication after that instant was never available to this slice. A vintage older than
// the requested window stops the run here instead of returning a different question.
const plan = $("Plan the bounded window").first().json;
const response = $input.first().json;
const vintageDates = Array.isArray(response.vintage_dates) ? response.vintage_dates : [];

const bound = DataGathererDgs2Runtime.bindVintageEnd({
  window: plan.window,
  sessions: plan.sessions,
  vintageDates: vintageDates,
  queries: plan.queries
});

const withTransport = query => Object.assign({ file_type: "json" }, query);

return [
  {
    json: {
      bundle_version: plan.bundle_version,
      bundle_sha256: plan.bundle_sha256,
      window: plan.window,
      definition: plan.definition,
      identity: plan.identity,
      identity_claims: plan.identity_claims,
      sessions: plan.sessions,
      series_id: plan.series_id,
      source_manifest_name: plan.source_manifest_name,
      package_version: plan.package_version,
      evidence_window_days: plan.evidence_window_days,
      realtime_end: bound.realtimeEnd,
      input_cutoff_at_utc: bound.inputCutoffAtUtc,
      input_cutoff_session: bound.inputCutoffSession,
      vintage_dates_seen: vintageDates.length,
      initial_release_path: bound.queries.initial_release.path,
      initial_release_query: withTransport(bound.queries.initial_release.query),
      vintage_matrix_path: bound.queries.vintage_matrix.path,
      vintage_matrix_query: withTransport(bound.queries.vintage_matrix.query)
    }
  }
];
