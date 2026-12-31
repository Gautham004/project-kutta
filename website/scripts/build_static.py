"""Write the repeated and data-driven HTML of the website into its pages.

    python3 website/scripts/build_static.py          update the pages
    python3 website/scripts/build_static.py --check  fail if a page is out of date

Pages stay plain HTML files that need no build step to host. Blocks between
<!-- static:name --> and <!-- /static:name --> are owned by this script: the header,
the footer, the lesson text, and the figures and tables taken from the frozen studies.
They keep the content readable without JavaScript. Standard library only.
"""

# ruff: noqa: E501 (HTML fragments)
from __future__ import annotations

import json
import re
import sys
from html import escape
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "public"
DATA = PUBLIC / "assets" / "data"
REPOSITORY = "https://github.com/Gautham004/project-kutta"
DOCUMENTS = f"{REPOSITORY}/blob/main/docs"
NAVIGATION = (
    ("demos.html", "Demonstrations"),
    ("learn.html", "Learn"),
    ("guide.html", "Tutorial"),
    (f"{REPOSITORY}/tree/main/docs", "Documentation"),
)
MARK = (
    '<svg viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><path '
    'd="M1.5 8.2C2.4 3.4 8.6 1.4 15 2.2C21.6 3 27.6 5.8 32.5 9.4C24 10.6 5 12.6 1.5 '
    '8.2Z" fill="none" stroke="#ECEEF4" stroke-width="1.6" stroke-linejoin="round"/>'
    "</svg>"
)
GITHUB = (
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" '
    'fill="currentColor"><path d="'
    "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.86c-2.78.61-3.37-1.18-"
    "3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1.01.07 1.54 "
    "1.03 1.54 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4"
    ".55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84"
    "-.27 2.75 1.02a9.52 9.52 0 0 1 5 0c1.9-1.29 2.74-1.02 2.74-1.02.55 1.38.2 "
    "2.4.1 2.65a3.85 3.85 0 0 1 1.03 2.68c0 3.84-2.34 4.69-4.57 4.94.36.31.68.9"
    "2.68 1.86v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"
    '"/></svg>'
)
STYLES = (("#38C9F5", ""), ("#A08BFF", "9 4"), ("#ECEEF4", ""))


def load(name: str):
    text = (DATA / name).read_text(encoding="utf-8")
    start = text.index("=", text.index("window.")) + 1
    return json.loads(text[start:].strip().rstrip(";"))


SECTIONS = {s["id"]: s for s in load("sections.js")["sections"]}
STUDIES = {s["id"]: s for s in load("studies.js")}
LEARN = load("learn.js")
TOPICS = load("topics.js")
PLANS = json.loads((Path(__file__).parent / "plan_views.json").read_text())


def minus(text: str) -> str:
    return text.replace("-", "−")


def outline(section, width: float, left: float, middle: float) -> str:
    """Draw a stored section as an SVG path on the same grid as the page scripts."""
    import math

    count = len(section["yu"])
    grid = [0.5 * (1 - math.cos(math.pi * i / (count - 1))) for i in range(count)]
    points = [(x, y) for x, y in zip(grid, section["yu"], strict=True)][::-1]
    points += [(x, y) for x, y in zip(grid, section["yl"], strict=True)][1:]
    text = "L".join(
        f"{left + x * width:.1f} {middle - y * width:.1f}" for x, y in points
    )
    return f"M{text}Z"


def header(page: str) -> str:
    def links() -> str:
        items = []
        for target, label in NAVIGATION:
            current = ' aria-current="page"' if target == page else ""
            items.append(f'<a class="ni" href="{target}"{current}>{label}</a>')
        return "".join(items)

    landing = "1" if page == "index.html" else "0"
    download = ' aria-current="page"' if page == "download.html" else ""
    return f"""<a class="skip" href="#main">Skip to content</a>
<div class="hd" data-l="{landing}" data-sc="0"><header class="fh">
<a class="lg" href="index.html" aria-label="Project Kutta home">{MARK}<span>Project Kutta</span></a>
<nav class="nl" aria-label="Main">{links()}</nav>
<div class="ac"><a class="od" href="download.html"{download}>Get the desktop app</a><span class="dv" aria-hidden="true"></span><a class="ib tx" href="{REPOSITORY}" aria-label="Project Kutta on GitHub">{GITHUB}<span>GitHub</span></a><button type="button" class="ib mb" aria-expanded="false" aria-controls="menu" aria-label="Open menu"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 6H17M3 10H17M3 14H17"/></svg></button></div>
<nav class="pn mn" id="menu" aria-label="Menu" hidden>{links()}<a class="ni" href="download.html"{download}>Get the desktop app</a></nav>
</header></div>"""


def footer(page: str) -> str:
    solver = load("sections.js")["meta"]["solver"]
    width = "wrap wide" if page == "demos.html" else "wrap"
    return f"""<footer class="{width}"><div class="s" style="border-top: 1px solid #272933; margin-top: 12px; padding: 18px 0 40px; display: flex; flex-wrap: wrap; gap: 8px 40px"><span style="flex: 1 1 420px">Demonstration data. Coefficients are precomputed {solver["name"]} {solver["version"]} predictions, not wind-tunnel measurements. Verify before any design decision.</span><span>Geometry: NACA four-digit equations</span><span style="display: flex; flex-wrap: wrap; gap: 0 20px"><a class="x" href="{REPOSITORY}">Source</a><a class="x" href="{DOCUMENTS}/ENGINEERING_METHODOLOGY.md">Methodology</a><a class="x" href="{REPOSITORY}/issues">Feedback</a><a class="x" href="{REPOSITORY}/blob/main/LICENSE">License</a><a class="x" href="{REPOSITORY}/blob/main/THIRD_PARTY_NOTICES.md">Third-party notices</a></span></div></footer>"""


def plan(name: str, fill: str = "#1D2029", stroke: str = "#ECEEF4", detail=True) -> str:
    view = PLANS[name]
    halves = ""
    for matrix in ("matrix(1 0 0 1 0 0)", "matrix(-1 0 0 1 160 0)"):
        shapes = "".join(
            f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="1.15" '
            'stroke-linejoin="round"/>'
            for d in view["p"]
        )
        if detail:
            shapes += (
                f'<path d="{view["x"]}" fill="none" stroke="{stroke}" '
                'stroke-width="0.6" opacity="0.7"/>'
            )
            if view["r"]:
                shapes += (
                    f'<path d="{view["r"]}" fill="none" stroke="#8A90A6" '
                    'stroke-dasharray="3 2"/>'
                )
        halves += f'<g transform="{matrix}">{shapes}</g>'
    return halves


def strip(page: str) -> str:
    items = []
    for index, key in enumerate(LEARN["shown"]):
        section = SECTIONS[key]
        items.append(
            f'<button type="button" class="sx" aria-pressed="{str(not index).lower()}">'
            '<svg viewBox="0 -5 150 38" aria-hidden="true" style="width: 100%; '
            f'max-width: 150px; display: block"><path d="{outline(section, 140, 1, 21)}" '
            'fill="none" stroke="currentColor" stroke-width="1.5" '
            'stroke-linejoin="round"/></svg><span class="m" style="font-size: 14px">'
            f"{section['name']}</span></button>"
        )
    return "\n".join(items)


def figure(label: str, body: str, title: str, text: str) -> str:
    return (
        '<li style="display: flex; flex-direction: column; gap: 12px"><svg '
        f'viewBox="0 0 220 132" role="img" aria-label="{escape(label)}" style="width: '
        f'100%; display: block; border-top: 1px solid #62677A">{body}</svg><h3 '
        f'style="font-size: 17px; font-weight: 500">{title}</h3><p class="s">{text}</p>'
        "</li>"
    )


def how(page: str) -> str:
    """Five small figures drawn from the frozen UAV study."""
    study = STUDIES["uav"]
    cruise = next(c for c in study["conditions"] if c["n"] == "Cruise")
    excluded = {row["id"] for row in study["out"]}
    chosen = ("naca0009", "naca5412", "naca2412", "naca4412", "naca6409", "naca5415")
    plain, cut, crossed = "", "", 0
    for i, key in enumerate(chosen):
        left, middle = (118 if i % 2 else 8), 32 + i // 2 * 42
        d = outline(SECTIONS[key], 94, left, middle)
        plain += f'<path d="{d}" fill="none" stroke="#38C9F5" stroke-width="1.3"/>'
        if key in excluded:
            crossed += 1
            cut += (
                f'<path d="{d}" fill="none" stroke="#62677A" stroke-width="1.3" '
                f'stroke-dasharray="3 3"/><path d="M{left + 42} {middle - 9}l12 12m0 '
                '-12l-12 12" stroke="#FFC76B" stroke-width="1.4"/>'
            )
        else:
            cut += f'<path d="{d}" fill="#1B2A35" stroke="#38C9F5" stroke-width="1.3"/>'

    top = study["pass"][:4]
    polars = study["polars"]["Cruise"]

    def ratios(key):
        p = polars[key]
        low, high = p["k"][0], p["k"][2]
        return [(p["cl"][i], p["cl"][i] / p["cd"][i]) for i in range(low, high + 1)]

    highest = max(value for row in top for _, value in ratios(row["id"])) * 1.08
    curves = ""
    for row, (color, dash) in zip(top, STYLES, strict=False):
        points = "L".join(
            f"{20 + cl / 1.6 * 190:.1f} {112 - value / highest * 96:.1f}"
            for cl, value in ratios(row["id"])
            if 0 <= cl <= 1.6
        )
        curves += (
            f'<path d="M{points}" fill="none" stroke="{color}" stroke-width="1.6" '
            f'stroke-dasharray="{dash}"/>'
        )
    at = 20 + cruise["cl"] / 1.6 * 190
    bars = ""
    for i, row in enumerate(top):
        width = 2.12 * row["score"]
        color = "#2E86A3" if i else "#FF3695"
        label = f"{i + 1}. {SECTIONS[row['id']]['name']}  {row['score']:.1f}"
        bars += (
            f'<path d="M2 {24 + i * 30}h{width:.1f}v6h-{width:.1f}z" fill="{color}"/>'
            f'<text x="2" y="{18 + i * 30}" class="m" font-size="12" fill="#ECEEF4">'
            f"{label}</text>"
        )
    craft = study["aircraft"]
    mission = (
        '<g transform="translate(46 2) scale(0.8)">'
        + plan("uav", "#1B2A35", detail=False)
        + '</g><path d="M52.4 112H167.6M52.4 107V117M167.6 107V117" stroke="#38C9F5" '
        'fill="none"/><path d="M20 78V40M16 47L20 39L24 47" stroke="#FF3695" '
        'stroke-width="1.6" fill="none"/><g class="m" font-size="12" fill="#ECEEF4">'
        f'<text x="110" y="129" text-anchor="middle">{craft["span"]} m</text>'
        f'<text x="8" y="30">{cruise["v"]} m/s</text></g>'
    )
    axes = (
        '<path d="M20 112H212M20 112V14" stroke="#62677A" fill="none"/>'
        f'<path d="M{at:.1f} 14V112" stroke="#FF3695" stroke-dasharray="3 3"/>{curves}'
        '<g class="m" font-size="12" fill="#A3A8B8"><text x="24" y="24">L/D</text>'
        '<text x="210" y="127" text-anchor="end">cl</text></g>'
    )
    leaders = ", ".join(f"{SECTIONS[r['id']]['name']} {r['score']:.1f}" for r in top)
    count, passed = study["count"], len(study["pass"])
    return "\n".join(
        [
            figure(
                "Aircraft plan view with span and speed",
                mission,
                "1. Define the mission",
                "Aircraft, speeds, altitude, and what matters most.",
            ),
            figure(
                "Six NACA four-digit airfoils",
                plain,
                "2. Discover candidates",
                f"{count} NACA four-digit sections in this study.",
            ),
            figure(
                f"The same six sections, with {crossed} crossed out for missing a "
                "constraint",
                cut,
                "3. Apply mandatory constraints",
                f"{passed} of {count} pass. Every exclusion keeps its reason.",
            ),
            figure(
                "Predicted lift-to-drag curves at the cruise condition",
                axes,
                "4. Evaluate performance",
                "Lift, drag and moment at every flight condition.",
            ),
            figure(
                f"Top four: {leaders}",
                bars,
                "5. Rank and compare",
                "Scored by the study’s priorities, with strengths and trade-offs.",
            ),
        ]
    )


AIRCRAFT = (
    ("uav", "Long-endurance UAV", "3.2 m span, 12 kg", "cruise 19 m/s"),
    ("cargo", "High-lift cargo aircraft", "16 m span, 2,600 kg", "cruise 53 m/s"),
    ("glider", "Glider", "15 m span, 480 kg", "cruise 38 m/s"),
    ("ga", "General aviation aircraft", "11 m span, 1,100 kg", "cruise 60 m/s"),
    ("fast", "High-speed aircraft", "28 m span, 42,000 kg", "cruise 231 m/s"),
    ("rc", "RC aircraft", "1.6 m span, 2.2 kg", "cruise 15 m/s"),
)


def aircraft(page: str) -> str:
    cards = []
    for key, name, size, speed in AIRCRAFT:
        fast = key == "fast"
        art = plan(key, "#1C1A16", "#D9C08E") if fast else plan(key)
        body = (
            '<svg viewBox="0 0 160 118" aria-hidden="true" style="width: 100%; '
            f'display: block">{art}<path d="M80 2V116" stroke="#62677A" '
            'stroke-width="0.5" stroke-dasharray="7 2 1.5 2"/></svg><span '
            f'style="font-weight: 500; line-height: 1.3">{name}</span><span class="m" '
            'style="font-size: 13px; color: #A3A8B8; line-height: 1.5">'
            f"{size}<br>{speed}</span>"
        )
        if key in STUDIES:
            cards.append(
                f'<a class="tp" href="demos.html#{key}">{body}<span class="s" '
                'style="line-height: 1.4; color: #FF9BCB">Open the demonstration</span>'
                "</a>"
            )
        else:
            note = (
                '<span style="font-size: 13px; line-height: 1.4; color: #FFC76B">'
                "Outside solver range: Mach 0.78, limit 0.3</span>"
                if fast
                else '<span class="s" style="line-height: 1.4">Planned desktop '
                "template</span>"
            )
            cards.append(
                f'<div class="tp" style="border-style: dashed">{body}{note}</div>'
            )
    return "\n".join(cards)


def topics(page: str) -> str:
    columns = []
    for index, group in enumerate(TOPICS["groups"]):
        rows = "".join(
            f'<li><a href="#{t["id"]}">{t["name"]}</a></li>'
            for t in TOPICS["topics"]
            if t["group"] == index
        )
        columns.append(
            '<div><h2 style="font-size: 16px; font-weight: 600; padding-bottom: 4px">'
            f"{group}</h2><ul>{rows}</ul></div>"
        )
    return "\n".join(columns)


def lessons(page: str) -> str:
    articles, rows = [], TOPICS["topics"]
    for i, topic in enumerate(rows):
        following = rows[(i + 1) % len(rows)]
        use = ""
        if "link" in topic:
            target, label = topic["link"]
            use = f'<a class="q" href="{target}">{label}</a>'
        articles.append(
            f'<article class="lesson" id="{topic["id"]}" style="min-width: 0; display: '
            'flex; flex-direction: column; gap: 20px">\n<h2 style="font-size: 28px; '
            'font-weight: 500; letter-spacing: -0.01em; line-height: 1.2">'
            f'{topic["name"]}</h2>\n<p style="font-size: 17px; max-width: 66ch">'
            f'{topic["text"]}</p>\n<div class="visual js-only" data-model="{topic["model"]}" '
            'style="display: flex; flex-direction: column; gap: 20px"></div>\n<div '
            'style="border-top: 1px solid #272933; padding-top: 14px; display: flex; '
            'flex-direction: column; gap: 8px; align-items: flex-start"><h3 '
            'style="font-size: 17px; font-weight: 600">What it means when choosing a '
            f'section</h3><p style="max-width: 66ch">{topic["takeaway"]}</p><div '
            'style="display: flex; flex-wrap: wrap; gap: 10px; padding-top: 6px">'
            f'{use}<a class="q" href="#{following["id"]}">Next: {following["name"]}</a>'
            "</div></div>\n</article>"
        )
    return "\n".join(articles)


def studies(page: str) -> str:
    """Plain summary of both studies, shown when JavaScript is unavailable."""
    blocks = []
    for study in STUDIES.values():
        cruise = next(c for c in study["conditions"] if c["n"] == "Cruise")
        rows = "".join(
            f'<tr><td class="m">{r["rank"]}</td><td style="font-weight: 600">'
            f'{SECTIONS[r["id"]]["name"]}</td><td class="m r">{r["score"]:.1f}</td>'
            f'<td class="m r">{r["ld"]:.0f}</td><td class="m r">{r["clmax"]:.2f}</td>'
            f'<td class="m r">{minus(format(r["cm"], ".3f"))}</td></tr>'
            for r in study["pass"]
        )
        blocks.append(
            f'<section id="{study["id"]}" class="study-static" style="padding: 18px 0 '
            '40px; display: flex; flex-direction: column; gap: 14px"><h2 '
            f'style="font-size: 32px; font-weight: 500">{study["title"]}</h2><p '
            f'class="m s">{cruise["v"]} m/s at {study["aircraft"]["altitude"]} m, Re '
            f"{cruise['re']:,}, cl {cruise['cl']:.2f}. {len(study['pass'])} of "
            f'{study["count"]} pass.</p><div class="p"><div class="w"><table '
            'class="t" style="min-width: 620px"><thead><tr><th scope="col">Rank</th>'
            '<th scope="col">Airfoil</th><th scope="col" class="r">Score</th><th '
            'scope="col" class="r">Cruise L/D</th><th scope="col" class="r">est. '
            'cl,max</th><th scope="col" class="r">cm cruise</th></tr></thead><tbody>'
            f"{rows}</tbody></table></div></div></section>"
        )
    return "\n".join(blocks)


BLOCKS = {
    "header": header,
    "footer": footer,
    "strip": strip,
    "how": how,
    "aircraft": aircraft,
    "topics": topics,
    "lessons": lessons,
    "studies": studies,
}


def render(page: str, text: str) -> str:
    def replace(match: re.Match) -> str:
        name = match[1]
        return f"<!-- static:{name} -->\n{BLOCKS[name](page)}\n<!-- /static:{name} -->"

    pattern = r"<!-- static:(\w+) -->.*?<!-- /static:\1 -->"
    return re.sub(pattern, replace, text, flags=re.S)


def main() -> int:
    stale = []
    for path in sorted(PUBLIC.glob("*.html")):
        text = path.read_text(encoding="utf-8")
        updated = render(path.name, text)
        if updated != text:
            stale.append(path.name)
            if "--check" not in sys.argv:
                path.write_text(updated, encoding="utf-8")
    if "--check" in sys.argv and stale:
        print(
            f"Run website/scripts/build_static.py: {', '.join(stale)}", file=sys.stderr
        )
        return 1
    print(f"Static blocks: {'current' if not stale else 'updated ' + ', '.join(stale)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
