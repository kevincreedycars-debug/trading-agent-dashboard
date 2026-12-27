/* The geometry of the private candle preview: what to draw and where, with nothing drawn here.

 * One tape (the M5 bars for one market and one session, bid and ask), the archived ladder levels for that
 * instrument, and one path from the Phase 22 artefact go in; a list of marks with pixel coordinates comes out. The
 * page draws them. Keeping the arithmetic here means a node test can hold the scale, the candles, the ladder lines
 * and the four marks to the numbers the artefacts carry, without a browser.

 * Nothing here invents a price: every level, entry, stop, target and exit is the one the artefact or the tape
 * states, and a mark the artefact does not carry is reported as missing rather than drawn at zero.
 */
(function (root) {
  "use strict";

  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function num(value) { return typeof value === "number" && isFinite(value); }

  /** The bid or ask bars of a tape, or an empty list: the tape's own m5 array, nothing re-sampled. */
  function barsOf(tape, side) {
    var list = tape && Object.prototype.toString.call(tape.m5) === "[object Array]" ? tape.m5 : [];
    var key = side === "ask" ? "ask" : "bid";
    return list.filter(function (bar) {
      return bar && bar[key] && num(bar[key].open) && num(bar[key].high) && num(bar[key].low) && num(bar[key].close);
    }).map(function (bar) {
      return {
        time: text(bar.time_utc),
        open: bar[key].open, high: bar[key].high, low: bar[key].low, close: bar[key].close
      };
    });
  }

  /** The ladder's prices for one instrument, as the committed snapshot marks them. */
  function ladderPrices(snapshot, symbol) {
    var instruments = snapshot && Object.prototype.toString.call(snapshot.instruments) === "[object Array]"
      ? snapshot.instruments : [];
    var found = instruments.filter(function (entry) { return text(entry.symbol) === text(symbol); })[0];
    var levels = found && Object.prototype.toString.call(found.levels) === "[object Array]" ? found.levels : [];
    return levels.filter(function (level) { return num(level.price); }).map(function (level) {
      return { price: level.price, label: text(level.label), role: text(level.role) };
    });
  }

  /**
   * The marks of one path, exactly as the artefact states them: the reclaim line, the reclaim formation's three
   * instants, the entry, the stop, the target and the exit. A field the artefact omits is null here.
   */
  function marksOf(path) {
    var reclaim = (path && path.reclaim) || {};
    return {
      line: num(path.line) ? path.line : null,
      entry: num(path.entry) ? path.entry : null,
      stop: num(path.stop) ? path.stop : null,
      target: num(path.target) ? path.target : null,
      exit: num(path.exit) ? path.exit : null,
      direction: text(path.direction),
      outcome: text(path.outcome),
      held_at_utc: text(reclaim.held_at_utc) || null,
      left_at_utc: text(reclaim.left_at_utc) || null,
      reclaimed_at_utc: text(reclaim.reclaimed_at_utc) || null,
      armed_at_utc: text(path.armed_at_utc) || null,
      fill_at_utc: text(path.fill_at_utc) || null,
      exit_at_utc: text(path.exit_at_utc) || null
    };
  }

  /**
   * The vertical extent the chart must cover: the session's own bars and the path's marks, with a little air. The
   * ladder does not set the scale: its 22 levels span a wide range, so drawing all of them would flatten a session
   * to a line. The ladder is drawn only where a level crosses this window, and the count of levels outside it is
   * reported beside the chart.
   */
  function extentOf(bars, marks) {
    var values = [];
    bars.forEach(function (bar) { values.push(bar.low, bar.high); });
    ["line", "entry", "stop", "target", "exit"].forEach(function (key) {
      if (marks && num(marks[key])) values.push(marks[key]);
    });
    if (!values.length) return null;
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    if (max === min) max = min + (Math.abs(min) * 0.0005 || 1);
    var pad = (max - min) * 0.04;
    return { min: min - pad, max: max + pad };
  }

  /**
   * The chart: a scale in a W x H box, every candle as open/high/low/close in pixels, the ladder lines, and the
   * marks. `layout` is { width, height, left, right, top, bottom } and everything is clamped to the plot.
   */
  function chartModel(input) {
    var source = input || {};
    var bars = source.bars || [];
    var marks = source.marks || {};
    var ladder = source.ladder || [];
    var layout = Object.assign({ width: 760, height: 340, left: 56, right: 92, top: 14, bottom: 24 }, source.layout || {});
    var plotW = layout.width - layout.left - layout.right;
    var plotH = layout.height - layout.top - layout.bottom;
    var extent = extentOf(bars, marks);
    if (!extent) return { layout: layout, extent: null, candles: [], ladder: [], marks: {}, yOf: null, xOf: null };
    var y = function (price) {
      return layout.top + plotH - ((price - extent.min) / (extent.max - extent.min)) * plotH;
    };
    var count = bars.length;
    var slot = count ? plotW / count : plotW;
    var x = function (index) { return layout.left + slot * (index + 0.5); };

    var candles = bars.map(function (bar, index) {
      return {
        time: bar.time,
        x: x(index),
        openY: y(bar.open), highY: y(bar.high), lowY: y(bar.low), closeY: y(bar.close),
        high: bar.high, low: bar.low,
        colour: bar.close >= bar.open ? "#246b48" : "#a53030",
        bodyTop: Math.min(y(bar.open), y(bar.close)),
        bodyHeight: Math.max(1, Math.abs(y(bar.open) - y(bar.close))),
        width: Math.max(1, slot * 0.62)
      };
    });

    var ladderLines = ladder.filter(function (level) {
      return level.price >= extent.min && level.price <= extent.max;
    }).map(function (level) {
      return { price: level.price, label: level.label, role: level.role, y: y(level.price) };
    });

    // A mark sits on the first bar at or after its own instant, so the formation is read against the candle it
    // happened on; a mark before the first bar or after the last is clamped to the edge and flagged by onTape.
    var indexAt = function (iso) {
      if (!iso || !count) return null;
      for (var i = 0; i < count; i += 1) {
        if (bars[i].time >= iso) return i;
      }
      return null;
    };
    var mark = function (key, iso, price, tone) {
      if (!num(price)) return { present: false, key: key, price: null, tone: tone };
      var index = indexAt(iso);
      return {
        present: true, key: key, price: price, tone: tone, at: iso || null,
        x: index === null ? layout.left : x(index),
        y: y(price),
        inRange: price >= extent.min && price <= extent.max,
        onTape: index !== null
      };
    };

    return {
      layout: layout,
      extent: extent,
      candles: candles,
      ladder: ladderLines,
      ladderTotal: ladder.length,
      marks: {
        target: mark("target", marks.armed_at_utc, marks.target, "target"),
        entry: mark("entry", marks.fill_at_utc || marks.reclaimed_at_utc, marks.entry, "entry"),
        stop: mark("stop", marks.armed_at_utc, marks.stop, "stop"),
        exit: mark("exit", marks.exit_at_utc, marks.exit, "exit"),
        held: mark("held", marks.held_at_utc, marks.line, "held"),
        left: mark("left", marks.left_at_utc, marks.line, "left"),
        reclaimed: mark("reclaimed", marks.reclaimed_at_utc, marks.line, "reclaimed")
      },
      yOf: y,
      xOf: x
    };
  }

  var api = {
    barsOf: barsOf,
    ladderPrices: ladderPrices,
    marksOf: marksOf,
    extentOf: extentOf,
    chartModel: chartModel
  };

  if (root) { root.PrivateReplayModel = api; }
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);
