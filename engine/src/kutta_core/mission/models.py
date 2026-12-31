"""Versioned mission contracts; all dimensional quantities use SI units."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from enum import StrEnum
from typing import Any

MISSION_SCHEMA_VERSION = 1
RESULT_SCHEMA_VERSION = 1


class MissionInputError(ValueError):
    """A malformed request or nonphysical input."""


class UnsupportedCondition(ValueError):
    """A condition outside the applicable model envelope."""


class PhaseStatus(StrEnum):
    SUCCESS = "SUCCESS"
    INVALID_INPUT = "INVALID_INPUT"
    UNSUPPORTED_CONDITION = "UNSUPPORTED_CONDITION"


class MissionStatus(StrEnum):
    SUCCESS = "SUCCESS"
    PARTIAL = "PARTIAL"
    NO_VALID_PHASES = "NO_VALID_PHASES"


@dataclass(frozen=True)
class StandardAtmosphere:
    geopotential_altitude_m: float


@dataclass(frozen=True)
class SpecifiedAtmosphere:
    density_kg_m3: float
    dynamic_viscosity_pa_s: float
    speed_of_sound_m_s: float
    source: str


AtmosphereInput = StandardAtmosphere | SpecifiedAtmosphere


@dataclass(frozen=True)
class MassLoadFactor:
    """Signed lift load factor L/(m*g0), not total acceleration or thrust."""

    mass_kg: float
    reference_area_m2: float
    load_factor: float


@dataclass(frozen=True)
class SpecifiedLift:
    lift_n: float
    reference_area_m2: float


AircraftLiftInput = MassLoadFactor | SpecifiedLift


@dataclass(frozen=True)
class SpecifiedCl:
    cl: float


@dataclass(frozen=True)
class SpecifiedLineLoad:
    lift_per_span_n_m: float


@dataclass(frozen=True)
class AircraftClApproximation:
    """Explicit opt-in to a preliminary, potentially poor uniform loading guess."""


SectionTargetInput = SpecifiedCl | SpecifiedLineLoad | AircraftClApproximation


@dataclass(frozen=True)
class MissionPhase:
    name: str
    true_airspeed_m_s: float
    section_chord_m: float
    atmosphere: AtmosphereInput
    aircraft_lift: AircraftLiftInput | None = None
    section_target: SectionTargetInput | None = None


@dataclass(frozen=True)
class MissionInput:
    name: str
    phases: tuple[MissionPhase, ...]


@dataclass(frozen=True)
class AtmosphereState:
    model: str
    source: str
    density_kg_m3: float
    dynamic_viscosity_pa_s: float
    speed_of_sound_m_s: float
    temperature_k: float | None = None
    pressure_pa: float | None = None
    geopotential_altitude_m: float | None = None


@dataclass(frozen=True)
class FlightConditions:
    true_airspeed_m_s: float
    section_chord_m: float
    dynamic_pressure_pa: float
    reynolds: float
    mach: float


@dataclass(frozen=True)
class AircraftLiftResult:
    method: str
    lift_n: float
    reference_area_m2: float
    aircraft_cl: float
    mass_kg: float | None = None
    load_factor: float | None = None


@dataclass(frozen=True)
class SectionTargetResult:
    method: str
    section_cl: float
    lift_per_span_n_m: float
    is_approximation: bool


@dataclass(frozen=True)
class MissionWarning:
    code: str
    message: str


@dataclass(frozen=True)
class SolverScreen:
    """Only Re/Mach screening; never a guarantee of solver validity."""

    solver: str
    within_reynolds_mach_limits: bool
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class PhaseResult:
    name: str
    status: PhaseStatus
    failure_reason: str | None = None
    atmosphere: AtmosphereState | None = None
    flight: FlightConditions | None = None
    aircraft_lift: AircraftLiftResult | None = None
    section_target: SectionTargetResult | None = None
    solver_screen: SolverScreen | None = None
    warnings: tuple[MissionWarning, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["status"] = self.status.value
        data["warnings"] = [asdict(warning) for warning in self.warnings]
        if self.solver_screen is not None:
            data["solver_screen"]["reasons"] = list(self.solver_screen.reasons)
        return data


@dataclass(frozen=True)
class MissionResult:
    name: str
    status: MissionStatus
    phases: tuple[PhaseResult, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "result_schema_version": RESULT_SCHEMA_VERSION,
            "mission_schema_version": MISSION_SCHEMA_VERSION,
            "classification": "analytical_mission_conditions",
            "name": self.name,
            "status": self.status.value,
            "phases": [phase.to_dict() for phase in self.phases],
            "limitations": [
                "Not a section aerodynamic prediction or a finite-wing solution.",
                "No stall, stability, performance, trim, or ranking calculation.",
                "The solver screen checks only Reynolds and Mach limits.",
            ],
        }
