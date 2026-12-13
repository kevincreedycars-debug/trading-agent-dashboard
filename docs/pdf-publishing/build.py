"""Build and check one named manual. Run with --help for page review commands."""
import argparse
import json
import math
import re
import os
import tempfile
from html import escape
from pathlib import Path
from urllib.parse import urlparse

import fitz
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parent
THEME = json.loads((ROOT / "styles/theme.json").read_text(encoding="utf-8"))
WIDTH, HEIGHT = 842, 595
MARGIN = 42
BODY = WIDTH - 2 * MARGIN
FOOTER = 532
PAGE_ID = re.compile(r"[A-Z][A-Z0-9]*-[0-9]{2,}")
LAYOUTS = {"walkthrough", "wiring", "decision", "screenshot", "example"}
STATES = {
    "observed": ("blue", "light_blue"),
    "recorded": ("green", "light_green"),
    "blocked": ("amber", "light_amber"),
    "agreed": ("blue", "light_blue"),
    "open": ("amber", "light_amber"),
    "illustrative": ("muted", "white"),
}


def colour(name):
    return HexColor(THEME[name])


class Page:
    def __init__(self, canvas, document, spec, number):
        self.canvas = canvas
        self.spec = spec
        self.box(0, 0, WIDTH, HEIGHT, "paper")
        self.box(0, 0, WIDTH, 9, "navy")
        self.text(document["series"].upper(), MARGIN, 28, 500, 10, "blue", bold=True)
        label = f'{spec["id"]}  /  {document["status"].upper()}'
        canvas.setFont("Helvetica-Bold", 9)
        canvas.setFillColor(colour("muted"))
        canvas.drawRightString(WIDTH - MARGIN, HEIGHT - 37, label)
        self.text(spec["title"], MARGIN, 54, BODY, 31, bold=True, height=41)
        self.text(spec["lead"], MARGIN, 101, BODY, 13, "muted", height=39)
        self.line(MARGIN, 148, WIDTH - MARGIN, 148, "blue", 1.5)
        self.line(MARGIN, FOOTER, WIDTH - MARGIN, FOOTER, "line")
        links = spec["sources"]
        self.text("EVIDENCE", MARGIN, 541, 66, 8.5, "muted", bold=True)
        x = MARGIN + 70
        for key in links:
            source = document["sources"][key]
            label = source["label"]
            w = canvas.stringWidth(label, "Helvetica-Bold", 9) + 1
            if x + w > WIDTH - MARGIN:
                raise ValueError(f'{spec["id"]}: footer links exceed page width')
            self.text(label, x, 540, w + 2, 9, "blue", bold=True)
            canvas.linkURL(source["url"], (x, HEIGHT - 552, x + w, HEIGHT - 539))
            x += w + 19
        self.text(f'{document["title"]}  /  {document["version"]}', MARGIN, 567, 570, 8.5, "muted")
        canvas.setFont("Helvetica", 8.5)
        canvas.setFillColor(colour("muted"))
        canvas.drawRightString(WIDTH - MARGIN, HEIGHT - 576, f'{number:02d} / {len(document["pages"]):02d}')

    def text(self, value, x, top, width, size, ink="ink", *, bold=False, height=None):
        style = ParagraphStyle("copy", fontName="Helvetica-Bold" if bold else "Helvetica",
                               fontSize=size, leading=size * 1.26, textColor=colour(ink))
        para = Paragraph(escape(value), style)
        _, used = para.wrap(width, HEIGHT)
        if (height is not None and used > height + .01) or top + used > HEIGHT - 12:
            raise ValueError(f'{self.spec["id"]}: text overflows its region: {value}')
        para.drawOn(self.canvas, x, HEIGHT - top - used)
        return used

    def line(self, x, y, x2, y2, ink="line", weight=1):
        self.canvas.setStrokeColor(colour(ink))
        self.canvas.setLineWidth(weight)
        self.canvas.line(x, HEIGHT - y, x2, HEIGHT - y2)

    def box(self, x, top, width, height, fill="white", border=None):
        self.canvas.setFillColor(colour(fill))
        self.canvas.setStrokeColor(colour(border or fill))
        self.canvas.rect(x, HEIGHT - top - height, width, height, fill=1, stroke=bool(border))

    def arrow(self, x, y, x2, y2):
        self.line(x, y, x2, y2, "muted", 1.2)
        angle = math.atan2(y2 - y, x2 - x)
        for offset in (-.48, .48):
            self.line(x2, y2, x2 - 7 * math.cos(angle + offset), y2 - 7 * math.sin(angle + offset), "muted", 1.2)

    def card(self, x, y, w, h, item):
        ink, fill = STATES[item["state"]]
        self.box(x, y, w, h, fill, "line")
        self.box(x, y, 3, h, ink)
        self.text(item["label"].upper(), x + 14, y + 12, w - 28, 9, ink, bold=True, height=22)
        used = self.text(item["title"], x + 14, y + 35, w - 28, item.get("title_size", 16), bold=True, height=h - 45)
        self.text(item["body"], x + 14, y + 42 + used, w - 28, item.get("body_size", 11), height=h - 51 - used)

    def note(self, item, top=448):
        ink, fill = STATES[item["state"]]
        self.box(MARGIN, top, BODY, FOOTER - top - 15, fill)
        self.box(MARGIN, top, 3, FOOTER - top - 15, ink)
        self.text(item["label"].upper(), MARGIN + 14, top + 10, BODY - 28, 9, ink, bold=True)
        self.text(item["body"], MARGIN + 14, top + 26, BODY - 28, 11, height=FOOTER - top - 48)

    def walkthrough(self, layout):
        limit = 3 if "note" in self.spec else 4
        if not 1 <= len(layout["steps"]) <= limit:
            raise ValueError(f'{self.spec["id"]}: walkthrough allows 1 to {limit} steps')
        for i, item in enumerate(layout["steps"]):
            y = 167 + i * 86
            self.box(MARGIN, y, BODY, 71, "white", "line")
            self.box(MARGIN, y, 44, 71, "light_blue")
            self.text(str(i + 1), MARGIN + 15, y + 20, 28, 20, "blue", bold=True)
            self.text(item["title"], MARGIN + 63, y + 10, 211, 15, bold=True, height=39)
            self.text(item["owner"].upper(), MARGIN + 63, y + 50, 211, 8.5, "blue", bold=True, height=12)
            self.text(item["body"], MARGIN + 283, y + 13, BODY - 306, 12, height=50)
            if i < len(layout["steps"]) - 1:
                self.arrow(MARGIN + 22, y + 71, MARGIN + 22, y + 85)

    def graph(self, layout):
        for edge in layout["edges"]:
            points = edge["points"]
            for (x, y), (x2, y2) in zip(points[:-2], points[1:-1]):
                self.line(x, y, x2, y2, "muted", 1.2)
            self.arrow(*points[-2], *points[-1])
            if "label" in edge:
                x, y, w = edge["caption"]
                self.text(edge["label"], x, y, w, 10, "muted", bold=True, height=24)
        for node in layout["nodes"]:
            x, y, w, h = node["box"]
            if x < MARGIN or x + w > WIDTH - MARGIN or y < 155 or y + h > 440:
                raise ValueError(f'{self.spec["id"]}: diagram node outside the diagram area')
            self.card(x, y, w, h, node)

    def screenshot(self, layout, directory):
        image = ImageReader(str(directory / layout["file"]))
        iw, ih = image.getSize()
        x, y, w = MARGIN, 164, 485
        h = w * ih / iw
        if y + h > 414:
            raise ValueError("Screenshot must be cropped to fit the reading area")
        self.canvas.drawImage(image, x, HEIGHT - y - h, w, h)
        if len(layout["annotations"]) > 4:
            raise ValueError("Screenshot allows up to four callouts")
        for i, annotation in enumerate(layout["annotations"], 1):
            ax, ay = annotation["position"]
            if not (0 <= ax <= 1 and 0 <= ay <= 1):
                raise ValueError("Screenshot annotation is outside the image")
            cx, cy = x + ax * w, y + ay * h
            self.canvas.setFillColor(colour("blue"))
            self.canvas.setStrokeColor(colour("white"))
            self.canvas.circle(cx, HEIGHT - cy, 8, stroke=1, fill=1)
            self.text(str(i), cx - 2.7, cy - 5.6, 9, 9, "white", bold=True)
            top = 165 + (i - 1) * 68
            self.text(f'{i}   {annotation["title"]}', 548, top, 252, 13, bold=True, height=18)
            self.text(annotation["body"], 548, top + 22, 252, 11, "muted", height=42)
        self.text(layout["caption"], x, y + h + 8, w, 9, "muted", height=25)

    def example(self, layout):
        count = len(layout["cards"])
        if not 1 <= count <= 3:
            raise ValueError("Worked example allows one to three cards")
        gap = 12
        w = (BODY - (count - 1) * gap) / count
        for i, item in enumerate(layout["cards"]):
            self.card(MARGIN + i * (w + gap), 171, w, 163, item)
        self.text(layout["heading"], MARGIN, 355, BODY, 16, bold=True)
        self.text(layout["reading"], MARGIN, 383, BODY, 12, "muted", height=51)


def load(document_name, source=None):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", document_name):
        raise ValueError("Use a named document folder")
    directory = ROOT / "documents" / document_name
    document = json.loads((source or directory / "manual.json").read_text(encoding="utf-8"))
    ids = [p["id"] for p in document["pages"]]
    if not ids or len(ids) != len(set(ids)) or any(not PAGE_ID.fullmatch(id_) for id_ in ids):
        raise ValueError("Pages need unique stable IDs")
    for key, link in document["sources"].items():
        url = urlparse(link["url"])
        if url.scheme != "https" or not url.netloc:
            raise ValueError(f"Invalid evidence link: {key}")
    for page in document["pages"]:
        if page["layout"] not in LAYOUTS or not page["sources"]:
            raise ValueError(f'{page["id"]}: unknown layout or missing sources')
    if not re.fullmatch(r"v[0-9]+(?:\.[0-9]+)+", document["version"]):
        raise ValueError("Use a version like v0.1")
    return directory, document


def verify(pdf, document, previews):
    with fitz.open(pdf) as rendered:
        if len(rendered) != len(document["pages"]):
            raise ValueError("Rendered page count differs from the manifest")
        for page, spec in zip(rendered, document["pages"]):
            expected = {document["sources"][key]["url"] for key in spec["sources"]}
            links = {link.get("uri") for link in page.get_links()}
            content = " ".join(page.get_text().split())
            if spec["id"] not in content or spec["title"] not in content or links != expected:
                raise ValueError(f'{spec["id"]}: missing page ID, title or link')
            safe = fitz.Rect(26, 24, WIDTH - 24, HEIGHT - 12)
            if any(not safe.contains(fitz.Rect(*word[:4])) for word in page.get_text("words")):
                raise ValueError(f'{spec["id"]}: text crossed print margins')
            if previews:
                previews.mkdir(parents=True, exist_ok=True)
                page.get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False).save(previews / f'{spec["id"]}.png')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("document")
    parser.add_argument("--source", type=Path, help="historical JSON manifest; assets resolve from the document folder")
    parser.add_argument("--out", type=Path, default=ROOT / "build")
    parser.add_argument("--previews", type=Path)
    parser.add_argument("--page", help="show the source location and JSON pointer for a stable page ID")
    args = parser.parse_args()
    directory, document = load(args.document, args.source)
    if args.page:
        for i, page in enumerate(document["pages"]):
            if page["id"] == args.page:
                print(f'{args.source or directory / "manual.json"}#/pages/{i} | {page["title"]}')
                return
        parser.error(f"Unknown page ID: {args.page}")

    args.out.mkdir(parents=True, exist_ok=True)
    pdf = args.out / f'{args.document}-{document["version"]}.pdf'
    if pdf.exists():
        parser.error(f"Version already exists at {pdf}. Use a fresh output directory to verify a rebuild.")
    descriptor, filename = tempfile.mkstemp(dir=args.out, suffix=".tmp")
    os.close(descriptor)
    temporary = Path(filename)
    try:
        canvas = Canvas(str(temporary), (WIDTH, HEIGHT), invariant=1)
        canvas.setTitle(document["title"])
        canvas.setAuthor(document["author"])
        for i, spec in enumerate(document["pages"], 1):
            canvas.bookmarkPage(spec["id"])
            canvas.addOutlineEntry(f'{spec["id"]}  {spec["title"]}', spec["id"])
            page = Page(canvas, document, spec, i)
            name = spec["layout"]
            data = spec["content"]
            if name in {"wiring", "decision"}:
                page.graph(data)
            elif name == "screenshot":
                page.screenshot(data, directory)
            else:
                getattr(page, name)(data)
            if "note" in spec:
                page.note(spec["note"])
            canvas.showPage()
        canvas.save()
        verify(temporary, document, args.previews)
        os.link(temporary, pdf)
    finally:
        temporary.unlink(missing_ok=True)
    print(f"{pdf} | {len(document['pages'])} pages checked")


if __name__ == "__main__":
    main()
