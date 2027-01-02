"""Indexed local polar datasets with content checksums and bounded interpolation."""

from __future__ import annotations

import hashlib
import itertools
import json
import math
import os
import re
import sqlite3
import tempfile
from bisect import bisect_left
from collections import Counter
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from kutta_core.aero import AeroSolver, AnalysisStatus, OperatingPoint, SectionGeometry
from kutta_core.aero.models import SolverInfo
from kutta_core.aero.validation import Limit, check_conditions

SCHEMA_VERSION = 1
APPLICATION_ID = 0x4B505431  # KPT1
MAX_NODES = 200_000
MAX_FILE_BYTES = 256 * 1024 * 1024
BATCH_SIZE = 512
AXES = ("alpha_deg", "reynolds", "mach")
FIXED = ("n_crit", "xtr_upper", "xtr_lower")
COEFFICIENTS = ("cl", "cd", "cm")
OPTIONAL_OUTPUTS = ("confidence", "transition_upper", "transition_lower")
INTERPOLATION = {
    "alpha_deg": "linear",
    "reynolds": "log-linear",
    "mach": "linear",
    "fixed_conditions": "exact-only",
    "usable_status": "SUCCESS",
}
LIMITATIONS = [
    "Predicted two-dimensional section data, not measurements or validated accuracy.",
    "Interpolation is linear in angle and Mach, linear in ln(Reynolds number).",
    "Only SUCCESS grid nodes with positive interpolation weights are usable.",
    "No extrapolation, transition-setting interpolation, or solver fallback.",
    "No interpolation of confidence or transition locations.",
    "Sampled coverage does not establish attached flow, stall margin, or accuracy.",
]


class DatasetError(ValueError):
    """Invalid dataset, grid, source identity, or file operation."""


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def _digest(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def contour_sha256(geometry: SectionGeometry) -> str:
    """Checksum the exact solver-facing contour, independent of source aliases."""
    return _digest(geometry.contour())


def _number(value: Any) -> bool:
    return (
        isinstance(value, (float, int))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _hash_id(value: Any) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


@dataclass(frozen=True)
class PolarGrid:
    alpha_deg: tuple[float, ...]
    reynolds: tuple[float, ...]
    mach: tuple[float, ...]
    n_crit: float = 9.0
    xtr_upper: float = 1.0
    xtr_lower: float = 1.0

    def __post_init__(self) -> None:
        for name in AXES:
            axis = tuple(getattr(self, name))
            if not axis or any(not _number(v) for v in axis):
                raise DatasetError(f"{name} grid must be nonempty and finite")
            if any(b <= a for a, b in zip(axis, axis[1:], strict=False)):
                raise DatasetError(f"{name} grid must be strictly increasing")
            object.__setattr__(self, name, tuple(float(v) for v in axis))
        for name in FIXED:
            value = getattr(self, name)
            if not _number(value):
                raise DatasetError(f"{name} must be finite")
            object.__setattr__(self, name, float(value))
        if self.node_count > MAX_NODES:
            raise DatasetError(f"grid exceeds {MAX_NODES} nodes")
        for point in (self.point(0, 0, 0), self.point(-1, -1, -1)):
            issue = check_conditions(point, {})
            if issue:
                raise DatasetError(issue[1])

    @property
    def node_count(self) -> int:
        return len(self.alpha_deg) * len(self.reynolds) * len(self.mach)

    def point(self, mi: int, ri: int, ai: int) -> OperatingPoint:
        return OperatingPoint(
            self.alpha_deg[ai],
            self.reynolds[ri],
            self.mach[mi],
            self.n_crit,
            self.xtr_upper,
            self.xtr_lower,
        )

    def keys(self) -> Iterator[tuple[int, int, int]]:
        return itertools.product(
            range(len(self.mach)), range(len(self.reynolds)), range(len(self.alpha_deg))
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            **{key: list(getattr(self, key)) for key in AXES},
            **{key: getattr(self, key) for key in FIXED},
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> PolarGrid:
        if not isinstance(data, dict) or set(data) != {*AXES, *FIXED}:
            raise DatasetError("invalid grid fields")
        if any(not isinstance(data[key], list) for key in AXES):
            raise DatasetError("invalid grid axes")
        return cls(**data)

    def check_limits(self, limits: dict[str, Limit]) -> None:
        for point in (self.point(0, 0, 0), self.point(-1, -1, -1)):
            issue = check_conditions(point, limits)
            if issue:
                raise DatasetError(issue[1])


def _count_summary(counts: Counter[str], total: int) -> dict[str, Any]:
    return {
        "requested": total,
        "success": counts["SUCCESS"],
        "coverage": counts["SUCCESS"] / total,
        "status_counts": dict(sorted(counts.items())),
    }


def _condition_coverage(
    counts: dict[tuple[int, int], Counter[str]], grid: PolarGrid, geometry_count: int
) -> list[dict[str, Any]]:
    return [
        {
            "mach": mach,
            "reynolds": re_value,
            **_count_summary(counts[mi, ri], geometry_count * len(grid.alpha_deg)),
        }
        for mi, mach in enumerate(grid.mach)
        for ri, re_value in enumerate(grid.reynolds)
    ]


def _payload(result) -> dict[str, Any]:
    data = result.to_dict()
    return {
        "status": data["status"],
        "outputs": (
            {k: data["outputs"][k] for k in (*COEFFICIENTS, *OPTIONAL_OUTPUTS)}
            if result.status.has_prediction
            else None
        ),
        "failure_reason": data["failure_reason"],
        "warnings": data["warnings"],
        "preprocessing": data["preprocessing"],
    }


def _validate_payload(data: Any) -> str:
    if not isinstance(data, dict) or set(data) != {
        "status",
        "outputs",
        "failure_reason",
        "warnings",
        "preprocessing",
    }:
        raise DatasetError("invalid point fields")
    try:
        status = AnalysisStatus(data["status"])
    except (ValueError, TypeError) as error:
        raise DatasetError("unknown point status") from error
    outputs = data["outputs"]
    if status.has_prediction:
        if (
            not isinstance(outputs, dict)
            or set(outputs) != {*COEFFICIENTS, *OPTIONAL_OUTPUTS}
            or any(not _number(outputs[k]) for k in COEFFICIENTS)
            or outputs["cd"] <= 0
            or not math.isfinite(outputs["cl"] / outputs["cd"])
            or data["failure_reason"] is not None
        ):
            raise DatasetError("invalid usable point coefficients")
        for key in OPTIONAL_OUTPUTS:
            v = outputs[key]
            if v is not None and (not _number(v) or not 0 <= v <= 1):
                raise DatasetError(f"invalid point {key}")
    elif (
        outputs is not None
        or not isinstance(data["failure_reason"], str)
        or not data["failure_reason"]
    ):
        raise DatasetError("failed point requires reason and null outputs")
    if not isinstance(data["warnings"], list) or any(
        not isinstance(w, dict)
        or set(w) != {"code", "message"}
        or not all(isinstance(v, str) for v in w.values())
        for w in data["warnings"]
    ):
        raise DatasetError("invalid point warnings")
    if data["preprocessing"] is not None and not isinstance(
        data["preprocessing"], dict
    ):
        raise DatasetError("invalid preprocessing evidence")
    return status.value


def _hash_node(digest, key: tuple[str, int, int, int], payload: dict) -> None:
    digest.update((canonical([*key, payload]) + "\n").encode("utf-8"))


_SCHEMA = """
CREATE TABLE manifest (id INTEGER PRIMARY KEY CHECK (id=1), json TEXT NOT NULL);
CREATE TABLE point (
    geometry_id TEXT NOT NULL,
    mach_index INTEGER NOT NULL,
    re_index INTEGER NOT NULL,
    alpha_index INTEGER NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (geometry_id, mach_index, re_index, alpha_index)
) WITHOUT ROWID;
"""


def _temporary(destination: Path) -> Path:
    if destination.exists() or destination.is_symlink():
        raise DatasetError(f"destination already exists: {destination}")
    fd, name = tempfile.mkstemp(
        prefix=".kutta-polar-", suffix=".tmp", dir=destination.parent
    )
    os.close(fd)
    return Path(name)


def _publish(temporary: Path, destination: Path) -> None:
    """Publish complete file without clobbering an existing destination."""
    try:
        os.link(temporary, destination)
    except FileExistsError as error:
        raise DatasetError(f"destination already exists: {destination}") from error


def build_dataset(
    destination: Path,
    geometries: Sequence[SectionGeometry],
    grid: PolarGrid,
    solver: AeroSolver,
) -> dict[str, Any]:
    """Build an immutable SQLite dataset; no partial destination is published."""
    if not geometries or len(geometries) * grid.node_count > MAX_NODES:
        raise DatasetError(f"dataset needs 1 to {MAX_NODES} total grid nodes")
    ordered = sorted(geometries, key=lambda g: g.geometry_id)
    if len({g.geometry_id for g in ordered}) != len(ordered):
        raise DatasetError("duplicate geometry identity")
    for geometry in ordered:
        geometry.validate()
        if not _hash_id(geometry.geometry_id):
            raise DatasetError("invalid geometry ID")
    grid.check_limits(dict(solver.capabilities.limits))
    availability = solver.availability()
    if not availability.available or not availability.version:
        raise DatasetError(availability.message or "solver unavailable")
    solver_info = SolverInfo(
        solver.name,
        availability.version,
        solver.model,
        solver.adapter_version,
        availability.dependencies,
    ).to_dict()
    temporary = _temporary(destination)
    connection = None
    try:
        connection = sqlite3.connect(temporary)
        page_size = connection.execute("PRAGMA page_size").fetchone()[0]
        connection.execute(f"PRAGMA max_page_count={MAX_FILE_BYTES // page_size}")
        connection.execute(f"PRAGMA application_id={APPLICATION_ID}")
        connection.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
        connection.executescript(_SCHEMA)
        digest = hashlib.sha256()
        geometry_meta = []
        all_counts: Counter[str] = Counter()
        conditions = {
            (mi, ri): Counter()
            for mi in range(len(grid.mach))
            for ri in range(len(grid.reynolds))
        }
        for geometry in ordered:
            counts: Counter[str] = Counter()
            keys = grid.keys()
            while batch := list(itertools.islice(keys, BATCH_SIZE)):
                points = [grid.point(*key) for key in batch]
                results = solver.analyze_points(geometry, points)
                if len(results) != len(points):
                    raise DatasetError("solver returned wrong point count")
                stored = []
                for key, point, result in zip(batch, points, results, strict=True):
                    if (
                        result.conditions != point
                        or result.geometry != geometry.identity()
                        or result.solver.to_dict() != solver_info
                        or result.mach_treatment != solver.capabilities.mach_treatment
                    ):
                        raise DatasetError(
                            "solver result identity or condition mismatch"
                        )
                    payload = _payload(result)
                    status = _validate_payload(payload)
                    counts[status] += 1
                    conditions[key[:2]][status] += 1
                    full_key = (geometry.geometry_id, *key)
                    _hash_node(digest, full_key, payload)
                    stored.append((*full_key, canonical(payload)))
                connection.executemany(
                    "INSERT INTO point VALUES (?, ?, ?, ?, ?)", stored
                )
            all_counts.update(counts)
            geometry_meta.append(
                {
                    **geometry.identity(),
                    "contour_sha256": contour_sha256(geometry),
                    "coverage": _count_summary(counts, grid.node_count),
                }
            )
        manifest = {
            "dataset_schema_version": SCHEMA_VERSION,
            "data_classification": "predicted",
            "validation_status": "NOT_ESTABLISHED",
            "solver": solver_info,
            "solver_capabilities": solver.capabilities.to_dict(),
            "grid": grid.to_dict(),
            "geometries": geometry_meta,
            "coverage": _count_summary(all_counts, len(ordered) * grid.node_count),
            "coverage_by_condition": _condition_coverage(
                conditions, grid, len(ordered)
            ),
            "node_sha256": digest.hexdigest(),
            "interpolation": INTERPOLATION.copy(),
            "limitations": LIMITATIONS.copy(),
        }
        manifest["dataset_id"] = _digest(manifest)
        connection.execute("INSERT INTO manifest VALUES (1, ?)", (canonical(manifest),))
        connection.commit()
        connection.close()
        connection = None
        with PolarDataset(temporary) as dataset:
            if dataset.manifest != manifest:
                raise DatasetError("generated manifest failed roundtrip")
        _publish(temporary, destination)
        return manifest
    finally:
        if connection is not None:
            connection.close()
        temporary.unlink(missing_ok=True)


def _bracket(axis: tuple[float, ...], value: float, *, log: bool = False):
    if not axis[0] <= value <= axis[-1]:
        return None
    upper = bisect_left(axis, value)
    if upper < len(axis) and axis[upper] == value:
        return ((upper, 1.0),)
    lower = upper - 1
    a, b = axis[lower], axis[upper]
    fraction = (
        math.log1p((value - a) / a) / math.log1p((b - a) / a)
        if log
        else (value - a) / (b - a)
    )
    return ((lower, 1.0 - fraction), (upper, fraction))


class PolarDataset:
    """Verified read-only index. Hold one instance for repeated desktop lookups."""

    def __init__(self, path: Path):
        path = Path(path)
        if not path.is_file() or path.stat().st_size > MAX_FILE_BYTES:
            raise DatasetError("missing dataset or file exceeds size limit")
        self.connection = sqlite3.connect(
            path.resolve().as_uri() + "?mode=ro", uri=True
        )
        try:
            self.connection.execute("PRAGMA trusted_schema=OFF")
            self.connection.execute("BEGIN")
            if (
                self.connection.execute("PRAGMA application_id").fetchone()[0]
                != APPLICATION_ID
                or self.connection.execute("PRAGMA user_version").fetchone()[0]
                != SCHEMA_VERSION
            ):
                raise DatasetError("unsupported polar dataset format/version")
            self._verify()
        except Exception:
            self.connection.close()
            raise

    def __enter__(self) -> PolarDataset:
        return self

    def __exit__(self, *_args) -> None:
        self.connection.close()

    def _verify(self) -> None:
        rows = self.connection.execute("SELECT id, json FROM manifest").fetchall()
        if len(rows) != 1 or rows[0][0] != 1:
            raise DatasetError("invalid manifest table")
        manifest = json.loads(rows[0][1])
        required = {
            "dataset_schema_version",
            "data_classification",
            "validation_status",
            "solver",
            "solver_capabilities",
            "grid",
            "geometries",
            "coverage",
            "coverage_by_condition",
            "node_sha256",
            "interpolation",
            "limitations",
            "dataset_id",
        }
        if not isinstance(manifest, dict) or set(manifest) != required:
            raise DatasetError("invalid dataset manifest fields")
        if (
            manifest["dataset_schema_version"] != SCHEMA_VERSION
            or manifest["data_classification"] != "predicted"
            or manifest["validation_status"] != "NOT_ESTABLISHED"
            or not _hash_id(manifest["dataset_id"])
            or not _hash_id(manifest["node_sha256"])
            or _digest({k: v for k, v in manifest.items() if k != "dataset_id"})
            != manifest["dataset_id"]
        ):
            raise DatasetError("invalid manifest identity or classification")
        self.grid = PolarGrid.from_dict(manifest["grid"])
        if (
            manifest["interpolation"] != INTERPOLATION
            or manifest["limitations"] != LIMITATIONS
        ):
            raise DatasetError("unsupported interpolation or limitation contract")
        solver = manifest["solver"]
        if (
            not isinstance(solver, dict)
            or set(solver)
            != {"name", "version", "model", "adapter_version", "dependencies"}
            or any(
                not isinstance(solver[k], str) or not solver[k]
                for k in ("name", "version", "adapter_version")
            )
            or (solver["model"] is not None and not isinstance(solver["model"], str))
            or not isinstance(solver["dependencies"], dict)
            or not all(isinstance(v, str) for v in solver["dependencies"].values())
        ):
            raise DatasetError("invalid solver identity")
        capabilities = manifest["solver_capabilities"]
        if (
            not isinstance(capabilities, dict)
            or not isinstance(capabilities.get("limits"), dict)
            or not isinstance(capabilities.get("mach_treatment"), str)
            or not isinstance(capabilities.get("limitations"), list)
            or not all(isinstance(v, str) for v in capabilities["limitations"])
        ):
            raise DatasetError("invalid solver capability metadata")
        limits = {}
        for key, limit in capabilities["limits"].items():
            if (
                key not in {*AXES, *FIXED}
                or not isinstance(limit, dict)
                or set(limit) != {"minimum", "maximum", "basis"}
                or not all(_number(limit[k]) for k in ("minimum", "maximum"))
                or limit["maximum"] < limit["minimum"]
                or not isinstance(limit["basis"], str)
            ):
                raise DatasetError("invalid solver limit")
            limits[key] = Limit(**limit)
        self.grid.check_limits(limits)
        geometries = manifest["geometries"]
        if (
            not isinstance(geometries, list)
            or not geometries
            or len(geometries) * self.grid.node_count > MAX_NODES
        ):
            raise DatasetError("invalid geometry count")
        ids = [
            g.get("geometry_id") if isinstance(g, dict) else None for g in geometries
        ]
        if any(not _hash_id(g) for g in ids) or ids != sorted(set(ids)):
            raise DatasetError("invalid manifest geometry order/IDs")
        self.geometries = dict(zip(ids, geometries, strict=True))
        for geometry in geometries:
            if (
                set(geometry)
                != {
                    "geometry_id",
                    "name",
                    "aliases",
                    "airfoil_id",
                    "contour_status",
                    "sources",
                    "contour_sha256",
                    "coverage",
                }
                or not _hash_id(geometry.get("contour_sha256"))
                or geometry["contour_status"] != "validated"
                or not isinstance(geometry["name"], str)
                or not isinstance(geometry["aliases"], list)
                or not all(isinstance(a, str) for a in geometry["aliases"])
                or not isinstance(geometry["sources"], list)
                or not all(isinstance(source, dict) for source in geometry["sources"])
                or (
                    geometry["airfoil_id"] is not None
                    and (
                        not isinstance(geometry["airfoil_id"], int)
                        or isinstance(geometry["airfoil_id"], bool)
                    )
                )
            ):
                raise DatasetError("invalid geometry metadata")
        digest = hashlib.sha256()
        counts: Counter[str] = Counter()
        conditions = {
            (mi, ri): Counter()
            for mi in range(len(self.grid.mach))
            for ri in range(len(self.grid.reynolds))
        }
        records = iter(
            self.connection.execute(
                "SELECT geometry_id, mach_index, re_index, alpha_index, payload "
                "FROM point ORDER BY geometry_id, mach_index, re_index, alpha_index"
            )
        )
        for gid in ids:
            per_geometry: Counter[str] = Counter()
            for key in self.grid.keys():
                row = next(records, None)
                if row is None or row[:4] != (gid, *key):
                    raise DatasetError(
                        "dataset grid is missing or has unexpected nodes"
                    )
                payload = json.loads(row[4])
                status = _validate_payload(payload)
                per_geometry[status] += 1
                conditions[key[:2]][status] += 1
                _hash_node(digest, (gid, *key), payload)
            if self.geometries[gid].get("coverage") != _count_summary(
                per_geometry, self.grid.node_count
            ):
                raise DatasetError("geometry coverage mismatch")
            counts.update(per_geometry)
        if next(records, None) is not None:
            raise DatasetError("unexpected extra dataset nodes")
        if digest.hexdigest() != manifest["node_sha256"] or manifest[
            "coverage"
        ] != _count_summary(counts, len(ids) * self.grid.node_count):
            raise DatasetError("node checksum or dataset coverage mismatch")
        if manifest["coverage_by_condition"] != _condition_coverage(
            conditions, self.grid, len(ids)
        ):
            raise DatasetError("condition coverage mismatch")
        self.manifest = manifest

    def lookup(self, geometry_id: str, point: OperatingPoint) -> dict[str, Any]:
        """Query exact or supported interpolated section coefficients."""
        response = {
            "polar_query_schema_version": 1,
            "dataset_id": self.manifest["dataset_id"],
            "data_classification": "predicted",
            "validation_status": "NOT_ESTABLISHED",
            "geometry": self.geometries.get(geometry_id),
            "solver": self.manifest["solver"],
            "mach_treatment": self.manifest["solver_capabilities"]["mach_treatment"],
            "solver_limitations": self.manifest["solver_capabilities"]["limitations"],
            "conditions": point.to_dict(),
            "status": None,
            "reason": None,
            "outputs": None,
            "minimum_corner_confidence": None,
            "corners": [],
            "limitations": LIMITATIONS.copy(),
        }

        def fail(status, reason):
            return {**response, "status": status, "reason": reason}

        issue = check_conditions(point, {})
        if issue:
            return fail("INVALID_INPUT", issue[1])
        if geometry_id not in self.geometries:
            return fail("GEOMETRY_NOT_FOUND", "Geometry ID is not in the dataset")
        if any(getattr(point, key) != getattr(self.grid, key) for key in FIXED):
            return fail("CONDITION_MISMATCH", "Transition settings must match exactly")
        brackets = [
            _bracket(
                getattr(self.grid, key), getattr(point, key), log=(key == "reynolds")
            )
            for key in ("mach", "reynolds", "alpha_deg")
        ]
        if any(b is None for b in brackets):
            return fail(
                "OUTSIDE_ENVELOPE", "Outside stored axis bounds; no extrapolation"
            )
        usable = []
        for corners in itertools.product(*brackets):
            key = tuple(c[0] for c in corners)
            weight = math.prod(c[1] for c in corners)
            if weight == 0:
                continue
            row = self.connection.execute(
                "SELECT payload FROM point WHERE geometry_id=? AND mach_index=? "
                "AND re_index=? AND alpha_index=?",
                (geometry_id, *key),
            ).fetchone()
            payload = json.loads(row[0])
            response["corners"].append(
                {
                    "conditions": self.grid.point(*key).to_dict(),
                    "weight": weight,
                    **payload,
                }
            )
            if payload["status"] == "SUCCESS":
                usable.append((weight, payload["outputs"]))
        if len(usable) != len(response["corners"]):
            return fail("UNUSABLE_NODE", "At least one required node is not SUCCESS")
        exact = len(usable) == 1 and all(len(b) == 1 for b in brackets)
        if exact:
            outputs = dict(usable[0][1])
        else:
            outputs = {
                k: math.fsum(weight * data[k] for weight, data in usable)
                for k in COEFFICIENTS
            } | dict.fromkeys(OPTIONAL_OUTPUTS)
        outputs["cl_over_cd"] = outputs["cl"] / outputs["cd"]
        confidences = [data["confidence"] for _, data in usable]
        response["minimum_corner_confidence"] = (
            min(confidences) if all(c is not None for c in confidences) else None
        )
        return {
            **response,
            "status": "EXACT" if exact else "INTERPOLATED",
            "outputs": outputs,
        }
