"""Deterministic mission conditions, independent of solver packages and the UI."""

from __future__ import annotations

from kutta_core.aero.neuralfoil_adapter import CAPABILITIES
from kutta_core.mission.atmosphere import (
    G0_M_S2,
    nonempty_text,
    number,
    resolve_atmosphere,
)
from kutta_core.mission.models import (
    AircraftClApproximation,
    AircraftLiftInput,
    AircraftLiftResult,
    FlightConditions,
    MassLoadFactor,
    MissionInput,
    MissionInputError,
    MissionPhase,
    MissionResult,
    MissionStatus,
    MissionWarning,
    PhaseResult,
    PhaseStatus,
    SectionTargetInput,
    SectionTargetResult,
    SolverScreen,
    SpecifiedCl,
    SpecifiedLift,
    SpecifiedLineLoad,
    UnsupportedCondition,
)


def _aircraft_lift(
    request: AircraftLiftInput | None, dynamic_pressure_pa: float
) -> AircraftLiftResult | None:
    if request is None:
        return None
    mass = load_factor = None
    if isinstance(request, MassLoadFactor):
        mass = number(request.mass_kg, "mass_kg", positive=True)
        load_factor = number(request.load_factor, "load_factor")
        lift = number(mass * G0_M_S2 * load_factor, "aircraft lift")
        method = "mass_load_factor"
    elif isinstance(request, SpecifiedLift):
        lift = number(request.lift_n, "lift_n")
        method = "specified_force"
    else:
        raise MissionInputError("unrecognized aircraft lift method")
    area = number(request.reference_area_m2, "reference_area_m2", positive=True)
    denominator = number(dynamic_pressure_pa * area, "q*S", positive=True)
    cl = number(lift / denominator, "aircraft CL")
    return AircraftLiftResult(method, lift, area, cl, mass, load_factor)


def _section_target(
    request: SectionTargetInput | None,
    flight: FlightConditions,
    aircraft: AircraftLiftResult | None,
) -> SectionTargetResult | None:
    if request is None:
        return None
    denominator = number(
        flight.dynamic_pressure_pa * flight.section_chord_m, "q*c", positive=True
    )
    if isinstance(request, SpecifiedCl):
        cl = number(request.cl, "section cl")
        line_load = number(cl * denominator, "section lift per span")
        method = "specified_cl"
    elif isinstance(request, SpecifiedLineLoad):
        line_load = number(request.lift_per_span_n_m, "lift_per_span_n_m")
        cl = number(line_load / denominator, "section cl")
        method = "specified_line_load"
    elif isinstance(request, AircraftClApproximation):
        if aircraft is None:
            raise MissionInputError("aircraft_cl_approximation requires aircraft_lift")
        cl = aircraft.aircraft_cl
        line_load = number(cl * denominator, "section lift per span")
        method = "aircraft_cl_approximation"
    else:
        raise MissionInputError("unrecognized section target method")
    return SectionTargetResult(
        method, cl, line_load, isinstance(request, AircraftClApproximation)
    )


def _screen_neuralfoil(flight: FlightConditions) -> SolverScreen:
    # Reuse Phase 3's actual limits, not a second independently maintained range.
    reasons = []
    for name in ("reynolds", "mach"):
        value = getattr(flight, name)
        limit = CAPABILITIES.limits[name]
        if not limit.minimum <= value <= limit.maximum:
            reasons.append(
                f"{name}={value:g} is outside [{limit.minimum:g}, {limit.maximum:g}]"
            )
    return SolverScreen("NeuralFoil", not reasons, tuple(reasons))


def calculate_phase(phase: MissionPhase) -> PhaseResult:
    """Evaluate one phase; unsupported/invalid cases never return outputs."""
    name = phase.name if isinstance(phase.name, str) else repr(phase.name)
    try:
        name = nonempty_text(phase.name, "phase.name")
        speed = number(phase.true_airspeed_m_s, "true_airspeed_m_s", positive=True)
        chord = number(phase.section_chord_m, "section_chord_m", positive=True)
        atmosphere = resolve_atmosphere(phase.atmosphere)
        density = atmosphere.density_kg_m3
        q = number(0.5 * density * speed * speed, "dynamic pressure", positive=True)
        reynolds = number(
            density * speed * chord / atmosphere.dynamic_viscosity_pa_s,
            "Reynolds number",
            positive=True,
        )
        mach = number(speed / atmosphere.speed_of_sound_m_s, "Mach", positive=True)
        flight = FlightConditions(speed, chord, q, reynolds, mach)
        aircraft = _aircraft_lift(phase.aircraft_lift, q)
        section = _section_target(phase.section_target, flight, aircraft)
        screen = _screen_neuralfoil(flight)
    except UnsupportedCondition as exc:
        return PhaseResult(name, PhaseStatus.UNSUPPORTED_CONDITION, str(exc))
    except (MissionInputError, OverflowError, ZeroDivisionError) as exc:
        return PhaseResult(name, PhaseStatus.INVALID_INPUT, str(exc))

    warnings = []
    if section is None:
        warnings.append(
            MissionWarning(
                "section_target_missing",
                "No local section cl target was supplied or derived. Aircraft CL "
                "is not substituted automatically.",
            )
        )
    elif section.is_approximation:
        warnings.append(
            MissionWarning(
                "aircraft_cl_approximation",
                "User-selected uniform-load approximation, not a spanwise solution. "
                "Twist, planform, downwash and other aircraft forces can change "
                "local section cl substantially.",
            )
        )
    if not screen.within_reynolds_mach_limits:
        warnings.append(
            MissionWarning(
                "neuralfoil_outside_limits",
                "Flight conditions calculated, but NeuralFoil cannot analyze "
                "this Reynolds/Mach combination within Kutta's limits.",
            )
        )
    return PhaseResult(
        name=name,
        status=PhaseStatus.SUCCESS,
        atmosphere=atmosphere,
        flight=flight,
        aircraft_lift=aircraft,
        section_target=section,
        solver_screen=screen,
        warnings=tuple(warnings),
    )


def calculate_mission(mission: MissionInput) -> MissionResult:
    """Preserve phase order and failures; no solver, ranking, or persistence."""
    name = nonempty_text(mission.name, "mission.name")
    if not mission.phases:
        raise MissionInputError("mission needs at least one phase")
    names = set()
    for phase in mission.phases:
        phase_name = nonempty_text(phase.name, "phase.name").casefold()
        if phase_name in names:
            raise MissionInputError(f"duplicate mission phase name: {phase.name!r}")
        names.add(phase_name)
    phases = tuple(calculate_phase(phase) for phase in mission.phases)
    count = sum(phase.status == PhaseStatus.SUCCESS for phase in phases)
    status = (
        MissionStatus.SUCCESS
        if count == len(phases)
        else MissionStatus.PARTIAL
        if count
        else MissionStatus.NO_VALID_PHASES
    )
    return MissionResult(name, status, phases)
