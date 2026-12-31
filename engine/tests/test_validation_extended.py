"""Phase 6B software tests. Generated rows here are synthetic, not measurements."""

import hashlib
import json
import os
from dataclasses import replace
from pathlib import Path

import pytest

from kutta_core.aero import AnalysisStatus, NeuralFoilSolver
from kutta_core.aero.models import SectionOutputs, SectionResult, SolverInfo
from kutta_core.validation import MODEL, compare_ladson
from kutta_core.validation_extended import (
    NOMINAL_GROUPS,
    UIUC_FILES,
    _ordering,
    _parse_uiuc,
    _target_cd,
    compare_uiuc,
    ladson_sensitivity,
    load_uiuc,
)

LADSON = (
    Path(__file__).resolve().parents[2]
    / "verification/reference_cases/ladson_naca0012_expdata.dat"
)


def synthetic_file(designation):
    header = [
        f"Airfoil: NACA {designation}",
        "Builder: Test",
        "Comment: clean",
        "Number of Reynolds #'s:",
        "4",
    ]
    for reynolds in NOMINAL_GROUPS:
        header += [
            "Average Reynolds #:",
            str(reynolds),
            "Number of angles of attack:",
            "11",
            "alpha / Cl / Cd / Spanwise Cd's >>>",
        ]
        for alpha in range(-5, 6):
            # Arbitrary numbers chosen to test interpolation and inclusion.
            cl = 0.2 + alpha * 0.2
            header.append(f"{alpha} {cl} 0.01 0.01 0.01 0.01 0.01")
        header.append(
            "Tabulated from data in file TEST.DAT & reduced using program TEST"
        )
    header.append(f"File naca{designation}.drg created on date using program FORMAT")
    return "\n".join(header) + "\n"


@pytest.fixture
def synthetic_dir(tmp_path, monkeypatch):
    for designation in UIUC_FILES:
        raw = synthetic_file(designation).encode()
        path = tmp_path / f"NACA{designation}.DRG"
        path.write_bytes(raw)
        monkeypatch.setitem(
            UIUC_FILES[designation], "sha256", hashlib.sha256(raw).hexdigest()
        )
    return tmp_path


def test_parse_counts_and_scope(synthetic_dir):
    data = load_uiuc(synthetic_dir / "NACA2414.DRG", "2414")
    assert len(data) == 44
    assert [s.nominal_group for s in data[::11]] == list(NOMINAL_GROUPS)
    assert data[0].spanwise_cd == (0.01,) * 4
    assert data[0].alpha_deg == -5
    assert data[0].source_line > 0


@pytest.mark.parametrize(
    "old,new",
    [
        ("Airfoil: NACA 2414", "Airfoil: NACA 2415"),
        ("Comment: clean", "Comment: rough"),
        ("Number of angles of attack:\n11", "Number of angles of attack:\n10"),
        ("60000", "1"),
        ("0.01 0.01 0.01 0.01 0.01", "0.01 0.01 0.01 0.01"),
        ("0.01 0.01 0.01 0.01 0.01", "nan 0.01 0.01 0.01 0.01"),
        ("0.01 0.01 0.01 0.01 0.01", "-0.01 0.01 0.01 0.01 0.01"),
        ("using program FORMAT\n", "using program FORMAT\nextra\n"),
    ],
)
def test_bad_uiuc_headers_and_rows_rejected(old, new):
    with pytest.raises(ValueError):
        _parse_uiuc(synthetic_file("2414").replace(old, new, 1), "2414")


def test_unpinned_uiuc_file_rejected(synthetic_dir):
    path = synthetic_dir / "NACA2414.DRG"
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(ValueError, match="SHA-256"):
        load_uiuc(path, "2414")


class FakeSolver:
    name = "NeuralFoil"
    model = MODEL

    def __init__(self, status=AnalysisStatus.SUCCESS):
        self.status = status
        self.points = []

    def analyze_points(self, geometry, points):
        self.points.extend(points)
        return tuple(
            SectionResult(
                status=self.status,
                geometry=geometry.identity(),
                solver=SolverInfo(self.name, "test", MODEL, "test"),
                conditions=p,
                mach_treatment="synthetic",
                outputs=(
                    SectionOutputs(0.2 + p.alpha_deg * 0.2, 0.01, 0.0, 0.99)
                    if self.status.has_prediction
                    else None
                ),
                failure_reason=None
                if self.status.has_prediction
                else "synthetic failure",
            )
            for p in points
        )


def test_uiuc_scope_report_and_ordering(synthetic_dir):
    solver = FakeSolver()
    report = compare_uiuc(synthetic_dir, solver)
    assert report["validation_status"] == "NOT_ESTABLISHED"
    assert report["screen_status"] == "SCREEN_PASSED"
    assert len(solver.points) == 60
    assert all(p.reynolds >= 1e5 for p in solver.points)
    assert all(p.mach == 0 and p.xtr_upper == p.xtr_lower == 1 for p in solver.points)
    for result in report["airfoils"].values():
        assert result["summary"]["passed"] == 30
        assert result["summary"]["outside_scope"] == 14
        assert result["series"]["60000"]["in_scope"] == 0
    assert len(report["drag_ordering"]) == 9
    assert all(x["agreement"] for x in report["drag_ordering"])
    json.dumps(report, allow_nan=False)


@pytest.mark.parametrize(
    "status", [AnalysisStatus.LOW_CONFIDENCE, AnalysisStatus.SOLVER_UNAVAILABLE]
)
def test_unusable_results_keep_measurements(synthetic_dir, status):
    report = compare_uiuc(synthetic_dir, FakeSolver(status))
    assert report["screen_status"] == "INCOMPLETE"
    for result in report["airfoils"].values():
        assert result["summary"]["unusable"] == 30
        assert result["summary"]["coverage"] == 0
    assert all(x["agreement"] is None for x in report["drag_ordering"])


def test_wrong_solver_result_rejected(synthetic_dir):
    class WrongSolver(FakeSolver):
        def analyze_points(self, geometry, points):
            results = super().analyze_points(geometry, points)
            return (replace(results[0], conditions=points[1]), *results[1:])

    with pytest.raises(ValueError, match="do not match"):
        compare_uiuc(synthetic_dir, WrongSolver())


def row(cl, cd, status="PASS"):
    values = {"cl": cl, "cd": cd}
    return {
        "comparison_status": status,
        "measured": values,
        "prediction": {"outputs": values},
    }


def test_interpolation_no_extrapolation_no_crossing_failure():
    rows = [row(0, 0.01), row(0.5, 0.02), row(1, 0.03)]
    assert _target_cd(rows, 0.25, predicted=True) == pytest.approx(0.015)
    assert _target_cd(rows, 0.5, predicted=False) == pytest.approx(0.02)
    assert _target_cd(rows, -0.1, predicted=True) is None
    assert _target_cd(rows, 1.1, predicted=True) is None
    failed = [rows[0], row(0.5, 0.02, "UNUSABLE"), rows[2]]
    assert _target_cd(failed, 0.75, predicted=True) is None
    assert _target_cd(failed, 0.75, predicted=False) == pytest.approx(0.025)
    nonmonotonic = [rows[0], rows[1], row(0.4, 0.021), rows[2]]
    assert _target_cd(nonmonotonic, 0.75, predicted=True) is None
    assert _target_cd([rows[0]], 0, predicted=True) is None
    assert _ordering(0.01, 0.01005) == "INDIFFERENT"
    assert _ordering(0.01, 0.012) == "2414"
    assert _ordering(0.012, 0.01) == "2415"
    assert _ordering(None, 0.01) == "INSUFFICIENT_COVERAGE"


def test_ladson_diagnostic_preserves_baseline():
    if os.environ.get("KUTTA_REQUIRE_NEURALFOIL"):
        assert NeuralFoilSolver(MODEL).availability().available
    else:
        pytest.importorskip("neuralfoil")
    solver = NeuralFoilSolver(MODEL)
    baseline = compare_ladson(LADSON, solver)
    result = ladson_sensitivity(LADSON, solver)
    assert result["validation_status"] == "NOT_ESTABLISHED"
    assert result["variants"]["baseline"]["summary"] == baseline["summary"]
    assert (
        result["variants"]["closed_trailing_edge"]["geometry"]["trailing_edge"]
        == "closed"
    )
    assert (
        result["variants"]["earlier_forced_transition"]["settings"]["xtr_upper"] == 0.02
    )
    for variant in result["variants"].values():
        assert variant["summary"]["observations"] == 53
        assert variant["summary"]["in_scope"] == 29
    json.dumps(result, allow_nan=False)
