"""Solver-independent validation of operating conditions."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass

from kutta_core.aero.models import AnalysisStatus, OperatingPoint

CONDITION_FIELDS = (
    "alpha_deg",
    "reynolds",
    "mach",
    "n_crit",
    "xtr_upper",
    "xtr_lower",
)


@dataclass(frozen=True)
class Limit:
    """Inclusive supported range with the reason that it was chosen."""

    minimum: float
    maximum: float
    basis: str

    def to_dict(self) -> dict[str, float | str]:
        return {"minimum": self.minimum, "maximum": self.maximum, "basis": self.basis}


def check_conditions(
    point: OperatingPoint, limits: Mapping[str, Limit]
) -> tuple[AnalysisStatus, str] | None:
    """Return a failure status and reason, or None if the point is supported.

    INVALID_INPUT means that no solver could use the value. UNSUPPORTED_CONDITION
    means that the value is physical but outside this solver's Kutta limits.
    """
    for name in CONDITION_FIELDS:
        value = getattr(point, name)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return AnalysisStatus.INVALID_INPUT, f"{name} must be a number: {value!r}"
        if not math.isfinite(value):
            return AnalysisStatus.INVALID_INPUT, f"{name} must be finite: {value}"
    if point.reynolds <= 0:
        return (
            AnalysisStatus.INVALID_INPUT,
            f"reynolds must be greater than zero: {point.reynolds:g}",
        )
    if point.mach < 0:
        return AnalysisStatus.INVALID_INPUT, f"mach is negative: {point.mach:g}"
    if point.n_crit <= 0:
        return (
            AnalysisStatus.INVALID_INPUT,
            f"n_crit must be greater than zero: {point.n_crit:g}",
        )
    for name in ("xtr_upper", "xtr_lower"):
        value = getattr(point, name)
        if not 0 <= value <= 1:
            return (
                AnalysisStatus.INVALID_INPUT,
                f"{name} must be a chord fraction between 0 and 1: {value:g}",
            )
    for name, limit in limits.items():
        value = getattr(point, name)
        if not limit.minimum <= value <= limit.maximum:
            return (
                AnalysisStatus.UNSUPPORTED_CONDITION,
                f"{name}={value:g} is outside the supported range "
                f"[{limit.minimum:g}, {limit.maximum:g}]: {limit.basis}",
            )
    return None
