/* Session-level evidence for the Backtest Results page (section 07).
 *
 * Section 07 draws one row per morning - or per morning and mapped market - for whichever of the four testing
 * conditions the reader picks, and opens a morning onto the 25 factors behind it. Every cell is read from a
 * committed artefact; where the artefacts publish nothing for a cell the row says so in words rather than printing a
 * zero, and no band is invented for a model whose own record says its answer is not calibrated.

 * The two artefacts this module reads when they exist. Their paths are the contract, stated in
 * docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md:
 *   - data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json        the per-morning replay of both models over the
 *     sealed window: each morning's direction, score, gate or abstention reason, and the five markets' outcomes;
 *   - data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json  the factor-level audit: for each morning the
 *     counts of available, missing, older-but-valid and rejected-stale inputs and one row per factor with its source,
 *     its timestamp, its freshness class and its actual analytical contribution.
 * Both are validated before a single cell is drawn: the sealed dataset's identity, 521 unique mornings, the five
 * markets on both models, the 25 register codes on every morning. An artefact that fails validation is reported in
 * full and none of its figures reach the table: the reader sees the awaiting wording it saw before, never a figure
 * from an artefact the page cannot stand behind.

 * Nothing here computes an outcome, a score, a band or a contribution. The module reads what the artefacts publish,
 * normalises it into rows, and counts. No algorithm is changed and no backtest is rerun.
 */
(function (root) {
  "use strict";

  var VIEWS = [
    {
      id: "gated_directional", num: "1", label: "Original gated directional analysis",
      note: "Testing condition 1: the Equal-Weighted Programmatic Baseline's own sealed record, one row per session " +
        "over all 521. A row carries the direction, the net score the twelve voting signals summed to, the band the " +
        "frozen lookup gave it, the gate reading, the checks it passed or failed and whether a trade was approved. " +
        "Astra V2's own answers on its committed sample are the second model in this view, on its own denominator: the " +
        "band it prints is the band its own answer states, never a calibrated probability, and the two models are " +
        "never added together. Astra V1 published counts only and no per-morning record, so no V1 row can be drawn."
    },
    {
      id: "unfiltered_diagnostic", num: "2", label: "Unfiltered directional diagnostic",
      note: "Testing condition 2: the same calls read against the four mapped markets, EUR/USD, XAU/USD, NAS100 and " +
        "BTC/USD, one row per session and market. No trade filter is applied: a call is scored against each market's " +
        "own frozen flat band. DXY is not in this view, because it is condition 1's benchmark."
    },
    {
      id: "l2l_full_5r", num: "3", label: "Full L2L 5R performance",
      note: "Testing condition 3: every Full L2L 5R trade the expanded-grid pass publishes, one row per filled trade, " +
        "for the direction-filtered pass and the standalone pass. A trade dated before 2026-10-05 is priced by the " +
        "retrospective fixed grid; a trade from that date on is priced from the archived snapshot. The Phase 22 " +
        "simulation of the 41 ladder-eligible sessions stays the historical record in section 04 and is not recast here."
    },
    {
      id: "l2l_half_3r", num: "4", label: "Half L2L 3R performance",
      note: "Testing condition 4: every Half L2L 3R trade the expanded-grid pass publishes, on the same two ladders " +
        "and the same archive boundary as condition 3."
    }
  ];

  var PATHS = {
    replay: "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json",
    factorAudit: "data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json"
  };

  var MAPPED_MARKETS = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
  var OUTCOME_MARKETS = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

  // The vocabulary the replay publishes for an outcome. Each word is printed as the reader should read it; nothing
  // here scores anything.
  var OUTCOME_WORDS = {
    hit: "Correct",
    miss: "Incorrect",
    flat: "Flat (inside the frozen band)",
    no_call: "No call",
    no_outcome: "Unscorable (no outcome)"
  };

  var FRESHNESS = ["available", "missing", "older_but_valid", "rejected_stale"];

  // The engine's exit checks, as docs/BACKTESTING_NATIVE_TAB.md names them: E1 to E4 block, E5 and E6 abstain.
  var CHECK_WORDS = {
    E1: "E1: a reading is stamped before the 05:00 London cutoff",
    E2: "E2: the RG-4 volatility gate is open at the cutoff",
    E3: "E3: every vote belongs to a direction row that may vote",
    E4: "E4: the book is readable enough for the eligibility rule",
    E5: "E5: the family vote leaves the deadband and nets away from zero",
    E6: "E6: the provisional trade rule is met"
  };

  var MODELS = {
    baseline: { id: "baseline", label: "Equal-Weighted Programmatic Baseline" },
    astra_v2: { id: "astra_v2", label: "Independent Astra analysis \u00b7 V2" }
  };

  var PASSES = {
    direction_filtered: "Direction-filtered pass",
    standalone_expanded: "Standalone pass (expanded grid)"
  };

  var LADDERS = {
    archived_snapshot: "archived snapshot ladder (2026-10-05 on)",
    retrospective_grid: "retrospective expanded ladder (before 2026-10-05)"
  };
  // --- Small helpers, the same ones the page uses ---------------------------------------------------------------
  function obj(value) { return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {}; }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function isNumber(value) { return typeof value === "number" && isFinite(value); }
  function uniq(list) {
    var seen = {};
    return list.filter(function (item) {
      var key = text(item);
      if (seen[key] === true) return false;
      seen[key] = true;
      return true;
    });
  }
  function viewById(id) {
    return VIEWS.filter(function (view) { return view.id === id; })[0] || VIEWS[0];
  }

  /** What identifies the sealed dataset, read from the artefacts the page already loads. */
  function identityOf(sources) {
    var src = obj(sources);
    var sample = obj(obj(src.diagnostic).sample);
    var span = obj(sample.window);
    var marker = obj(obj(src.phase22).source);
    var rows = arr(obj(src.executable).per_session);
    var dates = rows.map(function (row) { return text(row.date); }).filter(function (date) { return date.length > 0; }).sort();
    return {
      series: text(sample.series),
      version: isNumber(sample.dataset_version) ? sample.dataset_version : (isNumber(marker.dataset_version) ? marker.dataset_version : null),
      sealId: text(sample.seal_id) || text(marker.seal_id),
      setSha256: text(sample.set_sha256),
      sealedOn: text(sample.sealed_on),
      first: dates.length ? dates[0] : text(span.first_session),
      last: dates.length ? dates[dates.length - 1] : text(span.last_session),
      sessions: isNumber(span.sessions) ? span.sessions : (rows.length || null),
      // The seal file the replay pins; the published factor audit pins the same file and no set digest of its own.
      sealFile: text(obj(obj(obj(src.replay).provenance).sealed_dataset).sha256)
    };
  }

  /** The 25-factor register as usd-25f-implementation-requirements-v1.json states it: code, name, role, source. */
  function registerOf(requirements) {
    return arr(obj(requirements).factors).map(function (factor) {
      return {
        code: text(factor.factor_id),
        name: text(factor.name),
        role: text(factor.role),
        family: text(factor.family),
        signal: text(factor.casts_signal),
        series: arr(factor.series).map(text),
        source: arr(factor.series).length ? arr(factor.series).map(text).join(", ") : text(factor.h1_input)
      };
    });
  }

  function sealedMarkerOf(artefact) {
    var node = obj(artefact);
    var inside = obj(obj(node.provenance).sealed_dataset);
    return Object.keys(inside).length ? inside : obj(node.sealed_dataset);
  }

  // The factor audit was published on 2026-12-28 in its own shape - one row per factor per morning in `factor_mornings`,
  // the field-level cells in `field_cells`, the factor and field indexes beside them - rather than in the per-morning
  // shape section 7 of the contract sketched before it existed. Both shapes are read: the contract shape as it stands,
  // and the published shape grouped by date with each factor's own status class and contribution carried through
  // unchanged. Nothing is re-derived. The class printed in the row is the artefact's own word; the four counts section
  // 07 prints read those classes as AUDIT_CLASSES states.
  var AUDIT_CLASSES = {
    FRESH: "available",
    OLDER_BUT_VALID: "older_but_valid",
    STALE: "rejected_stale",
    MISSING: "missing",
    UNAVAILABLE: "missing",
    CONTEXT_ONLY_NO_FIELD: "missing",
    CONTEXT_IN_FORCE: "available"
  };

  function roundTo(value, digits) {
    if (!isNumber(value)) return value;
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }

  /** The audit's per-morning rows, whichever of the two published shapes it carries. */
  function auditPerSession(artefact) {
    var stated = arr(obj(obj(artefact)).per_session);
    if (stated.length) return { shape: "per_session", rows: stated };
    var rows = arr(obj(artefact).factor_mornings);
    if (!rows.length) return { shape: "absent", rows: [] };
    var index = {};
    var listed = obj(artefact).factor_index;
    if (Object.prototype.toString.call(listed) === "[object Array]") {
      arr(listed).forEach(function (item) { index[text(item.factor)] = item; });
    } else {
      index = obj(listed);
    }
    var cells = {};
    arr(obj(artefact).field_cells).forEach(function (cell) {
      var key = text(cell.field) + "|" + text(cell.date);
      if (cells[key] === undefined) cells[key] = cell;
    });
    var byDate = {};
    rows.forEach(function (row) {
      var date = text(row.date);
      if (!byDate[date]) byDate[date] = { date: date, factors: [] };
      var meta = obj(index[text(row.factor)]);
      var fields = arr(row.fields);
      var first = fields.length ? obj(cells[text(fields[0].field) + "|" + date]) : {};
      var contribution = obj(row.contribution);
      var status = text(row.status);
      byDate[date].factors.push({
        code: text(row.factor),
        source: text(meta.chain) || text(meta.label),
        timestamp_utc: text(first.observed_at_utc),
        freshness: AUDIT_CLASSES[status] || status.toLowerCase(),
        stated: status,
        contribution: row.contributed === true
          ? roundTo(contribution.signed_term_total, 4)
          : (text(row.exclusion_reason) || "no term on this morning")
      });
    });
    return {
      shape: "published",
      rows: Object.keys(byDate).sort().map(function (date) {
        var row = byDate[date];
        var counts = { available: 0, missing: 0, older_but_valid: 0, rejected_stale: 0 };
        row.factors.forEach(function (factor) {
          if (counts[factor.freshness] !== undefined) counts[factor.freshness] += 1;
        });
        row.inputs = {
          available: counts.available, missing: counts.missing,
          older_but_valid: counts.older_but_valid, rejected_stale: counts.rejected_stale
        };
        return row;
      })
    };
  }
  // --- Validation: an artefact is read only after it proves it is the right one -------------------------------
  function finish(problems) {
    if (problems.length <= 6) return problems;
    return problems.slice(0, 6).concat("and " + (problems.length - 6) + " further problem" + (problems.length - 6 === 1 ? "" : "s"));
  }

  function dateProblems(rows, expectedDates, what) {
    var problems = [];
    if (!arr(expectedDates).length) return problems;
    var present = {};
    arr(rows).forEach(function (row) { present[text(row.date)] = true; });
    var missing = arr(expectedDates).filter(function (date) { return present[text(date)] !== true; });
    if (missing.length) {
      problems.push(what + " is missing " + missing.length + " morning" + (missing.length === 1 ? "" : "s") + " of the sealed " +
        "record, starting " + missing[0]);
    }
    return problems;
  }

  /**
   * The per-morning replay: both models' answers and the five markets' outcomes over the sealed window.
   * Accepted only when the sealed dataset's own set digest matches, every morning of the sealed record is present once,
   * and every morning carries an outcome cell for both models on all five markets.
   */
  function validateReplay(replay, identity, expectedDates, sealedRecord) {
    if (!replay) {
      return { ok: false, published: false, problems: ["no per-morning replay has been published at " + PATHS.replay], rows: [], collapses: 0 };
    }
    var problems = [];
    var artefact = obj(replay);
    var marker = sealedMarkerOf(artefact);
    var rows = arr(artefact.per_session);
    if (text(marker.set_sha256) !== identity.setSha256) {
      problems.push("the replay's sealed dataset (" + (text(marker.seal_id) || "no seal named") + " \u00b7 " +
        text(marker.set_sha256).slice(0, 12) + ") is not the sealed dataset this page reads (" + identity.sealId + " \u00b7 " +
        identity.setSha256.slice(0, 12) + ")");
    }
    if (identity.sessions && rows.length !== identity.sessions) {
      problems.push("per_session carries " + rows.length + " mornings, not the " + identity.sessions + " of the sealed window");
    }
    // The sealed record is the authority on each morning's direction. A morning on which the record computes a band
    // but stays blocked is the one place the replay may carry NO_CALL instead; any other disagreement fails the check,
    // because an outcome cell read from a different direction would not be this morning's outcome.
    var record = {};
    arr(sealedRecord).forEach(function (session) { record[text(session.date)] = session; });
    var seen = {}, duplicates = [], incomplete = [], diverged = [], collapses = 0;
    rows.forEach(function (row) {
      var date = text(row.date);
      if (seen[date] === true) duplicates.push(date);
      seen[date] = true;
      var outcomes = obj(row.outcomes);
      var complete = OUTCOME_MARKETS.every(function (market) {
        var cell = obj(outcomes[market]);
        return cell.A !== undefined && cell.B !== undefined;
      });
      if (!complete) incomplete.push(date);
      var sealed = obj(record[date]);
      var sealedDirection = text(sealed.direction);
      if (sealedDirection.length) {
        var ownDirection = text(obj(row.A).direction);
        if (ownDirection !== sealedDirection) {
          if (text(sealed.outcome) === "blocked" && ownDirection === "NO_CALL") collapses += 1;
          else diverged.push(date);
        }
      }
    });
    if (duplicates.length) problems.push("per_session repeats " + duplicates.length + " morning" + (duplicates.length === 1 ? "" : "s") + ", starting " + duplicates[0]);
    if (incomplete.length) problems.push(incomplete.length + " morning" + (incomplete.length === 1 ? "" : "s") + " carry no outcome for both models on all five markets, starting " + incomplete[0]);
    if (diverged.length) {
      problems.push("the replay states a direction other than the sealed record's on " + diverged.length + " morning" +
        (diverged.length === 1 ? "" : "s") + ", starting " + diverged[0]);
    }
    problems = problems.concat(dateProblems(rows, expectedDates, "the replay"));
    return { ok: problems.length === 0, published: true, problems: finish(problems), rows: rows, collapses: collapses };
  }
  /**
   * The factor-level audit: per morning, the four input counts and one row per factor with its source, its timestamp,
   * its freshness class and its contribution. Accepted only when the sealed dataset's digest matches, every morning of
   * the sealed record is present once, and every morning carries exactly the 25 register codes, each with a freshness
   * class from the vocabulary and a contribution that is stated.
   */
  function validateFactorAudit(audit, identity, register, expectedDates) {
    if (!audit) {
      return { ok: false, published: false, problems: ["no factor-level audit has been published at " + PATHS.factorAudit], rows: [] };
    }
    var problems = [];
    var artefact = obj(audit);
    var marker = sealedMarkerOf(artefact);
    var read = auditPerSession(artefact);
    var rows = read.rows;
    var codes = arr(register).map(function (factor) { return factor.code; }).sort();
    // Identity: a set digest when the artefact states one; the published audit states the seal file it read instead, so
    // it is accepted when that file is the one the replay pins and the audit's own checks name the same seal.
    var statedSet = text(marker.set_sha256);
    var statedFile = text(marker.sha256);
    var named = text(marker.seal_id) === identity.sealId ||
      JSON.stringify(arr(artefact.checks)).indexOf(identity.sealId) >= 0;
    var identityOk = statedSet.length
      ? statedSet === identity.setSha256
      : (identity.sealFile.length > 0 && statedFile === identity.sealFile && named);
    if (!identityOk) {
      problems.push(statedSet.length
        ? "the audit's sealed dataset (" + (text(marker.seal_id) || (named ? identity.sealId : "no seal named")) + " \u00b7 " +
          statedSet.slice(0, 12) + ") is not the sealed dataset this page reads (" + identity.sealId + " \u00b7 " +
          identity.setSha256.slice(0, 12) + ")"
        : "the audit pins the seal file " + statedFile.slice(0, 12) + " and the page cannot confirm it: " +
          (identity.sealFile.length ? "the replay pins " + identity.sealFile.slice(0, 12) : "no replay that pins it is loaded") +
          " (" + identity.sealId + " \u00b7 " + identity.setSha256.slice(0, 12) + ")");
    }
    if (read.shape === "absent") {
      problems.push("the audit carries neither a per_session list nor the published factor_mornings rows, so no morning can be read");
    }
    if (identity.sessions && rows.length !== identity.sessions) {
      problems.push("the audit carries " + rows.length + " mornings, not the " + identity.sessions + " of the sealed window");
    }
    var seen = {}, duplicates = [], badCount = [], badFreshness = [], badContribution = [];
    rows.forEach(function (row) {
      var date = text(row.date);
      if (seen[date] === true) duplicates.push(date);
      seen[date] = true;
      var factors = arr(row.factors);
      var present = uniq(factors.map(function (factor) { return text(factor.code); })).sort();
      if (factors.length !== codes.length || present.join(",") !== codes.join(",")) {
        badCount.push(date);
        return;
      }
      var freshnessOk = factors.every(function (factor) { return FRESHNESS.indexOf(text(factor.freshness)) >= 0; });
      if (!freshnessOk) badFreshness.push(date);
      var contributionOk = factors.every(function (factor) {
        return isNumber(factor.contribution) || text(factor.contribution).length > 0;
      });
      if (!contributionOk) badContribution.push(date);
    });
    if (duplicates.length) problems.push("the audit repeats " + duplicates.length + " morning" + (duplicates.length === 1 ? "" : "s") + ", starting " + duplicates[0]);
    if (badCount.length) problems.push(badCount.length + " morning" + (badCount.length === 1 ? "" : "s") + " do not carry the " + codes.length + " register codes once each, starting " + badCount[0]);
    if (badFreshness.length) problems.push(badFreshness.length + " morning" + (badFreshness.length === 1 ? "" : "s") + " use a freshness class outside " + FRESHNESS.join(", ") + ", starting " + badFreshness[0]);
    if (badContribution.length) problems.push(badContribution.length + " morning" + (badContribution.length === 1 ? "" : "s") + " state no contribution for at least one factor, starting " + badContribution[0]);
    problems = problems.concat(dateProblems(rows, expectedDates, "the audit's mornings"));
    return { ok: problems.length === 0, published: true, problems: finish(problems), rows: rows, shape: read.shape };
  }

  function indexByDate(rows) {
    var index = {};
    arr(rows).forEach(function (row) {
      var date = text(row.date);
      if (date && index[date] === undefined) index[date] = row;
    });
    return index;
  }
  // --- Rows ----------------------------------------------------------------------------------------------------
  function outcomeOf(replayRow, market, modelKey) {
    if (!replayRow) return null;
    var word = text(obj(obj(replayRow.outcomes)[market])[modelKey]);
    return word || null;
  }

  /** Every exit check the morning records, in the words docs/BACKTESTING_NATIVE_TAB.md gives them. */
  function checksWords(session) {
    var parts = [];
    var gate = text(session.gate);
    if (gate) {
      parts.push("gate " + gate + (isNumber(session.gate_value) ? " (RG-4 reading " + session.gate_value.toFixed(3) + ")" : ""));
    }
    arr(session.failed_checks).map(text).filter(function (code) { return code.length > 0; }).forEach(function (code) {
      parts.push(CHECK_WORDS[code] || code);
    });
    if (!parts.length) parts.push("no check recorded");
    return parts.join(" \u00b7 ");
  }

  function auditCounts(row) {
    var factors = arr(row.factors);
    var stated = obj(row.inputs);
    function count(cls) {
      return factors.filter(function (factor) { return text(factor.freshness) === cls; }).length;
    }
    return {
      available: isNumber(stated.available) ? stated.available : count("available"),
      missing: isNumber(stated.missing) ? stated.missing : count("missing"),
      olderButValid: isNumber(stated.older_but_valid) ? stated.older_but_valid : count("older_but_valid"),
      rejectedStale: isNumber(stated.rejected_stale) ? stated.rejected_stale : count("rejected_stale")
    };
  }

  /** The 25 register rows for one morning: the audit's words where it publishes them, the register's where it does not. */
  function factorRowsFor(context, date) {
    if (context.dateFactors[date] !== undefined) return context.dateFactors[date];
    var auditRow = context.auditIndex[date];
    var rows;
    if (!auditRow) {
      rows = context.register.map(function (factor) {
        return {
          code: factor.code, name: factor.name, role: factor.role, source: factor.source,
          timestamp: "", freshness: "", contribution: "", awaiting: true
        };
      });
    } else {
      var byCode = {};
      arr(auditRow.factors).forEach(function (factor) { byCode[text(factor.code)] = factor; });
      rows = context.register.map(function (factor) {
        var cell = obj(byCode[factor.code]);
        return {
          code: factor.code, name: factor.name, role: factor.role,
          source: text(cell.source) || factor.source,
          timestamp: text(cell.timestamp_utc) || text(cell.timestamp),
          freshness: text(cell.freshness),
          stated: text(cell.stated),
          contribution: cell.contribution === undefined || cell.contribution === null ? "" : cell.contribution,
          awaiting: false
        };
      });
    }
    context.dateFactors[date] = rows;
    return rows;
  }

  function inputsFor(context, date) {
    var auditRow = context.auditIndex[date];
    return auditRow ? auditCounts(auditRow) : null;
  }

  function newestFirst(rows) {
    return rows.slice().sort(function (left, right) {
      if (left.date !== right.date) return left.date < right.date ? 1 : -1;
      if (text(left.market) !== text(right.market)) return text(left.market) < text(right.market) ? -1 : 1;
      return text(left.key) < text(right.key) ? -1 : 1;
    });
  }
  /**
   * Condition 1 and condition 2 rows: the baseline's sealed record, then Astra V2's own answers on its own mornings.
   * Condition 2 emits one row per session and mapped market for the mornings that carry a call, because an abstention
   * is scored on no market.
   */
  function directionalRows(sources, context, mapped) {
    var markets = mapped ? MAPPED_MARKETS : ["DXY"];
    var rows = [];
    arr(obj(sources.executable).per_session).forEach(function (session) {
      var date = text(session.date);
      var status = text(session.outcome);
      var direction = text(session.direction);
      if (mapped && direction === "NO_CALL") return;
      markets.forEach(function (market) {
        rows.push({
          kind: "direction",
          key: "baseline|" + date + "|" + market,
          model: "baseline", modelLabel: MODELS.baseline.label,
          date: date, market: market,
          direction: direction,
          score: isNumber(session.net_score) ? session.net_score : null,
          band: session.band === undefined || session.band === null ? null : session.band,
          bandKind: "lookup",
          bandWords: session.band === undefined || session.band === null
            ? "no band"
            : "band " + session.band + " (the frozen lookup on agreement and participation, not a probability)",
          status: status,
          tradeApproved: status === "allowed",
          reasons: checksWords(session),
          usableSignals: isNumber(session.usable_signals) ? session.usable_signals : null,
          usableFamilies: isNumber(session.usable_families) ? session.usable_families : null,
          outcome: outcomeOf(context.replayIndex[date], market, "A"),
          inputs: inputsFor(context, date),
          factorRows: factorRowsFor(context, date),
          keyFactors: [],
          rationale: ""
        });
      });
    });
    arr(obj(sources.astraV2Export).per_session).forEach(function (session) {
      var date = text(session.date);
      var answer = obj(session.challenger);
      var direction = text(answer.direction);
      if (mapped && direction === "NO_CALL") return;
      var band = isNumber(answer.band) ? answer.band : null;
      var trade = answer.trade === true;
      var reasons = [
        text(answer.abstention_reason) ? "its own abstention: " + text(answer.abstention_reason) : "",
        "the baseline on the same morning: " + checksWords(session)
      ].filter(function (part) { return part.length > 0; }).join(" \u00b7 ");
      markets.forEach(function (market) {
        rows.push({
          kind: "direction",
          key: "astra_v2|" + date + "|" + market,
          model: "astra_v2", modelLabel: MODELS.astra_v2.label,
          date: date, market: market,
          direction: direction,
          score: null,
          band: band,
          bandKind: "self_reported",
          bandWords: band === null
            ? "no band"
            : "band " + band + ", as its own answer states it: no calibration is published for this model, so it is " +
              "never read as a probability",
          status: direction === "NO_CALL" ? "abstained" : (trade ? "allowed" : "abstained"),
          tradeApproved: trade,
          reasons: reasons,
          usableSignals: null,
          usableFamilies: null,
          outcome: null,
          inputs: inputsFor(context, date),
          factorRows: factorRowsFor(context, date),
          keyFactors: arr(answer.key_factors).map(text),
          rationale: text(answer.rationale)
        });
      });
    });
    return newestFirst(rows);
  }

  /** Conditions 3 and 4 rows: one row per filled trade of the expanded-grid pass, pass by pass. */
  function l2lRows(sources, rule, boundary) {
    var rows = [];
    arr(obj(sources.directionFiltered).sources).forEach(function (source) {
      var pass = text(source.role) === "standalone" ? "standalone_expanded" : "direction_filtered";
      var node = obj(obj(source.rules)[rule]);
      MAPPED_MARKETS.forEach(function (market) {
        arr(obj(obj(node.markets)[market]).equity_curve).forEach(function (trade) {
          var date = text(trade.date);
          var ladder = date >= boundary ? "archived_snapshot" : "retrospective_grid";
          rows.push({
            kind: "l2l",
            key: pass + "|" + market + "|" + date + "|" + text(trade.trade),
            model: "baseline", modelLabel: MODELS.baseline.label,
            date: date, market: text(trade.market) || market,
            direction: text(trade.direction),
            line: isNumber(trade.line) ? trade.line : null,
            score: null, band: null, bandKind: "none", bandWords: "",
            status: text(trade.outcome),
            tradeApproved: true,
            reasons: PASSES[pass] + " \u00b7 " + LADDERS[ladder],
            pass: pass, ladder: ladder,
            rNet: isNumber(trade.r_net) ? trade.r_net : null,
            cumulativeR: isNumber(trade.cumulative_r) ? trade.cumulative_r : null,
            outcome: text(trade.outcome),
            usableSignals: null, usableFamilies: null,
            inputs: null, factorRows: null, keyFactors: [], rationale: ""
          });
        });
      });
    });
    return newestFirst(rows);
  }
  // --- Completion counts, per testing condition ----------------------------------------------------------------
  function conditionByKey(four, key) {
    return arr(obj(four).conditions).filter(function (condition) { return text(condition.key) === key; })[0] || null;
  }

  function fixed(value, digits) { return isNumber(value) ? value.toFixed(digits) : "\u2014"; }

  function countOf(list, word) {
    return list.filter(function (value) { return value === word; }).length;
  }

  function countsGated(sources, context, rows) {
    var sessions = arr(obj(sources.executable).per_session);
    var statuses = sessions.map(function (session) { return text(session.outcome); });
    var calls = sessions.filter(function (session) { return text(session.direction) !== "NO_CALL"; }).length;
    var blockedWithBand = sessions.filter(function (session) {
      return text(session.direction) !== "NO_CALL" && text(session.outcome) === "blocked";
    }).length;
    var benchmark = obj(obj(conditionByKey(sources.four, "usd_direction_ftmo_dxy_cash")).benchmark);
    var v2 = arr(obj(sources.astraV2Export).per_session);
    var v2Calls = v2.filter(function (row) {
      var direction = text(obj(row.challenger).direction);
      return direction !== "NO_CALL" && direction !== "";
    }).length;
    var v2Trades = v2.filter(function (row) { return obj(row.challenger).trade === true; }).length;
    return [
      { label: "Baseline mornings", value: sessions.length + " of " + text(context.identity.sessions) + " in the sealed window (" +
        context.identity.first + " to " + context.identity.last + ")" },
      { label: "Call mornings", value: calls + " of " + sessions.length + " mornings: " + (calls - blockedWithBand) +
        " research call" + (calls - blockedWithBand === 1 ? "" : "s") + ", " + blockedWithBand +
        " blocked with a band computed at E2 or E3, " + (sessions.length - calls) + " NO_CALL" },
      { label: "Gate outcome", value: countOf(statuses, "allowed") + " allowed \u00b7 " + countOf(statuses, "blocked") + " blocked \u00b7 " +
        countOf(statuses, "abstained") + " abstained" },
      { label: "DXY benchmark, scored", value: isNumber(benchmark.scored)
        ? benchmark.scored + " of " + benchmark.calls + " calls: " + benchmark.hit + " correct, " + benchmark.miss + " incorrect, " +
          benchmark.flat + " flat, " + benchmark.no_outcome + " unscorable \u00b7 accuracy " + fixed(benchmark.accuracy_pct, 2) +
          " % \u00b7 Wilson lower bound " + fixed(benchmark.wilson_lower_95_pct, 2) + " %"
        : "the four-condition report publishes no benchmark count" },
      { label: "Astra V2 mornings", value: v2.length + " on its own sample: " + v2Calls + " call" +
        (v2Calls === 1 ? "" : "s") + ", " + v2Trades + " trade answer" + (v2Trades === 1 ? "" : "s") +
        " of its own (never added to the baseline's counts)" },
      { label: "Per-morning outcomes", value: context.replay.ok
        ? [
          "published in the validated replay: " + rows.filter(function (row) { return row.outcome !== null; }).length +
            " of " + rows.length + " rows carry an outcome cell",
          v2.length ? "the " + v2.length + " Astra V2 row" + (v2.length === 1 ? "" : "s") + " carr" +
            (v2.length === 1 ? "ies" : "y") + " none: the replay scores the baseline's own call, and " +
            "V2's export publishes no per-morning market outcome" : "",
          context.replay.collapses
            ? context.replay.collapses + " morning" + (context.replay.collapses === 1 ? "" : "s") +
              " on which the sealed record computes a band and stays blocked the replay records as NO_CALL, so no outcome is claimed for " +
              (context.replay.collapses === 1 ? "it" : "them")
            : ""
        ].filter(function (part) { return part.length > 0; }).join(" \u00b7 ")
        : "awaiting " + PATHS.replay },
      { label: "Input counts and factor rows", value: context.audit.ok
        ? "published in the validated audit: 25 factor rows per morning"
        : "awaiting " + PATHS.factorAudit }
    ];
  }

  function countsMapped(sources, context, rows) {
    var condition = obj(conditionByKey(sources.four, "direction_four_markets"));
    var lines = arr(condition.markets).map(function (market) {
      return {
        label: text(market.key),
        value: text(market.calls) + " calls \u00b7 " + text(market.scored) + " scored \u00b7 " + text(market.hit) + " correct \u00b7 " +
          text(market.miss) + " incorrect \u00b7 " + text(market.flat) + " flat \u00b7 " + text(market.no_outcome) + " unscorable \u00b7 " +
          "accuracy " + fixed(market.accuracy_pct, 2) + " % \u00b7 Wilson lower bound " + fixed(market.wilson_lower_95_pct, 2) + " %"
      };
    });
    if (!lines.length) lines.push({ label: "Four mapped markets", value: "the four-condition report publishes no per-market count" });
    lines.push({
      label: "Rows in this view",
      value: rows.length + " session-market rows; " + rows.filter(function (row) { return row.outcome !== null; }).length +
        " carry an outcome cell" + (context.replay.ok ? "" : " (awaiting " + PATHS.replay + ")")
    });
    lines.push({
      label: "Input counts",
      value: context.audit.ok ? "published in the validated audit: 25 factor rows per morning" : "awaiting " + PATHS.factorAudit
    });
    return lines;
  }
  function pooledOf(sources, rule) {
    var out = {};
    arr(obj(sources.directionFiltered).sources).forEach(function (source) {
      var pass = text(source.role) === "standalone" ? "standalone_expanded" : "direction_filtered";
      out[pass] = obj(obj(obj(source.rules)[rule]).pooled);
    });
    return out;
  }

  function pooledWords(pooled) {
    if (!isNumber(pooled.filled)) return "the pass publishes no pooled count";
    return text(pooled.sessions_tested) + " sessions tested \u00b7 " + text(pooled.market_sessions_tested) + " session-markets \u00b7 " +
      text(pooled.orders) + " orders \u00b7 " + text(pooled.filled) + " filled: " + text(pooled.target) + " target, " +
      text(pooled.stop) + " stop, " + text(pooled.open) + " open at the session end \u00b7 " + text(pooled.no_fill) +
      " not filled \u00b7 net R " + fixed(pooled.r_net_total, 4) + " over " + text(pooled.resolved) + " resolved trades";
  }

  function countsL2l(sources, context, rows, rule) {
    var pooled = pooledOf(sources, rule);
    var retrospective = rows.filter(function (row) { return row.ladder === "retrospective_grid"; }).length;
    var archived = rows.filter(function (row) { return row.ladder === "archived_snapshot"; }).length;
    return [
      { label: PASSES.direction_filtered, value: pooledWords(obj(pooled.direction_filtered)) },
      { label: PASSES.standalone_expanded, value: pooledWords(obj(pooled.standalone_expanded)) },
      { label: "Rows in this view", value: rows.length + " filled trades: " + retrospective + " on the retrospective expanded ladder, " +
        archived + " priced from the archived snapshot (" + text(context.boundary) + " on)" },
      { label: "Factor rows", value: "the L2L views are trade rows; the 25-factor register opens on the directional views' mornings" }
    ];
  }

  // --- The model the page draws ---------------------------------------------------------------------------------
  function outcomeOptions(rows) {
    var options = [{ value: "all", label: "All rows" }];
    var statuses = uniq(rows.map(function (row) { return text(row.status); }).filter(function (word) { return word.length > 0; }));
    var outcomes = uniq(rows.map(function (row) { return text(row.outcome); }).filter(function (word) { return word.length > 0; }));
    var statusWords = {
      allowed: "Trade approved (allowed)", blocked: "Blocked by the gate", abstained: "Abstained",
      target: "Target reached", stop: "Stopped out", open: "Open at the session end"
    };
    statuses.forEach(function (status) {
      options.push({ value: "status:" + status, label: statusWords[status] || status });
    });
    outcomes.forEach(function (outcome) {
      if (statuses.indexOf(outcome) >= 0) return;
      options.push({ value: "outcome:" + outcome, label: "Outcome: " + (OUTCOME_WORDS[outcome] || outcome) });
    });
    return options;
  }
  function viewModel(viewId, kind, rows, counts, extra) {
    var view = viewById(viewId);
    return {
      id: view.id, num: view.num, label: view.label, note: view.note,
      kind: kind,
      rows: rows,
      counts: counts,
      markets: extra.markets,
      outcomeOptions: outcomeOptions(rows),
      modelOptions: extra.modelOptions,
      defaultModel: extra.defaultModel
    };
  }

  function build(sources) {
    var src = obj(sources);
    var identity = identityOf(src);
    var register = registerOf(src.requirements);
    var expectedDates = arr(obj(src.executable).per_session)
      .map(function (row) { return text(row.date); })
      .filter(function (date) { return date.length > 0; });
    var replay = validateReplay(src.replay, identity, expectedDates, arr(obj(src.executable).per_session));
    var audit = validateFactorAudit(src.factorAudit, identity, register, expectedDates);
    var context = {
      identity: identity,
      register: register,
      replay: { ok: replay.ok, published: replay.published, problems: replay.problems, collapses: replay.collapses },
      audit: { ok: audit.ok, published: audit.published, problems: audit.problems },
      replayIndex: replay.ok ? indexByDate(replay.rows) : {},
      auditIndex: audit.ok ? indexByDate(audit.rows) : {},
      dateFactors: {},
      boundary: text(obj(obj(src.directionFiltered).reconstruction).first_session_after_the_anchors) || "2026-10-05"
    };

    var modelOptions = [
      { value: "baseline", label: MODELS.baseline.label },
      { value: "astra_v2", label: MODELS.astra_v2.label }
    ];
    var passOptions = [
      { value: "direction_filtered", label: PASSES.direction_filtered },
      { value: "standalone_expanded", label: PASSES.standalone_expanded },
      { value: "all", label: "Both passes, each trade on its own ladder" }
    ];

    var gatedRows = directionalRows(src, context, false);
    var mappedRows = directionalRows(src, context, true);
    var fullRows = l2lRows(src, "documented_reclaim_5r", context.boundary);
    var halfRows = l2lRows(src, "documented_reclaim_3r", context.boundary);

    return {
      identity: identity,
      register: register,
      replay: context.replay,
      audit: context.audit,
      boundary: context.boundary,
      views: {
        gated_directional: viewModel("gated_directional", "direction", gatedRows,
          countsGated(src, context, gatedRows),
          { markets: ["DXY"], modelOptions: modelOptions, defaultModel: "baseline" }),
        unfiltered_diagnostic: viewModel("unfiltered_diagnostic", "direction", mappedRows,
          countsMapped(src, context, mappedRows),
          { markets: MAPPED_MARKETS.slice(), modelOptions: modelOptions, defaultModel: "baseline" }),
        l2l_full_5r: viewModel("l2l_full_5r", "l2l", fullRows,
          countsL2l(src, context, fullRows, "documented_reclaim_5r"),
          { markets: MAPPED_MARKETS.slice(), modelOptions: passOptions, defaultModel: "direction_filtered" }),
        l2l_half_3r: viewModel("l2l_half_3r", "l2l", halfRows,
          countsL2l(src, context, halfRows, "documented_reclaim_3r"),
          { markets: MAPPED_MARKETS.slice(), modelOptions: passOptions, defaultModel: "direction_filtered" })
      }
    };
  }

  // --- Drawing -----------------------------------------------------------------------------------------------------
  var view = { id: VIEWS[0].id, model: {}, market: "all", outcome: "all", shown: 24, open: {} };
  var openHost = null;
  var openEvidence = null;

  function el(tag, textContent, parent, cls) {
    var node = document.createElement(tag);
    if (textContent !== undefined && textContent !== null) node.append(document.createTextNode(String(textContent)));
    if (cls) node.className = cls;
    if (parent) parent.append(node);
    return node;
  }
  function clear(host) { while (host && host.firstChild) host.removeChild(host.firstChild); }

  var FRESHNESS_WORDS = {
    available: "Available",
    missing: "Missing",
    older_but_valid: "Older but valid",
    rejected_stale: "Rejected as stale"
  };
  var DIRECTION_WORDS = {
    BULLISH: "Bullish: long the dollar",
    BEARISH: "Bearish: short the dollar",
    NO_CALL: "No call",
    long: "Long",
    short: "Short"
  };
  var STATUS_WORDS = {
    allowed: "Trade approved (allowed)",
    blocked: "Blocked by the gate",
    abstained: "Abstained",
    target: "Target reached",
    stop: "Stopped out",
    open: "Open at the session end"
  };

  function wordOf(table, value) { return table[text(value)] || text(value) || "\u2014"; }

  function filtered(v) {
    var model = view.model[v.id] || v.defaultModel;
    return v.rows.filter(function (row) {
      if (v.kind === "direction") {
        if (row.model !== model) return false;
      } else if (model !== "all" && row.pass !== model) return false;
      if (view.market !== "all" && row.market !== view.market) return false;
      if (view.outcome !== "all") {
        var parts = view.outcome.split(":");
        if (parts[0] === "status" && row.status !== parts[1]) return false;
        if (parts[0] === "outcome" && row.outcome !== parts[1]) return false;
      }
      return true;
    });
  }

  /** The two artefacts this section reads beyond the page's own sources, in the reader's words. */
  function sourcePanels(host, evidence) {
    [["Per-morning outcomes", evidence.replay, PATHS.replay, "per-morning replay"],
     ["Input counts and the 25-factor audit", evidence.audit, PATHS.factorAudit, "factor-level audit"]]
      .forEach(function (entry) {
        var panel = el("div", null, host, "br-panel");
        panel.style.marginTop = "10px";
        el("h3", entry[0], panel);
        var status = el("p", null, panel, "br-note");
        status.style.marginTop = "0";
        var pill = el("span", null, status, "br-pill " + (entry[1].ok ? "run" : "pending"));
        pill.style.marginRight = "8px";
        pill.append(document.createTextNode(entry[1].ok ? "Validated" : (entry[1].published ? "Rejected" : "Awaiting")));
        status.append(document.createTextNode(entry[1].ok
          ? "Read from " + entry[2] + ". It states the sealed dataset this page reads and the " +
            text(evidence.identity.sessions) + " mornings of the sealed record, so its rows are drawn below."
          : entry[1].published
            ? "Published at " + entry[2] + " but not usable, so nothing from it is drawn: every figure from the " + entry[3] +
              " stays hidden until the artefact validates."
            : "Not published yet: this repository carries no " + entry[3] + " at " + entry[2] + ". Until the Data " +
              "Gatherer commits it, the cells it would fill read as awaiting, in words, rather than as a zero."));
        arr(entry[1].problems).forEach(function (problem) {
          el("p", "\u2022 " + problem, panel, "br-note");
        });
      });
  }
  function select(parent, id, label, options, value, onChange) {
    var wrap = el("div", null, parent, "br-filter");
    var tag = el("label", label, wrap);
    tag.setAttribute("for", id);
    var node = el("select", null, wrap);
    node.id = id;
    node.setAttribute("data-br-evidence-filter", id.replace("brEvidence", "").toLowerCase());
    options.forEach(function (option) {
      var item = el("option", option.label, node);
      item.value = option.value;
    });
    node.value = value;
    node.addEventListener("change", function () { onChange(node.value); });
    return node;
  }

  function countsPanel(host, v) {
    var panel = el("div", null, host, "br-panel");
    panel.style.marginTop = "10px";
    el("h3", "What is counted, and how much of it is tested", panel);
    var table = el("table", null, panel, "br-table");
    var body = el("tbody", null, table);
    arr(v.counts).forEach(function (line) {
      var rowNode = el("tr", null, body);
      var head = el("th", line.label, rowNode);
      head.setAttribute("scope", "row");
      el("td", line.value, rowNode);
    });
  }

  function render(host, evidence) {
    if (!host || !evidence) return;
    openHost = host;
    openEvidence = evidence;
    clear(host);
    var bar = el("div", null, host, "br-gallery-bar");
    VIEWS.forEach(function (item) {
      var chip = el("button", item.num + " \u00b7 " + item.label, bar, "br-chip");
      chip.type = "button";
      chip.setAttribute("data-br-evidence-view", item.id);
      chip.setAttribute("aria-pressed", view.id === item.id ? "true" : "false");
      chip.addEventListener("click", function () {
        view.id = item.id;
        view.market = "all";
        view.outcome = "all";
        view.shown = 24;
        render(host, evidence);
      });
    });
    el("span", "The four testing conditions, each on its own denominator and never added together.", bar, "br-note");

    var v = evidence.views[view.id] || evidence.views[VIEWS[0].id];
    el("p", v.note, host, "br-note");
    sourcePanels(host, evidence);

    var model = view.model[v.id] || v.defaultModel;
    var filters = el("div", null, host, "br-filterbar");
    filters.style.marginTop = "12px";
    select(filters, "brEvidenceModel", v.kind === "direction" ? "Model" : "Ladder pass",
      v.modelOptions, model, function (value) {
        view.model[v.id] = value;
        view.outcome = "all";
        view.shown = 24;
        render(host, evidence);
      });
    if (v.markets.length > 1) {
      var markets = [{ value: "all", label: "All four mapped markets" }].concat(v.markets.map(function (market) {
        return { value: market, label: market === "XAUUSD" ? "XAU/USD (gold)" : market === "NAS100" ? "NAS100" : market };
      }));
      select(filters, "brEvidenceMarket", "Market", markets, view.market, function (value) {
        view.market = value;
        view.shown = 24;
        render(host, evidence);
      });
    } else {
      el("p", "This condition is scored on DXY alone: it is the directional benchmark, and the four traded lanes " +
        "belong to condition 2.", filters, "br-filterbar-note");
    }
    select(filters, "brEvidenceOutcome", "Trade and outcome", v.outcomeOptions, view.outcome, function (value) {
      view.outcome = value;
      view.shown = 24;
      render(host, evidence);
    });

    countsPanel(host, v);

    var rows = filtered(v);
    var match = el("p", rows.length + " row" + (rows.length === 1 ? " matches" : "s match") + " these filters; the newest " +
      "morning is listed first. " + (v.kind === "direction"
        ? "An outcome cell is what the sealed record's own tape says the call did, and a row with no outcome yet says so " +
          "in words."
        : "Every row is one filled trade the pass publishes, with the R the artefact records for it."), host, "br-note");
    match.setAttribute("data-br-evidence-count", String(rows.length));
    if (!rows.length) {
      el("p", "No row matches these filters.", host, "br-empty");
      return;
    }
    var scroll = el("div", null, host);
    scroll.style.overflowX = "auto";
    var table = el("table", null, scroll, "br-table");
    table.setAttribute("data-br-evidence-table", v.kind);
    var head = el("thead", null, table);
    var headRow = el("tr", null, head);
    var columns = v.kind === "direction"
      ? ["Morning", "Model", "Market", "Direction", "Net score", "Band", "Trade and gate", "Checks and reasons",
         "Outcome", "The 25 factors"]
      : ["Pass", "Morning", "Market", "Direction", "Reclaim line", "Outcome", "Net R", "Cumulative R", "Ladder"];
    columns.forEach(function (name) { el("th", name, headRow); });
    var body = el("tbody", null, table);
    rows.slice(0, view.shown).forEach(function (row) {
      if (v.kind === "direction") directionRow(body, row, columns.length);
      else l2lRow(body, row);
    });
    if (rows.length > view.shown) {
      var more = el("button", "Show " + Math.min(24, rows.length - view.shown) + " more", host, "br-chip");
      more.type = "button";
      more.setAttribute("data-br-evidence-more", "true");
      more.style.marginTop = "12px";
      more.addEventListener("click", function () {
        view.shown += 24;
        render(host, evidence);
      });
    }
    arrowingNotes(host, evidence, v);
  }

  function arrowingNotes(host, evidence, v) {
    el("p", "A band is the frozen lookup the engine's agreement and participation resolve to, bands 1 to 4, as " +
      "config/usd_l1_decision_rules_v1.json defines them. It is not a probability, and neither is an accuracy a forecast. " +
      "Astra V2's band is the band its own answer states: no calibration is published for that model, so wherever it " +
      "appears here it is labelled as self-reported.", host, "br-note");
    if (v.kind === "direction") {
      el("p", "An Astra V2 row carries the answer its own export publishes and nothing borrowed from the baseline: no " +
        "net score, because the export publishes none for it, and no outcome cell, because the per-morning replay " +
        "scores the baseline's own call on each market. Where an Astra V2 row names the baseline's own reasons it says " +
        "so in the cell.", host, "br-note");
    }
    el("p", "Rows in this view are read from " + (v.kind === "direction"
      ? "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json (the Equal-Weighted Programmatic Baseline's sealed " +
        "record) and data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json (Astra V2's own answers on its " +
        "committed sample)"
      : "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json (the direction-filtered and standalone " +
        "expanded-grid passes)") + ", each validated against the sealed dataset the page already reads (" +
      text(evidence.identity.series) + " v" + text(evidence.identity.version) + ", " +
      text(evidence.identity.setSha256).slice(0, 12) + ", " + text(evidence.identity.sessions) + " mornings). " +
      "A trade dated before " + text(evidence.boundary) + " is priced by the retrospective fixed grid, which the " +
      "artefact states did not exist when the session traded; a trade from that date on is priced by the archived " +
      "snapshot. No figure here recomputes a score, a band, an outcome or a contribution: each is the artefact's own.", host, "br-note");
  }

  /** Drops the reader's filter and paging choices: called when the page reloads its artefacts. */
  function resetView() {
    view.id = VIEWS[0].id;
    view.model = {};
    view.market = "all";
    view.outcome = "all";
    view.shown = 24;
    view.open = {};
  }
  function directionRow(body, row, colspan) {
    var tr = el("tr", null, body);
    tr.setAttribute("data-br-evidence-row", row.key);
    var date = el("th", row.date, tr);
    date.setAttribute("scope", "row");
    el("td", row.modelLabel, tr);
    el("td", row.market === "DXY" ? "DXY (the benchmark)" : row.market, tr);
    el("td", wordOf(DIRECTION_WORDS, row.direction), tr);
    el("td", isNumber(row.score) ? row.score.toFixed(2) : "\u2014", tr, "br-num");
    el("td", row.bandWords || "\u2014", tr);
    el("td", row.status ? wordOf(STATUS_WORDS, row.status) : "\u2014", tr);
    el("td", row.reasons, tr);
    el("td", row.outcome !== null ? wordOf(OUTCOME_WORDS, row.outcome)
      : (row.model === "astra_v2" ? "Not published for this model" : "Awaiting the per-morning replay"), tr);
    var toggleCell = el("td", null, tr);
    var open = view.open[row.key] === true;
    var toggle = el("button", open ? "Hide the 25 factors" : "Show the 25 factors", toggleCell, "br-chip");
    toggle.type = "button";
    toggle.setAttribute("data-br-evidence-toggle", row.key);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.addEventListener("click", function () {
      view.open[row.key] = !open;
      render(openHost, openEvidence);
    });
    if (open) detailRow(body, row, colspan);
  }

  function detailRow(body, row, colspan) {
    var tr = el("tr", null, body);
    tr.setAttribute("data-br-evidence-detail", row.key);
    var cell = el("td", null, tr);
    cell.setAttribute("colspan", String(colspan));
    var panel = el("div", null, cell, "br-panel");
    el("h4", "The inputs behind the " + row.date + " morning", panel);
    if (row.inputs) {
      el("p", "Input counts: " + row.inputs.available + " available \u00b7 " + row.inputs.missing + " missing \u00b7 " +
        row.inputs.olderButValid + " older but valid \u00b7 " + row.inputs.rejectedStale + " rejected as stale.", panel, "br-note");
    } else {
      el("p", "The input counts for this morning are awaiting " + PATHS.factorAudit + "; they are not drawn as zeroes.",
        panel, "br-note");
    }
    if (row.keyFactors.length) {
      el("p", "The factors its own answer names: " + row.keyFactors.join(", ") + ".", panel, "br-note");
    }
    if (row.rationale) el("p", "Its own rationale: " + row.rationale, panel, "br-note");
    var scroll = el("div", null, panel);
    scroll.style.overflowX = "auto";
    var table = el("table", null, scroll, "br-table");
    var head = el("thead", null, table);
    var headRow = el("tr", null, head);
    ["Factor", "Name", "Role", "Source", "Timestamp", "Freshness", "Contribution"].forEach(function (name) {
      el("th", name, headRow);
    });
    var tbody = el("tbody", null, table);
    var awaiting = false;
    arr(row.factorRows).forEach(function (factor) {
      if (factor.awaiting) awaiting = true;
      var line = el("tr", null, tbody);
      if (factor.awaiting) line.className = "is-muted";
      var code = el("th", factor.code, line);
      code.setAttribute("scope", "row");
      el("td", factor.name, line);
      el("td", factor.role, line);
      el("td", factor.source, line);
      el("td", factor.timestamp || "awaiting the factor audit", line, "br-num");
      el("td", factor.awaiting ? "awaiting the factor audit" :
        (text(factor.stated) || wordOf(FRESHNESS_WORDS, factor.freshness)), line);
      el("td", factor.awaiting ? "awaiting the factor audit" :
        (isNumber(factor.contribution) ? factor.contribution.toFixed(4) : text(factor.contribution)), line, "br-num");
    });
    var statedClasses = arr(row.factorRows).some(function (factor) { return text(factor.stated).length > 0; });
    if (!awaiting && statedClasses) {
      el("p", "The freshness column is the factor-level audit's own class for the morning: FRESH, OLDER_BUT_VALID, " +
        "STALE, MISSING, UNAVAILABLE, CONTEXT_ONLY_NO_FIELD and CONTEXT_IN_FORCE are its words, printed as it states " +
        "them. The four counts above read FRESH and CONTEXT_IN_FORCE as available, OLDER_BUT_VALID as older but " +
        "valid, STALE as rejected as stale, and MISSING, UNAVAILABLE and CONTEXT_ONLY_NO_FIELD as missing.", panel, "br-note");
    }
    el("p", awaiting
      ? "These are the 25 register rows as usd-25f-implementation-requirements-v1.json names them. What each factor " +
        "contributed on this morning, its timestamp and its freshness class are awaiting " + PATHS.factorAudit +
        ": the rows are listed so the register can be read, and no contribution is assumed."
      : "Every contribution, timestamp and freshness class above is the factor-level audit's own for this morning.", panel, "br-note");
  }

  function l2lRow(body, row) {
    var tr = el("tr", null, body);
    tr.setAttribute("data-br-evidence-row", row.key);
    el("td", row.reasons.split(" \u00b7 ")[0], tr);
    var date = el("th", row.date, tr);
    date.setAttribute("scope", "row");
    el("td", row.market, tr);
    el("td", wordOf(DIRECTION_WORDS, row.direction), tr);
    el("td", isNumber(row.line) ? String(row.line) : "\u2014", tr, "br-num");
    el("td", wordOf(STATUS_WORDS, row.outcome), tr);
    el("td", isNumber(row.rNet) ? row.rNet.toFixed(4) : "\u2014", tr, "br-num");
    el("td", isNumber(row.cumulativeR) ? row.cumulativeR.toFixed(4) : "\u2014", tr, "br-num");
    el("td", row.reasons.split(" \u00b7 ")[1] || "\u2014", tr);
  }
  var api = {
    VIEWS: VIEWS,
    PATHS: PATHS,
    MAPPED_MARKETS: MAPPED_MARKETS,
    OUTCOME_WORDS: OUTCOME_WORDS,
    FRESHNESS: FRESHNESS,
    CHECK_WORDS: CHECK_WORDS,
    MODELS: MODELS,
    PASSES: PASSES,
    LADDERS: LADDERS,
    identityOf: identityOf,
    registerOf: registerOf,
    validateReplay: validateReplay,
    validateFactorAudit: validateFactorAudit,
    build: build,
    render: render,
    resetView: resetView
  };

  if (root) { root.BacktestResultsSessionEvidence = api; }
  if (typeof module === "object" && module.exports) { module.exports = api; }

})(typeof globalThis !== "undefined" ? globalThis : this);
