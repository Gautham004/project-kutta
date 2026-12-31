"""Local mission operating-point calculations (Phase 4)."""

from kutta_core.mission.atmosphere import standard_atmosphere
from kutta_core.mission.calculator import calculate_mission, calculate_phase
from kutta_core.mission.models import (
    AircraftClApproximation,
    MassLoadFactor,
    MissionInput,
    MissionPhase,
    SpecifiedAtmosphere,
    SpecifiedCl,
    SpecifiedLift,
    SpecifiedLineLoad,
    StandardAtmosphere,
)

__all__ = [
    "AircraftClApproximation",
    "MassLoadFactor",
    "MissionInput",
    "MissionPhase",
    "SpecifiedAtmosphere",
    "SpecifiedCl",
    "SpecifiedLift",
    "SpecifiedLineLoad",
    "StandardAtmosphere",
    "calculate_mission",
    "calculate_phase",
    "standard_atmosphere",
]
