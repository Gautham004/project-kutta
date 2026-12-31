"""Dry-air standard atmosphere, limited to 0–20 km geopotential altitude."""

from __future__ import annotations

import math

from kutta_core.mission.models import (
    AtmosphereInput,
    AtmosphereState,
    MissionInputError,
    SpecifiedAtmosphere,
    StandardAtmosphere,
    UnsupportedCondition,
)

# U.S. Standard Atmosphere 1976 (NASA TM X-74335), lower two layers.
# R = 8314.32 / 28.9644, using the report's gas constant and molecular weight.
G0_M_S2 = 9.80665
R_AIR_J_KG_K = 8314.32 / 28.9644
GAMMA_AIR = 1.4
T0_K = 288.15
P0_PA = 101325.0
LAPSE_K_M = -0.0065
H11_M = 11000.0
H20_M = 20000.0
SUTHERLAND_BETA = 1.458e-6
SUTHERLAND_K = 110.4
STANDARD_SOURCE = "U.S. Standard Atmosphere 1976, NASA TM X-74335"


def number(value: object, field: str, *, positive: bool = False) -> float:
    """Reject bools, strings, nonfinite values and unrepresentable numbers."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise MissionInputError(f"{field} must be a number")
    try:
        result = float(value)
    except OverflowError as exc:
        raise MissionInputError(f"{field} is outside the numeric range") from exc
    if not math.isfinite(result) or (positive and result <= 0):
        requirement = "finite and greater than zero" if positive else "finite"
        raise MissionInputError(f"{field} must be {requirement}")
    return result


def nonempty_text(value: object, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise MissionInputError(f"{field} must be a nonempty string")
    return value.strip()


def standard_atmosphere(geopotential_altitude_m: float) -> AtmosphereState:
    """Evaluate the first two layers of USSA 1976, without extrapolation."""
    h = number(geopotential_altitude_m, "geopotential_altitude_m")
    if not 0 <= h <= H20_M:
        raise UnsupportedCondition(
            "standard_1976 supports geopotential altitude from 0 to 20000 m; "
            "provide specified atmosphere properties for other conditions"
        )
    exponent = -G0_M_S2 / (R_AIR_J_KG_K * LAPSE_K_M)
    if h <= H11_M:
        t = T0_K + LAPSE_K_M * h
        p = P0_PA * (t / T0_K) ** exponent
    else:
        t = T0_K + LAPSE_K_M * H11_M
        p11 = P0_PA * (t / T0_K) ** exponent
        p = p11 * math.exp(-G0_M_S2 * (h - H11_M) / (R_AIR_J_KG_K * t))
    return AtmosphereState(
        model="standard_1976",
        source=STANDARD_SOURCE,
        density_kg_m3=p / (R_AIR_J_KG_K * t),
        dynamic_viscosity_pa_s=SUTHERLAND_BETA * t**1.5 / (t + SUTHERLAND_K),
        speed_of_sound_m_s=math.sqrt(GAMMA_AIR * R_AIR_J_KG_K * t),
        temperature_k=t,
        pressure_pa=p,
        geopotential_altitude_m=h,
    )


def resolve_atmosphere(atmosphere: AtmosphereInput) -> AtmosphereState:
    """Resolve a model or explicit fluid inputs without mixing sources."""
    if isinstance(atmosphere, StandardAtmosphere):
        return standard_atmosphere(atmosphere.geopotential_altitude_m)
    if isinstance(atmosphere, SpecifiedAtmosphere):
        return AtmosphereState(
            model="specified",
            source=nonempty_text(atmosphere.source, "atmosphere.source"),
            density_kg_m3=number(
                atmosphere.density_kg_m3, "density_kg_m3", positive=True
            ),
            dynamic_viscosity_pa_s=number(
                atmosphere.dynamic_viscosity_pa_s,
                "dynamic_viscosity_pa_s",
                positive=True,
            ),
            speed_of_sound_m_s=number(
                atmosphere.speed_of_sound_m_s, "speed_of_sound_m_s", positive=True
            ),
        )
    raise MissionInputError("unrecognized atmosphere input")
