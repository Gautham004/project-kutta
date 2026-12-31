"""Strict, versioned JSON interchange for local mission input."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from kutta_core.mission.atmosphere import nonempty_text, number
from kutta_core.mission.models import (
    MISSION_SCHEMA_VERSION,
    AircraftClApproximation,
    AircraftLiftInput,
    AtmosphereInput,
    MassLoadFactor,
    MissionInput,
    MissionInputError,
    MissionPhase,
    SectionTargetInput,
    SpecifiedAtmosphere,
    SpecifiedCl,
    SpecifiedLift,
    SpecifiedLineLoad,
    StandardAtmosphere,
)


def _fields(
    value: object,
    context: str,
    required: set[str],
    optional: set[str] | None = None,
) -> dict[str, Any]:
    if not isinstance(value, dict) or any(not isinstance(k, str) for k in value):
        raise MissionInputError(f"{context} must be an object")
    missing = required - value.keys()
    unknown = value.keys() - required - (optional or set())
    if missing:
        raise MissionInputError(
            f"{context}: missing fields {', '.join(sorted(missing))}"
        )
    if unknown:
        raise MissionInputError(
            f"{context}: unknown fields {', '.join(sorted(unknown))}"
        )
    return value


def _atmosphere(value: object) -> AtmosphereInput:
    if not isinstance(value, dict):
        raise MissionInputError("atmosphere must be an object")
    model = value.get("model")
    if model == "standard_1976":
        d = _fields(value, "atmosphere", {"model", "geopotential_altitude_m"})
        return StandardAtmosphere(
            number(d["geopotential_altitude_m"], "geopotential_altitude_m")
        )
    if model == "specified":
        d = _fields(
            value,
            "atmosphere",
            {
                "model",
                "density_kg_m3",
                "dynamic_viscosity_pa_s",
                "speed_of_sound_m_s",
                "source",
            },
        )
        return SpecifiedAtmosphere(
            number(d["density_kg_m3"], "density_kg_m3"),
            number(d["dynamic_viscosity_pa_s"], "dynamic_viscosity_pa_s"),
            number(d["speed_of_sound_m_s"], "speed_of_sound_m_s"),
            nonempty_text(d["source"], "source"),
        )
    raise MissionInputError("atmosphere.model must be standard_1976 or specified")


def _aircraft(value: object) -> AircraftLiftInput | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise MissionInputError("aircraft_lift must be an object or null")
    method = value.get("method")
    if method == "mass_load_factor":
        d = _fields(
            value,
            "aircraft_lift",
            {"method", "mass_kg", "reference_area_m2", "load_factor"},
        )
        return MassLoadFactor(
            number(d["mass_kg"], "mass_kg"),
            number(d["reference_area_m2"], "reference_area_m2"),
            number(d["load_factor"], "load_factor"),
        )
    if method == "specified_force":
        d = _fields(value, "aircraft_lift", {"method", "lift_n", "reference_area_m2"})
        return SpecifiedLift(
            number(d["lift_n"], "lift_n"),
            number(d["reference_area_m2"], "reference_area_m2"),
        )
    raise MissionInputError("unrecognized aircraft_lift.method")


def _section(value: object) -> SectionTargetInput | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise MissionInputError("section_target must be an object or null")
    method = value.get("method")
    if method == "specified_cl":
        d = _fields(value, "section_target", {"method", "cl"})
        return SpecifiedCl(number(d["cl"], "cl"))
    if method == "specified_line_load":
        d = _fields(value, "section_target", {"method", "lift_per_span_n_m"})
        return SpecifiedLineLoad(number(d["lift_per_span_n_m"], "lift_per_span_n_m"))
    if method == "aircraft_cl_approximation":
        _fields(value, "section_target", {"method"})
        return AircraftClApproximation()
    raise MissionInputError("unrecognized section_target.method")


def mission_from_dict(value: object) -> MissionInput:
    """Check the input contract. Physical range checks belong to the calculator."""
    root = _fields(value, "mission", {"mission_schema_version", "name", "phases"})
    version = root["mission_schema_version"]
    if type(version) is not int or version != MISSION_SCHEMA_VERSION:
        raise MissionInputError(f"unsupported mission_schema_version: {version!r}")
    name = nonempty_text(root["name"], "mission.name")
    if not isinstance(root["phases"], list) or not root["phases"]:
        raise MissionInputError("phases must be a nonempty array")
    phases = []
    for i, value in enumerate(root["phases"]):
        try:
            d = _fields(
                value,
                f"phases[{i}]",
                {"name", "true_airspeed_m_s", "section_chord_m", "atmosphere"},
                {"aircraft_lift", "section_target"},
            )
            phases.append(
                MissionPhase(
                    name=nonempty_text(d["name"], "phase.name"),
                    true_airspeed_m_s=number(
                        d["true_airspeed_m_s"], "true_airspeed_m_s"
                    ),
                    section_chord_m=number(d["section_chord_m"], "section_chord_m"),
                    atmosphere=_atmosphere(d["atmosphere"]),
                    aircraft_lift=_aircraft(d.get("aircraft_lift")),
                    section_target=_section(d.get("section_target")),
                )
            )
        except MissionInputError as exc:
            raise MissionInputError(f"phases[{i}]: {exc}") from exc
    return MissionInput(name, tuple(phases))


def _unique_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise MissionInputError(f"duplicate JSON key: {key!r}")
        result[key] = value
    return result


def _invalid_constant(value: str) -> None:
    raise MissionInputError(f"nonfinite JSON constant: {value}")


def read_mission(path: Path) -> MissionInput:
    """Read UTF-8 JSON, rejecting duplicate keys and nonstandard NaN/Infinity."""
    try:
        value = json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=_unique_keys,
            parse_constant=_invalid_constant,
        )
    except (OSError, UnicodeError, ValueError, RecursionError) as exc:
        raise MissionInputError(f"cannot read mission JSON: {exc}") from exc
    return mission_from_dict(value)
