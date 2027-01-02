"""Phase 7E fixed training/holdout experiment: anisotropic grid selection.

No physical validation; no tuning on holdout. Uses the unchanged Phase 7B
thresholds and envelope, additional analytical NACA geometries, and a focused
confidence-transition challenge. Generated artifacts remain local.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from grid_resolution import COARSE, DESIGNATIONS, independent_queries
from kutta_core.aero import AnalysisStatus, NeuralFoilSolver, OperatingPoint
from kutta_core.datasets.adaptive import (
    CRITERIA,
    StudyCache,
    compare_probe,
    grid_family,
    grid_points,
    interpolated_coefficients,
    select_grid,
    summarize,
)
from kutta_core.datasets.bundle import compress_dataset
from kutta_core.datasets.polar import COEFFICIENTS, PolarDataset, build_dataset
from kutta_core.datasets.sources import analytical_section

# Six original Phase 7B profiles and six broader analytical combinations.
# None is asserted to be experimental hardware or qualified by actual data.
EXTENDED = ("0018", "1410", "2315", "3610", "5218", "6724")
TRAINING_FRACTIONS = (0.37, 0.41, 0.63)
HOLDOUT_FRACTIONS = {
    "holdout_a": (0.17, 0.83, 0.47),
    "holdout_b": (0.91, 0.19, 0.29),
}
BOUNDARY_MAX_TRANSITIONS = 24
BOUNDARY_FRACTIONS = (0.23, 0.77)


def boundary_queries(grid, results):
    """Probe both sides of sampled adjacent SUCCESS/LOW_CONFIDENCE alpha knots."""
    transitions = []
    targets = {AnalysisStatus.SUCCESS, AnalysisStatus.LOW_CONFIDENCE}
    for mi in range(len(grid.mach)):
        for ri in range(len(grid.reynolds)):
            for ai in range(len(grid.alpha_deg) - 1):
                a, b = grid.point(mi, ri, ai), grid.point(mi, ri, ai + 1)
                if {results[a].status, results[b].status} == targets:
                    transitions.append((a, b))
    count = min(len(transitions), BOUNDARY_MAX_TRANSITIONS)
    if count == 0:
        return (), 0
    if count == 1:
        sample = transitions[:1]
    else:
        sample = [
            transitions[round(i * (len(transitions) - 1) / (count - 1))]
            for i in range(count)
        ]
    points = tuple(
        OperatingPoint(
            a.alpha_deg + f * (b.alpha_deg - a.alpha_deg),
            a.reynolds,
            a.mach,
            a.n_crit,
            a.xtr_upper,
            a.xtr_lower,
        )
        for a, b in sample
        for f in BOUNDARY_FRACTIONS
    )
    return points, len(transitions)


def evaluate_file(path, cache, grid, query_sets):
    """Check experimental memory interpolation against the real v1 reader."""
    manifest = build_dataset(path, [cache.geometry], grid, cache)
    reports = {}
    samples = {}
    with PolarDataset(path) as ds:
        for label, points in query_sets.items():
            records = []
            for p in points:
                reference = cache.results[p]
                actual = ds.lookup(cache.geometry.geometry_id, p)
                status, outputs = interpolated_coefficients(grid, cache.results, p)
                stored = (
                    {k: actual["outputs"][k] for k in COEFFICIENTS}
                    if actual["outputs"] is not None
                    else None
                )
                if (actual["status"], stored) != (status, outputs):
                    raise RuntimeError("memory and verified SQLite lookup disagree")
                records.append(compare_probe(actual["status"], stored, reference))
            reports[label] = summarize(records)
            if label == "confidence_boundary":
                screen = reports[label]
                screen["guard_screen"] = (
                    "NO_CASES"
                    if not screen["requested"]
                    else "FAIL"
                    if screen["false_accepts"]
                    or any(screen["threshold_exceedances"].values())
                    else "PASS"
                )
            samples[label] = records
    bundle = compress_dataset(path, path.with_suffix(".sqlite3.gz"))
    return {
        "dataset_id": manifest["dataset_id"],
        "node_sha256": manifest["node_sha256"],
        "grid": grid.to_dict(),
        "node_count": grid.node_count,
        "coverage": manifest["coverage"],
        "sqlite_bytes": bundle["sqlite_bytes"],
        "gzip_bytes": bundle["compressed_bytes"],
        "gzip_sha256": bundle["compressed_sha256"],
        "screens": reports,
        "samples": samples,
    }


def holdout_decision(report):
    """The general holdouts use unchanged thresholds. Boundary challenge is
    intentionally hard; its capture is reported, not a separate threshold.
    It must have zero false accepts and no coefficient exceedances.
    """
    s = report["screens"]
    if any(s[k]["screen"] != "PASS" for k in HOLDOUT_FRACTIONS):
        return "FAIL"
    b = s["confidence_boundary"]
    if b["false_accepts"] or any(b["threshold_exceedances"].values()):
        return "FAIL"
    return "SAMPLED_PASS" if b["requested"] else "SAMPLED_PASS_NO_BOUNDARY_CASES"


def study(directory: Path, designations: tuple[str, ...]) -> dict:
    directory.mkdir(parents=True, exist_ok=False)
    candidates = grid_family(COARSE)
    fine = candidates[-1].grid
    training = independent_queries(TRAINING_FRACTIONS)
    regular = {label: independent_queries(f) for label, f in HOLDOUT_FRACTIONS.items()}
    all_fixed = [*training, *(p for points in regular.values() for p in points)]
    if len(all_fixed) != len(set(all_fixed)):
        raise RuntimeError("training and holdout sets overlap")
    solver = NeuralFoilSolver()
    rows = []
    timer = time.perf_counter()
    for designation in designations:
        geometry = analytical_section(designation)
        cache = StudyCache(solver, geometry)
        selection = select_grid(cache, COARSE, training)
        chosen = selection.pop("selected")
        # The selected grid is frozen before obtaining any held-out references.
        # Complete the fine reference; use status transitions only to choose
        # separate boundary challenge coordinates, not to refine the selection.
        cache.analyze_points(geometry, grid_points(fine))
        boundary, transitions = boundary_queries(fine, cache.results)
        if set(boundary) & set(all_fixed):
            raise RuntimeError("boundary probes overlap fixed probes")
        query_sets = {
            "training": training,
            **regular,
            "confidence_boundary": boundary,
        }
        for points in (*regular.values(), boundary):
            cache.analyze_points(geometry, points)
        calls_before_storage = cache.predictions
        full = evaluate_file(
            directory / f"{designation}-fine.sqlite3", cache, fine, query_sets
        )
        adaptive = None
        if chosen:
            adaptive = (
                full
                if chosen.grid == fine
                else evaluate_file(
                    directory / f"{designation}-selected.sqlite3",
                    cache,
                    chosen.grid,
                    query_sets,
                )
            )
            selected_decision = holdout_decision(adaptive)
        else:
            selected_decision = "NO_TRAINING_PASS"
        if cache.predictions != calls_before_storage:
            raise RuntimeError("dataset serialization recomputed a prediction")
        row = {
            "designation": designation,
            "geometry_id": geometry.geometry_id,
            "solver": cache.info.to_dict(),
            "selection": selection,
            "chosen_divisions": list(chosen.divisions) if chosen else None,
            "selected": adaptive,
            "fine": full,
            "selected_holdout": selected_decision,
            "fine_holdout": holdout_decision(full),
            "confidence_transitions": transitions,
            "study_unique_solver_points": cache.predictions,
            "solver_batch_calls": cache.solver_calls,
            "selection_only_grid_calls": selection["training_and_node_calls"]
            - len(training),
        }
        rows.append(row)
        # Emit bounded progress to stderr; JSON stdout remains a single report.
        import sys

        print(
            f"{designation}: {row['chosen_divisions']} {selected_decision}; "
            f"fine {row['fine_holdout']}",
            file=sys.stderr,
            flush=True,
        )
    selected_rows = [r for r in rows if r["selected"] is not None]
    passes = [r for r in rows if r["selected_holdout"].startswith("SAMPLED_PASS")]
    return {
        "study_version": 1,
        "physical_validity": "NOT_ESTABLISHED",
        "production_grid": "NOT_QUALIFIED",
        "designations": list(designations),
        "criteria": CRITERIA,
        "coarse_grid": COARSE.to_dict(),
        "training_fractions": list(TRAINING_FRACTIONS),
        "holdout_fractions": {k: list(v) for k, v in HOLDOUT_FRACTIONS.items()},
        "boundary_fractions": list(BOUNDARY_FRACTIONS),
        "maximum_sampled_boundary_transitions": BOUNDARY_MAX_TRANSITIONS,
        "training_queries_per_geometry": len(training),
        "regular_holdout_queries_per_geometry": sum(map(len, regular.values())),
        "training_passes": len(selected_rows),
        "selected_holdout_passes": len(passes),
        "fine_holdout_passes": sum(
            r["fine_holdout"].startswith("SAMPLED_PASS") for r in rows
        ),
        "total_fine_nodes": sum(r["fine"]["node_count"] for r in rows),
        "selected_subset_fine_nodes": sum(
            r["fine"]["node_count"] for r in selected_rows
        ),
        "selected_nodes": sum(r["selected"]["node_count"] for r in selected_rows),
        "passing_subset_fine_nodes": sum(r["fine"]["node_count"] for r in passes),
        "passing_selected_nodes": sum(r["selected"]["node_count"] for r in passes),
        "selected_subset_fine_sqlite_bytes": sum(
            r["fine"]["sqlite_bytes"] for r in selected_rows
        ),
        "selected_sqlite_bytes": sum(
            r["selected"]["sqlite_bytes"] for r in selected_rows
        ),
        "selected_subset_fine_gzip_bytes": sum(
            r["fine"]["gzip_bytes"] for r in selected_rows
        ),
        "selected_gzip_bytes": sum(r["selected"]["gzip_bytes"] for r in selected_rows),
        "unique_selection_grid_calls": sum(
            r["selection_only_grid_calls"] for r in rows
        ),
        "unique_selection_training_calls": sum(
            r["selection"]["training_and_node_calls"] for r in rows
        ),
        "total_study_unique_solver_points": sum(
            r["study_unique_solver_points"] for r in rows
        ),
        "seconds": time.perf_counter() - timer,
        "geometries": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument(
        "--smoke", action="store_true", help="only 0012; not full study"
    )
    args = parser.parse_args()
    names = ("0012",) if args.smoke else DESIGNATIONS + EXTENDED
    print(json.dumps(study(args.directory, names), indent=2, allow_nan=False))
