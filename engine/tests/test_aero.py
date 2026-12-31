"""Solver-independent aero tests. These run without NeuralFoil or NumPy.

``FakeSolver`` returns arbitrary numbers to exercise the wrapper's logic. Its
values are not aerodynamic predictions.
"""

import csv
import io
import json
import math
import sqlite3
import subprocess
import sys
from dataclasses import replace

import pytest

from kutta_core.aero import (
    AeroSolver,
    AnalysisStatus,
    NeuralFoilSolver,
    OperatingPoint,
    SectionGeometry,
    SolverCapabilities,
    alpha_grid,
    analyze_airfoils,
    run_sweep,
)
from kutta_core.aero.base import (
    PreparedGeometry,
    PreprocessingError,
    RawPrediction,
    SolverAvailability,
)
from kutta_core.aero.models import SectionOutputs
from kutta_core.aero.neuralfoil_adapter import CAPABILITIES, _is_supported_version
from kutta_core.airfoils.database import get_airfoil
from kutta_core.airfoils.geometry import GeometryError, parse_dat
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.naca import AnalyticalNacaProvider, generate_naca_dat
from kutta_core.cli import main

GOOD = RawPrediction(0.5, 0.01, -0.05, 0.95, 0.4, 1.0)
POINT = OperatingPoint(alpha_deg=2.0, reynolds=1e6)


def section(designation="2412", **options):
    return SectionGeometry.from_airfoil(
        parse_dat(generate_naca_dat(designation, **options))
    )


class FakeSolver(AeroSolver):
    name = "Fake"
    adapter_version = "test"
    capabilities = CAPABILITIES

    def __init__(self, raw=GOOD, *, available=True, prepare=None, predict=None):
        self.raw, self.available = raw, available
        self.prepare_error, self.predict_error = prepare, predict
        self.calls = []

    def availability(self):
        return SolverAvailability(self.available, "0", message="not here")

    def prepare_geometry(self, geometry):
        if self.prepare_error:
            raise self.prepare_error
        return PreparedGeometry(geometry.contour(), {"checked": True})

    def predict(self, prepared, points):
        self.calls.append(list(points))
        if self.predict_error:
            raise self.predict_error
        # Encode the angle in cl, so that a test can detect reordered results.
        return [replace(self.raw, cl=point.alpha_deg / 10) for point in points]


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("reynolds", 0.0),
        ("reynolds", -1e6),
        ("mach", -0.1),
        ("n_crit", 0.0),
        ("n_crit", -9.0),
        ("xtr_upper", -0.01),
        ("xtr_upper", 1.01),
        ("xtr_lower", -0.01),
        ("xtr_lower", 1.01),
        ("alpha_deg", "2"),
        ("alpha_deg", None),
        ("reynolds", True),
        *(
            (field, value)
            for field in (
                "alpha_deg",
                "reynolds",
                "mach",
                "n_crit",
                "xtr_upper",
                "xtr_lower",
            )
            for value in (math.nan, math.inf, -math.inf)
        ),
    ],
)
def test_invalid_input_never_reaches_solver(field, value):
    solver = FakeSolver()
    result = solver.analyze(section(), replace(POINT, **{field: value}))
    assert result.status is AnalysisStatus.INVALID_INPUT
    assert field in result.failure_reason
    assert result.outputs is None
    assert solver.calls == []
    json.dumps(result.to_dict(), allow_nan=False)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("alpha_deg", 20.01),
        ("alpha_deg", -90.0),
        ("reynolds", 99_999.0),
        ("reynolds", 1.1e8),
        ("mach", 0.31),
        ("mach", 0.8),
        ("mach", 2.0),
        ("n_crit", 3.9),
        ("n_crit", 14.1),
    ],
)
def test_conditions_outside_limits_are_unsupported(field, value):
    solver = FakeSolver()
    result = solver.analyze(section(), replace(POINT, **{field: value}))
    assert result.status is AnalysisStatus.UNSUPPORTED_CONDITION
    assert field in result.failure_reason
    assert solver.calls == []


@pytest.mark.parametrize("field", ["alpha_deg", "reynolds", "mach", "n_crit"])
def test_limits_are_inclusive(field):
    limit = CAPABILITIES.limits[field]
    for value in (limit.minimum, limit.maximum):
        result = FakeSolver().analyze(section(), replace(POINT, **{field: value}))
        assert result.status is AnalysisStatus.SUCCESS


@pytest.mark.parametrize("designation", ["0012", "2412", "4412"])
@pytest.mark.parametrize("edge", ["open", "closed"])
def test_contour_preserves_order_nose_and_trailing_edge(designation, edge):
    source = parse_dat(generate_naca_dat(designation, trailing_edge=edge))
    geometry = SectionGeometry.from_airfoil(source)
    geometry.validate()
    contour = geometry.contour()
    # The parser's normalized Selig sequence is itself TE-upper-LE-lower-TE.
    assert contour == source.raw_coordinates
    assert contour.count((0.0, 0.0)) == 1
    assert contour[0] == geometry.upper_surface[-1]
    assert contour[-1] == geometry.lower_surface[-1]
    if designation != "0012":
        # The excursion ahead of the datum survives and is not moved by sorting.
        assert min(x for x, _ in contour) < 0
        assert list(geometry.upper_surface) != sorted(geometry.upper_surface)
    if edge == "open":
        assert geometry.trailing_edge_gap > 1e-3
    else:
        assert geometry.trailing_edge_gap == pytest.approx(0, abs=1e-12)


def test_distinct_leading_points_are_both_kept():
    geometry = section("0012")
    lower = ((0.0, -1e-6), *geometry.lower_surface[1:])
    contour = replace(geometry, lower_surface=lower).contour()
    assert contour.count((0.0, 0.0)) == contour.count((0.0, -1e-6)) == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"contour_status": "legacy_unverified"}, "legacy_unverified"),
        ({"contour_status": "unknown"}, "unknown"),
        ({"upper_surface": ((0.0, 0.0), (1.0, 0.0))}, "fewer than three"),
        (
            {"upper_surface": ((0.0, 0.0), (0.5, math.nan), (1.0, 0.0))},
            "non-finite",
        ),
        ({"upper_surface": ((0.0, 0.0), (0.7, 0.1), (0.4, 0.1), (1, 0))}, "ordering"),
        ({"upper_surface": ((0.1, 0.0), (0.5, 0.1), (1.0, 0.0))}, "datum"),
        (
            {
                "upper_surface": ((0.0, 0.0), (1.0, 0.1), (2.0, 0.0)),
                "lower_surface": ((0.0, 0.0), (1.0, -0.1), (2.0, 0.0)),
            },
            "unit chord",
        ),
    ],
)
def test_invalid_geometry_is_rejected(change, message):
    solver = FakeSolver()
    result = solver.analyze(replace(section(), **change), POINT)
    assert result.status is AnalysisStatus.INVALID_GEOMETRY
    assert message in result.failure_reason
    assert solver.calls == []


def test_exchanged_surfaces_are_rejected():
    geometry = section()
    exchanged = replace(
        geometry,
        upper_surface=geometry.lower_surface,
        lower_surface=geometry.upper_surface,
    )
    with pytest.raises(GeometryError, match="exchanged"):
        exchanged.validate()


def test_database_record_keeps_geometry_identity_and_provenance(tmp_path):
    db = tmp_path / "airfoils.sqlite3"
    airfoil_id = import_provider(db, AnalyticalNacaProvider("4412"))["items"][0][
        "airfoil_id"
    ]
    record = get_airfoil(db, airfoil_id)
    geometry = SectionGeometry.from_record(record)
    direct = section("4412")
    assert geometry.contour() == direct.contour()
    assert geometry.geometry_id == direct.geometry_id == record["geometry_id"]
    data = FakeSolver().analyze(geometry, POINT).to_dict()["geometry"]
    assert data["airfoil_id"] == airfoil_id
    assert data["aliases"] == ["NACA 4412"]
    assert data["sources"][0]["provider_id"] == "analytical-naca"
    assert data["sources"][0]["file_checksum"] == record["sources"][0]["file_checksum"]
    assert get_airfoil(db, airfoil_id) == record


def test_legacy_database_record_is_rejected(tmp_path):
    db = tmp_path / "airfoils.sqlite3"
    import_provider(db, AnalyticalNacaProvider("4412"))
    with sqlite3.connect(db) as connection:
        connection.execute("UPDATE airfoils SET contour_status = 'legacy_unverified'")
    geometry = SectionGeometry.from_record(get_airfoil(db, 1))
    result = FakeSolver().analyze(geometry, POINT)
    assert result.status is AnalysisStatus.INVALID_GEOMETRY


def test_success_result_is_complete_and_strict_json():
    result = FakeSolver().analyze(section(), POINT)
    data = json.loads(json.dumps(result.to_dict(), allow_nan=False))
    assert data["result_schema_version"] == 1
    assert data["data_classification"] == "predicted"
    assert data["status"] == "SUCCESS"
    assert data["failure_reason"] is None
    assert data["geometry"]["geometry_id"] == section().geometry_id
    assert data["solver"]["name"] == "Fake"
    assert data["conditions"]["reynolds"] == 1e6
    assert data["conditions"]["mach"] == 0.0
    assert "Mach" in data["conditions"]["mach_treatment"]
    assert data["outputs"]["cl_over_cd"] == pytest.approx(0.2 / 0.01)
    assert data["limitations"]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"cd": 0.0}, "non-positive drag"),
        ({"cd": -0.01}, "non-positive drag"),
        ({"cd": math.nan}, "non-finite cd"),
        ({"cm": math.inf}, "non-finite cm"),
        ({"cd": None}, "no cd"),
        ({"cm": None}, "no cm"),
        ({"confidence": None}, "no confidence"),
        ({"confidence": 1.2}, "outside [0, 1]"),
    ],
)
def test_invalid_solver_output_fails_without_coefficients(change, message):
    result = FakeSolver(replace(GOOD, **change)).analyze(section(), POINT)
    assert result.status is AnalysisStatus.SOLVER_ERROR
    assert message in result.failure_reason
    assert set(result.to_dict()["outputs"].values()) == {None}


@pytest.mark.parametrize("value", [None, math.nan, -0.1, 1.1])
def test_unusable_transition_is_unavailable_but_not_fatal(value):
    solver = FakeSolver(replace(GOOD, transition_upper=value))
    result = solver.analyze(section(), POINT)
    assert result.status is AnalysisStatus.SUCCESS
    assert result.outputs.transition_upper is None
    assert result.outputs.transition_lower == 1.0
    codes = [warning.code for warning in result.warnings]
    assert ("transition_unavailable" in codes) == (value is not None)


@pytest.mark.parametrize(
    ("confidence", "status"),
    [(0.9, "SUCCESS"), (0.899, "LOW_CONFIDENCE"), (0.0, "LOW_CONFIDENCE")],
)
def test_confidence_selects_status_and_keeps_values(confidence, status):
    solver = FakeSolver(replace(GOOD, confidence=confidence))
    result = solver.analyze(section(), POINT)
    assert result.status == status
    assert result.outputs.cl == pytest.approx(0.2)
    codes = [warning.code for warning in result.warnings]
    assert ("low_confidence" in codes) == (status == "LOW_CONFIDENCE")


def test_solver_without_confidence_is_supported():
    solver = FakeSolver(replace(GOOD, confidence=None))
    solver.capabilities = SolverCapabilities({}, "none", False, None, ())
    result = solver.analyze(section(), POINT)
    assert result.status is AnalysisStatus.SUCCESS
    assert result.outputs.confidence is None


def test_failures_are_distinguished():
    def status(solver):
        result = solver.analyze(section(), POINT)
        assert result.outputs is None
        assert result.failure_reason
        return result.status

    assert status(FakeSolver(available=False)) == "SOLVER_UNAVAILABLE"
    assert status(FakeSolver(prepare=PreprocessingError("fit"))) == (
        "PREPROCESSING_ERROR"
    )
    assert status(FakeSolver(prepare=GeometryError("few"))) == "INVALID_GEOMETRY"
    assert status(FakeSolver(predict=RuntimeError("boom"))) == "SOLVER_ERROR"


def test_missing_batch_rows_fail_every_point():
    solver = FakeSolver()
    solver.predict = lambda prepared, points: [GOOD]
    results = solver.analyze_points(section(), [POINT, POINT])
    assert [result.status for result in results] == ["SOLVER_ERROR"] * 2


def test_lift_to_drag_needs_positive_drag():
    assert SectionOutputs(1.0, 0.01, 0.0).cl_over_cd == pytest.approx(100)
    for drag in (0.0, -0.01, math.nan, math.inf):
        assert SectionOutputs(1.0, drag, 0.0).cl_over_cd is None


def test_sweep_keeps_order_and_failed_points_in_place():
    solver = FakeSolver()
    sweep = run_sweep(
        solver,
        section(),
        alphas_deg=(4.0, 30.0, -2.0, math.nan),
        reynolds=(1e6, 1e4),
    )
    assert [result.status.value for result in sweep.results] == [
        "SUCCESS",
        "UNSUPPORTED_CONDITION",
        "SUCCESS",
        "INVALID_INPUT",
        "UNSUPPORTED_CONDITION",
        "UNSUPPORTED_CONDITION",
        "UNSUPPORTED_CONDITION",
        "INVALID_INPUT",
    ]
    assert [r.outputs.cl for r in sweep.results if r.outputs] == [0.4, -0.2]
    assert len(solver.calls) == 1  # One vectorized call with supported points only
    data = sweep.to_dict()
    assert data["requested_points"] == 8
    assert data["usable_points"] == 2
    assert sum(data["status_counts"].values()) == 8
    json.dumps(data, allow_nan=False)


def test_multiple_airfoils_share_points():
    points = [POINT, replace(POINT, alpha_deg=4.0)]
    rows = analyze_airfoils(FakeSolver(), [section("0012"), section("4412")], points)
    assert [[r.geometry["name"] for r in row] for row in rows] == [
        ["NACA 0012"] * 2,
        ["NACA 4412"] * 2,
    ]
    assert all([r.conditions for r in row] == points for row in rows)


def test_empty_sweep_is_an_error():
    with pytest.raises(ValueError, match="at least one"):
        run_sweep(FakeSolver(), section(), alphas_deg=(), reynolds=(1e6,))


def test_alpha_grid_is_exact():
    assert alpha_grid(-0.2, 0.3, 0.1) == (-0.2, -0.1, 0.0, 0.1, 0.2, 0.3)
    assert alpha_grid(3, 3, 1) == (3.0,)
    assert all(isinstance(value, float) for value in alpha_grid(0, 2, 1))


@pytest.mark.parametrize(
    "arguments",
    [
        (0, 1, 0),
        (0, 1, -1),
        (1, 0, 1),
        (0, 1, 0.3),
        (0, math.nan, 1),
        (0, math.inf, 1),
        (0, 1, 1e-9),
    ],
)
def test_alpha_grid_rejects_bad_ranges(arguments):
    with pytest.raises(ValueError):
        alpha_grid(*arguments)


@pytest.mark.parametrize("model", ["xxsmall", "xxxlarge", "LARGE", "", None])
def test_unsupported_model_is_rejected(model):
    with pytest.raises(ValueError, match="unsupported NeuralFoil model"):
        NeuralFoilSolver(model)


@pytest.mark.parametrize(
    ("version", "supported"),
    [
        ("0.4.10", True),
        ("0.4.11", True),
        ("0.4.9", False),
        ("0.3.3", False),
        ("0.5.0", False),
        ("1.0", False),
        ("unknown", False),
    ],
)
def test_solver_version_gate(version, supported):
    assert _is_supported_version(version) is supported


@pytest.fixture
def without_neuralfoil(monkeypatch):
    monkeypatch.setitem(sys.modules, "neuralfoil", None)  # Makes import fail


def test_missing_solver_is_reported_with_install_command(without_neuralfoil):
    result = NeuralFoilSolver().analyze(section(), POINT)
    assert result.status is AnalysisStatus.SOLVER_UNAVAILABLE
    assert "engine[aero]" in result.failure_reason
    assert result.solver.version is None


def test_cli_without_solver(without_neuralfoil, tmp_path, capsys):
    assert main(["aero", "status"]) == 0
    status = json.loads(capsys.readouterr().out)["solvers"][0]
    assert status["available"] is False
    assert "engine[aero]" in status["message"]
    assert status["capabilities"]["limits"]["mach"]["maximum"] == 0.3

    arguments = ["--naca", "2412", "--reynolds", "1e6", "--alpha", "2"]
    assert main(["aero", "analyze", *arguments]) == 2
    captured = capsys.readouterr()
    assert json.loads(captured.out)["status"] == "SOLVER_UNAVAILABLE"
    assert "engine[aero]" in captured.err

    db = str(tmp_path / "airfoils.sqlite3")
    assert main(["airfoil", "--db", db, "generate-naca", "2412"]) == 0


def test_geometry_commands_do_not_import_solver_or_numpy():
    code = (
        "import sys; from kutta_core.cli import main; import kutta_core.aero; "
        "main(['airfoil', 'sources']); "
        "assert not {'neuralfoil', 'numpy', 'aerosandbox'} & set(sys.modules)"
    )
    subprocess.run([sys.executable, "-c", code], check=True, capture_output=True)


def test_cli_reports_missing_database_and_record(tmp_path, capsys):
    db = tmp_path / "missing.sqlite3"
    arguments = ["--airfoil-id", "1", "--reynolds", "1e6", "--alpha", "2"]
    assert main(["aero", "--db", str(db), "analyze", *arguments]) == 2
    assert "database not found" in capsys.readouterr().err
    assert not db.exists()
    import_provider(db, AnalyticalNacaProvider("2412"))
    arguments[1] = "99"
    assert main(["aero", "--db", str(db), "analyze", *arguments]) == 1


@pytest.fixture
def fake_cli(monkeypatch):
    monkeypatch.setattr(
        "kutta_core.aero.cli.NeuralFoilSolver", lambda model="large": FakeSolver()
    )


def test_cli_polar_json_and_csv(fake_cli, tmp_path, capsys):
    arguments = ["aero", "polar", "--naca", "2412", "--reynolds", "1e6", "2e6"]
    arguments += ["--alpha-min", "-2", "--alpha-max", "22", "--alpha-step", "12"]
    assert main(arguments) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["requested_points"] == 6
    assert data["status_counts"] == {"SUCCESS": 4, "UNSUPPORTED_CONDITION": 2}

    output = tmp_path / "polar.csv"
    assert main([*arguments, "--format", "csv", "--output", str(output)]) == 0
    assert capsys.readouterr().out == ""
    rows = list(csv.DictReader(io.StringIO(output.read_text())))
    assert [float(row["conditions_alpha_deg"]) for row in rows] == [-2, 10, 22] * 2
    assert rows[0]["data_classification"] == "predicted"
    assert rows[2]["status"] == "UNSUPPORTED_CONDITION"
    assert rows[2]["outputs_cl"] == rows[2]["outputs_cd"] == ""
    assert rows[2]["failure_reason"]


def test_cli_polar_rejects_bad_grid(fake_cli, capsys):
    arguments = ["aero", "polar", "--naca", "2412", "--reynolds", "1e6"]
    arguments += ["--alpha-min", "0", "--alpha-max", "1", "--alpha-step", "0.3"]
    assert main(arguments) == 2
    assert "evenly" in capsys.readouterr().err


def test_cli_reads_dat_file(fake_cli, tmp_path, capsys):
    path = tmp_path / "section.dat"
    path.write_text(generate_naca_dat("4412"))
    arguments = ["--dat", str(path), "--reynolds", "1e6", "--alpha", "-2"]
    assert main(["aero", "analyze", *arguments]) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["geometry"]["sources"][0]["original_filename"] == "section.dat"
    assert data["conditions"]["alpha_deg"] == -2.0
