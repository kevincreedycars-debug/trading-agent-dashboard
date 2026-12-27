/* The page of the private candle replay.

 * It reads three things and nothing else: the authorisation record from the loopback server, the committed Phase 22
 * artefact and the committed ladder snapshot. A tape is asked for only when the reader presses Draw, and it comes
 * from the loopback server, which refuses unless the authorisation permits it, the session is one of the 41
 * ladder-eligible ones and the tape's digest matches the accepted package manifest. A refusal is printed as a
 * refusal; no candle is drawn for a session the server does not serve.
 */
(function () {
  "use strict";

  var API = "/private-preview";
  var PHASE22 = "../../data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json";
  var LADDER = "../../data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json";
  var MARKET_LABEL = { EURUSD: "EUR/USD", XAUUSD: "Gold (XAU/USD)", NAS100: "Nasdaq (NAS100)", BTCUSD: "BTC/USD" };
  var LADDER_SYMBOL = { EURUSD: "EURUSD", XAUUSD: "XAUUSD", NAS100: "US100.cash", BTCUSD: "BTCUSD" };
  var RULE_LABEL = { documented_reclaim_5r: "Full L2L 5R", documented_reclaim_3r: "Half L2L 3R" };
  var SVG_NS = "http://www.w3.org/2000/svg";

  var state = { phase22: null, ladder: null, authorisation: null, paths: [], market: "EURUSD", date: null, rule: null };

  function el(tag, content, parent, cls) {
    var node = document.createElement(tag);
    if (content !== undefined && content !== null) node.append(document.createTextNode(String(content)));
    if (cls) node.className = cls;
    if (parent) parent.append(node);
    return node;
  }
  function svg(tag, attrs, parent) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });
    if (parent) parent.append(node);
    return node;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function obj(value) { return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {}; }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function priceWords(value) {
    if (typeof value !== "number" || !isFinite(value)) return "\u2014";
    var size = Math.abs(value);
    if (size >= 1000) return value.toFixed(1);
    if (size >= 100) return value.toFixed(2);
    if (size >= 10) return value.toFixed(3);
    return value.toFixed(5);
  }
  function stamp(iso) { return text(iso).replace("T", " ").replace("Z", "Z"); }

  function json(url) {
    return fetch(url, { cache: "no-store" }).then(function (response) {
      return response.text().then(function (raw) {
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (error) { parsed = null; }
        if (parsed) return { ok: response.ok, status: response.status, body: parsed };
        // A host that does not serve the loopback endpoints answers with a page, not JSON: say so in words rather
        // than letting a parse error surface, and draw nothing.
        return {
          ok: false,
          status: response.status,
          body: {
            ok: false,
            error: response.status === 404
              ? url + " is not served on this host. The private preview runs on loopback only: npm run preview:private-replay."
              : url + " answered HTTP " + response.status + "."
          }
        };
      });
    });
  }

  function setStatus(word, tone) {
    var node = document.getElementById("prStatus");
    node.textContent = word;
    if (tone) node.setAttribute("data-tone", tone); else node.removeAttribute("data-tone");
  }

  function renderAuthorisation(view) {
    var host = document.getElementById("prAuthorisation");
    clear(host);
    if (!view || !view.ok) {
      el("h2", "Authorisation", host);
      el("p", (view && view.error) || "the authorisation record could not be read", host, "pr-note");
      return;
    }
    var record = obj(view.authorisation);
    var probe = obj(view.probe);
    el("h2", "Authorisation", host);
    el("p", "Instruction of " + text(obj(record.instruction).given_on) + ": \u201c" + text(obj(record.instruction).quoted) + "\u201d",
      host, "pr-note");
    el("p", "Binds " + text(obj(record.permits).bind) + " \u00b7 markets " + arr(obj(record.permits).markets).join(", ") +
      " \u00b7 sessions " + text(obj(record.permits).first_session) + " to " + text(obj(record.permits).last_session) +
      " (" + text(obj(record.permits).sessions) + ", the ladder's own eligible set).", host, "pr-note");
    el("p", "Private store: " + (probe.store_present ? "present" : "not on this machine") +
      " \u00b7 package manifest " + (probe.manifest_present
        ? (probe.manifest_digest_matches ? "matches its accepted digest" : "does not match its accepted digest")
        : "not present") +
      " \u00b7 tapes directory " + (probe.tapes_directory_present ? "present" : "not present") + ".", host, "pr-note");
    el("p", "Nothing here is published or committed: the candles are a private local research copy, the ladder is the " +
      "committed snapshot, and the server refuses a tape outside these sessions.", host, "pr-note");
  }

  function fillSelect(id, values, labelOf) {
    var node = document.getElementById(id);
    clear(node);
    values.forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = labelOf(value);
      node.append(option);
    });
  }

  function pathsFor(market, rule) {
    var source = arr(obj(state.phase22.l2l_simulation).sources).filter(function (row) { return text(row.role) === "primary"; })[0];
    var rules = obj(obj(source).rules);
    var rows = obj(rules[rule]);
    var scoped = obj(obj(rows.markets)[market]);
    return arr(scoped.paths).filter(function (path) { return path && path.filled === true; });
  }

  function refreshSelection() {
    state.market = document.getElementById("prMarket").value;
    state.date = document.getElementById("prDate").value;
    state.rule = document.getElementById("prRule").value;
    state.paths = pathsFor(state.market, state.rule).filter(function (path) { return path.date === state.date; });
    var trade = document.getElementById("prTrade");
    clear(trade);
    if (!state.paths.length) {
      var none = document.createElement("option");
      none.value = "";
      none.textContent = "no filled trade for this session";
      trade.append(none);
    } else {
      state.paths.forEach(function (path, index) {
        var option = document.createElement("option");
        option.value = String(index);
        option.textContent = text(path.direction) + " @ " + priceWords(path.line) + " \u00b7 " + text(path.outcome);
        trade.append(option);
      });
    }
    document.getElementById("prSelection").textContent =
      MARKET_LABEL[state.market] + " " + state.date + " \u00b7 " + RULE_LABEL[state.rule] + " \u00b7 " +
      (state.paths.length ? state.paths.length + " filled trade(s) on this session" : "no filled trade on this session");
    document.getElementById("prLoad").disabled = !state.paths.length;
  }

  window.addEventListener("DOMContentLoaded", function () {
    var model = window.PrivateReplayModel;
    Promise.all([
      json(API + "/authorisation"),
      json(PHASE22),
      json(LADDER)
    ]).then(function (loaded) {
      state.authorisation = loaded[0].body;
      state.phase22 = loaded[1].body;
      state.ladder = loaded[2].body;
      renderAuthorisation(state.authorisation);
      setStatus(state.authorisation && state.authorisation.ok
        ? "Authorisation read. The ladder and the Phase 22 paths are the committed artefacts; a tape is served only by " +
            "the loopback server."
        : "No authorisation: " + text(obj(state.authorisation).error));
      var l2l = obj(obj(state.phase22).l2l_simulation);
      var eligible = obj(l2l.eligible_sessions);
      var rules = Object.keys(RULE_LABEL);
      var markets = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
      var dates = [];
      markets.forEach(function (market) {
        rules.forEach(function (rule) {
          pathsFor(market, rule).forEach(function (path) {
            if (dates.indexOf(path.date) < 0) dates.push(path.date);
          });
        });
      });
      dates.sort();
      fillSelect("prMarket", markets, function (value) { return MARKET_LABEL[value]; });
      fillSelect("prDate", dates, function (value) { return value; });
      fillSelect("prRule", rules, function (value) { return RULE_LABEL[value]; });
      document.getElementById("prDate").value = dates[0] || text(eligible.first);
      refreshSelection();
      ["prMarket", "prDate", "prRule", "prTrade"].forEach(function (id) {
        document.getElementById(id).addEventListener("change", refreshSelection);
      });
      document.getElementById("prLoad").addEventListener("click", function () { draw(model); });
    }).catch(function (error) {
      setStatus("The preview could not read its artefacts (" + error.message + "). Nothing is drawn.", "error");
    });
  });

  function draw(model) {
    if (!model) return;
    var index = Number.parseInt(document.getElementById("prTrade").value || "0", 10);
    var path = state.paths[index];
    if (!path) return;
    setStatus("Asking the loopback server for " + state.market + " " + state.date + "\u2026");
    json(API + "/tape?market=" + encodeURIComponent(state.market) + "&date=" + encodeURIComponent(state.date))
      .then(function (answer) {
        if (!answer.ok || !obj(answer.body).ok) {
          var body = obj(answer.body);
          setStatus("Refused: " + text(body.code) + " \u2014 " + text(body.error), "error");
          renderRefusal(body);
          return;
        }
        var tape = obj(obj(answer.body).tape);
        var bars = model.barsOf(tape, "bid");
        var ladder = model.ladderPrices(state.ladder, LADDER_SYMBOL[state.market]);
        var marks = model.marksOf(path);
        var chart = model.chartModel({ bars: bars, ladder: ladder, marks: marks });
        renderChart(chart);
        renderTapeNote(tape, answer.body, bars.length, ladder.length, chart.ladder.length);
        renderPath(path);
        setStatus("Drawn: " + bars.length + " M5 bid candles from the private copy, " + chart.ladder.length +
          " of the snapshot's " + ladder.length + " ladder levels crossing this session, and the path's own marks. " +
          "Digest verified against the accepted manifest.");
      }).catch(function (error) {
        setStatus("The tape could not be read (" + error.message + ").", "error");
      });
  }

  function renderRefusal(body) {
    var host = document.getElementById("prChart");
    clear(host);
    el("p", "Refused: " + text(body.code) + " \u2014 " + text(body.error), host, "pr-note");
    var detail = obj(body.detail);
    if (Object.keys(detail).length) el("p", JSON.stringify(detail), host, "pr-note");
    clear(document.getElementById("prPath"));
    document.getElementById("prTape").textContent = "No tape was served, so no candle is drawn.";
  }

  function renderTapeNote(tape, answer, bars, levelsInSnapshot, levelsDrawn) {
    document.getElementById("prTape").textContent =
      "Tape: " + text(tape.symbol) + " " + text(tape.date) + ", source " + text(tape.source) + ", " + text(tape.bars_present) +
      " of " + text(tape.bars_expected) + " bars, window " + stamp(tape.window_start_utc) + " to " + stamp(tape.window_end_utc) +
      ", gaps " + arr(tape.gaps).length + " (max " + text(tape.max_gap_minutes) + " min). " + bars +
      " bid candles drawn; " + levelsDrawn + " of the snapshot's " + levelsInSnapshot +
      " ladder levels cross this session and are drawn, the rest sit outside its range. Tape digest " +
      text(obj(obj(answer).digest).actual).slice(0, 16) + "\u2026 verified against the accepted package manifest " +
      text(obj(obj(answer).manifest).sha256).slice(0, 16) + "\u2026";
  }

  function renderChart(chart) {
    var host = document.getElementById("prChart");
    clear(host);
    if (!chart.extent) {
      el("p", "The tape carries no bar to draw.", host, "pr-note");
      return;
    }
    var layout = chart.layout;
    var node = svg("svg", {
      viewBox: "0 0 " + layout.width + " " + layout.height, role: "img", focusable: "false",
      "aria-label": "M5 candles with the ladder levels, the reclaim formation, entry, stop and target"
    }, host);
    var plotLeft = layout.left, plotRight = layout.width - layout.right;
    var plotTop = layout.top, plotBottom = layout.height - layout.bottom;

    // The ladder: every level the snapshot marks that falls inside the drawn range, labelled at the right edge.
    chart.ladder.forEach(function (level) {
      svg("line", { x1: plotLeft, x2: plotRight, y1: level.y, y2: level.y, stroke: "#b8841a",
        "stroke-width": 0.8, "stroke-dasharray": "3 3", opacity: 0.75 }, node);
      var label = svg("text", { x: plotRight + 4, y: level.y + 3, "font-size": 8, fill: "#8a6413",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      label.textContent = priceWords(level.price);
    });

    // The path's marks: three horizontal rules - target, entry and stop. The entry label sits below its rule so it
    // cannot collide with the stop's, which sits above.
    [["target", "#246b48", "4 3", -3], ["entry", "#1d3557", "none", 9], ["stop", "#a53030", "4 3", -3]]
      .forEach(function (rule) {
        var mark = chart.marks[rule[0]];
        if (!mark || !mark.present) return;
        svg("line", { x1: plotLeft, x2: plotRight, y1: mark.y, y2: mark.y, stroke: rule[1], "stroke-width": 1.2,
          "stroke-dasharray": rule[2] }, node);
        var label = svg("text", { x: plotRight + 4, y: mark.y + rule[3], "font-size": 8.5, fill: rule[1],
          "text-anchor": "end", "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
        label.textContent = rule[0] + " " + priceWords(mark.price);
      });

    // The reclaim formation: held, left, reclaimed, each on the candle it happened on.
    [["held", "#6d675d"], ["left", "#a53030"], ["reclaimed", "#1d3557"]].forEach(function (pair) {
      var mark = chart.marks[pair[0]];
      if (!mark || !mark.present) return;
      svg("line", { x1: mark.x, x2: mark.x, y1: plotTop, y2: plotBottom, stroke: pair[1], "stroke-width": 0.9,
        "stroke-dasharray": "2 3", opacity: 0.8 }, node);
      var label = svg("text", { x: mark.x, y: plotBottom - 4, "font-size": 7.5, fill: pair[1], "text-anchor": "middle",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      label.textContent = pair[0];
    });

    chart.candles.forEach(function (candle) {
      svg("line", { x1: candle.x, x2: candle.x, y1: candle.highY, y2: candle.lowY, stroke: candle.colour,
        "stroke-width": 0.9 }, node);
      svg("rect", { x: (candle.x - candle.width / 2).toFixed(2), y: candle.bodyTop.toFixed(2),
        width: candle.width.toFixed(2), height: candle.bodyHeight.toFixed(2), fill: candle.colour, opacity: 0.9 }, node);
    });

    var exitMark = chart.marks.exit;
    if (exitMark && exitMark.present) {
      svg("circle", { cx: exitMark.x, cy: exitMark.y, r: 3.2, fill: "#171612" }, node);
      var exitLabel = svg("text", { x: exitMark.x + 6, y: exitMark.y - 5, "font-size": 8.5, fill: "#171612",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      exitLabel.textContent = "exit " + priceWords(exitMark.price);
    }

    // The axes: the drawn price range on the left, the first and last bar's time at the feet.
    [[chart.extent.max, plotTop + 8], [chart.extent.min, plotBottom]].forEach(function (pair) {
      var label = svg("text", { x: 4, y: pair[1], "font-size": 8.5, fill: "#6d675d",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      label.textContent = priceWords(pair[0]);
    });
    if (chart.candles.length) {
      var first = chart.candles[0];
      var last = chart.candles[chart.candles.length - 1];
      var firstLabel = svg("text", { x: plotLeft, y: layout.height - 6, "font-size": 8.5, fill: "#6d675d",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      firstLabel.textContent = text(first.time).slice(11, 16) + " UTC";
      var lastLabel = svg("text", { x: plotRight, y: layout.height - 6, "font-size": 8.5, fill: "#6d675d",
        "text-anchor": "end", "font-family": "IBM Plex Mono, Consolas, monospace" }, node);
      lastLabel.textContent = text(last.time).slice(11, 16) + " UTC";
    }
  }

  function renderPath(path) {
    var host = document.getElementById("prPath");
    clear(host);
    var reclaim = obj(path.reclaim);
    var rows = [
      ["Direction", text(path.direction)],
      ["Reclaim line", priceWords(path.line)],
      ["Reclaim formation", "held " + stamp(reclaim.held_at_utc) + " \u00b7 left " + stamp(reclaim.left_at_utc) +
        " \u00b7 reclaimed " + stamp(reclaim.reclaimed_at_utc)],
      ["Armed", stamp(path.armed_at_utc)],
      ["Entry", priceWords(path.entry) + " \u00b7 filled " + stamp(path.fill_at_utc)],
      ["Stop", priceWords(path.stop)],
      ["Target", priceWords(path.target)],
      ["Exit", text(path.outcome) + " \u00b7 " + priceWords(path.exit) + " \u00b7 " + stamp(path.exit_at_utc)],
      ["Held", text(path.candles_held) + " candles"],
      ["Net R", text(path.r_net)]
    ];
    var table = el("table", null, host);
    var body = el("tbody", null, table);
    rows.forEach(function (row) {
      var tr = el("tr", null, body);
      var head = el("th", row[0], tr);
      head.setAttribute("scope", "row");
      el("td", row[1], tr);
    });
  }
})();
