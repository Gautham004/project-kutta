"""Offline catalog population and read-only geometry/provenance audit."""

from __future__ import annotations

import hashlib
import json
import math
import sqlite3
from collections import Counter, defaultdict
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from typing import Any

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.airfoils.database import SCHEMA_VERSION, _raw_hash
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import NACA_GENERATOR_VERSION, naca_source_record
from kutta_core.airfoils.providers import SourceRecord

CATALOG_PROFILES = ("starter", "expanded")
PROFILE_VERSION = 1
AUDIT_VERSION = 1


def naca_family(profile: str) -> tuple[str, ...]:
    """Return a fixed, ordered design-space sample, not a catalog of named foils."""
    if profile == "starter":
        positions = (4,)
        thicknesses = (6, 9, 12, 15, 18, 21)
    elif profile == "expanded":
        positions = range(2, 8)
        thicknesses = range(6, 25)
    else:
        raise ValueError(f"unknown NACA family profile: {profile!r}")
    # A symmetric section has only one designation for each thickness.
    return tuple(
        [f"00{t:02d}" for t in thicknesses]
        + [
            f"{m}{p}{t:02d}"
            for m in range(1, 7)
            for p in positions
            for t in thicknesses
        ]
    )


class NacaFamilyProvider:
    """Reuse the single-section generator and source fingerprint in one session."""

    provider_id = "analytical-naca"
    dataset_version = f"naca-four-digit-generator-{NACA_GENERATOR_VERSION}"

    def __init__(self, profile: str = "starter"):
        self.profile = profile
        self.designations = naca_family(profile)

    @property
    def configuration(self) -> dict[str, Any]:
        return {
            "profile": self.profile,
            "profile_version": PROFILE_VERSION,
            "designations": list(self.designations),
            "points": 201,
            "spacing": "cosine",
            "trailing_edge": "closed",
            "generator_version": NACA_GENERATOR_VERSION,
        }

    def records(self) -> Iterator[SourceRecord]:
        for designation in self.designations:
            yield naca_source_record(designation)


def _digest(value: object) -> str:
    # Match the ordered-contour digest in the Phase 7 dataset manifest.
    encoded = json.dumps(
        value, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _points(
    connection: sqlite3.Connection, airfoil_id: int, surface: str
) -> tuple[tuple[float, float], ...]:
    return tuple(
        (row["x_over_c"], row["y_over_c"])
        for row in connection.execute(
            "SELECT x_over_c, y_over_c FROM normalized_coordinates "
            "WHERE airfoil_id = ? AND surface = ? ORDER BY sequence",
            (airfoil_id, surface),
        )
    )


def _source_check(
    connection: sqlite3.Connection, source: sqlite3.Row, section: SectionGeometry
) -> tuple[str, str | None, bool, tuple[float, ...] | None]:
    """Check retained input bytes/parsed rows and whether they recover this contour."""
    content = source["raw_content"]
    if content is None or source["file_checksum"] is None:
        return "UNVERIFIABLE", "original bytes or checksum unavailable", False, None
    try:
        if (
            not isinstance(content, str)
            or hashlib.sha256(content.encode("utf-8")).hexdigest()
            != source["file_checksum"]
        ):
            raise ValueError("source file checksum mismatch")
        parsed = parse_dat(content.removeprefix("\ufeff"), source["coordinate_format"])
        if parsed.geometry_id != section.geometry_id:
            raise ValueError("source geometry ID mismatch")
        raw = tuple(
            (row["x"], row["y"])
            for row in connection.execute(
                "SELECT x, y FROM raw_coordinates WHERE source_id = ? "
                "ORDER BY sequence",
                (source["id"],),
            )
        )
        if (
            raw != parsed.raw_coordinates
            or _raw_hash(parsed.raw_coordinates) != source["raw_hash"]
        ):
            raise ValueError("parsed source coordinates mismatch")
        # The legacy geometry ID is a rounded point-set identity. Require a
        # source that reproduces the ordered contour numerically as well.
        matches = (
            parsed.upper_surface == section.upper_surface
            and parsed.lower_surface == section.lower_surface
        )
        metrics = (
            (
                parsed.max_thickness,
                parsed.max_thickness_x,
                parsed.max_camber,
                parsed.max_camber_x,
            )
            if matches
            else None
        )
        return "VERIFIED", None, matches, metrics
    except (ValueError, TypeError, UnicodeError) as error:
        return "MISMATCH", str(error), False, None


def audit_catalog(database: str | Path) -> dict[str, Any]:
    """Audit an existing schema-4 snapshot without migrations or writing to it.

    Eligibility means local geometry/provenance readiness for a later solver
    input; it says nothing about aerodynamic accuracy or permission to share.
    """
    path = Path(database)
    if not path.is_file():
        raise ValueError(f"catalog not found: {path}")
    with closing(
        sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    ) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("BEGIN")
        version = conn.execute(
            "SELECT value FROM schema_metadata WHERE key = 'schema_version'"
        ).fetchone()
        if version is None or version["value"] != str(SCHEMA_VERSION):
            raise ValueError(
                f"audit requires schema {SCHEMA_VERSION}; back up and migrate "
                "using an existing database command before auditing"
            )
        integrity = [row[0] for row in conn.execute("PRAGMA quick_check")]
        foreign_keys = list(conn.execute("PRAGMA foreign_key_check"))
        if integrity != ["ok"] or foreign_keys:
            raise ValueError("catalog failed SQLite quick_check or foreign_key_check")

        aliases: dict[int, list[str]] = defaultdict(list)
        alias_ids: dict[str, set[int]] = defaultdict(set)
        for row in conn.execute(
            "SELECT airfoil_id, name FROM airfoil_aliases ORDER BY name, airfoil_id"
        ):
            aliases[row["airfoil_id"]].append(row["name"])
            alias_ids[row["name"].casefold()].add(row["airfoil_id"])
        ambiguous = {
            name: sorted(ids) for name, ids in sorted(alias_ids.items()) if len(ids) > 1
        }
        records = []
        source_counts: Counter[str] = Counter()
        provider_counts: Counter[str] = Counter()
        for row in conn.execute("SELECT * FROM airfoils ORDER BY geometry_id"):
            local_id = row["id"]
            names = aliases[local_id]
            section = SectionGeometry(
                geometry_id=row["geometry_id"],
                name=names[0] if names else row["geometry_id"][:12],
                upper_surface=_points(conn, local_id, "upper"),
                lower_surface=_points(conn, local_id, "lower"),
                contour_status=row["contour_status"],
            )
            reasons = []
            contour_sha256 = None
            try:
                section.validate()
                contour_sha256 = _digest(section.contour())
            except (TypeError, ValueError) as error:
                reasons.append(f"stored contour: {error}")
            reports = []
            metrics = []
            for source in conn.execute(
                "SELECT * FROM airfoil_sources WHERE airfoil_id = ? ORDER BY id",
                (local_id,),
            ):
                status, reason, matches, source_metrics = _source_check(
                    conn, source, section
                )
                if source_metrics is not None:
                    metrics.append(source_metrics)
                source_counts[status] += 1
                provider_counts[source["provider_id"]] += 1
                reports.append(
                    {
                        "source_id": source["id"],
                        "provider_id": source["provider_id"],
                        "filename": source["original_filename"],
                        "dataset_version": source["dataset_version"],
                        "file_sha256": source["file_checksum"],
                        "license": source["license"],
                        "attribution": source["attribution"],
                        "reference": source["source_url"] or source["source_reference"],
                        "status": status,
                        "reason": reason,
                        "matches_ordered_contour": matches,
                    }
                )
            if not metrics:
                reasons.append("no verified source reproduces the ordered contour")
            keys = ("max_thickness", "max_thickness_x", "max_camber", "max_camber_x")
            values = tuple(row[key] for key in keys)
            if metrics and not any(
                all(
                    isinstance(value, (int, float))
                    and math.isclose(value, expected, rel_tol=1e-10, abs_tol=1e-12)
                    for value, expected in zip(values, candidate, strict=True)
                )
                for candidate in metrics
            ):
                reasons.append("stored geometry metrics disagree with matching source")
            if any(source["status"] == "MISMATCH" for source in reports):
                reasons.append("one or more source records failed integrity checks")
            if not names:
                reasons.append("no stored alias")
            records.append(
                {
                    "airfoil_id": local_id,
                    "geometry_id": section.geometry_id,
                    "aliases": names,
                    "ambiguous_aliases": [
                        name for name in names if name.casefold() in ambiguous
                    ],
                    "contour_status": section.contour_status,
                    "contour_sha256": contour_sha256,
                    "geometry_metrics": {
                        key: value
                        if isinstance(value, (int, float)) and math.isfinite(value)
                        else None
                        for key, value in zip(keys, values, strict=True)
                    },
                    "source_records": reports,
                    "local_geometry_ready": not reasons,
                    "reasons": reasons,
                }
            )

        # Attempts are historical counts, not counts of distinct geometries.
        session_counts = {
            row["status"]: row["n"]
            for row in conn.execute(
                "SELECT status, COUNT(*) AS n FROM import_sessions GROUP BY status"
            )
        }
        rejection_counts = [
            {"reason": row["reason"], "attempts": row["n"]}
            for row in conn.execute(
                "SELECT reason, COUNT(*) AS n FROM import_session_items "
                "WHERE status = 'rejected' GROUP BY reason ORDER BY n DESC, reason"
            )
        ]
    eligible = [record for record in records if record["local_geometry_ready"]]
    return {
        "audit_version": AUDIT_VERSION,
        "schema_version": SCHEMA_VERSION,
        "sqlite_integrity": "PASSED",
        "geometry_count": len(records),
        "local_geometry_ready_count": len(eligible),
        "review_required_count": len(records) - len(eligible),
        "source_status_counts": dict(sorted(source_counts.items())),
        "provider_source_counts": dict(sorted(provider_counts.items())),
        "historical_import_session_counts": session_counts,
        "historical_rejection_attempts": rejection_counts,
        "ambiguous_aliases": ambiguous,
        "candidate_airfoil_ids": [record["airfoil_id"] for record in eligible],
        "records": records,
        "physical_validity": "NOT_ESTABLISHED",
        "redistribution_permission": "NOT_DETERMINED",
    }
