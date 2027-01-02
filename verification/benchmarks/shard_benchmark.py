"""Compare whole-geometry sharding to a single file with identical predictions."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from grid_resolution import DESIGNATIONS, grid_for
from kutta_core.aero import NeuralFoilSolver, OperatingPoint
from kutta_core.airfoils.catalog import audit_catalog
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.naca import AnalyticalNacaProvider
from kutta_core.datasets.bundle import compress_dataset, file_sha256
from kutta_core.datasets.polar import PolarDataset, build_dataset
from kutta_core.datasets.shards import (
    build_shards,
    create_plan,
    lookup_shards,
    write_plan,
)
from kutta_core.datasets.sources import catalog_section

ROWS = (
    "SELECT geometry_id, mach_index, re_index, alpha_index, payload "
    "FROM point ORDER BY geometry_id, mach_index, re_index, alpha_index"
)


def benchmark(directory: Path) -> dict:
    directory.mkdir(parents=True, exist_ok=False)
    db = directory / "catalog.sqlite3"
    for designation in DESIGNATIONS:
        import_provider(db, AnalyticalNacaProvider(designation))
    ids = audit_catalog(db)["candidate_airfoil_ids"]
    grid = grid_for(2)
    solver = NeuralFoilSolver()
    plan = create_plan(db, ids, grid, solver, shard_nodes=2 * grid.node_count)
    write_plan(directory / "plan.json", plan)
    start = time.perf_counter()
    initial = build_shards(plan, db, directory, solver)
    first = directory / initial["shards"][0]["filename"]
    first_hash = file_sha256(first)
    final = build_shards(plan, db, directory, solver, max_new_shards=2)
    shard_seconds = time.perf_counter() - start
    if not final["complete"] or first_hash != file_sha256(first):
        raise RuntimeError("resume did not preserve completed shard")
    single = directory / "single.sqlite3"
    sections = [catalog_section(db, i) for i in ids]
    start = time.perf_counter()
    manifest = build_dataset(single, sections, grid, solver)
    single_seconds = time.perf_counter() - start
    # A row-by-row check covers statuses, outputs, warnings and preprocessing,
    # not just a comparison of selected coefficient values.
    count = 0
    with PolarDataset(single) as mono:
        expected = iter(mono.connection.execute(ROWS))
        for row in final["shards"]:
            with PolarDataset(directory / row["filename"]) as shard:
                for actual in shard.connection.execute(ROWS):
                    if actual != next(expected, None):
                        raise RuntimeError("shard row differs from monolithic dataset")
                    count += 1
        if next(expected, None) is not None:
            raise RuntimeError("missing rows")
        query_checks = 0
        for g in plan["geometries"]:
            for point in (
                OperatingPoint(0, 1e6, 0.1),
                OperatingPoint(0.25, 3e5, 0.075),
            ):
                actual = lookup_shards(plan, directory, g["geometry_id"], point)
                original = mono.lookup(g["geometry_id"], point)
                # Dataset ID identifies different files; all other query content
                # (including node evidence) should be identical.
                if {k: v for k, v in actual.items() if k != "dataset_id"} != {
                    k: v for k, v in original.items() if k != "dataset_id"
                }:
                    raise RuntimeError("sharded query differs from single-file lookup")
                query_checks += 1
    bundles = [
        compress_dataset(
            directory / row["filename"], directory / (row["filename"] + ".gz")
        )
        for row in final["shards"]
    ]
    mono_bundle = compress_dataset(single, directory / "single.sqlite3.gz")
    return {
        "physical_validity": "NOT_ESTABLISHED",
        "plan_id": plan["plan_id"],
        "solver": plan["solver"],
        "grid": grid.to_dict(),
        "nodes_identical": count,
        "queries_identical": query_checks,
        "status_counts": manifest["coverage"]["status_counts"],
        "shards": final["verified_shards"],
        "preserved_first_shard": True,
        "sharded_sqlite_bytes": final["sqlite_bytes"],
        "sharded_gzip_bytes": sum(b["compressed_bytes"] for b in bundles),
        "single_sqlite_bytes": mono_bundle["sqlite_bytes"],
        "single_gzip_bytes": mono_bundle["compressed_bytes"],
        "sharded_seconds": shard_seconds,
        "single_seconds": single_seconds,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(benchmark(args.directory), indent=2, allow_nan=False))
