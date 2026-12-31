"""Analytical, contract, domain and CLI verification for Phase 4."""

import copy
import json
import math
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

import jsonschema
import pytest

from kutta_core.mission import (
    AircraftClApproximation,
    MassLoadFactor,
    MissionInput,
    MissionPhase,
    SpecifiedAtmosphere,
    SpecifiedCl,
    SpecifiedLift,
    SpecifiedLineLoad,
    StandardAtmosphere,
    calculate_mission,
    calculate_phase,
    standard_atmosphere,
)
from kutta_core.mission.io import mission_from_dict, read_mission
from kutta_core.mission.models import MissionInputError, UnsupportedCondition

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "verification/fixtures/mission-example-v1.json"
REFERENCE = ROOT / "verification/reference_cases/mission-atmosphere-v1.json"
SCHEMA = ROOT / "schemas/mission-v1.schema.json"


@pytest.fixture
def phase():
    return MissionPhase(
        "Cruise", 30, 0.5, SpecifiedAtmosphere(1.2, 1.8e-5, 340, "hand case")
    )


def test_standard_atmosphere_reference():
    reference = json.loads(REFERENCE.read_text())
    for case in reference["cases"]:
        h = case["geopotential_altitude_m"]
        actual = standard_atmosphere(h)
        for name, expected in case.items():
            assert getattr(actual, name) == pytest.approx(
                expected, rel=reference["relative_tolerance"], abs=1e-12
            ), (h, name)


def test_standard_atmosphere_continuity_and_monotonicity():
    states = [
        standard_atmosphere(h) for h in (0, 5000, 10999.99, 11000, 11000.01, 20000)
    ]
    assert all(
        a.pressure_pa > b.pressure_pa
        for a, b in zip(states[:-1], states[1:], strict=True)
    )
    assert all(
        a.density_kg_m3 > b.density_kg_m3
        for a, b in zip(states[:-1], states[1:], strict=True)
    )
    assert states[2].pressure_pa == pytest.approx(states[4].pressure_pa, rel=1e-5)
    assert states[3].temperature_k == pytest.approx(states[5].temperature_k)
    assert states[0].speed_of_sound_m_s > states[1].speed_of_sound_m_s
    assert states[0].dynamic_viscosity_pa_s > states[1].dynamic_viscosity_pa_s


@pytest.mark.parametrize("h", [-0.001, 20000.001, 100000])
def test_unsupported_altitude(h):
    with pytest.raises(UnsupportedCondition):
        standard_atmosphere(h)


@pytest.mark.parametrize("h", [None, True, "100", math.nan, math.inf, 10**400])
def test_invalid_altitude(h):
    with pytest.raises(MissionInputError):
        standard_atmosphere(h)


def test_dimensional_hand_case(phase):
    result = calculate_phase(phase)
    assert result.status == "SUCCESS"
    assert result.flight.dynamic_pressure_pa == pytest.approx(540)
    assert result.flight.reynolds == pytest.approx(1e6)
    assert result.flight.mach == pytest.approx(30 / 340)
    assert result.atmosphere.source == "hand case"
    assert result.atmosphere.pressure_pa is None
    assert result.aircraft_lift is None
    assert result.section_target is None
    assert result.solver_screen.within_reynolds_mach_limits
    assert result.warnings[0].code == "section_target_missing"


def test_mass_load_factor_and_section_target_are_independent(phase):
    phase = replace(
        phase,
        aircraft_lift=MassLoadFactor(12, 1.5, 1.5),
        section_target=SpecifiedLineLoad(135),
    )
    result = calculate_phase(phase)
    assert result.aircraft_lift.lift_n == pytest.approx(176.5197)
    assert result.aircraft_lift.aircraft_cl == pytest.approx(176.5197 / 810)
    assert result.aircraft_lift.mass_kg == 12
    assert result.aircraft_lift.load_factor == 1.5
    assert result.section_target.section_cl == pytest.approx(0.5)
    assert result.section_target.section_cl != result.aircraft_lift.aircraft_cl
    assert not result.section_target.is_approximation
    assert result.warnings == ()


@pytest.mark.parametrize("cl", [-0.5, 0, 0.75])
def test_specified_section_target_signed(phase, cl):
    result = calculate_phase(replace(phase, section_target=SpecifiedCl(cl)))
    assert result.section_target.section_cl == cl
    assert result.section_target.lift_per_span_n_m == pytest.approx(cl * 270)


def test_no_implicit_aircraft_cl_substitution(phase):
    result = calculate_phase(replace(phase, aircraft_lift=SpecifiedLift(400, 2)))
    assert result.aircraft_lift.aircraft_cl == pytest.approx(400 / 1080)
    assert result.section_target is None
    assert result.warnings[0].code == "section_target_missing"


def test_explicit_approximation_warns(phase):
    result = calculate_phase(
        replace(
            phase,
            aircraft_lift=SpecifiedLift(400, 2),
            section_target=AircraftClApproximation(),
        )
    )
    assert result.section_target.section_cl == result.aircraft_lift.aircraft_cl
    assert result.section_target.is_approximation
    assert result.warnings[0].code == "aircraft_cl_approximation"


def test_approximation_requires_aircraft_lift(phase):
    result = calculate_phase(replace(phase, section_target=AircraftClApproximation()))
    assert result.status == "INVALID_INPUT"
    assert result.section_target is None
    assert result.flight is None


@pytest.mark.parametrize(
    "kwargs",
    [
        {"true_airspeed_m_s": 0},
        {"true_airspeed_m_s": -1},
        {"true_airspeed_m_s": math.inf},
        {"true_airspeed_m_s": 1e308},
        {"true_airspeed_m_s": 1e-300},
        {"section_chord_m": 0},
        {"section_chord_m": True},
        {"section_chord_m": "0.3"},
        {"section_chord_m": 10**400},
        {"atmosphere": SpecifiedAtmosphere(0, 1e-5, 340, "case")},
        {"atmosphere": SpecifiedAtmosphere(1, -1, 340, "case")},
        {"atmosphere": SpecifiedAtmosphere(1, 1e-5, 0, "case")},
        {"atmosphere": SpecifiedAtmosphere(1, 1e-5, 340, " ")},
        {"aircraft_lift": MassLoadFactor(0, 1, 1)},
        {"aircraft_lift": MassLoadFactor(1, 0, 1)},
        {"aircraft_lift": MassLoadFactor(1, 1, math.nan)},
        {"aircraft_lift": SpecifiedLift(100, 0)},
        {"section_target": SpecifiedCl(math.inf)},
        {"section_target": SpecifiedLineLoad(math.nan)},
    ],
)
def test_invalid_phase_never_returns_outputs(phase, kwargs):
    result = calculate_phase(replace(phase, **kwargs))
    assert result.status == "INVALID_INPUT"
    assert result.failure_reason
    assert result.atmosphere is result.flight is None
    assert result.aircraft_lift is result.section_target is result.solver_screen is None
    json.dumps(result.to_dict(), allow_nan=False)


@pytest.mark.parametrize(
    "speed,chord,allowed",
    [(102, 1, True), (103, 1, False), (30, 0.001, False), (30, 1e4, False)],
)
def test_solver_screen_separate_from_calculation_status(phase, speed, chord, allowed):
    result = calculate_phase(
        replace(phase, true_airspeed_m_s=speed, section_chord_m=chord)
    )
    assert result.status == "SUCCESS"
    assert result.solver_screen.within_reynolds_mach_limits is allowed
    assert bool(result.solver_screen.reasons) is not allowed
    if not allowed:
        assert "neuralfoil_outside_limits" in [w.code for w in result.warnings]


def test_mission_preserves_phase_order_and_failure(phase):
    mission = MissionInput(
        "two conditions",
        (phase, replace(phase, name="High", atmosphere=StandardAtmosphere(30000))),
    )
    result = calculate_mission(mission)
    assert result.status == "PARTIAL"
    assert [p.name for p in result.phases] == ["Cruise", "High"]
    assert [p.status for p in result.phases] == ["SUCCESS", "UNSUPPORTED_CONDITION"]
    assert result.phases[1].flight is None
    assert (
        calculate_mission(MissionInput("one", (mission.phases[1],))).status
        == "NO_VALID_PHASES"
    )
    assert result.to_dict() == calculate_mission(mission).to_dict()
    json.dumps(result.to_dict(), allow_nan=False)


def test_empty_or_duplicate_mission(phase):
    with pytest.raises(MissionInputError, match="at least one"):
        calculate_mission(MissionInput("empty", ()))
    with pytest.raises(MissionInputError, match="duplicate"):
        calculate_mission(
            MissionInput("duplicate", (phase, replace(phase, name=" cruise ")))
        )


def test_example_contract_and_calculation():
    schema = json.loads(SCHEMA.read_text())
    jsonschema.Draft202012Validator.check_schema(schema)
    example = json.loads(EXAMPLE.read_text())
    jsonschema.validate(example, schema)
    result = calculate_mission(read_mission(EXAMPLE))
    assert result.status == "SUCCESS"
    assert len(result.phases) == 3
    assert result.phases[0].section_target.section_cl == 0.65
    assert result.phases[1].section_target.is_approximation
    assert result.phases[2].aircraft_lift is None
    assert result.phases[2].section_target.lift_per_span_n_m == 36
    assert result.to_dict()["result_schema_version"] == 1


@pytest.mark.parametrize(
    "change", ["version", "unknown", "typo", "bool", "source", "mixed"]
)
def test_schema_and_parser_reject_structural_errors(change):
    data = copy.deepcopy(json.loads(EXAMPLE.read_text()))
    if change == "version":
        data["mission_schema_version"] = 2
    elif change == "unknown":
        data["units"] = "imperial"
    elif change == "typo":
        data["phases"][0]["true_airspeed_knots"] = 30
    elif change == "bool":
        data["phases"][0]["section_chord_m"] = True
    elif change == "source":
        data["phases"][0]["atmosphere"] = {
            "model": "specified",
            "density_kg_m3": 1,
            "dynamic_viscosity_pa_s": 1e-5,
            "speed_of_sound_m_s": 340,
        }
    else:
        data["phases"][0]["section_target"]["lift_per_span_n_m"] = 10
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(data, json.loads(SCHEMA.read_text()))
    with pytest.raises(MissionInputError):
        mission_from_dict(data)


@pytest.mark.parametrize(
    "payload", ['{"name": "a", "name": "b"}', '{"x": NaN}', '{"x": Infinity}', "{"]
)
def test_read_invalid_json(tmp_path, payload):
    file = tmp_path / "invalid.json"
    file.write_text(payload)
    with pytest.raises(MissionInputError):
        read_mission(file)


def test_cli_json_and_errors(tmp_path):
    def cli(*args):
        return subprocess.run(
            [sys.executable, "-m", "kutta_core", "mission", *args],
            capture_output=True,
            text=True,
        )

    good = cli("calculate", str(EXAMPLE))
    assert good.returncode == 0
    assert json.loads(good.stdout)["status"] == "SUCCESS"
    bad = cli("atmosphere", "--altitude-m", "30000")
    assert bad.returncode == 2
    assert json.loads(bad.stdout)["status"] == "UNSUPPORTED_CONDITION"
    missing = cli("calculate", str(tmp_path / "does-not-exist.json"))
    assert missing.returncode == 2
    assert json.loads(missing.stdout)["status"] == "INVALID_INPUT"
    data = json.loads(EXAMPLE.read_text())
    data["phases"][1]["true_airspeed_m_s"] = 0
    partial_file = tmp_path / "partial.json"
    partial_file.write_text(json.dumps(data))
    partial = cli("calculate", str(partial_file))
    assert partial.returncode == 2
    assert json.loads(partial.stdout)["status"] == "PARTIAL"
