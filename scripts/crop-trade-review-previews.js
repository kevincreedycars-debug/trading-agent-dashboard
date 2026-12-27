#!/usr/bin/env node
// The images a Daily Trade Review preview is read from: one numbered, full-width list of files that are inside the
// reader's limits.
//
// Why this exists. A full-page shot of the review's mail body is one PNG about 9,000 px tall, and a reader that refuses
// an image over 4,000 px on either side answers the whole preview with one error and no picture at all. The limits are
// the reader's, not this tool's: 4,000 px on either side is a hard ceiling an image is rejected for, and 2,000 px is
// the longest section worth handing over, because a section is read at native resolution and 2,000 rows of the 2x shot
// the mail is taken at is 1,000 CSS px of the mail - a screenful and a half, every line still legible. So the work is
// not to shrink the shot but to cut it where nothing is drawn.
//
// What it does, for every image named on the command line, in the order named:
//   1. reads the PNG's own header for its width and height, so the dimensions come from the bytes and never from a
//      browser that would have to decode the whole image before it could say. An image already inside the limits is
//      handed on exactly as it is, uncopied and uncut;
//   2. splits a taller image into numbered sections of the full width, each no taller than --max-height, cutting on a
//      row that holds no ink (the same luminance test crop-tall.js used: quiet across its width and light), so no line
//      of text is sliced. A cut that finds no quiet row still cuts at the cap rather than going over it, and says so;
//   3. reads every written file's header back and rejects it if either side is over --max-side, if it is taller than
//      --max-height, or if its width is not the source's own - a section is full width or it is not a section;
//   4. writes the list: previews.txt, absolute paths in reading order and nothing else in the file, beside previews.json,
//      which records each source, each section's rows on that source, and anything rejected.
//
// The source images are never written to, moved or renamed. If any image or any section is rejected, previews.txt is
// not written and any older one in the folder is removed: a partial or a stale list is worse than a stated failure.
//
// Usage:
//   node scripts/crop-trade-review-previews.js --out <dir> <image.png> [<image.png> ...]
//   node scripts/crop-trade-review-previews.js --out <dir> --max-height 2000 --max-side 4000 <image.png> ...
//   node scripts/crop-trade-review-previews.js --help
//
// Exit codes: 0 every image named is on the list and inside both limits, 1 one image or section was rejected, 2 the
// command line was wrong.
const fs = require("node:fs");
const path = require("node:path");

// The reader's hard ceiling: an image over this on either side is refused before it is looked at, so no file named on
// the list may carry it. 4,000 px is the number the preview workflow kept hitting on the phone shot of the mail.
const DEFAULT_MAX_SIDE = 4000;
// The longest section of a tall image: 2,000 rows at the 2x density the shots are taken at is 1,000 CSS px of the
// mail, which is a screenful and a half and stays legible at native resolution.
const DEFAULT_MAX_HEIGHT = 2000;
// A cut may not leave a shorter section than this: a sliver of one line is not a preview, and a reader cannot tell
// which part of the mail it belongs to.
const MIN_SECTION = 500;
// Blank rows kept above the first row of ink and below the last, so a section's first line is not flush to its edge.
// crop-tall.js kept the same 16 rows, and the trim is what makes the first section's paragraphs readable.
const TRIM_ROWS = 16;

const USAGE = [
  "Usage:",
  "  node scripts/crop-trade-review-previews.js --out <dir> [options] <image.png> [<image.png> ...]",
  "",
  "  --out <dir>         where the numbered sections, previews.txt and previews.json are written",
  `  --max-height <px>   the tallest a section may be (default ${DEFAULT_MAX_HEIGHT})`,
  `  --max-side <px>     the hard ceiling on either side of any file on the list (default ${DEFAULT_MAX_SIDE})`,
  "  --help              print this text",
  "",
  "The images are taken in the order they are named, and that order is the reading order the list keeps: pass the mail",
  "at 700 px, the mail at 375 px, then any pages, so the list reads the way the mail is read.",
  "Exit 0 when every image is on the list and inside both limits, 1 when anything was rejected, 2 on a bad command line."
].join("\n");

class UsageError extends Error {}

function parseArgs(argv = []) {
  const options = { out: null, maxHeight: DEFAULT_MAX_HEIGHT, maxSide: DEFAULT_MAX_SIDE, images: [], help: false };
  const positive = (token, value) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) throw new UsageError(`${token} ${value} is not a whole number of pixels.`);
    return number;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    const take = () => {
      const value = next();
      if (value === undefined || String(value).startsWith("--")) throw new UsageError(`${token} needs a value.`);
      return String(value);
    };
    switch (token) {
      case "--help":
      case "-h":
        options.help = true;
        break;
      case "--out":
        options.out = path.resolve(take());
        break;
      case "--max-height":
        options.maxHeight = positive(token, take());
        break;
      case "--max-side":
        options.maxSide = positive(token, take());
        break;
      default:
        if (token.startsWith("--")) throw new UsageError(`${token} is not an option this tool knows.`);
        options.images.push(token);
    }
  }
  if (options.maxHeight > options.maxSide) throw new UsageError(`a ${options.maxHeight} px section cannot be inside a ${options.maxSide} px ceiling.`);
  if (!options.help && !options.out) throw new UsageError("the command line names no folder to write the list to: --out <dir>.");
  if (!options.help && !options.images.length) throw new UsageError("the command line names no image.");
  return options;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The dimensions of a PNG, read from the file itself: the signature, then the IHDR chunk's two 32-bit big-endian
// lengths at bytes 16 and 20. Twenty-four bytes of header and no decode, so a 9,000 px shot is measured in the time it
// takes to open a file - and an image that is not a PNG is refused by name rather than by whatever a decoder makes of
// it. This is the reading that decides whether a file is handed on as it is, so it may not be a guess.
function pngSize(file) {
  const name = path.basename(file);
  const handle = fs.openSync(file, "r");
  const header = Buffer.alloc(24);
  try {
    const read = fs.readSync(handle, header, 0, 24, 0);
    if (read < 24) throw new Error(`${name} is ${read} bytes long: too short to hold a PNG header.`);
  } finally {
    fs.closeSync(handle);
  }
  if (!header.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`${name} is not a PNG: the file does not open with the PNG signature.`);
  if (header.toString("ascii", 12, 16) !== "IHDR") throw new Error(`${name} is not a PNG: the first chunk is not IHDR.`);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

// Where to cut one image, given the row analysis. `blank[y]` is 1 when row y holds no ink: quiet across its whole
// width and light, the test crop-tall.js used. The plan is pure - no pixels, no browser - so the rules below are
// tested on synthetic rows rather than only on whatever the day's screenshots happen to contain.
//
// The three promises:
//   - no section is taller than maxHeight. crop-tall.js searched forward from its target for a quiet row and so could
//     hand over 2,052 px or 2,268 px sections under a 2,000 px cap; here the forward search stops at the cap and a cut
//     that cannot find a quiet row inside it falls back to a row before the target, and then to the target itself;
//   - the sections cover the image from its first row of ink to its last, contiguous and without overlap: the only rows
//     left out are the trimmed margins above and below, and every one of them is proved to hold no ink;
//   - no section is a sliver (minSection), because the height is spread evenly over the sections it needs rather than
//     filled to the cap and a remainder left at the end.
function planSections({
  height,
  blank,
  maxHeight = DEFAULT_MAX_HEIGHT,
  minSection = MIN_SECTION,
  trim = TRIM_ROWS
} = {}) {
  if (!Number.isInteger(height) || height <= 0) throw new Error(`a plan needs a whole, positive height of rows, not ${height}.`);
  if (!blank || blank.length !== height) throw new Error(`the ink test covers ${blank ? blank.length : 0} of ${height} rows.`);
  if (!Number.isInteger(maxHeight) || maxHeight <= 0) throw new Error(`a section may not be capped at ${maxHeight} px.`);
  if (!Number.isInteger(minSection) || minSection < 0 || minSection * 2 > maxHeight) throw new Error(`a ${minSection} px shortest section does not fit twice under a ${maxHeight} px cap.`);

  const isBlank = row => blank[row] === 1;
  const quiet = row => isBlank(row) && isBlank(Math.min(row + 1, height - 1));
  // An image with nothing drawn on it has no first row of ink to trim to: it is cut by the cap alone.
  const inkless = !blank.some(row => row !== 1);
  let firstInk = 0;
  while (firstInk < height - 1 && isBlank(firstInk)) firstInk += 1;
  let lastInk = height - 1;
  while (lastInk > 0 && isBlank(lastInk)) lastInk -= 1;
  const top = inkless ? 0 : Math.max(0, firstInk - trim);
  const bottom = inkless ? height : Math.min(height, lastInk + trim + 1);

  const cuts = [top];
  while (bottom - cuts[cuts.length - 1] > maxHeight) {
    const from = cuts[cuts.length - 1];
    const remaining = bottom - from;
    // Evenly, so the last section is a section and not the remainder of one.
    const partsLeft = Math.ceil(remaining / maxHeight);
    const target = Math.round(from + remaining / partsLeft);
    // The window a cut may sit in, and it is a promise on both sides: the section it closes may not be taller than the
    // cap nor shorter than the shortest section, and neither may anything the cut leaves behind - which is what stops
    // a long stretch of table rules, where the cut has to drift to reach a quiet row, from leaving a 244 px tail under
    // a 2,000 px cap. Measured on the 2026-12-26 phone shot of the mail: 244 px of a 750 px-wide image is three lines.
    const lowest = from + minSection;
    const highest = Math.min(from + maxHeight, bottom - minSection);
    const preferred = Math.min(Math.max(target, lowest), Math.max(highest, lowest));
    let cut = -1;
    for (let row = preferred; row <= Math.max(highest, lowest); row += 1) {
      if (quiet(row)) { cut = row; break; }
    }
    if (cut < 0) {
      for (let row = preferred - 1; row >= lowest; row -= 1) {
        if (quiet(row)) { cut = row; break; }
      }
    }
    // No quiet row anywhere in the window: the cap wins, the cut takes the preferred row, and the section's own record
    // says it was cut through ink rather than on paper.
    if (cut < 0) cut = preferred;
    cuts.push(cut);
  }
  cuts.push(bottom);

  const sections = [];
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const sectionTop = cuts[index];
    const sectionBottom = cuts[index + 1];
    sections.push({
      top: sectionTop,
      bottom: sectionBottom,
      height: sectionBottom - sectionTop,
      // The first section begins at the trimmed margin; every other one begins on the row it was cut on, and that row
      // holds no ink or the cut went through a line and the record says so.
      cut_on_blank_row: index === 0 ? null : isBlank(sectionTop)
    });
  }

  for (const section of sections) {
    if (section.height > maxHeight) throw new Error(`a ${section.height} px section was planned under a ${maxHeight} px cap.`);
    if (section.height <= 0) throw new Error("a section was planned with no rows in it.");
    // A short image is one section whatever its height; once an image is cut, no section may be a sliver.
    if (sections.length > 1 && section.height < minSection) throw new Error(`a ${section.height} px section was planned, under the ${minSection} px shortest section.`);
  }
  const covered = sections[0].top === top
    && sections[sections.length - 1].bottom === bottom
    && sections.every((section, index) => index === 0 || section.top === sections[index - 1].bottom);
  if (!covered) throw new Error("the sections do not cover the image's ink from the first row to the last without a gap.");
  const dropped = [];
  for (let row = 0; row < top; row += 1) if (!isBlank(row)) dropped.push(row);
  for (let row = bottom; row < height; row += 1) if (!isBlank(row)) dropped.push(row);
  if (dropped.length) throw new Error(`the trim would have dropped ${dropped.length} row(s) that hold ink, the first at row ${dropped[0]}.`);

  return {
    inkless,
    ink_rows: inkless ? null : [firstInk, lastInk],
    rows_kept: [top, bottom - 1],
    rows_dropped: { top, bottom: height - bottom },
    sections
  };
}

// One tall source, cut: the browser decodes the PNG and answers with the ink test per row, Node plans the cuts, the
// browser cuts and encodes the sections, and every written file's own header is read back before it may be listed.
// The ink test is crop-tall.js's, unchanged: a row is blank when its luminance spread is at most 30 levels across the
// width and its mean is at least 200.
async function splitOne(page, { source, size, id }, { outDir, maxHeight, maxSide, rejected }) {
  const bytes = fs.readFileSync(source).toString("base64");
  const analysis = await page.evaluate(async ({ id, bytes }) => {
    window.__previewCanvases = window.__previewCanvases || {};
    const image = new Image();
    image.src = "data:image/png;base64," + bytes;
    await image.decode();
    const width = image.width;
    const height = image.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, width, height).data;
    const blank = new Array(height);
    for (let y = 0; y < height; y += 1) {
      let lo = 255;
      let hi = 0;
      let sum = 0;
      const row = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const i = row + x * 4;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < lo) lo = lum;
        if (lum > hi) hi = lum;
        sum += lum;
      }
      // A cut row must be quiet (no glyph, no rule: an empty row still spans two background colours, page and card,
      // which costs about 14 luminance levels) and light (a solid ink band is quiet too).
      blank[y] = hi - lo <= 30 && sum / width >= 200 ? 1 : 0;
    }
    // Kept on the page so the sections are cut from this decode rather than from a second one.
    window.__previewCanvases[id] = canvas;
    return { width, height, blank };
  }, { id, bytes });

  if (analysis.width !== size.width || analysis.height !== size.height) {
    throw new Error(`${path.basename(source)}: the browser decoded ${analysis.width}x${analysis.height} where the file's header states ${size.width}x${size.height}.`);
  }
  const plan = planSections({ height: analysis.height, blank: analysis.blank, maxHeight });
  const total = plan.sections.length;
  const sliced = await page.evaluate(async ({ id, sections }) => {
    const canvas = window.__previewCanvases[id];
    const width = canvas.width;
    const out = [];
    for (const section of sections) {
      const height = section.bottom - section.top;
      const slice = document.createElement("canvas");
      slice.width = width;
      slice.height = height;
      slice.getContext("2d").drawImage(canvas, 0, section.top, width, height, 0, 0, width, height);
      out.push({ top: section.top, height, url: slice.toDataURL("image/png") });
    }
    delete window.__previewCanvases[id];
    return out;
  }, { id, sections: plan.sections });

  const stem = path.basename(source, path.extname(source));
  const sections = [];
  let verified = true;
  sliced.forEach((crop, index) => {
    const file = path.join(outDir, `${stem}-part${index + 1}of${total}.png`);
    fs.writeFileSync(file, Buffer.from(crop.url.slice(crop.url.indexOf(",") + 1), "base64"));
    // Read back what was actually written: the file on disk is what a reader is handed, so its own header is the only
    // dimension worth believing.
    const written = pngSize(file);
    const problems = [];
    if (written.width !== size.width) problems.push(`it is ${written.width} px wide where the source is ${size.width}`);
    if (written.width > maxSide) problems.push(`its width is over the ${maxSide} px ceiling`);
    if (written.height > maxSide) problems.push(`its height is over the ${maxSide} px ceiling`);
    if (written.height > maxHeight) problems.push(`it is taller than the ${maxHeight} px cap`);
    if (written.height !== crop.height) problems.push(`it states ${written.height} rows where ${crop.height} were cut`);
    if (problems.length) {
      verified = false;
      rejected.push({ source, part: index + 1, of: total, file, reason: problems.join("; ") });
    }
    sections.push({
      file,
      part: index + 1,
      of: total,
      width: written.width,
      height: written.height,
      rows: [crop.top, crop.top + crop.height - 1],
      cut_on_blank_row: plan.sections[index].cut_on_blank_row,
      verified: problems.length === 0
    });
  });

  return {
    source,
    width: size.width,
    height: size.height,
    split: true,
    ink_rows: plan.ink_rows,
    rows_kept: plan.rows_kept,
    rows_dropped: plan.rows_dropped,
    sections,
    verified
  };
}

// Every image named, in the order named: what already fits is listed exactly as it is, what is tall is cut into
// sections, and the list is written only when nothing at all was rejected.
async function cropPreviews({ images = [], out, maxHeight = DEFAULT_MAX_HEIGHT, maxSide = DEFAULT_MAX_SIDE } = {}) {
  if (!out) throw new Error("cropPreviews needs the folder to write the list to.");
  const outDir = path.resolve(out);
  fs.mkdirSync(outDir, { recursive: true });
  const rejected = [];
  const slots = new Array(images.length).fill(null);
  const pending = [];

  images.forEach((image, index) => {
    const source = path.resolve(image);
    if (!fs.existsSync(source)) {
      rejected.push({ source, reason: "the image does not exist" });
      return;
    }
    let size;
    try {
      size = pngSize(source);
    } catch (error) {
      rejected.push({ source, reason: error.message });
      return;
    }
    if (size.width > maxSide) {
      // Cutting makes a tall image short; it cannot make a wide one narrow, so a source this wide is refused here
      // rather than cut into sections that no reader would take either.
      rejected.push({ source, width: size.width, height: size.height, reason: `the source is ${size.width} px wide, over the ${maxSide} px ceiling` });
      return;
    }
    if (size.height <= maxHeight) {
      const fitsBothSides = size.height <= maxSide;
      if (!fitsBothSides) rejected.push({ source, width: size.width, height: size.height, reason: `the source is over the ${maxSide} px ceiling` });
      slots[index] = {
        source,
        width: size.width,
        height: size.height,
        split: false,
        ink_rows: null,
        rows_kept: [0, size.height - 1],
        rows_dropped: { top: 0, bottom: 0 },
        sections: [{
          file: source,
          part: 1,
          of: 1,
          width: size.width,
          height: size.height,
          rows: [0, size.height - 1],
          cut_on_blank_row: null,
          verified: fitsBothSides
        }],
        verified: fitsBothSides
      };
      return;
    }
    pending.push({ index, source, size });
  });

  if (pending.length) {
    // The browser is only needed for an image that has to be cut, and one browser serves every one of them.
    const { chromium } = require("playwright");
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      for (const item of pending) {
        slots[item.index] = await splitOne(
          page,
          { source: item.source, size: item.size, id: `source-${item.index}` },
          { outDir, maxHeight, maxSide, rejected }
        );
      }
    } finally {
      await browser.close();
    }
  }

  const entries = slots.filter(Boolean);
  const list = entries.filter(entry => entry.verified).flatMap(entry => entry.sections.map(section => section.file));
  const listFile = path.join(outDir, "previews.txt");
  const recordFile = path.join(outDir, "previews.json");
  // A list is written whole or not at all: on a rejection any older list in this folder is removed, so no reader can
  // pick up one that no longer describes the files beside it.
  if (rejected.length === 0) fs.writeFileSync(listFile, `${list.join("\n")}\n`, "utf8");
  else if (fs.existsSync(listFile)) fs.rmSync(listFile);
  const record = {
    generated_utc: new Date().toISOString(),
    limits: { max_height_px: maxHeight, max_side_px: maxSide },
    list_written: rejected.length === 0,
    list,
    images: entries,
    rejected
  };
  fs.writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return { list, record, rejected, listFile, recordFile };
}

// The lines a run is reported in. Kept apart from main so the shooting script, which makes the shots this tool cuts,
// says the same thing about the same list rather than a summary of its own.
function reportLines(record) {
  const lines = [];
  for (const entry of record.images) {
    if (!entry.split) {
      lines.push(`${path.basename(entry.source)}  ${entry.width}x${entry.height}  already inside both limits, listed as it is`);
      continue;
    }
    const tallest = Math.max(...entry.sections.map(section => section.height));
    lines.push(`${path.basename(entry.source)}  ${entry.width}x${entry.height} -> ${entry.sections.length} sections, tallest ${tallest} px`);
    for (const section of entry.sections) {
      const cut = section.cut_on_blank_row === null ? "top of the image" : section.cut_on_blank_row ? "on paper" : "THROUGH INK";
      lines.push(`  ${path.basename(section.file)}  ${section.width}x${section.height}  rows ${section.rows[0]}-${section.rows[1]}  cut=${cut}`);
    }
  }
  for (const item of record.rejected) lines.push(`REJECTED  ${item.file || item.source}: ${item.reason}`);
  return lines;
}

async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${error.message}\n\n${USAGE}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const result = await cropPreviews(options);
  for (const line of reportLines(result.record)) console.log(line);
  if (result.rejected.length) {
    process.stderr.write(`the preview list was not written: ${result.rejected.length} file(s) rejected; previews.json states why.\n`);
    return 1;
  }
  console.log(`list: ${result.listFile} (${result.list.length} files, in reading order)`);
  return 0;
}

if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
      process.exitCode = 1;
    }
  );
}

module.exports = {
  DEFAULT_MAX_HEIGHT,
  DEFAULT_MAX_SIDE,
  MIN_SECTION,
  TRIM_ROWS,
  USAGE,
  UsageError,
  parseArgs,
  pngSize,
  planSections,
  splitOne,
  cropPreviews,
  reportLines,
  main
};
