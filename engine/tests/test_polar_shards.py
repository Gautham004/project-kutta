"""Verified shard generation, resume and isolation; synthetic solver only."""

import json
import sqlite3
from copy import deepcopy
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator
from test_datasets import GRID, SyntheticSolver

from kutta_core.aero import OperatingPoint
from kutta_core.airfoils.catalog import audit_catalog
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.naca import AnalyticalNacaProvider
from kutta_core.datasets.bundle import file_sha256
from kutta_core.datasets.polar import DatasetError, _digest, build_dataset
from kutta_core.datasets.shards import (
    build_shards,
    create_plan,
    inspect_shards,
    load_plan,
    lookup_shards,
    write_plan,
)
from kutta_core.datasets.sources import catalog_section


@pytest.fixture
def catalog(tmp_path):
    db = tmp_path / "catalog.sqlite3"
    for name in ("0012", "2412", "4412"):
        import_provider(db, AnalyticalNacaProvider(name))
    return db, audit_catalog(db)["candidate_airfoil_ids"]


@pytest.fixture
def planned(catalog, tmp_path):
    db, ids = catalog
    directory = tmp_path / "shards"
    directory.mkdir()
    plan = create_plan(db, ids, GRID, SyntheticSolver(), shard_nodes=16)
    return db, plan, directory


def test_plan_deterministic_and_read_only(catalog, tmp_path):
    db, ids = catalog
    before = file_sha256(db)
    plan = create_plan(db, ids, GRID, SyntheticSolver(), shard_nodes=16)
    assert plan == create_plan(db, ids[::-1], GRID, SyntheticSolver(), shard_nodes=16)
    assert plan == create_plan(db, None, GRID, SyntheticSolver(), shard_nodes=16)
    assert file_sha256(db) == before
    path = tmp_path / "plan.json"
    write_plan(path, plan)
    assert load_plan(path) == plan
    schema = (
        Path(__file__).resolve().parents[2] / "schemas/polar-shard-plan-v1.schema.json"
    )
    Draft202012Validator(json.loads(schema.read_text())).validate(plan)
    with pytest.raises(DatasetError, match="already exists"):
        write_plan(path, plan)
    plan["shard_node_limit"] += 1
    path.write_text(json.dumps(plan))
    with pytest.raises(DatasetError, match="identity"):
        load_plan(path)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"shard_nodes": 7},
        {"shard_nodes": 200001},
        {"total_node_budget": 23},
        {"total_node_budget": 20000001},
    ],
)
def test_plan_node_budgets(catalog, kwargs):
    db, ids = catalog
    with pytest.raises(DatasetError):
        create_plan(db, ids, GRID, SyntheticSolver(), **kwargs)


@pytest.mark.parametrize("ids", [[1, 1], [999], [], [True]])
def test_invalid_selection(catalog, ids):
    with pytest.raises(DatasetError):
        create_plan(catalog[0], ids, GRID, SyntheticSolver())


def test_resume_and_lookup(planned):
    db, plan, directory = planned
    before = file_sha256(db)
    status = inspect_shards(plan, directory)
    assert status["missing_shards"] == 2 and status["stored_node_coverage"] is None
    first = build_shards(plan, db, directory, SyntheticSolver())
    assert first["new_shards"] == 1 and first["stored_nodes"] == 16
    assert first["requested_nodes"] == 24 and not first["complete"]
    already = directory / first["shards"][0]["filename"]
    checksum = file_sha256(already)
    last = plan["geometries"][-1]["geometry_id"]
    with pytest.raises(DatasetError, match="required shard missing"):
        lookup_shards(plan, directory, last, OperatingPoint(1, 2e5, 0.1))
    second = build_shards(plan, db, directory, SyntheticSolver())
    assert second["complete"] and second["successful_nodes"] == 24
    assert second["stored_status_counts"] == {"SUCCESS": 24}
    assert file_sha256(already) == checksum
    assert build_shards(plan, db, directory, SyntheticSolver())["new_shards"] == 0
    assert file_sha256(db) == before
    for g in plan["geometries"]:
        q = lookup_shards(
            plan, directory, g["geometry_id"], OperatingPoint(1, 2e5, 0.1)
        )
        assert q["status"] == "INTERPOLATED"
        assert q["outputs"]["cl"] == pytest.approx(0.4)
        assert (
            lookup_shards(plan, directory, g["geometry_id"], OperatingPoint(100, 2e5))[
                "status"
            ]
            == "OUTSIDE_ENVELOPE"
        )


def test_invalid_shard_detected_and_not_overwritten(planned):
    db, plan, directory = planned
    first = build_shards(plan, db, directory, SyntheticSolver())
    path = directory / first["shards"][0]["filename"]
    with sqlite3.connect(path) as conn:
        conn.execute("UPDATE point SET payload='{}'")
    checksum = file_sha256(path)
    report = inspect_shards(plan, directory)
    assert report["invalid_shards"] == 1 and report["missing_shards"] == 1
    with pytest.raises(DatasetError, match="invalid existing"):
        build_shards(plan, db, directory, SyntheticSolver())
    assert file_sha256(path) == checksum
    with pytest.raises(DatasetError):
        lookup_shards(
            plan,
            directory,
            plan["geometries"][0]["geometry_id"],
            OperatingPoint(1, 2e5),
        )


def test_valid_but_wrong_dataset_rejected(planned):
    db, plan, directory = planned
    path = directory / inspect_shards(plan, directory)["shards"][0]["filename"]
    g = catalog_section(db, plan["geometries"][-1]["airfoil_id"])
    build_dataset(path, [g], GRID, SyntheticSolver())
    assert inspect_shards(plan, directory)["invalid_shards"] == 1
    with pytest.raises(DatasetError, match="pinned shard"):
        lookup_shards(
            plan,
            directory,
            plan["geometries"][0]["geometry_id"],
            OperatingPoint(1, 2e5),
        )


def test_resume_refuses_changed_solver_and_catalog(planned):
    db, plan, directory = planned
    other = SyntheticSolver()
    other.model = "changed"
    with pytest.raises(DatasetError, match="solver"):
        build_shards(plan, db, directory, other)
    with sqlite3.connect(db) as conn:
        conn.execute("UPDATE airfoil_sources SET file_checksum='bad'")
    with pytest.raises(DatasetError, match="not audit-ready"):
        build_shards(plan, db, directory, SyntheticSolver())
    assert not list(directory.iterdir())


def test_failure_nodes_remain_failures(planned):
    db, plan, directory = planned
    bad = OperatingPoint(2, 4e5, 0.2)
    report = build_shards(
        plan, db, directory, SyntheticSolver(bad=bad), max_new_shards=2
    )
    assert report["complete"]
    assert report["stored_status_counts"] == {"LOW_CONFIDENCE": 3, "SUCCESS": 21}
    assert (
        lookup_shards(
            plan,
            directory,
            plan["geometries"][0]["geometry_id"],
            OperatingPoint(1, 2e5, 0.1),
        )["status"]
        == "UNUSABLE_NODE"
    )


def test_recomputed_plan_digest_cannot_bypass_structural_bounds(planned):
    _, plan, directory = planned
    for field, value in (
        ("shard_node_limit", 1),
        ("total_node_budget", 1),
        ("geometries", []),
    ):
        broken = deepcopy(plan)
        del broken["plan_id"]
        broken[field] = value
        broken["plan_id"] = _digest(broken)
        with pytest.raises(DatasetError, match="bounds"):
            inspect_shards(broken, directory)


def test_symlink_shard_refused(planned, tmp_path):
    db, plan, directory = planned
    row = inspect_shards(plan, directory)["shards"][0]
    (directory / row["filename"]).symlink_to(tmp_path / "missing")
    assert inspect_shards(plan, directory)["invalid_shards"] == 1
    with pytest.raises(DatasetError, match="invalid existing"):
        build_shards(plan, db, directory, SyntheticSolver())


def test_interruption_between_shards_resumes(planned, monkeypatch):
    from kutta_core.datasets import shards

    db, plan, directory = planned
    actual_builder = shards.build_dataset
    calls = 0

    def interrupted(*args):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise KeyboardInterrupt
        return actual_builder(*args)

    monkeypatch.setattr(shards, "build_dataset", interrupted)
    with pytest.raises(KeyboardInterrupt):
        build_shards(plan, db, directory, SyntheticSolver(), max_new_shards=2)
    report = inspect_shards(plan, directory)
    assert report["verified_shards"] == 1 and report["missing_shards"] == 1
    monkeypatch.setattr(shards, "build_dataset", actual_builder)
    assert build_shards(plan, db, directory, SyntheticSolver())["complete"]


def test_cli_planning_resume_lookup_and_errors(catalog, tmp_path, capsys, monkeypatch):
    from kutta_core.cli import main
    from kutta_core.datasets import cli

    db, _ = catalog
    monkeypatch.setattr(cli, "NeuralFoilSolver", lambda _model: SyntheticSolver())
    plan_path = tmp_path / "plan.json"
    directory = tmp_path / "shards"
    directory.mkdir()
    args = [
        "dataset",
        "plan-shards",
        "--db",
        str(db),
        "--output",
        str(plan_path),
        "--all-ready",
        "--reynolds",
        "100000",
        "400000",
        "--mach",
        "0",
        "0.2",
        "--alpha-min",
        "0",
        "--alpha-max",
        "2",
        "--alpha-step",
        "2",
        "--shard-nodes",
        "16",
    ]
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["shard_count"] == 2
    plan = load_plan(plan_path)
    args = [
        "dataset",
        "build-shards",
        str(plan_path),
        "--db",
        str(db),
        "--directory",
        str(directory),
    ]
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["missing_shards"] == 1
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["complete"]
    query = [
        "dataset",
        "lookup-shards",
        str(plan_path),
        "--directory",
        str(directory),
        "--geometry-id",
        plan["geometries"][0]["geometry_id"],
        "--alpha",
        "1",
        "--reynolds",
        "200000",
        "--mach",
        "0.1",
    ]
    assert main(query) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "INTERPOLATED"
    assert main([*query, "--alpha", "100"]) == 2
    assert json.loads(capsys.readouterr().out)["status"] == "OUTSIDE_ENVELOPE"
