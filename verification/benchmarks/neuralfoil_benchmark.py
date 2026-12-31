"""Run the Phase 3 NeuralFoil benchmark and print a JSON summary.

This measures the integration, not physical accuracy. By default it uses only
analytical NACA sections. Local DAT files can be added with --dat; their
coordinates are not copied into the summary.

Run from the repository root with the optional solver installed:

    python verification/benchmarks/neuralfoil_benchmark.py
"""

from __future__ import annotations

import argparse
import json
import platform
import time
from collections import Counter
from pathlib import Path

from kutta_core.aero import NeuralFoilSolver, SectionGeometry, alpha_grid, run_sweep
from kutta_core.aero.neuralfoil_adapter import DEFAULT_MODEL_SIZE, MODEL_SIZES
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import generate_naca_dat

DESIGNATIONS = ("0012", "2412", "4412")
REYNOLDS = (2e5, 5e5, 1e6, 3e6)
ALPHAS = alpha_grid(-4, 12, 1)
REPORTED_REYNOLDS = 1e6
REPORTED_ALPHAS = (0.0, 4.0, 8.0)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--model", choices=MODEL_SIZES, default=DEFAULT_MODEL_SIZE)
    parser.add_argument("--dat", type=Path, nargs="*", default=[])
    args = parser.parse_args()

    geometries = [
        SectionGeometry.from_airfoil(parse_dat(generate_naca_dat(designation)))
        for designation in DESIGNATIONS
    ]
    for path in args.dat:
        text = path.read_text(encoding="utf-8-sig")
        geometries.append(SectionGeometry.from_airfoil(parse_dat(text)))

    solver = NeuralFoilSolver(args.model)
    availability = solver.availability()  # Keeps the import out of the timing
    if not availability.available:
        raise SystemExit(availability.message)

    statuses: Counter[str] = Counter()
    warnings: Counter[str] = Counter()
    airfoils = []
    elapsed = 0.0
    for geometry in geometries:
        start = time.perf_counter()
        sweep = run_sweep(solver, geometry, alphas_deg=ALPHAS, reynolds=REYNOLDS)
        elapsed += time.perf_counter() - start
        statuses.update(sweep.status_counts)
        warnings.update(w.code for r in sweep.results for w in r.warnings)
        confidences = [r.outputs.confidence for r in sweep.results if r.outputs]
        first = sweep.results[0]
        airfoils.append(
            {
                "name": geometry.name,
                "geometry_id": geometry.geometry_id,
                "status_counts": sweep.status_counts,
                "minimum_confidence": min(confidences, default=None),
                "fit_max_deviation": (first.preprocessing or {}).get(
                    "fit_max_deviation"
                ),
                "sample_points": [
                    {
                        "alpha_deg": r.conditions.alpha_deg,
                        "reynolds": r.conditions.reynolds,
                        "status": r.status.value,
                        "cl": r.outputs.cl if r.outputs else None,
                        "cd": r.outputs.cd if r.outputs else None,
                        "cm": r.outputs.cm if r.outputs else None,
                        "confidence": r.outputs.confidence if r.outputs else None,
                    }
                    for r in sweep.results
                    if r.conditions.reynolds == REPORTED_REYNOLDS
                    and r.conditions.alpha_deg in REPORTED_ALPHAS
                ],
            }
        )
    usable = statuses["SUCCESS"] + statuses["LOW_CONFIDENCE"]
    total = sum(statuses.values())
    summary = {
        "data_classification": "predicted",
        "solver": solver.name,
        "solver_version": availability.version,
        "dependencies": availability.dependencies,
        "model": solver.model,
        "adapter_version": solver.adapter_version,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "machine": platform.machine(),
        "alphas_deg": [ALPHAS[0], ALPHAS[-1], ALPHAS[1] - ALPHAS[0]],
        "reynolds": list(REYNOLDS),
        "mach": 0.0,
        "n_crit": 9.0,
        "airfoil_count": len(geometries),
        "operating_points": total,
        "successful": statuses["SUCCESS"],
        "low_confidence": statuses["LOW_CONFIDENCE"],
        "failed": total - usable,
        "warning_counts": dict(sorted(warnings.items())),
        "elapsed_seconds": round(elapsed, 4),
        "airfoils": airfoils,
    }
    print(json.dumps(summary, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
