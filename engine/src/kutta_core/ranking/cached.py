"""Explicit experimental ranking backed by one verified local polar dataset."""

from __future__ import annotations

from collections.abc import Sequence

from kutta_core.aero.base import SolverCapabilities
from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import (
    AnalysisStatus,
    AnalysisWarning,
    OperatingPoint,
    SectionOutputs,
    SectionResult,
    SolverInfo,
)
from kutta_core.aero.validation import Limit
from kutta_core.airfoils.geometry import GeometryError
from kutta_core.datasets.polar import AXES, FIXED, PolarDataset, contour_sha256
from kutta_core.mission.models import MissionInput
from kutta_core.ranking.engine import rank_mission
from kutta_core.ranking.models import Candidate, RankingInputError, RankingPolicy

CACHE_LIMITATIONS = (
    "EXPERIMENTAL cached ranking; no physical or interpolation accuracy guarantee.",
    "Only SUCCESS dataset nodes are usable; no live solver fallback.",
    "Interpolated confidence and transition locations are unavailable.",
    "Cached scores and eligibility can differ from direct solver calculations.",
    "No automatic selection of a production grid or dataset.",
)


class _CachedPolarSolver:
    """Adapt the read-only query contract without claiming a fresh solver call."""

    name = "CachedPolarDataset"
    adapter_version = "1"

    def __init__(self, dataset: PolarDataset):
        self.dataset = dataset
        manifest = dataset.manifest
        self.model = manifest["solver"]["model"]
        self.info = SolverInfo(
            self.name,
            str(manifest["dataset_schema_version"]),
            self.model,
            self.adapter_version,
            {"dataset_id": manifest["dataset_id"]},
        )
        grid = dataset.grid
        self.capabilities = SolverCapabilities(
            limits={
                **{
                    key: Limit(
                        getattr(grid, key)[0], getattr(grid, key)[-1], "stored grid"
                    )
                    for key in AXES
                },
                **{
                    key: Limit(
                        getattr(grid, key), getattr(grid, key), "fixed dataset setting"
                    )
                    for key in FIXED
                },
            },
            mach_treatment=manifest["solver_capabilities"]["mach_treatment"],
            provides_confidence=False,
            low_confidence_threshold=None,
            limitations=(
                *manifest["solver_capabilities"]["limitations"],
                *manifest["limitations"],
                *CACHE_LIMITATIONS,
            ),
        )

    def analyze(
        self, geometry: SectionGeometry, point: OperatingPoint
    ) -> SectionResult:
        return self.analyze_points(geometry, [point])[0]

    def analyze_points(
        self, geometry: SectionGeometry, points: Sequence[OperatingPoint]
    ) -> tuple[SectionResult, ...]:
        error = None
        try:
            geometry.validate()
            stored = self.dataset.geometries.get(geometry.geometry_id)
            contour_hash = contour_sha256(geometry)
            if stored is None:
                error = "GEOMETRY_NOT_FOUND: candidate is absent from dataset"
            elif stored["contour_sha256"] != contour_hash:
                error = (
                    "CONTOUR_MISMATCH: candidate contour differs from stored contour"
                )
        except GeometryError as exc:
            error = str(exc)

        def lookup(point):
            evidence = {
                "dataset_id": self.dataset.manifest["dataset_id"],
                "source_solver": self.dataset.manifest["solver"],
                "query_status": "INVALID_GEOMETRY",
                "validation_status": "NOT_ESTABLISHED",
            }
            warnings = (
                AnalysisWarning("experimental_cached_ranking", CACHE_LIMITATIONS[0]),
            )
            outputs = None
            status = AnalysisStatus.INVALID_GEOMETRY
            reason = error
            if not error:
                q = self.dataset.lookup(geometry.geometry_id, point)
                evidence.update(
                    query_status=q["status"],
                    minimum_corner_confidence=q["minimum_corner_confidence"],
                    corners=q["corners"],
                    stored_geometry=q["geometry"],
                )
                if q["status"] in ("EXACT", "INTERPOLATED"):
                    status, reason = AnalysisStatus.SUCCESS, None
                    outputs = SectionOutputs(
                        **{
                            k: q["outputs"][k]
                            for k in SectionOutputs.__dataclass_fields__
                        }
                    )
                    warnings += (
                        AnalysisWarning(
                            "cached_" + q["status"].lower(),
                            "Stored coefficients; not a new solver evaluation.",
                        ),
                    )
                    # Keep the contributing solver warnings, including limitations.
                    warnings += tuple(
                        AnalysisWarning(code, message)
                        for code, message in sorted(
                            {
                                (w["code"], w["message"])
                                for c in q["corners"]
                                for w in c["warnings"]
                            }
                        )
                    )
                else:
                    status = (
                        AnalysisStatus.INVALID_INPUT
                        if q["status"] == "INVALID_INPUT"
                        else AnalysisStatus.UNSUPPORTED_CONDITION
                    )
                    reason = f"{q['status']}: {q['reason']}"
            return SectionResult(
                status=status,
                geometry=geometry.identity(),
                solver=self.info,
                conditions=point,
                mach_treatment=self.capabilities.mach_treatment,
                outputs=outputs,
                failure_reason=reason,
                warnings=warnings,
                limitations=self.capabilities.limitations,
                preprocessing=evidence,
            )

        return tuple(lookup(point) for point in points)


def rank_cached_mission(
    mission: MissionInput,
    candidates: Sequence[Candidate],
    policy: RankingPolicy,
    dataset: PolarDataset,
) -> dict:
    """Compare using one dataset; caller must opt in to experimental estimates.

    The policy sweep must visit every stored angle within its range so it cannot
    skip an unavailable node or a reversal in the piecewise-linear lift curve.
    """
    grid = policy.validate()
    if policy.allow_low_confidence:
        raise RankingInputError("cached ranking cannot allow low-confidence nodes")
    if policy.constraints.min_confidence is not None:
        raise RankingInputError(
            "cached ranking cannot enforce point confidence on interpolated data"
        )
    if any(a not in grid for a in dataset.grid.alpha_deg if grid[0] < a < grid[-1]):
        raise RankingInputError(
            "cached ranking sweep must include every stored alpha knot in its range"
        )
    result = rank_mission(mission, candidates, policy, _CachedPolarSolver(dataset))
    result["limitations"] = [*result["limitations"], *CACHE_LIMITATIONS]
    result["cached_dataset"] = {
        "dataset_id": dataset.manifest["dataset_id"],
        "node_sha256": dataset.manifest["node_sha256"],
        "source_solver": dataset.manifest["solver"],
        "grid": dataset.manifest["grid"],
        "validation_status": "NOT_ESTABLISHED",
        "mode": "EXPERIMENTAL",
    }
    return result
