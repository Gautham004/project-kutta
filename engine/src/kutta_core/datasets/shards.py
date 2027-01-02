"""Experimental, bounded, resumable local polar generation by whole geometry."""

from __future__ import annotations

import json
import sqlite3
from collections import Counter
from collections.abc import Sequence
from contextlib import closing
from pathlib import Path
from typing import Any

from kutta_core.aero import AeroSolver, OperatingPoint, SectionGeometry
from kutta_core.aero.models import SolverInfo
from kutta_core.airfoils.catalog import AUDIT_VERSION, audit_catalog_connection
from kutta_core.airfoils.database import read_airfoil
from kutta_core.datasets.polar import (
    MAX_NODES,
    DatasetError,
    PolarDataset,
    PolarGrid,
    _digest,
    _hash_id,
    _publish,
    _temporary,
    build_dataset,
    canonical,
    contour_sha256,
)
from kutta_core.datasets.sources import catalog_record_section

PLAN_VERSION = 1
MAX_PLAN_BYTES = 32 * 1024 * 1024
MAX_PLAN_NODES = 20_000_000
MAX_GEOMETRIES = 10_000
DEFAULT_SHARD_NODES = 25_000
DEFAULT_TOTAL_NODES = MAX_NODES
IDENTITY_FIELDS = {
    "geometry_id",
    "name",
    "aliases",
    "airfoil_id",
    "contour_status",
    "sources",
    "contour_sha256",
}


def _identity(geometry: SectionGeometry) -> dict[str, Any]:
    return {**geometry.identity(), "contour_sha256": contour_sha256(geometry)}


def _solver_identity(solver: AeroSolver) -> dict[str, Any]:
    availability = solver.availability()
    if not availability.available or not availability.version:
        raise DatasetError(availability.message or "solver unavailable")
    return SolverInfo(
        solver.name,
        availability.version,
        solver.model,
        solver.adapter_version,
        availability.dependencies,
    ).to_dict()


def _integer(value: Any, minimum: int, maximum: int) -> bool:
    return type(value) is int and minimum <= value <= maximum


def _audited_sections(
    database: Path, ids: Sequence[int] | None
) -> list[SectionGeometry]:
    """Audit and read exactly the same SQLite snapshot; never migrate/write."""
    if not database.is_file():
        raise DatasetError(f"catalog not found: {database}")
    with closing(
        sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)
    ) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA trusted_schema=OFF")
        conn.execute("BEGIN")
        audit = audit_catalog_connection(conn)
        ready = {
            row["airfoil_id"]: row
            for row in audit["records"]
            if row["local_geometry_ready"]
        }
        selected = list(ready) if ids is None else list(ids)
        if not selected or len(selected) > MAX_GEOMETRIES:
            raise DatasetError(
                f"select between 1 and {MAX_GEOMETRIES} ready geometries"
            )
        if any(not _integer(i, 1, 2**63 - 1) for i in selected):
            raise DatasetError("invalid local geometry ID")
        if len(set(selected)) != len(selected):
            raise DatasetError("duplicate selected local geometry ID")
        if missing := sorted(set(selected) - ready.keys()):
            raise DatasetError(f"selected geometry not audit-ready: {missing}")
        sections = []
        for i in selected:
            record = read_airfoil(conn, i)
            if record is None:
                raise DatasetError("audited geometry disappeared")
            section = catalog_record_section(record)
            section.validate()
            if (
                section.geometry_id != ready[i]["geometry_id"]
                or contour_sha256(section) != ready[i]["contour_sha256"]
            ):
                raise DatasetError("audited contour identity mismatch")
            sections.append(section)
    return sorted(sections, key=lambda g: g.geometry_id)


def create_plan(
    database: Path,
    ids: Sequence[int] | None,
    grid: PolarGrid,
    solver: AeroSolver,
    *,
    shard_nodes: int = DEFAULT_SHARD_NODES,
    total_node_budget: int = DEFAULT_TOTAL_NODES,
) -> dict[str, Any]:
    """Pin audit-ready geometry, solver, grid and deterministic partition."""
    if not _integer(shard_nodes, grid.node_count, MAX_NODES):
        raise DatasetError(
            "shard node limit must fit a whole geometry and respect MAX_NODES"
        )
    if not _integer(total_node_budget, 1, MAX_PLAN_NODES):
        raise DatasetError(f"total node budget must be 1–{MAX_PLAN_NODES}")
    grid.check_limits(dict(solver.capabilities.limits))
    identity = _solver_identity(solver)
    sections = _audited_sections(database, ids)
    total = len(sections) * grid.node_count
    if total > total_node_budget:
        raise DatasetError(
            f"plan requests {total} nodes; budget is {total_node_budget}"
        )
    plan = {
        "plan_version": PLAN_VERSION,
        "audit_version": AUDIT_VERSION,
        "mode": "EXPERIMENTAL",
        "data_classification": "predicted",
        "physical_validity": "NOT_ESTABLISHED",
        "redistribution_permission": "NOT_DETERMINED",
        "solver": identity,
        "solver_capabilities": solver.capabilities.to_dict(),
        "grid": grid.to_dict(),
        "shard_node_limit": shard_nodes,
        "total_node_budget": total_node_budget,
        "geometries": [_identity(g) for g in sections],
    }
    plan["plan_id"] = _digest(plan)
    _validate_plan(plan)
    return plan


def _validate_plan(plan: dict[str, Any]) -> PolarGrid:
    fields = {
        "plan_version",
        "audit_version",
        "mode",
        "data_classification",
        "physical_validity",
        "redistribution_permission",
        "solver",
        "solver_capabilities",
        "grid",
        "shard_node_limit",
        "total_node_budget",
        "geometries",
        "plan_id",
    }
    if not isinstance(plan, dict) or set(plan) != fields:
        raise DatasetError("invalid shard plan fields")
    if (
        not _integer(plan["plan_version"], PLAN_VERSION, PLAN_VERSION)
        or not _integer(plan["audit_version"], AUDIT_VERSION, AUDIT_VERSION)
        or plan["mode"] != "EXPERIMENTAL"
        or plan["data_classification"] != "predicted"
        or plan["physical_validity"] != "NOT_ESTABLISHED"
        or plan["redistribution_permission"] != "NOT_DETERMINED"
        or not _hash_id(plan["plan_id"])
        or _digest({k: v for k, v in plan.items() if k != "plan_id"}) != plan["plan_id"]
    ):
        raise DatasetError("invalid shard plan identity or classification")
    grid = PolarGrid.from_dict(plan["grid"])
    geometries = plan["geometries"]
    if (
        not isinstance(geometries, list)
        or not 1 <= len(geometries) <= MAX_GEOMETRIES
        or not _integer(plan["shard_node_limit"], grid.node_count, MAX_NODES)
        or not _integer(plan["total_node_budget"], 1, MAX_PLAN_NODES)
        or len(geometries) * grid.node_count > plan["total_node_budget"]
    ):
        raise DatasetError("invalid shard plan bounds")
    for g in geometries:
        if (
            not isinstance(g, dict)
            or set(g) != IDENTITY_FIELDS
            or not _hash_id(g["geometry_id"])
            or not _hash_id(g["contour_sha256"])
            or not _integer(g["airfoil_id"], 1, 2**63 - 1)
            or g["contour_status"] != "validated"
            or not isinstance(g["name"], str)
            or not isinstance(g["aliases"], list)
            or not all(isinstance(a, str) for a in g["aliases"])
            or not isinstance(g["sources"], list)
            or not all(isinstance(s, dict) for s in g["sources"])
        ):
            raise DatasetError("invalid shard geometry metadata")
    gids = [g["geometry_id"] for g in geometries]
    if gids != sorted(set(gids)) or len({g["airfoil_id"] for g in geometries}) != len(
        gids
    ):
        raise DatasetError("duplicate or unsorted shard plan geometries")
    solver = plan["solver"]
    if (
        not isinstance(solver, dict)
        or set(solver)
        != {"name", "version", "model", "adapter_version", "dependencies"}
        or not all(
            isinstance(solver[k], str) and solver[k]
            for k in ("name", "version", "adapter_version")
        )
        or (solver["model"] is not None and not isinstance(solver["model"], str))
        or not isinstance(solver["dependencies"], dict)
        or not all(isinstance(v, str) for v in solver["dependencies"].values())
        or not isinstance(plan["solver_capabilities"], dict)
    ):
        raise DatasetError("invalid shard plan solver metadata")
    return grid


def write_plan(path: Path, plan: dict[str, Any]) -> None:
    _validate_plan(plan)
    data = (canonical(plan) + "\n").encode()
    if len(data) > MAX_PLAN_BYTES:
        raise DatasetError("shard plan exceeds size limit")
    temporary = _temporary(path)
    try:
        temporary.write_bytes(data)
        _publish(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def load_plan(path: Path) -> dict[str, Any]:
    if not path.is_file() or path.stat().st_size > MAX_PLAN_BYTES:
        raise DatasetError("missing shard plan or file exceeds size limit")
    with path.open("rb") as source:
        data = source.read(MAX_PLAN_BYTES + 1)
    if len(data) > MAX_PLAN_BYTES:
        raise DatasetError("shard plan exceeds size limit")
    plan = json.loads(data)
    _validate_plan(plan)
    return plan


def _shards(plan: dict, grid: PolarGrid):
    size = plan["shard_node_limit"] // grid.node_count
    for index, start in enumerate(range(0, len(plan["geometries"]), size), 1):
        # Full plan ID prevents cross-plan collisions; no user path from JSON.
        yield (
            index,
            f"{plan['plan_id']}-{index:05d}.sqlite3",
            plan["geometries"][start : start + size],
        )


def _match_manifest(plan: dict, expected: list[dict], manifest: dict) -> None:
    actual = [
        {k: v for k, v in g.items() if k != "coverage"} for g in manifest["geometries"]
    ]
    if (
        manifest["grid"] != plan["grid"]
        or manifest["solver"] != plan["solver"]
        or manifest["solver_capabilities"] != plan["solver_capabilities"]
        or actual != expected
    ):
        raise DatasetError("verified dataset does not match the pinned shard plan")


def _verified_row(path: Path, plan: dict, expected: list[dict], row: dict) -> dict:
    if path.is_symlink():
        raise DatasetError("shard path must not be a symbolic link")
    with PolarDataset(path) as dataset:
        manifest = dataset.manifest
        _match_manifest(plan, expected, manifest)
        return {
            **row,
            "status": "VERIFIED",
            "dataset_id": manifest["dataset_id"],
            "node_sha256": manifest["node_sha256"],
            "sqlite_bytes": path.stat().st_size,
            "coverage": manifest["coverage"],
        }


def _scan(plan: dict, directory: Path, grid: PolarGrid) -> list[dict]:
    rows = []
    for index, filename, expected in _shards(plan, grid):
        path = directory / filename
        row = {
            "index": index,
            "filename": filename,
            "geometry_ids": [g["geometry_id"] for g in expected],
            "requested_nodes": len(expected) * grid.node_count,
        }
        if path.exists() or path.is_symlink():
            try:
                row = _verified_row(path, plan, expected, row)
            except (OSError, ValueError, TypeError, KeyError, sqlite3.Error) as error:
                row.update(status="INVALID", reason=str(error))
        else:
            row["status"] = "MISSING"
        rows.append(row)
    return rows


def _report(plan: dict, rows: list[dict]) -> dict:
    counts = Counter(row["status"] for row in rows)
    verified = [row for row in rows if row["status"] == "VERIFIED"]
    requested = sum(row["requested_nodes"] for row in rows)
    stored = sum(row["requested_nodes"] for row in verified)
    successes = sum(row["coverage"]["success"] for row in verified)
    statuses: Counter[str] = Counter()
    for row in verified:
        statuses.update(row["coverage"]["status_counts"])
    return {
        "report_version": 1,
        "plan_id": plan["plan_id"],
        "mode": "EXPERIMENTAL",
        "physical_validity": "NOT_ESTABLISHED",
        "geometry_count": len(plan["geometries"]),
        "requested_nodes": requested,
        "stored_nodes": stored,
        "successful_nodes": successes,
        "stored_node_coverage": successes / stored if stored else None,
        "stored_status_counts": dict(sorted(statuses.items())),
        "complete": counts["VERIFIED"] == len(rows),
        "verified_shards": counts["VERIFIED"],
        "missing_shards": counts["MISSING"],
        "invalid_shards": counts["INVALID"],
        "sqlite_bytes": sum(row["sqlite_bytes"] for row in verified),
        "shards": rows,
    }


def inspect_shards(plan: dict, directory: Path) -> dict:
    grid = _validate_plan(plan)
    if not directory.is_dir():
        raise DatasetError("shard directory must exist")
    return _report(plan, _scan(plan, directory, grid))


def build_shards(
    plan: dict,
    database: Path,
    directory: Path,
    solver: AeroSolver,
    *,
    max_new_shards: int = 1,
) -> dict:
    grid = _validate_plan(plan)
    if not _integer(max_new_shards, 1, 64):
        raise DatasetError("max-new-shards must be between 1 and 64")
    if not directory.is_dir():
        raise DatasetError("shard directory must exist")
    if (
        _solver_identity(solver) != plan["solver"]
        or solver.capabilities.to_dict() != plan["solver_capabilities"]
    ):
        raise DatasetError("current solver does not match pinned plan")
    sections = _audited_sections(
        database, [g["airfoil_id"] for g in plan["geometries"]]
    )
    if [_identity(g) for g in sections] != plan["geometries"]:
        raise DatasetError("current catalog does not match pinned plan")
    by_id = {g.geometry_id: g for g in sections}
    rows = _scan(plan, directory, grid)
    if any(row["status"] == "INVALID" for row in rows):
        raise DatasetError(
            "invalid existing shard; inspect and move it aside explicitly"
        )
    created = 0
    for (_, filename, expected), row in zip(_shards(plan, grid), rows, strict=True):
        if row["status"] != "MISSING" or created >= max_new_shards:
            continue
        path = directory / filename
        build_dataset(path, [by_id[g["geometry_id"]] for g in expected], grid, solver)
        row.update(_verified_row(path, plan, expected, row))
        created += 1
    return {**_report(plan, rows), "new_shards": created}


def lookup_shards(
    plan: dict, directory: Path, geometry_id: str, point: OperatingPoint
) -> dict:
    grid = _validate_plan(plan)
    for _, filename, expected in _shards(plan, grid):
        if not any(g["geometry_id"] == geometry_id for g in expected):
            continue
        path = directory / filename
        if path.is_symlink() or not path.is_file():
            raise DatasetError("required shard missing or not a regular local file")
        with PolarDataset(path) as dataset:
            _match_manifest(plan, expected, dataset.manifest)
            return dataset.lookup(geometry_id, point)
    raise DatasetError("geometry not in shard plan")
