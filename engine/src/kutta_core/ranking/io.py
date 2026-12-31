"""Strict JSON ranking policy input."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from kutta_core.ranking.models import (
    POLICY_SCHEMA_VERSION,
    Constraints,
    Preference,
    RankingInputError,
    RankingPolicy,
)


def _fields(value: object, required: set[str], optional: set[str], name: str) -> dict:
    if not isinstance(value, dict) or any(not isinstance(k, str) for k in value):
        raise RankingInputError(f"{name} must be an object")
    missing = required - value.keys()
    extra = value.keys() - required - optional
    if missing or extra:
        raise RankingInputError(
            f"{name}: missing {sorted(missing)}, unknown {sorted(extra)}"
        )
    return value


def policy_from_dict(value: object) -> RankingPolicy:
    root = _fields(
        value,
        {
            "ranking_policy_schema_version",
            "alpha_min_deg",
            "alpha_max_deg",
            "alpha_step_deg",
            "phase_weights",
            "preferences",
        },
        {
            "constraints",
            "cl_tolerance",
            "n_crit",
            "xtr_upper",
            "xtr_lower",
            "allow_low_confidence",
        },
        "policy",
    ).copy()
    version = root.pop("ranking_policy_schema_version")
    if type(version) is not int or version != POLICY_SCHEMA_VERSION:
        raise RankingInputError(f"unsupported ranking policy schema: {version!r}")
    prefs = root.pop("preferences")
    if not isinstance(prefs, list) or not prefs:
        raise RankingInputError("preferences must be a nonempty array")
    constraints = _fields(
        root.pop("constraints", {}),
        set(),
        set(Constraints.__dataclass_fields__),
        "constraints",
    )
    policy = RankingPolicy(
        **root,
        preferences=tuple(
            Preference(
                **_fields(
                    pref, {"metric", "weight", "good", "bad"}, set(), "preference"
                )
            )
            for pref in prefs
        ),
        constraints=Constraints(**constraints),
    )
    # Check types before membership tests (JSON arrays/objects are unhashable).
    if any(not isinstance(p.metric, str) for p in policy.preferences):
        raise RankingInputError("preference.metric must be a string")
    policy.validate()
    return policy


def _unique_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise RankingInputError(f"duplicate JSON key: {key!r}")
        result[key] = value
    return result


def _invalid_constant(value: str) -> None:
    raise RankingInputError(f"nonfinite JSON constant: {value}")


def read_policy(path: Path) -> RankingPolicy:
    try:
        value = json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=_unique_keys,
            parse_constant=_invalid_constant,
        )
    except (OSError, UnicodeError, ValueError, RecursionError) as exc:
        raise RankingInputError(f"cannot read ranking policy: {exc}") from exc
    return policy_from_dict(value)
