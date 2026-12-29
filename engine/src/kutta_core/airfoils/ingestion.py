"""Per-file-safe, offline bulk coordinate ingestion."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from collections.abc import Callable, Iterable
from contextlib import closing
from pathlib import Path
from typing import Any

from kutta_core.airfoils.database import (
    _now,
    connect,
    create_import_session,
    source_fingerprint,
    store_geometry,
)
from kutta_core.airfoils.geometry import AirfoilGeometry, parse_dat
from kutta_core.airfoils.providers import SourceProvider, SourceRecord

ProgressCallback = Callable[[int, str], None]


def import_provider(
    database: str | Path,
    provider: SourceProvider,
    *,
    dry_run: bool = False,
    progress: ProgressCallback | None = None,
    source_name: str | None = None,
    attribution: str | None = None,
    license_name: str | None = None,
    dataset_version: str | None = None,
    display_name: str | None = None,
    source_reference: str | None = None,
    source_identifier: str | None = None,
) -> dict[str, Any]:
    """Validate and store a provider's records, isolating individual failures."""
    if dry_run:
        return _dry_run(
            database,
            provider,
            provider.records(),
            progress,
            dataset_version,
            source_name=source_name,
            attribution=attribution,
            license_name=license_name,
            display_name=display_name,
            source_reference=source_reference,
            source_identifier=source_identifier,
        )

    report: dict[str, Any] = {
        "session_id": None,
        "provider_id": provider.provider_id,
        "dataset_version": dataset_version or provider.dataset_version,
        "files_processed": 0,
        "accepted": 0,
        "rejected": 0,
        "duplicates": 0,
        "new_sources": 0,
        "status": "running",
        "items": [],
    }
    with closing(connect(database)) as connection:
        session_id = create_import_session(
            connection,
            provider.provider_id,
            dataset_version or provider.dataset_version,
            {
                **getattr(provider, "configuration", {}),
                "dry_run": False,
                "source_name": source_name,
                "source_reference": source_reference,
                "source_identifier": source_identifier,
                "attribution": attribution,
                "license": license_name,
                "display_name": display_name,
            },
        )
        report["session_id"] = session_id
        try:
            for index, record in enumerate(provider.records()):
                with connection:
                    result = _process_record(
                        connection,
                        session_id,
                        index,
                        record,
                        source_name=source_name,
                        attribution=attribution,
                        license_name=license_name,
                        dataset_version=dataset_version,
                        display_name=display_name,
                        source_reference=source_reference,
                        source_identifier=source_identifier,
                    )
                    report["files_processed"] += 1
                    report[result["status"]] += 1
                    if result["status"] == "accepted":
                        report["duplicates"] += int(result["duplicate"])
                        report["new_sources"] += int(result["source_id"] is not None)
                    report["items"].append(result)
                    connection.execute(
                        """
                        UPDATE import_sessions SET files_processed = ?, accepted = ?,
                            rejected = ?, duplicates = ?, new_sources = ?
                        WHERE id = ?
                        """,
                        (
                            report["files_processed"],
                            report["accepted"],
                            report["rejected"],
                            report["duplicates"],
                            report["new_sources"],
                            session_id,
                        ),
                    )
                if progress:
                    progress(report["files_processed"], record.original_filename)
            report["status"] = (
                "completed_with_errors" if report["rejected"] else "completed"
            )
            connection.execute(
                "UPDATE import_sessions SET status = ? WHERE id = ?",
                (report["status"], session_id),
            )
            connection.commit()
        except Exception:
            connection.execute(
                "UPDATE import_sessions SET status = 'failed' WHERE id = ?",
                (session_id,),
            )
            connection.commit()
            raise
    return report


def _process_record(
    connection: sqlite3.Connection,
    session_id: str,
    index: int,
    record: SourceRecord,
    *,
    source_name: str | None = None,
    attribution: str | None = None,
    license_name: str | None = None,
    dataset_version: str | None = None,
    display_name: str | None = None,
    source_reference: str | None = None,
    source_identifier: str | None = None,
) -> dict[str, Any]:
    try:
        if record.acquisition_error:
            raise ValueError(record.acquisition_error)
        actual_checksum = hashlib.sha256(record.raw_content).hexdigest()
        if record.checksum != actual_checksum:
            raise ValueError("provider checksum does not match raw coordinate content")
        try:
            raw_text = record.raw_content.decode("utf-8")
        except UnicodeDecodeError as error:
            raise ValueError(f"coordinate file is not valid UTF-8: {error}") from error
        text = raw_text.removeprefix("\ufeff")
        geometry = parse_dat(text, record.coordinate_format)
    except ValueError as error:
        result = {
            "item_index": index,
            "original_filename": record.original_filename,
            "status": "rejected",
            "reason": str(error),
            "geometry_id": None,
            "airfoil_id": None,
            "source_id": None,
            "duplicate": False,
        }
        connection.execute(
            """
            INSERT INTO import_session_items (
                session_id, item_index, original_filename, status, reason,
                file_checksum, raw_content
            ) VALUES (?, ?, ?, 'rejected', ?, ?, ?)
            """,
            (
                session_id,
                index,
                record.original_filename,
                result["reason"],
                record.checksum,
                record.raw_content,
            ),
        )
        return result

    details = _source_details(
        geometry,
        record,
        source_name=source_name,
        attribution=attribution,
        license_name=license_name,
        dataset_version=dataset_version,
        display_name=display_name,
        source_reference=source_reference,
        source_identifier=source_identifier,
    )
    reference = details["source_reference"]
    airfoil_id, duplicate, source_id = store_geometry(
        connection,
        geometry,
        **details,
        provider_id=record.provider_id,
        original_filename=record.original_filename,
        raw_content=raw_text,
        source_url=(
            reference
            if reference and reference.startswith(("http://", "https://"))
            else None
        ),
        acquired_at=record.acquired_at or _now(),
        file_checksum=record.checksum,
        import_session_id=session_id,
    )
    if source_id is not None:
        connection.execute(
            "UPDATE airfoil_sources SET import_session_id = ? WHERE id = ?",
            (session_id, source_id),
        )
    connection.execute(
        """
        INSERT INTO import_session_items (
            session_id, item_index, original_filename, status, geometry_id,
            airfoil_id, source_id, file_checksum
        ) VALUES (?, ?, ?, 'accepted', ?, ?, ?, ?)
        """,
        (
            session_id,
            index,
            record.original_filename,
            geometry.geometry_id,
            airfoil_id,
            source_id,
            record.checksum,
        ),
    )
    return {
        "item_index": index,
        "original_filename": record.original_filename,
        "status": "accepted",
        "reason": None,
        "name": details["name"],
        "geometry_id": geometry.geometry_id,
        "airfoil_id": airfoil_id,
        "source_id": source_id,
        "duplicate": duplicate,
    }


def _source_details(
    geometry: AirfoilGeometry,
    record: SourceRecord,
    *,
    source_name: str | None,
    attribution: str | None,
    license_name: str | None,
    dataset_version: str | None,
    display_name: str | None,
    source_reference: str | None,
    source_identifier: str | None,
) -> dict[str, str | None]:
    return {
        "name": display_name or record.designation or geometry.name,
        "source_name": source_name or record.provider_id,
        "source_reference": source_reference or record.source_reference,
        "source_identifier": source_identifier or record.original_filename,
        "attribution": attribution or record.attribution,
        "license_name": license_name or record.license_name,
        "dataset_version": dataset_version or record.dataset_version,
    }


def _dry_run(
    database: str | Path,
    provider: SourceProvider,
    records: Iterable[SourceRecord],
    progress: ProgressCallback | None,
    dataset_version: str | None = None,
    *,
    source_name: str | None = None,
    attribution: str | None = None,
    license_name: str | None = None,
    display_name: str | None = None,
    source_reference: str | None = None,
    source_identifier: str | None = None,
) -> dict[str, Any]:
    existing_geometry_ids: set[str] = set()
    existing_source_keys: set[tuple[str, str]] = set()
    database_path = Path(database)
    if database_path.exists():
        uri = f"{database_path.resolve().as_uri()}?mode=ro"
        with closing(sqlite3.connect(uri, uri=True)) as connection:
            existing_geometry_ids = {
                row[0] for row in connection.execute("SELECT geometry_id FROM airfoils")
            }
            existing_source_keys = {
                (row[0], row[1])
                for row in connection.execute(
                    """
                    SELECT f.geometry_id, s.source_fingerprint
                    FROM airfoil_sources s JOIN airfoils f ON f.id = s.airfoil_id
                    """
                )
            }

    report: dict[str, Any] = {
        "session_id": None,
        "provider_id": provider.provider_id,
        "dataset_version": dataset_version or provider.dataset_version,
        "dry_run": True,
        "files_processed": 0,
        "accepted": 0,
        "rejected": 0,
        "duplicates": 0,
        "new_sources": 0,
        "status": "dry_run",
        "items": [],
    }
    seen_geometry_ids: set[str] = set()
    seen_source_keys: set[tuple[str, str]] = set()
    for index, record in enumerate(records):
        error = record.acquisition_error
        geometry_id = None
        duplicate = False
        if error is None:
            try:
                if record.checksum != hashlib.sha256(record.raw_content).hexdigest():
                    raise ValueError(
                        "provider checksum does not match raw coordinate content"
                    )
                text = record.raw_content.decode("utf-8").removeprefix("\ufeff")
                geometry = parse_dat(text, record.coordinate_format)
                geometry_id = geometry.geometry_id
                details = _source_details(
                    geometry,
                    record,
                    source_name=source_name,
                    attribution=attribution,
                    license_name=license_name,
                    dataset_version=dataset_version,
                    display_name=display_name,
                    source_reference=source_reference,
                    source_identifier=source_identifier,
                )
                fingerprint = source_fingerprint(
                    name=details["name"] or geometry.name,
                    coordinate_format=geometry.format,
                    raw_coordinates=geometry.raw_coordinates,
                    source_name=details["source_name"],
                    source_reference=details["source_reference"],
                    source_identifier=details["source_identifier"],
                    attribution=details["attribution"],
                    license_name=details["license_name"],
                    provider_id=record.provider_id,
                    original_filename=record.original_filename,
                    file_checksum=record.checksum,
                    dataset_version=details["dataset_version"],
                )
                duplicate = (
                    geometry_id in existing_geometry_ids
                    or geometry_id in seen_geometry_ids
                )
                seen_geometry_ids.add(geometry_id)
                source_key = (geometry_id, fingerprint)
            except ValueError as exception:
                error = str(exception)
                source_key = ("", "")
        else:
            source_key = ("", "")
        status = "rejected" if error else "accepted"
        report["files_processed"] += 1
        report[status] += 1
        report["duplicates"] += int(status == "accepted" and duplicate)
        is_new_source = (
            status == "accepted"
            and source_key not in existing_source_keys
            and source_key not in seen_source_keys
        )
        report["new_sources"] += int(is_new_source)
        seen_source_keys.add(source_key)
        report["items"].append(
            {
                "item_index": index,
                "original_filename": record.original_filename,
                "status": status,
                "reason": error,
                "geometry_id": geometry_id,
                "duplicate": duplicate,
                "new_source_expected": is_new_source,
            }
        )
        if progress:
            progress(report["files_processed"], record.original_filename)
    return report


def validate_provider(
    provider: SourceProvider, progress: ProgressCallback | None = None
) -> dict[str, Any]:
    """Validate provider records without opening or modifying a database."""
    return _dry_run(":memory:", provider, provider.records(), progress)


def report_json(report: dict[str, Any]) -> str:
    """Serialize a report for CLI output."""
    return json.dumps(report, indent=2, sort_keys=True)
