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
EXPECTED = {
    "index.html",
    "demos.html",
    "learn.html",
    "guide.html",
    "download.html",
    "validation.html",
}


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
        # Lesson previews repeat the title beside them, so they are marked as decorative.
        decorative = attr.get("class") == "preview" and attr.get("alt") == ""
        if tag == "img" and not decorative and not (attr.get("alt") or "").strip():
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
        for kind in ("mission", "policy"):
            path = ROOT / "assets" / "studies" / f"{name}-{kind}.json"
            if not path.is_file():
                issues.append(f"{name}: {kind} file is missing")
        if not study["engine"]["limitations"] or not study["measured"]:
            issues.append(f"{name}: engine limitations or measured error missing")
        for o in study["objectives"]:
            for row in study["pass"]:
                low, high = sorted((o["good"], o["bad"]))
                if not (low < high and 0 <= row["obj"][o["k"]][1] <= 100):
                    issues.append(f"{name}: {row['id']} {o['k']} score is out of range")
        if abs(sum(c["weight"] for c in study["conditions"]) - 100) > 0.2:
            issues.append(f"{name}: phase weights do not add up to 100%")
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
                limits = study["limits"]
                if (
                    abs(point["err"]) > limits["tolerance"]
                    or point["a"] > limits["angle"]
                    or point["conf"] < limits["confidence"]
                ):
                    issues.append(f"{name}: {row['id']} breaks a limit of the study")
                if abs(point["ld"] * point["cd"] - c["cl"]) > 0.01:
                    issues.append(f"{name}: {row['id']} L/D and cd disagree")
    return issues


def check_validation():
    """Transcribed UIUC figures match the report, and the NASA rows add up."""
    issues = []
    data = json.loads((SCRIPTS / "validation_data.json").read_text(encoding="utf-8"))
    used = [row for row in data["rows"] if "cl_error" in row]
    passed = sum(row["status"] == "PASS" for row in used)
    summary = data["summary"]
    if (len(data["rows"]), len(used), passed) != (
        summary["observations"],
        summary["in_scope"],
        summary["passed"],
    ):
        issues.append("validation_data.json: rows do not match the summary")
    for key, digits in (("cl", 4), ("cd", 5)):
        for row in used:
            error = row[f"{key}_predicted"] - row[key]
            if abs(error - row[f"{key}_error"]) > 1.1 * 10**-digits:
                issues.append(f"validation_data.json: {key} error at {row['alpha']}")
    report = ROOT.parents[1] / "docs" / "PHASE_6B_VERIFICATION.md"
    if report.is_file():
        text = re.sub(r"[ ]*\|[ ]*", "|", report.read_text(encoding="utf-8"))
        for key in ("sections", "groups", "variants"):
            for row in data["uiuc"][key]:
                cells = [str(v) if isinstance(v, int) else v for v in row]
                cells = [
                    f"{v:.{6 if v < 0.01 else 5}f}" if isinstance(v, float) else v
                    for v in cells
                ]
                if key == "groups":
                    cells[-2:] = [f"{cells[-2]}/{cells[-1]}"]
                if "|".join(cells) not in text:
                    issues.append(
                        f"validation_data.json: {row[0]} is not in the report"
                    )
    page = (ROOT / "validation.html").read_text(encoding="utf-8")
    if "not experimentally validated" not in page:
        issues.append("validation.html: the validation status is missing")
    return issues


def check_lessons(lessons):
    """Every lesson has its still pictures, and the formulas match published tables."""
    issues = []
    posters = ROOT / "assets" / "learn" / "posters"
    names = {f.stem for f in lessons} - {"glossary"}
    wanted = {f"{name}{size}.webp" for name in names for size in ("", "-s")}
    for lesson in lessons:  # lessons with a second animation
        if 'id="animation-2"' in lesson.read_text(encoding="utf-8"):
            wanted.add(f"{lesson.stem}-2.webp")
    found = {picture.name for picture in posters.glob("*")}
    for name in sorted(wanted ^ found):
        state = "missing" if name in wanted else "unused"
        issues.append(f"{name}: {state} lesson picture; run capture_figures.py")
    if shutil.which("node"):
        command = ["node", str(SCRIPTS / "test_learn.cjs")]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode:
            issues.append(f"test_learn.cjs: {(result.stdout + result.stderr)[-400:]}")
    return issues


def check():
    issues = []
    pages = {}
    for f in sorted(ROOT.rglob("*.html")):
        page = Page()
        page.feed(f.read_text(encoding="utf-8"))
        pages[f] = page
        if page.h1 != 1 or page.main != 1:
            page.errors.append("expected exactly one h1 and one main")
        issues.extend(f"{f.name}: {err}" for err in page.errors)
    lessons = {f for f in pages if f.parent == ROOT / "learn"}
    if {f.name for f in pages if f not in lessons} != EXPECTED or not lessons:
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
    storage = ROOT / "assets" / "learn" / "store.js"  # keeps learning progress
    scripts = [
        script
        for folder in ("", "learn", "learn/figures")
        for script in sorted((ROOT / "assets" / folder).glob("*.js"))
    ]
    for script in scripts:
        text = script.read_text(encoding="utf-8")
        if script == storage:
            text = text.replace("localStorage", "")
        if re.search(network, text):
            issues.append(f"{script.name}: network, execution or persistence API")
        if shutil.which("node"):
            command = ["node", "--check", str(script)]
            if subprocess.run(command, capture_output=True).returncode:
                issues.append(f"{script.name}: syntax error")
    issues.extend(check_data())
    issues.extend(check_validation())
    for builder in ("build_static.py", "build_learn.py"):
        command = [sys.executable, str(SCRIPTS / builder), "--check"]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode:
            reason = result.stderr.strip().splitlines()[-1:] or ["failed"]
            issues.append(f"{builder} --check: {reason[0]}")
    for sheet in ("styles.css", "learn/learn.css"):
        css = (ROOT / "assets" / sheet).read_text(encoding="utf-8")
        if re.search(r"@import|url\s*\(\s*['\"]?(?:https?:)?//", css, re.I):
            issues.append(f"{sheet}: unexpected external stylesheet asset")
    issues.extend(check_lessons(lessons))
    if issues:
        print("\n".join(issues), file=sys.stderr)
        return 1
    count = sum(len(page.links) for page in pages.values())
    print(
        f"PASS: {len(pages)} pages with {len(lessons) - 1} lessons, {count} checked "
        "link/asset references, two frozen ranking-engine studies; no external runtime "
        "dependencies."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(check())
