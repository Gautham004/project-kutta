"""Reproducible metadata manifests for local geometry libraries."""

from __future__ import annotations

import json
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from kutta_core.airfoils.database import SCHEMA_VERSION, connect
from kutta_core.airfoils.providers import SOURCE_REGISTRY_VERSION


def build_manifest(
    database: str | Path,
    *,
    dataset_name: str = "Project Kutta local airfoil geometry",
    dataset_version: str = "unversioned",
) -> dict[str, Any]:
    """Build a JSON-compatible manifest from stored provenance and counts."""
    with closing(connect(database)) as connection:
        geometry_count = connection.execute("SELECT COUNT(*) FROM airfoils").fetchone()[
            0
        ]
        contour_status_counts = {
            row["contour_status"]: row["count"]
            for row in connection.execute(
                "SELECT contour_status, COUNT(*) AS count FROM airfoils "
                "GROUP BY contour_status ORDER BY contour_status"
            )
        }
        source_count = connection.execute(
            "SELECT COUNT(*) FROM airfoil_sources"
        ).fetchone()[0]
        coordinate_formats = {
            row["coordinate_format"]: row["count"]
            for row in connection.execute(
                """
                SELECT coordinate_format, COUNT(*) AS count
                FROM airfoil_sources GROUP BY coordinate_format
                ORDER BY coordinate_format
                """
            )
        }
        source_records = [
            dict(row)
            for row in connection.execute(
                """
                SELECT s.id, s.provider_id, s.original_filename, s.file_checksum,
                       s.raw_hash, s.source_reference, s.source_url, s.attribution,
                       s.license, s.dataset_version, s.acquired_at
                FROM airfoil_sources s ORDER BY s.id
                """
            )
        ]
        sessions = [
            {
                **dict(row),
                "configuration": json.loads(row["configuration_json"]),
            }
            for row in connection.execute(
                """
                SELECT id, provider_id, imported_at, dataset_version, status,
                       configuration_json
                FROM import_sessions ORDER BY imported_at, id
                """
            )
        ]
        imported_files = [
            dict(row)
            for row in connection.execute(
                """
                SELECT i.session_id, s.provider_id, i.original_filename,
                       i.status, i.file_checksum, i.geometry_id, i.reason
                FROM import_session_items i
                JOIN import_sessions s ON s.id = i.session_id
                ORDER BY i.session_id, i.item_index
                """
            )
        ]
        session_totals = connection.execute(
            """
            SELECT COALESCE(SUM(files_processed), 0) AS processed,
                   COALESCE(SUM(accepted), 0) AS accepted,
                   COALESCE(SUM(rejected), 0) AS rejected,
                   COALESCE(SUM(duplicates), 0) AS duplicates
            FROM import_sessions
            """
        ).fetchone()
    return {
        "manifest_version": 1,
        "dataset_name": dataset_name,
        "dataset_version": dataset_version,
        "created_at": datetime.now(UTC)
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z"),
        "source_registry_version": SOURCE_REGISTRY_VERSION,
        "geometry_count": geometry_count,
        "contour_status_counts": contour_status_counts,
        "source_record_count": source_count,
        "coordinate_format": coordinate_formats,
        "checksums": [
            {
                "source_record_id": source["id"],
                "provider_id": source["provider_id"],
                "filename": source["original_filename"],
                "file_sha256": source["file_checksum"],
                "parsed_coordinates_sha256": source["raw_hash"],
            }
            for source in source_records
        ],
        "imported_files": imported_files,
        "licensing_and_attribution": [
            {
                "source_record_id": source["id"],
                "provider_id": source["provider_id"],
                "reference": source["source_url"] or source["source_reference"],
                "attribution": source["attribution"],
                "license": source["license"],
            }
            for source in source_records
        ],
        "compatible_schema_version": SCHEMA_VERSION,
        "import_configuration": {
            "coordinate_parser": "kutta_core.airfoils.geometry.parse_dat",
            "normalization": "Phase 2C ordered contours; x-aligned chord",
            "geometry_validation": "Phase 2C ordered-contour validation",
            "external_network_access": "disabled unless separately authorized",
            "sessions": sessions,
        },
        "validation_summary": {
            "files_processed_across_sessions": session_totals["processed"],
            "accepted": session_totals["accepted"],
            "rejected": session_totals["rejected"],
            "duplicates": session_totals["duplicates"],
        },
        "source_records": source_records,
    }


def write_manifest(
    database: str | Path,
    destination: str | Path,
    *,
    dataset_name: str = "Project Kutta local airfoil geometry",
    dataset_version: str = "unversioned",
) -> dict[str, Any]:
    """Write a manifest as UTF-8 JSON and return the generated document."""
    manifest = build_manifest(
        database, dataset_name=dataset_name, dataset_version=dataset_version
    )
    Path(destination).write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    return manifest
