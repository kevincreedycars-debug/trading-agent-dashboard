/*
  Required inputs - the evaluation, kept apart from the drawing.

  Nothing in this file touches the DOM, the network or a clock. It takes the artefacts a backtest declares
  and returns plain row objects, so the same function that draws a tick also answers "why is this not
  green" in a test. The browser loads it before backtest-engine-v2.js; the node test loads it with
  require(). It was promoted from previews/required-inputs/preview.model.js, and the one thing it does
  not carry is that preview's demonstration path: a published page has no URL parameter that can force a
  tick, so demo() and forceReady() are deliberately absent here.

  Two states are asked for, and they are deliberately not the same question:

    Source identified   every series the factor declares resolves to one exact provider and series
                        identity in a published artefact, and no competing identity for the same
                        instrument is on record.
    Engine input ready  every declared input is present on every requested session through the engine's
                        own input path, and the engine has recorded a run that selected that dataset
                        version.

  A factor can be identified and still not ready. A factor can have its values collected and still not be
  ready, because 486 values are not a packaged dataset the engine read. Nothing here may be rounded up to
  green: a missing measurement stays missing, and a status artefact that does not describe this period is
  discarded rather than drawn.

  Each row also carries the gatherer's own record of the factor (collectionView().factors), because the two
  columns are two different bottlenecks and the feed is the only artefact that states both for the same
  factor: its access word and sentence say what is missing on the collection side, its engine_input word and
  sentence say what the engine has not loaded, its owner says whose move it is and its next_action says what
  that move is. The row quotes the record rather than paraphrasing it, and it prefers the record's next action
  to the generic "name one provider" sentence the model would otherwise derive: that sentence is true only
  while no candidate exists, and it is stale the moment a decision, an approved proxy or a withheld storage
  right is recorded against the factor.

  A claim of identification is only counted when the artefacts support it. supportFor() below is that test:
  the contract's own record of the series (a provider and an instrument, an H1 input), at least one of the
  book fields or H1 inputs the status says it measures, and the published identity map as a further tie. A
  claim that fails the test is reported as unsupported, its row is reported as not identified, and the map's
  sentence is quoted as the defect it is - never repeated as an identity. Identification must survive the
  status being thrown away, so a stale status cannot create or destroy one.

  The question is asked of every input a factor's own requirement declares, not only of the series the contract
  happens to list. Two factors declared an input the contract does not carry and no artefact named - F18's 3M
  bill leg and F20's five-year real yield - and the collection feed publishes such a gap on the factor's own row.
  A factor carrying one is reported as not identified even when every leg it does carry resolves cleanly, because
  "every declared input resolves to one identity" is false for it, and saying otherwise would be the page
  asserting an identity the register says is open. On 2026-12-09 F20's leg was resolved to the Treasury's 5-year
  real constant maturity; the feed publishes that identity on the row, so only F18 still carries a gap - and the
  readiness blocker that survives F20's identity stays a separate statement, not a second identity question.

  Coverage is drawn in three separate layers, because the artefacts count three different things:

    values measured     sessions the panel's own status carries a value for (historical, per series);
    packaged            sessions the gatherer actually stored inside a dataset version;
    engine-ready        declared inputs the engine's own input path has connected and consumed.

  486 of 521 values is the first layer only. It is not packaging, and it is not readiness.

  Two joins are kept apart as well, because one is not the other:

    the engine's loader  the real input path (prepareInputs) reading stored packages, which can succeed while
                         no morning is ready. Its proof is dated by the artefact that recorded it and is shown as Verified on that
                         date; it expires on a dataset, package or engine identity change, never on a calendar day;
    the engine's run     a recorded run of the selected model that selected that dataset version. Only that
                         makes an input engine-ready.

  The selected backtest decides which requirement artefact and which evidence are read. A book is drawn from
  its own factor list, a model that declares inputs is drawn from its own input contract, a model with a
  requirements register is drawn from that register's own chains, and a model with no registered requirements
  draws no rows at all rather than borrowing another model's list. Nothing here reads a clock.
*/
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) { module.exports = api; }
  if (root) { root.RIModel = api; }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Ordering for "the worst thing said about any one of this factor's series". Excluded is not a defect.
  var RANK = { excluded: 0, named: 1, named_licensed: 2, named_unmeasured: 2, contested: 3, not_named: 4, unknown: 5 };

  var VERDICT_WORDS = {
    named: "one identity",
    named_licensed: "named, licensed",
    named_unmeasured: "named, unmeasured",
    contested: "two instruments",
    not_named: "no series declared",
    excluded: "excluded from the book",
    unknown: "not in the identity record"
  };

  var STATUS_WORDS = {
    ready: "ready",
    partial: "identified, not ready",
    blocked: "not identified",
    excluded: "excluded"
  };

  function worst(a, b) {
    var ra = RANK.hasOwnProperty(a) ? RANK[a] : 6;
    var rb = RANK.hasOwnProperty(b) ? RANK[b] : 6;
    return ra >= rb ? a : b;
  }

  function number(factor, chain) {
    var label = chain && chain.label ? String(chain.label) : "";
    var match = /^F(\d{1,2})$/.exec(label);
    return match ? parseInt(match[1], 10) : null;
  }

  function sortKey(row) {
    return row.number === null ? 100 : row.number;
  }

  // The identity map is a hand-written file, so it is read as a claim to be tested, never as evidence. -----
  function mapEntryFor(seriesId, ctx) {
    var map = ctx.identityMap;
    if (!map || !map.length) { return null; }
    var found = null;
    map.forEach(function (entry) {
      if (found) { return; }
      if (entry && entry.contract_series_in_this_repository === seriesId) { found = entry; }
    });
    return found;
  }

  // Can the artefacts tie this claimed identity to the declared series? A claim that cannot be tied is not
  // an identity, whatever the map says: it is a sentence in a hand-written file. The status corroborates and
  // can contradict, but it is never the foundation: an identity that only exists while the status is fresh
  // is a status claim, not an identification.
  function supportFor(published, seriesId, ctx) {
    var declared = (ctx.seriesById && ctx.seriesById[seriesId]) || null;
    var claimed = !!(published && published.identified === true);
    var verdict = published && published.verdict ? published.verdict : "unknown";

    function state(name, why, ties, corroboration) {
      return {
        state: name,
        claimed: claimed,
        verdict: verdict,
        ties: ties || [],
        corroboration: corroboration || [],
        why: why
      };
    }

    if (!declared) {
      return state("unclaimed", "The contract declares no series with the id " + seriesId +
        ", so nothing in this checkout can carry an identity for it.");
    }
    if (!claimed) {
      return state("unclaimed", "The identity record does not claim this series is identified, so there is no claim to test (verdict: " +
        verdict + ").");
    }

    var fields = (declared.fields || []).slice();
    ((ctx.bookFieldsBySeries && ctx.bookFieldsBySeries[seriesId]) || []).forEach(function (id) {
      if (fields.indexOf(id) === -1) { fields.push(id); }
    });
    var slot = (ctx.slotsBySeries && ctx.slotsBySeries[seriesId]) || null;
    var mapEntry = mapEntryFor(seriesId, ctx);
    var coverage = (published && published.coverageKey && ctx.coverageByKey)
      ? (ctx.coverageByKey[published.coverageKey] || null)
      : null;

    var ties = [];
    var corroboration = [];
    var source = String(declared.source || "").trim();
    if (source && declared.instrument && !/^(none|derived|cached|absent|unknown)\b/i.test(source)) {
      ties.push("the contract, which names " + source + " / " + declared.instrument);
    }
    // The nine-input table belongs to the H1 hypothesis, not to the selected book. It may corroborate that a
    // series is the one a source measures, but it cannot be the identity this book's row stands on: a slot
    // alone would let another model's input contract identify a requirement it does not own.
    if (slot) {
      corroboration.push("the H1 input " + slot.key + " (" + (slot.source || "no provider named") + " / " +
        (slot.instrument || "no instrument named") + "), which is another model's input contract and corroborates " +
        "at most");
    }
    if (mapEntry) {
      ties.push("the published identity map, which names " + seriesId + " as the contract series of " +
        (mapEntry.gatherer_series || mapEntry.gatherer_component));
    }

    if (coverage) {
      var keys = coverage.input_keys || [];
      var overlap = keys.filter(function (key) {
        return fields.indexOf(key) !== -1 || (slot && slot.key === key);
      });
      if (keys.length && !overlap.length) {
        return state("unsupported", "The status ties " + published.coverageKey + " to " + keys.join(", ") +
          ", and the contract declares none of those for " + seriesId + " (it declares " +
          (fields.length ? fields.join(", ") : "no book field") + " and " +
          (slot ? "the H1 input " + slot.key : "no H1 input") +
          "), so the status is measuring another instrument.", ties, corroboration);
      }
      corroboration.push("the status coverage row for " + published.coverageKey +
        (overlap.length ? ", which measures " + overlap.join(", ") : ""));
    }

    if (!ties.length) {
      return state("unsupported", "Nothing in this book's own contract ties an identity to " + seriesId +
        ": it names no provider, no book field and no identity-map entry, so the map's claim stands alone" +
        (slot ? ". The H1 input " + slot.key + " names a source, but that contract belongs to another model and " +
          "cannot identify this book's series" : "") + ".",
        ties, corroboration);
    }
    return state("supported", "Tied by " + ties.join(" and ") +
      (corroboration.length ? "; corroborated by " + corroboration.join(" and ") : "") + ".", ties, corroboration);
  }

  // One declared series, with the contract's own words beside the published identity. ------------------
  function legFor(seriesId, ctx) {
    var declared = (ctx.seriesById && ctx.seriesById[seriesId]) || null;
    var published = (ctx.verdicts && ctx.verdicts[seriesId]) || null;
    var measured = (published && published.statusId && ctx.missingById && ctx.missingById[published.statusId]) || null;
    var packaged = (published && published.coverageKey && ctx.coverageByKey && ctx.coverageByKey[published.coverageKey]) || null;
    var stored = (ctx.collectionView && ctx.collectionView.bySeries && ctx.collectionView.bySeries[seriesId]) || null;
    var verdict = published && published.verdict ? published.verdict : "unknown";
    var support = supportFor(published, seriesId, ctx);
    return {
      id: seriesId,
      declared: declared,
      provider: declared ? declared.source || null : null,
      instrument: declared ? declared.instrument || null : null,
      frequency: declared ? declared.frequency || null : null,
      contractEvidence: declared ? declared.evidence || null : null,
      contractBlockedCode: declared ? declared.blocked_code || null : null,
      contractH1Input: declared ? declared.h1_input || null : null,
      published: published ? published.identity || null : null,
      verdict: verdict,
      verdictWord: VERDICT_WORDS[verdict] || verdict,
      claimIdentified: !!(published && published.identified === true),
      identified: !!(published && published.identified === true) && support.state === "supported",
      support: support,
      basis: published ? published.basis || "" : "No published identity for this series is recorded in the identity record.",
      // Values on the requested trading days, as the gatherer's own status measures them.
      sessions: measured && typeof measured.sessions === "number" ? measured.sessions : null,
      access: measured ? measured.access || null : null,
      collection: measured ? measured.collection || null : null,
      reason: measured ? measured.reason || null : null,
      // Sessions actually packaged into a dataset version: the engine's question, not the market's. The sealed
      // storage position comes from the collection feed when the feed names this series; the status's own
      // coverage is carried beside it as the earlier read, never merged into it.
      packagedSessions: stored ? stored.sessions : (packaged && typeof packaged.sessions === "number" ? packaged.sessions : null),
      packagedStatus: packaged ? packaged.status || null : null,
      packagedSource: stored ? "collection_feed" : (packaged ? "status_coverage" : null),
      packagedVersion: stored
        ? stored.datasetVersion
        : (packaged && typeof packaged.sessions === "number" ? ctx.datasetVersion : null),
      packagedWords: stored ? stored.words : null,
      packagedEarlier: stored && packaged && typeof packaged.sessions === "number" && packaged.sessions !== stored.sessions
        ? { sessions: packaged.sessions, version: ctx.datasetVersion }
        : null,
      blocker: null
    };
  }

  function blockerFor(leg, blockers) {
    var found = null;
    (blockers || []).forEach(function (line) {
      if (found || !leg) { return; }
      if (line.indexOf(leg.id) !== -1) { found = line; return; }
      var published = leg.published ? leg.published.split(",")[0].trim() : "";
      if (published && line.indexOf(published) !== -1) { found = line; }
    });
    return found;
  }

  // The one sentence a row uses to say why it is not green. Evidence first, never a generic refusal. --
  function reasonFor(row) {
    var total = row.sessions;
    var noun = row.kind === "chain" ? "requirement" : row.kind === "input" ? "input" : "factor";
    if (!row.included) {
      return "The book excludes this factor: the contract records state \"" + (row.state || "excluded") +
        "\" and no declared inputs, so this book asks nothing for it.";
    }
    if (row.engineReady) {
      return "Every declared input is packaged on all " + total + " requested trading days and the engine recorded a run that selected this dataset version.";
    }
    if (!row.identified) {
      // A gap is quoted in its own words first: the row's legs may all resolve, so a sentence about legs would
      // name the wrong missing thing.
      if (row.identityGap) {
        return row.identityGap.words;
      }
      if (!row.legs.length) {
        return row.note && row.note.basis ? row.note.basis : "The " + noun + " declares no series, so there is no source to identify.";
      }
      var bad = row.legs.filter(function (leg) {
        return leg.claimIdentified && leg.support && leg.support.state !== "supported";
      })[0];
      if (bad) {
        return "The identity record claims " + bad.id + " is identified, and no artefact supports that claim: " + bad.support.why +
          " A factor counts as identified only when every series it declares resolves to one exact identity in a published artefact, so this row is reported as not identified.";
      }
      var unnamed = row.legs.filter(function (leg) { return !leg.identified; });
      return (unnamed.length ? unnamed[0] : row.legs[0]).basis || "";
    }
    if (row.measuredSessions === null) {
      return "The source is identified, but no published status measures this series against the " + total + " requested trading days.";
    }
    if (!row.complete) {
      var short = row.legs.filter(function (leg) { return typeof leg.sessions === "number" && leg.sessions < total; });
      var leg = short.length ? short[0] : row.legs[0];
      if (typeof leg.sessions !== "number") {
        return "The source is identified, but at least one declared series has no day count against the " + total + " requested trading days.";
      }
      var packed = typeof row.packagedSessions === "number" ? row.packagedSessions : 0;
      var text = "Source identified, but " + leg.sessions + " of " + total + " requested trading days carry a value (" +
        (total - leg.sessions) + " have no evidence)";
      if (packed === 0) {
        text += ", and none of those values are packaged: a value is not a package the engine can read.";
      } else if (packed > leg.sessions) {
        // A sealed dataset can store a package on more sessions than this status measures a value on. The two
        // counts answer different questions, so each is stated with its own denominator rather than subtracted.
        text += ". The stored position answers a different question: " + packed + " of " + total +
          " requested trading days carry a stored package in dataset v" + row.packagedVersion +
          ", and a stored package is not a ready morning.";
      } else {
        text += ", and only " + packed + " of them are packaged inside a dataset version (" + (leg.sessions - packed) + " are not).";
      }
      if (leg.blocker && !leg.sessions) { text += " The status lists the blocker itself: \"" + leg.blocker + "\"."; }
      return text;
    }
    if (!row.engine.packaged) {
      return "Every requested trading day carries a value, but no dataset version packages this series, so the engine's input path has never held it.";
    }
    if (!row.engine.connected || !row.engine.consumed) {
      return "The series is packaged, but the engine has recorded no run of this model that selected this dataset version.";
    }
    return "The inputs are present, and only the engine's own connection to this dataset version is unrecorded.";
  }

  // --- The collection feed's storage position ---------------------------------
  // The feed is the gatherer's own record of the sealed dataset. The published status still binds dataset
  // version 3, so the page reads the current storage position from the feed and labels the status's own count
  // as the earlier read. Neither number is added to the other, and no row turns green from either.
  function collectionView(feed, sessions, identityMap) {
    if (!feed || !feed.dataset || !feed.dataset.current) { return null; }
    var current = feed.dataset.current;
    var history = (feed.dataset.history || []).filter(function (entry) {
      return entry && entry.version !== undefined && entry.version !== null;
    });
    // Gatherer series key -> the contract series it is packaged for, read from the published identity map.
    var contractByGatherer = {};
    (identityMap || []).forEach(function (entry) {
      if (!entry || !entry.contract_series_in_this_repository) { return; }
      if (entry.gatherer_component) { contractByGatherer[entry.gatherer_component] = entry.contract_series_in_this_repository; }
      if (entry.gatherer_series && /DGS2/i.test(String(entry.gatherer_series))) {
        contractByGatherer.DGS2 = entry.contract_series_in_this_repository;
      }
    });
    // Declared inputs that no artefact resolves to one identity, keyed by the factor's own number.
    var identityGaps = {};
    (feed.factors || []).forEach(function (row) {
      if (row && row.identity_gap && row.code) { identityGaps[row.code] = row.identity_gap; }
    });
    // Every factor's own record, keyed by the factor's number: the access state and its sentence, the engine
    // input's state and its sentence, the owners the feed names and the one action it records next. The panel
    // quotes this rather than re-describing it, so the Source and Engine input columns can say which of the two
    // sides is holding the factor back, and the row can say whose move it is. Only the fields the panel prints
    // are carried, so a feed that grows a field cannot quietly become page copy.
    var byCode = {};
    (feed.factors || []).forEach(function (row) {
      if (!row || !row.code) { return; }
      byCode[row.code] = {
        code: row.code,
        access: row.access
          ? { state: row.access.state || "", word: row.access.word || "", words: row.access.words || "" }
          : null,
        engine_input: row.engine_input
          ? {
            state: row.engine_input.state || "",
            word: row.engine_input.word || "",
            words: row.engine_input.words || ""
          }
          : null,
        owner: (row.owner || []).slice(),
        next_action: row.next_action || "",
        decision: row.decision ? { status: row.decision.status || "" } : null
      };
    });
    var bySeries = {};
    (feed.factors || []).forEach(function (row) {
      var col = row && row.collection;
      if (!col || typeof col.packaged_sessions !== "number" || !col.series) { return; }
      var seriesId = contractByGatherer[col.series] || null;
      if (!seriesId) { return; }
      bySeries[seriesId] = {
        sessions: col.packaged_sessions,
        requested: col.requested_sessions,
        datasetVersion: col.dataset_version,
        words: col.words || null
      };
    });
    return {
      current: current,
      history: history,
      requested: sessions,
      bySeries: bySeries,
      // Declared inputs a factor's own requirement names and no artefact identifies, keyed by the factor's number.
      // They are carried beside the storage position because both come from the same feed, and both say what the
      // artefacts record rather than what the page would prefer to print.
      identityGaps: identityGaps,
      // The feed's whole record of each factor, keyed by its number (F1, F2 ...). A row quotes it; no row invents
      // a state the feed does not carry.
      factors: byCode,
      vocabulary: feed.vocabulary || null,
      reconciliation: feed.reconciliation || null
    };
  }

  // One factor row: what it declares, what the artefacts can identify, and which of the two states it meets.
  function evaluateFactor(factor, ctx) {
    var chain = (ctx.chains && ctx.chains[factor.id]) || null;
    var note = (ctx.factorNotes && ctx.factorNotes[factor.id]) || null;
    var included = !(factor.state === "excluded" || (note && note.verdict === "excluded"));

    var legs = (factor.series || []).map(function (id) { return legFor(id, ctx); });
    legs.forEach(function (leg) { leg.blocker = blockerFor(leg, ctx.blockers); });

    var verdict = note && note.verdict ? note.verdict : "not_named";
    if (!note && legs.length) {
      verdict = legs.map(function (leg) { return leg.verdict; }).reduce(worst, "excluded");
    }
    var identified = note ? note.identified === true : (legs.length > 0 && legs.every(function (leg) { return leg.identified; }));

    // A declared input this factor's own requirement names, that no artefact resolves to one identity. The
    // contract lists only the legs it carries, so without this the row would read as identified from the legs'
    // shape while the register still leaves an input open. The feed publishes which factors those are, and the
    // row takes its word from that record: one open input is enough to fail "every declared input resolves".
    var identityGap = (ctx.collectionView && ctx.collectionView.identityGaps &&
      chain && chain.label && ctx.collectionView.identityGaps[chain.label]) || null;
    if (identityGap) { identified = false; }

    // The gatherer's own record of this factor, when the feed carries one: the access word and sentence, the
    // engine input word and sentence, the owners it names and the action it records next. Read by the factor's
    // number, so a feed for another requirement set matches nothing and no row inherits its state.
    var recorded = (ctx.collectionView && ctx.collectionView.factors &&
      chain && chain.label && ctx.collectionView.factors[chain.label]) || null;

    var counts = legs.map(function (leg) { return leg.sessions; }).filter(function (n) { return typeof n === "number"; });
    var measuredSessions = counts.length ? Math.min.apply(null, counts) : null;
    var packages = legs.map(function (leg) { return leg.packagedSessions; }).filter(function (n) { return typeof n === "number"; });
    var packagedSessions = packages.length ? Math.min.apply(null, packages) : null;
    var versions = legs.map(function (leg) { return leg.packagedVersion; })
      .filter(function (v) { return v !== null && v !== undefined; });
    var packagedVersion = versions.length ? versions[0] : null;

    var complete = included && identified && legs.length > 0 && legs.every(function (leg) { return leg.sessions === ctx.sessions; });

    var requirements = (ctx.requirementsByChain && ctx.requirementsByChain[factor.id]) || [];
    var requirementStatuses = [];
    requirements.forEach(function (req) {
      if (req.status && requirementStatuses.indexOf(req.status) === -1) { requirementStatuses.push(req.status); }
    });
    var bookExcludes = !included;

    // A claimed identity the contract cannot tie to its series is not an identification, and it is not
    // unresolved either: the factor asks for exactly what it always asked for, and nobody has identified a
    // source. It is reported as not identified, with the map's claim quoted as the defect it is.
    var unsupported = legs.filter(function (leg) {
      return leg.claimIdentified && leg.support && leg.support.state !== "supported";
    });

    var engine = {
      packaged: typeof packagedSessions === "number" && packagedSessions > 0,
      connected: ctx.engine.connected === ctx.engine.denominator && ctx.engine.denominator > 0,
      consumed: ctx.engine.consumed === true,
      connectedCount: ctx.engine.connected,
      denominator: ctx.engine.denominator
    };
    var engineReady = included && identified && complete && engine.packaged && engine.connected && engine.consumed;
    var status = !included ? "excluded" : engineReady ? "ready" : (identified ? "partial" : "blocked");

    var ownerKey = "none";
    if (included && !engineReady) {
      if (!identified) { ownerKey = "model"; }
      else if (!complete || !engine.packaged) { ownerKey = "gatherer"; }
      else { ownerKey = "controller"; }
    }
    var owner = (ctx.owners && ctx.owners[ownerKey]) || { label: ownerKey, rule: "" };

    var exclusion = {
      bookExcludes: bookExcludes,
      // The contract's own record of the exclusion, quoted field by field rather than paraphrased.
      recorded: {
        state: factor.state || "",
        role: factor.role || "",
        reachability: factor.reachability || "",
        becomesUsable: factor.becomes_usable || "",
        recordedWords: factor.state
          ? "state \"" + (factor.state || "") + "\", role \"" + (factor.role || "") + "\", reachability \"" +
            (factor.reachability || "") + "\", and it becomes usable \"" + (factor.becomes_usable || "") + "\". "
          : ""
      }
    };

    var unresolved = (factor.unresolved || []).map(function (id) { return ctx.unresolvedById[id]; }).filter(Boolean);
    var bookInputs = (factor.book_inputs || []).map(function (id) { return ctx.fieldById[id]; }).filter(Boolean);

    var row = {
      factorId: factor.id,
      kind: factor.kind || "factor",
      number: number(factor, chain),
      numberLabel: chain && chain.label ? chain.label : "",
      chainName: chain && chain.name ? chain.name : "",
      shared: !!(chain && chain.independent_series === false),
      name: factor.name || factor.id,
      role: factor.role || "",
      state: factor.state || "",
      included: included,
      excluded: !included,
      note: note,
      verdict: verdict,
      verdictWord: VERDICT_WORDS[verdict] || verdict,
      identified: identified,
      legs: legs,
      // The declared input with no identity on record, or null. Kept on the row so the panel, the reason and the
      // next action all quote one record instead of each re-deriving it.
      identityGap: identityGap,
      // The feed's own record of this factor, or null. The Source column, the Engine input column and the row's
      // bottleneck block read it; the reason and the next action prefer its next action to a derived one.
      recorded: recorded,
      measuredSessions: measuredSessions,
      packagedSessions: packagedSessions,
      packagedVersion: packagedVersion,
      sessions: ctx.sessions,
      complete: complete,
      engine: engine,
      engineReady: engineReady,
      status: status,
      statusWord: STATUS_WORDS[status] || status,
      ownerKey: ownerKey,
      owner: owner,
      requirements: requirements,
      requirementIds: requirements.map(function (req) { return req.id; }),
      requirementStatuses: requirementStatuses,
      exclusion: exclusion,
      unsupportedLegs: unsupported.map(function (leg) { return leg.id; }),
      unresolved: unresolved,
      bookInputs: bookInputs,
      declared: {
        reachability: factor.reachability || "",
        becomesUsable: factor.becomes_usable || "",
        expires: factor.expires || "",
        sourceNote: factor.source_note || ""
      }
    };
    row.reason = reasonFor(row);
    row.nextAction = nextActionFor(row);
    return row;
  }


  // The identity map is one artefact among several, and here it covers one series. Both facts are reported:
  // a series without a map entry is not unidentified when the contract names its provider and instrument,
  // and a map entry that names no declared series is a defect in the map rather than an identification. ----
  function identityReport(rows, ctx) {
    var seen = {};
    var legs = [];
    (rows || []).forEach(function (row) {
      (row.legs || []).forEach(function (leg) {
        if (seen[leg.id]) { return; }
        seen[leg.id] = true;
        legs.push(leg);
      });
    });

    // The state is the one the row was drawn from, not a second opinion: the same supportFor() result that
    // decided the tick decides the arithmetic here, so the two can never disagree.
    var entries = legs.map(function (leg) {
      var series = (ctx.seriesById && ctx.seriesById[leg.id]) || null;
      var entry = mapEntryFor(leg.id, ctx);
      return {
        series: leg.id,
        provider: series ? (series.source || "") : "",
        instrument: series ? (series.instrument || "") : "",
        mapped: !!entry,
        gatherer: entry ? (entry.gatherer_series || entry.gatherer_component || "") : "",
        claimed: !!(leg.support && leg.support.claimed),
        state: (leg.support && leg.support.state) || "unclaimed",
        why: (leg.support && leg.support.why) || ""
      };
    });

    var map = ctx.identityMap || [];
    var orphans = [];
    map.forEach(function (entry) {
      var id = entry && entry.contract_series_in_this_repository;
      if (!id || !(ctx.seriesById && ctx.seriesById[id])) {
        orphans.push({
          contractSeries: (entry && entry.contract_series_in_this_repository) || "",
          gatherer: (entry && (entry.gatherer_series || entry.gatherer_component)) || ""
        });
      }
    });

    var counts = {
      declared: entries.length,
      mapped: 0,
      unmapped: 0,
      claimed: 0,
      supported: 0,
      unsupported: 0,
      unclaimed: 0,
      mapEntries: map.length,
      orphans: orphans.length
    };
    entries.forEach(function (entry) {
      if (entry.mapped) { counts.mapped += 1; } else { counts.unmapped += 1; }
      if (entry.claimed) { counts.claimed += 1; }
      counts[entry.state] = (counts[entry.state] || 0) + 1;
    });

    return { entries: entries, orphans: orphans, counts: counts };
  }

  // The join every caller needs: the selected backtest's artefacts in, lookup tables out. Kept here so the
  // page and the check run the same code rather than two paraphrases of it. -------------------------------
  // --- Who the page is drawing, before it draws anything -------------------------------------------------
  // The selection's identity is declared once, by the manifest that chose it, and then checked against every
  // artefact that states one. A register, a status or a run that names another model is another backtest's
  // evidence: an absent or incompatible binding draws no row and no tick, and is never filled in with a
  // default model, another model's requirement list or another model's results.
  function stated(value) {
    return value !== undefined && value !== null && String(value).trim() !== "";
  }

  function text(value) {
    return stated(value) ? String(value).trim() : "";
  }

  // The run the status records, read by the fields that name who ran and what it selected.
  function runIdentity(engine) {
    var source = engine || {};
    var rules = source.rules_applied || {};
    var controller = source.controller_run || {};
    var model = controller.model || {};
    var selected = controller.selected_model || {};
    var versions = [];
    if (Object.prototype.toString.call(controller.dataset_versions) === "[object Array]") {
      versions = controller.dataset_versions.slice();
    } else if (stated(controller.dataset_version)) {
      versions = [controller.dataset_version];
    }
    return {
      modelKey: text(rules.key) || text(model.key),
      modelVersion: text(model.version),
      selectedKey: text(selected.key),
      ownsRule: rules.owns_the_eligibility_rule === true,
      development: controller.development_run === true,
      datasetVersions: versions,
      statement: text(rules.statement)
    };
  }

  // A run counts only when it names the selected model, is not a development run, and selected the dataset
  // version the selection declares. Anything else is quoted and refused here, so a legacy book's run or an H1
  // run can never make one of this model's rows ready.
  function runVerdict(run, expected) {
    var wanted = expected && expected.model && stated(expected.model.id) ? text(expected.model.id) : "";
    if (!wanted) {
      return { ok: false, why: "the selection declares no executable model, so no run can be attributed to it" };
    }
    var names = [run.modelKey, run.selectedKey].filter(Boolean);
    if (names.indexOf(wanted) === -1) {
      return {
        ok: false,
        why: "the recorded run names " + (names.length ? names.join(" and ") : "no model") + ", not " + wanted
      };
    }
    if (run.development) {
      return { ok: false, why: "the recorded run is a development run, and a development run is not a run of " + wanted };
    }
    var version = expected && expected.dataset && stated(expected.dataset.version)
      ? text(expected.dataset.version) : "";
    if (version && run.datasetVersions.length &&
      run.datasetVersions.map(String).indexOf(version) === -1) {
      return {
        ok: false,
        why: "the recorded run selected dataset version " + run.datasetVersions.join(", ") + ", not version " + version
      };
    }
    return { ok: true, why: "" };
  }

  function countOf(value) {
    if (Object.prototype.toString.call(value) === "[object Array]") { return value.length; }
    return typeof value === "number" ? value : null;
  }

  // What the artefacts themselves state. Absent fields stay empty strings rather than being defaulted.
  function receivedIdentity(artefacts) {
    var status = (artefacts && artefacts.status) || {};
    var identity = status.identity || {};
    var register = (artefacts && (artefacts.register || artefacts.requirements)) || {};
    var assignment = ((artefacts && artefacts.assignment) || {}).assignment || {};
    var spec = identity.research_specification || {};
    var assignmentIdentity = identity.gatherer_assignment || {};
    var model = identity.executable_model || {};
    var dataset = identity.dataset || {};
    var period = status.period || {};
    return {
      candidate: text(spec.id),
      candidateVersion: text(spec.version),
      assignment: text(assignmentIdentity.id) || text(register.assignment_id) || text(assignment.id),
      assignmentVersion: text(assignmentIdentity.version) || text(register.assignment_version) || text(assignment.version),
      registerAssignment: text(register.assignment_id),
      registerVersion: text(register.assignment_version),
      model: text(model.id),
      modelVersion: text(model.version),
      dataset: text(dataset.id),
      datasetVersion: text(dataset.version),
      chains: countOf(register.chains) !== null ? countOf(register.chains) : countOf(assignment.chains),
      requirements: countOf(register.requirements) !== null
        ? countOf(register.requirements) : countOf(assignment.requirements),
      start: text(period.start) || text(assignment.period && assignment.period.start),
      end: text(period.end) || text(assignment.period && assignment.period.end),
      sessions: stated(period.sessions) ? Number(period.sessions) : null
    };
  }

  // The pairs compared, in the order a reader needs them: who, on what, over which mornings.
  function identityItems(expected) {
    var e = expected || {};
    var model = e.model || {};
    var assignment = e.assignment || {};
    var requirements = e.requirements || {};
    var dataset = e.dataset || {};
    var period = e.period || {};
    return [
      { field: "asset", expected: e.asset, of: "declared" },
      { field: "backtest", expected: e.backtest, of: "declared" },
      { field: "research specification", expected: e.candidate, of: "candidate" },
      { field: "research specification version", expected: e.candidate_version, of: "candidateVersion" },
      { field: "assignment", expected: assignment.id, of: "assignment" },
      { field: "register assignment", expected: assignment.id, of: "registerAssignment" },
      { field: "assignment version", expected: assignment.version, of: "assignmentVersion" },
      { field: "register version", expected: requirements.version, of: "registerVersion" },
      { field: "model", expected: model.id, of: "model" },
      { field: "model version", expected: model.version, of: "modelVersion" },
      { field: "dataset", expected: dataset.id, of: "dataset" },
      { field: "dataset version", expected: dataset.version, of: "datasetVersion" },
      { field: "chains", expected: requirements.chains, of: "chains" },
      { field: "requirements", expected: requirements.requirements, of: "requirements" },
      { field: "period start", expected: period.start, of: "start" },
      { field: "period end", expected: period.end, of: "end" },
      { field: "sessions", expected: period.sessions, of: "sessions" }
    ];
  }

  function identityCheck(expected, artefacts) {
    var got = receivedIdentity(artefacts || {});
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
      statement = "The artefacts name the selected backtest: " + got.candidate + " / " + got.model + " / " +
        got.assignment + " " + got.assignmentVersion + " / " + got.dataset + " v" + got.datasetVersion +
        ", " + got.sessions + " trading days and " + got.chains + " requirement chains.";
    } else if (state === "absent") {
      statement = "The manifest declares no " + undeclared.map(function (item) { return item.field; }).join(", ") +
        " for this selection, so no row and no tick is drawn from any artefact: an identity that is not stated is " +
        "never filled in with another model's.";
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

  function context(artefacts, expected) {
    var view = artefacts.view || artefacts.preview || {};
    var backtest = artefacts.backtest || {};
    var contract = artefacts.contract || {};
    var status = artefacts.status || {};
    var register = artefacts.register || {};

    var chains = {};
    ((register.chains) || []).forEach(function (chain) {
      chains[chain.id] = chain;
      (chain.shared_with || []).forEach(function (id) { if (!chains[id]) { chains[id] = chain; } });
    });

    var requirementsByChain = {};
    ((register.requirements) || []).forEach(function (req) {
      (req.chains || []).forEach(function (id) {
        requirementsByChain[id] = requirementsByChain[id] || [];
        requirementsByChain[id].push(req);
      });
    });

    var seriesById = {};
    (contract.series || []).forEach(function (series) { seriesById[series.id] = series; });

    var fieldById = {};
    (contract.book_fields || []).forEach(function (field) { fieldById[field.id] = field; });

    // The reverse of the contract's own tables: which declared fields and which H1 input belong to a series.
    var bookFieldsBySeries = {};
    (contract.book_fields || []).forEach(function (field) {
      if (!field.series) { return; }
      bookFieldsBySeries[field.series] = bookFieldsBySeries[field.series] || [];
      bookFieldsBySeries[field.series].push(field.id);
    });
    var slotsBySeries = {};
    (contract.h1_inputs || []).forEach(function (input) {
      var ids = Object.prototype.toString.call(input.series) === "[object Array]" ? input.series : (input.series ? [input.series] : []);
      ids.forEach(function (id) { if (id) { slotsBySeries[id] = input; } });
    });

    var unresolvedById = {};
    (contract.unresolved || []).forEach(function (item) { unresolvedById[item.id] = item; });

    var stale = staleness(status, expected);
    var missingById = {};
    var coverageByKey = {};
    var coverageRows = [];
    var engine = { connected: 0, denominator: 0, consumed: false };
    var sessions = expected.sessions;
    var have = {};
    var need = null;
    var zeroCollection = null;

    if (!stale.stale) {
      (((status.progress || {}).missing || {}).series || []).forEach(function (item) { missingById[item.id] = item; });
      coverageRows = (status.coverage && status.coverage.series) || [];
      coverageRows.forEach(function (item) {
        coverageByKey[item.provider + "|" + item.series] = item;
      });
      engine = status.progress.engine;
      sessions = status.period.sessions;
      have = status.progress.have || {};
      need = status.progress.need || null;
      zeroCollection = (status.progress.verdicts || {}).zero_collection || null;
    }

    // A published run is this model's connection only when it names this model and this dataset version. A run
    // of the legacy book or of H1 is quoted and refused rather than counted, so no other model's run can turn
    // one of these rows green.
    engine = engine || { connected: 0, denominator: 0, consumed: false };
    engine.run = runIdentity(engine);
    engine.claimed = engine.consumed === true;
    if (engine.claimed) {
      var verdict = runVerdict(engine.run, expected);
      if (!verdict.ok) {
        engine.refused = { why: verdict.why, run: engine.run };
        engine.consumed = false;
      }
    }

    var owners = {};
    Object.keys(view.owners || {}).forEach(function (key) {
      owners[key] = { key: key, label: view.owners[key].label, rule: view.owners[key].rule };
    });

    // The verdict map and the notes are named by the backtest, never held globally: a selection that does not
    // name one reads none, so no identity can be carried from one selection into another.
    var verdicts = (typeof backtest.verdicts === "string" && view[backtest.verdicts]) || {};
    var factorNotes = (typeof backtest.notes === "string" && view[backtest.notes]) || {};

    var built = {
      verdicts: verdicts,
      factorNotes: factorNotes,
      owners: owners,
      chains: chains,
      requirementsByChain: requirementsByChain,
      seriesById: seriesById,
      fieldById: fieldById,
      bookFieldsBySeries: bookFieldsBySeries,
      slotsBySeries: slotsBySeries,
      contract: contract,
      identityMap: (artefacts.assignment && artefacts.assignment.input_identities) || null,
      unresolvedById: unresolvedById,
      missingById: missingById,
      coverageByKey: coverageByKey,
      coverageRows: coverageRows,
      coverage: (status && status.coverage) || null,
      blockers: (status.progress && status.progress.ready_blockers) || [],
      sessions: sessions,
      engine: engine,
      have: have,
      need: need,
      zeroCollection: zeroCollection,
      datasetVersion: have.sessions_dataset_version,
      publishedAt: status.published_at || null,
      asOf: (status.progress && status.progress.as_of) || null,
      staleness: stale,
      requires: backtest.requires || { state: "not_registered" },
      backtest: backtest,
      inputPath: artefacts.inputPath || null,
      // The collection feed is drawn beside the rows, never inside them: storage, export and engine
      // consumption are its own three stages, and a stage never turns a row green. Its sealed storage position
      // is read separately, because the published status still binds the earlier dataset version.
      collection: artefacts.collection || null,
      collectionView: collectionView(
        artefacts.collection,
        sessions,
        (artefacts.assignment && artefacts.assignment.input_identities) || null
      )
    };
    built.shared = sharedReport(register, built.requires);
    built.loader = loaderEvidence(artefacts, expected);
    return built;
  }

  // The register draws twenty-five rows because twenty-five requirements are tied to a chain. The rest carry no
  // chain id, and they are neither rows nor dropped: each one is read against the rows its own subject governs,
  // so an open data requirement reaches readiness through those rows, while a model-definition or scoring
  // requirement is reported on the card that owns it and on no row here. ------------------------------
  function sharedReport(register, requires) {
    var spec = (requires && requires.shared) || {};
    var homeByCategory = spec.homeByCategory || {};
    var homeById = spec.homeById || {};
    var homeLabels = spec.homes || {};
    var chains = ((register || {}).chains) || [];
    var requirements = ((register || {}).requirements) || [];

    var byChain = {};
    requirements.forEach(function (req) {
      (req.chains || []).forEach(function (id) {
        byChain[id] = byChain[id] || [];
        byChain[id].push(req);
      });
    });

    // A subject-scoped requirement (an event, a calendar) is drawn only against the rows that ask for that
    // subject. Everything else about the data governs any stored value, so it is drawn against every row.
    var subjectRows = {};
    ["event", "calendar"].forEach(function (category) {
      chains.forEach(function (chain) {
        (byChain[chain.id] || []).forEach(function (req) {
          if (req.category === category) { subjectRows[chain.id] = true; }
        });
      });
    });
    var rowIds = chains.map(function (chain) { return chain.id; });

    var items = [];
    var byHome = {};
    function bucketFor(home) {
      if (!byHome[home]) {
        byHome[home] = { home: home, label: homeLabels[home] || home, total: 0, open: 0, fixed: 0, items: [] };
      }
      return byHome[home];
    }
    bucketFor("input");
    bucketFor("model");
    bucketFor("scoring");

    requirements.forEach(function (req) {
      if ((req.chains || []).length) { return; }
      var home = homeById[req.id] || homeByCategory[req.category] || "input";
      var open = !!req.status && req.status !== "FIXED";
      var scoped = req.category === "event" || req.category === "calendar";
      var item = {
        id: req.id,
        category: req.category,
        status: req.status,
        question: req.question || null,
        statement: req.statement || "",
        home: home,
        open: open,
        appliesTo: scoped ? rowIds.filter(function (id) { return subjectRows[id]; }) : rowIds.slice()
      };
      items.push(item);
      var bucket = bucketFor(home);
      bucket.total += 1;
      if (open) { bucket.open += 1; } else { bucket.fixed += 1; }
      bucket.items.push(item);
    });

    function ids(bucket) {
      return bucket.items.map(function (item) { return item.id + " " + item.status; }).join(", ");
    }
    function cardLine(bucket, noun) {
      if (!bucket.total) { return ""; }
      return bucket.total + " " + noun + (bucket.total === 1 ? "" : "s") + " in the register" +
        (bucket.open ? ", " + bucket.open + " outstanding" : ", none outstanding") +
        ": " + ids(bucket) + ".";
    }

    var input = byHome.input;
    var out = {
      label: spec.label || "Shared requirements",
      rule: spec.rule || "",
      items: items,
      byHome: byHome,
      total: items.length,
      open: items.filter(function (item) { return item.open; }).length,
      input: input,
      model: byHome.model,
      scoring: byHome.scoring,
      rows: rowIds.length,
      // The one short line the panel prints. It counts the data requirements only: a model-definition or
      // scoring requirement is never part of this number.
      line: (spec.label || "Shared requirements") + ": " + input.open + " outstanding.",
      modelCardLine: cardLine(byHome.model, "model-definition requirement"),
      scoringCardLine: cardLine(byHome.scoring, "label and evaluation requirement")
    };
    return out;
  }

  // The loader is a connection, not a readiness count, and its proof carries the date the artefact recorded it.
  // Nothing here reads a clock: the proof goes out of date when an identity it tested has moved - the dataset
  // version, the stored packages, the engine - and never because a day has passed. A run of another model's
  // adapter is that model's connection rather than this one's. ----------------------------------------------
  function verificationOf(pathArtefact, status) {
    var out = { state: "unknown", verifiedOn: null, changed: [], finding: null };
    if (!pathArtefact) { return out; }
    out.verifiedOn = pathArtefact.as_of || null;
    if (!out.verifiedOn) { return out; }

    var dataset = pathArtefact.dataset || {};
    var agreement = dataset.status_agreement || null;
    var identity = ((status || {}).identity) || {};
    var progress = ((status || {}).progress) || {};
    var record = progress.engine && progress.engine.controller_run;

    var publishedVersion = identity.dataset && identity.dataset.version !== undefined
      ? Number(identity.dataset.version)
      : null;
    if (publishedVersion !== null && isFinite(publishedVersion) && dataset.selected_version !== publishedVersion) {
      out.changed.push("the published status names dataset version " + publishedVersion +
        " where the loader selected version " + dataset.selected_version);
    }
    if (record && Object.prototype.toString.call(record.dataset_versions) === "[object Array]" &&
      record.dataset_versions.indexOf(dataset.selected_version) === -1) {
      out.changed.push("the recorded run names dataset version " + record.dataset_versions.join(", ") +
        " and the loader selected version " + dataset.selected_version);
    }
    if (agreement && agreement.holds === false) {
      out.changed.push("the published record names a different set of packages for dataset v" + dataset.selected_version +
        ": " + agreement.matched + " of " + agreement.published_packages + " package identities matched," +
        " and " + agreement.unidentified + " are named by no published row");
      out.finding = snapshotFinding(pathArtefact, status, agreement);
    }
    out.state = out.changed.length ? "outdated" : "verified";
    return out;
  }

  // A difference between two artefacts in this checkout is a finding about the evidence, not a verdict on the
  // storage behind it: the published record and the loader's read were taken on different days, and the later
  // one is the read. Nothing here reads a clock; the ordering is taken from the artefacts' own dates. -------
  function snapshotFinding(pathArtefact, status, agreement) {
    var dataset = pathArtefact.dataset || {};
    var read = (dataset.packages || []).map(function (item) { return item.session_date; }).filter(Boolean).sort();
    var published = null;
    (((status || {}).coverage || {}).series || []).forEach(function (item) {
      if (!item.package_ids || !item.package_ids.length) { return; }
      if (!published || item.sessions > published.sessions) { published = item; }
    });
    var first = read.length ? read[0] : null;
    var last = read.length ? read[read.length - 1] : null;
    var sameSessions = !!(published && published.sessions === read.length &&
      published.start === first && published.end === last);
    var recordedAt = agreement.published_recorded_at || null;
    var publishedAt = (status || {}).published_at || null;
    var readAt = pathArtefact.as_of || null;
    var readCount = typeof dataset.package_count === "number" ? dataset.package_count : read.length;
    var hashes = typeof dataset.hashes_reproduced === "number" ? dataset.hashes_reproduced : 0;

    var reading = "the published status" + (publishedAt ? " (" + publishedAt + ")" : "") +
      " names " + agreement.published_packages + " package identities" +
      (published ? " for " + published.provider + " / " + published.series : "") +
      ", and the loader read " + readCount + " packages with different ids" +
      (sameSessions ? " over the same " + read.length + " trading days (" + first + " to " + last + ")" : "") +
      ", reproducing " + hashes + " of " + readCount + " digests. " +
      "The status is the older artefact of the two: recorded " + (recordedAt || "at no recorded date") +
      ", read " + (readAt || "at no recorded instant") + ". " +
      "That ordering difference is a finding about this page's evidence and not a statement that live " +
      "storage is broken: the packages the loader read reproduce the digests they claim, so nothing here shows " +
      "an unresolved stored identity, and this page asks for no collection and no republication.";

    return {
      label: "Finding in this page's evidence snapshot",
      matched: agreement.matched,
      unidentified: agreement.unidentified,
      published: agreement.published_packages,
      read: readCount,
      series: published ? published.provider + " / " + published.series : null,
      sameSessions: sameSessions,
      firstSession: first,
      lastSession: last,
      recordedAt: recordedAt,
      publishedAt: publishedAt,
      readAt: readAt,
      reading: reading
    };
  }

  function loaderEvidence(artefacts, expected) {
    var status = artefacts.status || {};
    var pathArtefact = artefacts.inputPath || null;
    var engine = (status.progress && status.progress.engine) || {};
    var run = engine.controller_run || null;
    var development = engine.development_run || null;
    var loader = (pathArtefact && pathArtefact.loader) || null;
    var dataset = (pathArtefact && pathArtefact.dataset) || null;
    var scope = (pathArtefact && pathArtefact.coverage) || null;
    var verification = verificationOf(pathArtefact, status);
    // "Own" is this model's run by the same rule the rows use: the run names the model the selection declares,
    // it is not a development run, and it selected the declared dataset version. The backtest's page id is not
    // a model id, so it cannot stand in for one.
    var own = !!(run && runVerdict(runIdentity(engine), expected).ok && run.proven === true);

    var out = {
      state: "absent",
      connected: false,
      own: own,
      verification: verification,
      verifiedOn: verification.verifiedOn,
      changed: verification.changed,
      finding: verification.finding || null,
      engineVersion: development && development.engine_version ? development.engine_version : null,
      interfaceVersion: development && development.interface_version ? development.interface_version : null,
      controllerVersion: run && run.controller_version ? run.controller_version : null,
      model: run && run.model ? run.model.key : null,
      runId: run ? run.run_id || null : null,
      sessionsRead: run ? run.sessions_read_by_engine : null,
      sessionsOffered: run ? run.sessions_offered : null,
      packages: dataset && typeof dataset.package_count === "number" ? dataset.package_count : null,
      hashes: dataset && typeof dataset.hashes_reproduced === "number" ? dataset.hashes_reproduced : null,
      datasetVersion: dataset ? dataset.selected_version : null,
      sessionsPackaged: scope ? scope.packaged_sessions : null,
      sessionsRequested: scope ? scope.requested_sessions : expected.sessions,
      recordsWithValue: scope ? scope.records_carrying_a_value : null,
      loader: loader ? loader.module + "#" + loader.entry : null,
      nextAction: pathArtefact && pathArtefact.next_action ? pathArtefact.next_action : null,
      sentence: ""
    };

    if (!pathArtefact && !run) {
      out.state = "absent";
      out.sentence = "No loader artefact and no recorded run were read for this selection, so its loader connection is unverified.";
      return out;
    }
    if (own && run.proven === true) {
      out.state = "connected";
      out.connected = true;
      out.sentence = "Engine loader connected: " + (run.controller_version || "the controller") + " read " +
        run.sessions_read_by_engine + " of " + run.sessions_offered + " stored trading days" +
        (loader ? " through " + loader.entry : "") +
        (dataset ? " of dataset v" + dataset.selected_version : "") +
        (run.run_id ? ", run " + run.run_id : "") +
        (out.hashes !== null && out.packages !== null
          ? ", and " + out.hashes + " of " + out.packages + " package digests reproduced"
          : "") + ".";
    } else if (run) {
      out.state = "not_recorded";
      out.sentence = "No run of this model has read the dataset. " +
        (out.packages !== null ? "The " + out.packages + " stored packages of dataset v" + out.datasetVersion + " were read under " : "") +
        (run.model ? run.model.key : "another model") + "'s adapter" +
        (run.run_id ? " (run " + run.run_id + ")" : "") +
        ", which is that model's connection and not this one's.";
    } else {
      out.state = "unverified";
      out.sentence = "No run against this dataset version is recorded, so the loader connection is unverified.";
    }

    if (verification.state === "verified") {
      out.sentence += " Verified on " + verification.verifiedOn + " against dataset v" + out.datasetVersion +
        (out.engineVersion ? " and the engine " + out.engineVersion : "") +
        (out.controllerVersion ? " (controller " + out.controllerVersion + ")" : "") +
        (out.interfaceVersion ? ", interface " + out.interfaceVersion : "") +
        ". No identity it tested has changed since, and no artefact in this checkout documents a freshness rule" +
        " that would require another check, so the proof stands at that date without an expiry.";
    } else if (verification.state === "outdated") {
      out.sentence += " Verified on " + verification.verifiedOn + " against dataset v" + out.datasetVersion +
        (out.engineVersion ? " and the engine " + out.engineVersion : "") +
        ", and marked outdated on identity, not on age: " + verification.changed.join("; ") + ".";
      if (verification.finding) {
        // The input path's own next action is not quoted here: it asks for a republishing, and this page is
        // recording what its two artefacts say, not asking anyone to collect or republish anything.
        out.sentence += " " + verification.finding.label + ": " + verification.finding.reading;
      } else if (out.nextAction) {
        out.sentence += " The input path's own next action reads: \"" + out.nextAction + "\".";
      }
    } else {
      out.sentence += " The artefact records no verification instant, so no date is claimed for this proof.";
    }

    if (scope) {
      out.sentence += " Connection is not readiness: " + scope.packaged_sessions + " of " + scope.requested_sessions +
        " requested trading days are packaged, and " + scope.records_carrying_a_value + " of those stored records carry a value.";
    }
    return out;
  }

  // The status artefact has to describe the period the checklist is about, or its counts are not used. --
  function staleness(status, expected) {
    var reasons = [];
    if (!status || !status.period) {
      reasons.push("The status artefact names no period.");
      return { stale: reasons.length > 0, reasons: reasons };
    }
    var period = status.period;
    var progress = (status.progress && status.progress.period) || null;
    if (period.requested_period_confirmed !== true) {
      reasons.push("The status does not record its period as confirmed.");
    }
    if (period.sessions !== expected.sessions) {
      reasons.push("The status covers " + period.sessions + " trading days where the confirmed period holds " + expected.sessions + ".");
    }
    if (period.start !== expected.start || period.end !== expected.end) {
      reasons.push("The status runs " + period.start + " to " + period.end + " where the confirmed period runs " + expected.start + " to " + expected.end + ".");
    }
    if (progress && (progress.sessions !== period.sessions || progress.start !== period.start || progress.end !== period.end)) {
      reasons.push("The status disagrees with itself about its own period.");
    }
    if (!status.progress || !status.progress.engine) {
      reasons.push("The status records no engine connection, so no input can be called engine-ready.");
    }
    return { stale: reasons.length > 0, reasons: reasons };
  }

  // Two strings name the same source when the package and the contract agree after whitespace and case are
  // set aside. This is the only test applied to an input declaration, and it is applied to both artefacts. --
  function normText(value) {
    return String(value === undefined || value === null ? "" : value).replace(/\s+/g, " ").trim().toLowerCase();
  }

  // The status measures sessions per series; it names the fields the series carries. That is the join, so a
  // packaged count for a declared input is read through the contract rather than through a hand-written key. -
  function coverageForSeries(seriesId, ctx) {
    var series = (ctx.seriesById && ctx.seriesById[seriesId]) || null;
    var known = ((ctx.bookFieldsBySeries && ctx.bookFieldsBySeries[seriesId]) || []).slice();
    (series && series.fields ? series.fields : []).forEach(function (id) {
      if (known.indexOf(id) === -1) { known.push(id); }
    });
    var found = null;
    (ctx.coverageRows || []).forEach(function (row) {
      if (found) { return; }
      var keys = row.input_keys || [];
      var hit = keys.some(function (key) { return known.indexOf(key) !== -1; });
      if (hit) { found = row; }
    });
    return found;
  }

  // One declared input, drawn from the package's own input contract and tied to the contract's H1 slot. ------
  function inputLeg(key, declared, slot, ctx) {
    var seriesId = slot && slot.series && slot.series.length ? slot.series[0] : null;
    var series = (seriesId && ctx.seriesById && ctx.seriesById[seriesId]) || null;
    var measured = (seriesId && ctx.missingById && ctx.missingById[seriesId]) || null;
    var coverage = seriesId ? coverageForSeries(seriesId, ctx) : null;
    var source = (declared && declared[0]) || (slot ? slot.source : "") || "";
    var instrument = (declared && declared[1]) || (slot ? slot.instrument : "") || "";
    var tied = !!(slot && normText(slot.source) === normText(source) && normText(slot.instrument) === normText(instrument));
    var identified = !!(tied && source && instrument);
    var leg = {
      id: seriesId || ("h1:" + key),
      declared: series,
      provider: source,
      instrument: instrument,
      frequency: series ? series.frequency || null : null,
      contractEvidence: series ? series.evidence || null : null,
      contractBlockedCode: slot ? slot.blocked_code || null : null,
      contractH1Input: key,
      published: source && instrument ? source + " / " + instrument : null,
      verdict: identified ? "named" : "unknown",
      verdictWord: identified ? VERDICT_WORDS.named : VERDICT_WORDS.unknown,
      claimIdentified: true,
      identified: identified,
      support: {
        state: identified ? "supported" : "unsupported",
        claimed: true,
        verdict: identified ? "named" : "unknown",
        ties: tied && slot ? ["the package's input contract and the contract's H1 slot " + key + ", which name " +
          slot.source + " / " + slot.instrument] : [],
        corroboration: [],
        why: identified
          ? "The package names " + source + " / " + instrument + " for " + key + ", and the contract's H1 slot " + key +
            " names the same pair."
          : "The package names " + (source || "no provider") + " / " + (instrument || "no instrument") + " for " + key +
            ", and the contract's H1 slot " + (slot ? key : "for this key does not exist") + " does not name the same pair."
      },
      basis: "Declared by " + (slot && slot.declared_by ? slot.declared_by : "the package's inputs.json") + ": " +
        (source || "no provider") + " / " + (instrument || "no instrument") +
        ((declared && declared[2]) ? " \u2014 " + declared[2] : "") + ".",
      sessions: measured && typeof measured.sessions === "number" ? measured.sessions : null,
      access: measured ? measured.access || null : null,
      collection: measured ? measured.collection || null : null,
      reason: measured ? measured.reason || null : (coverage ? coverage.note || null : null),
      packagedSessions: coverage && typeof coverage.sessions === "number" ? coverage.sessions : null,
      packagedStatus: coverage ? coverage.status || null : null,
      blocker: seriesId ? blockerFor({ id: seriesId, published: null }, ctx.blockers) : null
    };
    leg.blocker = leg.blocker || (coverage && coverage.note ? coverage.note : null);
    return leg;
  }

  // The one sentence that says what is missing and who moves next, per row. It is derived from the same counts
  // the row draws, so it cannot ask for a session the row says is present. ----------------------------------
  function nextActionFor(row) {
    var noun = row.kind === "chain" ? "requirement" : row.kind === "input" ? "input" : "factor";
    if (!row.included) {
      return "Nothing: the book excludes this requirement and declares no input for it.";
    }
    if (row.engineReady) {
      return "Nothing: every declared input is packaged on all " + row.sessions + " requested trading days and a run of this model selected that dataset version.";
    }
    if (row.ruleDefect) {
      return row.owner.label + " must fix the rule the contract records as blocked (" + row.blockedCode +
        ") before any session can make this input ready.";
    }
    if (!row.identified) {
      if (row.identityGap) {
        return row.identityGap.next_action;
      }
      // The gatherer's own record answers before the derived sentence does. "Name one provider and one series"
      // describes a factor nobody has looked at; it is stale the moment a tested route, an owner decision or a
      // withheld storage right is recorded against the factor (F3's ZAR decision, F6's approved proxy, F22's
      // zero-byte route). The derived sentence stays as the fallback for a factor the feed does not carry.
      if (row.recorded && row.recorded.next_action) { return row.recorded.next_action; }
      return row.owner.label + " must name one provider and one series for this " + noun +
        (row.kind === "chain" && (row.requirementIds || []).length
          ? ", record it against " + row.requirementIds.join(", ") + " in the register, and register that identity in the assignment."
          : ", and register that identity in the assignment.");
    }
    if (row.measuredSessions === null) {
      return row.owner.label + " must record a day count for this series against the " + row.sessions + " requested trading days.";
    }
    if (!row.complete) {
      // A sealed dataset can store every session while the published status measures fewer, because the status
      // was built against the earlier version. The next action is then a re-certification and a clock, not
      // another collection run, so the sentence does not ask for sessions the dataset already holds.
      if (typeof row.packagedSessions === "number" && row.packagedSessions >= row.sessions &&
          typeof row.measuredSessions === "number" && row.measuredSessions < row.sessions) {
        return "The sealed dataset already stores " + row.packagedSessions + " of " + row.sessions +
          " trading day(s) for " + (row.legs[0] ? row.legs[0].id : row.factorId) + ", and the published status " +
          "measures a value on " + row.measuredSessions + " because it was built against the earlier dataset " +
          "version. " + row.owner.label + " must re-certify that status against the sealed version and record the " +
          "release clock before this " + noun + " can be counted as collected.";
      }
      var short = row.legs.filter(function (leg) {
        return typeof leg.sessions === "number" && leg.sessions < row.sessions;
      })[0];
      var missing = short ? row.sessions - short.sessions : row.sessions - row.measuredSessions;
      return row.owner.label + " must collect and package " + missing + " more trading day(s) for " +
        (short ? short.id : row.factorId) + " inside a dataset version, then the Coordinator must record a run of this model that selects it.";
    }
    if (!row.engine.packaged) {
      return row.owner.label + " must package this series inside a dataset version.";
    }
    return "The Coordinator must record a run of this model that selects the dataset version this series is packaged in.";
  }

  function inputReason(row, leg, slot, ctx) {
    var total = row.sessions;
    if (!row.identified) {
      return "The package declares " + (row.source || "no provider") + " / " + (row.instrument || "no instrument") +
        " for " + row.inputKey + ", and the contract's H1 slot does not name the same pair, so no single identity is on record.";
    }
    if (row.measuredSessions === null) {
      return "Source identified: " + (leg.published || "") + ". No published status measures this series against the " +
        total + " requested trading days.";
    }
    var text = "Source identified: " + (leg.published || "") + ", but " + row.measuredSessions + " of " + total +
      " requested trading days carry a value";
    if (typeof row.packagedSessions === "number") {
      text += row.packagedSessions === 0
        ? ", and none of those trading days are packaged inside a dataset version."
        : row.packagedSessions > row.measuredSessions
          ? ", and the sealed dataset stores " + row.packagedSessions + " of " + total +
            " requested trading days for it (the " + row.measuredSessions + " are this status's own earlier measurement)."
          : ", and " + row.packagedSessions + " of them are packaged inside a dataset version.";
    } else {
      text += ", and the status packages none of them for this series.";
    }
    if (slot && slot.blocked_code) {
      text += " The contract records the blocker itself: \"" + slot.blocked_code + "\".";
    }
    if (ctx.loader && ctx.loader.state === "not_recorded") {
      text += " No run of this model has read the dataset: the packages that exist were read under another model's adapter.";
    }
    return text;
  }

  // A backtest that declares inputs rather than factors is drawn from its own input contract. The rows are its
  // declared inputs, the identity is the package's own name checked against the contract's H1 slot, and nothing
  // is taken from another model's row list. ----------------------------------------------------------------
  function buildInputRows(inputs, ctx) {
    var slots = {};
    ((ctx.contract && ctx.contract.h1_inputs) || []).forEach(function (slot) { slots[slot.key] = slot; });
    var keys = Object.keys(inputs || {});
    var rows = keys.map(function (key) {
      var declared = inputs[key] || [];
      var slot = slots[key] || null;
      var leg = inputLeg(key, declared, slot, ctx);
      var identified = leg.identified;
      var measuredSessions = leg.sessions;
      var packagedSessions = leg.packagedSessions;
      var complete = !!(identified && measuredSessions === ctx.sessions);
      var engine = {
        packaged: typeof packagedSessions === "number" && packagedSessions > 0,
        // Only a recorded run of this model connects it. The run recorded elsewhere in the checkout read the
        // packages under another model's adapter, so it is that model's connection and never this one's.
        connected: !!(ctx.loader && ctx.loader.own === true && ctx.loader.connected === true),
        consumed: false,
        connectedCount: ctx.engine ? ctx.engine.connected : 0,
        denominator: ctx.engine ? ctx.engine.denominator : null
      };
      var ruleDefect = /^rule_defect/.test(String((slot && slot.blocked_code) || ""));
      var status = !identified ? "blocked" : "partial";
      var ownerKey = !identified || ruleDefect ? "model" : "gatherer";
      var engineReady = !!(identified && complete && engine.packaged && engine.connected && engine.consumed);
      if (engineReady) { status = "ready"; ownerKey = "none"; }
      var owner = (ctx.owners && ctx.owners[ownerKey]) || { label: ownerKey, rule: "" };
      var row = {
        factorId: "h1." + key,
        kind: "input",
        inputKey: key,
        number: slot && typeof slot.order === "number" ? slot.order : null,
        numberLabel: key,
        chainName: "",
        shared: false,
        name: leg.instrument || key,
        role: slot && slot.reachability ? slot.reachability : "declared input",
        state: slot && slot.reachability ? slot.reachability : "",
        included: true,
        excluded: false,
        note: null,
        verdict: leg.verdict,
        verdictWord: leg.verdictWord,
        identified: identified,
        legs: [leg],
        measuredSessions: measuredSessions,
        packagedSessions: packagedSessions,
        sessions: ctx.sessions,
        complete: complete,
        engine: engine,
        engineReady: engineReady,
        status: status,
        statusWord: STATUS_WORDS[status] || status,
        ruleDefect: ruleDefect,
        blockedCode: slot && slot.blocked_code ? slot.blocked_code : null,
        ownerKey: ownerKey,
        owner: owner,
        requirements: [],
        requirementIds: [],
        requirementStatuses: [],
        exclusion: {
          bookExcludes: false,
          recorded: { state: "", role: "", reachability: "", becomesUsable: "", recordedWords: "" },
          mapWord: "",
          openRequirements: [],
          authorisedForScoring: true,
          authorisedForRequirement: true
        },
        unsupportedLegs: [],
        unresolved: [],
        bookInputs: [],
        source: leg.provider,
        instrument: leg.instrument,
        transform: (declared && declared[2]) || null,
        ageHours: declared && typeof declared[3] === "number" ? declared[3] : null,
        declared: {
          reachability: slot && slot.reachability ? slot.reachability : "",
          becomesUsable: "",
          expires: "",
          sourceNote: (declared && declared[2]) || ""
        }
      };
      row.reason = inputReason(row, leg, slot, ctx);
      row.nextAction = nextActionFor(row);
      return row;
    });
    rows.sort(function (a, b) {
      var diff = sortKey(a) - sortKey(b);
      return diff !== 0 ? diff : String(a.factorId).localeCompare(String(b.factorId));
    });
    return rows;
  }

  // A model with a requirements register is drawn from the register's own chains. The chain is the row and the
  // requirement the register records against it is the row's terms. The contract is read for one thing only:
  // the series a chain asks for, because the register names instruments in prose and the status counts series. -
  function buildChainRows(register, ctx) {
    var factors = {};
    ((ctx.contract && ctx.contract.factors) || []).forEach(function (factor) { factors[factor.id] = factor; });
    var rows = ((register || {}).chains || []).map(function (chain) {
      var requirements = (ctx.requirementsByChain && ctx.requirementsByChain[chain.id]) || [];
      var first = requirements[0] || null;
      var factor = factors[chain.id] || null;
      // The register requires this chain whatever the book does with the same factor id, so the state the row
      // carries is the requirement's own status and no book exclusion is read into it.
      var declared = {
        id: chain.id,
        kind: "chain",
        name: chain.name || chain.id,
        state: first && first.status ? first.status : "",
        role: first && first.category ? first.category : "",
        series: factor ? (factor.series || []).slice() : [],
        book_inputs: [],
        unresolved: []
      };
      var row = evaluateFactor(declared, ctx);
      row.kind = "chain";
      row.requirementOpen = requirements.filter(function (req) {
        return req.status && req.status !== "FIXED";
      }).map(function (req) { return { id: req.id, status: req.status }; });
      // The register's cross-cutting data requirements reach this row through the dependencies they govern. A
      // row is never green while one of its own dependencies is open, whatever its series and its requirement say.
      var deps = ((ctx.shared && ctx.shared.input && ctx.shared.input.items) || []).filter(function (item) {
        return item.appliesTo.indexOf(chain.id) !== -1;
      });
      row.sharedDeps = deps.map(function (item) {
        return { id: item.id, category: item.category, status: item.status, open: item.open };
      });
      row.sharedOpen = deps.filter(function (item) { return item.open; }).map(function (item) { return item.id; });
      if (row.sharedOpen.length && row.engineReady) {
        row.engineReady = false;
        row.status = row.identified ? "partial" : "blocked";
        row.statusWord = STATUS_WORDS[row.status] || row.statusWord;
      }
      return row;
    });
    rows.sort(function (a, b) {
      var diff = sortKey(a) - sortKey(b);
      return diff !== 0 ? diff : String(a.factorId).localeCompare(String(b.factorId));
    });
    return rows;
  }

  // Every requirement the selected backtest registers, in the artefact's own order. A backtest that registers
  // nothing draws nothing: an empty list is the answer, not a loading state, and no other model's rows may
  // stand in. A book whose contract carries no chain label still numbers its own rows, in the contract's order.
  function buildRows(requirements, ctx) {
    var requires = (ctx && ctx.requires) || {};
    var rows;
    if (requires.state === "not_registered") { return []; }
    if (requires.kind === "inputs") {
      rows = buildInputRows(requirements || {}, ctx);
    } else if (requires.kind === "chains") {
      rows = buildChainRows(requirements || {}, ctx);
    } else {
      rows = ((requirements || {}).factors || []).map(function (factor) { return evaluateFactor(factor, ctx); });
      rows.forEach(function (row, index) {
        // The book's own order is the contract's order, and no F-label is claimed: the register that carries
        // those labels belongs to another model.
        if (row.number === null) {
          row.number = index + 1;
          row.numberLabel = String(index + 1);
        }
      });
    }
    rows.sort(function (a, b) {
      var diff = sortKey(a) - sortKey(b);
      return diff !== 0 ? diff : String(a.factorId).localeCompare(String(b.factorId));
    });
    return rows;
  }

  // Three layers, counted apart because the artefacts count three different things. "486 of 521" is the
  // first layer only: a historical value is not a package, and a package is not a morning the engine read.
  function layers(ctx) {
    var sessions = ctx.sessions;
    var measured = { best: null, series: 0, totalSeries: (ctx.need && ctx.need.series) || (ctx.coverageRows || []).length || null };
    Object.keys(ctx.missingById || {}).forEach(function (id) {
      var item = ctx.missingById[id];
      if (!item || typeof item.sessions !== "number" || item.sessions <= 0) { return; }
      measured.series += 1;
      if (measured.best === null || item.sessions > measured.best) { measured.best = item.sessions; }
    });
    var packaged = { sessions: 0, series: 0, datasetVersion: ctx.datasetVersion };
    (ctx.coverageRows || []).forEach(function (row) {
      if (typeof row.sessions !== "number" || row.sessions <= 0) { return; }
      packaged.sessions += row.sessions;
      packaged.series += 1;
    });
    // The sealed storage position is read from the collection feed. The status's own count stays beside it,
    // labelled as the earlier read: an earlier package count is never published as the current one.
    var view = ctx.collectionView;
    if (view && view.current) {
      packaged.current = {
        sessions: view.current.packages,
        requested: view.current.requested,
        datasetVersion: view.current.version,
        sealedAt: view.current.sealed_at_utc || null
      };
      packaged.earlier = packaged.sessions > 0
        ? { sessions: packaged.sessions, datasetVersion: packaged.datasetVersion }
        : ((view.history || [])[0]
          ? { sessions: view.history[0].packages, datasetVersion: view.history[0].version }
          : null);
      packaged.sessions = view.current.packages;
      packaged.datasetVersion = view.current.version;
    }
    var have = ctx.have || {};
    var engine = ctx.engine || {};
    return {
      sessions: sessions,
      values: {
        label: "values measured (historical)",
        best: measured.best,
        series: measured.series,
        totalSeries: measured.totalSeries,
        word: measured.best === null
          ? "no published status measures a value for any series against these trading days"
          : int(measured.best) + " of " + int(sessions) + " trading days carry a value on the longest measured series, " +
            int(measured.series) + " of " + int(measured.totalSeries) + " series are measured at all"
      },
      packaged: {
        label: "packaged",
        sessions: packaged.sessions,
        series: packaged.series,
        datasetVersion: packaged.datasetVersion,
        current: packaged.current || null,
        earlier: packaged.earlier || null,
        word: packaged.current
          ? int(packaged.current.sessions) + " of " + int(packaged.current.requested) +
            " requested session-inputs are stored in dataset v" + int(packaged.current.datasetVersion) +
            (packaged.current.sealedAt ? ", sealed at " + packaged.current.sealedAt : "") +
            (packaged.earlier
              ? ". The panel's own status records its earlier dataset v" + int(packaged.earlier.datasetVersion) +
                " read of " + int(packaged.earlier.sessions) + " session-inputs, preserved as historical evidence"
              : "")
          : int(packaged.sessions) + " session-inputs are stored inside dataset v" + int(packaged.datasetVersion) +
            " across " + int(packaged.series) + " of " + int(measured.totalSeries) + " series"
      },
      ready: {
        label: "engine-ready",
        connected: engine.connected,
        denominator: engine.denominator,
        mornings: have.mornings_ready,
        consumed: engine.consumed === true,
        word: int(have.mornings_ready) + " of " + int(sessions) + " mornings carry every declared input, and " +
          int(engine.connected) + " of " + int(engine.denominator) + " declared inputs are connected to a recorded run"
      },
      stale: !!(ctx.staleness && ctx.staleness.stale),
      publishedAt: ctx.publishedAt || null,
      asOf: ctx.asOf || null
    };
  }

  function int(value) {
    return typeof value === "number" && isFinite(value) ? String(value) : "\u2014";
  }

  // Counts are taken from rows that stand on evidence. A fixture row is drawn, never counted. -----------
  function summarise(rows, ctx) {
    var out = {
      total: rows.length,
      counted: 0,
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
      layers: ctx ? layers(ctx) : null
    };
    rows.forEach(function (row) {
      if (row.fixture) {
        out.fixtures += 1;
        if (row.status === "ready") { out.fixtureReady += 1; }
        return;
      }
      out.counted += 1;
      if (out.hasOwnProperty(row.status)) { out[row.status] += 1; }
      if (row.identified) {
        out.identified += 1;
        if (row.status === "partial") { out.identifiedShort += 1; }
      } else if (row.included) {
        out.notIdentified += 1;
      }
      if (row.verdict === "unknown") { out.unknown += 1; }
    });
    // The register's data requirements are not rows, so they are counted beside the rows and not into them. A
    // card is green only when every counted row is ready and no applicable data requirement is still open.
    var shared = (ctx && ctx.shared) || null;
    out.shared = shared && shared.items.length ? {
      label: shared.label,
      line: shared.line,
      total: shared.input.total,
      open: shared.input.open,
      openItems: shared.input.items.filter(function (item) { return item.open; }).map(function (item) {
        return { id: item.id, category: item.category, status: item.status, rows: item.appliesTo.length };
      }),
      model: { label: shared.model.label, total: shared.model.total, open: shared.model.open },
      scoring: { label: shared.scoring.label, total: shared.scoring.total, open: shared.scoring.open }
    } : null;
    out.cardReady = out.counted > 0 && out.ready === out.counted && (!shared || shared.input.open === 0);
    return out;
  }

  // The one sentence the sidebar prints under "Summary", and the one the card prints in its kicker. Both are
  // built here so the page and the check read the same words. ------------------------------------------
  function headline(sum) {
    if (!sum) { return ""; }
    var parts = ["Summary: " + sum.ready + " of " + sum.total + " ready"];
    if (sum.identifiedShort) { parts.push(sum.identifiedShort + " identified, not ready"); }
    if (sum.blocked) { parts.push(sum.blocked + " without an established identity"); }
    if (sum.excluded) { parts.push(sum.excluded + " excluded"); }
    var lay = sum.layers;
    if (lay && lay.publishedAt) {
      parts.push("evidence published " + lay.publishedAt + (lay.asOf ? ", as of " + lay.asOf : ""));
    }
    if (lay && lay.stale) {
      parts.push(lay.publishedAt
        ? "the status was discarded: its period is not the confirmed " + int(lay.sessions) + " trading days"
        : "no status artefact was read, so no day count is drawn");
    }
    if (sum.shared && sum.shared.open) {
      parts.push(sum.shared.open + " shared requirements outstanding");
    }
    return parts.join(" \u00b7 ");
  }

  function countLine(sum) {
    if (!sum) { return "\u2014"; }
    return sum.ready + " / " + sum.total;
  }

  // A row that cannot stand on evidence is never counted; the flag stays on summarise() so a fixture row
  // would still be drawn rather than counted, but nothing in this file can create one. -------------------


  return {
    RANK: RANK,
    VERDICT_WORDS: VERDICT_WORDS,
    STATUS_WORDS: STATUS_WORDS,
    worst: worst,
    number: number,
    sortKey: sortKey,
    legFor: legFor,
    supportFor: supportFor,
    blockerFor: blockerFor,
    reasonFor: reasonFor,
    evaluateFactor: evaluateFactor,
    buildRows: buildRows,
    buildChainRows: buildChainRows,
    buildInputRows: buildInputRows,
    inputLeg: inputLeg,
    coverageForSeries: coverageForSeries,
    summarise: summarise,
    layers: layers,
    identityReport: identityReport,
    nextActionFor: nextActionFor,
    headline: headline,
    countLine: countLine,
    loaderEvidence: loaderEvidence,
    verificationOf: verificationOf,
    snapshotFinding: snapshotFinding,
    sharedReport: sharedReport,
    staleness: staleness,
    identityCheck: identityCheck,
    receivedIdentity: receivedIdentity,
    runIdentity: runIdentity,
    runVerdict: runVerdict,
    context: context
  };
});
