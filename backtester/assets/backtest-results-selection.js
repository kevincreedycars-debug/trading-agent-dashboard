/* Reproducible example selection for the Backtest Results gallery.

 * The gallery offers five wins (outcome target) and five losses (outcome stop) per market and per rule, and the
 * five are not picked by hand. Each filled path is keyed by the SHA-256 digest of one line of text built from the
 * four fields the artefact publishes for it:

 *     <rule>|<market>|<date>|<direction>|<line>

 * and the examples are the five targets and the five stops with the smallest digest, compared as lower-case hex.
 * The rule is deterministic: the same artefacts give the same examples on any machine, a reader can recompute a
 * digest with any SHA-256 tool, and nothing here reads a clock, a random source or a file. Where a group has
 * fewer than five of an outcome, every one it has is listed and the count is stated rather than padded.

 * SHA-256 is implemented here, synchronously and without a dependency, so the page computes the same digest the
 * test computes with node:crypto. The digest covers UTF-8 bytes and the line is always ASCII.
 */
(function (root) {
  "use strict";

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function rotr(value, bits) { return (value >>> bits) | (value << (32 - bits)); }

  function utf8Bytes(input) {
    var bytes = [];
    for (var index = 0; index < input.length; index += 1) {
      var code = input.charCodeAt(index);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < input.length) {
        var next = input.charCodeAt(index + 1);
        var point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index += 1;
        bytes.push(0xf0 | (point >> 18), 0x80 | ((point >> 12) & 0x3f), 0x80 | ((point >> 6) & 0x3f),
          0x80 | (point & 0x3f));
      } else {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return bytes;
  }

  /** The SHA-256 digest of a string, as 64 lower-case hex characters. */
  function sha256(value) {
    var bytes = utf8Bytes(text(value));
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var padded = bytes.slice();
    var bitLength = bytes.length * 8;
    padded.push(0x80);
    while (padded.length % 64 !== 56) padded.push(0);
    var high = Math.floor(bitLength / 4294967296);
    var low = bitLength >>> 0;
    padded.push((high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff);
    padded.push((low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff);

    var w = new Array(64);
    for (var offset = 0; offset < padded.length; offset += 64) {
      var index;
      for (index = 0; index < 16; index += 1) {
        w[index] = ((padded[offset + index * 4] << 24) | (padded[offset + index * 4 + 1] << 16) |
          (padded[offset + index * 4 + 2] << 8) | padded[offset + index * 4 + 3]) >>> 0;
      }
      for (index = 16; index < 64; index += 1) {
        var s0 = rotr(w[index - 15], 7) ^ rotr(w[index - 15], 18) ^ (w[index - 15] >>> 3);
        var s1 = rotr(w[index - 2], 17) ^ rotr(w[index - 2], 19) ^ (w[index - 2] >>> 10);
        w[index] = (w[index - 16] + s0 + w[index - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (index = 0; index < 64; index += 1) {
        var upper = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var choose = (e & f) ^ (~e & g);
        var temp1 = (hh + upper + choose + K[index] + w[index]) >>> 0;
        var lower = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var majority = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (lower + majority) >>> 0;
        hh = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return h.map(function (word) { return ("00000000" + word.toString(16)).slice(-8); }).join("");
  }

  /** The line of text a path is keyed on: rule, market, date, direction and line, joined by a bar. */
  function selectionText(entry) {
    return [text(entry.rule), text(entry.market), text(entry.date), text(entry.direction),
      text(entry.line)].join("|");
  }

  function keyOf(entry) { return sha256(selectionText(entry)); }

  function compareKeys(left, right) {
    if (left.key < right.key) return -1;
    if (left.key > right.key) return 1;
    // Two paths with one digest is not something the artefact produces; if it ever did, the date and the line
    // settle it so the order is still total and still reproducible.
    var byDate = text(left.entry.date).localeCompare(text(right.entry.date));
    if (byDate !== 0) return byDate;
    return text(left.entry.line).localeCompare(text(right.entry.line));
  }

  /**
   * The five wins and five losses per market, rule and pass.
   * entries: [{ market, rule, pass, date, direction, line, outcome, ...anything else the caller keeps }].
   * options.order: [{ market, rule, pass }] in the order the groups are listed; any group not named follows by key.
   * Returns { size, groups: [{ market, rule, pass, targets, stops, wins, losses }], rule }.
   */
  function selectExamples(entries, options) {
    var opts = options || {};
    var size = opts.perGroup || 5;
    var order = opts.order || [];
    var groups = {};
    (entries || []).forEach(function (entry) {
      if (!entry) return;
      var key = text(entry.market) + "|" + text(entry.rule) + "|" + text(entry.pass);
      if (!groups[key]) {
        groups[key] = { market: text(entry.market), rule: text(entry.rule), pass: text(entry.pass), targets: [], stops: [] };
      }
      var bucket = groups[key];
      if (text(entry.outcome) === "target") bucket.targets.push({ key: keyOf(entry), entry: entry });
      if (text(entry.outcome) === "stop") bucket.stops.push({ key: keyOf(entry), entry: entry });
    });
    var ranked = Object.keys(groups).map(function (key) {
      var bucket = groups[key];
      var position = -1;
      order.forEach(function (pair, index) {
        if (text(pair.market) === bucket.market && text(pair.rule) === bucket.rule && text(pair.pass) === bucket.pass) {
          position = index;
        }
      });
      return { key: key, bucket: bucket, position: position };
    }).sort(function (left, right) {
      var leftRank = left.position < 0 ? order.length : left.position;
      var rightRank = right.position < 0 ? order.length : right.position;
      if (leftRank !== rightRank) return leftRank - rightRank;
      return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
    });
    var out = ranked.map(function (row) {
      var bucket = row.bucket;
      bucket.targets.sort(compareKeys);
      bucket.stops.sort(compareKeys);
      return {
        market: bucket.market,
        rule: bucket.rule,
        pass: bucket.pass,
        targets: bucket.targets.length,
        stops: bucket.stops.length,
        wins: bucket.targets.slice(0, size).map(function (item) { return item.entry; }),
        losses: bucket.stops.slice(0, size).map(function (item) { return item.entry; })
      };
    });
    return {
      size: size,
      groups: out,
      rule: "the five targets (wins) and the five stops (losses) per market, rule and pass with the smallest " +
        "SHA-256 of \"<rule>|<market>|<date>|<direction>|<line>\""
    };
  }

  var api = {
    sha256: sha256,
    selectionText: selectionText,
    keyOf: keyOf,
    selectExamples: selectExamples
  };

  if (root) { root.BacktestResultsSelection = api; }
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);
