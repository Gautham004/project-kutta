"""Phase 5 software checks. The fake solver below is arithmetic test data only."""

from __future__ import annotations

import json
import math
import os
from dataclasses import replace
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from kutta_core.aero.base import (
    AeroSolver,
    PreparedGeometry,
    RawPrediction,
    SolverAvailability,
)
from kutta_core.aero.neuralfoil_adapter import CAPABILITIES, NeuralFoilSolver
from kutta_core.airfoils.database import get_airfoil
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.naca import AnalyticalNacaProvider, generate_naca_dat
from kutta_core.cli import main
from kutta_core.mission.io import read_mission
from kutta_core.mission.models import (
    MissionInput,
    MissionPhase,
    SpecifiedCl,
    StandardAtmosphere,
)
from kutta_core.ranking import (
    Constraints,
    Preference,
    RankingInputError,
    RankingPolicy,
    rank_mission,
)
from kutta_core.ranking.candidates import from_dat, from_database, from_naca
from kutta_core.ranking.io import policy_from_dict, read_policy

ROOT = Path(__file__).resolve().parents[2]
MISSION_FILE = ROOT / "verification/fixtures/mission-example-v1.json"
POLICY_FILE = ROOT / "verification/fixtures/ranking-policy-example-v1.json"


class ArithmeticSolver(AeroSolver):
    """Not aerodynamic predictions: transparent, deterministic test values."""

    name = "Arithmetic test double (not aerodynamic)"
    adapter_version = "test"
    capabilities = CAPABILITIES

    def __init__(self, function=None, *, available=True):
        self.function = function or self.linear
        self.available = available
        self.calls = []

    @staticmethod
    def linear(geometry_id, point):
        return RawPrediction(point.alpha_deg / 10, 0.02, -0.05, 0.99)

    def availability(self):
        return SolverAvailability(self.available, "test", message="test unavailable")

    def prepare_geometry(self, geometry):
        return PreparedGeometry(geometry.geometry_id, {"synthetic": True})

    def predict(self, prepared, points):
        self.calls.append((prepared.payload, tuple(points)))
        return [self.function(prepared.payload, point) for point in points]


@pytest.fixture
def candidates():
    return [from_naca("0012"), from_naca("2412")]


@pytest.fixture
def mission():
    return MissionInput(
        "Arithmetic test only",
        (
            MissionPhase(
                "Cruise",
                20,
                0.3,
                StandardAtmosphere(0),
                section_target=SpecifiedCl(0.35),
            ),
            MissionPhase(
                "Loiter",
                15,
                0.3,
                StandardAtmosphere(0),
                section_target=SpecifiedCl(0.55),
            ),
        ),
    )


@pytest.fixture
def policy():
    return RankingPolicy(
        -4,
        8,
        1,
        {"Cruise": 3, "Loiter": 1},
        (Preference("cd", 1, 0.01, 0.03),),
    )


def test_two_phase_weighted_reference_and_true_target_refinement(
    mission, policy, candidates
):
    a, b = candidates

    def values(identity, point):
        cruise = point.reynolds > 360000
        cd = 0.01 if (identity == a.geometry.geometry_id) == cruise else 0.03
        return RawPrediction(point.alpha_deg / 10, cd, 0, 0.99)

    solver = ArithmeticSolver(values)
    result = rank_mission(mission, candidates, policy, solver)
    assert result["status"] == "SUCCESS"
    assert result["normalized_phase_weights"] == {"Cruise": 0.75, "Loiter": 0.25}
    assert [r["score"] for r in result["candidates"]] == [75, 25]
    assert [r["rank"] for r in result["candidates"]] == [1, 2]
    assert result["candidates"][0]["geometry"]["geometry_id"] == a.geometry.geometry_id
    for row in result["candidates"]:
        assert row["target_coverage"] == row["constraint_coverage"] == 1
        for phase, alpha in zip(row["phases"], [3.5, 5.5], strict=True):
            assert phase["prediction"]["conditions"]["alpha_deg"] == pytest.approx(
                alpha
            )
            assert phase["cl_error"] == pytest.approx(0)
            assert phase["evidence"]["refinement_calls"] == 1
            assert phase["prediction"]["data_classification"] == "predicted"
            assert phase["score"] == pytest.approx(
                sum(x["contribution"] for x in phase["preferences"])
            )
    assert json.dumps(result, allow_nan=False)
    inverse = replace(policy, phase_weights={"Cruise": 1, "Loiter": 3})
    reverse = rank_mission(mission, candidates, inverse, ArithmeticSolver(values))
    assert reverse["candidates"][0]["geometry"]["geometry_id"] == b.geometry.geometry_id


def test_fixed_bounds_weights_and_tie_break_are_candidate_order_independent(
    mission, policy, candidates
):
    preferences = (
        Preference("cd", 2, 0.01, 0.03),
        Preference("abs_cm", 1, 0, 0.1),
    )
    p = replace(policy, preferences=preferences)
    x = rank_mission(mission, candidates, p, ArithmeticSolver())
    y = rank_mission(mission, list(reversed(candidates)), p, ArithmeticSolver())
    assert x == y
    assert [r["score"] for r in x["candidates"]] == [50, 50]
    assert [r["geometry"]["geometry_id"] for r in x["candidates"]] == sorted(
        c.geometry.geometry_id for c in candidates
    )
    # Fixed anchors do not change when other candidates are added or removed.
    single = rank_mission(mission, candidates[:1], p, ArithmeticSolver())
    assert single["candidates"][0]["score"] == 50
    assert x["normalized_metric_weights"] == {"abs_cm": 1 / 3, "cd": 2 / 3}


@pytest.mark.parametrize(
    "value,expected", [(0, 1), (0.01, 1), (0.02, 0.5), (0.03, 0), (0.04, 0)]
)
def test_utility_clamped(value, expected):
    assert Preference("cd", 1, 0.01, 0.03).utility(value) == pytest.approx(expected)
    assert Preference("thickness_ratio", 1, 0.03, 0.01).utility(value) == pytest.approx(
        1 - expected
    )


def test_thickness_constraint_precedes_solver(mission, policy, candidates):
    solver = ArithmeticSolver()
    result = rank_mission(
        mission,
        candidates,
        replace(policy, constraints=Constraints(min_thickness_ratio=0.15)),
        solver,
    )
    assert result["status"] == "NO_ELIGIBLE_CANDIDATES"
    assert not solver.calls
    assert all(
        r["score"] is None and r["rank"] is None and not r["phases"]
        for r in result["candidates"]
    )
    assert all("thickness" in r["reasons"][0] for r in result["candidates"])


@pytest.mark.parametrize(
    "constraints",
    [
        Constraints(max_cd=0.019),
        Constraints(max_abs_cm=0.04),
        Constraints(max_abs_alpha_deg=4),
    ],
)
def test_aerodynamic_hard_constraints(mission, policy, candidates, constraints):
    result = rank_mission(
        mission,
        candidates,
        replace(policy, constraints=constraints),
        ArithmeticSolver(),
    )
    assert result["eligible_count"] == 0
    for row in result["candidates"]:
        assert row["target_coverage"] == 1
        assert row["constraint_coverage"] < 1
        assert row["score"] is None
        assert any(p["constraints_failed"] for p in row["phases"])


def test_missing_coverage_is_not_reweighted(mission, policy, candidates):
    def values(identity, point):
        if point.reynolds < 360000:
            return RawPrediction(None, None, None, None)
        return ArithmeticSolver.linear(identity, point)

    result = rank_mission(mission, candidates, policy, ArithmeticSolver(values))
    assert result["status"] == "NO_ELIGIBLE_CANDIDATES"
    for row in result["candidates"]:
        assert row["target_coverage"] == row["constraint_coverage"] == 0.5
        assert row["score"] is None and row["rank"] is None
        assert row["phases"][0]["status"] == "TARGET_MET"
        assert row["phases"][1]["status"] == "MISSING_COVERAGE"


@pytest.mark.parametrize("mode", ["gap", "stall", "flat", "low_confidence"])
def test_do_not_cross_gap_or_nonrising_branch(mission, policy, candidates, mode):
    def values(identity, point):
        a = point.alpha_deg
        if a == 2:
            if mode == "gap":
                return RawPrediction(None, None, None, None)
            if mode == "low_confidence":
                return RawPrediction(0.2, 0.02, 0, 0.8)
            return RawPrediction(0.0 if mode == "stall" else 0.1, 0.02, 0, 0.99)
        return ArithmeticSolver.linear(identity, point)

    result = rank_mission(mission, candidates, policy, ArithmeticSolver(values))
    assert result["eligible_count"] == 0
    for row in result["candidates"]:
        for phase in row["phases"]:
            assert phase["prediction"] is None
            assert phase["evidence"]["stopped_at"]["alpha_deg"] == 2


def test_refinement_failure_never_interpolates_coefficients(
    mission, policy, candidates
):
    def values(identity, point):
        if point.alpha_deg != round(point.alpha_deg):
            return RawPrediction(None, None, None, None)
        return ArithmeticSolver.linear(identity, point)

    result = rank_mission(mission, candidates, policy, ArithmeticSolver(values))
    assert result["eligible_count"] == 0
    assert all(
        p["evidence"]["bracket"] and p["evidence"]["refinement_calls"] == 1
        for r in result["candidates"]
        for p in r["phases"]
    )


@pytest.mark.parametrize("target", [-1, 1.5])
def test_no_extrapolation(mission, policy, candidates, target):
    m = replace(
        mission,
        phases=tuple(
            replace(p, section_target=SpecifiedCl(target)) for p in mission.phases
        ),
    )
    result = rank_mission(m, candidates, policy, ArithmeticSolver())
    assert result["eligible_count"] == 0
    assert all(
        p["prediction"] is None for r in result["candidates"] for p in r["phases"]
    )


def test_signed_zero_target_valid_with_drag_metric(mission, policy, candidates):
    m = replace(
        mission,
        phases=tuple(replace(p, section_target=SpecifiedCl(0)) for p in mission.phases),
    )
    result = rank_mission(m, candidates, policy, ArithmeticSolver())
    assert result["eligible_count"] == 2
    assert all(
        p["prediction"]["conditions"]["alpha_deg"] == 0
        for r in result["candidates"]
        for p in r["phases"]
    )
    p = replace(policy, preferences=(Preference("cl_over_cd", 1, 80, 20),))
    assert (
        rank_mission(m, candidates, p, ArithmeticSolver())["status"]
        == "INVALID_MISSION"
    )


def test_low_confidence_explicit_opt_in_and_minimum(mission, policy, candidates):
    def values(identity, point):
        return replace(ArithmeticSolver.linear(identity, point), confidence=0.8)

    assert (
        rank_mission(mission, candidates, policy, ArithmeticSolver(values))[
            "eligible_count"
        ]
        == 0
    )
    p = replace(policy, allow_low_confidence=True)
    result = rank_mission(mission, candidates, p, ArithmeticSolver(values))
    assert result["eligible_count"] == 2
    assert all(
        q["prediction"]["status"] == "LOW_CONFIDENCE"
        for r in result["candidates"]
        for q in r["phases"]
    )
    p = replace(p, constraints=Constraints(min_confidence=0.85))
    assert (
        rank_mission(mission, candidates, p, ArithmeticSolver(values))["eligible_count"]
        == 0
    )


@pytest.mark.parametrize(
    "problem", ["missing_target", "mach", "reynolds", "alpha", "altitude", "ncrit"]
)
def test_invalid_mission_no_solver_calls(mission, policy, candidates, problem):
    first = mission.phases[0]
    if problem == "missing_target":
        first = replace(first, section_target=None)
    elif problem == "mach":
        first = replace(first, true_airspeed_m_s=120)
    elif problem == "reynolds":
        first = replace(first, section_chord_m=0.001)
    elif problem == "altitude":
        first = replace(first, atmosphere=StandardAtmosphere(25000))
    elif problem == "alpha":
        policy = replace(policy, alpha_max_deg=21)
    else:
        policy = replace(policy, n_crit=20)
    m = replace(mission, phases=(first, mission.phases[1]))
    solver = ArithmeticSolver()
    result = rank_mission(m, candidates, policy, solver)
    assert result["status"] == "INVALID_MISSION"
    assert result["mission_issues"] and not solver.calls
    assert result["candidates"] == []


def test_unavailable_solver_and_invalid_geometry_are_reported(
    mission, policy, candidates
):
    invalid = replace(
        candidates[0],
        geometry=replace(candidates[0].geometry, contour_status="legacy_unverified"),
    )
    solver = ArithmeticSolver(available=False)
    result = rank_mission(mission, [invalid, candidates[1]], policy, solver)
    by_id = {r["geometry"]["geometry_id"]: r for r in result["candidates"]}
    assert result["eligible_count"] == 0
    assert "INVALID_GEOMETRY" in by_id[invalid.geometry.geometry_id]["reasons"][0]
    assert (
        "SOLVER_UNAVAILABLE" in by_id[candidates[1].geometry.geometry_id]["reasons"][0]
    )
    assert not solver.calls


def test_phase_names_and_candidate_duplicates_rejected(mission, policy, candidates):
    with pytest.raises(RankingInputError, match="exactly match"):
        rank_mission(
            mission,
            candidates,
            replace(policy, phase_weights={"Cruise": 1}),
            ArithmeticSolver(),
        )
    with pytest.raises(RankingInputError, match="duplicate"):
        rank_mission(mission, candidates + candidates, policy, ArithmeticSolver())


@pytest.mark.parametrize(
    "overrides",
    [
        {"ranking_policy_schema_version": True},
        {"unknown": 2},
        {"alpha_step_deg": 0},
        {"alpha_step_deg": 0.0001},
        {"alpha_step_deg": 0.3},
        {"cl_tolerance": math.nan},
        {"allow_low_confidence": 1},
        {"phase_weights": {"Cruise": 0}},
        {"preferences": []},
        {"preferences": [{"metric": [], "weight": 1, "good": 0, "bad": 1}]},
        {"preferences": [{"metric": "cd", "weight": True, "good": 0, "bad": 1}]},
        {"preferences": [{"metric": "cd", "weight": 1, "good": 1, "bad": 0}]},
        {"preferences": [{"metric": "cd", "weight": 1, "good": 0, "bad": 0}]},
        {"constraints": {"min_thickness_ratio": 0.2, "max_thickness_ratio": 0.1}},
        {"constraints": {"min_confidence": 1.1}},
        {"constraints": {"max_cd": -1}},
    ],
)
def test_policy_rejects_invalid_inputs(overrides):
    fixture = json.loads(POLICY_FILE.read_text())
    with pytest.raises(RankingInputError):
        policy_from_dict({**fixture, **overrides})


def test_duplicate_metric_and_double_counting(policy):
    with pytest.raises(RankingInputError, match="duplicate"):
        replace(policy, preferences=policy.preferences * 2).validate()
    with pytest.raises(RankingInputError, match="choose cd or"):
        replace(
            policy,
            preferences=(*policy.preferences, Preference("cl_over_cd", 1, 100, 20)),
        ).validate()


def test_schema_fixture_and_strict_json(tmp_path):
    schema = json.loads((ROOT / "schemas/ranking-policy-v1.schema.json").read_text())
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema).validate(json.loads(POLICY_FILE.read_text()))
    assert read_policy(POLICY_FILE).phase_weights["Cruise"] == 5
    p = tmp_path / "policy.json"
    for bad in ['{"x":1,"x":2}', '{"x": NaN}', '{"x": Infinity}']:
        p.write_text(bad)
        with pytest.raises(RankingInputError):
            read_policy(p)


def test_local_candidate_sources(tmp_path):
    dat = tmp_path / "0012.dat"
    dat.write_text(generate_naca_dat("0012"))
    local = from_dat(dat)
    naca = from_naca("0012")
    assert local.geometry.geometry_id == naca.geometry.geometry_id
    assert local.thickness_ratio == naca.thickness_ratio
    assert local.geometry.sources[0]["provider_id"] == "local-dat"
    db = tmp_path / "airfoils.sqlite3"
    import_provider(db, AnalyticalNacaProvider("0012"))
    record = get_airfoil(db, 1)
    actual = from_database(db, 1)
    assert actual.geometry.geometry_id == record["geometry_id"]
    assert actual.thickness_ratio == record["max_thickness"]
    with pytest.raises(RankingInputError, match="not found"):
        from_database(db, 100)
    with pytest.raises(RankingInputError, match="not found"):
        from_database(tmp_path / "missing.db", 1)


def test_cli_errors_are_strict_json(capsys):
    assert main(["rank", "evaluate", str(MISSION_FILE), str(POLICY_FILE)]) == 2
    assert json.loads(capsys.readouterr().out)["status"] == "INVALID_INPUT"
    assert (
        main(
            [
                "rank",
                "evaluate",
                str(MISSION_FILE),
                str(POLICY_FILE),
                "--naca",
                "0012",
                "0012",
            ]
        )
        == 2
    )
    assert "duplicate" in json.loads(capsys.readouterr().out)["failure_reason"]


def test_real_neuralfoil_mission_roundtrip():
    solver = NeuralFoilSolver()
    availability = solver.availability()
    if not availability.available:
        if os.getenv("KUTTA_REQUIRE_NEURALFOIL") == "1":
            pytest.fail(availability.message)
        pytest.skip(availability.message)
    candidates = [from_naca(n) for n in ("0012", "2412", "4412", "0021")]
    mission, policy = read_mission(MISSION_FILE), read_policy(POLICY_FILE)
    result = rank_mission(mission, candidates, policy, solver)
    assert result["status"] == "SUCCESS"
    assert result["eligible_count"] == 3
    assert result["candidates"][-1]["geometry"]["name"] == "NACA 0021"
    assert result["candidates"][-1]["score"] is None
    for row in result["candidates"][:3]:
        for phase in row["phases"]:
            assert abs(phase["cl_error"]) <= policy.cl_tolerance
            assert phase["prediction"]["solver"]["name"] == "NeuralFoil"
            assert phase["prediction"]["outputs"]["cd"] > 0
    assert result == rank_mission(mission, list(reversed(candidates)), policy, solver)
    json.dumps(result, allow_nan=False)


def test_output_schema_for_success_rejection_and_invalid_input(
    mission, policy, candidates
):
    schema = json.loads((ROOT / "schemas/ranking-result-v1.schema.json").read_text())
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    for constraints in (Constraints(), Constraints(min_thickness_ratio=0.2)):
        result = rank_mission(
            mission,
            candidates,
            replace(policy, constraints=constraints),
            ArithmeticSolver(),
        )
        validator.validate(json.loads(json.dumps(result, allow_nan=False)))
    result = rank_mission(
        mission, candidates, replace(policy, n_crit=20), ArithmeticSolver()
    )
    validator.validate(json.loads(json.dumps(result, allow_nan=False)))
    validator.validate(
        {
            "ranking_result_schema_version": 1,
            "status": "INVALID_INPUT",
            "failure_reason": "test",
        }
    )


def test_first_point_target_requires_adjacent_rising_sample(
    mission, policy, candidates
):
    m = replace(
        mission,
        phases=tuple(
            replace(p, section_target=SpecifiedCl(-0.4)) for p in mission.phases
        ),
    )
    assert (
        rank_mission(m, candidates, policy, ArithmeticSolver())["eligible_count"] == 2
    )

    def flat(identity, point):
        return RawPrediction(-0.4, 0.02, 0, 0.99)

    assert (
        rank_mission(m, candidates, policy, ArithmeticSolver(flat))["eligible_count"]
        == 0
    )
