"""Deterministic angle-of-attack and Reynolds-number sweeps."""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any

from kutta_core.aero.base import AeroSolver
from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import (
    DEFAULT_MACH,
    DEFAULT_N_CRIT,
    DEFAULT_XTR,
    OperatingPoint,
    SectionResult,
)

SWEEP_SCHEMA_VERSION = 1
MAX_GRID_POINTS = 10_001


def alpha_grid(minimum: float, maximum: float, step: float) -> tuple[float, ...]:
    """Return evenly spaced angles including both ends.

    A step that does not reach the maximum is an error. Dropping or moving the
    last point would change the requested sweep without saying so.
    """
    if not all(math.isfinite(value) for value in (minimum, maximum, step)):
        raise ValueError("alpha grid values must be finite")
    if step <= 0:
        raise ValueError("alpha step must be greater than zero")
    if maximum < minimum:
        raise ValueError("maximum alpha is below minimum alpha")
    intervals = (maximum - minimum) / step
    if intervals > MAX_GRID_POINTS - 1:
        raise ValueError(f"alpha grid exceeds {MAX_GRID_POINTS} points")
    count = round(intervals)
    if abs(intervals - count) > 1e-6:
        raise ValueError(
            f"alpha step {step:g} does not divide the range from {minimum:g} to "
            f"{maximum:g} evenly"
        )
    # Rounding removes binary noise such as 0.30000000000000004 from the record.
    return tuple(float(round(minimum + index * step, 10)) for index in range(count + 1))


@dataclass(frozen=True)
class SweepResult:
    """Every requested point of one airfoil, including failures, in input order."""

    alphas_deg: tuple[float, ...]
    reynolds: tuple[float, ...]
    results: tuple[SectionResult, ...]

    @property
    def status_counts(self) -> dict[str, int]:
        return dict(
            sorted(Counter(result.status.value for result in self.results).items())
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "sweep_schema_version": SWEEP_SCHEMA_VERSION,
            "point_order": "alpha varies fastest within each Reynolds number",
            "requested_points": len(self.results),
            "usable_points": sum(r.status.has_prediction for r in self.results),
            "status_counts": self.status_counts,
            "notes": [
                "Failed points are kept and no values are interpolated.",
                "Maximum lift and stall angle are not derived from this sweep.",
            ],
            "points": [result.to_dict() for result in self.results],
        }


def run_sweep(
    solver: AeroSolver,
    geometry: SectionGeometry,
    *,
    alphas_deg: Iterable[float],
    reynolds: Iterable[float],
    mach: float = DEFAULT_MACH,
    n_crit: float = DEFAULT_N_CRIT,
    xtr_upper: float = DEFAULT_XTR,
    xtr_lower: float = DEFAULT_XTR,
) -> SweepResult:
    """Analyze one airfoil at every combination of angle and Reynolds number."""
    alphas, reynolds_numbers = tuple(alphas_deg), tuple(reynolds)
    if not alphas or not reynolds_numbers:
        raise ValueError("a sweep needs at least one alpha and one Reynolds number")
    points = [
        OperatingPoint(alpha, re, mach, n_crit, xtr_upper, xtr_lower)
        for re in reynolds_numbers
        for alpha in alphas
    ]
    return SweepResult(
        alphas, reynolds_numbers, solver.analyze_points(geometry, points)
    )


def analyze_airfoils(
    solver: AeroSolver,
    geometries: Sequence[SectionGeometry],
    points: Sequence[OperatingPoint],
) -> tuple[tuple[SectionResult, ...], ...]:
    """Analyze several airfoils at the same points, one result row per airfoil."""
    return tuple(solver.analyze_points(geometry, points) for geometry in geometries)
