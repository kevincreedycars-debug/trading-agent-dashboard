// The cTrader snapshot script's own behaviour around the connection: the token renewal margin it passes to the
// credentials path, the read it retries on a fresh connection, and the connection record it shares with the
// copier. The broker read itself is a stub here; the relay modules it requires are the repository's own.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.CTRADER_RELAY_DIR = path.join(__dirname, "..", "ctrader", "relay", "src");
const snapshotScript = require(path.join(__dirname, "..", "ctrader", "copier", "live-copier-snapshot.js"));

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "copier-snapshot-test-"));
}

function argv(over = {}) {
  return [
    "--vault", "C:/vault/ctrader.vault.json",
    "--login", "7348195",
    "--confirm-account", "42585819",
    "--symbols", "C:/data/symbols.json",
    "--out", over.out || path.join(tempDir(), "snapshot.json"),
    "--connection-health", over.connectionHealth || path.join(tempDir(), "connection-health.json"),
    "--attempts", String(over.attempts === undefined ? 2 : over.attempts),
    "--retry-delay-seconds", "0"
  ];
}

function document(over = {}) {
  return {
    schema_version: "ctrader-account-snapshot-v1",
    generated_at_utc: "2026-12-23T09:00:00.000Z",
    read_only: true,
    order_functions_called: false,
    account: { account_id: "42585819", balance: 10000, connected: true },
    symbols: { BTCUSD: { symbol: "BTCUSD", symbol_id: 41 } },
    references: { BTCUSD: 90000 },
    positions: [],
    orders: [],
    deals: [],
    ...over
  };
}

test("the snapshot's arguments carry the connection record and the retry count, and default to three attempts", () => {
  const options = snapshotScript.parseArgs(["--vault", "v", "--login", "1", "--out", "o"]);
  assert.equal(options.connectionHealth, null);
  assert.equal(options.attempts, snapshotScript.SNAPSHOT_ATTEMPTS);
  assert.equal(options.attempts, 3);
  assert.equal(options.retryDelayMs, snapshotScript.SNAPSHOT_RETRY_DELAY_MS);
  const withRecord = snapshotScript.parseArgs(["--vault", "v", "--login", "1", "--out", "o", "--connection-health", "c:/h.json", "--attempts", "4"]);
  assert.equal(withRecord.connectionHealth, "c:/h.json");
  assert.equal(withRecord.attempts, 4);
  assert.throws(() => snapshotScript.parseArgs(["--vault", "v", "--login", "1", "--out", "o", "--attempts", "0"]), /positive whole number/);
});

test("a snapshot whose token is renewed records the renewal and writes the document as before", async () => {
  const out = path.join(tempDir(), "snapshot.json");
  const healthFile = path.join(tempDir(), "connection-health.json");
  const args = argv({ out, connectionHealth: healthFile });
  const seen = [];
  const code = await snapshotScript.main(args, {
    now: () => Date.parse("2026-12-23T09:00:00.000Z"),
    sleep: async () => {},
    snapshot: async (options, deps) => {
      seen.push({ options, deps });
      return { document: document(), refreshed: true };
    }
  });
  assert.equal(code, 0);
  assert.equal(seen.length, 1);
  // The credentials path is given the module's own refresh, and the margin covers a ten-minute task.
  assert.equal(typeof seen[0].deps.refresh, "function");
  assert.equal(seen[0].deps.marginMs, snapshotScript.SNAPSHOT_REFRESH_MARGIN_MS);
  assert.equal(snapshotScript.SNAPSHOT_REFRESH_MARGIN_MS, 11 * 60 * 1000);
  assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).account.account_id, "42585819");
  const record = JSON.parse(fs.readFileSync(healthFile, "utf8"));
  assert.equal(record.state, "ok");
  assert.equal(record.last_attempt.source, "snapshot");
  assert.equal(record.last_attempt.phase, "read");
  assert.equal(record.refreshes_total, 1);
  assert.equal(record.failures_total, 0);
});

test("a read that fails once is tried again, and the outage is recorded with its duration", async () => {
  let clock = Date.parse("2026-12-23T09:00:00.000Z");
  const out = path.join(tempDir(), "snapshot.json");
  const healthFile = path.join(tempDir(), "connection-health.json");
  let calls = 0;
  const code = await snapshotScript.main(argv({ out, connectionHealth: healthFile, attempts: 2 }), {
    now: () => clock,
    sleep: async () => {},
    snapshot: async () => {
      calls += 1;
      if (calls === 1) {
        const error = new Error("the token endpoint could not be reached");
        error.code = "token_endpoint_unreachable";
        throw error;
      }
      clock += 45000;
      return { document: document(), refreshed: false };
    }
  });
  assert.equal(code, 0);
  assert.equal(calls, 2);
  const record = JSON.parse(fs.readFileSync(healthFile, "utf8"));
  assert.equal(record.state, "ok");
  assert.equal(record.failures_total, 1);
  assert.equal(record.outages.length, 1);
  assert.equal(record.outages[0].first_code, "token_endpoint_unreachable");
  assert.equal(record.outages[0].failed_attempts, 1);
  assert.equal(record.outages[0].duration_seconds, 45);
  assert.equal(record.outages[0].recovered_by, "connect");
  assert.equal(fs.existsSync(out), true);
});

test("a read that never succeeds is recorded as a failure and the run rejects with the last error", async () => {
  const healthFile = path.join(tempDir(), "connection-health.json");
  const out = path.join(tempDir(), "snapshot.json");
  await assert.rejects(
    snapshotScript.main(argv({ out, connectionHealth: healthFile, attempts: 2 }), {
      now: () => Date.parse("2026-12-23T09:00:00.000Z"),
      sleep: async () => {},
      snapshot: async () => {
        const error = new Error("the socket was closed by the peer");
        error.code = "socket_closed";
        throw error;
      }
    }),
    /socket was closed/
  );
  assert.equal(fs.existsSync(out), false);
  const record = JSON.parse(fs.readFileSync(healthFile, "utf8"));
  assert.equal(record.state, "failing");
  assert.equal(record.failures_total, 2);
  assert.equal(record.open_outage.first_code, "socket_closed");
  assert.equal(record.open_outage.failed_attempts, 2);
});
