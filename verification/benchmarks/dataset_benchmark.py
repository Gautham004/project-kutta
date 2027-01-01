"""Build, verify, compress and sample a reproducible local polar dataset.

Generated artifacts remain local; this checks interpolation against the same
live surrogate, not measurements. Use an empty destination directory.
"""

from __future__ import annotations

import argparse
import json
import math
import platform
import time
from pathlib import Path
from statistics import mean

from kutta_core.aero import AnalysisStatus, NeuralFoilSolver, OperatingPoint, alpha_grid
from kutta_core.datasets import PolarDataset, PolarGrid, build_dataset
from kutta_core.datasets.bundle import compress_dataset, unpack_dataset
from kutta_core.datasets.sources import analytical_section

DESIGNATIONS = tuple(
    f"{camber}{4 if camber else 0}{thickness:02d}"
    for camber in range(7)
    for thickness in range(6, 22, 3)
)
GRID = PolarGrid(
    alpha_grid(-4, 12, 1),
    (1e5, 2e5, 5e5, 1e6, 3e6, 6e6),
    (0.0, 0.1, 0.2),
)
# Fixed midpoint queries selected before evaluating results.
SAMPLE_DESIGNATIONS = ("0012", "2412", "4412")
SAMPLES = (
    OperatingPoint(-1.5, math.sqrt(1e5 * 2e5), 0.05),
    OperatingPoint(3.5, math.sqrt(5e5 * 1e6), 0.15),
    OperatingPoint(7.5, math.sqrt(3e6 * 6e6), 0.05),
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    path = args.directory / "pilot.sqlite3"
    bundle = args.directory / "pilot.sqlite3.gz"
    restored = args.directory / "restored.sqlite3"
    solver = NeuralFoilSolver("large")
    geometries = [analytical_section(d) for d in DESIGNATIONS]
    t = time.perf_counter()
    manifest = build_dataset(path, geometries, GRID, solver)
    generation_seconds = time.perf_counter() - t
    t = time.perf_counter()
    transport = compress_dataset(path, bundle)
    restored_manifest = unpack_dataset(bundle, restored, transport["compressed_sha256"])
    compression_roundtrip_seconds = time.perf_counter() - t
    if restored_manifest != manifest:
        raise RuntimeError("compression did not preserve dataset identity")
    t = time.perf_counter()
    records = []
    with PolarDataset(restored) as dataset:
        verify_seconds = time.perf_counter() - t
        for designation in SAMPLE_DESIGNATIONS:
            geometry = analytical_section(designation)
            for point in SAMPLES:
                stored = dataset.lookup(geometry.geometry_id, point)
                live = solver.analyze(geometry, point)
                usable = (
                    stored["status"] == "INTERPOLATED"
                    and live.status == AnalysisStatus.SUCCESS
                )
                records.append(
                    {
                        "designation": designation,
                        "conditions": point.to_dict(),
                        "dataset_status": stored["status"],
                        "direct_status": live.status.value,
                        "error": {
                            k: stored["outputs"][k] - getattr(live.outputs, k)
                            for k in ("cl", "cd", "cm")
                        }
                        if usable
                        else None,
                    }
                )
        # Repeat cached indexed lookup, excluding verification/opening cost.
        query_geometry = geometries[0]
        query_point = OperatingPoint(3.5, math.sqrt(5e5 * 1e6), 0.15)
        t = time.perf_counter()
        for _ in range(1000):
            dataset.lookup(query_geometry.geometry_id, query_point)
        lookup_seconds = time.perf_counter() - t
    errors = [r["error"] for r in records if r["error"] is not None]
    summary = {
        "classification": "predicted; software interpolation comparison only",
        "dataset_id": manifest["dataset_id"],
        "solver": manifest["solver"],
        "python": platform.python_version(),
        "grid": manifest["grid"],
        "geometries": len(geometries),
        "coverage": manifest["coverage"],
        "transport": transport,
        "generation_seconds": generation_seconds,
        "compress_and_unpack_seconds": compression_roundtrip_seconds,
        "verified_open_seconds": verify_seconds,
        "indexed_lookup_mean_ms": lookup_seconds,
        "comparison_points": records,
        "comparison_eligible": len(errors),
        "interpolation_mae": {
            k: mean(abs(e[k]) for e in errors) if errors else None
            for k in ("cl", "cd", "cm")
        },
        "interpolation_max_abs": {
            k: max(abs(e[k]) for e in errors) if errors else None
            for k in ("cl", "cd", "cm")
        },
    }
    print(json.dumps(summary, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
