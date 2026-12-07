/*
  Component requirements - the one panel behind every element of the Backtest Engine v2 drawing.

  Each card on the drawing answers one question ("what does this step read, and is it there"), and each card
  owns a different set of dependencies. A reader who wants to hand work to another agent has to be able to ask,
  for any card, the same three things: what is missing, what happens next, and who handles it. This module draws
  that answer once, and the page mounts it above the drawing for whichever card was pressed: the list of that
  card's requirements, each one a short name and an evidence-backed status, and one press on a requirement opening
  the three answers. Nothing else is drawn beside the list: no second table, no counts repeated per row and no raw
  identifier in the closed state. What each row is read from, and the register's own rules, sit behind one closed
  "Technical details" disclosure.

  The register it reads (component-requirements.register.json) names a task and the dependencies it stands on;
  this file never invents a status or an action. A row's status is the worst of the dependency reports the page
  already computed for the same card, the next action is the register's own sentence, and a dependency the page
  cannot see leaves the row unchecked rather than ready. A row registered as a decision reads Needs a decision
  instead of Missing because nothing is being collected and an owner has to choose. The register is written for
  one asset and one backtest: a selection it does not name draws no row at all - "Select a backtest." when nothing
  is chosen, "Backtest identity mismatch." when something else is - so one model's requirements are never carried
  into another's and an empty panel never reads as ready.

  The "Copy task brief" button writes a self-contained brief to the clipboard: the registered backtest and model
  identity, the dataset and period, the open tasks with their evidence, the specific action, the agent responsible,
  and the deliverable and completion check for each. It says the work was requested, never that it was received or
  started. Opening the panel, expanding it or copying the brief reads nothing new: no collection is started, no run
  is queued and no score is computed.
*/
(function (root) {
  "use strict";

  var REGISTER_URL = "backtester/assets/component-requirements.register.json";
  // Worst first. A row can only be as good as the weakest dependency it names.
  var ORDER = ["unchecked", "missing", "in_progress", "ready"];
  // The page's dependency reports use the build vocabulary; the panel uses the requirement vocabulary. The two
  // meet here and nowhere else, so a new build state has to be given a requirement word deliberately.
  var FROM_BUILD = { available: "ready", in_progress: "in_progress", missing: "missing" };
  var WORDS = {
    ready: { label: "Ready", word: "ready" },
    in_progress: { label: "In progress", word: "in progress" },
    missing: { label: "Missing", word: "missing" },
    decision: { label: "Needs a decision", word: "needing a decision" },
    unchecked: { label: "Not yet checked", word: "not yet checked" }
  };
  // The fallback wording is used only when the register itself cannot be read, so the panel still refuses in a
  // sentence rather than standing empty.
  var FALLBACK = {
    title: "Component tasks for this step",
    selectTitle: "Select a backtest.",
    selectBody: "No asset and backtest are selected, so no row is drawn. The panel does not fall back to a default model's requirements, and it does not read as ready.",
    mismatchTitle: "Backtest identity mismatch.",
    mismatchBody: "This register is written for another backtest, so no row is drawn for the selection on the page. No other model's requirements or evidence stand in for it.",
    emptyTitle: "Requirements not yet defined",
    emptyBody: "No component requirement register names this backtest, so no row is drawn. The page does not borrow another backtest's requirements to fill the space.",
    emptyUnreadable: "The component requirement register could not be read, so no row is drawn rather than a remembered one.",
    emptyUndeclared: "This element has no registered requirement row, so none is drawn rather than one borrowed from another element.",
    emptyNext: "Next action: the responsible agent registers this step's requirements, or decides they are not required for it.",
    emptyOwner: "Who handles it: model definition and research, with the backtest coordinator for the engine side.",
    copy: "Copy task brief",
    copied: "Task brief copied.",
    failed: "The browser refused the clipboard, so the brief is shown below to copy by hand.",
    next: "not stated in this register, so the responsible agent sets it from the evidence.",
    nextUnreported: "Not yet reported.",
    deliverable: "Expected deliverable: {requirement} evidenced in the artefact this brief names.",
    completion: "Completion check: this row reads Ready on this panel for {backtest}, and the evidence behind it is published.",
    columns: ["What is missing", "Next action", "Who handles it"]
  };
  var registry = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined && text !== null) { node.textContent = String(text); }
    return node;
  }

  function fill(template, values) {
    if (typeof template !== "string") { return ""; }
    return template.replace(/\{(\w+)\}/g, function (whole, name) {
      return values && values[name] !== undefined && values[name] !== null ? String(values[name]) : whole;
    });
  }

  function words(register, key) {
    var entry = ((register && register.statuses) || []).filter(function (item) { return item.key === key; })[0];
    return entry || WORDS[key] || { label: key, word: key };
  }

  function owner(register, key) {
    var entry = ((register && register.owners) || {})[key];
    if (entry && entry.label) { return { key: key, label: entry.label, role: entry.role || "" }; }
    // An unregistered owner is shown as unassigned rather than as somebody else's name.
    return { key: key || null, label: "Unassigned", role: "" };
  }

  // --- The brief --------------------------------------------------------
  // Plain text on purpose: it pastes into a message, a note or a task queue without carrying markup. It names the
  // registered backtest by id and label - an agent receiving it never has to guess which model was meant - and it
  // says what it is not claiming, so a status read on this page is not read downstream as a run.
  function identityLines(register, options) {
    var identity = (register && register.identity) || {};
    var backtest = (options && options.backtest) || {};
    var dataset = identity.dataset || {};
    var period = identity.period || {};
    var assignment = identity.assignment || {};
    var requirements = identity.requirements || {};
    var model = typeof identity.model === "string" ? { id: identity.model } : (identity.model || {});
    var lines = [];
    lines.push("Registered backtest: " + (backtest.label || backtest.id || "not named") + " (" + (backtest.id || "no id") + "), asset " + (identity.asset || "not registered"));
    if (identity.candidate) {
      lines.push("Candidate: " + identity.candidate + (identity.candidate_version ? ", specification " + identity.candidate_version : ""));
    }
    if (model.id || model.version) {
      lines.push("Executable model: " + (model.id || model.version) +
        (identity.model_label ? " (" + identity.model_label + ")" : ""));
    }
    if (assignment.id) { lines.push("Assignment: " + assignment.id + (assignment.version ? " " + assignment.version : "")); }
    if (requirements.version) {
      lines.push("Requirement set: " + requirements.version +
        (requirements.chains ? ", " + requirements.chains + " chains and " + requirements.requirements + " requirements" : ""));
    }
    if (dataset.id) {
      lines.push("Dataset: " + dataset.id + (dataset.version ? " v" + dataset.version : "") +
        (period.start ? ", " + period.start + " to " + period.end : "") +
        (period.sessions ? ", " + period.sessions + " sessions" : ""));
    }
    return lines;
  }

  // A dependency the page has read prints its status word; one it has not prints "Not yet reported." rather than
  // borrowing the nearest word. A brief must never leave a field blank for the reader to fill in.
  function readingLine(row, register) {
    if (!row.readings.length) { return ""; }
    var copy = (register && register.copy) || {};
    var empty = (register && register.empty) || {};
    var unreported = copy.unreported || empty.unreported || FALLBACK.nextUnreported;
    return row.readings.map(function (reading) {
      var word = reading.read ? (WORDS[reading.status] || WORDS.unchecked).label : unreported;
      return reading.label + " (" + word + ")";
    }).join("; ");
  }

  function brief(result, register, options) {
    var copy = (register && register.copy) || {};
    var empty = (register && register.empty) || {};
    var element = (result && result.element) || {};
    var sum = (result && result.sum) || { total: 0, ready: 0, open: 0 };
    var rows = (result && result.rows) || [];
    var open = rows.filter(function (row) { return row.status !== "ready"; });
    var lines = [];
    lines.push("TASK BRIEF \u00b7 " + (register && register.title ? register.title : FALLBACK.title));
    lines.push("Component: " + (element.title || "not named") + (element.kind ? " (" + element.kind + ")" : "") +
      (element.statusLabel ? ", card reads " + element.statusLabel : ""));
    identityLines(register, options).forEach(function (line) { lines.push(line); });
    lines.push("");
    lines.push((copy.request || "This is a request for work. It does not claim the task was received, accepted or started."));
    lines.push("");
    lines.push("STATUS");
    lines.push(fill((register && register.summary && register.summary.line) || "{ready} of {total} ready", { ready: sum.ready, total: sum.total }) +
      (sum.open ? "; " + sum.open + " open on this component." : " on this component."));
    lines.push("");
    if (!open.length) {
      lines.push((copy.none_open_heading || "Open requirements (none)").toUpperCase());
      lines.push(copy.none_open || "No action is requested: every requirement this component registers is ready.");
    } else {
      lines.push((copy.open_heading || "Open requirements") + " (" + open.length + " of " + rows.length + ")");
      var named = (options && options.backtest && (options.backtest.label || options.backtest.id)) || "the selected backtest";
      var unreported = copy.unreported || empty.unreported || FALLBACK.nextUnreported;
      open.forEach(function (row, index) {
        lines.push((index + 1) + ". " + row.requirement);
        lines.push("   Status: " + row.label);
        lines.push("   Owner: " + row.owner.label + (row.owner.role ? " (" + row.owner.role + ")" : ""));
        lines.push("   Next: " + nextLine(row, register));
        var reading = readingLine(row, register);
        lines.push("   Evidence: " + (reading || unreported));
        lines.push("   " + fill(copy.deliverable || FALLBACK.deliverable, { requirement: row.requirement }));
        lines.push("   " + fill(copy.completion || FALLBACK.completion, { backtest: named }));
      });
    }
    lines.push("");
    lines.push((copy.all_heading || "All requirements on this component").toUpperCase());
    rows.forEach(function (row) {
      lines.push("- " + row.requirement + " \u00b7 " + row.label + " \u00b7 " + row.owner.label);
    });
    lines.push("");
    lines.push((copy.not_claimed_heading || "What this brief does not claim").toUpperCase());
    (copy.not_claimed || []).forEach(function (line) { lines.push("- " + line); });
    var evidence = (register && register.evidence) || null;
    if (evidence) {
      lines.push("");
      lines.push((copy.evidence_line || "Evidence").toUpperCase());
      lines.push(evidence.label + (evidence.href ? " \u00b7 " + evidence.href : ""));
      if (evidence.register_path) { lines.push("Register file: " + evidence.register_path); }
    }
    return lines.join("\n");
  }

  // The clipboard is the browser's, and a refusal is reported rather than swallowed: the brief is then shown under
  // the button so the reader can copy it by hand.
  function writeClipboard(text) {
    var clip = root.navigator && root.navigator.clipboard;
    if (clip && typeof clip.writeText === "function") {
      return clip.writeText(text).then(function () { return true; }, function () { return false; });
    }
    return Promise.resolve(false);
  }

  // --- Drawing ----------------------------------------------------------
  // The word is the status. The mark beside it repeats the word in a shape, so a reader who cannot separate the
  // hues still sees which row is open, and a screen reader hears the word rather than the shape.
  function statusMark(status, label) {
    var wrap = el("span", "creq-status");
    wrap.setAttribute("data-status", status);
    var mark = el("span", "creq-status-mark");
    mark.setAttribute("aria-hidden", "true");
    wrap.append(mark, el("span", "creq-status-word", label || (WORDS[status] || WORDS.unchecked).label));
    return wrap;
  }

  // The one line above the table counts what is here and what is not, in that order, and says so in the same words
  // the rows use. It never prints a count it has not read.
  function stateLine(result, register) {
    var sum = result.sum;
    var summary = (register && register.summary) || {};
    if (!sum.open) {
      return { text: summary.all_ready || "Every requirement this component registers is ready.", state: "ready" };
    }
    var parts = [fill(summary.line || "{ready} of {total} ready", { ready: sum.ready, total: sum.total })];
    ["decision", "missing", "in_progress", "unchecked"].forEach(function (key) {
      var count = sum.byStatus[key] || 0;
      if (count) { parts.push(count + " " + (WORDS[key] || WORDS.unchecked).word); }
    });
    return { text: parts.join(" \u00b7 "), state: "action" };
  }

  // The next action is the register's own sentence, printed on every row. A row whose evidence this page cannot
  // read says so instead of an action it cannot know; a row the register left without one says that too, rather
  // than standing empty and letting the reader supply an owner of their own.
  function nextLine(row, register) {
    if (row.next) { return row.next; }
    var unread = (row.readings || []).filter(function (reading) { return !reading.read; });
    var copy = (register && register.copy) || {};
    var empty = (register && register.empty) || {};
    if (unread.length) { return copy.unreported || empty.unreported || FALLBACK.nextUnreported; }
    return FALLBACK.next;
  }

  // What is missing, in the panel's own words. A status word alone does not say what is absent, so the row's
  // meaning is printed, followed by the dependencies it stands on in the page's own vocabulary. A ready row says
  // so plainly; a row no artefact answers says "Not yet reported" rather than inventing a negative reading.
  function missingLine(row, register) {
    var copy = (register && register.copy) || {};
    var empty = (register && register.empty) || {};
    var unreported = copy.unreported || empty.unreported || FALLBACK.nextUnreported;
    if (row.status === "ready") {
      return (register && register.summary && register.summary.row_ready) ||
        "Nothing on this row: the evidence this panel reads is published and current for this requirement.";
    }
    var declared = words(register, row.status);
    var parts = [];
    if (declared && declared.meaning) { parts.push(declared.meaning); }
    var reading = readingLine(row, register);
    if (reading) { parts.push(reading + "."); }
    if (!parts.length) { return unreported; }
    return parts.join(" ");
  }

  // One requirement is one pressable row: its short name and its status are the whole closed state, and pressing
  // it opens the three answers the reader came for - what is missing, what happens next, who handles it. Another
  // row opening does not close this one and nothing is re-read, so the panel stays one answer per question.
  function item(row, register) {
    var line = el("li", "creq-item");
    line.dataset.requirement = row.id;
    line.dataset.status = row.status;
    var head = el("button", "creq-item-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.append(el("span", "creq-requirement", row.requirement));
    head.append(statusMark(row.status, row.label));
    head.append(el("span", "creq-chevron", "\u25B8"));
    line.append(head);
    var body = el("div", "creq-item-body");
    body.hidden = true;
    var id = "creqBody-" + String(row.id).replace(/[^a-z0-9]+/gi, "-");
    body.id = id;
    head.setAttribute("aria-controls", id);
    head.addEventListener("click", function () {
      var open = head.getAttribute("aria-expanded") === "true";
      head.setAttribute("aria-expanded", open ? "false" : "true");
      body.hidden = open;
      if (!open && !body.firstChild) { body.append(...answers(row, register)); }
    });
    line.append(body);
    return line;
  }

  function answers(row, register) {
    var columns = (register && register.columns) || FALLBACK.columns;
    var out = [];
    [
      [columns[0] || FALLBACK.columns[0], missingLine(row, register), "creq-missing"],
      [columns[1] || FALLBACK.columns[1], row.status === "ready" ? (register && register.summary && register.summary.row_done) ||
        "No action: this requirement is met." : nextLine(row, register), "creq-next"],
      [columns[2] || FALLBACK.columns[2], row.owner.label + (row.owner.role ? " \u00b7 " + row.owner.role : ""), "creq-owner"]
    ].forEach(function (entry) {
      var part = el("p", "creq-answer " + entry[2]);
      part.append(el("span", "creq-answer-label", entry[0]));
      part.append(el("span", "creq-answer-text", entry[1]));
      out.push(part);
    });
    return out;
  }

  function items(result, register) {
    var list = el("ul", "creq-items");
    result.rows.forEach(function (row) { list.append(item(row, register)); });
    return list;
  }

  // The one technical disclosure: what each row is read from, and the register's own rules, printed rather than
  // paraphrased so the panel and the register cannot drift. It stays closed until the reader asks for it.
  function technical(result, register) {
    var more = el("details", "creq-more");
    more.append(el("summary", null, "Technical details"));
    var list = el("ul", "creq-actions");
    result.rows.forEach(function (row) {
      var item = el("li", "creq-action");
      item.dataset.requirement = row.id;
      item.dataset.status = row.status;
      item.append(el("p", "creq-action-name", row.requirement + " \u00b7 " + row.label));
      var reading = readingLine(row, register);
      if (reading) { item.append(el("p", "creq-action-deps", "Read from: " + reading)); }
      list.append(item);
    });
    more.append(list);
    var note = register && register.technical;
    if (typeof note === "string" && note) { more.append(el("p", "creq-action-deps", note)); }
    var rules = (register && register.rules) || [];
    if (rules.length) {
      var ruleList = el("ul", "creq-rules");
      rules.forEach(function (rule) { ruleList.append(el("li", null, rule)); });
      more.append(ruleList);
    }
    return more;
  }

  // One button and one secondary link: the brief is the action, and the evidence is one page that owns the
  // source-by-source list behind every row.
  function foot(result, register, options) {
    var copy = (register && register.copy) || {};
    var wrap = el("div", "creq-foot");
    var button = el("button", "cr-btn creq-copy", copy.label || FALLBACK.copy);
    button.type = "button";
    var say = el("p", "creq-say");
    say.setAttribute("role", "status");
    say.setAttribute("aria-live", "polite");
    var out = el("pre", "creq-brief");
    out.hidden = true;
    button.addEventListener("click", function () {
      var text = brief(result, register, options);
      writeClipboard(text).then(function (copied) {
        if (copied) {
          say.textContent = copy.copied || FALLBACK.copied;
          out.textContent = "";
          out.hidden = true;
          return;
        }
        // The brief is shown only when the clipboard refused it, so the reader is never told it was copied when
        // it was not.
        say.textContent = copy.failed || FALLBACK.failed;
        out.textContent = text;
        out.hidden = false;
      });
    });
    wrap.append(button);
    if (result.link && result.link.href) {
      var link = el("a", "creq-link", result.link.label || "Requirements register");
      link.href = result.link.href;
      link.dataset.kind = "page";
      if (result.link.note) { link.title = result.link.note; }
      wrap.append(link);
    }
    wrap.append(say, out);
    return wrap;
  }

  function panel(result, register, options) {
    var line = stateLine(result, register);
    var identity = (register && register.identity) || {};
    var chosen = (options && options.backtest) || {};
    var wrap = el("section", "creq");
    wrap.setAttribute("data-element", result.element.id || "");
    wrap.setAttribute("data-state", line.state);
    wrap.setAttribute("data-backtest", chosen.id || "");
    wrap.setAttribute("data-model", identity.model || "");
    var head = el("div", "creq-head");
    head.append(el("h3", "creq-title", (register && register.title) || FALLBACK.title));
    var state = el("p", "creq-state", line.text);
    state.setAttribute("data-state", line.state);
    head.append(state);
    wrap.append(head);
    // Every card says which backtest and which model it is answering for, so a reader who copies or reads one
    // panel knows the identity behind it without going back to the header.
    var name = chosen.label || identity.backtest_label;
    if (name) {
      wrap.append(el("p", "creq-context",
        "For " + name + (identity.model_label ? ", model " + identity.model_label : "") +
        (identity.model ? " (" + identity.model + ")" : "") + "."));
    }
    if (register && register.intro) { wrap.append(el("p", "creq-intro", register.intro)); }
    wrap.append(items(result, register));
    wrap.append(technical(result, register));
    wrap.append(foot(result, register, options));
    return wrap;
  }

  // A register that is missing, unreadable or written for another backtest draws this instead of rows: the panel
  // names why, names the next action and the agent who answers for it, and borrows nothing to fill the space. An
  // empty panel must never look like a blank page that might be ready.
  function emptyPanel(result, register) {
    var empty = (register && register.empty) || {};
    var named = empty[result.reason] && typeof empty[result.reason] === "object" ? empty[result.reason] : null;
    var title = (named && named.title) || (result.reason === "select" ? FALLBACK.selectTitle
      : result.reason === "mismatch" ? FALLBACK.mismatchTitle
      : (empty.title || FALLBACK.emptyTitle));
    var body = (named && named.body) || (result.reason === "unreadable" ? (empty.unreadable || FALLBACK.emptyUnreadable)
      : result.reason === "undeclared" ? FALLBACK.emptyUndeclared
      : result.reason === "select" ? FALLBACK.selectBody
      : result.reason === "mismatch" ? FALLBACK.mismatchBody
      : (empty.body || FALLBACK.emptyBody));
    var wrap = el("section", "creq creq-empty");
    wrap.setAttribute("data-element", (result.element && result.element.id) || "");
    wrap.setAttribute("data-state", "undefined");
    wrap.setAttribute("data-reason", result.reason);
    wrap.append(el("h3", "creq-title", title));
    wrap.append(el("p", "creq-intro", body));
    wrap.append(el("p", "creq-empty-next", empty.next_action || FALLBACK.emptyNext));
    wrap.append(el("p", "creq-empty-owner", empty.next_owner || FALLBACK.emptyOwner));
    if (result.reason === "mismatch" && result.expected) {
      wrap.append(el("p", "creq-note",
        "The register names " + result.expected.backtest + " on " + result.expected.asset +
        "; this page has " + (result.received.backtest || "no backtest") + " on " + (result.received.asset || "no asset") +
        " selected. No row is drawn, and no other backtest's requirements stand in."));
    }
    return wrap;
  }

  // --- Mount -------------------------------------------------------------
  // The panel is redrawn on every read and every selection, so the token lives on the host it is drawing into: a
  // slower read that finishes after a newer one is dropped, and one panel's redraw never cancels another's.
  async function mount(host, options) {
    if (!host) { return null; }
    var mine = (Number(host.getAttribute("data-creq-token")) || 0) + 1;
    host.setAttribute("data-creq-token", String(mine));
    host.textContent = "";
    host.append(el("p", "creq-loading", "Reading the component requirements\u2026"));
    var register = null;
    try { register = await read(); } catch (error) { register = null; }
    if (host.getAttribute("data-creq-token") !== String(mine)) { return null; }
    host.textContent = "";
    var result = evaluate(register, options);
    host.append(result.state === "defined" ? panel(result, register, options) : emptyPanel(result, register));
    return result;
  }

  // The register is read once per page load, and only when a panel is first drawn. A failed read is not cached,
  // so a later mount asks again rather than repeating an old refusal.
  function read() {
    if (!registry) {
      registry = fetch(REGISTER_URL, { cache: "no-store", credentials: "same-origin" })
        .then(function (response) {
          if (!response.ok) { throw new Error(REGISTER_URL + ": HTTP " + response.status); }
          return response.json();
        })
        .catch(function (error) { registry = null; throw error; });
    }
    return registry;
  }

  // --- Evaluation (no DOM, so the node test can call it) ----------------
  function byId(reports) {
    var map = {};
    (reports || []).forEach(function (report) {
      if (report && report.id) { map[report.id] = report; }
    });
    return map;
  }

  // A row is the worst of its readings. A dependency the page does not report is not a pass: it is unchecked,
  // which outranks nothing, so a partially visible row can never read ready.
  function evaluateRow(row, reports, register) {
    var readings = (row.deps || []).map(function (id) {
      var report = reports[id];
      return {
        id: id,
        read: Boolean(report),
        status: report ? (FROM_BUILD[report.status] || "unchecked") : "unchecked",
        label: report ? (report.label || id) : id
      };
    });
    var status = readings.length
      ? readings.reduce(function (worst, reading) {
          return ORDER.indexOf(reading.status) < ORDER.indexOf(worst) ? reading.status : worst;
        }, "ready")
      : "unchecked";
    // A decision is a different state, not a softer missing: the work cannot start until an owner chooses.
    if (row.decision && status === "missing") { status = "decision"; }
    var declared = words(register, status);
    return {
      id: row.id,
      requirement: row.requirement,
      status: status,
      label: declared.label || WORDS[status].label,
      word: declared.word || WORDS[status].word,
      decision: Boolean(row.decision),
      next: row.next || null,
      owner: owner(register, row.owner),
      readings: readings
    };
  }

  function summarise(rows) {
    var sum = { total: rows.length, ready: 0, open: 0, unchecked: 0, byStatus: {} };
    rows.forEach(function (row) {
      sum.byStatus[row.status] = (sum.byStatus[row.status] || 0) + 1;
      if (row.status === "ready") { sum.ready += 1; } else { sum.open += 1; }
      if (row.status === "unchecked") { sum.unchecked += 1; }
    });
    return sum;
  }

  // The register is the requirement set for one backtest of one asset. When nothing is selected, the panel asks for
  // a selection; when the selection names another backtest, this is no requirement set for it. Either way the panel
  // refuses before a row, a count or a tick is drawn, and it does not default to the first model it knows.
  function evaluate(register, options) {
    var opts = options || {};
    var element = opts.element || { id: null, title: "", kind: "" };
    var backtest = opts.backtest || null;
    var asset = opts.asset || null;
    if (!register || !register.elements) {
      return { state: "undefined", reason: "unreadable", element: element, rows: [] };
    }
    if (!backtest || !asset) {
      return { state: "undefined", reason: "select", element: element, rows: [] };
    }
    if (register.backtest !== backtest.id || register.asset !== asset) {
      return {
        state: "undefined",
        reason: "mismatch",
        element: element,
        rows: [],
        expected: { asset: register.asset, backtest: register.backtest },
        received: { asset: asset, backtest: backtest.id || null }
      };
    }
    var spec = register.elements[element.id];
    if (!spec || !spec.rows || !spec.rows.length) {
      return { state: "undefined", reason: "undeclared", element: element, rows: [] };
    }
    var reports = byId(opts.deps);
    var rows = spec.rows.map(function (row) { return evaluateRow(row, reports, register); });
    return {
      state: "defined",
      element: element,
      rows: rows,
      sum: summarise(rows),
      // The register may suppress the technical link where the panel already stands beside one.
      link: spec.link === false ? null : (register.evidence || null)
    };
  }

  // --- Public ------------------------------------------------------------
  var api = {
    url: REGISTER_URL,
    read: read,
    evaluate: evaluate,
    brief: brief,
    mount: mount
  };

  if (root) { root.ComponentRequirements = api; }
  // The node test needs the evaluation and the brief only; drawing needs a document.
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);
