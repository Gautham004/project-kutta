"""Validate the published static bundle without external dependencies."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import re
import sys

ROOT = Path(__file__).resolve().parents[1] / "public"
EXPECTED = {"index.html", "demos.html", "learn.html", "guide.html", "download.html"}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
        self.errors = []
        self.h1 = 0
        self.main = 0

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == "h1":
            self.h1 += 1
        if tag == "main":
            self.main += 1
        if "id" in attr:
            ident = attr["id"]
            if ident in self.ids:
                self.errors.append(f"duplicate id: {ident}")
            self.ids.add(ident)
        if tag in {"iframe", "form", "input", "canvas", "object", "embed"}:
            self.errors.append(f"unexpected application element: {tag}")
        if tag == "img" and not attr.get("alt", "").strip():
            self.errors.append("missing image alt text")
        for key in ("src", "href"):
            if key in attr:
                self.links.append((tag, key, attr[key]))
        if any(key.startswith("on") for key in attr):
            self.errors.append("inline event handler")


def check():
    issues = []
    pages = {}
    for f in sorted(ROOT.glob("*.html")):
        page = Page()
        page.feed(f.read_text(encoding="utf-8"))
        pages[f] = page
        if page.h1 != 1 or page.main != 1:
            page.errors.append("expected exactly one h1 and one main")
        issues.extend(f"{f.name}: {err}" for err in page.errors)
    if {f.name for f in pages} != EXPECTED:
        issues.append("unexpected page set")
    if not (ROOT / ".nojekyll").exists():
        issues.append(".nojekyll missing")
    for f, page in pages.items():
        for tag, key, value in page.links:
            parsed = urlsplit(value)
            if parsed.scheme or parsed.netloc:
                if tag != "a" or parsed.scheme != "https":
                    issues.append(f"{f.name}: external dependency or unsafe link {value}")
                continue
            if parsed.path.startswith("/"):
                issues.append(f"{f.name}: root-relative URL {value}")
                continue
            target = (f.parent / unquote(parsed.path)).resolve() if parsed.path else f
            if not target.is_relative_to(ROOT) or not target.is_file():
                issues.append(f"{f.name}: missing or out-of-bundle target {value}")
            if parsed.fragment and target in pages and unquote(parsed.fragment) not in pages[target].ids:
                issues.append(f"{f.name}: missing anchor {value}")
    script = (ROOT / "assets" / "site.js").read_text(encoding="utf-8")
    if re.search(r"\b(fetch|XMLHttpRequest|WebSocket|Worker|indexedDB|localStorage|eval)\b", script):
        issues.append("unexpected network, execution or persistence API in presentation script")
    css = (ROOT / "assets" / "styles.css").read_text(encoding="utf-8")
    if re.search(r"@import|url\s*\(\s*['\"]?(?:https?:)?//", css, re.I):
        issues.append("unexpected external stylesheet asset")
    if issues:
        print("\n".join(issues), file=sys.stderr)
        return 1
    count = sum(len(page.links) for page in pages.values())
    print(f"PASS: {len(pages)} pages, {count} checked link/asset references; no external runtime dependencies.")
    return 0


if __name__ == "__main__":
    raise SystemExit(check())
