// Appended below the generated bundle, so DataGathererDgs2Runtime is in scope.
//
// Node: "Chunk the payload". n8n runs the next node once per item, so returning one item per batch is
// how a 521-package dataset reaches storage without one call that exceeds the database's statement
// timeout (the first full-window attempt failed with 57014 and wrote nothing). Every batch carries the
// same run receipt, which is what the RPC records observations_seen and packages_built from; the
// observations and the availability evidence travel with the first batch only.
const built = $("Build and validate").first().json;
const CHUNK_SIZE = 60;
const packages = Array.isArray(built.payload.packages) ? built.payload.packages : [];
const checkpoints = Array.isArray(built.payload.checkpoints) ? built.payload.checkpoints : [];
const chunkCount = Math.max(1, Math.ceil(packages.length / CHUNK_SIZE));
const items = [];
for (let start = 0; start < Math.max(packages.length, 1); start += CHUNK_SIZE) {
  const index = items.length;
  const payload = Object.assign({}, built.payload, {
    observations: index === 0 ? built.payload.observations : [],
    evidence: index === 0 ? built.payload.evidence : [],
    packages: packages.slice(start, start + CHUNK_SIZE),
    checkpoints: checkpoints.slice(start, start + CHUNK_SIZE)
  });
  items.push({
    json: {
      chunk: index + 1,
      chunks: chunkCount,
      packages_in_chunk: payload.packages.length,
      identity: built.identity,
      run_key: built.run_key,
      payload: payload
    }
  });
}
return items;
