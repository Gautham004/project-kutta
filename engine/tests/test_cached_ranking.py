"""Cached ranking contract; arithmetic test doubles are not aerodynamic data."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from kutta_core.aero import AeroSolver, OperatingPoint, alpha_grid
from kutta_core.aero.base import PreparedGeometry, RawPrediction, SolverAvailability
from kutta_core.aero.neuralfoil_adapter import CAPABILITIES
from kutta_core.cli import main
from kutta_core.datasets import PolarDataset, PolarGrid, build_dataset
from kutta_core.mission.io import read_mission
from kutta_core.ranking.cached import _CachedPolarSolver, rank_cached_mission
from kutta_core.ranking.candidates import from_naca
from kutta_core.ranking.engine import rank_mission
from kutta_core.ranking.io import read_policy
from kutta_core.ranking.models import RankingInputError

ROOT = Path(__file__).resolve().parents[2]
MISSION = ROOT / "verification/fixtures/mission-example-v1.json"
POLICY = ROOT / "verification/fixtures/ranking-policy-example-v1.json"
SCHEMA = ROOT / "schemas/ranking-result-v1.schema.json"
GRID = PolarGrid(alpha_grid(-4, 12, 1), (1e5, 1e6), (0, 0.2))


class LinearTestSolver(AeroSolver):
    name = "Arithmetic only"
    model = "test"
    adapter_version = "1"
    capabilities = CAPABILITIES

    def __init__(self, bad_alpha=None):
        self.bad_alpha = bad_alpha

    def availability(self):
        return SolverAvailability(True, "test-version")

    def prepare_geometry(self, geometry):
        return PreparedGeometry(geometry.geometry_id, {"arithmetic": True})

    def predict(self, prepared, points):
        return [
            RawPrediction(
                p.alpha_deg / 10 + 0.1,
                0.015 + 0.0005 * p.alpha_deg,
                -0.04,
                0.1 if p.alpha_deg == self.bad_alpha else 0.99,
                0.8,
                0.7,
            )
            for p in points
        ]


@pytest.fixture
def inputs(tmp_path):
    candidates = [from_naca("0012"), from_naca("2412")]
    path = tmp_path / "dataset.sqlite3"
    build_dataset(path, [c.geometry for c in candidates], GRID, LinearTestSolver())
    return path, read_mission(MISSION), read_policy(POLICY), candidates


def test_cached_rank_matches_linear_reference_and_records_provenance(inputs):
    path, mission, policy, candidates = inputs
    expected = rank_mission(mission, candidates, policy, LinearTestSolver())
    with PolarDataset(path) as dataset:
        actual = rank_cached_mission(mission, candidates, policy, dataset)
        assert actual["cached_dataset"]["dataset_id"] == dataset.manifest["dataset_id"]
        assert actual["cached_dataset"]["source_solver"] == dataset.manifest["solver"]
        assert actual["cached_dataset"]["mode"] == "EXPERIMENTAL"
        assert actual == rank_cached_mission(
            mission, list(reversed(candidates)), policy, dataset
        )
    assert expected["status"] == actual["status"] == "SUCCESS"
    assert actual["eligible_count"] == 2
    for want, got in zip(expected["candidates"], actual["candidates"], strict=True):
        assert want["rank"] == got["rank"]
        assert want["score"] == pytest.approx(got["score"], abs=1e-10)
        for phase in got["phases"]:
            prediction = phase["prediction"]
            assert prediction["outputs"]["confidence"] is None
            assert prediction["outputs"]["transition_upper"] is None
            assert prediction["preprocessing"]["query_status"] == "INTERPOLATED"
            assert prediction["preprocessing"]["minimum_corner_confidence"] == 0.99
            assert prediction["preprocessing"]["corners"]
            assert prediction["solver"]["name"] == "CachedPolarDataset"
    Draft202012Validator(json.loads(SCHEMA.read_text())).validate(actual)
    json.dumps(actual, allow_nan=False)


def test_exact_preserves_original_node_outputs_and_identity(inputs):
    path, _, _, candidates = inputs
    with PolarDataset(path) as dataset:
        adapter = _CachedPolarSolver(dataset)
        point = OperatingPoint(1, 1e5)
        result = adapter.analyze(candidates[0].geometry, point)
        assert result.outputs.confidence == 0.99
        assert result.outputs.transition_upper == 0.8
        assert result.preprocessing["query_status"] == "EXACT"
        assert result.preprocessing["dataset_id"] == dataset.manifest["dataset_id"]


def test_unknown_and_same_id_different_contour_rejected(inputs):
    path, mission, policy, candidates = inputs
    absent = from_naca("4412")
    different = replace(
        absent,
        geometry=replace(
            absent.geometry, geometry_id=candidates[0].geometry.geometry_id
        ),
    )
    with PolarDataset(path) as dataset:
        result = rank_cached_mission(mission, [absent, different], policy, dataset)
    assert result["status"] == "NO_ELIGIBLE_CANDIDATES"
    reasons = " ".join(
        reason for row in result["candidates"] for reason in row["reasons"]
    )
    assert "GEOMETRY_NOT_FOUND" in reasons
    assert "CONTOUR_MISMATCH" in reasons


def test_cannot_jump_low_confidence_or_missing_alpha_knot(inputs, tmp_path):
    _, mission, policy, candidates = inputs
    path = tmp_path / "gap.sqlite3"
    build_dataset(
        path, [c.geometry for c in candidates], GRID, LinearTestSolver(bad_alpha=0)
    )
    with PolarDataset(path) as dataset:
        result = rank_cached_mission(mission, candidates, policy, dataset)
        with pytest.raises(RankingInputError, match="every stored alpha knot"):
            rank_cached_mission(
                mission, candidates, replace(policy, alpha_step_deg=2), dataset
            )
    assert result["status"] == "NO_ELIGIBLE_CANDIDATES"
    assert all(
        "UNUSABLE_NODE" in " ".join(row["reasons"]) for row in result["candidates"]
    )
    stopped = result["candidates"][0]["phases"][0]["evidence"]["stopped_at"]
    assert stopped["cached_query"]["status"] == "UNUSABLE_NODE"
    assert any(
        c["status"] == "LOW_CONFIDENCE" for c in stopped["cached_query"]["corners"]
    )


@pytest.mark.parametrize(
    "field,value",
    [
        ("allow_low_confidence", True),
        ("min_confidence", 0.95),
    ],
)
def test_unsupported_confidence_policy(inputs, field, value):
    path, mission, policy, candidates = inputs
    if field == "min_confidence":
        policy = replace(
            policy, constraints=replace(policy.constraints, min_confidence=value)
        )
    else:
        policy = replace(policy, **{field: value})
    with (
        PolarDataset(path) as dataset,
        pytest.raises(RankingInputError, match="confidence"),
    ):
        rank_cached_mission(mission, candidates, policy, dataset)


@pytest.mark.parametrize(
    "changes",
    [
        {"n_crit": 8},
        {"xtr_upper": 0.25},
        {"alpha_min_deg": -5},
        {"alpha_max_deg": 13},
    ],
)
def test_outside_envelope_mission_explicit_and_metadata_retained(inputs, changes):
    path, mission, policy, candidates = inputs
    with PolarDataset(path) as dataset:
        result = rank_cached_mission(
            mission, candidates, replace(policy, **changes), dataset
        )
    assert result["status"] == "INVALID_MISSION"
    assert result["mission_issues"]
    assert result["cached_dataset"]["mode"] == "EXPERIMENTAL"
    assert not result["candidates"]
    Draft202012Validator(json.loads(SCHEMA.read_text())).validate(result)


def test_cached_cli_works_without_constructing_live_solver(inputs, monkeypatch, capsys):
    path, _, _, _ = inputs

    def forbidden(*args, **kwargs):
        raise AssertionError("live solver must not run")

    monkeypatch.setattr("kutta_core.ranking.cli.NeuralFoilSolver", forbidden)
    args = ["rank", "evaluate", str(MISSION), str(POLICY), "--naca", "0012", "2412"]
    assert main([*args, "--experimental-dataset", str(path)]) == 0
    result = json.loads(capsys.readouterr().out)
    assert result["cached_dataset"]["mode"] == "EXPERIMENTAL"
    assert main([*args, "--experimental-dataset", str(path) + ".missing"]) == 2
    assert json.loads(capsys.readouterr().out)["status"] == "INVALID_INPUT"
    with pytest.raises(SystemExit) as exc:
        main([*args, "--experimental-dataset", str(path), "--model", "large"])
    assert exc.value.code == 2
