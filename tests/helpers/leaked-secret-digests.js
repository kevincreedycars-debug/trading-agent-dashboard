"use strict";

// A denylist of credentials that must never appear in generated output, held as digests rather than values.
//
// Two generated-output tests used to carry three live keys verbatim so they could assert the key was absent.
// That turned a guard into a secret: the value sat in the repository in plain text, and a reader of the test
// could lift it. The values were reported exposed and are being rotated, and the guards now compare a digest
// instead:
//
//   * the value never appears in the repository;
//   * detection is exact - a token whose sha256 equals one of these digests is the reported credential;
//   * a rotation needs no edit here, because a rotated key was never one of these digests.
//
// A digest of a high-entropy key does not disclose the key. `add` below is how a newly reported leak is added:
//   node -e "process.stdout.write(require('./tests/helpers/leaked-secret-digests').digestOf(process.argv[1]))" <value>
// — run it in a shell where the value is not echoed, and commit only the digest.

const crypto = require("node:crypto");

const DIGESTS = Object.freeze([
  // FRED API key, in the committed n8n exports under exports/*_collector.json (redacted 2026-12-07).
  "b4f0394cb973b85f24bd792701bf4f4259fbf24230d76fe430f8c6d4e3b9e868",
  // Alpha Vantage key, in the same exports (redacted 2026-12-07).
  "895d509ce8005c4652289330438c7318ebc2d91453392dabdac3b8f10ef4f441",
  // The marketplace key that the same exports carried beside them (redacted 2026-12-07).
  "6035ec267c0de363066bbb650b85a65015a14beca4880c0dd99e8ceb303f27c9",
]);

const TOKEN = /[A-Za-z0-9_-]{16,}/g;

function digestOf(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

/** Every token in `text` whose digest is on the denylist, returned as the token's position and digest only. */
function leakedTokens(text) {
  const found = [];
  const haystack = String(text === undefined || text === null ? "" : text);
  const tokens = haystack.match(TOKEN) || [];
  const seen = new Set();
  for (const token of tokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    const digest = digestOf(token);
    if (DIGESTS.indexOf(digest) !== -1) {
      found.push({ digest, at: haystack.indexOf(token), length: token.length });
    }
  }
  return found;
}

/** True when the text carries a value on the denylist. The value itself is never returned. */
function carriesLeakedSecret(text) {
  return leakedTokens(text).length > 0;
}

module.exports = { DIGESTS, digestOf, leakedTokens, carriesLeakedSecret };
