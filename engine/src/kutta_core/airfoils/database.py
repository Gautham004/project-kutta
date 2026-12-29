"""Versioned SQLite persistence and search for local airfoil geometry."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any

from kutta_core.airfoils.geometry import AirfoilGeometry

SCHEMA_VERSION = 2

_V1_SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS airfoils (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        geometry_id TEXT NOT NULL UNIQUE,
        format TEXT NOT NULL,
        max_thickness REAL NOT NULL,
        max_thickness_x REAL NOT NULL,
        max_camber REAL NOT NULL,
        max_camber_x REAL NOT NULL,
        source_name TEXT,
        source_reference TEXT,
        attribution TEXT,
        license TEXT,
        imported_at TEXT NOT NULL DEFAULT (
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        )
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS raw_coordinates (
        airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
        sequence INTEGER NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        PRIMARY KEY (airfoil_id, sequence)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS normalized_coordinates (
        airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
        surface TEXT NOT NULL CHECK (surface IN ('upper', 'lower')),
        sequence INTEGER NOT NULL,
        x_over_c REAL NOT NULL,
        y_over_c REAL NOT NULL,
        PRIMARY KEY (airfoil_id, surface, sequence)
    )
    """,
)

_V2_SCHEMA = (
    """
    CREATE TABLE airfoils (
        id INTEGER PRIMARY KEY,
        geometry_id TEXT NOT NULL UNIQUE,
        max_thickness REAL NOT NULL,
        max_thickness_x REAL NOT NULL,
        max_camber REAL NOT NULL,
        max_camber_x REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        )
    )
    """,
    """
    CREATE TABLE airfoil_aliases (
        id INTEGER PRIMARY KEY,
        airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
        name TEXT NOT NULL COLLATE NOCASE,
        UNIQUE (airfoil_id, name)
    )
    """,
    """
    CREATE TABLE airfoil_sources (
        id INTEGER PRIMARY KEY,
        airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
        alias_id INTEGER NOT NULL REFERENCES airfoil_aliases(id) ON DELETE CASCADE,
        coordinate_format TEXT NOT NULL,
        source_name TEXT,
        source_reference TEXT,
        source_identifier TEXT,
        attribution TEXT,
        license TEXT,
        raw_hash TEXT NOT NULL,
        source_fingerprint TEXT NOT NULL,
        imported_at TEXT NOT NULL DEFAULT (
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        ),
        UNIQUE (airfoil_id, source_fingerprint)
    )
    """,
    """
    CREATE TABLE raw_coordinates (
        source_id INTEGER NOT NULL REFERENCES airfoil_sources(id) ON DELETE CASCADE,
        sequence INTEGER NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        PRIMARY KEY (source_id, sequence)
    )
    """,
    """
    CREATE TABLE normalized_coordinates (
        airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
        surface TEXT NOT NULL CHECK (surface IN ('upper', 'lower')),
        sequence INTEGER NOT NULL,
        x_over_c REAL NOT NULL,
        y_over_c REAL NOT NULL,
        PRIMARY KEY (airfoil_id, surface, sequence)
    )
    """,
    "CREATE INDEX idx_airfoil_aliases_name ON airfoil_aliases(name COLLATE NOCASE)",
    "CREATE INDEX idx_airfoil_sources_name ON airfoil_sources(source_name)",
    "CREATE INDEX idx_airfoils_thickness ON airfoils(max_thickness)",
)


def _raw_hash(raw_coordinates: tuple[tuple[float, float], ...]) -> str:
    encoded = json.dumps(raw_coordinates, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def _source_fingerprint(
    name: str,
    coordinate_format: str,
    raw_hash: str,
    source_name: str | None,
    source_reference: str | None,
    source_identifier: str | None,
    attribution: str | None,
    license_name: str | None,
) -> str:
    values = [
        name,
        coordinate_format,
        raw_hash,
        source_name,
        source_reference,
        source_identifier,
        attribution,
        license_name,
    ]
    return hashlib.sha256(
        json.dumps(values, separators=(",", ":")).encode()
    ).hexdigest()


def _create_v1(connection: sqlite3.Connection) -> None:
    for statement in _V1_SCHEMA:
        connection.execute(statement)


def _create_v2(connection: sqlite3.Connection) -> None:
    for statement in _V2_SCHEMA:
        connection.execute(statement)


def _set_version(connection: sqlite3.Connection, version: int) -> None:
    connection.execute(
        """
        INSERT INTO schema_metadata (key, value) VALUES ('schema_version', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (str(version),),
    )


def _migrate_v1_to_v2(connection: sqlite3.Connection) -> None:
    legacy_airfoils = [
        dict(row) for row in connection.execute("SELECT * FROM airfoils ORDER BY id")
    ]
    legacy_raw: dict[int, tuple[tuple[float, float], ...]] = {}
    for row in connection.execute(
        "SELECT airfoil_id, x, y FROM raw_coordinates ORDER BY airfoil_id, sequence"
    ):
        legacy_raw.setdefault(row["airfoil_id"], ())
        legacy_raw[row["airfoil_id"]] += ((row["x"], row["y"]),)
    legacy_normalized: dict[int, dict[str, list[tuple[float, float]]]] = {}
    for row in connection.execute(
        """
        SELECT airfoil_id, surface, x_over_c, y_over_c
        FROM normalized_coordinates ORDER BY airfoil_id, surface, sequence
        """
    ):
        surfaces = legacy_normalized.setdefault(
            row["airfoil_id"], {"upper": [], "lower": []}
        )
        surfaces[row["surface"]].append((row["x_over_c"], row["y_over_c"]))

    connection.execute("PRAGMA foreign_keys = OFF")
    connection.execute("BEGIN IMMEDIATE")
    try:
        connection.execute("DROP TABLE normalized_coordinates")
        connection.execute("DROP TABLE raw_coordinates")
        connection.execute("DROP TABLE airfoils")
        _create_v2(connection)
        for old in legacy_airfoils:
            cursor = connection.execute(
                """
                INSERT INTO airfoils (
                    id, geometry_id, max_thickness, max_thickness_x,
                    max_camber, max_camber_x
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    old["id"],
                    old["geometry_id"],
                    old["max_thickness"],
                    old["max_thickness_x"],
                    old["max_camber"],
                    old["max_camber_x"],
                ),
            )
            airfoil_id = int(cursor.lastrowid)
            for surface, points in legacy_normalized.get(
                old["id"], {"upper": [], "lower": []}
            ).items():
                connection.executemany(
                    """
                    INSERT INTO normalized_coordinates
                        (airfoil_id, surface, sequence, x_over_c, y_over_c)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        (airfoil_id, surface, sequence, x, y)
                        for sequence, (x, y) in enumerate(points)
                    ),
                )
            raw = legacy_raw.get(old["id"], ())
            name = old["name"]
            alias_cursor = connection.execute(
                "INSERT INTO airfoil_aliases (airfoil_id, name) VALUES (?, ?)",
                (airfoil_id, name),
            )
            raw_digest = _raw_hash(raw)
            source_cursor = connection.execute(
                """
                INSERT INTO airfoil_sources (
                    airfoil_id, alias_id, coordinate_format, source_name,
                    source_reference, attribution, license, raw_hash,
                    source_fingerprint, imported_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    airfoil_id,
                    alias_cursor.lastrowid,
                    old.get("format") or "unknown",
                    old.get("source_name"),
                    old.get("source_reference"),
                    old.get("attribution"),
                    old.get("license"),
                    raw_digest,
                    _source_fingerprint(
                        name,
                        old.get("format") or "unknown",
                        raw_digest,
                        old.get("source_name"),
                        old.get("source_reference"),
                        None,
                        old.get("attribution"),
                        old.get("license"),
                    ),
                    old.get("imported_at"),
                ),
            )
            connection.executemany(
                "INSERT INTO raw_coordinates (source_id, sequence, x, y) "
                "VALUES (?, ?, ?, ?)",
                (
                    (source_cursor.lastrowid, sequence, x, y)
                    for sequence, (x, y) in enumerate(raw)
                ),
            )
        _set_version(connection, 2)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.execute("PRAGMA foreign_keys = ON")


def _initialize(connection: sqlite3.Connection) -> None:
    connection.execute("PRAGMA foreign_keys = ON")
    tables = {
        row["name"]
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        )
    }
    if "schema_metadata" not in tables:
        connection.execute(
            "CREATE TABLE schema_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
        )
        if "airfoils" not in tables:
            _create_v1(connection)
        _set_version(connection, 1)
        connection.commit()

    row = connection.execute(
        "SELECT value FROM schema_metadata WHERE key = 'schema_version'"
    ).fetchone()
    if row is None:
        raise sqlite3.DatabaseError("database schema version is missing")
    version = int(row["value"])
    if version > SCHEMA_VERSION:
        raise sqlite3.DatabaseError(
            f"database schema version {version} is newer than supported "
            f"version {SCHEMA_VERSION}"
        )
    while version < SCHEMA_VERSION:
        if version == 1:
            _migrate_v1_to_v2(connection)
            version = 2
        else:
            raise sqlite3.DatabaseError(
                f"no migration path from schema version {version}"
            )


def connect(database: str | Path) -> sqlite3.Connection:
    """Open and migrate a local airfoil database."""
    if str(database) != ":memory:":
        Path(database).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database)
    connection.row_factory = sqlite3.Row
    try:
        _initialize(connection)
    except Exception:
        connection.close()
        raise
    return connection


def _store_source(
    connection: sqlite3.Connection,
    airfoil_id: int,
    name: str,
    coordinate_format: str,
    raw_coordinates: tuple[tuple[float, float], ...],
    *,
    source_name: str | None,
    source_reference: str | None,
    source_identifier: str | None,
    attribution: str | None,
    license_name: str | None,
) -> None:
    connection.execute(
        """
        INSERT INTO airfoil_aliases (airfoil_id, name) VALUES (?, ?)
        ON CONFLICT (airfoil_id, name) DO NOTHING
        """,
        (airfoil_id, name),
    )
    alias = connection.execute(
        "SELECT id FROM airfoil_aliases "
        "WHERE airfoil_id = ? AND name = ? COLLATE NOCASE",
        (airfoil_id, name),
    ).fetchone()
    raw_digest = _raw_hash(raw_coordinates)
    fingerprint = _source_fingerprint(
        name,
        coordinate_format,
        raw_digest,
        source_name,
        source_reference,
        source_identifier,
        attribution,
        license_name,
    )
    existing = connection.execute(
        """
        SELECT id FROM airfoil_sources
        WHERE airfoil_id = ? AND source_fingerprint = ?
        """,
        (airfoil_id, fingerprint),
    ).fetchone()
    if existing is not None:
        return
    cursor = connection.execute(
        """
        INSERT INTO airfoil_sources (
            airfoil_id, alias_id, coordinate_format, source_name,
            source_reference, source_identifier, attribution, license, raw_hash,
            source_fingerprint
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            airfoil_id,
            alias["id"],
            coordinate_format,
            source_name,
            source_reference,
            source_identifier,
            attribution,
            license_name,
            raw_digest,
            fingerprint,
        ),
    )
    connection.executemany(
        "INSERT INTO raw_coordinates (source_id, sequence, x, y) VALUES (?, ?, ?, ?)",
        (
            (cursor.lastrowid, sequence, x, y)
            for sequence, (x, y) in enumerate(raw_coordinates)
        ),
    )


def import_geometry(
    database: str | Path,
    geometry: AirfoilGeometry,
    *,
    name: str | None = None,
    source_name: str | None = None,
    source_reference: str | None = None,
    source_identifier: str | None = None,
    attribution: str | None = None,
    license_name: str | None = None,
) -> tuple[int, bool]:
    """Store canonical geometry and provenance; return id and duplicate flag."""
    display_name = name or geometry.name
    with closing(connect(database)) as connection, connection:
        existing = connection.execute(
            "SELECT id FROM airfoils WHERE geometry_id = ?", (geometry.geometry_id,)
        ).fetchone()
        duplicate = existing is not None
        if existing:
            airfoil_id = int(existing["id"])
        else:
            cursor = connection.execute(
                """
                INSERT INTO airfoils (
                    geometry_id, max_thickness, max_thickness_x,
                    max_camber, max_camber_x
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (
                    geometry.geometry_id,
                    geometry.max_thickness,
                    geometry.max_thickness_x,
                    geometry.max_camber,
                    geometry.max_camber_x,
                ),
            )
            airfoil_id = int(cursor.lastrowid)
            for surface, points in (
                ("upper", geometry.upper_surface),
                ("lower", geometry.lower_surface),
            ):
                connection.executemany(
                    """
                    INSERT INTO normalized_coordinates
                        (airfoil_id, surface, sequence, x_over_c, y_over_c)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        (airfoil_id, surface, sequence, x, y)
                        for sequence, (x, y) in enumerate(points)
                    ),
                )
        _store_source(
            connection,
            airfoil_id,
            display_name,
            geometry.format,
            geometry.raw_coordinates,
            source_name=source_name,
            source_reference=source_reference,
            source_identifier=source_identifier,
            attribution=attribution,
            license_name=license_name,
        )
        return airfoil_id, duplicate


def list_airfoils(
    database: str | Path,
    *,
    query: str | None = None,
    source_name: str | None = None,
    min_thickness: float | None = None,
    max_thickness: float | None = None,
) -> list[dict[str, Any]]:
    """Search canonical records by alias, source and normalized thickness."""
    clauses: list[str] = []
    parameters: list[object] = []
    if query:
        clauses.append(
            "EXISTS (SELECT 1 FROM airfoil_aliases a WHERE a.airfoil_id = f.id "
            "AND a.name LIKE ? COLLATE NOCASE)"
        )
        parameters.append(f"%{query}%")
    if source_name:
        clauses.append(
            "EXISTS (SELECT 1 FROM airfoil_sources s WHERE s.airfoil_id = f.id "
            "AND s.source_name = ? COLLATE NOCASE)"
        )
        parameters.append(source_name)
    if min_thickness is not None:
        clauses.append("f.max_thickness >= ?")
        parameters.append(min_thickness)
    if max_thickness is not None:
        clauses.append("f.max_thickness <= ?")
        parameters.append(max_thickness)
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    with closing(connect(database)) as connection:
        rows = connection.execute(
            "SELECT f.* FROM airfoils f"
            + where
            + " ORDER BY (SELECT MIN(name) FROM airfoil_aliases "
            "WHERE airfoil_id = f.id) COLLATE NOCASE, f.id",
            parameters,
        )
        results = []
        for row in rows:
            result = dict(row)
            result["aliases"] = [
                alias["name"]
                for alias in connection.execute(
                    "SELECT name FROM airfoil_aliases WHERE airfoil_id = ? "
                    "ORDER BY name COLLATE NOCASE",
                    (row["id"],),
                )
            ]
            result["sources"] = [
                dict(source)
                for source in connection.execute(
                    """
                    SELECT s.id, a.name AS airfoil_name, s.source_name,
                           s.source_reference, s.source_identifier, s.attribution,
                           s.license, s.raw_hash, s.imported_at
                    FROM airfoil_sources s JOIN airfoil_aliases a ON a.id = s.alias_id
                    WHERE s.airfoil_id = ? ORDER BY s.id
                    """,
                    (row["id"],),
                )
            ]
            results.append(result)
        return results


def get_airfoil(database: str | Path, airfoil_id: int) -> dict[str, Any] | None:
    """Read one canonical geometry with all aliases and source-specific raw input."""
    with closing(connect(database)) as connection:
        row = connection.execute(
            "SELECT * FROM airfoils WHERE id = ?", (airfoil_id,)
        ).fetchone()
        if row is None:
            return None
        result = dict(row)
        result["aliases"] = [
            alias["name"]
            for alias in connection.execute(
                "SELECT name FROM airfoil_aliases WHERE airfoil_id = ? "
                "ORDER BY name COLLATE NOCASE",
                (airfoil_id,),
            )
        ]
        result["normalized_coordinates"] = {
            surface: [
                [coordinate["x_over_c"], coordinate["y_over_c"]]
                for coordinate in connection.execute(
                    """
                    SELECT x_over_c, y_over_c FROM normalized_coordinates
                    WHERE airfoil_id = ? AND surface = ? ORDER BY sequence
                    """,
                    (airfoil_id, surface),
                )
            ]
            for surface in ("upper", "lower")
        }
        result["sources"] = []
        for source in connection.execute(
            """
            SELECT s.*, a.name AS airfoil_name FROM airfoil_sources s
            JOIN airfoil_aliases a ON a.id = s.alias_id
            WHERE s.airfoil_id = ? ORDER BY s.id
            """,
            (airfoil_id,),
        ):
            source_record = dict(source)
            source_record["raw_coordinates"] = [
                [point["x"], point["y"]]
                for point in connection.execute(
                    "SELECT x, y FROM raw_coordinates "
                    "WHERE source_id = ? ORDER BY sequence",
                    (source["id"],),
                )
            ]
            result["sources"].append(source_record)
        return result
