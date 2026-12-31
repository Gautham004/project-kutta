"""Validate the published static bundle without external dependencies."""

import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "public"
SCRIPTS = Path(__file__).resolve().parent
EXPECTED = {"index.html", "demos.html", "learn.html", "guide.html", "download.html"}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
        self.errors = []
        self.h1 = 0
        self.main = 0
        self.templates = 0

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
        if tag == "template":
            self.templates += 1
        # Nothing on the site submits data or embeds another page. Controls only exist
        # in templates that select stored values or drive the classroom models.
        if tag in {"iframe", "form", "object", "embed"}:
            self.errors.append(f"unexpected application element: {tag}")
        if tag in {"input", "select", "textarea"} and not self.templates:
            self.errors.append(f"control outside a template: {tag}")
        if tag == "img" and not attr.get("alt", "").strip():
            self.errors.append("missing image alt text")
        for key in ("src", "href"):
            if key in attr:
                self.links.append((tag, key, attr[key]))
        if any(key.startswith("on") for key in attr):
            self.errors.append("inline event handler")

    def handle_endtag(self, tag):
        if tag == "template":
            self.templates -= 1


def json_data(name):
    text = (ROOT / "assets" / "data" / name).read_text(encoding="utf-8")
    return json.loads(text[text.index("=", text.index("window.")) + 1 :].strip()[:-1])


def check_data():
    """Check that the frozen studies are complete, traceable and self-consistent."""
    issues = []
    bundle, studies = json_data("sections.js"), json_data("studies.js")
    meta = bundle["meta"]
    if meta["classification"] != "predicted" or not meta["solver"]["version"]:
        issues.append("sections.js: missing prediction classification or solver")
    known = {section["id"] for section in bundle["sections"]}
    if not all(re.fullmatch(r"naca\d{4}", ident) for ident in known):
        issues.append(
            "sections.js: only analytical NACA four-digit geometry is allowed"
        )
    if len(studies) != 2:
        issues.append("studies.js: expected two studies")
    for study in studies:
        name = study["id"]
        rows = study["pass"] + study["out"]
        if {row["id"] for row in rows} != known or len(rows) != study["count"]:
            issues.append(f"{name}: candidates do not match the section list")
        scores = [row["score"] for row in study["pass"]]
        if scores != sorted(scores, reverse=True):
            issues.append(f"{name}: scores are not in rank order")
        if [row["rank"] for row in study["pass"]] != list(range(1, len(scores) + 1)):
            issues.append(f"{name}: ranks are not consecutive")
        if not all(row["fails"] for row in study["out"]):
            issues.append(f"{name}: an excluded section has no reason")
        for row in study["pass"]:
            if abs(sum(part[2] for part in row["obj"].values()) - row["score"]) > 0.05:
                issues.append(f"{name}: {row['id']} points do not add up to its score")
        for c in study["conditions"]:
            if not (1e5 <= c["re"] <= 1e8 and 0 <= c["mach"] <= 0.3):
                issues.append(f"{name}: {c['n']} is outside the engine limits")
            for row in study["pass"]:
                point = row["pts"][c["n"]]
                if abs(point["ld"] * point["cd"] - c["cl"]) > 0.01:
                    issues.append(f"{name}: {row['id']} L/D and cd disagree")
    return issues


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
        for tag, _, value in page.links:
            if tag == "a" and "{{" in value:
                continue  # filled in by a page script with a local address
            parsed = urlsplit(value)
            if parsed.scheme or parsed.netloc:
                if tag != "a" or parsed.scheme != "https":
                    issues.append(
                        f"{f.name}: external dependency or unsafe link {value}"
                    )
                continue
            if parsed.path.startswith("/"):
                issues.append(f"{f.name}: root-relative URL {value}")
                continue
            target = (f.parent / unquote(parsed.path)).resolve() if parsed.path else f
            if not target.is_relative_to(ROOT) or not target.is_file():
                issues.append(f"{f.name}: missing or out-of-bundle target {value}")
            if (
                parsed.fragment
                and target in pages
                and unquote(parsed.fragment).split("/")[0] not in pages[target].ids
            ):
                issues.append(f"{f.name}: missing anchor {value}")
    network = r"\b(fetch|XMLHttpRequest|WebSocket|Worker|indexedDB|localStorage|eval)\b"
    for script in sorted((ROOT / "assets").glob("*.js")):
        if re.search(network, script.read_text(encoding="utf-8")):
            issues.append(f"{script.name}: network, execution or persistence API")
        if shutil.which("node"):
            command = ["node", "--check", str(script)]
            if subprocess.run(command, capture_output=True).returncode:
                issues.append(f"{script.name}: syntax error")
    issues.extend(check_data())
    static = [sys.executable, str(SCRIPTS / "build_static.py"), "--check"]
    if subprocess.run(static, capture_output=True).returncode:
        issues.append("static blocks are out of date; run build_static.py")
    css = (ROOT / "assets" / "styles.css").read_text(encoding="utf-8")
    if re.search(r"@import|url\s*\(\s*['\"]?(?:https?:)?//", css, re.I):
        issues.append("unexpected external stylesheet asset")
    if issues:
        print("\n".join(issues), file=sys.stderr)
        return 1
    count = sum(len(page.links) for page in pages.values())
    print(
        f"PASS: {len(pages)} pages, {count} checked link/asset references, two frozen "
        "studies; no external runtime dependencies."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(check())
