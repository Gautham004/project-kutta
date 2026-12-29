"""SQLite persistence and query helpers for local airfoil geometry."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any

from .geometry import AirfoilGeometry

SCHEMA = """
PRAGMA foreign_keys = ON;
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
    imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS raw_coordinates (
    airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    PRIMARY KEY (airfoil_id, sequence)
);
CREATE TABLE IF NOT EXISTS normalized_coordinates (
    airfoil_id INTEGER NOT NULL REFERENCES airfoils(id) ON DELETE CASCADE,
    surface TEXT NOT NULL CHECK (surface IN ('upper', 'lower')),
    sequence INTEGER NOT NULL,
    x_over_c REAL NOT NULL,
    y_over_c REAL NOT NULL,
    PRIMARY KEY (airfoil_id, surface, sequence)
);
CREATE INDEX IF NOT EXISTS idx_airfoils_name ON airfoils(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_airfoils_thickness ON airfoils(max_thickness);
CREATE INDEX IF NOT EXISTS idx_airfoils_source ON airfoils(source_name);
"""


def connect(database: str | Path) -> sqlite3.Connection:
    """Open and initialize a local airfoil database."""
    if str(database) != ":memory:":
        Path(database).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database)
    connection.row_factory = sqlite3.Row
    connection.executescript(SCHEMA)
    return connection


def import_geometry(
    database: str | Path,
    geometry: AirfoilGeometry,
    *,
    name: str | None = None,
    source_name: str | None = None,
    source_reference: str | None = None,
    attribution: str | None = None,
    license_name: str | None = None,
) -> tuple[int, bool]:
    """Store geometry and provenance; return (record id, is_duplicate)."""
    with closing(connect(database)) as connection, connection:
        existing = connection.execute(
            "SELECT id FROM airfoils WHERE geometry_id = ?", (geometry.geometry_id,)
        ).fetchone()
        if existing:
            return int(existing["id"]), True

        cursor = connection.execute(
            """
            INSERT INTO airfoils (
                name, geometry_id, format, max_thickness, max_thickness_x,
                max_camber, max_camber_x, source_name, source_reference,
                attribution, license
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                name or geometry.name,
                geometry.geometry_id,
                geometry.format,
                geometry.max_thickness,
                geometry.max_thickness_x,
                geometry.max_camber,
                geometry.max_camber_x,
                source_name,
                source_reference,
                attribution,
                license_name,
            ),
        )
        airfoil_id = int(cursor.lastrowid)
        connection.executemany(
            "INSERT INTO raw_coordinates (airfoil_id, sequence, x, y) VALUES (?, ?, ?, ?)",
            (
                (airfoil_id, sequence, x, y)
                for sequence, (x, y) in enumerate(geometry.raw_coordinates)
            ),
        )
        connection.executemany(
            """
            INSERT INTO normalized_coordinates
                (airfoil_id, surface, sequence, x_over_c, y_over_c)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                (airfoil_id, surface, sequence, x, y)
                for surface, points in (
                    ("upper", geometry.upper_surface),
                    ("lower", geometry.lower_surface),
                )
                for sequence, (x, y) in enumerate(points)
            ),
        )
        return airfoil_id, False


def list_airfoils(
    database: str | Path,
    *,
    query: str | None = None,
    source_name: str | None = None,
    min_thickness: float | None = None,
    max_thickness: float | None = None,
) -> list[dict[str, Any]]:
    """Search airfoils by name, source, and normalized thickness."""
    clauses: list[str] = []
    parameters: list[object] = []
    if query:
        clauses.append("name LIKE ? COLLATE NOCASE")
        parameters.append(f"%{query}%")
    if source_name:
        clauses.append("source_name = ? COLLATE NOCASE")
        parameters.append(source_name)
    if min_thickness is not None:
        clauses.append("max_thickness >= ?")
        parameters.append(min_thickness)
    if max_thickness is not None:
        clauses.append("max_thickness <= ?")
        parameters.append(max_thickness)
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    with closing(connect(database)) as connection, connection:
        rows = connection.execute(
            "SELECT * FROM airfoils" + where + " ORDER BY name COLLATE NOCASE, id",
            parameters,
        )
        return [dict(row) for row in rows]


def get_airfoil(database: str | Path, airfoil_id: int) -> dict[str, Any] | None:
    """Read an airfoil and its raw and normalized coordinates."""
    with closing(connect(database)) as connection, connection:
        row = connection.execute(
            "SELECT * FROM airfoils WHERE id = ?", (airfoil_id,)
        ).fetchone()
        if row is None:
            return None
        result = dict(row)
        result["raw_coordinates"] = [
            [row["x"], row["y"]]
            for row in connection.execute(
                """
                SELECT x, y FROM raw_coordinates
                WHERE airfoil_id = ? ORDER BY sequence
                """,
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
        return result
