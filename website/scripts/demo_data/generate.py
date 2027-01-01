"""Freeze the website's two example studies and the Learn curves.

Run from the repository root with the optional solver installed:

    python -m pip install -e "./engine[aero]"
    python website/scripts/demo_data/generate.py

The ranking, the exclusions and every sensitivity case come from the Kutta engine's
rank_mission (Phase 5), run on the mission and policy files in public/assets/studies.
The same files work with `kutta rank evaluate`. This script selects and words the
results. It adds only descriptive figures, each named as such on the page: the spread of
points per preference, near ties, and the non-dominated points of the trade-space plots.
The website displays the stored output and never runs this code.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import sys
from datetime import date
from pathlib import Path

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import OperatingPoint
from kutta_core.aero.neuralfoil_adapter import NeuralFoilSolver
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import NACA_GENERATOR_VERSION, naca_source_record
from kutta_core.mission.io import mission_from_dict
from kutta_core.ranking.candidates import from_naca
from kutta_core.ranking.engine import rank_mission
from kutta_core.ranking.io import policy_from_dict

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "public" / "assets"
OUTPUT = ASSETS / "data"
INPUTS = ASSETS / "studies"
CAMBERS = (0, 1, 2, 3, 4, 5, 6)
THICKNESSES = (6, 9, 12, 15, 18, 21)
DIGITS = [f"{c}{4 if c else 0}{t:02d}" for c in CAMBERS for t in THICKNESSES]
GRID = [0.5 * (1 - math.cos(math.pi * i / 60)) for i in range(61)]
ALPHAS = [float(a) for a in range(-8, 21)]
NEAR_TIE = 3.0  # points; a reading aid, not an uncertainty

STUDIES = (
    {
        "id": "uav",
        "title": "Long-endurance UAV study",
        "short": "Long-endurance UAV",
        "span": 3.2,
        "notes": [
            "Example mission and priorities. Not a real aircraft.",
            "Every section cl target is approximated by the aircraft CL. The local "
            "value depends on planform, twist, trim load and spanwise position.",
        ],
        "measured": "For NACA 2414 and 2415 at Reynolds numbers of 100k to 300k, "
        "predicted cl differed from wind-tunnel data by 0.095 on average, and cd by "
        "0.0015. Those averages belong to that sample of 60 points. They are not error "
        "bars for the sections ranked here. Small differences in score are not robust.",
    },
    {
        "id": "ga",
        "title": "General aviation study",
        "short": "General aviation aircraft",
        "span": 11,
        "notes": [
            "Example mission and priorities. Not a real aircraft.",
            "Every section cl target is approximated by the aircraft CL. The local "
            "value depends on planform, twist, trim load and spanwise position.",
            "Takeoff and landing are left out on purpose. With clean-section targets of "
            "cl 1.43 and 1.53 for those phases, none of these 42 sections is eligible "
            "under this study’s bounds, solver settings and confidence policy. That run "
            "is one of the sensitivity cases. It does not show that a real aircraft "
            "needs flaps, or that a particular flap would reach these targets.",
        ],
        "measured": "For NACA 0012 at a Reynolds number of 6M, predicted cl differed "
        "from wind-tunnel data by 0.038 on average, and cd by 0.0002. Those "
        "averages belong to that sample of 29 points. They are not error bars for the "
        "sections ranked here. No cambered section has been compared near this study’s "
        "conditions, and small differences in score are not robust.",
    },
)
METRICS = {
    "cl_over_cd": {
        "n": "Lift-to-drag ratio",
        "unit": "Section L/D at each target cl",
        "digits": 0,
        "learn": "ld",
        "rel": "Predicted",
    },
    "abs_cm": {
        "n": "Pitching moment",
        "unit": "|cm| about the quarter chord",
        "digits": 3,
        "learn": "cm",
        "rel": "Predicted",
    },
    "thickness_ratio": {
        "n": "Thickness",
        "unit": "Maximum thickness, % of chord",
        "digits": 1,
        "scale": 100,
        "learn": "tradeoffs",
        "rel": "Geometry",
    },
}
TRANSITION = (
    ("Free, N12", 12.0, 1.0),
    ("Free, N9", 9.0, 1.0),
    ("Free, N5", 5.0, 1.0),
    ("Fixed 5%", 9.0, 0.05),
)
# Learn: the six sections of the landing scene.
SHOWN = ("naca4412", "naca2412", "naca0012", "naca6409", "naca4418", "naca2415")
LEARN_RE = (1e5, 2e5, 3e5, 5e5, 7e5, 1e6, 1.5e6, 2e6, 3e6, 4.5e6, 6e6)


class Recall(NeuralFoilSolver):
    """Keeps results of identical requests, so reruns with new weights are quick."""

    def __init__(self, model="large"):
        super().__init__(model)
        self.kept = {}

    def analyze_points(self, geometry, points):
        key = (geometry.geometry_id, tuple(points))
        if key not in self.kept:
            self.kept[key] = super().analyze_points(geometry, points)
        return self.kept[key]


def rounded(value, digits):
    return None if value is None else round(value, digits)


def ordinates(surface) -> list[float]:
    """Sample one surface on the drawing grid by linear interpolation in x."""
    points = sorted(surface)
    values = []
    for x in GRID:
        below = max((p for p in points if p[0] <= x), default=points[0])
        above = min((p for p in points if p[0] >= x), default=points[-1])
        span = above[0] - below[0]
        share = (x - below[0]) / span if span else 0.0
        values.append(round(below[1] + share * (above[1] - below[1]), 5))
    return values


def build_sections():
    """Generate a regular NACA four-digit family, so no candidate is hand-picked."""
    sections, geometries = [], {}
    for digits in DIGITS:
        source = naca_source_record(digits)
        geometry = parse_dat(source.raw_content.decode())
        camber, thickness = int(digits[0]), int(digits[2:])
        upper = ordinates(geometry.upper_surface)
        lower = ordinates(geometry.lower_surface)
        upper[0] = lower[0] = 0.0
        sections.append(
            {
                "id": f"naca{digits}",
                "name": source.designation,
                "fam": "NACA 4-digit",
                "t": float(thickness),
                "xt": 30.0,
                "c": float(camber),
                "xc": 40.0 if camber else None,
                "sym": not camber,
                "yu": upper,
                "yl": lower,
                "checksum": source.checksum,
            }
        )
        geometries[f"naca{digits}"] = SectionGeometry.from_airfoil(geometry)
    return sections, geometries


# --- Engine runs ---------------------------------------------------------------------


def key_of(row) -> str:
    return row["geometry"]["name"].lower().replace(" ", "")


def rank(mission, policy, solver, edge="closed"):
    candidates = [from_naca(d, edge) for d in DIGITS]
    return rank_mission(
        mission_from_dict(mission), candidates, policy_from_dict(policy), solver
    )


def scaled(mission, policy, *, mass=1.0, speed=1.0, chord=1.0, weights=None, **changes):
    """Copy the inputs with some of them changed."""
    mission, policy = copy.deepcopy(mission), copy.deepcopy(policy)
    for phase in mission["phases"]:
        phase["true_airspeed_m_s"] *= speed
        phase["section_chord_m"] *= chord
        phase["aircraft_lift"]["mass_kg"] *= mass
    for metric, factor in (weights or {}).items():
        for preference in policy["preferences"]:
            if preference["metric"] == metric:
                preference["weight"] *= factor
        if metric in policy["phase_weights"]:
            policy["phase_weights"][metric] *= factor
    policy.update(changes)
    return mission, policy


def outcome(result):
    """Rank and score of every eligible section, by section id."""
    eligible = [row for row in result["candidates"] if row["rank"]]
    return {
        "ok": bool(eligible),
        "why": "; ".join(i["reason"] for i in result["mission_issues"]),
        "rank": {key_of(r): r["rank"] for r in eligible},
        "score": {key_of(r): round(r["score"], 1) for r in eligible},
    }


def sensitivity(study, mission, policy, solver, base):
    cases = []

    def add(group, label, short, mission_, policy_, solver_=solver, edge="closed"):
        result = rank(mission_, policy_, solver_, edge)
        cases.append({"l": label, "s": short, "g": group, **outcome(result)})

    for preference in policy["preferences"]:
        metric = preference["metric"]
        name = METRICS[metric]["n"]
        short = {"cl_over_cd": "L/D", "abs_cm": "|cm|", "thickness_ratio": "t/c"}
        add(
            "w",
            f"{name} weight × 2",
            short[metric],
            *scaled(mission, policy, weights={metric: 2}),
        )
    for phase in policy["phase_weights"]:
        add(
            "p",
            f"{phase} weight × 2",
            phase,
            *scaled(mission, policy, weights={phase: 2}),
        )
    for label, short, change in (
        ("Mass −10%", "Mass −", {"mass": 0.9}),
        ("Mass +10%", "Mass +", {"mass": 1.1}),
        ("Airspeed −5%", "Speed −", {"speed": 0.95}),
        ("Airspeed +5%", "Speed +", {"speed": 1.05}),
        ("Chord −25%, so a lower Reynolds number", "Re −", {"chord": 0.75}),
        ("Chord +25%, so a higher Reynolds number", "Re +", {"chord": 1.25}),
        ("Ncrit 5, turbulent air", "N5", {"n_crit": 5}),
        ("Ncrit 12, calm air", "N12", {"n_crit": 12}),
        (
            "Transition fixed at 5% chord",
            "Fixed",
            {"xtr_upper": 0.05, "xtr_lower": 0.05},
        ),
        ("Low-confidence predictions allowed", "Conf.", {"allow_low_confidence": True}),
    ):
        add("i", label, short, *scaled(mission, policy, **change))
    add("i", "Open trailing edge", "Open TE", mission, policy, solver, "open")
    add("i", "NeuralFoil xlarge model", "xlarge", mission, policy, Recall("xlarge"))
    if study["id"] == "ga":
        full, weights = copy.deepcopy(mission), copy.deepcopy(policy)
        for name, speed in (("Takeoff", 31.0), ("Landing", 30.0)):
            phase = copy.deepcopy(full["phases"][0])
            phase.update(name=name, true_airspeed_m_s=speed)
            full["phases"].append(phase)
        weights["phase_weights"].update(Takeoff=10, Landing=20)
        add("i", "Clean takeoff and landing included", "T/O, ldg", full, weights)

    rows, touchy, steady = {}, [], []
    for row in base:
        found = [c["rank"].get(row["id"]) for c in cases]
        inside = [r for r in found if r]
        outs = len(found) - len(inside)
        rows[row["id"]] = [
            min([row["rank"], *inside]),
            max([row["rank"], *inside]),
            outs,
            len(cases),
        ]
        share = sum(1 for r in inside if r <= 3) / len(cases)
        if share >= 0.8:
            steady.append([row["id"], round(100 * share)])
        worst = max(range(len(cases)), key=lambda i: found[i] or 999)
        fall = (found[worst] or 999) - row["rank"]
        if row["rank"] <= 10 and fall >= 3:
            touchy.append([row["id"], row["rank"], found[worst], cases[worst]["l"]])
    first = [c for c in cases if c["rank"].get(base[0]["id"]) != 1]
    lost = [[c["l"], c["rank"].get(base[0]["id"])] for c in first]
    return {"cases": cases, "steady": steady, "touchy": touchy[:5], "lost": lost}, rows


def sweeps(mission, policy, solver):
    weight = {p["metric"]: p["weight"] for p in policy["preferences"]}
    plans = []
    for metric, name in (
        ("cl_over_cd", "Lift-to-drag weight, others unchanged"),
        ("abs_cm", "Pitching-moment weight, others unchanged"),
        ("thickness_ratio", "Thickness weight, others unchanged"),
    ):
        values = (0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12)
        runs = [
            scaled(mission, policy, weights={metric: v / weight[metric]})
            for v in values
        ]
        plans.append((name, 1, weight[metric], values, runs))
    values = tuple(round(0.8 + 0.05 * i, 2) for i in range(9))
    for key, name in (
        ("mass", "Mass, multiple of the mission value"),
        ("chord", "Chord and Reynolds number, multiple of the mission value"),
    ):
        runs = [scaled(mission, policy, **{key: v}) for v in values]
        plans.append((name, 2, 1, values, runs))
    values = (0.08, 0.1, 0.12, 0.14, 0.16, 0.18, 0.2)
    runs = []
    for value in values:
        m, p = scaled(mission, policy)
        p["constraints"]["min_thickness_ratio"] = value
        runs.append((m, p))
    now = policy["constraints"]["min_thickness_ratio"]
    plans.append(("Minimum thickness, fraction of chord", 2, now, values, runs))
    return [
        {
            "n": name,
            "d": digits,
            "now": now,
            "pts": [
                {"x": v, **outcome(rank(*run, solver))}
                for v, run in zip(values, runs, strict=True)
            ],
        }
        for name, digits, now, values, runs in plans
    ]


# --- Wording and selection -----------------------------------------------------------


def minus(text) -> str:
    return str(text).replace("-", "−")


def reasons(row, policy):
    """Engine rejection reasons in plain words. The engine's own text is kept too."""
    found = []
    thickness = 100 * row["thickness_ratio"]
    limits = policy["constraints"]
    for reason in row["reasons"]:
        if reason == "thickness_ratio below minimum":
            text = (
                f"{thickness:.1f}% thick. The study needs at least "
                f"{100 * limits['min_thickness_ratio']:.0f}%. No prediction was made."
            )
            found.append({"code": "thickness", "t": text, "e": reason})
            continue
        name, _, detail = reason.partition(": ")
        phase = next(p for p in row["phases"] if p["name"] == name)
        target, stop = phase["target_cl"], phase["evidence"]["stopped_at"]
        need = f"{name} needs cl {target:.2f}."
        at = f"{minus(format(stop['alpha_deg'], '.1f'))}°" if stop else ""
        if detail.startswith("Target above"):
            top = policy["alpha_max_deg"]
            code, text = "lift", f"{need} It is not reached by {top}°."
        elif detail.startswith("Initial sampled"):
            code, text = "lift", f"{need} Predicted lift stops rising at {at} first."
        elif detail.startswith("LOW_CONFIDENCE"):
            code = "confidence"
            text = (
                f"{need} At {at}, before reaching it, solver confidence is "
                f"{math.floor(1000 * stop['confidence']) / 10}%. The limit is 90%."
            )
        elif detail.startswith("abs_alpha_deg"):
            angle = phase["metrics"]["abs_alpha_deg"]
            code = "angle"
            text = (
                f"{need} That takes {angle:.1f}°, and the limit is "
                f"{limits['max_abs_alpha_deg']}°."
            )
        else:
            raise SystemExit(f"no wording for engine reason: {reason}")
        found.append({"code": code, "t": text, "e": reason})
    return found


def point(phase):
    """Stored operating point of one phase, or None without a matched prediction."""
    if not phase["prediction"]:
        return None
    outputs = phase["prediction"]["outputs"]
    return {
        "a": round(phase["prediction"]["conditions"]["alpha_deg"], 2),
        "cd": round(outputs["cd"], 6),
        "cm": round(outputs["cm"], 4),
        "ld": round(outputs["cl_over_cd"], 1),
        "conf": round(100 * outputs["confidence"], 1),
        "err": round(phase["cl_error"], 5),
        "ok": phase["status"] == "TARGET_MET",
        "score": rounded(phase["score"], 2),
        "pts": rounded(phase["weighted_contribution"], 3),
    }


def objective_rows(row, result):
    """Mission totals of each preference, added up from the engine's contributions."""
    weights, totals = result["normalized_phase_weights"], {}
    for metric, weight in result["normalized_metric_weights"].items():
        points, values = 0.0, []
        for phase in row["phases"]:
            part = next(p for p in phase["preferences"] if p["metric"] == metric)
            points += part["contribution"] * weights[phase["name"]]
            values.append(part["value"] * METRICS[metric].get("scale", 1))
        totals[metric] = [
            [round(min(values), 5), round(max(values), 5)],
            round(points / weight, 1),
            round(points, 2),
        ]
    return totals


def explain(row, rows, objectives, phases):
    """Short sentences that only restate stored numbers."""
    parts = row["obj"]
    order = sorted(objectives, key=lambda o: -parts[o["k"]][2])
    best, worst = (f(objectives, key=lambda o: parts[o["k"]][1]) for f in (max, min))
    heavy = max(phases, key=lambda c: row["pts"][c["n"]]["pts"])
    row["why"] = (
        f"{order[0]['n']} supplies {parts[order[0]['k']][2]:.1f} of its "
        f"{row['score']:.1f} points. {heavy['n']} is the phase that adds most, "
        f"{row['pts'][heavy['n']]['pts']:.1f} points."
    )
    other = rows[1] if row["rank"] == 1 else rows[0]
    gap = {o["n"]: parts[o["k"]][2] - other["obj"][o["k"]][2] for o in objectives}
    gain, loss = max(gap, key=gap.get), min(gap, key=gap.get)
    name = other["id"].upper().replace("NACA", "NACA ")
    text = f"Against {name} (rank {other['rank']}), "
    if gap[gain] > 0.05 and gap[loss] < -0.05:
        text += (
            f"it gains {gap[gain]:.1f} points on {gain.lower()} and gives up "
            f"{-gap[loss]:.1f} on {loss.lower()}."
        )
    elif gap[loss] < -0.05:
        text += f"it gains nothing and gives up {-gap[loss]:.1f} on {loss.lower()}."
    else:
        text += f"it gives up nothing and gains {gap[gain]:.1f} on {gain.lower()}."
    row["trade"] = text
    row["best"] = best["n"]

    def line(o):
        low, high = parts[o["k"]][0]
        digits = o["digits"]
        span = f"{low:.{digits}f}"
        if f"{high:.{digits}f}" != span:
            span += f" to {high:.{digits}f}"
        return f"{o['n']}: {parts[o['k']][1]:.0f} of 100. {o['unit']}: {span}."

    row["strengths"] = [line(best)]
    row["limits"] = [line(worst)] if worst is not best else []


def frontier(points, x_sign, y_sign):
    """Points that no other point beats on one axis while matching it on the other."""

    def beats(p, q):
        dx, dy = x_sign * (p[1] - q[1]), y_sign * (p[2] - q[2])
        return dx >= 0 and dy >= 0 and (dx > 0 or dy > 0)

    return [p for p in points if not any(beats(q, p) for q in points)]


def trade_space(rows, slow):
    """Three plots of engine metrics. The frontier is drawn here, not by the engine."""

    def cruise(name):
        return lambda row: (row["pts"].get("Cruise") or {}).get(name)

    def moment(row):
        value = cruise("cm")(row)
        return None if value is None else abs(value)

    axes = {
        "ld": ("Cruise L/D", 0, "max", cruise("ld")),
        "slow": (
            f"{slow} L/D",
            0,
            "max",
            lambda row: (row["pts"].get(slow) or {}).get("ld"),
        ),
        "cm": ("|cm| at cruise", 3, "min", moment),
        "t": ("Thickness, % c", 1, "max", lambda row: row["t"]),
    }
    plots = []
    for x, y in (("ld", "slow"), ("cm", "ld"), ("t", "ld")):
        points = [(r["id"], axes[x][3](r), axes[y][3](r), r["rank"]) for r in rows]
        drawn = [p for p in points if p[1] is not None and p[2] is not None]
        sign = {"max": 1, "min": -1}
        front = frontier([p for p in drawn if p[3]], sign[axes[x][2]], sign[axes[y][2]])
        front.sort(key=lambda p: p[1])
        names = [p[0] for p in front]
        plots.append(
            {
                "x": dict(zip(("n", "d", "dir"), axes[x], strict=False)),
                "y": dict(zip(("n", "d", "dir"), axes[y], strict=False)),
                "missing": len(points) - len(drawn),
                "pts": [
                    [
                        p[0],
                        round(p[1], 4),
                        round(p[2], 4),
                        int(bool(p[3])),
                        int(p[0] in names),
                    ]
                    for p in drawn
                ],
                "front": names,
            }
        )
    return plots


def curves(solver, geometry, conditions, accepted=False):
    """Coefficients at every whole degree, for drawing only.

    The four indexes mark the first usable point, where lift comes within 10% of its
    peak, the peak, and the best L/D. With `accepted`, the range is instead the
    rising lift at a confidence of at least 90%, which is what the ranking searches.
    """
    points = [OperatingPoint(a, *conditions) for a in ALPHAS]
    results = solver.analyze_points(geometry, points)
    failed = [r for r in results if not r.status.has_prediction]
    if failed:
        raise SystemExit(f"{geometry.name}: {failed[0].failure_reason}")
    cl, cd, cm = ([getattr(r.outputs, n) for r in results] for n in ("cl", "cd", "cm"))
    if accepted:
        first = ALPHAS.index(-4.0)
        top = first
        while (
            top + 1 < len(cl)
            and ALPHAS[top + 1] <= 14
            and cl[top + 1] > cl[top]
            and results[top + 1].outputs.confidence >= 0.9
        ):
            top += 1
        near = top
    else:
        top = ALPHAS.index(0.0)
        while top < len(cl) - 1 and cl[top + 1] > cl[top]:
            top += 1
        for i in range(top, len(cl)):
            if cl[i] > cl[top] + 0.03:
                top = i
        first = min(range(9), key=lambda i: (cl[i], i))
        near = first
        while near < top and cl[near + 1] <= 0.9 * cl[top]:
            near += 1
    best = max(range(first, top + 1), key=lambda i: cl[i] / cd[i])
    return {
        "cl": [round(v, 4) for v in cl],
        "cd": [round(v, 6) for v in cd],
        "cm": [round(v, 4) for v in cm],
        "k": [first, near, top, best],
    }


def digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def build_study(study, geometries, solver):
    name = study["id"]
    mission = json.loads((INPUTS / f"{name}-mission.json").read_text())
    policy = json.loads((INPUTS / f"{name}-policy.json").read_text())
    result = rank(mission, policy, solver)
    if result["status"] != "SUCCESS":
        raise SystemExit(f"{name}: {result['status']} {result['mission_issues']}")

    first = mission["phases"][0]
    conditions = [
        {
            "n": p["name"],
            "v": q["true_airspeed_m_s"],
            "re": round(p["flight"]["reynolds"]),
            "mach": round(p["flight"]["mach"], 4),
            "CL": round(p["aircraft_lift"]["aircraft_cl"], 3),
            "cl": round(p["section_target"]["section_cl"], 3),
            "src": "approximated by the aircraft CL",
            "weight": round(100 * result["normalized_phase_weights"][p["name"]], 1),
        }
        for p, q in zip(result["mission"]["phases"], mission["phases"], strict=True)
    ]
    bounds = {p["metric"]: p for p in policy["preferences"]}
    objectives = []
    for metric, weight in sorted(
        result["normalized_metric_weights"].items(), key=lambda item: -item[1]
    ):
        words = METRICS[metric]
        scale = words.get("scale", 1)
        objectives.append(
            {
                "k": metric,
                **{k: words[k] for k in ("n", "unit", "digits", "learn", "rel")},
                "weight": round(100 * weight, 1),
                "good": round(scale * bounds[metric]["good"], 4),
                "bad": round(scale * bounds[metric]["bad"], 4),
            }
        )

    passed, out = [], []
    for row in result["candidates"]:
        points = {p["name"]: point(p) for p in row["phases"]}
        cruise = points.get("Cruise") or {}
        known = [p["conf"] for p in points.values() if p]
        common = {
            "id": key_of(row),
            "rank": row["rank"],
            "t": round(100 * row["thickness_ratio"], 1),
            "ld": cruise.get("ld"),
            "cd": cruise.get("cd"),
            "cm": cruise.get("cm"),
            "conf": min(known) if known else None,
            "pts": points,
        }
        if row["rank"]:
            common["score"] = round(row["score"], 2)
            common["obj"] = objective_rows(row, result)
            common["amax"] = max(p["a"] for p in points.values())
            common["tie"] = (
                row["rank"] > 1 and passed[0]["score"] - row["score"] < NEAR_TIE
            )
            common["warn"] = sorted(
                {w["code"] for p in row["phases"] for w in p["prediction"]["warnings"]}
            )
            passed.append(common)
        else:
            common["fails"] = reasons(row, policy)
            out.append(common)
    for row in passed:
        explain(row, passed, objectives, conditions)
    order = {f"naca{d}": i for i, d in enumerate(DIGITS)}
    out.sort(key=lambda r: order[r["id"]])

    stability, ranges = sensitivity(study, mission, policy, solver, passed)
    for row in passed:
        row["range"] = ranges[row["id"]]
    spread = {
        o["k"]: max(r["obj"][o["k"]][2] for r in passed)
        - min(r["obj"][o["k"]][2] for r in passed)
        for o in objectives
    }
    flagged = {}
    for phase in conditions:
        codes = {
            w["code"]
            for row in result["candidates"]
            if row["rank"]
            for p in row["phases"]
            if p["name"] == phase["n"]
            for w in p["prediction"]["warnings"]
        }
        for code in codes:
            share = 100 * result["normalized_phase_weights"][phase["n"]]
            flagged[code] = flagged.get(code, 0) + share
    slow = "Landing" if name == "uav" else "Climb"
    settings = (policy["n_crit"], policy["xtr_upper"], policy["xtr_lower"])
    polars, same = {}, {}
    for phase, source in zip(conditions, result["mission"]["phases"], strict=True):
        flight = source["flight"]
        flow = (flight["reynolds"], flight["mach"])
        if flow in same:  # climb and loiter of the UAV share one condition
            polars[phase["n"]] = same[flow]
            continue
        same[flow] = phase["n"]
        polars[phase["n"]] = {
            key: curves(solver, geometry, (*flow, *settings), accepted=True)
            for key, geometry in geometries.items()
        }
    return {
        "id": name,
        "title": study["title"],
        "short": study["short"],
        "aircraft": {
            "mass": first["aircraft_lift"]["mass_kg"],
            "span": study["span"],
            "area": first["aircraft_lift"]["reference_area_m2"],
            "chord": first["section_chord_m"],
            "altitude": first["atmosphere"]["geopotential_altitude_m"],
        },
        "limits": {
            "tmin": 100 * policy["constraints"]["min_thickness_ratio"],
            "angle": policy["constraints"]["max_abs_alpha_deg"],
            "confidence": 90,
            "search": [policy[f"alpha_{k}_deg"] for k in ("min", "max", "step")],
            "tolerance": policy["cl_tolerance"],
        },
        "tie": NEAR_TIE,
        "transition": "Free transition, Ncrit 9",
        "conditions": conditions,
        "notes": study["notes"],
        "measured": study["measured"],
        "count": result["candidate_count"],
        "geometryExcluded": sum(
            any(f["code"] == "thickness" for f in r["fails"]) for r in out
        ),
        "objectives": objectives,
        "pass": passed,
        "out": out,
        "drive": [
            {
                "n": o["n"],
                "learn": o["learn"],
                "pct": round(100 * spread[o["k"]] / sum(spread.values())),
            }
            for o in sorted(objectives, key=lambda o: -spread[o["k"]])
        ],
        "flagged": {code: round(share) for code, share in flagged.items()},
        "sensitivity": stability,
        "sweeps": sweeps(mission, policy, solver),
        "pareto": trade_space(passed + out, slow),
        "polars": polars,
        "engine": {
            "classification": result["classification"],
            "result_schema": result["ranking_result_schema_version"],
            "policy_schema": result["ranking_policy_schema_version"],
            "limitations": result["limitations"],
            "mission_sha256": digest(mission),
            "policy_sha256": digest(policy),
        },
    }


def build_learn(geometries, studies, solver):
    def at(key, re, n_crit=9.0, trip=1.0):
        return curves(solver, geometries[key], (re, 0.0, n_crit, trip, trip))

    uav, ga = studies

    def dots(study, value):
        return [[r["id"], r["ld"], value(r), r["rank"]] for r in study["pass"]]

    def chosen(study, label, digits, value):
        return {
            "template": study["short"],
            "label": label,
            "digits": digits,
            "dots": dots(study, value),
        }

    return {
        "shown": SHOWN,
        "reynolds": LEARN_RE,
        "polars": {key: [at(key, re) for re in LEARN_RE] for key in SHOWN},
        "transition": {
            "reynolds": 5e5,
            "cases": [
                {
                    "n": name,
                    "polars": {key: at(key, 5e5, n_crit, trip) for key in SHOWN},
                }
                for name, n_crit, trip in TRANSITION
            ],
        },
        "selection": {
            "endurance": chosen(
                uav, "Loiter L/D", 0, lambda r: r["pts"]["Loiter"]["ld"]
            ),
            "highlift": chosen(
                uav, "Landing L/D", 0, lambda r: r["pts"]["Landing"]["ld"]
            ),
            "stability": chosen(
                ga, "Pitching moment magnitude |cm|", 3, lambda r: abs(r["cm"])
            ),
            "tradeoffs": chosen(ga, "Thickness ratio, %", 1, lambda r: r["t"]),
        },
    }


def write(name: str, variable: str, value) -> None:
    text = json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    path = OUTPUT / name
    path.write_text(
        "/* Generated by website/scripts/demo_data/generate.py. Do not edit. */\n"
        f"window.{variable}={text};\n",
        encoding="utf-8",
    )
    print(f"{path.name}: {path.stat().st_size:,} bytes")


def main() -> int:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    solver = Recall()
    available = solver.availability()
    if not available.available:
        raise SystemExit(available.message)
    sections, geometries = build_sections()
    studies = [build_study(study, geometries, solver) for study in STUDIES]
    learn = build_learn(geometries, studies, solver)
    meta = {
        "classification": "predicted",
        "solver": {
            "name": solver.name,
            "version": available.version,
            "model": solver.model,
            "adapter_version": solver.adapter_version,
            "dependencies": available.dependencies,
        },
        "geometry": "Kutta analytical NACA four-digit generator v"
        f"{NACA_GENERATOR_VERSION}, 201 cosine points per side, closed trailing edge",
        "alphas": [ALPHAS[0], ALPHAS[-1], 1],
        "ranking": "Kutta engine, rank_mission (Phase 5)",
        "studies_sha256": digest(studies),
        "generated": date.today().isoformat(),
    }
    write("sections.js", "KUTTA_SECTIONS", {"meta": meta, "sections": sections})
    write("studies.js", "KUTTA_STUDIES", studies)
    write("learn.js", "KUTTA_LEARN", learn)
    return 0


if __name__ == "__main__":
    sys.exit(main())
