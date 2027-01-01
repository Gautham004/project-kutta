"""Figures and tables of the Verification page, drawn from validation_data.json."""

# ruff: noqa: E501 (HTML fragments)
from __future__ import annotations

import json
from html import escape
from pathlib import Path

DATA = json.loads(
    (Path(__file__).parent / "validation_data.json").read_text(encoding="utf-8")
)
ROWS = DATA["rows"]
SCOPED = [row for row in ROWS if "cl_error" in row]
GRITS = ("80", "120", "180")
WHITE, CYAN, AMBER, GRAY = "#ECEEF4", "#38C9F5", "#FFC76B", "#8A90A6"
W, H = 390, 300
LEFT, RIGHT, TOP, BOTTOM = 56, 12, 34, 50


def minus(text: str) -> str:
    return text.replace("-", "−")


def marker(grit: str, x: float, y: float, color: str, filled: bool, title: str) -> str:
    """Circle, square or triangle, so the grit series differ by more than color."""
    shape = {
        "80": f"M{x - 4:.1f} {y:.1f}a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z",
        "120": f"M{x - 3.6:.1f} {y - 3.6:.1f}h7.2v7.2h-7.2Z",
        "180": f"M{x:.1f} {y - 4.8:.1f}l4.6 8.4h-9.2Z",
    }[grit]
    fill = color if filled else "#15161C"
    return f'<path d="{shape}" fill="{fill}" stroke="{color}" stroke-width="1.3"><title>{escape(title)}</title></path>'


def frame(title, label, x_label, x_range, x_ticks, y_range, y_ticks, digits, draw):
    (x0, x1), (y0, y1) = x_range, y_range

    def X(v):
        return LEFT + (v - x0) / (x1 - x0) * (W - LEFT - RIGHT)

    def Y(v):
        return H - BOTTOM - (v - y0) / (y1 - y0) * (H - TOP - BOTTOM)

    grid = ""
    for v in y_ticks:
        grid += f'<path d="M{LEFT} {Y(v):.1f}H{W - RIGHT}" stroke="{"#3A3D4A" if v == 0 else "#20222B"}"/>'
        grid += f'<text x="{LEFT - 8}" y="{Y(v) + 4:.1f}" text-anchor="end">{minus(format(v, f".{digits[1]}f"))}</text>'
    for v in x_ticks:
        grid += f'<text x="{X(v):.1f}" y="{H - BOTTOM + 19}" text-anchor="middle">{minus(format(v, f".{digits[0]}f"))}</text>'
    return (
        f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{escape(label)}" style="display: block; width: 100%">'
        f'<g class="m" font-size="12.5" fill="#A3A8B8">{grid}</g>'
        f'<path d="M{LEFT} {TOP}V{H - BOTTOM}H{W - RIGHT}" fill="none" stroke="#62677A"/>{draw(X, Y)}'
        f'<text x="{LEFT - 44}" y="16" font-size="14" fill="#ECEEF4">{title}</text>'
        f'<text x="{(LEFT + W - RIGHT) / 2}" y="{H - 8}" text-anchor="middle" font-size="14" fill="#ECEEF4">{x_label}</text></svg>'
    )


def describe(row: dict) -> str:
    text = f"{row['grit']} grit, α {row['alpha']}°: measured cl {row['cl']}, cd {row['cd']}"
    if "cl_error" in row:
        text += (
            f". Predicted cl {row['cl_predicted']:.4f}, cd {row['cd_predicted']:.5f}"
        )
    return minus(text)


def line(points) -> str:
    return f'<path d="M{"L".join(f"{x:.1f} {y:.1f}" for x, y in points)}" fill="none" stroke="{CYAN}" stroke-width="2.2"/>'


def charts() -> str:
    ordered = sorted(SCOPED, key=lambda row: row["alpha"])

    def points(X, Y, x, y, rows, tolerance=None):
        return "".join(
            marker(
                row["grit"],
                X(row[x]),
                Y(row[y]),
                AMBER if tolerance and abs(row[y]) > tolerance else WHITE,
                "cl_error" in row,
                describe(row),
            )
            for row in rows
        )

    def lift(X, Y):
        band = f'<rect x="{X(12):.1f}" y="{TOP}" width="{X(20) - X(12):.1f}" height="{H - TOP - BOTTOM}" fill="#1B1D25"/><text x="{X(16):.1f}" y="{Y(0.05):.1f}" text-anchor="middle" font-size="12.5" fill="#A3A8B8">not compared</text>'
        curve = line([(X(r["alpha"]), Y(r["cl_predicted"])) for r in ordered])
        return band + curve + points(X, Y, "alpha", "cl", ROWS)

    def polar(X, Y):
        curve = line([(X(r["cd_predicted"]), Y(r["cl_predicted"])) for r in ordered])
        return curve + points(X, Y, "cd", "cl", SCOPED)

    def error(key, tolerance):
        def draw(X, Y):
            band = f'<rect x="{LEFT}" y="{Y(tolerance):.1f}" width="{W - LEFT - RIGHT}" height="{Y(-tolerance) - Y(tolerance):.1f}" fill="{CYAN}" fill-opacity="0.12"/>'
            return band + points(X, Y, "alpha", key, SCOPED, tolerance)

        return draw

    angles = [-4, 0, 4, 8, 12]
    items = [
        frame(
            "Lift coefficient cl",
            "Lift against angle of attack. Predictions follow the measured points up to about 7 degrees and then lie above them.",
            "Angle of attack α, degrees",
            (-5, 20),
            [-4, 0, 4, 8, 12, 16, 20],
            (-0.6, 1.8),
            [-0.4, 0, 0.4, 0.8, 1.2, 1.6],
            (0, 1),
            lift,
        ),
        frame(
            "Lift coefficient cl",
            "Lift against drag. Predicted drag lies close to the measured points.",
            "Drag coefficient cd",
            (0.006, 0.0145),
            [0.006, 0.008, 0.010, 0.012, 0.014],
            (-0.6, 1.4),
            [-0.4, 0, 0.4, 0.8, 1.2],
            (3, 1),
            polar,
        ),
        frame(
            "Error in cl, predicted minus measured",
            "Lift errors grow with angle of attack. Nine points at 8 degrees and above lie outside the limit of 0.05.",
            "Angle of attack α, degrees",
            (-5, 12.5),
            angles,
            (-0.1, 0.1),
            [-0.1, -0.05, 0, 0.05, 0.1],
            (0, 2),
            error("cl_error", 0.05),
        ),
        frame(
            "Error in cd, predicted minus measured",
            "All drag errors lie inside the limit of 0.002.",
            "Angle of attack α, degrees",
            (-5, 12.5),
            angles,
            (-0.0025, 0.0025),
            [-0.002, -0.001, 0, 0.001, 0.002],
            (0, 3),
            error("cd_error", 0.002),
        ),
    ]
    notes = (
        "Measured and predicted lift. Hollow points were measured at angles outside the comparison.",
        "Measured and predicted lift against drag.",
        "The blue band is the lift limit, ±0.05. Amber points miss it.",
        "The blue band is the drag limit, ±0.002. Every point is inside.",
    )
    figures = "\n".join(
        f'<figure class="p" style="margin: 0; padding: 14px">{chart}<figcaption class="s" style="padding-top: 8px">{note}</figcaption></figure>'
        for chart, note in zip(items, notes, strict=True)
    )
    key = f'<li><svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M1 7H25" stroke="{CYAN}" stroke-width="2.4"/></svg>Predicted by NeuralFoil</li>'
    for grit in GRITS:
        key += f'<li><svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">{marker(grit, 8, 7, WHITE, True, "")}</svg>Measured, {grit} grit</li>'.replace(
            "<title></title>", ""
        )
    return f'<ul class="key">{key}</ul>\n<div class="charts">\n{figures}\n</div>'


def table(heads, rows, minimum: int, label: str) -> str:
    """heads: (title, is number). The first cell of each row names it."""
    top = "".join(
        f'<th scope="col"{" class=" + chr(34) + "r" + chr(34) if number else ""}>{title}</th>'
        for title, number in heads
    )
    body = ""
    for row in rows:
        cells = f'<th scope="row">{row[0]}</th>'
        for value, (_, number) in zip(row[1:], heads[1:], strict=True):
            cells += f'<td class="m r">{value}</td>' if number else f"<td>{value}</td>"
        body += f"<tr>{cells}</tr>"
    return f'<div class="w" tabindex="0" role="region" aria-label="{escape(label)}"><table class="t" style="min-width: {minimum}px"><thead><tr>{top}</tr></thead><tbody>{body}</tbody></table></div>'


def signed(value: float, digits: int) -> str:
    return minus(format(value, f"+.{digits}f"))


def nasa() -> str:
    heads = [
        ("Series", False),
        ("Points", True),
        ("Within limits", True),
        ("cl, mean error size", True),
        ("cl, mean error", True),
        ("cd, mean error size", True),
        ("cd, mean error", True),
    ]
    rows = [
        (name, DATA["series"][f"{grit} grit"])
        for name, grit in ((f"{g} grit", g) for g in GRITS)
    ] + [("All", DATA["summary"])]
    return table(
        heads,
        [
            [
                name,
                s["in_scope"],
                s["passed"],
                f"{s['cl']['mae']:.4f}",
                signed(s["cl"]["bias"], 4),
                f"{s['cd']['mae']:.5f}",
                signed(s["cd"]["bias"], 5),
            ]
            for name, s in rows
        ],
        720,
        "Summary of the NASA comparison",
    )


def points_table() -> str:
    heads = [
        ("Series", False),
        ("α", True),
        ("cl measured", True),
        ("cl predicted", True),
        ("Error", True),
        ("cd measured", True),
        ("cd predicted", True),
        ("Error", True),
        ("Both limits", False),
    ]
    rows = [
        [
            f"{r['grit']} grit",
            minus(f"{r['alpha']:.2f}°"),
            minus(f"{r['cl']:.4f}"),
            minus(f"{r['cl_predicted']:.4f}"),
            signed(r["cl_error"], 4),
            f"{r['cd']:.5f}",
            f"{r['cd_predicted']:.5f}",
            signed(r["cd_error"], 5),
            "Met"
            if r["status"] == "PASS"
            else '<span style="background: #3F2F14; padding: 1px 6px">Missed</span>',
        ]
        for r in SCOPED
    ]
    return table(heads, rows, 860, "Every compared NASA point")


def bars(index: int, limit: float, top: float, digits: int, title: str) -> str:
    """Typical error of each UIUC group. The dashed line is the limit for one point."""
    rows, width, left = DATA["uiuc"]["groups"], 390, 104
    scale = (width - left - 62) / top
    out = f'<text x="0" y="16" font-size="14" fill="{WHITE}">{title}</text>'
    for i, row in enumerate(rows):
        y = 34 + i * 29
        out += (
            f'<text class="m" x="0" y="{y + 13}" font-size="13" fill="#C3C7D4">{row[0]}</text>'
            f'<rect x="{left}" y="{y}" width="{row[index] * scale:.1f}" height="17" fill="#2E86A3"/>'
            f'<text class="m" x="{width}" y="{y + 13}" text-anchor="end" font-size="13" fill="{WHITE}">{row[index]:.{digits}f}</text>'
        )
    x = left + limit * scale
    out += f'<path d="M{x:.1f} 28V206" stroke="{AMBER}" stroke-width="1.6" stroke-dasharray="5 4"/><text x="{x:.1f}" y="222" text-anchor="middle" font-size="12.5" fill="{AMBER}">limit for one point, {limit}</text>'
    words = ", ".join(f"{row[0]} {row[index]}" for row in rows)
    return f'<svg viewBox="0 0 {width} 228" role="img" aria-label="{escape(title)}: {words}" style="display: block; width: 100%">{out}</svg>'


def uiuc() -> str:
    heads = [
        ("Section", False),
        ("Points", True),
        ("Both limits met", True),
        ("cl limit met", True),
        ("cd limit met", True),
        ("cl, mean error size", True),
        ("cd, mean error size", True),
    ]
    rows = [[*r[:5], f"{r[5]:.3f}", f"{r[6]:.4f}"] for r in DATA["uiuc"]["sections"]]
    charts = "".join(
        f'<div class="p" style="padding: 14px">{chart}</div>'
        for chart in (
            bars(1, 0.05, 0.145, 3, "Typical error in cl (root mean square)"),
            bars(2, 0.002, 0.0041, 4, "Typical error in cd (root mean square)"),
        )
    )
    return f'{table(heads, rows, 720, "Summary of the UIUC comparison")}\n<div class="charts">{charts}</div>'


def variants() -> str:
    names = {
        "Open TE, 5% trip (baseline)": "As compared: open trailing edge, transition at 5% chord",
        "Closed TE, 5% trip": "Closed trailing edge",
        "Open TE, 2% trip": "Transition at 2% chord",
        "Open TE, free transition": "Free transition",
    }
    heads = [
        ("One change at a time", False),
        ("Usable points", True),
        ("Both limits met", True),
        ("cl, mean error size", True),
        ("cd, mean error size", True),
        ("Outcome", False),
    ]
    rows = [
        [names[r[0]], f"{r[1]} of 29", r[2], f"{r[3]:.4f}", f"{r[4]:.5f}", r[5]]
        for r in DATA["uiuc"]["variants"]
    ]
    return table(heads, rows, 760, "Sensitivity of the NACA 0012 comparison")


BLOCKS = {
    "nasa_charts": charts,
    "nasa": nasa,
    "nasa_points": points_table,
    "uiuc": uiuc,
    "variants": variants,
}
