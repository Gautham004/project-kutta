"""Conservative target-lift matching followed by deterministic utility scoring."""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import asdict, replace
from typing import Any, Protocol

from kutta_core.aero.base import SolverCapabilities
from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import AnalysisStatus, OperatingPoint, SectionResult
from kutta_core.aero.validation import check_conditions
from kutta_core.airfoils.geometry import GeometryError
from kutta_core.mission.calculator import calculate_mission
from kutta_core.mission.models import MissionInput, PhaseStatus
from kutta_core.ranking.models import (
    MAX_CANDIDATES,
    MAX_SWEEP_POINTS,
    POLICY_SCHEMA_VERSION,
    RESULT_SCHEMA_VERSION,
    Candidate,
    RankingInputError,
    RankingPolicy,
    finite,
    normalized,
)


class RankingSolver(Protocol):
    """Common ranking input: live evaluation or explicit cached estimates."""

    name: str
    model: str | None
    adapter_version: str
    capabilities: SolverCapabilities

    def analyze(
        self, geometry: SectionGeometry, point: OperatingPoint
    ) -> SectionResult: ...
    def analyze_points(
        self, geometry: SectionGeometry, points: Sequence[OperatingPoint]
    ) -> tuple[SectionResult, ...]: ...


MAX_REFINEMENTS = 32
LIMITATIONS = [
    "Mission-dependent comparison of predicted two-dimensional sections only.",
    "Not a universal airfoil score, finite-wing performance, stall or trim analysis.",
    "The initial sampled rising lift branch is a screening rule, not a proof of "
    "attached flow or a stall margin. No extrapolation or crossing an unusable point.",
    "All named phases must have usable local target-lift predictions "
    "and meet constraints.",
    "Scores reflect user-selected fixed reference bounds and weights, not validation.",
    "Thickness is a geometric chord fraction, not stiffness or structural suitability.",
]


def _point(alpha: float, flight, policy: RankingPolicy) -> OperatingPoint:
    return OperatingPoint(
        alpha,
        flight.reynolds,
        flight.mach,
        policy.n_crit,
        policy.xtr_upper,
        policy.xtr_lower,
    )


def _usable(
    result: SectionResult,
    expected: OperatingPoint,
    candidate: Candidate,
    policy: RankingPolicy,
) -> str | None:
    if result.geometry.get("geometry_id") != candidate.geometry.geometry_id:
        return "Solver result geometry does not match candidate"
    if result.conditions != expected:
        return "Solver result conditions do not match requested operating point"
    if not result.status.has_prediction or result.outputs is None:
        return f"{result.status.value}: {result.failure_reason}"
    if (
        result.status == AnalysisStatus.LOW_CONFIDENCE
        and not policy.allow_low_confidence
    ):
        return "LOW_CONFIDENCE prediction excluded by policy"
    o = result.outputs
    if (
        not all(math.isfinite(v) for v in (o.cl, o.cd, o.cm))
        or o.cd <= 0
        or o.cl_over_cd is None
        or not math.isfinite(o.cl_over_cd)
    ):
        return "Unusable or nonfinite section coefficients"
    if o.confidence is not None and not 0 <= o.confidence <= 1:
        return "Invalid confidence value"
    threshold = policy.constraints.min_confidence
    if threshold is not None and (o.confidence is None or o.confidence < threshold):
        return "Prediction does not meet minimum confidence constraint"
    return None


def _summary(result: SectionResult) -> dict:
    """Compact evidence for a stopped branch, safe even on invalid coefficients."""

    def safe(value):
        return value if value is not None and math.isfinite(value) else None

    summary = {
        "alpha_deg": result.conditions.alpha_deg,
        "status": result.status.value,
        "failure_reason": result.failure_reason,
        "cl": safe(result.outputs.cl) if result.outputs else None,
        "confidence": safe(result.outputs.confidence) if result.outputs else None,
        "solver": result.solver.to_dict(),
        "warning_codes": [warning.code for warning in result.warnings],
    }
    # Cached failures need as much node-level evidence as successful queries,
    # but without repeating all of the source records and coefficient payloads.
    if result.solver.name == "CachedPolarDataset" and result.preprocessing:
        data = result.preprocessing
        summary["cached_query"] = {
            "dataset_id": data["dataset_id"],
            "status": data["query_status"],
            "corners": [
                {
                    key: c[key]
                    for key in ("conditions", "weight", "status", "failure_reason")
                }
                for c in data.get("corners", [])
            ],
        }
    return summary


def _match_target(
    solver: RankingSolver,
    candidate: Candidate,
    points: tuple[OperatingPoint, ...],
    target: float,
    policy: RankingPolicy,
) -> tuple[SectionResult | None, dict]:
    """Search the first contiguous rising branch using the selected provider."""
    samples = solver.analyze_points(candidate.geometry, points)
    evidence: dict[str, Any] = {
        "requested_grid_points": len(points),
        "status_counts": dict(sorted(Counter(r.status.value for r in samples).items())),
        "refinement_calls": 0,
        "bracket": None,
        "stopped_at": None,
        "reason": None,
    }
    if len(samples) != len(points):
        evidence["reason"] = "Solver returned the wrong number of points"
        return None, evidence
    previous = None
    for point, result in zip(points, samples, strict=True):
        issue = _usable(result, point, candidate, policy)
        if issue is None and previous is not None:
            if result.solver != previous.solver:
                issue = "Solver identity changed within the sweep"
            elif result.outputs.cl <= previous.outputs.cl:
                issue = "Initial sampled rising lift branch ended"
        if issue is not None:
            evidence["stopped_at"] = _summary(result)
            evidence["reason"] = issue
            return None, evidence
        cl = result.outputs.cl
        # A first-point match also needs an adjacent increasing sample.
        # Within tolerance is an actual prediction, not extrapolation.
        if previous is not None:
            if abs(previous.outputs.cl - target) <= policy.cl_tolerance:
                return previous, evidence
            if abs(cl - target) <= policy.cl_tolerance:
                return result, evidence
        if previous is None and cl - target > policy.cl_tolerance:
            evidence["stopped_at"] = _summary(result)
            evidence["reason"] = "Target is below lift at the first usable grid point"
            return None, evidence
        if previous is not None and previous.outputs.cl < target < cl:
            low, high = previous, result
            evidence["bracket"] = [_summary(low), _summary(high)]
            for iteration in range(MAX_REFINEMENTS):
                # Initial secant estimate is usually cheap; subsequent bisection
                # has deterministic worst-case progress without extrapolation.
                if iteration == 0:
                    fraction = (target - low.outputs.cl) / (
                        high.outputs.cl - low.outputs.cl
                    )
                    fraction = min(0.9, max(0.1, fraction))
                else:
                    fraction = 0.5
                alpha = low.conditions.alpha_deg + fraction * (
                    high.conditions.alpha_deg - low.conditions.alpha_deg
                )
                if not low.conditions.alpha_deg < alpha < high.conditions.alpha_deg:
                    break
                expected = replace(low.conditions, alpha_deg=alpha)
                middle = solver.analyze(candidate.geometry, expected)
                evidence["refinement_calls"] += 1
                issue = _usable(middle, expected, candidate, policy)
                if issue is None and middle.solver != low.solver:
                    issue = "Solver identity changed during refinement"
                if (
                    issue is None
                    and not low.outputs.cl < middle.outputs.cl < high.outputs.cl
                ):
                    issue = (
                        "Refinement did not preserve the sampled rising lift bracket"
                    )
                if issue:
                    evidence["stopped_at"] = _summary(middle)
                    evidence["reason"] = issue
                    return None, evidence
                if abs(middle.outputs.cl - target) <= policy.cl_tolerance:
                    return middle, evidence
                if middle.outputs.cl < target:
                    low = middle
                else:
                    high = middle
            evidence["reason"] = "Target lift tolerance not met within refinement limit"
            return None, evidence
        previous = result
    evidence["reason"] = "Target above sampled rising lift branch; no extrapolation"
    return None, evidence


def _geometry_constraints(candidate: Candidate, policy: RankingPolicy) -> list[str]:
    t = candidate.thickness_ratio
    c = policy.constraints
    reasons = []
    if c.min_thickness_ratio is not None and t < c.min_thickness_ratio:
        reasons.append("thickness_ratio below minimum")
    if c.max_thickness_ratio is not None and t > c.max_thickness_ratio:
        reasons.append("thickness_ratio above maximum")
    return reasons


def _phase_metrics(candidate: Candidate, prediction: SectionResult) -> dict[str, float]:
    o = prediction.outputs
    return {
        "cd": o.cd,
        "cl_over_cd": o.cl_over_cd,
        "abs_cm": abs(o.cm),
        "abs_alpha_deg": abs(prediction.conditions.alpha_deg),
        "thickness_ratio": candidate.thickness_ratio,
    }


def _phase_constraints(metrics: dict[str, float], policy: RankingPolicy) -> list[str]:
    c = policy.constraints
    return [
        f"{metric}={metrics[metric]:.10g} exceeds {limit:.10g}"
        for metric, limit in (
            ("cd", c.max_cd),
            ("abs_cm", c.max_abs_cm),
            ("abs_alpha_deg", c.max_abs_alpha_deg),
        )
        if limit is not None and metrics[metric] > limit
    ]


def rank_mission(
    mission: MissionInput,
    candidates: Sequence[Candidate],
    policy: RankingPolicy,
    solver: RankingSolver,
) -> dict[str, Any]:
    """Calculate mission conditions and rank only complete, eligible candidates.

    The same solver instance/settings and target-cl tolerance apply to all
    candidates. Rejections are reported, not silently dropped or scored zero.
    """
    grid = policy.validate()
    if not 1 <= len(candidates) <= MAX_CANDIDATES:
        raise RankingInputError(f"provide 1–{MAX_CANDIDATES} candidates")
    ids = [c.geometry.geometry_id for c in candidates]
    if any(not isinstance(i, str) or not i.strip() for i in ids):
        raise RankingInputError("candidate geometry IDs must be nonempty strings")
    if len(set(ids)) != len(ids):
        raise RankingInputError(
            "duplicate candidate geometry IDs; compare each geometry once"
        )
    conditions = calculate_mission(mission)
    names = [phase.name for phase in conditions.phases]
    if set(policy.phase_weights) != set(names):
        raise RankingInputError("phase_weights must exactly match mission phase names")
    if len(candidates) * len(names) * len(grid) > MAX_SWEEP_POINTS:
        raise RankingInputError(f"request exceeds {MAX_SWEEP_POINTS} sweep points")
    phase_weights = normalized({name: policy.phase_weights[name] for name in names})
    preferences = sorted(policy.preferences, key=lambda p: p.metric)
    weights = normalized({p.metric: p.weight for p in preferences})
    result: dict[str, Any] = {
        "ranking_result_schema_version": RESULT_SCHEMA_VERSION,
        "ranking_policy_schema_version": POLICY_SCHEMA_VERSION,
        "classification": "mission_specific_predicted_section_ranking",
        "status": "NO_ELIGIBLE_CANDIDATES",
        "mission": conditions.to_dict(),
        "policy": {
            "ranking_policy_schema_version": POLICY_SCHEMA_VERSION,
            **asdict(policy),
        },
        "normalized_phase_weights": phase_weights,
        "normalized_metric_weights": weights,
        "solver": {
            "name": solver.name,
            "model": solver.model,
            "adapter_version": solver.adapter_version,
        },
        "candidate_count": len(candidates),
        "eligible_count": 0,
        "mission_issues": [],
        "candidates": [],
        "limitations": LIMITATIONS,
    }
    issues = result["mission_issues"]
    for phase in conditions.phases:
        if phase.status != PhaseStatus.SUCCESS:
            issues.append(
                {
                    "phase": phase.name,
                    "code": phase.status.value,
                    "reason": phase.failure_reason,
                }
            )
        elif phase.section_target is None:
            issues.append(
                {
                    "phase": phase.name,
                    "code": "MISSING_SECTION_TARGET",
                    "reason": "No local section cl target; aircraft CL is not "
                    "substituted",
                }
            )
        else:
            if (
                "cl_over_cd" in weights
                and phase.section_target.section_cl <= policy.cl_tolerance
            ):
                issues.append(
                    {
                        "phase": phase.name,
                        "code": "INVALID_OBJECTIVE",
                        "reason": "cl_over_cd objective requires target cl greater "
                        "than cl_tolerance; use cd instead",
                    }
                )
            for alpha in (grid[0], grid[-1]):
                issue = check_conditions(
                    _point(alpha, phase.flight, policy), solver.capabilities.limits
                )
                if issue:
                    issues.append(
                        {
                            "phase": phase.name,
                            "code": issue[0].value,
                            "reason": issue[1],
                        }
                    )
                    break
    if issues:
        result["status"] = "INVALID_MISSION"
        return result

    rows = []
    for candidate in sorted(candidates, key=lambda c: c.geometry.geometry_id):
        row: dict[str, Any] = {
            "geometry": candidate.geometry.identity(),
            "thickness_ratio": None,
            "status": "REJECTED",
            "rank": None,
            "score": None,
            "reasons": [],
            "phases": [],
            "target_coverage": 0.0,
            "constraint_coverage": 0.0,
        }
        rows.append(row)
        try:
            thickness = finite(candidate.thickness_ratio, "candidate.thickness_ratio")
            if not 0 < thickness <= 1:
                raise RankingInputError("candidate thickness_ratio must be in (0, 1]")
            row["thickness_ratio"] = thickness
            candidate.geometry.validate()
        except (GeometryError, RankingInputError) as exc:
            row["reasons"].append(f"INVALID_GEOMETRY: {exc}")
            continue
        row["reasons"].extend(_geometry_constraints(candidate, policy))
        if row["reasons"]:
            continue

        target_count = passed_count = 0
        for phase in conditions.phases:
            target = phase.section_target.section_cl
            points = tuple(_point(alpha, phase.flight, policy) for alpha in grid)
            prediction, evidence = _match_target(
                solver, candidate, points, target, policy
            )
            phase_row = {
                "name": phase.name,
                "target_cl": target,
                "status": "MISSING_COVERAGE",
                "prediction": None,
                "cl_error": None,
                "evidence": evidence,
                "metrics": None,
                "constraints_failed": [],
                "preferences": [],
                "score": None,
                "weighted_contribution": None,
            }
            row["phases"].append(phase_row)
            if prediction is None:
                row["reasons"].append(f"{phase.name}: {evidence['reason']}")
                continue
            target_count += 1
            metrics = _phase_metrics(candidate, prediction)
            rejected = _phase_constraints(metrics, policy)
            phase_row.update(
                prediction=prediction.to_dict(),
                cl_error=prediction.outputs.cl - target,
                metrics=metrics,
                constraints_failed=rejected,
            )
            if rejected:
                phase_row["status"] = "REJECTED_CONSTRAINTS"
                row["reasons"].extend(f"{phase.name}: {reason}" for reason in rejected)
                continue
            passed_count += 1
            phase_row["status"] = "TARGET_MET"
            components = []
            for pref in preferences:
                utility = pref.utility(metrics[pref.metric])
                components.append(
                    {
                        "metric": pref.metric,
                        "value": metrics[pref.metric],
                        "good": pref.good,
                        "bad": pref.bad,
                        "utility": utility,
                        "weight": weights[pref.metric],
                        "contribution": 100 * utility * weights[pref.metric],
                    }
                )
            score = min(100.0, math.fsum(c["contribution"] for c in components))
            phase_row.update(
                preferences=components,
                score=score,
                weighted_contribution=score * phase_weights[phase.name],
            )
        row["target_coverage"] = target_count / len(names)
        row["constraint_coverage"] = passed_count / len(names)
        if passed_count == len(names):
            row["status"] = "ELIGIBLE"
            row["score"] = round(
                math.fsum(p["weighted_contribution"] for p in row["phases"]), 12
            )

    eligible = sorted(
        (r for r in rows if r["status"] == "ELIGIBLE"),
        key=lambda r: (-r["score"], r["geometry"]["geometry_id"]),
    )
    for rank, row in enumerate(eligible, 1):
        row["rank"] = rank
    result["eligible_count"] = len(eligible)
    result["candidates"] = eligible + [r for r in rows if r["status"] == "REJECTED"]
    if eligible:
        result["status"] = "SUCCESS"
    return result
