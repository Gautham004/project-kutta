"""Initial Phase 6 experimental comparison: NASA TM 4074, NACA 0012.

This is a fixed, versioned screening protocol, not a solver certification.
The curated source file is checked byte-for-byte before comparison.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from kutta_core.aero import AeroSolver, AnalysisStatus, OperatingPoint, SectionGeometry
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import NACA_GENERATOR_VERSION, generate_naca_dat

CASE_ID = "ladson-naca0012-tripped-v1"
SOURCE_SHA256 = "78cd2f6aa4968e80f44cbf6c96f699bd9c6e45681d958ec528a10cf72ed23357"
SOURCE_COMMIT = "20a39f549dbff988a6accc421ac84dafc4487695"
SOURCE_PATH = "NACA0012_validation/CLCD_Ladson_expdata.dat"
SERIES_COUNTS = {"80 grit": 17, "120 grit": 18, "180 grit": 18}
ALPHA_RANGE = (-4.1, 12.0)
CL_TOLERANCE = 0.05
CD_TOLERANCE = 0.002
MODEL = "large"
GEOMETRY_OPTIONS = {"points": 201, "spacing": "cosine", "trailing_edge": "open"}
CONDITIONS = {
    "reynolds": 6e6,
    "mach": 0.15,
    "n_crit": 9.0,
    "xtr_upper": 0.05,
    "xtr_lower": 0.05,
}
LIMITATIONS = (
    "One nominal geometry, Reynolds number and Mach number; no extrapolation.",
    "Analytical nominal open-edge NACA 0012, not the measured tunnel contour.",
    "Nominal test conditions, not per-run measured Reynolds or Mach numbers.",
    "Transition at 5% chord approximates grit strips; grit size and roughness "
    "drag are not modeled separately. Ncrit=9 is an assumption.",
    "Measurement uncertainty is not supplied with the curated data file.",
    "Only lift and drag are compared; no moment, transition or ranking validation.",
    "Angles outside the predeclared screen are retained but not predicted.",
    "Re=6e6 exceeds the adapter's published XFOIL comparison range (up to 5e6).",
    "Passing the project screening tolerances does not establish physical validity.",
)


@dataclass(frozen=True)
class Observation:
    series: str
    source_line: int
    alpha_deg: float
    cl: float
    cd: float


def load_ladson(path: Path) -> tuple[Observation, ...]:
    """Load the immutable experimental file, preserving each source row."""
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA256:
        raise ValueError("Ladson reference SHA-256 mismatch")
    return _parse_ladson(raw.decode("utf-8"))


def _parse_ladson(text: str) -> tuple[Observation, ...]:
    observations = []
    series = None
    seen = set()
    for line_number, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line == 'variables="alpha, deg","cl","cd"':
            continue
        if match := re.fullmatch(r'zone, t="([^"]+)"', line):
            series = match[1]
            if series not in SERIES_COUNTS or series in seen:
                raise ValueError(f"invalid series at line {line_number}")
            seen.add(series)
            continue
        if series is None:
            raise ValueError(f"missing series at line {line_number}")
        try:
            alpha, cl, cd = map(float, line.split())
        except ValueError as error:
            raise ValueError(f"invalid observation at line {line_number}") from error
        if not all(math.isfinite(v) for v in (alpha, cl, cd)) or cd <= 0:
            raise ValueError(f"invalid coefficients at line {line_number}")
        observations.append(Observation(series, line_number, alpha, cl, cd))
    if Counter(o.series for o in observations) != SERIES_COUNTS:
        raise ValueError("unexpected Ladson series counts")
    return tuple(observations)


def _in_scope(observation: Observation) -> bool:
    return ALPHA_RANGE[0] <= observation.alpha_deg <= ALPHA_RANGE[1]


def _metrics(errors: list[float]) -> dict[str, Any]:
    if not errors:
        return {"count": 0, "bias": None, "mae": None, "rmse": None, "max_abs": None}
    count = len(errors)
    return {
        "count": count,
        "bias": math.fsum(errors) / count,
        "mae": math.fsum(abs(e) for e in errors) / count,
        "rmse": math.sqrt(math.fsum(e * e for e in errors) / count),
        "max_abs": max(abs(e) for e in errors),
    }


def _summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    statuses = Counter(r["comparison_status"] for r in rows)
    eligible = statuses["PASS"] + statuses["FAIL"]
    scoped = len(rows) - statuses["OUTSIDE_SCOPE"]
    accepted = [r for r in rows if r["comparison_status"] in ("PASS", "FAIL")]
    return {
        "observations": len(rows),
        "in_scope": scoped,
        "outside_scope": statuses["OUTSIDE_SCOPE"],
        "eligible": eligible,
        "coverage": eligible / scoped if scoped else None,
        "passed": statuses["PASS"],
        "failed": statuses["FAIL"],
        "unusable": statuses["UNUSABLE"],
        "cl": {
            **_metrics([r["error"]["cl"] for r in accepted]),
            "within_tolerance": sum(
                abs(r["error"]["cl"]) <= CL_TOLERANCE for r in accepted
            ),
        },
        "cd": {
            **_metrics([r["error"]["cd"] for r in accepted]),
            "within_tolerance": sum(
                abs(r["error"]["cd"]) <= CD_TOLERANCE for r in accepted
            ),
        },
    }


def compare_ladson(path: Path, solver: AeroSolver) -> dict[str, Any]:
    """Compare the pinned dataset with one fixed-model section solver.

    Every observation is retained. Only SUCCESS predictions count toward the
    screening criteria/metrics; low-confidence predictions remain diagnostic.
    No interpolation or tuning is done, and no validated flag is set.
    """
    observations = load_ladson(path)
    if solver.name != "NeuralFoil" or solver.model != MODEL:
        raise ValueError(f"{CASE_ID} requires NeuralFoil model {MODEL!r}")
    geometry = SectionGeometry.from_airfoil(
        parse_dat(generate_naca_dat("0012", **GEOMETRY_OPTIONS))
    )
    scoped = [o for o in observations if _in_scope(o)]
    points = [OperatingPoint(o.alpha_deg, **CONDITIONS) for o in scoped]
    predictions = solver.analyze_points(geometry, points)
    if len(predictions) != len(points) or any(
        result.conditions != point or result.geometry != geometry.identity()
        for point, result in zip(points, predictions, strict=True)
    ):
        raise ValueError("solver results do not match requested operating points")
    iterator = iter(predictions)
    rows = []
    for observation in observations:
        row: dict[str, Any] = {
            "series": observation.series,
            "source_line": observation.source_line,
            "alpha_deg": observation.alpha_deg,
            "measured": {"cl": observation.cl, "cd": observation.cd},
            "prediction": None,
            "error": None,
            "comparison_status": "OUTSIDE_SCOPE",
        }
        if _in_scope(observation):
            result = next(iterator)
            row["prediction"] = result.to_dict()
            row["comparison_status"] = "UNUSABLE"
            if result.outputs is not None:
                error = {
                    "cl": result.outputs.cl - observation.cl,
                    "cd": result.outputs.cd - observation.cd,
                }
                row["error"] = error
                if result.status is AnalysisStatus.SUCCESS and all(
                    math.isfinite(e) for e in error.values()
                ):
                    row["comparison_status"] = (
                        "PASS"
                        if abs(error["cl"]) <= CL_TOLERANCE
                        and abs(error["cd"]) <= CD_TOLERANCE
                        else "FAIL"
                    )
        rows.append(row)
    summary = _summarize(rows)
    status = (
        "INCOMPLETE"
        if summary["unusable"] or not summary["in_scope"]
        else "SCREEN_FAILED"
        if summary["failed"]
        else "SCREEN_PASSED"
    )
    return {
        "report_schema_version": 1,
        "case_id": CASE_ID,
        "screen_status": status,
        "validation_status": "NOT_ESTABLISHED",
        "source": {
            "publication": "C. L. Ladson, NASA TM 4074 (1988)",
            "publication_url": "https://ntrs.nasa.gov/citations/19880019495",
            "curation_url": "https://tmbwg.github.io/turbmodels/naca0012_val.html",
            "data_url": (
                f"https://github.com/TMBWG/turbmodels/blob/{SOURCE_COMMIT}/"
                f"{SOURCE_PATH}"
            ),
            "git_blob_sha": "336d2e1bebb65a9613d65a2d36d9d942bd745acf",
            "sha256": SOURCE_SHA256,
            "original_rights": "US government work; public use permitted per NTRS",
            "curation_license": "CC0-1.0",
            "measurement_uncertainty": None,
            "classification": "published experimental measurements",
        },
        "geometry": {
            **geometry.identity(),
            "generator_version": NACA_GENERATOR_VERSION,
            **GEOMETRY_OPTIONS,
        },
        "solver": predictions[0].solver.to_dict() if predictions else None,
        "conditions": CONDITIONS.copy(),
        "criteria": {
            "alpha_range_deg": list(ALPHA_RANGE),
            "absolute_cl_tolerance": CL_TOLERANCE,
            "absolute_cd_tolerance": CD_TOLERANCE,
            "required_coverage": 1.0,
            "require_all_eligible_points_pass": True,
            "units": {"alpha": "degrees", "cl": "dimensionless", "cd": "dimensionless"},
            "basis": "Project exploratory absolute-error thresholds, not uncertainty",
            "error_sign": "predicted minus measured",
        },
        "summary": summary,
        "series": {
            series: _summarize([r for r in rows if r["series"] == series])
            for series in SERIES_COUNTS
        },
        "limitations": list(LIMITATIONS),
        "rows": rows,
    }
