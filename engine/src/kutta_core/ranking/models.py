"""Versioned, explicit Phase 5 selection policy and candidate contracts."""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.polar import alpha_grid

POLICY_SCHEMA_VERSION = 1
RESULT_SCHEMA_VERSION = 1
MAX_ALPHA_POINTS = 121
MAX_CANDIDATES = 1000
MAX_SWEEP_POINTS = 200_000
METRICS = ("cd", "cl_over_cd", "abs_cm", "abs_alpha_deg", "thickness_ratio")
LOWER_IS_BETTER = ("cd", "abs_cm", "abs_alpha_deg")


class RankingInputError(ValueError):
    """A malformed or inconsistent ranking request."""


def finite(value: object, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise RankingInputError(f"{label} must be a finite number")
    try:
        result = float(value)
    except OverflowError as exc:
        raise RankingInputError(f"{label} must be a finite number") from exc
    if not math.isfinite(result):
        raise RankingInputError(f"{label} must be a finite number")
    return result


def positive(value: object, label: str) -> float:
    result = finite(value, label)
    if result <= 0:
        raise RankingInputError(f"{label} must be positive")
    return result


@dataclass(frozen=True)
class Candidate:
    """A validated geometry and its parser/database vertical thickness fraction."""

    geometry: SectionGeometry
    thickness_ratio: float


@dataclass(frozen=True)
class Preference:
    metric: str
    weight: float
    good: float
    bad: float

    def utility(self, value: float) -> float:
        """Fixed-reference linear utility, clamped to [0, 1]."""
        # Saturate before subtracting to avoid overflow for extreme values.
        if self.good > self.bad:
            if value >= self.good:
                return 1.0
            if value <= self.bad:
                return 0.0
        else:
            if value <= self.good:
                return 1.0
            if value >= self.bad:
                return 0.0
        return (value - self.bad) / (self.good - self.bad)


@dataclass(frozen=True)
class Constraints:
    min_thickness_ratio: float | None = None
    max_thickness_ratio: float | None = None
    max_cd: float | None = None
    max_abs_cm: float | None = None
    max_abs_alpha_deg: float | None = None
    min_confidence: float | None = None


@dataclass(frozen=True)
class RankingPolicy:
    alpha_min_deg: float
    alpha_max_deg: float
    alpha_step_deg: float
    phase_weights: dict[str, float]
    preferences: tuple[Preference, ...]
    constraints: Constraints = field(default_factory=Constraints)
    cl_tolerance: float = 0.002
    n_crit: float = 9.0
    xtr_upper: float = 1.0
    xtr_lower: float = 1.0
    allow_low_confidence: bool = False

    def validate(self) -> tuple[float, ...]:
        minimum = finite(self.alpha_min_deg, "alpha_min_deg")
        maximum = finite(self.alpha_max_deg, "alpha_max_deg")
        step = positive(self.alpha_step_deg, "alpha_step_deg")
        if not -180 <= minimum < maximum <= 180:
            raise RankingInputError(
                "require -180 <= alpha_min_deg < alpha_max_deg <= 180"
            )
        if (maximum - minimum) / step > MAX_ALPHA_POINTS - 1 + 1e-6:
            raise RankingInputError(f"alpha grid exceeds {MAX_ALPHA_POINTS} points")
        try:
            grid = alpha_grid(minimum, maximum, step)
        except (ValueError, OverflowError) as exc:
            raise RankingInputError(str(exc)) from exc
        if len(grid) < 2 or any(b <= a for a, b in zip(grid, grid[1:], strict=False)):
            raise RankingInputError("alpha grid must have distinct increasing angles")
        if not 1e-6 <= finite(self.cl_tolerance, "cl_tolerance") <= 0.02:
            raise RankingInputError("cl_tolerance must be in [1e-6, 0.02]")
        positive(self.n_crit, "n_crit")
        for name in ("xtr_upper", "xtr_lower"):
            if not 0 <= finite(getattr(self, name), name) <= 1:
                raise RankingInputError(f"{name} must be between zero and one")
        if type(self.allow_low_confidence) is not bool:
            raise RankingInputError("allow_low_confidence must be boolean")
        if not isinstance(self.phase_weights, dict) or not self.phase_weights:
            raise RankingInputError("phase_weights must be a nonempty object")
        for phase, weight in self.phase_weights.items():
            if not isinstance(phase, str) or not phase or phase != phase.strip():
                raise RankingInputError(
                    "phase weight names must be nonempty and trimmed"
                )
            positive(weight, f"phase_weights.{phase}")
        if not self.preferences:
            raise RankingInputError("at least one preference is required")
        seen = set()
        for pref in self.preferences:
            if pref.metric not in METRICS or pref.metric in seen:
                raise RankingInputError(f"unknown or duplicate metric {pref.metric!r}")
            seen.add(pref.metric)
            positive(pref.weight, f"{pref.metric}.weight")
            good, bad = finite(pref.good, "good"), finite(pref.bad, "bad")
            if (
                good == bad
                or not math.isfinite(good - bad)
                or (pref.metric != "cl_over_cd" and min(good, bad) < 0)
                or (pref.metric in LOWER_IS_BETTER and good >= bad)
                or (pref.metric == "cl_over_cd" and good <= bad)
                or (pref.metric == "thickness_ratio" and max(good, bad) > 1)
            ):
                raise RankingInputError(f"invalid good/bad bounds for {pref.metric}")
        if {"cd", "cl_over_cd"} <= seen:
            raise RankingInputError("choose cd or cl_over_cd, not both at fixed cl")
        c = self.constraints
        for name in Constraints.__dataclass_fields__:
            value = getattr(c, name)
            if value is not None:
                x = finite(value, name)
                if x < 0 or (
                    name
                    in ("min_thickness_ratio", "max_thickness_ratio", "min_confidence")
                    and x > 1
                ):
                    raise RankingInputError(f"invalid constraint {name}")
        if (
            c.min_thickness_ratio is not None
            and c.max_thickness_ratio is not None
            and c.min_thickness_ratio > c.max_thickness_ratio
        ):
            raise RankingInputError("minimum thickness exceeds maximum thickness")
        return grid


def normalized(weights: dict[str, float]) -> dict[str, float]:
    """Normalize by the maximum first, so finite large weights cannot overflow."""
    scale = max(weights.values())
    scaled = {key: value / scale for key, value in weights.items()}
    if any(value == 0 for value in scaled.values()):
        raise RankingInputError("weight ratio exceeds representable numeric range")
    total = math.fsum(scaled.values())
    result = {key: value / total for key, value in scaled.items()}
    if any(value == 0 for value in result.values()):
        raise RankingInputError("normalized weight underflow")
    return result
