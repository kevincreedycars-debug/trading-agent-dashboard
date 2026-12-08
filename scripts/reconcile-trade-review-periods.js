// Two consecutive reviews, reconciled: this night's week and month, last night's, and the night's own money.
//
//   node scripts/reconcile-trade-review-periods.js --previous <prev case json> --current <this case json> [--out <md>]
//
// Consecutive WTD and MTD figures are not expected to differ by exactly one day's realised P/L, and the reasons are not
// noise: a window that moves, an account whose copies entered the period only in this build, a ticket whose amount the
// record revised between reads, a close that left the record. Each of those is counted here, per ticket, from the two
// case JSONs' own ledgers - so the difference between the two nights is explained rather than asserted away.
//
// The check inside one build is the other half: this night's week is its own closes before the day plus the day, at full
// precision. A figure that fails that is an arithmetic fault in the build, not a difference between two nights.
const fs = require("node:fs");

function readJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${what} could not be read: ${error.message}`);
  }
}

const money = value => (value === null || value === undefined ? "Unavailable" : `${value < 0 ? "\u2212" : "+"}${Math.abs(Number(value)).toFixed(2)}`);
const round2 = value => Math.round(Number(value) * 100) / 100;

function periodOf(doc, key) {
  const periods = doc && doc.summary && doc.summary.periods && Array.isArray(doc.summary.periods.periods) ? doc.summary.periods.periods : [];
  return periods.find(period => period && period.key === key) || null;
}

// One ledger row's own identity: the account and the position on it. A ticket number alone is not unique across accounts.
function keyOf(entry) {
  const identity = entry.position_id === undefined || entry.position_id === null ? entry.ticket : entry.position_id;
  return `${entry.account}|${identity}`;
}

function netOf(entry) {
  const value = Number(entry.net_profit);
  return Number.isFinite(value) ? value : null;
}

function closedMs(entry) {
  const value = Date.parse(entry.closed_utc || "");
  return Number.isFinite(value) ? value : null;
}

// The money of one window, as a map of ticket to amount, and the rows that state no amount at all.
function windowCash(entries, fromMs, toMs) {
  const map = new Map();
  const unstated = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || entry.status === "open") continue;
    const ms = closedMs(entry);
    if (!Number.isFinite(ms) || ms < Number(fromMs) || ms >= Number(toMs)) continue;
    const key = keyOf(entry);
    const net = netOf(entry);
    if (net === null) unstated.push(key);
    else map.set(key, { net, account: entry.account, ticket: entry.ticket, position_id: entry.position_id, symbol: entry.symbol, closed_utc: entry.closed_utc });
  }
  return { map, unstated };
}

function sum(map) {
  return round2([...map.values()].reduce((total, row) => total + row.net, 0));
}

// Why a period states no figure, in the words its own coverage block carries: the accounts that cannot state it, each with
// its reason, and the accounts that published nothing.
function coverageReason(period) {
  const coverage = period && period.coverage ? period.coverage : null;
  if (!coverage || coverage.stated !== false) return null;
  const parts = [];
  for (const entry of Array.isArray(coverage.unstated) && coverage.unstated.length ? coverage.unstated : Array.isArray(coverage.short) ? coverage.short : []) {
    parts.push(`${entry.name}: ${entry.reason}`);
  }
  for (const entry of Array.isArray(coverage.absent) ? coverage.absent : []) parts.push(`${entry.name} published nothing`);
  return parts.join("; ") || coverage.reason || "not stated";
}


function reconcile({ previous, current }) {
  const day = current.day;
  const prevDay = previous.day;
  const next = key => periodOf(current, key);
  const prior = key => periodOf(previous, key);
  const daily = next("daily");
  if (!daily) throw new Error(`${day}'s case JSON states no daily period`);
  const entriesNow = current.ledger && Array.isArray(current.ledger.entries) ? current.ledger.entries : [];
  const entriesBefore = previous.ledger && Array.isArray(previous.ledger.entries) ? previous.ledger.entries : [];
  if (!entriesNow.length) throw new Error(`${day}'s case JSON carries no ledger rows, so nothing can be reconciled ticket by ticket`);

  const currentPeriods = Array.isArray(current.summary.periods.periods) ? current.summary.periods.periods : [];
  // The check inside one build: a longer period is the closes before the day plus the day, added at full precision. A
  // figure that fails this is an arithmetic fault, and it is checked before any two nights are compared.
  const checks = currentPeriods
    .filter(period => period && period.key !== "daily" && period.coverage && period.coverage.stated !== false)
    .map(period => {
      const before = windowCash(entriesNow, period.from_ms, daily.from_ms);
      const within = windowCash(entriesNow, daily.from_ms, daily.to_ms);
      const total = round2(sum(before.map) + sum(within.map));
      const stated = period.tally.net === null ? null : round2(period.tally.net);
      return { period: period.key, label: period.label, before: sum(before.map), day: sum(within.map), total, stated, ok: stated !== null && Math.abs(total - stated) < 0.005 };
    });

  // The two nights' own windows: the same week and month, read at two cutoffs. A ticket in one and not the other, or in
  // both at two different amounts, is the whole of the difference between the two totals besides the day itself.
  const periods = currentPeriods.filter(period => period && period.key !== "daily").map(period => {
    const earlier = prior(period.key);
    const now = windowCash(entriesNow, period.from_ms, period.to_ms);
    const then = earlier && earlier.coverage && earlier.coverage.stated !== false ? windowCash(entriesBefore, earlier.from_ms, earlier.to_ms) : null;
    const onlyInNow = [];
    const onlyInThen = [];
    const revised = [];
    let relayNew = 0;
    if (then) {
      for (const [key, row] of now.map) {
        const priorRow = then.map.get(key);
        if (!priorRow) {
          onlyInNow.push({ ...row, key });
          if (row.account === "relay") relayNew = round2(relayNew + row.net);
          continue;
        }
        if (Math.abs(priorRow.net - row.net) >= 0.005) revised.push({ key, ticket: row.ticket, account: row.account, was: priorRow.net, now: row.net, delta: round2(row.net - priorRow.net) });
      }
      for (const [key, row] of then.map) if (!now.map.has(key)) onlyInThen.push({ ...row, key });
    }
    const statedNow = period.tally.net === null ? null : round2(period.tally.net);
    const statedThen = earlier && earlier.tally && earlier.tally.net !== null ? round2(earlier.tally.net) : null;
    const difference = statedNow !== null && statedThen !== null ? round2(statedNow - statedThen) : null;
    const explained = difference === null
      ? null
      : round2(
          onlyInNow.filter(row => row.account !== "relay").reduce((total, row) => total + row.net, 0)
          + relayNew
          - onlyInThen.reduce((total, row) => total + row.net, 0)
          + revised.reduce((total, row) => total + row.delta, 0)
        );
    return {
      period: period.key,
      label: period.label,
      from_utc: period.from_utc,
      to_utc: period.to_utc,
      now: statedNow,
      then: statedThen,
      now_reason: coverageReason(period),
      then_reason: coverageReason(earlier),
      day: daily.tally.net === null ? null : round2(daily.tally.net),
      dayCash: sum(windowCash(entriesNow, daily.from_ms, daily.to_ms).map),
      beforeDay: sum(windowCash(entriesNow, period.from_ms, daily.from_ms).map),
      difference,
      only_in_now: onlyInNow,
      only_in_then: onlyInThen,
      revised,
      relay_now: relayNew,
      explained,
      unexplained: difference === null || explained === null ? null : round2(difference - explained)
    };
  });

  return { day, previous_day: prevDay, currency: current.summary && current.summary.period_currency ? current.summary.period_currency : null, periods, checks };
}


function markdown(result, paths) {
  const lines = [];
  lines.push(`# ${result.day} reconciled against ${result.previous_day}`);
  lines.push("");
  lines.push("Cash only: the figures below are realised P/L. R is not reconciled here, because a multiple is a result over a");
  lines.push("position's own original risk and this file is about the money the two accounts' records state.");
  lines.push("");
  lines.push("## The arithmetic inside this build");
  lines.push("");
  lines.push("A longer period is its own closes before the day, plus the day, added at full precision.");
  lines.push("");
  lines.push("| Period | Closes before the day | The day | Added | The row states | Agrees |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const check of result.checks) {
    lines.push(`| ${check.label} | ${money(check.before)} | ${money(check.day)} | ${money(check.total)} | ${money(check.stated)} | ${check.ok ? "yes" : "NO"} |`);
  }
  lines.push("");
  lines.push("## The two nights");
  lines.push("");
  lines.push("| Period | This build | Previous build | Difference | The day's own cash | Explained | Unexplained |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const period of result.periods) {
    lines.push(`| ${period.label} | ${money(period.now)} | ${money(period.then)} | ${money(period.difference)} | ${money(period.day)} | ${money(period.explained)} | ${money(period.unexplained)} |`);
  }
  for (const period of result.periods) {
    const parts = [];
    const addedLanes = period.only_in_now.filter(row => row.account !== "relay");
    const addedRelay = period.only_in_now.filter(row => row.account === "relay");
    if (addedLanes.length) {
      parts.push(`${addedLanes.length} ticket${addedLanes.length === 1 ? "" : "s"} in this build's window that the previous build did not count (${money(round2(addedLanes.reduce((total, row) => total + row.net, 0)))}): ${addedLanes.map(row => `${row.account} ${row.position_id || row.ticket}`).join(", ")}`);
    }
    if (addedRelay.length) {
      parts.push(`${addedRelay.length} cTrader relay cop${addedRelay.length === 1 ? "y" : "ies"} in this build's window (${money(round2(addedRelay.reduce((total, row) => total + row.net, 0)))}): ${addedRelay.map(row => row.position_id || row.ticket).join(", ")}`);
    }
    if (period.only_in_then.length) {
      const then = round2(period.only_in_then.reduce((total, row) => total + row.net, 0));
      parts.push(`${period.only_in_then.length} ticket${period.only_in_then.length === 1 ? "" : "s"} the previous window counted and this one does not, because they closed before it opens: their money then was ${money(then)}, so the difference carries ${money(round2(-then))}: ${period.only_in_then.map(row => `${row.account} ${row.position_id || row.ticket}`).join(", ")}`);
    }
    if (period.revised.length) {
      parts.push(`${period.revised.length} ticket${period.revised.length === 1 ? " was" : "s were"} revised between the two reads (${money(round2(period.revised.reduce((total, row) => total + row.delta, 0)))} of the difference): ${period.revised.map(row => `${row.account} ${row.ticket} ${money(row.was)} → ${money(row.now)}`).join(", ")}`);
    }
    lines.push("");
    lines.push(`### ${period.label}`);
    lines.push("");
    if (period.now === null || period.then === null) {
      // A period one of the two builds does not state has no two figures to subtract: the difference is a period that was
      // not stated before, and it is said as that rather than as a window whose tickets happen to agree.
      lines.push(period.then === null
        ? `The previous build states no figure for this period${period.then_reason ? ` (${period.then_reason})` : ""}, so there is no difference to explain: this build's figure is the first the period has been stated for. Its own arithmetic is checked in the table above.`
        : `This build states no figure for this period${period.now_reason ? ` (${period.now_reason})` : ""}, so there is nothing to compare with the previous one's ${money(period.then)}.`);
    } else if (!parts.length) lines.push("The two windows hold the same tickets at the same amounts: the difference is the day's own cash and nothing else.");
    else {
      for (const part of parts) lines.push(`- ${part}.`);
      lines.push("");
      lines.push(`These account for ${money(period.explained)} of the ${money(period.difference)} difference, leaving ${money(period.unexplained)} unexplained.`);
    }
  }
  lines.push("");
  lines.push("## The files this was read from");
  lines.push("");
  lines.push(`- this build: \`${paths.current}\``);
  lines.push(`- the previous one: \`${paths.previous}\``);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function main(argv = process.argv.slice(2), log = message => console.log(message)) {
  const options = { previous: null, current: null, out: null, json: null };
  const take = (token, next) => {
    const value = next();
    if (value === undefined || String(value).startsWith("--")) throw new Error(`${token} needs a value.`);
    return String(value);
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    switch (token) {
      case "--previous": options.previous = take(token, next); break;
      case "--current": options.current = take(token, next); break;
      case "--out": options.out = take(token, next); break;
      case "--json": options.json = take(token, next); break;
      default: throw new Error(`${token} is not an option of this script.`);
    }
  }
  if (!options.previous || !options.current) throw new Error("--previous and --current name the two case JSONs.");
  const previous = readJson(options.previous, "the previous build's case JSON");
  const current = readJson(options.current, "this build's case JSON");
  const result = reconcile({ previous, current });
  for (const check of result.checks) {
    log(`${current.day} ${check.label}: ${money(check.before)} before the day + ${money(check.day)} of the day = ${money(check.total)}; the row states ${money(check.stated)} - ${check.ok ? "agrees" : "DOES NOT AGREE"}`);
  }
  for (const period of result.periods) {
    log(`${current.day} ${period.label}: this build ${money(period.now)}, ${result.previous_day} ${money(period.then)}, difference ${money(period.difference)}; explained ${money(period.explained)}, unexplained ${money(period.unexplained)}`);
  }
  if (options.out) fs.writeFileSync(options.out, markdown(result, { previous: options.previous, current: options.current }), "utf8");
  if (options.json) fs.writeFileSync(options.json, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  if (options.out) log(`written to ${options.out}`);
  return result;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`nothing was reconciled: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { main, reconcile, windowCash, markdown };
