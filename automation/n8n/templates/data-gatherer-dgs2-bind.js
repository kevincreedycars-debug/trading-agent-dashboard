// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Bind the vintage window". ALFRED refuses a realtime_end that is not a real vintage date, so
// the two observation requests are closed on the newest published DGS2 vintage. A vintage older
// than the requested window stops the run here instead of returning a different question.
const plan = $("Plan the bounded window").first().json;
const response = $input.first().json;
const vintageDates = Array.isArray(response.vintage_dates) ? response.vintage_dates : [];

const bound = DataGathererDgs2Runtime.bindVintageEnd({
  window: plan.window,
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
      sessions: plan.sessions,
      series_id: plan.series_id,
      source_manifest_name: plan.source_manifest_name,
      realtime_end: bound.realtimeEnd,
      vintage_dates_seen: vintageDates.length,
      initial_release_path: bound.queries.initial_release.path,
      initial_release_query: withTransport(bound.queries.initial_release.query),
      vintage_matrix_path: bound.queries.vintage_matrix.path,
      vintage_matrix_query: withTransport(bound.queries.vintage_matrix.query)
    }
  }
];
