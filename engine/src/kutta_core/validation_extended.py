"""Phase 6B: fixed UIUC section screening and Ladson sensitivity diagnostics.

UIUC files are obtained separately and never downloaded by the engine.
The two-airfoil drag ordering study is not the multi-objective ranking engine.
"""

from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from kutta_core.aero import AeroSolver, AnalysisStatus, OperatingPoint, SectionGeometry
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import NACA_GENERATOR_VERSION, generate_naca_dat
from kutta_core.validation import (
    ALPHA_RANGE,
    CD_TOLERANCE,
    CL_TOLERANCE,
    CONDITIONS,
    GEOMETRY_OPTIONS,
    MODEL,
    SOURCE_SHA256,
    _summarize,
    load_ladson,
)

UIUC_CASE_ID = "uiuc-lsat-volume2-clean-drag-v1"
UIUC_SOURCE = "https://m-selig.ae.illinois.edu/pd.html"
MIRROR = "https://github.com/neel542/airfoil-research/blob/0245d11d57aa6f1b58d283d600b38aa231f9e788/data/uiuc_lsat/vol2/"
SECOND_MIRROR = "https://github.com/ThomasDavid0/AircraftDesign/blob/3e6d358cdd57bef00ef249fdaf2eea3fc6f9b3a3/src/acdesign/data/uiuc/"
UIUC_FILES = {
    "2414": {
        "sha256": "19db30f70ef27e8f14d9ac033cee382d2f311c8e3693b92809b0c2a8a422e090",
        "git_blob_sha": "0e20737b32814481ec266507974428f2f82b4639",
    },
    "2415": {
        "sha256": "b499cccc2eb097fbb778e75f7e7e3b2be93ff457a08e695650e396e52424e19f",
        "git_blob_sha": "22b7c6ec5e7d358c66584f82b977a44cb29d6fba",
    },
}
# The first nominal series is below NeuralFoil's Kutta minimum and is excluded.
NOMINAL_GROUPS = (60000, 100000, 200000, 300000)
UIUC_CONDITIONS = {"mach": 0.0, "n_crit": 9.0, "xtr_upper": 1.0, "xtr_lower": 1.0}
TARGETS = (0.3, 0.6, 0.9)
DRAG_TIE = 0.0001  # One drag count: exploratory indifference, not uncertainty.
# One factor at a time, predeclared. No variant is used to change production Kutta.
LADSON_VARIANTS = (
    ("baseline", "open", 0.05),
    ("closed_trailing_edge", "closed", 0.05),
    ("earlier_forced_transition", "open", 0.02),
    ("free_transition", "open", 1.0),
)


@dataclass(frozen=True)
class Sample:
    series: str
    source_line: int
    reynolds: float
    alpha_deg: float
    cl: float
    cd: float
    spanwise_cd: tuple[float, ...] = ()
    nominal_group: int | None = None


def _parse_uiuc(text: str, designation: str) -> tuple[Sample, ...]:
    """Parse the paired Cl/Cd DRG layout, not a separate lift sweep."""
    lines = [(i, line.strip()) for i, line in enumerate(text.splitlines(), 1)]
    lines = [(i, line) for i, line in lines if line]
    cursor = iter(lines)

    def take(pattern: str) -> re.Match[str]:
        try:
            number, value = next(cursor)
        except StopIteration as error:
            raise ValueError("unexpected end of UIUC DRG file") from error
        match = re.fullmatch(pattern, value)
        if not match:
            raise ValueError(f"invalid UIUC DRG header at line {number}: {value!r}")
        return match

    take(r"Airfoil: NACA " + re.escape(designation))
    take(r"Builder: .+")
    take(r"Comment: clean")
    take(r"Number of Reynolds #'s:")
    if int(take(r"(\d+)")[1]) != len(NOMINAL_GROUPS):
        raise ValueError("unexpected UIUC Reynolds series count")

    observations = []
    for nominal in NOMINAL_GROUPS:
        take(r"Average Reynolds #:")
        reynolds = int(take(r"(\d+)")[1])
        if not 0.9 * nominal <= reynolds <= 1.1 * nominal:
            raise ValueError("unexpected UIUC measured average Reynolds number")
        take(r"Number of angles of attack:")
        count = int(take(r"(\d+)")[1])
        if count != 11:
            raise ValueError("unexpected UIUC row count")
        take(r"alpha\s*/\s*Cl\s*/\s*Cd\s*/\s*Spanwise Cd's >>>")
        previous_alpha = -math.inf
        for _ in range(count):
            try:
                number, value = next(cursor)
                alpha, cl, cd, *spanwise = map(float, value.split())
            except (StopIteration, ValueError) as error:
                raise ValueError("invalid UIUC observation") from error
            if (
                len(spanwise) != 4
                or not all(math.isfinite(v) for v in (alpha, cl, cd, *spanwise))
                or min(cd, *spanwise) <= 0
                or alpha <= previous_alpha
            ):
                raise ValueError(f"invalid UIUC observation at line {number}")
            previous_alpha = alpha
            observations.append(
                Sample(
                    str(nominal),
                    number,
                    reynolds,
                    alpha,
                    cl,
                    cd,
                    tuple(spanwise),
                    nominal,
                )
            )
        take(r"Tabulated from data in file \S+ & reduced using program \S+")
    take(
        r"File naca"
        + re.escape(designation)
        + r"\.drg created on .+ using program FORMAT"
    )
    if next(cursor, None) is not None:
        raise ValueError("unexpected data after UIUC footer")
    return tuple(observations)


def load_uiuc(path: Path, designation: str) -> tuple[Sample, ...]:
    if designation not in UIUC_FILES:
        raise ValueError("unknown UIUC reference designation")
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != UIUC_FILES[designation]["sha256"]:
        raise ValueError(f"UIUC SHA-256 mismatch for {designation}")
    return _parse_uiuc(raw.decode("utf-8"), designation)


def _screen(
    samples: tuple[Sample, ...],
    designation: str,
    solver: AeroSolver,
    *,
    settings: dict[str, float],
    edge: str = "open",
    minimum_re: float = 1e5,
) -> dict[str, Any]:
    if solver.name != "NeuralFoil" or solver.model != MODEL:
        raise ValueError(f"screen requires NeuralFoil model {MODEL!r}")
    geometry_options = {**GEOMETRY_OPTIONS, "trailing_edge": edge}
    geometry = SectionGeometry.from_airfoil(
        parse_dat(generate_naca_dat(designation, **geometry_options))
    )

    def scope_reason(sample: Sample) -> str | None:
        if sample.reynolds < minimum_re:
            return "RE_BELOW_ADAPTER_MINIMUM"
        if not ALPHA_RANGE[0] <= sample.alpha_deg <= ALPHA_RANGE[1]:
            return "ALPHA_OUTSIDE_SCREEN"
        return None

    requested = [
        OperatingPoint(s.alpha_deg, s.reynolds, **settings)
        for s in samples
        if scope_reason(s) is None
    ]
    results = solver.analyze_points(geometry, requested)
    if len(results) != len(requested) or any(
        r.conditions != p or r.geometry != geometry.identity()
        for r, p in zip(results, requested, strict=True)
    ):
        raise ValueError("solver results do not match requested operating points")
    if results and any(r.solver != results[0].solver for r in results):
        raise ValueError("solver identity changed during comparison")
    iterator = iter(results)
    rows = []
    for sample in samples:
        reason = scope_reason(sample)
        row: dict[str, Any] = {
            "series": sample.series,
            "nominal_reynolds": sample.nominal_group,
            "average_reynolds": sample.reynolds,
            "source_line": sample.source_line,
            "alpha_deg": sample.alpha_deg,
            "measured": {"cl": sample.cl, "cd": sample.cd},
            "spanwise_cd": list(sample.spanwise_cd),
            "prediction": None,
            "error": None,
            "comparison_status": "OUTSIDE_SCOPE",
            "exclusion_reason": reason,
        }
        if reason is None:
            result = next(iterator)
            row["prediction"] = result.to_dict()
            row["comparison_status"] = "UNUSABLE"
            if result.outputs is not None:
                delta = {
                    "cl": result.outputs.cl - sample.cl,
                    "cd": result.outputs.cd - sample.cd,
                }
                row["error"] = delta
                if result.status is AnalysisStatus.SUCCESS:
                    row["comparison_status"] = (
                        "PASS"
                        if abs(delta["cl"]) <= CL_TOLERANCE
                        and abs(delta["cd"]) <= CD_TOLERANCE
                        else "FAIL"
                    )
        rows.append(row)
    summary = _summarize(rows)
    return {
        "geometry": {
            **geometry.identity(),
            "generator_version": NACA_GENERATOR_VERSION,
            **geometry_options,
        },
        "solver": results[0].solver.to_dict() if results else None,
        "settings": settings.copy(),
        "screen_status": (
            "INCOMPLETE"
            if summary["unusable"] or not summary["in_scope"]
            else "SCREEN_FAILED"
            if summary["failed"]
            else "SCREEN_PASSED"
        ),
        "summary": summary,
        "series": {
            key: _summarize([row for row in rows if row["series"] == key])
            for key in dict.fromkeys(s.series for s in samples)
        },
        "rows": rows,
    }


def _target_cd(
    rows: list[dict[str, Any]], target: float, *, predicted: bool
) -> float | None:
    """Interpolate only within the initial contiguous strictly rising branch."""
    previous: tuple[float, float] | None = None
    for row in rows:
        # Lowest angles excluded by declared scope do not form part of the branch.
        if row["comparison_status"] == "OUTSIDE_SCOPE":
            if previous is not None:
                break
            continue
        if predicted:
            if row["comparison_status"] not in ("PASS", "FAIL"):
                return None
            values = row["prediction"]["outputs"]
        else:
            values = row["measured"]
        cl, cd = values["cl"], values["cd"]
        if not (math.isfinite(cl) and math.isfinite(cd) and cd > 0):
            return None
        if previous is not None:
            low_cl, low_cd = previous
            if cl <= low_cl:
                return None
            if low_cl <= target <= cl:
                fraction = (target - low_cl) / (cl - low_cl)
                return low_cd + fraction * (cd - low_cd)
        elif target < cl:
            return None
        previous = (cl, cd)
    return None


def _ordering(a: float | None, b: float | None) -> str:
    if a is None or b is None:
        return "INSUFFICIENT_COVERAGE"
    if abs(a - b) <= DRAG_TIE:
        return "INDIFFERENT"
    return "2414" if a < b else "2415"


def _drag_ordering(reports: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    outcomes = []
    for nominal in NOMINAL_GROUPS[1:]:
        for target in TARGETS:
            measured, predicted = {}, {}
            for designation, report in reports.items():
                rows = [r for r in report["rows"] if r["nominal_reynolds"] == nominal]
                measured[designation] = _target_cd(rows, target, predicted=False)
                predicted[designation] = _target_cd(rows, target, predicted=True)
            m, p = (
                _ordering(measured["2414"], measured["2415"]),
                _ordering(predicted["2414"], predicted["2415"]),
            )
            outcomes.append(
                {
                    "nominal_reynolds": nominal,
                    "target_cl": target,
                    "measured_interpolated_cd": measured,
                    "predicted_interpolated_cd": predicted,
                    "measured_preference": m,
                    "predicted_preference": p,
                    "agreement": None if "INSUFFICIENT_COVERAGE" in (m, p) else m == p,
                }
            )
    return outcomes


def compare_uiuc(directory: Path, solver: AeroSolver) -> dict[str, Any]:
    """Compare two checksum-pinned clean cambered sections, locally."""
    reports = {}
    for designation in UIUC_FILES:
        filename = f"NACA{designation}.DRG"
        reports[designation] = _screen(
            load_uiuc(directory / filename, designation),
            designation,
            solver,
            settings=UIUC_CONDITIONS,
        )
    return {
        "report_schema_version": 1,
        "case_id": UIUC_CASE_ID,
        "validation_status": "NOT_ESTABLISHED",
        "screen_status": (
            "INCOMPLETE"
            if any(r["screen_status"] == "INCOMPLETE" for r in reports.values())
            else "SCREEN_FAILED"
            if any(r["screen_status"] == "SCREEN_FAILED" for r in reports.values())
            else "SCREEN_PASSED"
        ),
        "source": {
            "attribution": (
                "UIUC Low-Speed Airfoil Test program, "
                "Summary of Low-Speed Airfoil Data, Vol. 2"
            ),
            "publication_url": UIUC_SOURCE,
            "files": {
                f"NACA{d}.DRG": {
                    **metadata,
                    "mirror_url": MIRROR + f"NACA{d}.DRG",
                    "matching_mirror_url": SECOND_MIRROR + f"NACA{d}.DRG",
                }
                for d, metadata in UIUC_FILES.items()
            },
            "measurement_uncertainty": None,
            "classification": "published experimental measurements",
            "rights": "Local-only; see UIUC distribution conditions and notices.",
        },
        "criteria": {
            "alpha_range_deg": list(ALPHA_RANGE),
            "minimum_reynolds": 1e5,
            "absolute_cl_tolerance": CL_TOLERANCE,
            "absolute_cd_tolerance": CD_TOLERANCE,
            "required_coverage": 1.0,
            "units": {"alpha": "degrees", "cl": "dimensionless", "cd": "dimensionless"},
            "error_sign": "predicted minus measured",
            "basis": "Phase 6A exploratory coefficient thresholds, not uncertainty.",
            "drag_ordering_targets_cl": list(TARGETS),
            "drag_indifference_cd": DRAG_TIE,
        },
        "airfoils": reports,
        "summary": _summarize(
            [row for report in reports.values() for row in report["rows"]]
        ),
        "drag_ordering": _drag_ordering(reports),
        "limitations": [
            "Nominal analytical contours, not measured model coordinates.",
            "Mach=0 and Ncrit=9 assumed; clean does not prove transition location.",
            "Reynolds number is the average recorded for each DRG series.",
            "Spanwise drag variation is retained, not measurement uncertainty.",
            "Two related cambered sections only; no moment or full ranking validation.",
            "Drag ordering uses nearby nominal Re groups, not identical measured Re.",
            "Linear interpolation at fixed lift on rising branch; no extrapolation.",
            "Low confidence excluded; indifference band is not uncertainty.",
        ],
    }


def ladson_sensitivity(path: Path, solver: AeroSolver) -> dict[str, Any]:
    """One-factor-at-a-time diagnostics on the original (not independent) data."""
    samples = tuple(
        Sample(o.series, o.source_line, CONDITIONS["reynolds"], o.alpha_deg, o.cl, o.cd)
        for o in load_ladson(path)
    )
    reports = {}
    for name, edge, trip in LADSON_VARIANTS:
        settings = {
            key: value for key, value in CONDITIONS.items() if key != "reynolds"
        } | {"xtr_upper": trip, "xtr_lower": trip}
        reports[name] = _screen(samples, "0012", solver, settings=settings, edge=edge)
    return {
        "report_schema_version": 1,
        "case_id": "ladson-naca0012-sensitivity-v1",
        "validation_status": "NOT_ESTABLISHED",
        "source": {
            "sha256": SOURCE_SHA256,
            "publication": "C. L. Ladson, NASA TM 4074 (1988)",
            "publication_url": "https://ntrs.nasa.gov/citations/19880019495",
            "base_case": "ladson-naca0012-tripped-v1",
            "measurement_uncertainty": None,
            "classification": "published experimental measurements",
        },
        "criteria": {
            "alpha_range_deg": list(ALPHA_RANGE),
            "absolute_cl_tolerance": CL_TOLERANCE,
            "absolute_cd_tolerance": CD_TOLERANCE,
            "required_coverage": 1.0,
        },
        "purpose": "Diagnostic sensitivity only; no variant selected or calibrated.",
        "limitations": [
            "Reuses Phase 6A measurements; not independent validation.",
            "Analytical geometry/trip variants may not match the actual tunnel model.",
            "Low confidence is not accepted as passing; metrics exclude unusable rows.",
        ],
        "variants": reports,
    }
