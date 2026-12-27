// The previews a Daily Trade Review is read from: the dimensions read out of a PNG's own header, and the rules that
// decide where a tall shot may be cut.
//
// The one error this file exists for is a preview that arrives as a single image taller than the reader will take: the
// whole preview then fails with nothing to look at. So the arithmetic that decides the cuts is tested on synthetic
// rows, where a cut can be placed deliberately, rather than only against whatever the day's screenshots happen to hold
// - and the rule that a list is written whole or not at all is tested with a file that is not a PNG, which needs no
// browser and no screenshot.
const test = require("node:test");
const { after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const previews = require("../scripts/crop-trade-review-previews.js");
const shoot = require("../scripts/shoot-trade-review-previews.js");

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

// A real PNG of the size asked for - signature, an IHDR carrying the two dimensions, one zlib-compressed IDAT of plain
// black rows and the closing IEND - so the header test reads a file a decoder would also accept, with no fixture to
// drift from what the tool is given.
function pngOf(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

const scratch = [];
after(() => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});

function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-previews-"));
  scratch.push(dir);
  return dir;
}

// A row map shaped like a page of text: bands of `ink` rows that hold glyphs, with `gap` blank rows between them, and
// `margin` blank rows above and below the whole block. 1 is a row with no ink on it, as the ink test answers.
function bands(height, { margin = 0, ink = 12, gap = 8 } = {}) {
  const blank = new Array(height).fill(1);
  for (let row = margin; row < height - margin; row += 1) {
    blank[row] = (row - margin) % (ink + gap) < ink ? 0 : 1;
  }
  return blank;
}

test("the dimensions come from the file's own header, read locally and without a decode", () => {
  const dir = workspace();
  const file = path.join(dir, "email-mobile.png");
  fs.writeFileSync(file, pngOf(1234, 2345));
  assert.deepEqual(previews.pngSize(file), { width: 1234, height: 2345 });
});

test("a file that is not a PNG is refused by name rather than by whatever a decoder makes of it", () => {
  const dir = workspace();
  const text = path.join(dir, "notes.txt");
  fs.writeFileSync(text, "not an image at all, just a line of text long enough to hold a header\n", "utf8");
  assert.throws(() => previews.pngSize(text), /notes\.txt is not a PNG: the file does not open with the PNG signature/);
  const stub = path.join(dir, "stub.png");
  fs.writeFileSync(stub, PNG_SIGNATURE);
  assert.throws(() => previews.pngSize(stub), /stub\.png is 8 bytes long: too short to hold a PNG header/);
});

test("a tall shot is cut into sections under the cap, each whole, each on a blank row, covering the ink end to end", () => {
  const height = 9220; // the 2026-12-25 phone shot of the mail
  const margin = 76;
  const blank = bands(height, { margin });
  const plan = previews.planSections({ height, blank });
  const firstKept = margin - previews.TRIM_ROWS;
  const lastKept = height - margin + previews.TRIM_ROWS - 1;
  assert.deepEqual(plan.ink_rows, [margin, height - margin - 1]);
  assert.deepEqual(plan.rows_kept, [firstKept, lastKept]);
  assert.deepEqual(plan.rows_dropped, { top: firstKept, bottom: height - 1 - lastKept });
  assert.ok(plan.sections.length >= Math.ceil((lastKept - firstKept + 1) / 2000));
  for (const section of plan.sections) {
    assert.ok(section.height <= previews.DEFAULT_MAX_HEIGHT, `a section of ${section.height} px is over the cap`);
    assert.ok(section.height >= previews.MIN_SECTION, `a section of ${section.height} px is a sliver`);
  }
  assert.equal(plan.sections[0].top, firstKept);
  assert.equal(plan.sections[plan.sections.length - 1].bottom, lastKept + 1);
  plan.sections.forEach((section, index) => {
    if (index === 0) {
      assert.equal(section.cut_on_blank_row, null, "the first section begins at the trim, not at a cut");
      return;
    }
    assert.equal(section.top, plan.sections[index - 1].bottom, "a row was left out between two sections");
    assert.equal(section.cut_on_blank_row, true, "a line of text was cut where a blank row was there to cut on");
  });
  // The only rows left out are the margins, and every one of them holds no ink - which the plan itself also checks.
  assert.ok(blank.slice(0, firstKept).every(row => row === 1));
  assert.ok(blank.slice(lastKept + 1).every(row => row === 1));
});

test("where nothing at all is quiet the cap still wins, and the record says the cut went through ink", () => {
  const height = 5000;
  const plan = previews.planSections({ height, blank: new Array(height).fill(0) });
  assert.deepEqual(plan.ink_rows, [0, height - 1]);
  assert.deepEqual(plan.rows_dropped, { top: 0, bottom: 0 });
  for (const section of plan.sections) {
    assert.ok(section.height <= previews.DEFAULT_MAX_HEIGHT, `a section of ${section.height} px is over the cap`);
  }
  plan.sections.slice(1).forEach(section => {
    assert.equal(section.cut_on_blank_row, false, "a cut through ink must be recorded as one");
  });
  assert.equal(plan.sections.reduce((total, section) => total + section.height, 0), height);
});

test("a long stretch with no quiet row cannot leave a sliver at the end", () => {
  // A table whose rules run the height of it: no blank row for 950 rows, so the cut has to drift to reach paper.
  const height = 10638; // the 2026-12-26 phone shot, the one that first came back as 7 sections ending in 244 px
  const blank = bands(height, { margin: 77 });
  for (let row = 5200; row < 6150; row += 1) blank[row] = 0;
  const plan = previews.planSections({ height, blank });
  for (const section of plan.sections) {
    assert.ok(section.height <= previews.DEFAULT_MAX_HEIGHT, `a section of ${section.height} px is over the cap`);
    assert.ok(section.height >= previews.MIN_SECTION, `a section of ${section.height} px is a sliver`);
  }
  assert.equal(plan.sections.reduce((total, section) => total + section.height, 0), plan.rows_kept[1] - plan.rows_kept[0] + 1);
});

test("an image that already fits is one section, uncut", () => {
  const plan = previews.planSections({ height: 790, blank: bands(790, { margin: 70 }) });
  assert.equal(plan.sections.length, 1);
  assert.equal(plan.sections[0].cut_on_blank_row, null);
  assert.deepEqual(plan.sections[0], { top: 54, bottom: 736, height: 682, cut_on_blank_row: null });
});

test("an image with nothing drawn on it is still cut to the cap, from the first row to the last", () => {
  const height = 5000;
  const plan = previews.planSections({ height, blank: new Array(height).fill(1) });
  assert.equal(plan.inkless, true);
  assert.equal(plan.ink_rows, null);
  assert.deepEqual(plan.rows_kept, [0, height - 1]);
  for (const section of plan.sections) {
    assert.ok(section.height <= previews.DEFAULT_MAX_HEIGHT);
    assert.ok(section.height >= previews.MIN_SECTION);
  }
  assert.equal(plan.sections.reduce((total, section) => total + section.height, 0), height);
});

test("a plan for rows it was not given, or with limits that cannot both be kept, is refused rather than guessed at", () => {
  assert.throws(() => previews.planSections({ height: 100, blank: new Array(99).fill(1) }), /the ink test covers 99 of 100 rows/);
  assert.throws(() => previews.planSections({ height: 0, blank: [] }), /needs a whole, positive height of rows/);
  assert.throws(
    () => previews.planSections({ height: 100, blank: new Array(100).fill(1), maxHeight: 1000, minSection: 900 }),
    /a 900 px shortest section does not fit twice under a 1000 px cap/
  );
});

test("a shot inside both limits is listed as itself, and neither copied nor rewritten", async () => {
  const dir = workspace();
  const out = path.join(dir, "previews");
  const page = path.join(dir, "p1.png");
  const bytes = pngOf(40, 30);
  fs.writeFileSync(page, bytes);
  const result = await previews.cropPreviews({ images: [page], out });
  assert.deepEqual(result.list, [page]);
  assert.equal(result.record.list_written, true);
  assert.deepEqual(fs.readFileSync(result.listFile, "utf8").trim().split("\n"), [page]);
  assert.deepEqual(fs.readFileSync(page), bytes, "the source image was rewritten");
  assert.deepEqual(fs.readdirSync(out).filter(name => name.endsWith(".png")), [], "a copy of an image that already fits was written");
});

test("a list is written whole or not at all, and an older one is taken away when nothing was written", async () => {
  const dir = workspace();
  const out = path.join(dir, "previews");
  fs.mkdirSync(out, { recursive: true });
  const text = path.join(dir, "notes.txt");
  fs.writeFileSync(text, "not an image at all, only a line of text\n", "utf8");
  // The list an older run left behind, naming a file that is no longer beside it.
  const stale = path.join(out, "email-mobile-part1of2.png");
  fs.writeFileSync(path.join(out, "previews.txt"), `${stale}\n`, "utf8");
  const result = await previews.cropPreviews({ images: [text, path.join(dir, "absent.png")], out });
  assert.equal(result.record.list_written, false);
  assert.deepEqual(result.list, []);
  assert.equal(result.rejected.length, 2);
  assert.match(result.rejected[0].reason, /notes\.txt is not a PNG/);
  assert.match(result.rejected[1].reason, /the image does not exist/);
  assert.equal(fs.existsSync(path.join(out, "previews.txt")), false, "a stale list was left where a reader would find it");
  const record = JSON.parse(fs.readFileSync(result.recordFile, "utf8"));
  assert.equal(record.list_written, false);
  assert.equal(record.rejected.length, 2, "the record names what was rejected and why");
  assert.equal(record.rejected[0].source, path.resolve(text));
});

test("a source wider than the ceiling is refused, because no cut makes a wide image narrow", async () => {
  const dir = workspace();
  const out = path.join(dir, "previews");
  const wide = path.join(dir, "wide.png");
  fs.writeFileSync(wide, pngOf(4200, 40));
  const result = await previews.cropPreviews({ images: [wide], out });
  assert.equal(result.rejected.length, 1);
  assert.match(result.rejected[0].reason, /the source is 4200 px wide, over the 4000 px ceiling/);
  assert.deepEqual(result.list, []);
});

test("the limits on the command line are the reader's, and a bad line is refused with the usage", () => {
  const options = previews.parseArgs(["--out", "previews", "email-desktop.png", "p1.png"]);
  assert.deepEqual(options, {
    out: path.resolve("previews"),
    maxHeight: previews.DEFAULT_MAX_HEIGHT,
    maxSide: previews.DEFAULT_MAX_SIDE,
    images: ["email-desktop.png", "p1.png"],
    help: false
  });
  assert.equal(previews.parseArgs(["--out", "previews", "--max-height", "1800", "--max-side", "3000", "a.png"]).maxHeight, 1800);
  assert.equal(previews.parseArgs(["--help"]).help, true, "--help stands on its own");
  assert.throws(
    () => previews.parseArgs(["--out", "previews", "--max-height", "5000", "a.png"]),
    /a 5000 px section cannot be inside a 4000 px ceiling/,
    "a section may not be taller than the ceiling every file on the list has to be inside"
  );
  assert.throws(() => previews.parseArgs(["--out", "previews", "--max-height", "tall", "a.png"]), /--max-height tall is not a whole number of pixels/);
  assert.throws(() => previews.parseArgs(["--out", "previews", "--max-side", "0", "a.png"]), /--max-side 0 is not a whole number of pixels/);
  assert.throws(() => previews.parseArgs(["--out"]), /--out needs a value/);
  assert.throws(() => previews.parseArgs(["--out", "--max-height", "1800", "a.png"]), /--out needs a value/);
  assert.throws(() => previews.parseArgs(["--out", "previews"]), /the command line names no image/);
  assert.throws(() => previews.parseArgs(["a.png"]), /the command line names no folder to write the list to/);
  assert.throws(() => previews.parseArgs(["--out", "previews", "--height", "1800", "a.png"]), /--height is not an option this tool knows/);
  assert.equal(previews.parseArgs(["--out", "previews", "a.png"]).maxSide, previews.DEFAULT_MAX_SIDE);
  assert.throws(() => previews.parseArgs(["--out", "previews"]), previews.UsageError, "a bad command line is a UsageError, which main() exits 2 on");
});

test("the shooting wrapper shoots the cover when no page is named, and refuses a page it cannot find the file for", () => {
  const dir = workspace();
  const pages = path.join(dir, "trade-review-2026-12-25.html");
  fs.writeFileSync(pages, "<!doctype html><title>pages</title>", "utf8");
  const options = shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", pages]);
  assert.deepEqual(options.pageNumbers, [1], "the cover is shot when nothing else is asked for");
  assert.equal(options.mail, null, "the mail is left to be derived from the pages document");
  // Pages are shot in the order they are listed, once each, however they were named on the command line.
  const chosen = shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", pages, "--page", "7", "--page", "1", "--page", "7"]);
  assert.deepEqual(chosen.pageNumbers, [1, 7]);
  assert.match(previews.USAGE, /previews\.txt/);
  assert.match(shoot.USAGE, /previews\.txt/);
  assert.throws(() => shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", pages, "--page", "cover"]), /--page cover is not a page number/);
  assert.throws(() => shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", pages, "--page"]), /--page needs a value/);
  assert.throws(() => shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", path.join(dir, "absent.html")]), /--pages .* does not exist/);
  assert.throws(() => shoot.parseArgs(["--pages", pages]), /names no folder to shoot into/);
  assert.throws(() => shoot.parseArgs(["--out", path.join(dir, "preview")]), /names no pages document/);
  assert.throws(() => shoot.parseArgs(["--out", path.join(dir, "preview"), "--pages", pages, "--mail", path.join(dir, "absent.html")]), /--mail .* does not exist/);
  assert.equal(shoot.parseArgs(["--help"]).help, true);
});

test("a folder of shots loses the ones this script names and keeps the rest", () => {
  const dir = workspace();
  const shots = path.join(dir, "shots");
  fs.mkdirSync(shots, { recursive: true });
  for (const name of ["mail-desktop.png", "mail-mobile.png", "page-01.png", "page-24.png", "p1.png", "notes.txt"]) {
    fs.writeFileSync(path.join(shots, name), "x", "utf8");
  }
  shoot.clearOwnShots(shots);
  assert.deepEqual(fs.readdirSync(shots).sort(), ["notes.txt", "p1.png"], "a file the script did not name is not its to remove");
  shoot.clearOwnShots(path.join(dir, "absent"));
  assert.equal(fs.existsSync(path.join(dir, "absent")), false, "a folder that is not there is left as it is");
});
