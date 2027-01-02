"""Experimental per-geometry nested tensor-grid selection (not production ranking).

Selection uses only designated training queries. Independent holdout screening
belongs to the caller; a training pass is never a qualification.
"""

from __future__ import annotations

import itertools
import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from statistics import mean
from typing import Any

from kutta_core.aero import AeroSolver, AnalysisStatus, OperatingPoint, SectionGeometry
from kutta_core.aero.base import PreparedGeometry, RawPrediction, SolverAvailability
from kutta_core.aero.models import SectionResult, SolverInfo
from kutta_core.aero.validation import check_conditions
from kutta_core.datasets.polar import (
    AXES,
    BATCH_SIZE,
    COEFFICIENTS,
    FIXED,
    MAX_NODES,
    DatasetError,
    PolarGrid,
    _bracket,
)

LEVELS = (1, 2, 4)
MAX_PROBES = 2000
CRITERIA = {
    "max_abs_cl": 0.015,
    "max_abs_cd": 0.0005,
    "max_abs_cm": 0.005,
    "minimum_direct_success_capture": 0.90,
    "maximum_false_accepts": 0,
}


@dataclass(frozen=True)
class GridCandidate:
    divisions: tuple[int, int, int]
    grid: PolarGrid


def _refined(axis: tuple[float, ...], logarithmic: bool) -> tuple[float, ...]:
    """Build one fine axis, so all lower-resolution knots are exactly nested."""
    result = []
    for a, b in itertools.pairwise(axis):
        result.append(a)
        for i in (1, 2, 3):
            f = i / 4
            result.append(
                math.exp(math.log(a) * (1 - f) + math.log(b) * f)
                if logarithmic
                else a + (b - a) * f
            )
    return (*result, axis[-1])


def grid_family(coarse: PolarGrid) -> tuple[GridCandidate, ...]:
    """27 nested candidates, smallest node count first, deterministic ties."""
    if any(len(getattr(coarse, name)) < 2 for name in AXES):
        raise DatasetError("experimental grid family needs at least two knots per axis")
    if math.prod(4 * (len(getattr(coarse, n)) - 1) + 1 for n in AXES) > MAX_NODES:
        raise DatasetError("finest candidate exceeds dataset node limit")
    axes = tuple(_refined(getattr(coarse, k), k == "reynolds") for k in AXES)
    candidates = []
    for divisions in itertools.product(LEVELS, repeat=3):
        grid = PolarGrid(
            *(axis[:: 4 // div] for axis, div in zip(axes, divisions, strict=True)),
            *(getattr(coarse, k) for k in FIXED),
        )
        candidates.append(GridCandidate(divisions, grid))
    return tuple(sorted(candidates, key=lambda c: (c.grid.node_count, c.divisions)))


def grid_points(grid: PolarGrid) -> tuple[OperatingPoint, ...]:
    return tuple(grid.point(*key) for key in grid.keys())


class StudyCache(AeroSolver):
    """Memoize real, checked results for one geometry during a bounded study.

    Replays the same original solver identity when serializing a v1 dataset.
    Never used as a production ranking provider.
    """

    def __init__(self, solver: AeroSolver, geometry: SectionGeometry):
        geometry.validate()
        self.solver = solver
        self.geometry = geometry
        self.name = solver.name
        self.model = solver.model
        self.adapter_version = solver.adapter_version
        self.capabilities = solver.capabilities
        self._availability = solver.availability()
        if not self._availability.available or not self._availability.version:
            raise DatasetError(self._availability.message or "solver unavailable")
        self.info = SolverInfo(
            self.name,
            self._availability.version,
            self.model,
            self.adapter_version,
            self._availability.dependencies,
        )
        self.results: dict[OperatingPoint, SectionResult] = {}
        self.solver_calls = 0
        self.predictions = 0

    def availability(self) -> SolverAvailability:
        return self._availability

    def prepare_geometry(self, geometry: SectionGeometry) -> PreparedGeometry:
        raise DatasetError("study cache only supports checked analyze_points")

    def predict(
        self, prepared: PreparedGeometry, points: Sequence[OperatingPoint]
    ) -> Sequence[RawPrediction]:
        raise DatasetError("study cache does not replay raw predictions")

    def analyze_points(
        self, geometry: SectionGeometry, points: Sequence[OperatingPoint]
    ) -> tuple[SectionResult, ...]:
        if geometry != self.geometry:
            raise DatasetError("study cache is bound to exactly one geometry")
        if any(check_conditions(p, self.capabilities.limits) for p in points):
            raise DatasetError("study points must be within solver condition limits")
        missing = list(dict.fromkeys(p for p in points if p not in self.results))
        if len(self.results) + len(missing) > MAX_NODES + 3 * MAX_PROBES:
            raise DatasetError("study prediction budget exceeded")
        for start in range(0, len(missing), BATCH_SIZE):
            batch = missing[start : start + BATCH_SIZE]
            results = self.solver.analyze_points(geometry, batch)
            self.solver_calls += 1
            self.predictions += len(batch)
            if len(results) != len(batch):
                raise DatasetError("solver returned wrong study point count")
            for point, result in zip(batch, results, strict=True):
                if (
                    result.conditions != point
                    or result.geometry != geometry.identity()
                    or result.solver != self.info
                    or result.mach_treatment != self.capabilities.mach_treatment
                ):
                    raise DatasetError("study result identity mismatch")
                self.results[point] = result
        return tuple(self.results[p] for p in points)


def interpolated_coefficients(
    grid: PolarGrid, results: dict[OperatingPoint, SectionResult], point: OperatingPoint
) -> tuple[str, dict[str, float] | None]:
    """Match existing v1 lookup's exact/log-Re interpolation and failure rule."""
    issue = check_conditions(point, {})
    if issue:
        return "INVALID_INPUT", None
    if any(getattr(point, k) != getattr(grid, k) for k in FIXED):
        return "CONDITION_MISMATCH", None
    brackets = [
        _bracket(getattr(grid, k), getattr(point, k), log=(k == "reynolds"))
        for k in ("mach", "reynolds", "alpha_deg")
    ]
    if any(b is None for b in brackets):
        return "OUTSIDE_ENVELOPE", None
    usable = []
    for corners in itertools.product(*brackets):
        weight = math.prod(c[1] for c in corners)
        if not weight:
            continue
        p = grid.point(*(c[0] for c in corners))
        result = results.get(p)
        if (
            result is None
            or result.status != AnalysisStatus.SUCCESS
            or result.outputs is None
        ):
            return "UNUSABLE_NODE", None
        usable.append((weight, result.outputs))
    if len(usable) == 1 and all(len(b) == 1 for b in brackets):
        return "EXACT", {k: getattr(usable[0][1], k) for k in COEFFICIENTS}
    return "INTERPOLATED", {
        k: math.fsum(w * getattr(out, k) for w, out in usable) for k in COEFFICIENTS
    }


def compare_probe(status: str, outputs: dict | None, reference: SectionResult) -> dict:
    ok = status in ("EXACT", "INTERPOLATED")
    joint = ok and reference.status == AnalysisStatus.SUCCESS
    return {
        "conditions": reference.conditions.to_dict(),
        "direct": reference.status.value,
        "cached": status,
        "error": {k: outputs[k] - getattr(reference.outputs, k) for k in COEFFICIENTS}
        if joint
        else None,
    }


def summarize(records: Sequence[dict]) -> dict[str, Any]:
    """Phase 7B tolerances, applied per geometry and per query set."""
    counts = Counter((r["cached"], r["direct"]) for r in records)
    direct = sum(r["direct"] == "SUCCESS" for r in records)
    errors = [r["error"] for r in records if r["error"] is not None]
    false_accepts = sum(
        r["cached"] in ("EXACT", "INTERPOLATED") and r["direct"] != "SUCCESS"
        for r in records
    )
    maxima = {k: max((abs(e[k]) for e in errors), default=None) for k in COEFFICIENTS}
    capture = len(errors) / direct if direct else None
    passed = (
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
        "screen": "PASS" if passed else "FAIL",
    }


def select_grid(
    cache: StudyCache, coarse: PolarGrid, training: Sequence[OperatingPoint]
) -> dict[str, Any]:
    """Search candidates by increasing node count using only off-grid training.

    Returns the first passing candidate or None. Holdout must never be supplied
    here and a failed holdout must not be used to retune the reported selection.
    """
    candidates = grid_family(coarse)
    fine = candidates[-1].grid
    if not 1 <= len(training) <= MAX_PROBES or len(set(training)) != len(training):
        raise DatasetError("require unique nonempty bounded training queries")
    if any(
        any(getattr(p, k) != getattr(coarse, k) for k in FIXED)
        or any(
            not getattr(fine, k)[0] < getattr(p, k) < getattr(fine, k)[-1] for k in AXES
        )
        or any(getattr(p, k) in getattr(fine, k) for k in AXES)
        for p in training
    ):
        raise DatasetError(
            "training queries must be strictly off every finest axis knot"
        )
    before = cache.predictions
    direct = cache.analyze_points(cache.geometry, training)
    traces = []
    selected = None
    if any(r.status == AnalysisStatus.SUCCESS for r in direct):
        for candidate in candidates:
            cache.analyze_points(cache.geometry, grid_points(candidate.grid))
            records = [
                compare_probe(
                    *interpolated_coefficients(candidate.grid, cache.results, p), r
                )
                for p, r in zip(training, direct, strict=True)
            ]
            screen = summarize(records)
            traces.append(
                {
                    "divisions": list(candidate.divisions),
                    "nodes": candidate.grid.node_count,
                    "training": screen,
                    "unique_training_and_node_calls": cache.predictions - before,
                }
            )
            if screen["screen"] == "PASS":
                selected = candidate
                break
    return {
        "selected": selected,
        "training_queries": len(training),
        "attempts": traces,
        "training_direct_success": sum(
            r.status == AnalysisStatus.SUCCESS for r in direct
        ),
        "training_and_node_calls": cache.predictions - before,
        "selection_status": "TRAINING_PASS" if selected else "NO_TRAINING_PASS",
    }
