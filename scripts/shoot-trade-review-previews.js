#!/usr/bin/env node
// The pictures a Daily Trade Review is read from before it is sent: the mail at both widths and the pages named on the
// command line, shot and then cut into sections that every reader will take, with one list naming them in reading order.
//
// Why the shooting and the cut are one command. A preview build used to end with a folder of screenshots and a person to
// work out which of them could be opened; a full-page shot of the mail is one PNG about 9,000 px tall, and the reader
// refuses an image over 4,000 px on either side, so the whole preview came back as one error with nothing to look at.
// Shooting and listing separately is how that recurs: the shots get taken, the list does not get remade, and the build
// still looks finished. Here a build that cannot list its own shots is a failed build.
//
// What it does:
//   1. shoots the mail at 700 px and 375 px CSS wide, at 2x, which is the pair of widths the mail is designed for. The
//      mail is also measured while it is open - sideways scroll, clipped table cells, and the headings with their
//      offsets - because a mail that scrolls sideways is not a preview problem but a real one;
//   2. shoots the pages asked for, as the page is set: the pages document is the one the PDF is printed from, so a page
//      shot here is the page that would be printed;
//   3. always hands every shot to scripts/crop-trade-review-previews.js, which cuts the tall ones on blank rows, proves
//      every file is inside both limits by reading its own header, and writes previews.txt beside previews.json.
//
// A screenshot folder is the script's own: the shots it names are removed before a run, so a page number that no longer
// exists cannot be listed from an older run. Nothing else in the folder is touched, and if the shoot stops part way the
// list is taken away rather than left describing shots that are no longer the day's.
//
// Usage:
//   node scripts/shoot-trade-review-previews.js --out <dir> --pages <doc.html> [--mail <mail.html>] [--page <n> ...]
//   node scripts/shoot-trade-review-previews.js --help
//
// Exit codes: 0 the shots were taken and every one of them is on previews.txt, 1 a shot or a section failed and there is
// no list, 2 the command line was wrong.
const fs = require("node:fs");
const path = require("node:path");

const { cropPreviews, reportLines } = require("./crop-trade-review-previews.js");

// The widths the mail is designed for: the desktop column at 700 px and a phone at 375 px, both at the 2x density the
// mail is taken at. A shot of the mail at 1x would carry text at half the resolution the sections are read at.
const MAIL_WIDTHS = [
  { label: "mail-desktop", width: 700, height: 1000 },
  { label: "mail-mobile", width: 375, height: 812 }
];
// A page of the review is set for A4 at 1120 px, and is shot at 1x: p1.png of the 2026-12-25 build was 1120x790 and
// already inside both limits, so its pages are listed as they are rather than cut.
const PAGE_VIEWPORT = { width: 1120, height: 790 };

const USAGE = [
  "Usage:",
  "  node scripts/shoot-trade-review-previews.js --out <dir> --pages <doc.html> [--mail <mail.html>] [--page <n> ...]",
  "",
  "  --out <dir>      where the shots and their previews folder are written",
  "  --pages <html>   the pages document the PDF is printed from",
  "  --mail <html>    the mail body to shoot; default: the pages document's own -email.html, which the builder writes",
  "  --page <n>       a page to shoot, repeated for each; default: page 1, the cover",
  "  --help           print this text",
  "",
  "The shots are named in the order they are listed: the mail at 700 px, the mail at 375 px, then the pages in the order",
  "they are named. The list lands at <out>/previews/previews.txt with the sections beside it, and that file is the whole",
  "of what a reader should open."
].join("\n");

class UsageError extends Error {}

function parseArgs(argv = []) {
  const options = { out: null, pages: null, mail: null, pageNumbers: [], help: false };
  let index = 0;
  while (index < argv.length) {
    const token = argv[index];
    index += 1;
    // Every option here takes a value, and a value that looks like the next option is a missing one.
    const value = () => {
      const next = argv[index];
      if (next === undefined || String(next).startsWith("--")) throw new UsageError(`${token} needs a value.`);
      index += 1;
      return String(next);
    };
    if (token === "--help" || token === "-h") options.help = true;
    else if (token === "--out") options.out = path.resolve(value());
    else if (token === "--pages") options.pages = path.resolve(value());
    else if (token === "--mail") options.mail = path.resolve(value());
    else if (token === "--page") {
      const raw = value();
      const number = Number(raw);
      if (!Number.isInteger(number) || number <= 0) throw new UsageError(`--page ${raw} is not a page number.`);
      options.pageNumbers.push(number);
    } else throw new UsageError(`${token} is not an option this tool knows.`);
  }
  if (options.help) return options;
  if (!options.out) throw new UsageError("the command line names no folder to shoot into: --out <dir>.");
  if (!options.pages) throw new UsageError("the command line names no pages document: --pages <doc.html>.");
  for (const [flag, file] of [["--pages", options.pages], ["--mail", options.mail]]) {
    if (file && !fs.existsSync(file)) throw new UsageError(`${flag} ${file} does not exist.`);
  }
  if (!options.pageNumbers.length) options.pageNumbers.push(1);
  options.pageNumbers = [...new Set(options.pageNumbers)].sort((left, right) => left - right);
  return options;
}

function fileUrl(file) {
  return "file:///" + file.replace(/\\/g, "/");
}

// What the mail measures while it is open, on the window that will be shot. A mail that scrolls sideways or clips a
// cell is a real defect in the mail, not a preview defect, and it is cheaper to read here than to notice in a phone
// after the send.
function measureMail(page) {
  return page.evaluate(() => {
    const docWidth = document.documentElement.clientWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const cells = [...document.querySelectorAll("td, th")];
    const clipped = cells
      .filter(cell => cell.scrollWidth > cell.clientWidth + 1)
      .map(cell => ({ text: (cell.textContent || "").trim().slice(0, 40), over: cell.scrollWidth - cell.clientWidth }));
    return { docWidth, scrollWidth, clipped, height: document.documentElement.scrollHeight };
  });
}

// The shots, in the order they are to be listed: the mail at 700 px, the mail at 375 px, then the pages named. The mail
// is shot full page - the sections are the whole point, and a viewport shot would be the part that already fits.
async function shootAll({ shotsDir, mail, pages, pageNumbers, log }) {
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const shots = [];
  try {
    const mailPage = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: MAIL_WIDTHS[0].width, height: MAIL_WIDTHS[0].height } });
    await mailPage.goto(fileUrl(mail));
    await mailPage.waitForLoadState("load");
    for (const width of MAIL_WIDTHS) {
      await mailPage.setViewportSize({ width: width.width, height: width.height });
      const measured = await measureMail(mailPage);
      const file = path.join(shotsDir, `${width.label}.png`);
      await mailPage.screenshot({ path: file, fullPage: true });
      shots.push({ file, label: `${width.label} ${width.width}px`, measured });
      log(`${width.label}: ${width.width} px wide at 2x, ${measured.height} CSS px tall, scrollWidth ${measured.scrollWidth} against ${measured.docWidth}`);
      if (measured.clipped.length) log(`  ${measured.clipped.length} clipped table cell(s): ${JSON.stringify(measured.clipped.slice(0, 6))}`);
    }
    await mailPage.close();

    const sheet = await browser.newPage({ viewport: PAGE_VIEWPORT });
    await sheet.goto(fileUrl(pages));
    await sheet.waitForLoadState("load");
    const count = await sheet.locator("section.page").count();
    for (const number of pageNumbers) {
      if (number > count) throw new Error(`page ${number} was asked for and the document holds ${count} page(s).`);
      const file = path.join(shotsDir, `page-${String(number).padStart(2, "0")}.png`);
      const one = sheet.locator("section.page").nth(number - 1);
      await one.screenshot({ path: file });
      shots.push({ file, label: `page ${number}`, measured: null });
      const heading = await one.locator("h1").first().textContent().catch(() => null);
      log(`page ${number}: ${heading ? heading.trim().slice(0, 70) : "no heading"}`);
    }
    await sheet.close();
  } finally {
    await browser.close();
  }
  return shots;
}

// The shots this script names and nothing else: a screenshot an older run left behind for a page that is no longer
// asked for must not be able to stay in the folder beside the day's own.
const OWN_SHOT = /^(mail-desktop|mail-mobile|page-\d+)\.png$/;

function clearOwnShots(shotsDir) {
  if (!fs.existsSync(shotsDir)) return;
  for (const name of fs.readdirSync(shotsDir)) {
    if (OWN_SHOT.test(name)) fs.rmSync(path.join(shotsDir, name));
  }
}

function removeList(previewsDir) {
  const listFile = path.join(previewsDir, "previews.txt");
  if (fs.existsSync(listFile)) fs.rmSync(listFile);
}

async function main(argv = process.argv.slice(2), log = line => console.log(line)) {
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
  const mail = options.mail || options.pages.replace(/\.html$/i, "-email.html");
  if (!fs.existsSync(mail)) {
    process.stderr.write(
      `no mail body: ${mail} does not exist. The builder writes one beside the PDF when it sends; for a preview build`
      + ` name the mail the build wrote with --mail <mail.html>.\n\n${USAGE}\n`
    );
    return 2;
  }

  const shotsDir = path.join(options.out, "shots");
  const previewsDir = path.join(options.out, "previews");
  fs.mkdirSync(shotsDir, { recursive: true });
  clearOwnShots(shotsDir);

  let shots;
  try {
    shots = await shootAll({ shotsDir, mail, pages: options.pages, pageNumbers: options.pageNumbers, log });
  } catch (error) {
    // A shoot that stopped part way has no complete set of pictures, so it gets no list: an older one is removed rather
    // than left where it would be read as this build's.
    removeList(previewsDir);
    process.stderr.write(`the shoot stopped: ${error.message}\nno preview list was written, and any older list is gone.\n`);
    return 1;
  }

  const result = await cropPreviews({ images: shots.map(shot => shot.file), out: previewsDir });
  for (const line of reportLines(result.record)) log(line);
  // The gate this script exists for: a build whose shots are not on a list is not a preview, whatever was shot.
  if (!fs.existsSync(result.listFile)) {
    process.stderr.write(`no list at ${result.listFile}: ${result.rejected.length} file(s) rejected, the record states which.\n`);
    return 1;
  }
  log(`list: ${result.listFile} (${result.list.length} files, in reading order)`);
  log("open the files on that list, in that order, and nothing else: every one of them is inside the reader's limits.");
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
  MAIL_WIDTHS,
  PAGE_VIEWPORT,
  USAGE,
  UsageError,
  parseArgs,
  measureMail,
  shootAll,
  clearOwnShots,
  main
};
