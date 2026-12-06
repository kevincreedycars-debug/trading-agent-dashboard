// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Plan the bounded window". It checks the identity this workflow was built for FIRST, then
// resolves the committed assignment definition into the session dates of this slice and the ALFRED
// requests they need. It performs no network call: the requests are data for the HTTP nodes that
// follow, and no HTTP node is reachable on a path that skips this node.
const WINDOW = __WINDOW__;
const DEFINITION = __DEFINITION__;
const SOURCE_MANIFEST_NAME = __SOURCE_MANIFEST_NAME__;
const SERIES_ID = __SERIES_ID__;
// The package version this run writes. Versions 1 to 3 are stored and stay as they were stored.
const PACKAGE_VERSION = __PACKAGE_VERSION__;
// null keeps every row in each package (versions 1-3); a number bounds the evidence a package carries
// to the lookback window that ends at its own session (version 4 of the full window).
const EVIDENCE_WINDOW_DAYS = __EVIDENCE_WINDOW_DAYS__;
// 0 for a run that declares no warm-up (versions 1-4); version 5 reads the calendar days before its
// first session as operands for the transform the first sessions declare. Warm-up observations are not
// sessions: they add no package and are never selected as a session's reading.
const WARM_UP_DAYS = __WARM_UP_DAYS__;
// null for a run that reads only what the window granted; the date the recorded collection
// authorisation bounds its archive request at, so a warm-up cannot widen the read past the record.
const WARM_UP_FLOOR = __WARM_UP_FLOOR__;
const IDENTITY = __IDENTITY__;

// The identity gate. An incomplete identity refuses here, and so does a definition that describes a
// different assignment, version or period. Neither is defaulted from another model.
DataGathererDgs2Runtime.assertOperationIdentity(IDENTITY);
DataGathererDgs2Runtime.assertDefinitionIdentity(DEFINITION);

// A caller (the webhook body, or the manual trigger's empty item) may restate the identity it
// expects. What it states has to agree exactly with the workflow's own identity: a partial statement
// is refused rather than completed from a default, and a claim about another model, version or period
// stops the run before the first provider request.
//
// The webhook trigger hands over { headers, query, body }, so a claim sits at body.identity; a manual
// trigger hands over an empty item and states nothing. Reading only the top level would have ignored
// a caller's claim, which is the failure this gate exists to prevent.
const incoming = ($input.first() && $input.first().json) || {};
const envelope = incoming && typeof incoming === "object" && incoming.body && typeof incoming.body === "object"
  ? incoming.body
  : incoming;
const claims = (envelope && envelope.identity) || envelope || {};
const requested = {};
for (const field of DataGathererDgs2Runtime.IDENTITY_FIELDS) {
  if (claims && claims[field] !== undefined && claims[field] !== null) requested[field] = claims[field];
}
const CHECKED_IDENTITY = DataGathererDgs2Runtime.applyRequestedIdentity(IDENTITY, requested);

const sessions = DataGathererDgs2Runtime.sessions(DEFINITION, WINDOW);
if (!Array.isArray(sessions) || sessions.length === 0) {
  throw new Error("the assignment definition produced no sessions for " + WINDOW.start + ".." + WINDOW.end);
}

// file_type is a transport detail, and api_key belongs to the credential: neither is in the plan.
const withTransport = query => Object.assign({ file_type: "json" }, query);
// The vintage-dates read is bounded on the last session's date, so the requested sessions decide
// which vintages ALFRED is asked about, not the archive's newest vintage.
const plan = DataGathererDgs2Runtime.queries(WINDOW, sessions, WARM_UP_DAYS, WARM_UP_FLOOR);

return [
  {
    json: {
      bundle_version: DataGathererDgs2Runtime.BUNDLE_VERSION,
      bundle_sha256: DataGathererDgs2Runtime.BUNDLE_SHA256,
      identity: CHECKED_IDENTITY,
      identity_claims: Object.keys(requested).length ? requested : null,
      window: WINDOW,
      definition: DEFINITION,
      sessions: sessions,
      series_id: SERIES_ID,
      source_manifest_name: SOURCE_MANIFEST_NAME,
      package_version: PACKAGE_VERSION,
      evidence_window_days: EVIDENCE_WINDOW_DAYS,
      warm_up_days: WARM_UP_DAYS,
      warm_up_floor: WARM_UP_FLOOR,
      // realtime_end stays unbound until the vintage archive has been read.
      queries: plan,
      vintage_dates_path: plan.vintage_dates.path,
      vintage_dates_query: withTransport(plan.vintage_dates.query)
    }
  }
];
