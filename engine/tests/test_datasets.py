"""Local polar store tests; synthetic solver data exercise software, not physics."""

from __future__ import annotations

import hashlib
import json
import math
import os
import sqlite3
from dataclasses import replace

import pytest

from kutta_core.aero import (
    AeroSolver,
    NeuralFoilSolver,
    OperatingPoint,
    SectionGeometry,
)
from kutta_core.aero.base import PreparedGeometry, RawPrediction, SolverAvailability
from kutta_core.aero.neuralfoil_adapter import CAPABILITIES
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import generate_naca_dat
from kutta_core.cli import main
from kutta_core.datasets.bundle import compress_dataset, unpack_dataset
from kutta_core.datasets.polar import (
    DatasetError,
    PolarDataset,
    PolarGrid,
    build_dataset,
)

GRID = PolarGrid((0.0, 2.0), (1e5, 4e5), (0.0, 0.2))


def section(designation="0012"):
    return SectionGeometry.from_airfoil(parse_dat(generate_naca_dat(designation)))


class SyntheticSolver(AeroSolver):
    name = "Synthetic"
    model = "test"
    adapter_version = "1"
    capabilities = CAPABILITIES

    def __init__(self, bad=None, failure=False, available=True):
        self.bad, self.failure, self.available = bad, failure, available

    def availability(self):
        return SolverAvailability(self.available, "test-v1", message="synthetic only")

    def prepare_geometry(self, geometry):
        return PreparedGeometry(geometry.contour(), {"test": True})

    def predict(self, prepared, points):
        results = []
        for p in points:
            factor = p.alpha_deg / 2 + math.log(p.reynolds / 1e5, 4) + p.mach / 0.2
            bad = p == self.bad
            results.append(
                RawPrediction(
                    cl=0.1 + 0.2 * factor,
                    cd=None if bad and self.failure else 0.01 + 0.002 * factor,
                    cm=-0.02 - 0.003 * factor,
                    confidence=0.4 if bad else 0.99,
                    transition_upper=0.6,
                    transition_lower=0.7,
                )
            )
        return results


@pytest.fixture
def built(tmp_path):
    path = tmp_path / "dataset.sqlite3"
    geometry = section()
    result = build_dataset(path, [geometry], GRID, SyntheticSolver())
    return path, geometry, result


def test_deterministic_manifest_and_verified_roundtrip(built, tmp_path):
    path, geometry, manifest = built
    second = tmp_path / "two.sqlite3"
    assert build_dataset(second, [geometry], GRID, SyntheticSolver()) == manifest
    assert path.read_bytes() == second.read_bytes()
    assert manifest["coverage"]["success"] == 8
    assert manifest["validation_status"] == "NOT_ESTABLISHED"
    with PolarDataset(path) as dataset:
        assert dataset.manifest == manifest


def test_exact_and_trilinear_interpolation(built):
    path, geometry, manifest = built
    with PolarDataset(path) as dataset:
        exact = dataset.lookup(geometry.geometry_id, OperatingPoint(2, 4e5, 0.2))
        assert exact["status"] == "EXACT"
        assert exact["outputs"]["cl"] == pytest.approx(0.7)
        assert exact["outputs"]["confidence"] == 0.99
        assert exact["outputs"]["transition_upper"] == 0.6
        assert len(exact["corners"]) == 1
        midpoint = dataset.lookup(geometry.geometry_id, OperatingPoint(1, 2e5, 0.1))
        assert midpoint["status"] == "INTERPOLATED"
        assert midpoint["dataset_id"] == manifest["dataset_id"]
        assert len(midpoint["corners"]) == 8
        assert all(c["weight"] == pytest.approx(1 / 8) for c in midpoint["corners"])
        assert midpoint["outputs"]["cl"] == pytest.approx(0.4)
        assert midpoint["outputs"]["cd"] == pytest.approx(0.013)
        assert midpoint["outputs"]["cm"] == pytest.approx(-0.0245)
        assert midpoint["outputs"]["cl_over_cd"] == pytest.approx(0.4 / 0.013)
        assert midpoint["outputs"]["confidence"] is None
        assert midpoint["outputs"]["transition_upper"] is None
        assert midpoint["minimum_corner_confidence"] == 0.99
        assert (
            len(dataset.lookup(geometry.geometry_id, OperatingPoint(1, 1e5))["corners"])
            == 2
        )
        json.dumps(midpoint, allow_nan=False)


@pytest.mark.parametrize(
    "point,status",
    [
        (OperatingPoint(-1, 2e5), "OUTSIDE_ENVELOPE"),
        (OperatingPoint(3, 2e5), "OUTSIDE_ENVELOPE"),
        (OperatingPoint(1, 50000), "OUTSIDE_ENVELOPE"),
        (OperatingPoint(1, 4e5, 0.25), "OUTSIDE_ENVELOPE"),
        (OperatingPoint(1, 2e5, xtr_upper=0.05), "CONDITION_MISMATCH"),
        (OperatingPoint(1, 2e5, n_crit=8), "CONDITION_MISMATCH"),
        (OperatingPoint(math.nan, 2e5), "INVALID_INPUT"),
        (OperatingPoint(1, -2e5), "INVALID_INPUT"),
    ],
)
def test_refuse_unsupported_queries(built, point, status):
    path, geometry, _ = built
    with PolarDataset(path) as dataset:
        r = dataset.lookup(geometry.geometry_id, point)
        assert r["status"] == status
        assert r["outputs"] is None
        assert r["reason"]
        json.dumps(r, allow_nan=False)


def test_unknown_geometry(built):
    with PolarDataset(built[0]) as dataset:
        r = dataset.lookup("not found", OperatingPoint(1, 2e5))
        assert r["status"] == "GEOMETRY_NOT_FOUND"


@pytest.mark.parametrize("failure", [False, True])
def test_unusable_nodes_not_interpolated(tmp_path, failure):
    path = tmp_path / "incomplete.sqlite3"
    g = section()
    bad = OperatingPoint(2, 4e5, 0.2)
    manifest = build_dataset(path, [g], GRID, SyntheticSolver(bad=bad, failure=failure))
    assert manifest["coverage"]["success"] == 7
    with PolarDataset(path) as dataset:
        result = dataset.lookup(g.geometry_id, OperatingPoint(1, 2e5, 0.1))
        assert result["status"] == "UNUSABLE_NODE"
        assert result["outputs"] is None
        assert any(
            c["status"] == ("SOLVER_ERROR" if failure else "LOW_CONFIDENCE")
            for c in result["corners"]
        )
        assert dataset.lookup(g.geometry_id, bad)["status"] == "UNUSABLE_NODE"
        assert (
            dataset.lookup(g.geometry_id, OperatingPoint(0, 1e5))["status"] == "EXACT"
        )


@pytest.mark.parametrize(
    "args",
    [
        ((), (1e5,), (0,)),
        ((0, 0), (1e5,), (0,)),
        ((1, 0), (1e5,), (0,)),
        ((True,), (1e5,), (0,)),
        ((0,), (-1,), (0,)),
        ((0,), (1e5,), (-0.1,)),
        ((math.inf,), (1e5,), (0,)),
    ],
)
def test_invalid_grids(args):
    with pytest.raises(DatasetError):
        PolarGrid(*args)


def test_out_of_solver_envelope_and_no_partial_file(tmp_path):
    path = tmp_path / "bad.sqlite3"
    with pytest.raises(DatasetError, match="outside"):
        build_dataset(
            path, [section()], PolarGrid((0,), (50000,), (0,)), SyntheticSolver()
        )
    assert not path.exists()
    with pytest.raises(DatasetError, match="duplicate"):
        build_dataset(path, [section(), section()], GRID, SyntheticSolver())
    with pytest.raises(DatasetError, match="synthetic only"):
        build_dataset(path, [section()], GRID, SyntheticSolver(available=False))
    assert not path.exists()


def test_mismatched_results_not_saved(tmp_path):
    class BadSolver(SyntheticSolver):
        def analyze_points(self, geometry, points):
            results = super().analyze_points(geometry, points)
            return (replace(results[0], conditions=points[-1]), *results[1:])

    path = tmp_path / "bad.sqlite3"
    with pytest.raises(DatasetError, match="identity or condition"):
        build_dataset(path, [section()], GRID, BadSolver())
    assert not path.exists()


@pytest.mark.parametrize("damage", ["payload", "missing", "manifest", "version"])
def test_corruption_detected(built, damage):
    path, _, _ = built
    with sqlite3.connect(path) as con:
        if damage == "payload":
            payload = json.loads(
                con.execute("SELECT payload FROM point LIMIT 1").fetchone()[0]
            )
            payload["outputs"]["cl"] += 0.1
            con.execute(
                "UPDATE point SET payload=? WHERE alpha_index=0", (json.dumps(payload),)
            )
        elif damage == "missing":
            con.execute("DELETE FROM point WHERE alpha_index=0")
        elif damage == "manifest":
            data = json.loads(con.execute("SELECT json FROM manifest").fetchone()[0])
            data["validation_status"] = "VALIDATED"
            con.execute("UPDATE manifest SET json=?", (json.dumps(data),))
        else:
            con.execute("PRAGMA user_version=99")
    with pytest.raises(DatasetError):
        with PolarDataset(path):
            pass


def test_reject_overwrite_and_deterministic_bundle(built, tmp_path):
    path, g, _ = built
    original = path.read_bytes()
    with pytest.raises(DatasetError, match="already exists"):
        build_dataset(path, [g], GRID, SyntheticSolver())
    bundle = tmp_path / "one.gz"
    bundle2 = tmp_path / "two.gz"
    report = compress_dataset(path, bundle)
    assert compress_dataset(path, bundle2) == report
    assert bundle.read_bytes() == bundle2.read_bytes()
    assert (
        report["compressed_sha256"] == hashlib.sha256(bundle.read_bytes()).hexdigest()
    )
    restored = tmp_path / "restored.sqlite3"
    with pytest.raises(DatasetError, match="SHA-256 mismatch"):
        unpack_dataset(bundle, restored, "0" * 64)
    assert not restored.exists()
    assert unpack_dataset(bundle, restored, report["compressed_sha256"]) == built[2]
    assert restored.read_bytes() == original
    with pytest.raises(DatasetError, match="already exists"):
        unpack_dataset(bundle, restored, report["compressed_sha256"])
    assert path.read_bytes() == original


def test_cli_inspect_and_lookup_without_solver(built, capsys):
    path, geometry, manifest = built
    assert main(["dataset", "inspect", str(path)]) == 0
    assert json.loads(capsys.readouterr().out)["dataset_id"] == manifest["dataset_id"]
    command = [
        "dataset",
        "lookup",
        str(path),
        "--geometry-id",
        geometry.geometry_id,
        "--alpha",
        "1",
        "--reynolds",
        "200000",
    ]
    assert main(command) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "INTERPOLATED"
    assert main(command + ["--mach", "0.4"]) == 2
    assert json.loads(capsys.readouterr().out)["status"] == "OUTSIDE_ENVELOPE"


def test_real_neuralfoil_exact_node(tmp_path):
    if os.environ.get("KUTTA_REQUIRE_NEURALFOIL"):
        assert NeuralFoilSolver().availability().available
    else:
        pytest.importorskip("neuralfoil")
    g = section("2412")
    solver = NeuralFoilSolver()
    path = tmp_path / "real.sqlite3"
    build_dataset(path, [g], GRID, solver)
    point = OperatingPoint(2, 4e5, 0.2)
    direct = solver.analyze(g, point)
    with PolarDataset(path) as dataset:
        result = dataset.lookup(g.geometry_id, point)
        assert result["status"] == "EXACT"
        assert result["solver"] == direct.solver.to_dict()
        for key in ("cl", "cd", "cm"):
            assert result["outputs"][key] == pytest.approx(getattr(direct.outputs, key))


def test_shared_schemas(built):
    from pathlib import Path

    import jsonschema

    root = Path(__file__).resolve().parents[2] / "schemas"
    path, g, manifest = built
    jsonschema.validate(
        manifest,
        json.loads((root / "polar-dataset-manifest-v1.schema.json").read_text()),
    )
    schema = json.loads((root / "polar-query-result-v1.schema.json").read_text())
    with PolarDataset(path) as dataset:
        for point in (
            OperatingPoint(1, 2e5, 0.1),
            OperatingPoint(0, 1e5),
            OperatingPoint(3, 1e5),
            OperatingPoint(math.nan, 1e5),
        ):
            jsonschema.validate(dataset.lookup(g.geometry_id, point), schema)


def test_bounded_decompression(built, tmp_path, monkeypatch):
    from kutta_core.datasets import bundle as bundle_module

    bundle = tmp_path / "transport.gz"
    report = compress_dataset(built[0], bundle)
    monkeypatch.setattr(bundle_module, "MAX_FILE_BYTES", bundle.stat().st_size + 1)
    destination = tmp_path / "oversize.sqlite3"
    with pytest.raises(DatasetError, match="decompressed dataset exceeds"):
        unpack_dataset(bundle, destination, report["compressed_sha256"])
    assert not destination.exists()


def test_multi_geometry_identity_and_coverage(tmp_path):
    a, b = section("0012"), section("2412")
    one, two = tmp_path / "one.sqlite3", tmp_path / "two.sqlite3"
    r = build_dataset(one, [a, b], GRID, SyntheticSolver())
    assert r == build_dataset(two, [b, a], GRID, SyntheticSolver())
    assert len(r["coverage_by_condition"]) == 4
    assert all(c["requested"] == c["success"] == 4 for c in r["coverage_by_condition"])
    assert r["coverage"]["requested"] == 16


def test_catalog_source_and_cli_build(tmp_path, monkeypatch, capsys):
    from kutta_core.airfoils.ingestion import import_provider
    from kutta_core.airfoils.naca import AnalyticalNacaProvider
    from kutta_core.datasets.sources import catalog_section

    catalog = tmp_path / "catalog.sqlite3"
    record_id = import_provider(
        catalog,
        AnalyticalNacaProvider("2412"),
        attribution="test attribution",
        license_name="test license",
    )["items"][0]["airfoil_id"]
    geometry = catalog_section(catalog, record_id)
    assert geometry.geometry_id == section("2412").geometry_id
    assert geometry.sources[0]["attribution"] == "test attribution"
    assert geometry.sources[0]["license"] == "test license"
    monkeypatch.setattr(
        "kutta_core.datasets.cli.NeuralFoilSolver", lambda _: SyntheticSolver()
    )
    destination = tmp_path / "catalog-polar.sqlite3"
    assert (
        main(
            [
                "dataset",
                "build",
                "--output",
                str(destination),
                "--db",
                str(catalog),
                "--airfoil-id",
                str(record_id),
                "--reynolds",
                "100000",
                "400000",
                "--alpha-min",
                "0",
                "--alpha-max",
                "2",
                "--alpha-step",
                "2",
            ]
        )
        == 0
    )
    r = json.loads(capsys.readouterr().out)
    assert r["geometries"][0]["geometry_id"] == geometry.geometry_id
    assert r["geometries"][0]["sources"][0]["license"] == "test license"
