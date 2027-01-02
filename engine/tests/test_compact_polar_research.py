"""Exercise the research-only compact representation without changing v1 APIs."""

import sqlite3
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import pytest
from test_datasets import GRID, SyntheticSolver, section

from kutta_core.datasets.bundle import file_sha256
from kutta_core.datasets.polar import DatasetError, PolarDataset, build_dataset


def compact_module():
    path = (
        Path(__file__).resolve().parents[2] / "verification/benchmarks/compact_polar.py"
    )
    spec = spec_from_file_location("compact_polar", path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_exact_logical_roundtrip_with_unusable_nodes(tmp_path):
    module = compact_module()
    source = tmp_path / "source.sqlite3"
    compact = tmp_path / "compact.sqlite3"
    g = section()
    manifest = build_dataset(
        source,
        [g, section("2412")],
        GRID,
        SyntheticSolver(bad=GRID.point(1, 1, 1)),
    )
    before = file_sha256(source)
    report = module.compact_prototype(source, compact)
    assert report["nodes_checked"] == 16
    assert report["node_sha256"] == manifest["node_sha256"]
    assert manifest["coverage"]["status_counts"] == {"LOW_CONFIDENCE": 2, "SUCCESS": 14}
    assert file_sha256(source) == before
    with pytest.raises(DatasetError, match="unsupported polar"):
        PolarDataset(compact)
    with pytest.raises(DatasetError, match="already exists"):
        module.compact_prototype(source, compact)
    with PolarDataset(source) as original, sqlite3.connect(compact) as conn:
        assert module.verify_compact(original, conn) == 16
        conn.execute("UPDATE point SET outputs_json='null'")
        with pytest.raises(DatasetError, match="node differs"):
            module.verify_compact(original, conn)
