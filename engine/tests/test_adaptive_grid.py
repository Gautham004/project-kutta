"""Experimental grid selection tests; synthetic predictions verify software."""

from dataclasses import replace
from pathlib import Path

import pytest
from test_datasets import GRID, SyntheticSolver, section

from kutta_core.aero import OperatingPoint
from kutta_core.datasets.adaptive import (
    CRITERIA,
    StudyCache,
    compare_probe,
    grid_family,
    grid_points,
    interpolated_coefficients,
    select_grid,
    summarize,
)
from kutta_core.datasets.polar import (
    DatasetError,
    PolarDataset,
    PolarGrid,
    build_dataset,
)

TRAINING = (OperatingPoint(0.33, 1.6e5, 0.07), OperatingPoint(1.71, 3.1e5, 0.13))


def test_family_nested_axis_order_and_bounds():
    candidates = grid_family(GRID)
    assert len(candidates) == 27
    assert candidates[0].grid == GRID
    assert candidates[-1].divisions == (4, 4, 4)
    fine = candidates[-1].grid
    assert fine.node_count == 125
    for c in candidates:
        for name in ("alpha_deg", "reynolds", "mach"):
            axis, finest = getattr(c.grid, name), getattr(fine, name)
            assert set(axis) <= set(finest)
            assert axis[0] == finest[0] and axis[-1] == finest[-1]
    assert list(candidates) == sorted(
        candidates, key=lambda c: (c.grid.node_count, c.divisions)
    )


def test_family_rejects_singleton_and_oversized():
    with pytest.raises(DatasetError, match="two knots"):
        grid_family(PolarGrid((0,), (1e5, 2e5), (0, 0.1)))
    # 11^3 base nodes would exceed 200,000 only for 16^3 -> 61^3.
    dense = PolarGrid(
        tuple(range(16)),
        tuple(1e5 + i * 1e4 for i in range(16)),
        tuple(i / 100 for i in range(16)),
    )
    with pytest.raises(DatasetError, match="node limit"):
        grid_family(dense)


def test_linear_solver_selects_smallest_and_reuses_nodes(tmp_path):
    g = section()
    cache = StudyCache(SyntheticSolver(), g)
    result = select_grid(cache, GRID, TRAINING)
    chosen = result["selected"]
    assert result["selection_status"] == "TRAINING_PASS"
    assert chosen.divisions == (1, 1, 1)
    assert result["training_and_node_calls"] == GRID.node_count + len(TRAINING)
    assert len(result["attempts"]) == 1
    count = cache.predictions
    path = tmp_path / "adaptive.sqlite3"
    build_dataset(path, [g], chosen.grid, cache)
    assert cache.predictions == count
    with PolarDataset(path) as ds:
        for p in (*TRAINING, *grid_points(GRID)):
            actual = ds.lookup(g.geometry_id, p)
            status, coefficients = interpolated_coefficients(GRID, cache.results, p)
            assert actual["status"] == status
            assert coefficients == {k: actual["outputs"][k] for k in ("cl", "cd", "cm")}
    fine = grid_family(GRID)[-1].grid
    cache.analyze_points(g, grid_points(fine))
    assert cache.predictions == fine.node_count + len(TRAINING)
    with pytest.raises(DatasetError, match="one geometry"):
        cache.analyze_points(section("2412"), TRAINING)


def test_low_confidence_corner_refused_and_no_extrapolation():
    g = section()
    bad = GRID.point(1, 1, 1)
    cache = StudyCache(SyntheticSolver(bad=bad), g)
    cache.analyze_points(g, grid_points(GRID))
    assert interpolated_coefficients(GRID, cache.results, bad) == (
        "UNUSABLE_NODE",
        None,
    )
    assert interpolated_coefficients(GRID, cache.results, TRAINING[0]) == (
        "UNUSABLE_NODE",
        None,
    )
    assert interpolated_coefficients(
        GRID, cache.results, OperatingPoint(3, 2e5, 0.1)
    ) == ("OUTSIDE_ENVELOPE", None)
    assert interpolated_coefficients(
        GRID, cache.results, replace(TRAINING[0], n_crit=8)
    ) == ("CONDITION_MISMATCH", None)
    assert interpolated_coefficients(GRID, {}, TRAINING[0]) == ("UNUSABLE_NODE", None)


@pytest.mark.parametrize(
    "points",
    [
        (),
        (TRAINING[0], TRAINING[0]),
        (OperatingPoint(0.5, 1.6e5, 0.07),),
        (OperatingPoint(-0.1, 1.6e5, 0.07),),
        (replace(TRAINING[0], n_crit=8),),
    ],
)
def test_training_rejects_bad_queries(points):
    cache = StudyCache(SyntheticSolver(), section())
    with pytest.raises(DatasetError):
        select_grid(cache, GRID, points)
    assert cache.predictions == 0


def test_no_direct_success_does_not_choose_a_grid():
    g = section()
    cache = StudyCache(SyntheticSolver(bad=TRAINING[0]), g)
    result = select_grid(cache, GRID, TRAINING[:1])
    assert result["selected"] is None
    assert result["selection_status"] == "NO_TRAINING_PASS"
    assert result["attempts"] == []
    assert result["training_and_node_calls"] == 1


def test_false_accept_and_error_exceedance_fail_screen():
    g = section()
    solver = SyntheticSolver(bad=TRAINING[0])
    bad, good = solver.analyze_points(g, TRAINING)
    output = {k: getattr(good.outputs, k) for k in ("cl", "cd", "cm")}
    valid = compare_probe("INTERPOLATED", output, good)
    false_accept = compare_probe("INTERPOLATED", output, bad)
    assert summarize([valid])["screen"] == "PASS"
    mixed = summarize([valid, false_accept])
    assert mixed["false_accepts"] == 1 and mixed["screen"] == "FAIL"
    off = compare_probe("INTERPOLATED", {**output, "cl": output["cl"] + 0.016}, good)
    assert summarize([off])["threshold_exceedances"]["cl"] == 1
    assert summarize([off])["screen"] == "FAIL"
    assert summarize([])["screen"] == "FAIL"


def test_research_thresholds_match_phase7b():
    # Import the benchmark from its own folder without changing production APIs.
    from importlib.util import module_from_spec, spec_from_file_location

    path = (
        Path(__file__).resolve().parents[2]
        / "verification/benchmarks/grid_resolution.py"
    )
    spec = spec_from_file_location("phase7b_benchmark", path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    assert CRITERIA == module.CRITERIA
    assert grid_family(module.COARSE)[-1].grid == module.grid_for(4)
