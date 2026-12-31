"""Typed operating conditions and versioned section-analysis results."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

RESULT_SCHEMA_VERSION = 1
DATA_CLASSIFICATION = "predicted"

DEFAULT_MACH = 0.0
DEFAULT_N_CRIT = 9.0
DEFAULT_XTR = 1.0


class AnalysisStatus(StrEnum):
    """Outcome of one operating point. Only the first two carry coefficients."""

    SUCCESS = "SUCCESS"
    LOW_CONFIDENCE = "LOW_CONFIDENCE"
    INVALID_INPUT = "INVALID_INPUT"
    UNSUPPORTED_CONDITION = "UNSUPPORTED_CONDITION"
    INVALID_GEOMETRY = "INVALID_GEOMETRY"
    SOLVER_UNAVAILABLE = "SOLVER_UNAVAILABLE"
    PREPROCESSING_ERROR = "PREPROCESSING_ERROR"
    SOLVER_ERROR = "SOLVER_ERROR"

    @property
    def has_prediction(self) -> bool:
        return self in (AnalysisStatus.SUCCESS, AnalysisStatus.LOW_CONFIDENCE)


@dataclass(frozen=True)
class OperatingPoint:
    """Conditions for one two-dimensional section analysis.

    Construction does not validate, so that a sweep can record a bad point as a
    failed result instead of losing it. Solvers validate before predicting.
    """

    alpha_deg: float
    """Angle of attack in degrees, measured from the normalized chord line."""
    reynolds: float
    """Chord Reynolds number."""
    mach: float = DEFAULT_MACH
    """Freestream Mach number."""
    n_crit: float = DEFAULT_N_CRIT
    """Critical amplification factor of the e^N transition method."""
    xtr_upper: float = DEFAULT_XTR
    """Forced transition on the upper surface, x/c. 1.0 leaves it free."""
    xtr_lower: float = DEFAULT_XTR
    """Forced transition on the lower surface, x/c. 1.0 leaves it free."""

    def to_dict(self) -> dict[str, Any]:
        return {
            "alpha_deg": json_value(self.alpha_deg),
            "reynolds": json_value(self.reynolds),
            "mach": json_value(self.mach),
            "n_crit": json_value(self.n_crit),
            "xtr_upper": json_value(self.xtr_upper),
            "xtr_lower": json_value(self.xtr_lower),
        }


@dataclass(frozen=True)
class AnalysisWarning:
    code: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return {"code": self.code, "message": self.message}


@dataclass(frozen=True)
class SolverInfo:
    """Identity needed to reproduce a prediction."""

    name: str
    version: str | None
    model: str | None
    adapter_version: str
    dependencies: dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "version": self.version,
            "model": self.model,
            "adapter_version": self.adapter_version,
            "dependencies": dict(self.dependencies),
        }


@dataclass(frozen=True)
class SectionOutputs:
    """Predicted section coefficients. These are not aircraft or wing values."""

    cl: float
    cd: float
    cm: float
    """Pitching moment about (0.25, 0) in chord units, positive nose up."""
    confidence: float | None = None
    transition_upper: float | None = None
    transition_lower: float | None = None

    @property
    def cl_over_cd(self) -> float | None:
        """Section lift-to-drag ratio, defined only for positive finite drag."""
        if not (math.isfinite(self.cl) and math.isfinite(self.cd) and self.cd > 0):
            return None
        return self.cl / self.cd


_OUTPUT_KEYS = (
    "cl",
    "cd",
    "cm",
    "cl_over_cd",
    "confidence",
    "transition_upper",
    "transition_lower",
)


@dataclass(frozen=True)
class SectionResult:
    """One operating point with the metadata needed to interpret and repeat it."""

    status: AnalysisStatus
    geometry: dict[str, Any]
    solver: SolverInfo
    conditions: OperatingPoint
    mach_treatment: str
    outputs: SectionOutputs | None = None
    failure_reason: str | None = None
    warnings: tuple[AnalysisWarning, ...] = ()
    limitations: tuple[str, ...] = ()
    preprocessing: dict[str, Any] | None = None

    def __post_init__(self) -> None:
        if self.status.has_prediction != (self.outputs is not None):
            raise ValueError("outputs must be present exactly for usable statuses")
        if self.status.has_prediction == (self.failure_reason is not None):
            raise ValueError("a failure reason is required exactly for failures")

    def to_dict(self) -> dict[str, Any]:
        """Return strict JSON data. Unavailable quantities are null, never zero."""
        return {
            "result_schema_version": RESULT_SCHEMA_VERSION,
            "data_classification": DATA_CLASSIFICATION,
            "status": self.status.value,
            "failure_reason": self.failure_reason,
            "warnings": [warning.to_dict() for warning in self.warnings],
            "geometry": self.geometry,
            "solver": self.solver.to_dict(),
            "conditions": {
                **self.conditions.to_dict(),
                "mach_treatment": self.mach_treatment,
                "alpha_reference": "normalized chord line, leading-edge datum to "
                "trailing-edge midpoint",
            },
            "outputs": {
                key: getattr(self.outputs, key) if self.outputs else None
                for key in _OUTPUT_KEYS
            },
            "moment_reference": "(0.25, 0) in chord units, positive nose up",
            "preprocessing": self.preprocessing,
            "limitations": list(self.limitations),
        }


def json_value(value: object) -> float | str | None:
    """Keep finite numbers and describe anything else, so JSON stays strict."""
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value if math.isfinite(value) else str(float(value))
    return repr(value)
