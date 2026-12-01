// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Plan the bounded window". It resolves the committed assignment definition into the six
// session dates of this slice and the ALFRED requests they need. It performs no network call: the
// requests are data for the HTTP nodes that follow.
const WINDOW = __WINDOW__;
const DEFINITION = __DEFINITION__;
const SOURCE_MANIFEST_NAME = __SOURCE_MANIFEST_NAME__;
const SERIES_ID = __SERIES_ID__;

const sessions = DataGathererDgs2Runtime.sessions(DEFINITION, WINDOW);
if (!Array.isArray(sessions) || sessions.length === 0) {
  throw new Error("the assignment definition produced no sessions for " + WINDOW.start + ".." + WINDOW.end);
}

// file_type is a transport detail, and api_key belongs to the credential: neither is in the plan.
const withTransport = query => Object.assign({ file_type: "json" }, query);
const plan = DataGathererDgs2Runtime.queries(WINDOW);

return [
  {
    json: {
      bundle_version: DataGathererDgs2Runtime.BUNDLE_VERSION,
      bundle_sha256: DataGathererDgs2Runtime.BUNDLE_SHA256,
      window: WINDOW,
      definition: DEFINITION,
      sessions: sessions,
      series_id: SERIES_ID,
      source_manifest_name: SOURCE_MANIFEST_NAME,
      // realtime_end stays unbound until the vintage archive has been read.
      queries: plan,
      vintage_dates_path: plan.vintage_dates.path,
      vintage_dates_query: withTransport(plan.vintage_dates.query)
    }
  }
];
