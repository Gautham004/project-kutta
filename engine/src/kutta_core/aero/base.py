"""Common contract for local section solvers.

Adapters supply availability, geometry preparation, and raw predictions. This
module owns input checks, output checks, status selection, and result metadata,
so that every solver reports failures in the same way.
"""

from __future__ import annotations

import math
from abc import ABC, abstractmethod
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import (
    AnalysisStatus,
    AnalysisWarning,
    OperatingPoint,
    SectionOutputs,
    SectionResult,
    SolverInfo,
)
from kutta_core.aero.validation import Limit, check_conditions
from kutta_core.airfoils.geometry import GeometryError


class PreprocessingError(RuntimeError):
    """The solver's own geometry representation cannot be trusted."""


@dataclass(frozen=True)
class SolverCapabilities:
    """Conditions that Kutta accepts for a solver and how to read its output."""

    limits: Mapping[str, Limit]
    mach_treatment: str
    provides_confidence: bool
    low_confidence_threshold: float | None
    limitations: tuple[str, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "limits": {name: limit.to_dict() for name, limit in self.limits.items()},
            "mach_treatment": self.mach_treatment,
            "provides_confidence": self.provides_confidence,
            "low_confidence_threshold": self.low_confidence_threshold,
            "limitations": list(self.limitations),
        }


@dataclass(frozen=True)
class SolverAvailability:
    available: bool
    version: str | None = None
    dependencies: dict[str, str] = field(default_factory=dict)
    message: str | None = None


@dataclass(frozen=True)
class PreparedGeometry:
    """Adapter-specific solver input plus a serializable preparation report."""

    payload: Any
    report: dict[str, Any]
    warnings: tuple[AnalysisWarning, ...] = ()


@dataclass(frozen=True)
class RawPrediction:
    """Unchecked solver values. None means that the solver gave no value."""

    cl: float | None = None
    cd: float | None = None
    cm: float | None = None
    confidence: float | None = None
    transition_upper: float | None = None
    transition_lower: float | None = None


class AeroSolver(ABC):
    """A two-dimensional section solver that runs on the local computer."""

    name: str
    adapter_version: str
    model: str | None = None
    capabilities: SolverCapabilities

    @abstractmethod
    def availability(self) -> SolverAvailability:
        """Report whether the solver can run, without raising."""

    @abstractmethod
    def prepare_geometry(self, geometry: SectionGeometry) -> PreparedGeometry:
        """Convert a validated contour. Raise GeometryError or PreprocessingError."""

    @abstractmethod
    def predict(
        self, prepared: PreparedGeometry, points: Sequence[OperatingPoint]
    ) -> Sequence[RawPrediction]:
        """Return one raw prediction per supported point, in the same order."""

    def condition_warnings(self, point: OperatingPoint) -> tuple[AnalysisWarning, ...]:
        """Return warnings for supported conditions that still need care."""
        return ()

    def analyze(
        self, geometry: SectionGeometry, point: OperatingPoint
    ) -> SectionResult:
        """Analyze one operating point."""
        return self.analyze_points(geometry, [point])[0]

    def analyze_points(
        self, geometry: SectionGeometry, points: Sequence[OperatingPoint]
    ) -> tuple[SectionResult, ...]:
        """Analyze every point, returning failures in place and in input order."""
        availability = self.availability()
        info = SolverInfo(
            name=self.name,
            version=availability.version,
            model=self.model,
            adapter_version=self.adapter_version,
            dependencies=availability.dependencies,
        )
        failures = [
            check_conditions(point, self.capabilities.limits) for point in points
        ]
        supported = [i for i, failure in enumerate(failures) if failure is None]
        prepared: PreparedGeometry | None = None
        raw: dict[int, RawPrediction] = {}
        common: tuple[AnalysisStatus, str] | None = None
        if supported:
            prepared, common = self._prepare(geometry, availability)
        if prepared is not None and common is None:
            try:
                predictions = list(
                    self.predict(prepared, [points[i] for i in supported])
                )
            except Exception as error:  # Third-party solvers can raise anything
                common = _failure(AnalysisStatus.SOLVER_ERROR, error)
            else:
                if len(predictions) == len(supported):
                    raw = dict(zip(supported, predictions, strict=True))
                else:
                    common = (
                        AnalysisStatus.SOLVER_ERROR,
                        f"solver returned {len(predictions)} results for "
                        f"{len(supported)} operating points",
                    )

        results = []
        for index, point in enumerate(points):
            outputs, warnings = None, ()
            failure = failures[index] or common
            if failure is None:
                outputs, failure, warnings = self._check_outputs(raw[index])
            if failure is None:
                status, reason = self._usable_status(outputs), None
                warnings = (
                    *(prepared.warnings if prepared else ()),
                    *self.condition_warnings(point),
                    *self._confidence_warnings(outputs),
                    *warnings,
                )
            else:
                status, reason = failure
            results.append(
                SectionResult(
                    status=status,
                    geometry=geometry.identity(),
                    solver=info,
                    conditions=point,
                    mach_treatment=self.capabilities.mach_treatment,
                    outputs=outputs,
                    failure_reason=reason,
                    warnings=warnings,
                    limitations=self.capabilities.limitations,
                    preprocessing=prepared.report if prepared else None,
                )
            )
        return tuple(results)

    def _prepare(
        self, geometry: SectionGeometry, availability: SolverAvailability
    ) -> tuple[PreparedGeometry | None, tuple[AnalysisStatus, str] | None]:
        try:
            geometry.validate()
        except GeometryError as error:
            return None, _failure(AnalysisStatus.INVALID_GEOMETRY, error)
        if not availability.available:
            return None, (
                AnalysisStatus.SOLVER_UNAVAILABLE,
                availability.message or f"{self.name} is not available",
            )
        try:
            return self.prepare_geometry(geometry), None
        except GeometryError as error:
            return None, _failure(AnalysisStatus.INVALID_GEOMETRY, error)
        except Exception as error:  # Third-party fitting can raise anything
            return None, _failure(AnalysisStatus.PREPROCESSING_ERROR, error)

    def _check_outputs(
        self, raw: RawPrediction
    ) -> tuple[
        SectionOutputs | None,
        tuple[AnalysisStatus, str] | None,
        tuple[AnalysisWarning, ...],
    ]:
        def failed(reason: str):
            return None, (AnalysisStatus.SOLVER_ERROR, reason), ()

        required = ["cl", "cd", "cm"]
        if self.capabilities.provides_confidence:
            required.append("confidence")
        for name in required:
            value = getattr(raw, name)
            if value is None:
                return failed(f"solver returned no {name}")
            if not math.isfinite(value):
                return failed(f"solver returned a non-finite {name}: {value}")
        if raw.cd <= 0:
            return failed(f"solver returned non-positive drag: cd={raw.cd:g}")
        if raw.confidence is not None and not 0 <= raw.confidence <= 1:
            return failed(f"solver confidence is outside [0, 1]: {raw.confidence:g}")
        warnings = []
        transition = {}
        for name in ("transition_upper", "transition_lower"):
            value = getattr(raw, name)
            if value is not None and not 0 <= value <= 1:  # Also false for NaN
                warnings.append(
                    AnalysisWarning(
                        "transition_unavailable",
                        f"solver returned an unusable {name} ({value}); it was dropped",
                    )
                )
                value = None
            transition[name] = value
        outputs = SectionOutputs(
            cl=raw.cl, cd=raw.cd, cm=raw.cm, confidence=raw.confidence, **transition
        )
        return outputs, None, tuple(warnings)

    def _usable_status(self, outputs: SectionOutputs) -> AnalysisStatus:
        threshold = self.capabilities.low_confidence_threshold
        if (
            threshold is not None
            and outputs.confidence is not None
            and outputs.confidence < threshold
        ):
            return AnalysisStatus.LOW_CONFIDENCE
        return AnalysisStatus.SUCCESS

    def _confidence_warnings(
        self, outputs: SectionOutputs
    ) -> tuple[AnalysisWarning, ...]:
        if self._usable_status(outputs) is AnalysisStatus.SUCCESS:
            return ()
        return (
            AnalysisWarning(
                "low_confidence",
                f"solver confidence {outputs.confidence:.3f} is below "
                f"{self.capabilities.low_confidence_threshold:g}",
            ),
        )


def _failure(status: AnalysisStatus, error: Exception) -> tuple[AnalysisStatus, str]:
    return status, str(error) or type(error).__name__
