"""Build the Learn pages from the lesson files in website/content/learn.

    python3 website/scripts/build_learn.py          write the pages
    python3 website/scripts/build_learn.py --check  fail if a page is out of date

curriculum.toml   categories, in order
lessons/*.toml    one file per category, one [[lesson]] table per lesson
references.toml   sources that lessons cite by key
glossary.toml     terms that lessons mark as [[term]] or [[term|shown text]]
explore.html      template of the second, data-based figure some lessons show

Every lesson becomes a complete page in public/learn, readable without JavaScript.
Adding a lesson or a category needs no change to this script. Standard library only.
"""

# ruff: noqa: E501 (HTML fragments)
from __future__ import annotations

import json
import re
import sys
import tomllib
from html import escape
from pathlib import Path

import build_static
from mathml import convert

WEBSITE = Path(__file__).resolve().parents[1]
CONTENT = WEBSITE / "content" / "learn"
PUBLIC = WEBSITE / "public"
LEARN = PUBLIC / "learn"
FIGURES = PUBLIC / "assets" / "learn" / "figures"
POSTERS = PUBLIC / "assets" / "learn" / "posters"
LEVELS = ("Beginner", "Intermediate", "Advanced")
REQUIRED = (
    "id", "title", "level", "summary", "question", "example", "figure", "alt", "watch",
    "intuition", "engineering", "try", "misconceptions", "definitions", "equations",
    "assumptions", "quiz", "refs", "related",
)  # fmt: skip
OPTIONAL = (
    "second",
    "params",
    "still",
    "demo",
    "explore",
    "explore_note",
    "study",
    "also",
    "keywords",
)
# A second animation that shows the same principle from another side.
SECOND = {"figure", "title", "text", "alt"}
# Figures that replay stored predictions need the data file as well.
FIGURE_DATA = {"polar": ("data/learn.js",)}
EXPLORE_SCRIPTS = (
    "data/sections.js", "data/learn.js", "view.js", "chart.js", "core.js",
    "teaching.js", "learn/explore.js",
)  # fmt: skip


def read(name: str) -> dict:
    return tomllib.loads((CONTENT / name).read_text(encoding="utf-8"))


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class Curriculum:
    def __init__(self):
        self.categories = read("curriculum.toml")["category"]
        self.references = read("references.toml")
        self.terms = {slug(t["term"]): t for t in read("glossary.toml")["term"]}
        for term in list(self.terms.values()):
            for other in term.get("also", []):
                self.terms.setdefault(slug(other), term)
        self.lessons, self.used = {}, set()
        for category in self.categories:
            category["lessons"] = read(f"lessons/{category['id']}.toml")["lesson"]
            for lesson in category["lessons"]:
                self.check(lesson, category)
                lesson["category"] = category
                self.lessons[lesson["id"]] = lesson
        for lesson in self.lessons.values():
            for other in lesson["related"]:
                if other not in self.lessons:
                    raise ValueError(f"{lesson['id']}: unknown related lesson {other}")
        self.order = list(self.lessons.values())
        for lesson in self.order:  # "also" lists a lesson in a second category
            for other in lesson.get("also", []):
                if other not in {c["id"] for c in self.categories}:
                    raise ValueError(f"{lesson['id']}: unknown category {other}")

    def check(self, lesson: dict, category: dict) -> None:
        name = lesson.get("id", f"a lesson in {category['id']}")
        missing = [key for key in REQUIRED if not lesson.get(key)]
        unknown = set(lesson) - set(REQUIRED) - set(OPTIONAL)
        problems = [f"missing {key}" for key in missing]
        problems += [f"unknown field {key}" for key in sorted(unknown)]
        if not missing:
            if name in self.lessons:
                problems.append("duplicate id")
            if lesson["level"] not in LEVELS:
                problems.append("unknown level")
            if not (FIGURES / f"{lesson['figure']}.js").exists():
                problems.append(f"no figure named {lesson['figure']}")
            second = lesson.get("second")
            if second:
                if not SECOND <= set(second) <= SECOND | {"params", "still"}:
                    problems.append("second needs figure, title, text and alt")
                elif not (FIGURES / f"{second['figure']}.js").exists():
                    problems.append(f"no figure named {second['figure']}")
            problems += [
                f"unknown reference {r}"
                for r in lesson["refs"]
                if r not in self.references
            ]
            if not 0 <= lesson["quiz"]["answer"] < len(lesson["quiz"]["options"]):
                problems.append("quiz answer out of range")
        if problems:
            raise ValueError(f"{name}: {', '.join(problems)}")

    def rich(self, text: str, here: str = "", root: str = "") -> str:
        """Links to lessons, glossary terms, inline formulas and emphasis."""

        def lesson(match):
            if match[2] not in self.lessons:
                raise ValueError(f"{here}: unknown lesson link {match[2]}")
            return f'<a href="{root}{match[2]}.html">{match[1]}</a>'

        def term(match):
            key, _, shown = match[1].partition("|")
            if slug(key) not in self.terms:
                raise ValueError(f"{here}: unknown glossary term {key}")
            found = self.terms[slug(key)]
            ident = slug(found["term"])
            self.used.add(ident)
            return (
                f'<a class="term" href="{root}glossary.html#{ident}">{shown or key}</a>'
            )

        parts = re.split(r"(\$[^$]+\$)", text.strip())
        for i, part in enumerate(parts):
            if part.startswith("$"):
                parts[i] = convert(part[1:-1])
                continue
            part = escape(part, quote=False)
            part = re.sub(r"\[\[([^\]]+)\]\]", term, part)
            part = re.sub(r"\[([^\]]+)\]\(([a-z0-9-]+)\)", lesson, part)
            parts[i] = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", part)
        return "".join(parts)

    def paragraphs(self, text: str, here: str) -> str:
        blocks = [b for b in re.split(r"\n\s*\n", text.strip()) if b]
        return "\n".join(f"<p>{self.rich(b, here)}</p>" for b in blocks)


def words(lesson: dict) -> int:
    fields = ("question", "example", "watch", "intuition", "engineering")
    text = " ".join(lesson[f] for f in fields) + " ".join(lesson["try"])
    text += " ".join(" ".join(pair) for pair in lesson["misconceptions"])
    text += " " + lesson.get("second", {}).get("text", "")
    return len(re.findall(r"\w+", text))


def minutes(lesson: dict) -> int:
    """Reading at 180 words a minute, plus time for the animation and the question."""
    return round(words(lesson) / 180 + 2)


def head(title: str, description: str, scripts, root: str) -> str:
    tags = "\n".join(
        f'<script src="{root}assets/{s}" defer></script>' for s in ("site.js", *scripts)
    )
    return f"""<!doctype html>
<html lang="en" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{escape(description)}">
<meta name="theme-color" content="#08090C">
<title>{escape(title)} | Project Kutta</title>
<link rel="icon" type="image/svg+xml" href="{root}assets/favicon.svg">
<link rel="preload" href="{root}assets/fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{root}assets/styles.css">
<link rel="stylesheet" href="{root}assets/learn/learn.css">
{tags}
</head>
"""


def poster(lesson: dict, small: bool = False, suffix: str = "") -> str:
    name = f"{lesson['id']}{'-s' if small else suffix}.webp"
    if not (POSTERS / name).exists():
        print(f"missing picture {name}; run capture_figures.py", file=sys.stderr)
    return f"assets/learn/posters/{name}"


def size(path: Path) -> tuple[int, int]:
    """Width and height of a WebP file."""
    data = path.read_bytes()[:30] if path.exists() else b""
    if data[12:16] == b"VP8 ":
        width, height = (int.from_bytes(data[i : i + 2], "little") for i in (26, 28))
        return width & 0x3FFF, height & 0x3FFF
    if data[12:16] == b"VP8X":
        width, height = (int.from_bytes(data[i : i + 3], "little") for i in (24, 27))
        return width + 1, height + 1
    return 960, 500


def references(book: Curriculum, lesson: dict) -> str:
    rows = []
    for key in lesson["refs"]:
        source = book.references[key]
        name = escape(source["title"], quote=False)
        if "url" in source:
            name = f'<a class="x" href="{escape(source["url"])}">{name}</a>'
        rows.append(f"<li>{name}<span>{escape(source['by'], quote=False)}</span></li>")
    return "\n".join(rows)


def lesson_page(book: Curriculum, lesson: dict) -> str:
    here, category, quiz = lesson["id"], lesson["category"], lesson["quiz"]
    rich = lambda text: book.rich(text, here)  # noqa: E731
    index = book.order.index(lesson)
    before = book.order[index - 1] if index else None
    after = book.order[index + 1] if index + 1 < len(book.order) else None
    name = lesson["figure"]
    scripts = [
        "learn/physics.js", "learn/draw.js", *FIGURE_DATA.get(name, ()),
        "learn/player.js", f"learn/figures/{name}.js",
    ]  # fmt: skip
    second = ""
    if "second" in lesson:
        other = lesson["second"]
        scripts.append(f"learn/figures/{other['figure']}.js")
        settings = escape(json.dumps(other.get("params", {}), ensure_ascii=False))
        wide, high = size(POSTERS / f"{here}-2.webp")
        second = f"""<section>
<h2>{rich(other["title"])}</h2>
{book.paragraphs(other["text"], here)}
<figure class="fig" id="animation-2" data-figure="{other["figure"]}" data-params="{settings}">
<div class="stage"><img src="../{poster(lesson, suffix="-2")}" alt="{escape(other["alt"])}" width="{wide}" height="{high}" loading="lazy"></div>
</figure>
</section>
"""
    explore = ""
    if "explore" in lesson:
        scripts += [s for s in EXPLORE_SCRIPTS if s not in scripts]
        study = f' data-study="{lesson["study"]}"' if "study" in lesson else ""
        explore = f"""<section class="js-only">
<h2>Explore the data</h2>
<p>{rich(lesson.get("explore_note", "Look at stored section predictions."))}</p>
<div class="visual" data-model="{lesson["explore"]}"{study}></div>
</section>
"""
    scripts += ["learn/terms.js", "learn/store.js", "learn/lesson.js"]
    params = escape(
        json.dumps(lesson.get("params", {}), ensure_ascii=False), quote=True
    )
    siblings = "\n".join(
        f'<li><a href="{other["id"]}.html" data-lesson="{other["id"]}"'
        f"{' aria-current=' + chr(34) + 'page' + chr(34) if other is lesson else ''}>"
        f"{escape(other['title'], quote=False)}</a></li>"
        for other in category["lessons"]
    )
    definitions = "\n".join(
        f"<tr><td>{convert(symbol)}</td><td>{rich(meaning)}</td><td>{unit}</td></tr>"
        for symbol, meaning, unit in lesson["definitions"]
    )
    equations = "\n".join(
        f'<div class="equation"><div class="w">{convert(e["math"], True)}</div>'
        f"<p>{rich(e['note'])}</p></div>"
        for e in lesson["equations"]
    )
    assumptions = "\n".join(f"<li>{rich(a)}</li>" for a in lesson["assumptions"])
    tries = "\n".join(f"<li>{rich(t)}</li>" for t in lesson["try"])
    myths = "\n".join(
        f"<div><dt>{rich(myth)}</dt><dd>{rich(truth)}</dd></div>"
        for myth, truth in lesson["misconceptions"]
    )
    options = "\n".join(
        f'<li><button type="button" class="answer" data-right="{str(i == quiz["answer"]).lower()}">'
        f"{rich(option)}</button></li>"
        for i, option in enumerate(quiz["options"])
    )
    related = "\n".join(
        f'<li><a href="{r}.html">{escape(book.lessons[r]["title"], quote=False)}</a>'
        f"<span>{escape(book.lessons[r]['summary'], quote=False)}</span></li>"
        for r in lesson["related"]
    )
    demo = ""
    if "demo" in lesson:
        target, label = lesson["demo"]
        demo = f'<p><a class="q demo" href="../{target}">{escape(label, quote=False)}</a></p>\n'
    step = ""
    if before:
        step += f'<a class="q" href="{before["id"]}.html" rel="prev">Previous: {escape(before["title"], quote=False)}</a>'
    if after:
        step += f'<a class="b" href="{after["id"]}.html" rel="next">Next: {escape(after["title"], quote=False)}</a>'
    title = escape(lesson["title"], quote=False)
    width, height = size(POSTERS / f"{here}.webp")
    page = head(lesson["title"], lesson["summary"], scripts, "../")
    page += f"""<body class="pk">
<!-- static:header -->
<!-- /static:header -->
<main id="main" class="wrap lesson-page" data-lesson="{here}">
<nav class="crumbs" aria-label="Breadcrumb"><a href="../learn.html">Learn</a><a href="../learn.html#{category["id"]}">{escape(category["title"], quote=False)}</a></nav>
<div class="lesson-grid">
<article>
<header class="lesson-head">
<h1>{title}</h1>
<p class="facts"><span>{lesson["level"]}</span><span>About {minutes(lesson)} min</span><button type="button" class="x js-only" data-bookmark aria-pressed="false">Bookmark</button></p>
<p class="question">{rich(lesson["question"])}</p>
<p>{rich(lesson["example"])}</p>
</header>
<figure class="fig" id="animation" data-figure="{name}" data-params="{params}">
<div class="stage"><img src="../{poster(lesson)}" alt="{escape(lesson["alt"])}" width="{width}" height="{height}"></div>
</figure>
<section>
<h2>What to watch</h2>
{book.paragraphs(lesson["watch"], here)}
</section>
<section>
<h2>What is going on</h2>
{book.paragraphs(lesson["intuition"], here)}
</section>
{second}<section>
<h2>Try it</h2>
<ul class="tasks">
{tries}
</ul>
</section>
<section>
<h2>Why engineers care</h2>
{book.paragraphs(lesson["engineering"], here)}
{demo}</section>
{explore}<section>
<h2>Easy to get wrong</h2>
<dl class="myths">
{myths}
</dl>
</section>
<div class="level js-only" role="group" aria-label="Level of detail"><button type="button" class="g" data-level="intuitive" aria-pressed="true">Intuitive</button><button type="button" class="g" data-level="engineering" aria-pressed="false">Engineering</button><span class="s">Engineering opens the equations below in every lesson.</span></div>
<details class="math" id="engineering">
<summary>Equations, assumptions and units</summary>
<div>
{equations}
<h3>Symbols</h3>
<div class="w"><table class="t"><thead><tr><th scope="col">Symbol</th><th scope="col">Meaning</th><th scope="col">Unit</th></tr></thead><tbody>
{definitions}
</tbody></table></div>
<h3>Assumptions</h3>
<ul class="tasks">
{assumptions}
</ul>
</div>
</details>
<section class="quiz">
<h2>Check yourself</h2>
<p>{rich(quiz["q"])}</p>
<ol>
{options}
</ol>
<p class="why" role="status">{rich(quiz["why"])}</p>
</section>
<section>
<h2>Related lessons</h2>
<ul class="related">
{related}
</ul>
</section>
<section>
<h2>References</h2>
<ul class="references">
{references(book, lesson)}
</ul>
</section>
<nav class="step" aria-label="Lessons">{step}</nav>
</article>
<aside><nav aria-label="{escape(category["title"])}"><h2>{escape(category["title"], quote=False)}</h2><ul>
{siblings}
</ul></nav></aside>
</div>
</main>
<!-- static:footer -->
<!-- /static:footer -->
"""
    if explore:
        page += (CONTENT / "explore.html").read_text(encoding="utf-8")
    return page + "</body>\n</html>\n"


def card(book: Curriculum, lesson: dict) -> str:
    title = escape(lesson["title"], quote=False)
    search = " ".join([lesson["question"], *lesson.get("keywords", [])])
    search = re.sub(r"[\[\]$*]|\([a-z-]+\)", " ", search)
    return f"""<li class="card" data-lesson="{lesson["id"]}" data-level="{lesson["level"]}" data-search="{escape(search)}"><a href="learn/{lesson["id"]}.html"><img class="preview" src="{poster(lesson, True)}" alt="" width="480" height="270" loading="lazy"><h3>{title}</h3></a><p>{escape(lesson["summary"], quote=False)}</p><p class="facts"><span>{lesson["level"]}</span><span>{minutes(lesson)} min</span></p></li>"""


def landing(book: Curriculum) -> str:
    count = len(book.order)
    blocks, jumps = [], []
    for category in book.categories:
        shown = category["lessons"] + [
            other for other in book.order if category["id"] in other.get("also", [])
        ]
        cards = "\n".join(card(book, lesson) for lesson in shown)
        title = escape(category["title"], quote=False)
        jumps.append(f'<li><a href="#{category["id"]}">{title}</a></li>')
        blocks.append(f"""<section class="category" id="{category["id"]}" aria-labelledby="{category["id"]}-title">
<div class="category-head"><h2 id="{category["id"]}-title">{title}</h2><p>{escape(category["summary"], quote=False)}</p><p class="s" data-progress></p></div>
<ul class="cards">
{cards}
</ul>
</section>""")
    options = "".join(
        f'<option value="{c["id"]}">{escape(c["title"], quote=False)}</option>'
        for c in book.categories
    )
    levels = "".join(f'<option value="{v}">{v}</option>' for v in LEVELS)
    body = "\n".join(blocks)
    page = head(
        "Learn aerodynamics",
        "Free interactive lessons on aerodynamics, from candle smoke and boundary layers to shock waves and CFD.",
        ("learn/store.js", "learn/index.js"),
        "",
    )
    return f"""{page}<body class="pk">
<!-- static:header -->
<!-- /static:header -->
<main id="main" class="wrap learn-home">
<header class="learn-head">
<h1>Learn aerodynamics</h1>
<p>{count} short lessons, each built around an animation you can change. Start with the pictures, and open the equations when you want them. Free, with no account.</p>
<ul class="jumps">{"".join(jumps)}<li><a href="learn/glossary.html">Glossary</a></li></ul>
</header>
<div id="finder" class="js-only"></div>
<p id="nothing" class="p" hidden>No lesson matches. Try a shorter word or clear the filters.</p>
{body}
</main>
<!-- static:footer -->
<!-- /static:footer -->
<template id="finder-template">
<div class="finder"><label class="wide"><span class="s">Search lessons</span><input type="search" class="f" id="search" placeholder="Try stall, shock or viscosity" autocomplete="off"></label><label><span class="s">Category</span><select class="f" id="category"><option value="">All categories</option>{options}</select></label><label><span class="s">Level</span><select class="f" id="level"><option value="">All levels</option>{levels}</select></label><label><span class="s">Show</span><select class="f" id="show"><option value="">All lessons</option><option value="todo">Not finished</option><option value="saved">Bookmarked</option></select></label></div>
<div class="status"><p role="status" id="count"></p><a class="x" id="resume" hidden></a><button type="button" class="x" id="reset" hidden>Clear my progress</button></div>
</template>
</body>
</html>
"""


def glossary(book: Curriculum) -> str:
    seen, rows = set(), []
    for term in sorted(book.terms.values(), key=lambda t: t["term"].lower()):
        ident = slug(term["term"])
        if ident in seen:
            continue
        seen.add(ident)
        lesson = ""
        if "lesson" in term:
            target = book.lessons[term["lesson"]]
            lesson = f' <a class="x" href="{target["id"]}.html">{escape(target["title"], quote=False)}</a>'
        rows.append(
            f'<div id="{ident}"><dt>{escape(term["term"], quote=False)}</dt><dd>{book.rich(term["text"], ident)}{lesson}</dd></div>'
        )
    page = head(
        "Glossary", "Plain-language definitions of aerodynamics terms.", (), "../"
    )
    return f"""{page}<body class="pk">
<!-- static:header -->
<!-- /static:header -->
<main id="main" class="wrap lesson-page">
<nav class="crumbs" aria-label="Breadcrumb"><a href="../learn.html">Learn</a></nav>
<header class="lesson-head"><h1>Glossary</h1><p>Short definitions of the terms used in the lessons.</p></header>
<dl class="glossary">
{chr(10).join(rows)}
</dl>
</main>
<!-- static:footer -->
<!-- /static:footer -->
</body>
</html>
"""


def terms_script(book: Curriculum) -> str:
    """Definitions for the pop-up that lessons show when a marked term is pressed."""
    data = {}
    for term in book.terms.values():
        text = re.sub(r"\[\[(?:[^|\]]+\|)?([^\]]+)\]\]", r"\1", term["text"])
        text = re.sub(r"\[([^\]]+)\]\([a-z0-9-]+\)", r"\1", text).replace("*", "")
        data[slug(term["term"])] = [term["term"], text.replace("$", "")]
    body = json.dumps(dict(sorted(data.items())), ensure_ascii=False, indent=1)
    return f"/* Generated by website/scripts/build_learn.py from content/learn/glossary.toml. */\nwindow.KUTTA_TERMS={body};\n"


def pages(book: Curriculum) -> dict[Path, str]:
    result = {
        LEARN / f"{lesson['id']}.html": lesson_page(book, lesson)
        for lesson in book.order
    }
    result[LEARN / "glossary.html"] = glossary(book)
    result[PUBLIC / "learn.html"] = landing(book)
    for path, text in result.items():
        name = path.relative_to(PUBLIC).as_posix()
        result[path] = build_static.render(name, text)
    result[PUBLIC / "assets" / "learn" / "terms.js"] = terms_script(book)
    return result


def main() -> int:
    book = Curriculum()
    built = pages(book)
    stale = [
        path
        for path, text in built.items()
        if not path.exists() or path.read_text(encoding="utf-8") != text
    ]
    extra = [path for path in LEARN.glob("*.html") if path not in built]
    if "--check" in sys.argv:
        if stale or extra:
            names = ", ".join(p.name for p in stale + extra)
            print(f"Run website/scripts/build_learn.py: {names}", file=sys.stderr)
            return 1
    else:
        LEARN.mkdir(exist_ok=True)
        for path in stale:
            path.write_text(built[path], encoding="utf-8")
        for path in extra:
            path.unlink()
    print(
        f"Learn: {len(book.order)} lessons in {len(book.categories)} categories, "
        f"{len(stale)} pages {'stale' if '--check' in sys.argv else 'written'}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
