/*
  Required inputs - the intended USD 25-factor model, read from the accepted sealed dataset version 12, the
  version 12 engine read, and the phase 12 gap ledger for the source states it alone records.

  The requirement set this file evaluates is the intended model definition
  (usd-25f-implementation-requirements-v1.json): the 25 factor rows, their roles, requirement states and
  definition states, and the H1 input each row declares. Coverage - how many of the 521 sessions each declared
  H1 input carries, and which sessions are absent - is read from the accepted dataset's own seal record
  (usd-25f-dataset-v12-seal-record-v1.json), which names the nine declared inputs and their packages on sealed
  dataset version 12. The source access state, the gap codes, the blockers and the next action are read from
  the phase 12 gap ledger (usd-25f-phase12-gap-ledger-v1.json), which counts them on sealed dataset version 10;
  that basis is quoted as the ledger's own and is never printed where a version 12 count is asked for. What the
  executable actually read - which fields the offline adapter supplied, which bundles it refused by name and
  what its run returned - is read from usd-25f-intended-executable-v12.json, which pins sealed dataset
  version 12.

  The bases are never mixed. The manifest declares the ledger's basis and the engine's seal apart, and each is
  compared with the artefact that names it. A row's Source word is the ledger's own source access state, mapped
  through the table the manifest declares, and a bundle the executable refuses is never called identified. A
  row's Engine word is false unless the offline run allowed the morning: the run allowed 17 of 521 sessions and
  carried 109 research calls with 17 trades, so no row is green. The collection feed declares an earlier read
  (dataset version 6, assignment v0.1.2); it is quoted in the foot as the earlier read and no row reads it.

  Nothing here reads a clock, starts a collection or writes a file.
*/
(function (root) {
  "use strict";

  function stated(value) { return value !== undefined && value !== null && String(value).trim() !== ""; }
  function text(value) { return stated(value) ? String(value).trim() : ""; }
  function int(value) { return typeof value === "number" && isFinite(value) ? String(value) : "\u2014"; }
  function isArray(value) { return Object.prototype.toString.call(value) === "[object Array]"; }
  function arr(value) { return isArray(value) ? value : []; }
  function obj(value) { return value && typeof value === "object" && !isArray(value) ? value : {}; }
  function count(value) { return arr(value).length; }
  function flatList(map) {
    var entries = Object.keys(obj(map));
    if (!entries.length) { return "none"; }
    return entries.map(function (key) {
      var value = obj(map)[key];
      return key + " " + (typeof value === "number" ? int(value) : text(value));
    }).join("; ");
  }
  function unique(list) {
    var seen = {};
    return arr(list).filter(function (item) {
      var key = String(item);
      if (seen[key]) { return false; }
      seen[key] = true;
      return true;
    });
  }

  // --- What the artefacts state -------------------------------------------------
  // The ledger file wraps the ledger body, so both are read from the document that was fetched. Nothing is
  // defaulted: a field an artefact does not state stays empty here rather than being filled in.
  function ledgerOf(raw) { return obj(obj(raw).ledger || raw); }
  // A freshness rule is either an age bound at the cutoff or, where an amendment superseded the bound, a rule id
  // with no bound at all. Both are quoted as the ledger states them and neither is given a bound it does not have.
  function ruleWords(rule) {
    var kind = text(rule.kind);
    if (!kind) { return "not stated"; }
    if (typeof rule.max_age_hours === "number") {
      return kind + ", max " + int(rule.max_age_hours) + " h (observed max " +
        int(rule.max_age_hours_observed) + " h)";
    }
    return kind + (text(rule.rule_id) ? " " + text(rule.rule_id) : "") +
      (text(rule.amendment_id) ? " under " + text(rule.amendment_id) : "") + ": no age bound, verified " +
      int(rule.verified_records) + " and unknown " + int(rule.unknown_sessions) + " sessions" +
      (typeof rule.replaces_max_age_hours === "number"
        ? ", replacing the " + int(rule.replaces_max_age_hours) + " h bound"
        : "");
  }
  function ledgerSummaryOf(raw) { return obj(obj(raw).summary); }
  function sealOf(loaded) { return obj(obj(obj(loaded.executable).adapter).seal); }
  function adapterOf(loaded) { return obj(obj(loaded.executable).adapter); }
  function runOf(loaded) { return obj(obj(loaded.executable).run); }

  // The accepted dataset's own seal record: the document the coordinator sealed version 12 on. Coverage is read
  // from here, one package per declared H1 input, and never from the phase 12 ledger's version 10 count.
  function sealRecordOf(loaded) { return obj(loaded.sealRecord); }
  function sealedDatasetOf(loaded) { return obj(sealRecordOf(loaded).dataset); }
  function sealedVersionWords(loaded) {
    var dataset = sealedDatasetOf(loaded);
    return "sealed dataset v" + text(dataset.version) + " (" + text(dataset.seal_id) + "), sealed " +
      text(dataset.sealed_on);
  }
  function sealedPackageFor(input, loaded) {
    return arr(sealedDatasetOf(loaded).packages).filter(function (entry) { return text(entry.input) === input; })[0] || null;
  }
  // The accepted dataset's coverage of the inputs a row declares, or of every input the ledger files when no row
  // is named. Whatever the seal does not state stays absent from the count rather than being filled in from v10.
  function sealedCoverageFor(keys, loaded) {
    var dataset = sealedDatasetOf(loaded);
    var wanted = arr(keys);
    var present = 0, absent = 0, inputs = 0;
    wanted.forEach(function (key) {
      var pkg = sealedPackageFor(key, loaded);
      if (!pkg) return;
      inputs += 1;
      if (typeof pkg.records === "number") present += pkg.records;
      if (typeof pkg.missing_in_window === "number") absent += pkg.missing_in_window;
    });
    return {
      inputs: inputs,
      present: present,
      absent: absent,
      requested: present + absent,
      version: text(dataset.version),
      seal: text(dataset.seal_id),
      total: typeof dataset.input_sessions_total === "number" ? dataset.input_sessions_total : null
    };
  }

  // One value from several artefacts. Where they disagree the disagreement is the value: a panel that picked one
  // of two answers would hide the defect it is meant to report.
  function agreed(values) {
    var listed = values.map(text).filter(Boolean);
    var distinct = unique(listed);
    if (!distinct.length) { return ""; }
    if (distinct.length === 1) { return distinct[0]; }
    return distinct.join(" and ");
  }

  function receivedIdentity(loaded) {
    var impl = obj(loaded.requirements);
    var model = obj(impl.model);
    var rulebook = obj(model.rulebook);
    var exe = obj(loaded.executable);
    var exeModel = obj(exe.model);
    var adapter = adapterOf(loaded);
    var seal = sealOf(loaded);
    var ledger = ledgerOf(loaded.ledger);
    var dataset = obj(ledger.dataset);
    var window = obj(ledger.window);
    var feed = obj(loaded.collection);
    var feedBacktest = obj(feed.backtest);
    var feedDataset = obj(obj(feed.dataset).current);
    return {
      model: agreed([exeModel.key, model.key]),
      modelVersion: agreed([exeModel.version, model.version]),
      rulebook: agreed([exeModel.rulebook_version, rulebook.version]),
      factors: agreed([count(impl.factors), count(ledger.factors)]),
      // The engine read and the ledger are two different bases and are never merged: the ledger counts the nine
      // declared H1 inputs on the version it names, the offline run reads the version its own seal names.
      seal: agreed([seal.seal_id]),
      datasetVersion: agreed([adapter.dataset_version]),
      ledgerSeal: text(dataset.seal_id),
      ledgerDatasetVersion: text(dataset.version),
      start: text(window.start),
      end: text(window.end),
      sessions: text(window.sessions),
      feedModel: text(feedBacktest.model),
      feedAssignment: text(obj(feedBacktest.assignment).id),
      feedAssignmentVersion: text(obj(feedBacktest.assignment).version),
      feedDatasetVersion: text(feedDataset.version)
    };
  }


  // The pairs compared, in the order a reader needs them: who, on what, over which mornings.
  function identityItems(expected) {
    var e = expected || {};
    var model = obj(e.model);
    var dataset = obj(e.dataset);
    var ledger = obj(e.ledger);
    var period = obj(e.period);
    return [
      { field: "asset", expected: e.asset, of: "declared" },
      { field: "backtest", expected: e.backtest, of: "declared" },
      { field: "model", expected: model.id, of: "model" },
      { field: "model version", expected: model.version, of: "modelVersion" },
      { field: "rulebook version", expected: model.rulebook, of: "rulebook" },
      { field: "factor rows", expected: e.factors, of: "factors" },
      { field: "dataset seal", expected: dataset.id, of: "seal" },
      { field: "dataset version", expected: dataset.version, of: "datasetVersion" },
      { field: "ledger seal", expected: ledger.id, of: "ledgerSeal" },
      { field: "ledger dataset version", expected: ledger.version, of: "ledgerDatasetVersion" },
      { field: "period start", expected: period.start, of: "start" },
      { field: "period end", expected: period.end, of: "end" },
      { field: "sessions", expected: period.sessions, of: "sessions" }
    ];
  }

  function identityCheck(expected, loaded) {
    var got = receivedIdentity(loaded || {});
    var items = identityItems(expected).map(function (item) {
      var expectedText = text(item.expected);
      if (!expectedText) {
        return { field: item.field, expected: "", received: text(got[item.of]), state: "undeclared", ok: false };
      }
      if (item.of === "declared") {
        return { field: item.field, expected: expectedText, received: "declared by the page", state: "declared", ok: true };
      }
      var receivedText = text(got[item.of]);
      if (!receivedText) {
        return { field: item.field, expected: expectedText, received: "not stated", state: "mismatch", ok: false };
      }
      var same = String(item.expected).trim() === receivedText;
      return {
        field: item.field,
        expected: expectedText,
        received: receivedText,
        state: same ? "match" : "mismatch",
        ok: same
      };
    });
    var mismatched = items.filter(function (item) { return item.state === "mismatch"; });
    var undeclared = items.filter(function (item) { return item.state === "undeclared"; });
    var state = mismatched.length ? "mismatch" : (undeclared.length ? "absent" : "match");
    var statement;
    if (state === "match") {
      statement = "The artefacts name the selected backtest: " + got.model + " (" + got.modelVersion +
        ", rulebook " + got.rulebook + ") over sealed dataset " + got.seal + " version " + got.datasetVersion +
        ", " + got.sessions + " sessions and " + got.factors + " factor rows, from " + got.start + " to " +
        got.end + ". The phase 12 gap ledger counts the nine declared H1 inputs on sealed dataset " +
        got.ledgerSeal + " version " + got.ledgerDatasetVersion + ", which is the basis it names and not a " +
        "second reading of the engine's own.";
    } else if (state === "absent") {
      statement = "The manifest declares no " + undeclared.map(function (item) { return item.field; }).join(", ") +
        " for this selection, so no row and no tick is drawn from any artefact: an identity that is not stated " +
        "is never filled in with another model's.";
    } else {
      statement = "The artefacts do not name the selected backtest, so no row and no tick is drawn from them. " +
        mismatched.map(function (item) {
          return item.field + ": expected " + item.expected + ", received " + item.received;
        }).join("; ") +
        (undeclared.length ? ". The manifest also declares no " +
          undeclared.map(function (item) { return item.field; }).join(", ") + "." : ".");
    }
    return {
      state: state,
      items: items,
      mismatched: mismatched,
      undeclared: undeclared,
      received: got,
      statement: statement
    };
  }

  // --- The Source word ----------------------------------------------------------
  // The manifest declares which ledger state prints which of the three words, and the two cases that override the
  // table. Nothing here re-derives an identity: the ledger's own state, its gap codes and the executable's own
  // refusal are the evidence, and where they disagree the more careful word is printed.
  function sourceWordTable(spec) {
    var source = obj(obj(spec).source_words);
    return {
      identified: text(source.identified) || "Identified",
      in_progress: text(source.in_progress) || "In progress",
      not_identified: text(source.not_identified) || "Not identified",
      unreported: text(source.unreported) || "Not yet reported",
      states: obj(source.states),
      refused: text(source.refused_by_the_executable) || "not_identified",
      noSource: text(source.no_source_at_the_cutoff) || "not_identified"
    };
  }

  function suppliedFor(input, loaded) {
    var fields = obj(adapterOf(loaded).fields);
    return arr(fields.supplied).filter(function (entry) { return text(entry.input) === input; })[0] || null;
  }

  function suppliedRowsFor(input, loaded) {
    var fields = obj(adapterOf(loaded).fields);
    return arr(fields.supplied).filter(function (entry) { return text(entry.input) === input; });
  }

  function refusalFor(input, loaded) {
    var fields = obj(adapterOf(loaded).fields);
    return arr(fields.refused).filter(function (entry) { return text(entry.input) === input; })[0] || null;
  }

  // The label the frozen rulebook puts on a reading the executable takes from a held bundle that is not the
  // benchmark the field is named after. It travels with the reading: gold is the OANDA XAU/USD broker spot quote,
  // not the LBMA Gold Price PM auction, and since dataset version 12 nasdaq100_* is the OANDA NAS100_USD broker
  // CFD quote the owner ruling of 2026-12-27 names, not the Nasdaq-100 index and not the QQQ fund close.
  function labelledFor(input, loaded) {
    var fields = obj(adapterOf(loaded).fields);
    return arr(fields.labelled).filter(function (entry) { return text(entry.input) === input; })[0] || null;
  }

  // A factor that is not asked for has no Source word at all: "Not asked" is not one of the three, it is the
  // absence of the question. An unlisted state is never read as identified.
  function sourceKeyFor(row, table) {
    if (!row.included) { return null; }
    if (row.refusals.length) { return table.refused; }
    if (!arr(row.lf.declared_inputs).length && !arr(row.f.series).length &&
      text(row.f.definition_state) === "NO_SOURCE_AT_THE_CUTOFF_CANDIDATE_ONLY") {
      return table.noSource;
    }
    return table.states[text(row.lf.source_access_state)] || "not_identified";
  }

  // One declared input, as the accepted dataset's seal record carries it and as the adapter treats it. The stored
  // observations are the packaged side of the bundle, so they are named as that and never as the session
  // coverage. The phase 12 ledger's own count on its sealed dataset version 10 is quoted after the accepted
  // version's, named as the ledger's, and never stands in its place.
  function legForInput(key, lf, ledger, loaded, version) {
    var input = obj(obj(ledger.inputs)[key]);
    var rule = obj(input.freshness_rule);
    var supplied = suppliedFor(key, loaded);
    var suppliedFields = suppliedRowsFor(key, loaded).map(function (entry) { return text(entry.field); }).filter(Boolean);
    var refused = refusalFor(key, loaded);
    var sealedPkg = sealedPackageFor(key, loaded);
    var sealedVersion = sealedDatasetOf(loaded).version;
    var records = sealedPkg && typeof sealedPkg.records === "number" ? sealedPkg.records : null;
    var ledgerRecords = typeof input.records === "number" ? input.records : null;
    return {
      id: "input:" + key,
      verdict: refused || !supplied ? "not_named" : "named",
      verdictWord: refused ? "Refused as a model field" : (suppliedFields.length
        ? (suppliedFields.length === 1 ? "One field, supplied by the sealed dataset"
          : int(suppliedFields.length) + " fields, supplied by the sealed dataset")
        : "No sealed bundle read for this model"),
      provider: text(input.source),
      instrument: text(input.instrument),
      published: [text(input.source), text(input.instrument)].filter(Boolean).join(" \u00b7 "),
      sessions: records,
      packagedSessions: records,
      packagedVersion: sealedVersion,
      packagedEarlier: null,
      access: text(lf.source_access_state_word) + ": " + int(records) + " of " +
        int(input.sessions_requested) + " requested sessions carry a record in the accepted sealed dataset v" +
        sealedVersion + (sealedPkg ? " (" + int(sealedPkg.missing_in_window) + " absent, last record " +
          text(sealedPkg.last_record) + ")" : "") +
        (ledgerRecords !== null && ledgerRecords !== records
          ? "; the phase 12 gap ledger counted " + int(ledgerRecords) + " on its own sealed dataset v" + version
          : "") +
        (suppliedFields.length ? "; the adapter reads " + suppliedFields.join(", ") + " from it" : "") +
        (supplied && text(supplied.identity) ? " under the label: " + text(supplied.identity) : "") +
        (refused ? "; the adapter refuses it as a model field" : ""),
      collection: (lf.collection_permitted === true ? "Collection permitted" : "Collection not permitted") +
        (text(lf.stored_series) ? "; " + text(lf.stored_series) + " is the packaged series" : "; no series packaged"),
      basis: [text(input.transform), text(input.bundle) ? "bundle " + text(input.bundle) : ""]
        .filter(Boolean).join(" \u00b7 "),
      contractEvidence: "Freshness rule " + ruleWords(rule) +
        (text(rule.bound_declared_by) ? ", declared by " + text(rule.bound_declared_by) : "") + ".",
      support: null,
      claimIdentified: false,
      blocker: null
    };
  }

  // The "Missing" paragraph: every open item this row carries, in the artefacts' own words, and nothing that
  // reads as a measurement it is not. The coverage named first is the accepted dataset's own; the phase 12
  // ledger's count on sealed dataset version 10 follows it, named as that ledger's and as version 10's.
  function reasonFor(row, loaded) {
    var lf = row.lf;
    var f = row.f;
    var parts = [];
    parts.push("Requirement state " + text(lf.requirement_state) + ", definition " + text(lf.definition_state) +
      ", register " + text(lf.register_status) + ".");
    var declared = arr(lf.declared_inputs);
    var sealedVersion = text(sealedDatasetOf(loaded).version);
    if (declared.length) {
      parts.push(declared.map(function (key) {
        var pkg = sealedPackageFor(key, loaded);
        if (!pkg) {
          return "input:" + key + " carries no package in the accepted sealed dataset v" + sealedVersion +
            ", so no coverage is claimed for it";
        }
        return "input:" + key + " " + int(pkg.records) + " present, " + int(pkg.missing_in_window) +
          " absent in the accepted sealed dataset v" + sealedVersion + " (last record " +
          text(pkg.last_record) + ")";
      }).join("; ") + ".");
      if (arr(lf.declared_inputs_v10).length) {
        parts.push("The phase 12 gap ledger's own count on its sealed dataset v10: " +
          arr(lf.declared_inputs_v10).map(function (entry) {
            return "input:" + text(entry.input) + " " + int(entry.v10_records) + " present, " +
              int(entry.v10_missing) + " absent, " + int(entry.v10_stale) + " stale";
          }).join("; ") + ".");
      }
    } else {
      parts.push("No input is declared for this row in the accepted sealed dataset v" + sealedVersion + ".");
    }
    if (text(lf.stored_series)) {
      parts.push("The sealed bundle packages " + int(lf.stored_observations) + " stored observations of " +
        text(lf.stored_series) + ", which is the packaged side of the bundle and not the session coverage counted above.");
    }
    row.refusals.forEach(function (refusal) {
      parts.push("The executable's adapter refuses " + text(refusal.input) + " as a model field: " + text(refusal.why) + ".");
    });
    row.labelled.forEach(function (entry) {
      parts.push("The executable reads " + arr(entry.fields).map(text).filter(Boolean).join(", ") + " from the sealed " +
        text(entry.input) + " bundle under its declared label: " + text(entry.identity) + ".");
    });
    if (arr(lf.gap_reason_codes).length) {
      parts.push("Gaps on record: " + arr(lf.gap_reason_codes).join(", ") + ".");
    }
    if (arr(lf.blocked_by).length) {
      parts.push("Blocked by " + arr(lf.blocked_by).join("; ") + ".");
    }
    if (stated(f.open_judgement)) { parts.push("Open judgement " + text(f.open_judgement) + "."); }
    if (!arr(f.series).length && !declared.length) {
      parts.push("No source series is declared for this row, so there is no dependency to resolve.");
    }
    return parts.join(" ");
  }


  // --- The 25 rows --------------------------------------------------------------
  // A row asks for something unless the ledger records that no separate observation is required, the factor is
  // inactive, or the book excludes it. Those three read "Not asked" in the Source column: the question is absent,
  // not answered negatively.
  var NOT_ASKED = ["NO_SEPARATE_OBSERVATION", "INACTIVE", "EXCLUDED"];

  function numberFor(id) {
    var match = /^F(\d{1,2})$/.exec(text(id));
    return match ? parseInt(match[1], 10) : null;
  }

  // The filing and the ledger both carry the 25 rows: the filing by the chain id this repository publishes, the
  // ledger by F1..F25 with the chain id beside it. The join is the chain id, then the row number, and a row the
  // ledger does not carry stays a row with no ledger record rather than inheriting another row's.
  function pairFactors(impl, ledger) {
    var ledgerRows = arr(ledger.factors);
    var byChain = {};
    ledgerRows.forEach(function (entry) { byChain[text(entry.chain_id)] = entry; });
    var used = {};
    return arr(impl.factors).map(function (factor, index) {
      var found = byChain[text(factor.factor_id)] || null;
      if (found && used[text(found.chain_id)]) { found = null; }
      if (!found) {
        found = ledgerRows.filter(function (entry) {
          return numberFor(entry.factor_id) === index + 1 && !used[text(entry.chain_id)];
        })[0] || null;
      }
      if (found) { used[text(found.chain_id)] = true; }
      return { factor: factor, ledger: found || {}, index: index };
    });
  }

  function rowFor(pair, loaded, ctx, table) {
    var f = pair.factor;
    var lf = pair.ledger;
    var ledger = ledgerOf(loaded.ledger);
    var state = text(lf.requirement_state);
    var declared = arr(lf.declared_inputs);
    var row = {
      factorId: text(f.factor_id),
      numberLabel: text(lf.factor_id) || ("F" + (pair.index + 1)),
      number: numberFor(lf.factor_id) || (pair.index + 1),
      name: text(f.name),
      role: text(f.role),
      requirementState: state,
      definitionState: text(f.definition_state),
      h1Input: text(f.h1_input),
      included: NOT_ASKED.indexOf(state) === -1,
      excluded: state === "EXCLUDED" || text(f.role) === "excluded",
      f: f,
      lf: lf,
      sessions: ctx.sessions,
      legs: [],
      requirements: [],
      sharedDeps: [],
      identityGap: null,
      refusals: declared.map(function (key) { return refusalFor(key, loaded); }).filter(Boolean),
      labelled: declared.map(function (key) { return labelledFor(key, loaded); }).filter(Boolean),
      note: null,
      fixture: false
    };
    row.legs = declared.map(function (key) {
      return legForInput(key, lf, ledger, loaded, ctx.datasetVersion);
    });
    // The register requirement behind the row: the id the filing files it under, the status the ledger records
    // and the open judgement the filing returns, quoted as it stands.
    row.requirements = arr(lf.requirement_ids).length ? [{
      id: arr(lf.requirement_ids).join(", "),
      status: text(lf.register_status),
      category: state,
      statement: null,
      question: text(f.open_judgement)
    }] : [];
    row.sourceKey = sourceKeyFor(row, table);
    row.identified = row.sourceKey === "identified";
    // No row is engine-ready: the offline run allowed 17 of 521 sessions, and readiness is the run's record and
    // not something a stored observation can imply.
    row.engineReady = false;
    row.status = !row.included ? "excluded" : (row.identified ? "partial" : "blocked");
    var blocking = arr(lf.blocked_by).join(" ") + " " + text(lf.next_action);
    // Who moves next is read from the blocker the ledger records: an owner decision, a model binding or a
    // mapping named G8 or G10 is the model's, and every other open item is a source, clock or coverage item.
    row.ownerKey = !row.included ? "none" : (/owner|G8|G10|\bOJ-\d/i.test(blocking) ? "model" : "gatherer");
    row.owner = obj(ctx.owners)[row.ownerKey] || { label: row.ownerKey, rule: "" };
    row.sourceBlocker = text(lf.source_blocker) || arr(lf.blocked_by).join("; ") || null;
    row.reason = reasonFor(row, loaded);
    row.nextAction = text(lf.next_action) || "no next action is recorded for this row in the ledger";
    row.verdict = row.excluded ? "excluded" : (row.identified ? "named" : "not_named");
    return row;
  }

  function rowsFor(loaded, spec, ctx) {
    var table = sourceWordTable(spec);
    var impl = obj(loaded.requirements);
    var ledger = ledgerOf(loaded.ledger);
    return pairFactors(impl, ledger).map(function (pair) {
      return rowFor(pair, loaded, ctx, table);
    });
  }


  // --- The three layers, counted apart ------------------------------------------
  // What the accepted dataset stores, what a row's own declared inputs complete, and what the engine run allowed
  // are three different counts. None of them is added to another and the last one is zero on every row. The
  // first two are counted from the accepted dataset's own seal record; the phase 12 ledger's version 10 count
  // is quoted beside the second as the ledger's own and never stands in for the accepted version's.
  function layersFor(rows, loaded) {
    var ledger = ledgerOf(loaded.ledger);
    var totals = obj(ledger.totals);
    var inputs = obj(ledger.inputs);
    var dataset = obj(ledger.dataset);
    var run = runOf(loaded);
    var outcomes = obj(run.outcomes);
    var fields = obj(adapterOf(loaded).fields);
    var sessions = rows.length ? rows[0].sessions : null;
    var sealed = sealedCoverageFor(Object.keys(inputs), loaded);
    var completeSealed = rows.filter(function (row) {
      var declared = arr(row.lf.declared_inputs);
      if (!declared.length) { return false; }
      return declared.every(function (key) {
        var pkg = sealedPackageFor(key, loaded);
        return !!pkg && typeof pkg.records === "number" && pkg.records === sessions &&
          pkg.missing_in_window === 0;
      });
    }).length;
    var completeLedger = rows.filter(function (row) {
      var declared = arr(row.lf.declared_inputs);
      if (!declared.length) { return false; }
      return declared.every(function (key) {
        var input = obj(inputs[key]);
        return typeof input.records === "number" && input.records === sessions &&
          input.records_missing === 0 && input.stale_records === 0;
      });
    }).length;
    var absentPct = sealed.requested ? ((sealed.absent / sealed.requested) * 100).toFixed(2) : "\u2014";
    return {
      values: {
        label: "Stored in accepted sealed dataset v" + sealed.version,
        word: int(sealed.present) + " of " + int(sealed.requested) + " requested input-sessions present in the " +
          "accepted " + sealedVersionWords(loaded) + ", " + int(sealed.absent) + " absent (" + absentPct + "%). " +
          "The seal record restates no stale count; the phase 12 gap ledger counted " +
          int(totals.records_stale_across_inputs) + " stale input-sessions under the declared freshness rules on " +
          "its own sealed dataset v" + text(dataset.version) + "."
      },
      packaged: {
        label: "Complete on the row's own declared inputs",
        word: completeSealed + " of " + rows.length + " rows have every declared input present on all " +
          int(sessions) + " sessions in the accepted sealed dataset v" + sealed.version + "; on the phase 12 gap " +
          "ledger's own dataset v" + text(dataset.version) + ", " + completeLedger + " of " + rows.length +
          " rows had every declared input present and fresh"
      },
      ready: {
        label: "Engine input ready",
        word: int(outcomes.allowed) + " of " + int(run.sessions) + " sessions allowed by the offline run; the " +
          "adapter supplied " + count(fields.supplied) + " of the " + int(fields.vocabulary) +
          " model fields, so no row is ready"
      }
    };
  }

  function summariseFor(rows, layers, loaded) {
    var run = runOf(loaded);
    var outcomes = obj(run.outcomes);
    var dataset = obj(ledgerOf(loaded.ledger).dataset);
    var out = {
      total: rows.length,
      counted: rows.length,
      fixtures: 0,
      fixtureReady: 0,
      ready: 0,
      partial: 0,
      blocked: 0,
      excluded: 0,
      identified: 0,
      identifiedShort: 0,
      notIdentified: 0,
      unknown: 0,
      layers: layers,
      shared: null,
      cardReady: false
    };
    rows.forEach(function (row) {
      if (out.hasOwnProperty(row.status)) { out[row.status] += 1; }
      if (row.identified) {
        out.identified += 1;
        if (row.status === "partial") { out.identifiedShort += 1; }
      } else if (row.included) {
        out.notIdentified += 1;
      }
    });
    var engineDataset = adapterOf(loaded);
    var engineSeal = sealOf(loaded);
    var calls = obj(obj(obj(loaded.executable).remaining).calls);
    out.sentence = "Summary: " + out.ready + " of " + out.total + " ready \u00b7 " + out.identifiedShort +
      " identified, not ready \u00b7 " + out.notIdentified + " without an established identity \u00b7 " +
      out.excluded + " not asked \u00b7 the offline run allowed " + int(outcomes.allowed) + " of " +
      int(run.sessions) + " sessions, carried " + int(calls.mornings_with_a_call) + " research calls and " +
      int(run.trade_answers) + " trades over sealed dataset version " + text(engineDataset.dataset_version) +
      " (" + text(engineSeal.seal_id) + ")";
    return out;
  }

  // --- The foot: the evidence the rows stand on --------------------------------
  // Citations and counts, drawn behind the one closed disclosure. Sections are plain data so the page draws them
  // and a node test can read them without a document.
  function inputTable(ledger) {
    var keys = Object.keys(obj(ledger.inputs));
    return {
      head: ["Input", "Sessions present", "Absent", "Stale", "Freshness rule", "Source and instrument"],
      rows: keys.map(function (key) {
        var input = obj(ledger.inputs[key]);
        var rule = obj(input.freshness_rule);
        return [
          key,
          int(input.records) + " of " + int(input.sessions_requested),
          int(input.records_missing),
          int(input.stale_records),
          ruleWords(rule),
          text(input.source) + " \u00b7 " + text(input.instrument)
        ];
      })
    };
  }

  // The accepted dataset's own coverage, one package per declared H1 input, read from the seal record and not
  // from the ledger. A package the seal does not carry is left out rather than given the ledger's v10 count.
  function sealedInputTable(loaded) {
    var keys = Object.keys(obj(ledgerOf(loaded.ledger).inputs));
    return {
      head: ["Input", "Sessions in the sealed window", "Absent", "First record", "Last record", "Digest"],
      rows: keys.map(function (key) {
        var pkg = sealedPackageFor(key, loaded);
        if (!pkg) {
          return [key, "no package in the sealed dataset", "\u2014", "\u2014", "\u2014", "\u2014"];
        }
        return [
          key,
          int(pkg.records) + " of " + int((pkg.records || 0) + (pkg.missing_in_window || 0)),
          int(pkg.missing_in_window),
          text(pkg.first_record),
          text(pkg.last_record),
          text(pkg.sha256) ? String(pkg.sha256).slice(0, 12) + "\u2026" : "\u2014"
        ];
      })
    };
  }


  // The foot's sections, in the order a reader checks them: what was read and what was not, the input counts,
  // the adapter, the run, what the run proves and what nobody claims.
  function evidenceFor(loaded, spec) {
    var impl = obj(loaded.requirements);
    var ledgerDoc = obj(loaded.ledger);
    var ledger = ledgerOf(ledgerDoc);
    var totals = obj(ledger.totals);
    var dataset = obj(ledger.dataset);
    var exe = obj(loaded.executable);
    var adapter = adapterOf(loaded);
    var fields = obj(adapter.fields);
    var seal = sealOf(loaded);
    var run = runOf(loaded);
    var outcomes = obj(run.outcomes);
    var feed = obj(loaded.collection);
    var feedBacktest = obj(feed.backtest);
    var feedAssignment = obj(feedBacktest.assignment);
    var feedDataset = obj(obj(feed.dataset).current);
    var feedSummary = obj(feed.summary);
    var feedRoutes = obj(feedSummary.routes);
    var feedFactorSummary = obj(feedSummary.factors);
    var sections = [];

    var sealed = obj(loaded.sealRecord);
    var sealedDataset = sealedDatasetOf(loaded);
    var sealedPresent = sealedCoverageFor(Object.keys(obj(ledger.inputs)), loaded);

    sections.push({
      title: "The evidence read, and the earlier read it is not",
      lines: [
        "Requirement set: " + text(impl.label) + ", as of " + text(impl.as_of) + ", built " + text(impl.built_on) + ".",
        "Accepted dataset: " + sealedVersionWords(loaded) + ", set sha256 " + text(sealedDataset.set_sha256) +
          ", readback " + text(sealedDataset.readback_result) + " - the version the offline executable pins (" +
          text(adapter.dataset_version) + ", " + text(seal.seal_id) + ").",
        "Ledger: " + count(Object.keys(obj(ledger.inputs))) + " inputs, " + int(totals.sessions_requested_per_input) +
          " sessions requested per input, " + int(totals.records_requested) + " requested input-sessions, " +
          int(totals.records_present) + " present and " + int(totals.records_absent) + " absent (" +
          int(totals.records_absent_pct) + "%), counted on dataset version " + text(dataset.version) +
          " sealed " + text(dataset.sealed_on) + " (seal " + text(dataset.seal_id) + ", readback " +
          text(dataset.readback) + "). That is the ledger's own basis and not the accepted version's count.",
        "Earlier read, quoted by no row above: the collection feed this backtest also declares names dataset " +
          "version " + text(feedDataset.version) + ", assignment " + text(feedAssignment.id) + " " +
          text(feedAssignment.version) + " and model " + text(feedBacktest.model) + ". Its own record is " +
          int(feedRoutes.total) + " routes, " + int(feedRoutes.access_tested) + " access-tested and " +
          int(feedRoutes.source_accepted) + " source-accepted, " + int(feedFactorSummary.total) +
          " factors and " + int(obj(feedSummary.requirements).total) + " requirements. Neither the accepted " +
          "sealed dataset v" + text(sealedDatasetOf(loaded).version) + " record above nor the phase 12 ledger's version " +
          text(dataset.version) + " count is that one."
      ].filter(Boolean),
      list: arr(ledger.reconciliation).map(function (entry) {
        return text(entry.subject) + ": " + text(entry.resolution);
      }),
      pairs: [
        ["Model", text(obj(impl.model).key) + " / " + text(obj(impl.model).version) + " / rulebook " +
          text(obj(obj(impl.model).rulebook).version) + " / " + text(obj(impl.model).status)],
        ["Dataset", "version " + text(dataset.version) + " / seal " + text(dataset.seal_id) + " / sealed " +
          text(dataset.sealed_on) + " / readback " + text(dataset.readback)],
        ["Window", text(obj(ledger.window).first_session) + " to " + text(obj(ledger.window).last_session) +
          " / " + int(obj(ledger.window).sessions) + " sessions"]
      ]
    });

    // The accepted dataset's own coverage, read from the seal record: nine declared H1 inputs, the sessions each
    // carries in the sealed window, and which of them are absent. This is the coverage the rows and the layers
    // above count; the ledger's version 10 count follows it, named as the ledger's own.
    if (Object.keys(sealedDataset).length) {
      sections.push({
        title: "Dataset version " + text(sealedDataset.version) + ", input by input (the accepted dataset)",
        lines: [
          "Seal record: " + int(sealedDataset.inputs_declared) + " inputs declared, " +
            int(sealedDataset.inputs_present) + " present and " + count(arr(sealedDataset.inputs_absent)) +
            " absent; " + int(sealedDataset.input_sessions_total) + " input-sessions across those inputs, " +
            int(sealedPresent.requested) + " requested (" + int(sealedPresent.present) + " present, " +
            int(sealedPresent.absent) + " absent), read over the sealed window and reproducing (" +
            text(sealedDataset.readback_result) + ").",
          "Inputs covering every session: " +
            (arr(sealedDataset.inputs_covering_every_session).join(", ") || "none") + ".",
          "Inputs short: " + (arr(sealedDataset.inputs_short).map(function (entry) {
            return text(entry.input) + " " + int(entry.missing) + " absent (last record " + text(entry.last_record) + ")";
          }).join("; ") || "none") + ".",
          "The seal record restates no stale count: freshness is counted by the phase 12 gap ledger on its own " +
            "sealed dataset v" + text(dataset.version) + " and is quoted there, never here.",
          text(obj(sealed.dashboard_reading).ledger_basis)
        ].filter(Boolean),
        table: sealedInputTable(loaded)
      });
    }

    sections.push({
      title: "The phase 12 gap ledger's own count, dataset version " + text(dataset.version) + ", input by input",
      lines: [
        "Inputs covering every session: " + (arr(totals.inputs_covering_every_session).join(", ") || "none") + ".",
        "Inputs short: " + (arr(totals.inputs_short).map(function (entry) {
          return text(entry.input) + " " + int(entry.missing) + " absent" +
            (entry.stale ? " and " + int(entry.stale) + " stale" : "");
        }).join("; ") || "none") + ".",
        "Absent by reason: " + flatList(totals.absent_by_reason) + ".",
        "Stale by input: " + flatList(totals.stale_by_input) + "."
      ],
      table: inputTable(ledger)
    });

    sections.push({
      title: "What the offline adapter read from the sealed dataset",
      lines: [
        "Adapter " + text(adapter.version) + " read dataset version " + text(adapter.dataset_version) +
          " through the engine's own reader: " + int(seal.bundles_verified) + " sealed bundles verified against " +
          "seal " + text(seal.seal_id) + " and " +
          int(seal.bundles_refused) + " refused. It supplied " + count(fields.supplied) + " of the " +
          int(fields.vocabulary) + " fields the model declares and refused " + count(fields.refused) +
          " bundles by name.",
        arr(fields.supplied).filter(function (entry) { return entry.derived === true; }).length
          ? "Of those, " + int(arr(fields.supplied).filter(function (entry) { return entry.derived !== true; }).length) +
            " are the value a bundle computed and " +
            int(arr(fields.supplied).filter(function (entry) { return entry.derived === true; }).length) +
            " are read off the operands the same sealed records carry. The F8 statement archive is the event reading of " +
            text(obj(adapter.events).row) + " on " +
            int(obj(adapter.events).sessions_with_a_statement_at_the_cutoff) + " of " + int(run.sessions) + " sessions."
          : ""
      ].filter(Boolean),
      pairs: [
        ["Supplied", arr(fields.supplied).map(function (entry) {
          return text(entry.input) + " as " + text(entry.field) + (entry.derived === true ? " (derived)" : "");
        }).join("; ") || "none"],
        ["Refused", arr(fields.refused).map(function (entry) { return text(entry.input); }).join(", ") || "none"],
        ["Labelled readings", arr(fields.labelled).map(function (entry) {
          return text(entry.input) + " as " + arr(entry.fields).join(", ") + ": " + text(entry.identity);
        }).join("; ") || "none"],
        ["Never supplied", arr(fields.never_supplied).join(", ") || "none"],
        ["Gate", text(obj(adapter.gate).input) + ": open " + int(obj(obj(adapter.gate).states).open) +
          ", closed " + int(obj(obj(adapter.gate).states).closed) + ", undefined " +
          int(obj(obj(adapter.gate).states).undefined)]
      ],
      list: arr(fields.refused).map(function (entry) {
        return text(entry.input) + (text(entry.field) ? " (" + text(entry.field) + ")" : "") + ": " + text(entry.why);
      })
    });

    // The outcome scoring, in the record's own words: two declared benchmarks, each with its own denominator, its
    // own frozen flat band and a Wilson lower bound. Research arithmetic, never an edge claim.
    function scoringLine(executableRecord) {
      var scoring = obj(obj(executableRecord).scoring);
      var benchmarks = arr(scoring.benchmarks);
      if (!benchmarks.length) { return null; }
      return "Outcome scoring is research arithmetic on the declared benchmarks the seal already holds, in " +
        text(scoring.version) + ": " + benchmarks.map(function (benchmark) {
          return text(benchmark.label) + " (frozen flat band " + int(benchmark.flat_band_pct) + "%, " +
            (text(benchmark.usd_bullish_predicts) === "DOWN"
              ? "a USD-bullish call predicts it falls"
              : "a USD-bullish call predicts it rises") + "): " + int(benchmark.calls) + " calls, " +
            int(benchmark.scored) + " scored, " + int(benchmark.hit) + " hits and " + int(benchmark.miss) +
            " misses, " + int(benchmark.flat) + " flat and " + int(benchmark.no_outcome) +
            " with no outcome; accuracy " + int(benchmark.accuracy_pct) + "% with a Wilson 95% lower bound of " +
            int(benchmark.wilson_lower_95_pct) + "%";
        }).join(". ") + ". A blocked morning never enters a denominator, an abstention is neither a hit nor a " +
        "miss, and no figure is an edge claim or an approval.";
    }

    sections.push({
      title: "What the offline run returned",
      lines: [
        text(exe.headline),
        "Sessions run: " + int(run.sessions) + " from " + text(run.first_session) + " to " + text(run.last_session) +
          "; allowed " + int(outcomes.allowed) + ", blocked " + int(outcomes.blocked) + ", abstained " +
          int(outcomes.abstained) + ".",
        scoringLine(exe)
      ].filter(Boolean),
      pairs: [
        ["Failed checks", Object.keys(obj(run.failed_checks)).map(function (key) {
          return key + " on " + int(obj(run.failed_checks)[key]) + " sessions";
        }).join("; ") || "none"],
        ["Signals", Object.keys(obj(run.signals)).map(function (key) {
          var signal = obj(run.signals)[key];
          return key + " usable " + int(signal.usable_sessions) + " / absent " + int(signal.absent_sessions);
        }).join("; ")],
        ["Scored", arr(obj(exe.scoring).benchmarks).map(function (benchmark) {
          return text(benchmark.label) + ": " + int(benchmark.scored) + " scored (" + int(benchmark.hit) +
            " hit, " + int(benchmark.miss) + " miss), " + int(benchmark.flat) + " flat, " +
            int(benchmark.no_outcome) + " with no outcome; accuracy " +
            (benchmark.accuracy_pct === null ? "none" : int(benchmark.accuracy_pct) + "%") +
            ", Wilson lower bound " + (benchmark.wilson_lower_95_pct === null ? "none"
              : int(benchmark.wilson_lower_95_pct) + "%");
        }).join("; ") || "none"]
      ]
    });

    // The four agreed conditions, read from the committed report the selection declares: two scored directional
    // conditions and the two L2L mechanics simulations. A blocked condition is printed as blocked with the
    // coverage it is missing; nothing here simulates a tape the seal does not hold.
    var conditions = arr(obj(loaded.fourConditions).conditions);
    if (conditions.length) {
      var report = obj(loaded.fourConditions);
      var accuracyLine = function (market) {
        return text(market.label) + ": " + int(market.calls) + " calls, " + int(market.scored) + " scored (" +
          int(market.hit) + " hit, " + int(market.miss) + " miss), " + int(market.flat) + " flat, " +
          int(market.no_outcome) + " with no outcome; accuracy " +
          (market.accuracy_pct === null ? "none" : int(market.accuracy_pct) + "%") +
          ", Wilson 95% lower bound " +
          (market.wilson_lower_95_pct === null ? "none" : int(market.wilson_lower_95_pct) + "%") +
          " against the frozen flat band " + int(market.flat_band_pct) + "%";
      };
      var conditionLines = [];
      var conditionPairs = [];
      conditions.forEach(function (condition) {
        if (condition.id === 1 && condition.benchmark) {
          conditionLines.push("Condition 1, USD direction against the FTMO DXY.cash: " + accuracyLine(condition.benchmark) + ".");
        } else if (condition.id === 2) {
          conditionLines.push("Condition 2, direction across EUR/USD, XAU/USD, NAS100 and BTC/USD: " +
            arr(condition.markets).map(accuracyLine).join("; ") + ".");
          arr(condition.unavailable).forEach(function (entry) {
            conditionLines.push(text(entry.label) + " is not scored: " + text(entry.missing_coverage) + ".");
          });
        } else {
          conditionLines.push("Condition " + int(condition.id) + ", " + text(condition.title) + ": " + text(condition.status) +
            ", " + int(condition.trades) + " trades, win rate " + (condition.win_rate === null ? "none" : int(condition.win_rate)) +
            ", drawdown " + (condition.max_drawdown_pct === null ? "none" : int(condition.max_drawdown_pct)) +
            ", an empty equity curve; blocked on " + text(condition.blocked_on) + ".");
        }
      });
      var gate = obj(report.gate_reconciliation);
      conditionPairs.push(["Sessions", int(obj(report.sessions).run) + " run: " +
        int(obj(obj(report.sessions).outcomes).allowed) + " allowed, " +
        int(obj(obj(report.sessions).outcomes).abstained) + " abstained, " +
        int(obj(obj(report.sessions).outcomes).blocked) + " blocked; " +
        int(obj(report.sessions).calls) + " calls, " + int(obj(report.sessions).trades) + " trades, " +
        int(obj(report.sessions).sessions_with_all_twelve_signals) + " sessions with all twelve signals"]);
      conditionPairs.push(["Gate", "E2 blocked " + int(obj(gate.E2).sessions_blocked) + " (closed " +
        int(obj(gate.E2).gate_closed) + " + undefined " + int(obj(gate.E2).gate_undefined) + "); E3 blocked " +
        int(obj(gate.E3).sessions_blocked) + ", of which " + int(obj(gate.E3).also_blocked_at_E2) +
        " were already blocked at E2; " + text(obj(gate.blocked_union).arithmetic) + " = blocked mornings"]);
      conditionPairs.push(["Missing data", arr(report.missing_data).map(function (row) {
        return text(row.instrument) + " (" + text(row.timeframe) + "): " + int(row.sessions_covered) + " of " +
          int(row.sessions_required) + " sessions";
      }).join("; ") || "none"]);
      var audit = obj(report.l2l_availability);
      conditionPairs.push(["L2L tapes", arr(audit.markets).map(function (market) {
        return text(market.key) + " five-minute " + int(market.five_minute_tape.sessions_in_window) + " sessions, one-hour OHLC " +
          int(market.one_hour_tape_with_ohlc.bars) + " bars, ladder " +
          int(market.pre_session_ladder.sessions_in_window_it_can_price) + " of " +
          int(audit.sessions_in_window) + " sessions priceable, setups " + int(market.setups_declared);
      }).join("; ") || "none"]);

      // Three states a reader must not merge: what the seal collected for the model, whether the model is
      // executable at all, and whether a given condition can be tested on it. A blocked condition is not a
      // missing input, and an executable model is not a passing condition, so each is stated on its own and
      // the three are never added together.
      var adapterFields = obj(adapter.fields);
      var modelState = text(obj(exe.model).key) + " (decision rules " +
        text(obj(exe.model).version) + ", rulebook " + text(obj(exe.model).rulebook_version) + ", " +
        text(obj(exe.model).status) + "); the adapter read " + int(count(adapterFields.supplied)) + " of " +
        int(adapterFields.vocabulary) + " model fields from seal " + text(obj(adapter.seal).seal_id) +
        " and the offline run allowed " + int(obj(obj(exe.run).outcomes).allowed) + " of " +
        int(obj(exe.run).sessions) + " sessions";
      var collectedState = int(sealedPresent.present) + " of " + int(sealedPresent.requested) +
        " declared input-sessions present in the accepted sealed dataset v" + sealedPresent.version +
        " (" + sealedPresent.seal + "), " + int(sealedPresent.absent) + " absent";
      var statusWords = { scored: "scored", scored_on_three_of_four: "scored on three of four markets", blocked: "blocked" };
      var readinessWord = function (condition) {
        var word = statusWords[text(condition.status)] || text(condition.status);
        if (text(condition.status) === "blocked") { word += " on " + text(condition.blocked_on); }
        if (text(condition.status) === "scored_on_three_of_four") {
          word += " (" + arr(condition.unavailable).map(function (entry) {
            return text(entry.label) + " not scored, " + int(entry.sessions_with_an_outcome) + " of " +
              int(entry.sessions_required) + " sessions carry an outcome";
          }).join("; ") + ")";
        }
        return word;
      };
      var collectedFor = function (condition) {
        if (condition.id === 1 && condition.outcome_tape) {
          return collectedState + "; the DXY.cash outcome tape carries " +
            int(condition.outcome_tape.sessions_in_window) + " of " + int(obj(report.sessions).run) + " sessions";
        }
        if (condition.id === 2) {
          return collectedState + "; outcome tapes read by this condition: " +
            arr(condition.markets).map(function (market) { return text(market.label); }).join(", ") +
            arr(condition.unavailable).map(function (entry) {
              return "; " + text(entry.label) + " " + int(entry.sessions_with_an_outcome) + " of " +
                int(entry.sessions_required) + " sessions carry an outcome";
            }).join("");
        }
        // The two L2L tests read execution inputs that are not among the model's rows, and the seal holds none
        // of them for the window: a tape, a ladder and a declared setup are named here as the missing inputs.
        var auditMarkets = arr(audit.markets);
        var ladder = obj(auditMarkets.length ? auditMarkets[0].pre_session_ladder : null);
        var setups = auditMarkets.reduce(function (total, market) {
          return total + (typeof market.setups_declared === "number" ? market.setups_declared : 0);
        }, 0);
        return "the L2L tests read execution inputs the model's rows do not hold: five-minute tape " +
          auditMarkets.map(function (market) {
            return text(market.key) + " " + int(market.five_minute_tape.sessions_in_window);
          }).join(", ") + " of " + int(audit.sessions_in_window) + " sessions; pre-session ladder " +
          int(ladder.sessions_in_window_it_can_price) + " of " + int(audit.sessions_in_window) +
          " sessions from " + int(ladder.snapshots_that_can_price_a_session) + " archived snapshot stamped " +
          text(ladder.snapshot_generated_at_utc) + " carrying " + int(ladder.levels_in_that_snapshot) +
          " rungs; declared setups " + int(setups);
      };
      conditions.forEach(function (condition) {
        conditionPairs.push(["Condition " + int(condition.id) + " readiness",
          "collected model inputs: " + collectedFor(condition) +
          "; executable model: " + modelState +
          "; condition readiness: " + readinessWord(condition)]);
      });
      sections.push({
        title: "The four-condition backtest over sealed dataset version " + text(obj(report.source).dataset_version) +
          " (seal " + text(obj(report.source).seal_id) + ")",
        lines: conditionLines,
        pairs: conditionPairs
      });
    }

    // The Phase 22 outcome and execution results, read from the artefact the selection declares: BTC/USD
    // directional accuracy on the collected broker-CFD series, the four-market comparison, and the two L2L
    // simulations over the 41 sessions the archived ladder can price. The artefact carries aggregates and
    // digests only; the private five-minute tapes are not in this repository and nothing here fetches one.
    var phase22 = obj(loaded.phase22Results);
    var l2lResults = obj(phase22.l2l_simulation);
    if (arr(l2lResults.sources).length) {
      var phase22Lines = [];
      var phase22Pairs = [];
      var intake = obj(phase22.package_intake);
      var intakeChecks = arr(intake.checks);
      var phase22Basis = obj(obj(l2lResults.rule_source).execution_basis);
      var accuracyWords = function (entry) {
        return text(entry.label) + ": " + int(entry.calls) + " calls, " + int(entry.scored) + " scored (" +
          int(entry.hit) + " hit, " + int(entry.miss) + " miss), " + int(entry.flat) + " flat, " +
          int(entry.no_outcome) + " with no outcome; accuracy " +
          (entry.accuracy_pct === null ? "none" : int(entry.accuracy_pct) + "%") + ", Wilson 95% lower bound " +
          (entry.wilson_lower_95_pct === null ? "none" : int(entry.wilson_lower_95_pct) + "%") +
          " against the frozen flat band " + int(entry.flat_band_pct) + "%";
      };
      var btcDirection = obj(phase22.condition_2_btcusd);
      var btcCoverage = obj(btcDirection.coverage);
      var btcAlt = obj(btcDirection.alternative_series);
      phase22Lines.push("The Phase 22 package was read on the intake contract and accepted: " +
        int(intakeChecks.filter(function (check) { return check.pass === true; }).length) + " of " +
        int(intakeChecks.length) + " checks passed; " + int(obj(intake.manifest).files_verified) + " of " +
        int(obj(intake.manifest).files_listed) + " files verified against the manifest with bytes and sha256 " +
        "recomputed; " + int(obj(intake.tapes).lane_sessions_with_tape) + " of " +
        int(obj(intake.tapes).lane_sessions_total) + " lane-session tapes (" + int(obj(intake.tapes).coverage_pct) +
        " %); " + int(obj(obj(intake.outcome_series).primary).sessions_present) + " of " +
        int(obj(obj(intake.outcome_series).primary).sessions_total) + " BTC/USD sessions carry both boundary bars.");
      phase22Lines.push("Condition 2, BTC/USD, " + accuracyWords(btcDirection) + ". The series is " +
        text(btcDirection.instrument) + "; it is a broker crypto CFD labelled as such and never blended with the " +
        "OANDA series filed apart, which reads " + int(btcAlt.scored) + " scored and accuracy " +
        (btcAlt.accuracy_pct === null ? "none" : int(btcAlt.accuracy_pct) + "%") + " on its own " +
        int(obj(btcAlt.coverage).sessions_present) + " sessions. " + int(btcCoverage.sessions_missing) +
        " sessions have no outcome and were not carried forward.");
      arr(l2lResults.sources).forEach(function (entry) {
        var primary = text(entry.role) === "primary";
        ["documented_reclaim_5r", "documented_reclaim_3r"].forEach(function (ruleId) {
          var rule = obj(obj(entry.rules)[ruleId]);
          var pooled = obj(rule.pooled);
          if (!pooled.orders && !pooled.filled) { return; }
          phase22Lines.push((primary ? "Conditions 3 and 4, " : "Second source, not the primary basis: ") +
            text(obj(rule.rule).label) + " on " + text(entry.label) + ", armed " +
            text(obj(l2lResults.arming).mode) + " over the " + int(obj(l2lResults.eligible_sessions).count) +
            " ladder-eligible sessions: " + int(pooled.orders) + " orders, " + int(pooled.filled) + " trades (" +
            int(pooled.target) + " target, " + int(pooled.stop) + " stop, " + int(pooled.open) +
            " open at the session end, " + int(pooled.no_fill) + " never filled); win rate " +
            (pooled.win_rate_pct === null ? "none" : int(pooled.win_rate_pct) + "%") + " over " +
            int(pooled.resolved) + " resolved paths; R " + int(pooled.r_net_total) +
            " gross and net, the spread sitting inside the two sides; max drawdown " +
            int(pooled.max_drawdown_r) + " R (" + int(pooled.max_drawdown_pct) + "% of the curve's peak).");
        });
      });
      phase22Lines.push("The four-condition report over the sealed record is unchanged: it declared BTC/USD " +
        "unscored and conditions 3 and 4 blocked, and this section reports the Phase 22 results beside it rather " +
        "than editing it.");
      phase22Pairs.push(["Four markets", arr(obj(phase22.four_market_direction).markets).map(function (row) {
        return accuracyWords(row);
      }).join("; ")]);
      phase22Pairs.push(["Eligible ladder", int(obj(l2lResults.eligible_sessions).count) + " of " +
        int(obj(l2lResults.eligible_sessions).sessions_in_window) + " sessions (" +
        text(obj(l2lResults.eligible_sessions).first) + " to " + text(obj(l2lResults.eligible_sessions).last) +
        ") from " + text(obj(obj(l2lResults.eligible_sessions).snapshot).file) + " stamped " +
        text(obj(obj(l2lResults.eligible_sessions).snapshot).generated_at_utc) + "; " +
        int(obj(l2lResults.eligible_sessions).excluded_sessions) + " sessions excluded: " +
        text(obj(l2lResults.eligible_sessions).decision)]);
      phase22Pairs.push(["Execution basis", text(phase22Basis.legs) + ". " + text(phase22Basis.long) + ". " +
        text(phase22Basis.short) + ". " + text(phase22Basis.costs) + "."]);
      phase22Pairs.push(["Private tapes", text(intake.private_copy)]);
      sections.push({
        title: "Outcome and execution results over the Phase 22 package (seal " +
          text(obj(phase22.source).seal_id) + ")",
        lines: phase22Lines,
        pairs: phase22Pairs,
        list: arr(phase22.limits).slice()
      });
    }

    if (arr(exe.what_this_proves).length) {
      sections.push({ title: "What this proves", list: arr(exe.what_this_proves).slice() });
    }
    if (arr(exe.not_claimed).length) {
      sections.push({ title: "What is not claimed", list: arr(exe.not_claimed).slice() });
    }
    return sections.filter(function (section) {
      return (section.lines && section.lines.length) || (section.list && section.list.length) ||
        (section.pairs && section.pairs.length) || section.table;
    });
  }


  // --- Build ---------------------------------------------------------------------
  // The identity an artefact must carry is declared by the manifest and nowhere else, so a wrong selection is a
  // mismatch rather than a quietly correct-looking page.
  function expectedFrom(spec) {
    var binding = obj(obj(spec).binding);
    var dataset = obj(binding.dataset);
    var ledgerBinding = obj(binding.ledger);
    var period = obj(obj(spec).expected);
    return {
      asset: text(binding.asset),
      backtest: text(binding.backtest),
      model: {
        id: text(obj(binding.model).id),
        version: text(obj(binding.model).version),
        rulebook: text(obj(binding.model).rulebook)
      },
      factors: binding.factors,
      dataset: { id: text(dataset.seal), version: dataset.version },
      ledger: { id: text(ledgerBinding.seal), version: ledgerBinding.version },
      period: { start: text(period.start), end: text(period.end), sessions: period.sessions }
    };
  }

  function contextFor(loaded, spec, expected, backtest) {
    var ledger = ledgerOf(loaded.ledger);
    var window = obj(ledger.window);
    var fields = obj(adapterOf(loaded).fields);
    return {
      backtest: { id: (backtest && backtest.id) || expected.backtest, requires: spec },
      intended: true,
      sessions: typeof window.sessions === "number" ? window.sessions : Number(expected.period.sessions),
      datasetVersion: obj(ledger.dataset).version,
      owners: obj(obj(spec).owners),
      // No register-level data requirement gates a row here, nothing is judged stale against a clock, and the
      // collection feed is an earlier read: all three are absent by declaration, not by default.
      shared: null,
      staleness: null,
      collection: null,
      engine: {
        connected: 0,
        denominator: typeof fields.vocabulary === "number" ? fields.vocabulary : 0,
        consumed: false,
        refused: null
      },
      loader: null
    };
  }

  function build(loaded, spec, backtest) {
    var artefacts = loaded || {};
    var expected = expectedFrom(spec);
    var identity = identityCheck(expected, artefacts);
    var ctx = contextFor(artefacts, spec, expected, backtest);
    if (identity.state !== "match") {
      return { identity: identity, rows: [], sum: null, ctx: ctx, sentence: null, evidence: [] };
    }
    var rows = rowsFor(artefacts, spec, ctx);
    var layers = layersFor(rows, artefacts);
    var sum = summariseFor(rows, layers, artefacts);
    return {
      identity: identity,
      rows: rows,
      sum: sum,
      ctx: ctx,
      sentence: sum.sentence,
      evidence: evidenceFor(artefacts, spec)
    };
  }

  var api = {
    build: build,
    expectedFrom: expectedFrom,
    receivedIdentity: receivedIdentity,
    identityCheck: identityCheck,
    sourceWordTable: sourceWordTable
  };

  if (root) { root.RequiredInputsIntended = api; }
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);

