"""Integration tests that call the real NeuralFoil package.

They are skipped if the optional solver is missing, unless
KUTTA_REQUIRE_NEURALFOIL is set, as in the solver CI job. They verify the wrapper
and broad trends. They do not validate NeuralFoil against measurements.
"""

import json
import math
import os
import subprocess
import sys

import pytest

from kutta_core.aero import (
    AnalysisStatus,
    NeuralFoilSolver,
    OperatingPoint,
    SectionGeometry,
    alpha_grid,
    run_sweep,
)
from kutta_core.aero.neuralfoil_adapter import MODEL_SIZES
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import generate_naca_dat
from kutta_core.cli import main

if os.environ.get("KUTTA_REQUIRE_NEURALFOIL"):
    import neuralfoil
    import numpy as np
else:
    neuralfoil = pytest.importorskip("neuralfoil")
    np = pytest.importorskip("numpy")

ATTACHED_ALPHAS = alpha_grid(-4, 8, 0.5)


def section(designation="2412", **options):
    return SectionGeometry.from_airfoil(
        parse_dat(generate_naca_dat(designation, **options))
    )


def sweep(designation, model="large", **options):
    return run_sweep(
        NeuralFoilSolver(model),
        section(designation, **options),
        alphas_deg=ATTACHED_ALPHAS,
        reynolds=[1e6],
    ).results


@pytest.mark.parametrize("designation", ["0012", "2412", "4412"])
@pytest.mark.parametrize("edge", ["open", "closed"])
@pytest.mark.parametrize("model", MODEL_SIZES)
def test_adapter_matches_official_api(designation, edge, model):
    """The contour is rebuilt here without the adapter's own conversion."""
    dat = generate_naca_dat(designation, trailing_edge=edge)
    contour = np.array([[float(v) for v in r.split()] for r in dat.splitlines()[1:]])
    points = [
        OperatingPoint(-3.0, 2e5),
        OperatingPoint(0.0, 1e6, mach=0.2),
        OperatingPoint(5.0, 3e6, n_crit=5.0, xtr_upper=0.1, xtr_lower=0.6),
        OperatingPoint(10.0, 1e7, mach=0.3, n_crit=12.0),
    ]
    results = NeuralFoilSolver(model).analyze_points(
        section(designation, trailing_edge=edge), points
    )
    for point, result in zip(points, results, strict=True):
        expected = neuralfoil.get_aero_from_coordinates(
            contour,
            alpha=point.alpha_deg,
            Re=point.reynolds,
            mach=point.mach,
            n_crit=point.n_crit,
            xtr_upper=point.xtr_upper,
            xtr_lower=point.xtr_lower,
            model_size=model,
        )
        outputs = result.outputs
        assert [
            outputs.cl,
            outputs.cd,
            outputs.cm,
            outputs.confidence,
            outputs.transition_upper,
            outputs.transition_lower,
        ] == pytest.approx(
            [
                float(expected["CL"]),
                float(expected["CD"]),
                float(expected["CM"]),
                float(expected["analysis_confidence"]),
                float(expected["transition"]["upper"]),
                float(expected["transition"]["lower"]),
            ],
            rel=1e-10,
            abs=1e-12,
        )


def test_every_condition_reaches_the_solver():
    base = OperatingPoint(4.0, 1e6)
    variants = [
        OperatingPoint(5.0, 1e6),
        OperatingPoint(4.0, 2e6),
        OperatingPoint(4.0, 1e6, mach=0.3),
        OperatingPoint(4.0, 1e6, n_crit=5.0),
        OperatingPoint(4.0, 1e6, xtr_upper=0.05),
        OperatingPoint(4.0, 1e6, xtr_lower=0.05),
    ]
    first, *others = NeuralFoilSolver().analyze_points(section(), [base, *variants])
    for other in others:
        assert abs(other.outputs.cd - first.outputs.cd) > 1e-5


def test_result_records_solver_identity():
    result = NeuralFoilSolver("medium").analyze(section(), OperatingPoint(2.0, 1e6))
    data = json.loads(json.dumps(result.to_dict(), allow_nan=False))
    assert data["solver"]["version"] == neuralfoil.__version__
    assert data["solver"]["model"] == "medium"
    assert data["solver"]["dependencies"] == {"numpy": np.__version__}
    assert data["preprocessing"]["contour_points"] == 401


def test_repeated_and_batched_calls_agree():
    solver, geometry = NeuralFoilSolver(), section("4412")
    points = [OperatingPoint(alpha, 1e6) for alpha in (6.0, -2.0, 3.0)]
    batch = solver.analyze_points(geometry, points)
    assert solver.analyze_points(geometry, points) == batch
    for point, result in zip(points, batch, strict=True):
        assert result.conditions == point
        # Batch size changes the order of floating-point sums, so allow roundoff.
        single = solver.analyze(geometry, point).outputs
        assert single.cl == pytest.approx(result.outputs.cl, rel=1e-10)
        assert single.cd == pytest.approx(result.outputs.cd, rel=1e-10)


@pytest.mark.parametrize("designation", ["0012", "2412", "4412"])
@pytest.mark.parametrize("edge", ["open", "closed"])
def test_attached_flow_trends(designation, edge):
    """Broad checks only. Bounds are wide around observed values, not theory."""
    results = sweep(designation, trailing_edge=edge)
    assert {result.status for result in results} == {AnalysisStatus.SUCCESS}
    cl = [result.outputs.cl for result in results]
    assert all(0 < result.outputs.cd < 0.05 for result in results)
    assert all(right > left for left, right in zip(cl, cl[1:], strict=False))
    # Slope over 8 degrees was 0.94 to 1.04 of the thin-airfoil value 2 pi.
    slope = (cl[16] - cl[0]) / math.radians(8)
    assert 0.85 < slope / (2 * math.pi) < 1.15
    # The largest second difference was 0.048 (NACA 4412 near 1 degree), where
    # upstream documents a slope jump that comes from XFOIL.
    second = [cl[i + 1] - 2 * cl[i] + cl[i - 1] for i in range(1, len(cl) - 1)]
    assert max(map(abs, second)) < 0.08


def test_symmetric_section_mirrors_and_cambered_section_does_not():
    zero = 8  # Index of alpha = 0
    symmetric, cambered = sweep("0012"), sweep("4412")
    assert symmetric[zero].outputs.cl == pytest.approx(0, abs=1e-6)
    assert symmetric[zero].outputs.cm == pytest.approx(0, abs=1e-6)
    for offset in range(1, 9):
        up = symmetric[zero + offset].outputs
        down = symmetric[zero - offset].outputs
        assert up.cl == pytest.approx(-down.cl, abs=1e-6)
        assert up.cd == pytest.approx(down.cd, abs=1e-8)
        assert up.transition_upper == pytest.approx(down.transition_lower, abs=1e-6)
    assert cambered[zero].outputs.cl > 0.3
    assert cambered[zero].outputs.cm < -0.05


@pytest.mark.parametrize("designation", ["0012", "2412", "4412"])
def test_naca_fit_is_close(designation):
    result = NeuralFoilSolver().analyze(section(designation), OperatingPoint(0.0, 1e6))
    assert result.preprocessing["fit_max_deviation"] < 0.0003


def test_shape_that_cannot_be_fitted_is_a_preprocessing_error():
    points = 101
    x = [(1 - math.cos(math.pi * i / (points - 1))) / 2 for i in range(points)]
    rows = [(v, 0.06 * math.sin(math.pi * v)) for v in x]
    upper = [(v, y + (0.03 if 0.5 < v < 0.6 else 0)) for v, y in rows]
    contour = upper[::-1] + [(v, -y) for v, y in rows[1:]]
    geometry = SectionGeometry.from_airfoil(
        parse_dat("Stepped\n" + "\n".join(f"{a:.9f} {b:.9f}" for a, b in contour))
    )
    result = NeuralFoilSolver().analyze(geometry, OperatingPoint(0.0, 1e6))
    assert result.status is AnalysisStatus.PREPROCESSING_ERROR
    assert "departs from the contour" in result.failure_reason


def test_too_few_points_are_rejected():
    result = NeuralFoilSolver().analyze(
        section("0012", points=11), OperatingPoint(0.0, 1e6)
    )
    assert result.status is AnalysisStatus.INVALID_GEOMETRY
    assert "21 points" in result.failure_reason


def test_low_confidence_and_condition_warnings():
    result = NeuralFoilSolver().analyze(section("0012"), OperatingPoint(20.0, 1e5))
    assert result.status is AnalysisStatus.LOW_CONFIDENCE
    codes = {warning.code for warning in result.warnings}
    assert {"low_reynolds", "outside_published_accuracy_conditions"} <= codes
    assert codes & {"low_confidence", "very_low_confidence"}


@pytest.mark.parametrize(
    ("response", "message"),
    [
        ({"CL": np.array([0.1])}, "no cd"),
        ({"CL": np.array([0.1, 0.2])}, "shape"),
    ],
)
def test_changed_solver_response_is_an_error(monkeypatch, response, message):
    monkeypatch.setattr(
        neuralfoil, "get_aero_from_coordinates", lambda *args, **kwargs: response
    )
    result = NeuralFoilSolver().analyze(section(), OperatingPoint(0.0, 1e6))
    assert result.status is AnalysisStatus.SOLVER_ERROR
    assert message in result.failure_reason


def test_changed_fit_internals_stop_the_analysis(monkeypatch):
    monkeypatch.delattr("neuralfoil._geometry.fit_kulfan_parameters")
    result = NeuralFoilSolver().analyze(section(), OperatingPoint(0.0, 1e6))
    assert result.status is AnalysisStatus.PREPROCESSING_ERROR
    assert "could not be inspected" in result.failure_reason


def test_analysis_loads_numpy_only():
    """Heavier installed dependencies stay out of the Kutta process."""
    code = (
        "import sys; from kutta_core.cli import main; "
        "main(['aero', 'analyze', '--naca', '2412', '--reynolds', '1e6', "
        "'--alpha', '2']); "
        "assert 'numpy' in sys.modules; "
        "assert not {'casadi', 'aerosandbox', 'scipy'} & set(sys.modules)"
    )
    subprocess.run([sys.executable, "-c", code], check=True, capture_output=True)


def test_cli_database_workflow(tmp_path, capsys):
    db = str(tmp_path / "airfoils.sqlite3")
    assert main(["airfoil", "--db", db, "generate-naca", "2412"]) == 0
    capsys.readouterr()
    arguments = ["--airfoil-id", "1", "--reynolds", "1e6"]
    assert main(["aero", "--db", db, "analyze", *arguments, "--alpha", "4"]) == 0
    point = json.loads(capsys.readouterr().out)
    grid = ["--alpha-min", "-4", "--alpha-max", "8", "--alpha-step", "4"]
    assert main(["aero", "--db", db, "polar", *arguments, *grid]) == 0
    polar = json.loads(capsys.readouterr().out)
    assert polar["usable_points"] == 4
    assert polar["points"][2]["outputs"]["cl"] == pytest.approx(point["outputs"]["cl"])
    assert main(["aero", "status"]) == 0
    assert json.loads(capsys.readouterr().out)["solvers"][0]["available"] is True
