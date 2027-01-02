"""The verification screen itself must not pass missing or unusable comparisons."""

import runpy
from pathlib import Path

import pytest

BENCHMARK = (
    Path(__file__).resolve().parents[2] / "verification/benchmarks/grid_resolution.py"
)


@pytest.fixture(scope="module")
def bench():
    return runpy.run_path(str(BENCHMARK))


def test_nested_grids_and_independent_queries(bench):
    coarse, medium, fine = (bench["grid_for"](d) for d in (1, 2, 4))
    for attr in ("alpha_deg", "reynolds", "mach"):
        assert (
            set(getattr(coarse, attr))
            < set(getattr(medium, attr))
            < set(getattr(fine, attr))
        )
    assert [grid.node_count for grid in (coarse, medium, fine)] == [306, 1815, 12285]
    sets = []
    for fractions in bench["QUERY_FRACTIONS"].values():
        queries = bench["independent_queries"](fractions)
        assert len(queries) == len(set(queries)) == 160
        sets.append(set(queries))
        for point in queries:
            for attr in ("alpha_deg", "reynolds", "mach"):
                axis = getattr(fine, attr)
                value = getattr(point, attr)
                assert axis[0] < value < axis[-1] and value not in axis
    assert not sets[0] & sets[1]


def test_screen_requires_coverage_and_no_false_accepts(bench):
    okay = {
        "direct": "SUCCESS",
        "cached": "INTERPOLATED",
        "error": {"cl": 0.001, "cd": 0.00001, "cm": 0.001},
    }
    miss = {"direct": "SUCCESS", "cached": "UNUSABLE_NODE", "error": None}
    false_accept = {"direct": "LOW_CONFIDENCE", "cached": "INTERPOLATED", "error": None}
    assert bench["summarize"]([])["screen"] == "FAIL"
    assert bench["summarize"]([miss])["screen"] == "FAIL"
    assert bench["summarize"]([okay])["screen"] == "PASS"
    assert bench["summarize"]([okay] + [miss])["screen"] == "FAIL"
    assert bench["summarize"]([okay] * 10 + [false_accept])["screen"] == "FAIL"
    bad = {**okay, "error": {"cl": 0.02, "cd": 0, "cm": 0}}
    assert bench["summarize"]([okay] + [bad])["screen"] == "FAIL"
