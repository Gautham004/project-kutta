"""Compare nested polar grids against the same direct NeuralFoil predictions.

This is an interpolation/software screen, not experimental validation. The
design, independent off-grid queries and provisional criteria are fixed here.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from collections import Counter
from dataclasses import replace
from itertools import pairwise, product
from pathlib import Path
from statistics import mean

from kutta_core.aero import AnalysisStatus, NeuralFoilSolver, OperatingPoint, alpha_grid
from kutta_core.datasets import PolarDataset, PolarGrid, build_dataset
from kutta_core.datasets.bundle import compress_dataset
from kutta_core.datasets.sources import analytical_section
from kutta_core.mission.io import read_mission
from kutta_core.ranking.cached import rank_cached_mission
from kutta_core.ranking.candidates import from_naca
from kutta_core.ranking.engine import rank_mission
from kutta_core.ranking.io import read_policy

DESIGNATIONS = ("0009", "0012", "2412", "4412", "6409", "6421")
COARSE = PolarGrid(alpha_grid(-4, 12, 1), (1e5, 2e5, 5e5, 1e6, 3e6, 6e6), (0, 0.1, 0.2))
CRITERIA = {
    "max_abs_cl": 0.015,
    "max_abs_cd": 0.0005,
    "max_abs_cm": 0.005,
    "minimum_direct_success_capture": 0.90,
    "maximum_false_accepts": 0,
}
# The challenge set was added after observing the initial sweep. The criteria
# are unchanged and the challenge fractions were fixed before evaluating it.
QUERY_FRACTIONS = {"initial": (0.37, 0.41, 0.63), "challenge": (0.83, 0.73, 0.17)}
COEFFICIENTS = ("cl", "cd", "cm")
ROOT = Path(__file__).resolve().parents[2]


def subdivide(axis, divisions, log=False):
    def at(a, b, f):
        return (
            math.exp(math.log(a) * (1 - f) + math.log(b) * f)
            if log
            else (a + (b - a) * f)
        )

    return tuple(
        x
        for a, b in pairwise(axis)
        for x in (a, *(at(a, b, i / divisions) for i in range(1, divisions)))
    ) + (axis[-1],)


def grid_for(divisions):
    return PolarGrid(
        alpha_grid(-4, 12, 1 / divisions),
        subdivide(COARSE.reynolds, divisions, log=True),
        subdivide(COARSE.mach, divisions),
    )


def independent_queries(fractions):
    fa, fr, fm = fractions
    # One asymmetric interior query in each original cell. None coincides with
    # any nested-grid knot on any axis, including at the finest resolution.
    alphas = [
        a + fa * (b - a)
        for a, b in zip(COARSE.alpha_deg, COARSE.alpha_deg[1:], strict=False)
    ]
    reynolds = [
        a * (b / a) ** fr
        for a, b in zip(COARSE.reynolds, COARSE.reynolds[1:], strict=False)
    ]
    machs = [
        a + fm * (b - a) for a, b in zip(COARSE.mach, COARSE.mach[1:], strict=False)
    ]
    return tuple(
        OperatingPoint(a, r, m) for a, r, m in product(alphas, reynolds, machs)
    )


def summarize(records):
    counts = Counter((r["cached"], r["direct"]) for r in records)
    direct = sum(r["direct"] == "SUCCESS" for r in records)
    errors = [r["error"] for r in records if r["error"] is not None]
    false_accepts = sum(
        r["cached"] == "INTERPOLATED" and r["direct"] != "SUCCESS" for r in records
    )
    maxima = {k: max((abs(e[k]) for e in errors), default=None) for k in COEFFICIENTS}
    capture = len(errors) / direct if direct else None
    passes = (
        bool(errors)
        and all(maxima[k] <= CRITERIA["max_abs_" + k] for k in COEFFICIENTS)
        and capture >= CRITERIA["minimum_direct_success_capture"]
        and false_accepts <= CRITERIA["maximum_false_accepts"]
    )
    return {
        "requested": len(records),
        "direct_success": direct,
        "joint_success": len(errors),
        "direct_success_capture": capture,
        "false_accepts": false_accepts,
        "status_pairs": {f"{a}/{b}": n for (a, b), n in sorted(counts.items())},
        "mean_abs": {
            k: mean(abs(e[k]) for e in errors) if errors else None for k in COEFFICIENTS
        },
        "max_abs": maxima,
        "threshold_exceedances": {
            k: sum(abs(e[k]) > CRITERIA["max_abs_" + k] for e in errors)
            for k in COEFFICIENTS
        },
        "screen": "PASS" if passes else "FAIL",
    }


def ranking_comparison(dataset, solver, divisions):
    mission = read_mission(ROOT / "verification/fixtures/mission-example-v1.json")
    policy = replace(
        read_policy(ROOT / "verification/fixtures/ranking-policy-example-v1.json"),
        alpha_step_deg=1 / divisions,
    )
    candidates = [from_naca(d) for d in DESIGNATIONS]
    direct = rank_mission(mission, candidates, policy, solver)
    cached = rank_cached_mission(mission, candidates, policy, dataset)

    def rows(result):
        return {
            r["geometry"]["name"]: {
                "rank": r["rank"],
                "score": r["score"],
                "status": r["status"],
                "reasons": r["reasons"],
                "phase_metrics": {p["name"]: p["metrics"] for p in r["phases"]},
            }
            for r in result["candidates"]
        }

    a, b = rows(direct), rows(cached)
    common = sorted(
        name
        for name in a
        if a[name]["score"] is not None and b[name]["score"] is not None
    )
    pairs = [(x, y) for i, x in enumerate(common) for y in common[i + 1 :]]
    flips = [
        [x, y]
        for x, y in pairs
        if (a[x]["rank"] < a[y]["rank"]) != (b[x]["rank"] < b[y]["rank"])
    ]
    return {
        "direct_status": direct["status"],
        "cached_status": cached["status"],
        "direct": a,
        "cached": b,
        "eligibility_changes": [
            name for name in a if a[name]["status"] != b[name]["status"]
        ],
        "common_eligible": len(common),
        "common_pairs": len(pairs),
        "pair_order_changes": flips,
        "max_abs_score_difference": max(
            (abs(a[n]["score"] - b[n]["score"]) for n in common), default=None
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    solver = NeuralFoilSolver("large")
    sections = [analytical_section(d) for d in DESIGNATIONS]
    labeled = [
        (label, point)
        for label, fractions in QUERY_FRACTIONS.items()
        for point in independent_queries(fractions)
    ]
    points = [p for _, p in labeled]
    direct = {g.geometry_id: solver.analyze_points(g, points) for g in sections}
    levels = []
    for divisions in (1, 2, 4):
        grid = grid_for(divisions)
        path = args.directory / f"grid-{divisions}.sqlite3"
        started = time.perf_counter()
        manifest = build_dataset(path, sections, grid, solver)
        elapsed = time.perf_counter() - started
        records = []
        with PolarDataset(path) as dataset:
            for geometry in sections:
                for (label, point), reference in zip(
                    labeled, direct[geometry.geometry_id], strict=True
                ):
                    q = dataset.lookup(geometry.geometry_id, point)
                    joint = (
                        q["status"] == "INTERPOLATED"
                        and reference.status == AnalysisStatus.SUCCESS
                    )
                    records.append(
                        {
                            "set": label,
                            "geometry": geometry.name,
                            "conditions": point.to_dict(),
                            "direct": reference.status.value,
                            "cached": q["status"],
                            "error": {
                                k: q["outputs"][k] - getattr(reference.outputs, k)
                                for k in COEFFICIENTS
                            }
                            if joint
                            else None,
                        }
                    )
            ranking = ranking_comparison(dataset, solver, divisions)
        transport = compress_dataset(path, path.with_suffix(".sqlite3.gz"))
        levels.append(
            {
                "divisions": divisions,
                "dataset_id": manifest["dataset_id"],
                "solver": manifest["solver"],
                "grid": grid.to_dict(),
                "coverage": manifest["coverage"],
                "bytes": path.stat().st_size,
                "transport": transport,
                "build_seconds": elapsed,
                "comparison": summarize(records),
                "comparison_by_set": {
                    label: summarize([r for r in records if r["set"] == label])
                    for label in QUERY_FRACTIONS
                },
                "comparison_by_geometry": {
                    g.name: summarize([r for r in records if r["geometry"] == g.name])
                    for g in sections
                },
                "ranking": ranking,
                "samples": records,
            }
        )
        print(
            f"Completed level {divisions}: {levels[-1]['comparison']['screen']}",
            flush=True,
            file=sys.stderr,
        )
    # Compare error on identical jointly usable points to avoid changing the
    # reference sample as coverage increases between levels.
    common_indices = [
        index
        for index in range(len(levels[0]["samples"]))
        if all(level["samples"][index]["error"] is not None for level in levels)
    ]
    for level in levels:
        summary = summarize([level["samples"][i] for i in common_indices])
        level["comparison_common_support"] = {
            key: summary[key] for key in ("joint_success", "mean_abs", "max_abs")
        }
    report = {
        "classification": "same-solver interpolation screen; physical validity NOT_ESTABLISHED",
        "designations": DESIGNATIONS,
        "criteria": CRITERIA,
        "query_fractions": QUERY_FRACTIONS,
        "levels": levels,
        "smallest_passing_divisions": next(
            (
                level["divisions"]
                for level in levels
                if all(
                    d["screen"] == "PASS" for d in level["comparison_by_set"].values()
                )
            ),
            None,
        ),
    }
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
