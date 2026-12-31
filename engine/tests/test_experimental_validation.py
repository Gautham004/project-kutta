"""Verify the screening machinery independently of empirical model accuracy."""

import json
import os
from dataclasses import replace
from pathlib import Path

import pytest

from kutta_core.aero import AnalysisStatus, NeuralFoilSolver
from kutta_core.aero.models import SectionOutputs, SectionResult, SolverInfo
from kutta_core.validation import (
    ALPHA_RANGE,
    CONDITIONS,
    MODEL,
    _metrics,
    _parse_ladson,
    compare_ladson,
    load_ladson,
)

DATA = (
    Path(__file__).resolve().parents[2]
    / "verification/reference_cases/ladson_naca0012_expdata.dat"
)


class SyntheticSolver:
    """Test double, not a physical model; use known errors on measured rows."""

    name = "NeuralFoil"
    model = MODEL

    def __init__(self, delta_cl=0.0, delta_cd=0.0, status=AnalysisStatus.SUCCESS):
        self.delta_cl = delta_cl
        self.delta_cd = delta_cd
        self.status = status
        self.calls = []

    def analyze_points(self, geometry, points):
        self.calls.extend(points)
        scoped = [
            o
            for o in load_ladson(DATA)
            if ALPHA_RANGE[0] <= o.alpha_deg <= ALPHA_RANGE[1]
        ]
        return tuple(
            SectionResult(
                status=self.status,
                geometry=geometry.identity(),
                solver=SolverInfo(self.name, "test", self.model, "test"),
                conditions=point,
                mach_treatment="synthetic",
                outputs=(
                    SectionOutputs(
                        cl=o.cl + self.delta_cl,
                        cd=o.cd + self.delta_cd,
                        cm=0.0,
                        confidence=0.95
                        if self.status is AnalysisStatus.SUCCESS
                        else 0.5,
                    )
                    if self.status.has_prediction
                    else None
                ),
                failure_reason=None if self.status.has_prediction else "test failure",
            )
            for o, point in zip(scoped, points, strict=True)
        )


def test_pinned_observations_and_checksum(tmp_path):
    observations = load_ladson(DATA)
    assert len(observations) == 53
    assert observations[0].alpha_deg == -4.04
    assert observations[0].cd == 0.00871
    assert observations[-1].cd == 0.43446
    changed = tmp_path / "changed.dat"
    changed.write_bytes(DATA.read_bytes() + b"\n")
    with pytest.raises(ValueError, match="SHA-256"):
        load_ladson(changed)


@pytest.mark.parametrize(
    "altered",
    [
        'zone, t="invalid"\n0 1 0.01',
        'zone, t="80 grit"\n0 nan 0.01',
        'zone, t="80 grit"\n0 1 0',
        'zone, t="80 grit"\n0 1 0.01',
        "0 1 0.01",
    ],
)
def test_malformed_reference_rows(altered):
    with pytest.raises(ValueError):
        _parse_ladson(altered)


def test_scope_and_exact_comparison():
    solver = SyntheticSolver()
    report = compare_ladson(DATA, solver)
    summary = report["summary"]
    assert report["screen_status"] == "SCREEN_PASSED"
    assert report["validation_status"] == "NOT_ESTABLISHED"
    assert report["source"]["measurement_uncertainty"] is None
    assert summary["observations"] == 53
    assert summary["in_scope"] == summary["passed"] == 29
    assert summary["outside_scope"] == 24
    assert summary["coverage"] == 1.0
    assert summary["cl"]["within_tolerance"] == summary["cd"]["within_tolerance"] == 29
    assert summary["cl"]["rmse"] == summary["cd"]["mae"] == 0.0
    assert {k: v["in_scope"] for k, v in report["series"].items()} == {
        "80 grit": 9,
        "120 grit": 10,
        "180 grit": 10,
    }
    assert len(solver.calls) == 29
    assert all(
        all(getattr(point, key) == value for key, value in CONDITIONS.items())
        for point in solver.calls
    )
    assert [p.alpha_deg for p in solver.calls] == [
        r["alpha_deg"]
        for r in report["rows"]
        if r["comparison_status"] != "OUTSIDE_SCOPE"
    ]
    assert all(
        r["prediction"] is None and r["error"] is None
        for r in report["rows"]
        if r["comparison_status"] == "OUTSIDE_SCOPE"
    )
    json.dumps(report, allow_nan=False)


@pytest.mark.parametrize("cl,cd", [(0.051, 0), (0, 0.0021), (-0.051, 0)])
def test_failed_tolerance_is_not_hidden(cl, cd):
    report = compare_ladson(DATA, SyntheticSolver(cl, cd))
    assert report["screen_status"] == "SCREEN_FAILED"
    assert report["summary"]["failed"] == 29
    assert report["summary"]["cl"]["bias"] == pytest.approx(cl)
    assert report["summary"]["cd"]["bias"] == pytest.approx(cd)
    assert report["summary"]["cl"]["rmse"] == pytest.approx(abs(cl))


@pytest.mark.parametrize(
    "status", [AnalysisStatus.LOW_CONFIDENCE, AnalysisStatus.SOLVER_UNAVAILABLE]
)
def test_missing_or_low_confidence_is_incomplete(status):
    report = compare_ladson(DATA, SyntheticSolver(status=status))
    assert report["screen_status"] == "INCOMPLETE"
    assert report["summary"]["coverage"] == 0.0
    assert report["summary"]["unusable"] == 29
    assert report["summary"]["cl"]["rmse"] is None
    assert all(
        (r["error"] is not None) == status.has_prediction
        for r in report["rows"]
        if r["comparison_status"] == "UNUSABLE"
    )
    json.dumps(report, allow_nan=False)


def test_metric_sign_and_magnitude():
    assert _metrics([-1.0, 3.0]) == {
        "count": 2,
        "bias": 1.0,
        "mae": 2.0,
        "rmse": pytest.approx(5**0.5),
        "max_abs": 3.0,
    }


def test_mismatched_solver_results_rejected():
    class WrongOrder(SyntheticSolver):
        def analyze_points(self, geometry, points):
            results = super().analyze_points(geometry, points)
            return (replace(results[0], conditions=points[1]), *results[1:])

    with pytest.raises(ValueError, match="do not match"):
        compare_ladson(DATA, WrongOrder())


def test_actual_neuralfoil_comparison_runs():
    if os.environ.get("KUTTA_REQUIRE_NEURALFOIL"):
        assert NeuralFoilSolver(MODEL).availability().available
    else:
        pytest.importorskip("neuralfoil")
    report = compare_ladson(DATA, NeuralFoilSolver(MODEL))
    assert report["summary"]["eligible"] == 29
    assert report["screen_status"] in {"SCREEN_PASSED", "SCREEN_FAILED"}
    assert report["solver"]["version"]
    assert report["validation_status"] == "NOT_ESTABLISHED"
    assert report["summary"]["passed"] + report["summary"]["failed"] == 29
    for row in report["rows"]:
        if row["prediction"]:
            for key in ("cl", "cd"):
                assert row["error"][key] == pytest.approx(
                    row["prediction"]["outputs"][key] - row["measured"][key]
                )
    json.dumps(report, allow_nan=False)
