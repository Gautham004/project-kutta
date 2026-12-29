"""Geometry topology and local UIUC-provider regression cases."""

import hashlib
import math
import sqlite3
import zipfile

import pytest

from kutta_core.airfoils.database import (
    SCHEMA_VERSION,
    connect,
    get_airfoil,
)
from kutta_core.airfoils.geometry import GeometryError, parse_dat
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.manifest import build_manifest
from kutta_core.airfoils.naca import AnalyticalNacaProvider, generate_naca_dat
from kutta_core.airfoils.providers import UIUC_ARCHIVE_URL, UiucArchiveProvider
from kutta_core.cli import main


@pytest.mark.parametrize("designation", ["2412", "4412"])
@pytest.mark.parametrize("edge", ["open", "closed"])
def test_normal_offset_contours_keep_original_sequence(designation, edge):
    geometry = parse_dat(generate_naca_dat(designation, points=201, trailing_edge=edge))
    expected_upper = tuple(reversed(geometry.raw_coordinates[:201]))
    expected_lower = geometry.raw_coordinates[200:]
    assert geometry.upper_surface == expected_upper
    assert geometry.lower_surface == expected_lower
    assert min(x for x, _ in geometry.upper_surface) < 0
    assert geometry.upper_surface[0] == (0.0, 0.0)
    assert geometry.max_thickness == pytest.approx(0.12, abs=0.001)

    reversed_dat = "Reversed contour\n" + "\n".join(
        f"{x:.12f} {y:.12f}" for x, y in reversed(geometry.raw_coordinates)
    )
    reversed_geometry = parse_dat(reversed_dat, "selig")
    assert reversed_geometry.geometry_id == geometry.geometry_id
    assert reversed_geometry.upper_surface == geometry.upper_surface
    assert reversed_geometry.lower_surface == geometry.lower_surface

    lednicer_dat = "Two ordered surfaces\n201 201\n" + "\n".join(
        f"{x:.12f} {y:.12f}" for x, y in expected_upper + expected_lower
    )
    lednicer_geometry = parse_dat(lednicer_dat, "lednicer")
    assert lednicer_geometry.geometry_id == geometry.geometry_id
    assert lednicer_geometry.upper_surface == geometry.upper_surface


def test_nose_selection_ignores_aft_chord_crossing():
    geometry = parse_dat(
        """Slightly offset nose
1 0
0.7 0.07
0.3 0.08
0 0.000001
0.3 0
0.7 -0.02
1 0
"""
    )
    assert geometry.upper_surface[0] == (0.0, 0.0)
    assert len(geometry.upper_surface) == len(geometry.lower_surface) == 4


@pytest.mark.parametrize("angle_deg", [-2.0, 0.3, 2.0])
def test_small_chord_rotation_preserves_shape(angle_deg):
    original = parse_dat(generate_naca_dat("0012", points=51))
    angle = math.radians(angle_deg)
    rotated_points = [
        (
            2 * (x * math.cos(angle) - y * math.sin(angle)) + 3,
            2 * (x * math.sin(angle) + y * math.cos(angle)) + 4,
        )
        for x, y in original.raw_coordinates
    ]
    rotated = parse_dat(
        "Rotated symmetric profile\n"
        + "\n".join(f"{x:.15g} {y:.15g}" for x, y in rotated_points)
    )
    for actual, expected in zip(
        rotated.upper_surface, original.upper_surface, strict=True
    ):
        assert actual == pytest.approx(expected, abs=1e-11)
    for actual, expected in zip(
        rotated.lower_surface, original.lower_surface, strict=True
    ):
        assert actual == pytest.approx(expected, abs=1e-11)


def test_rejects_aft_turn_in_surface():
    with pytest.raises(GeometryError, match="ordering"):
        parse_dat(
            """Out of order
1 0
0.4 0.05
0.7 0.08
0 0
0.5 -0.05
1 0
"""
        )


def test_v3_migration_restores_order_and_source_history(tmp_path):
    db = tmp_path / "legacy.sqlite3"
    provider = AnalyticalNacaProvider("4412")
    report = import_provider(db, provider)
    airfoil_id = report["items"][0]["airfoil_id"]
    original = get_airfoil(db, airfoil_id)
    assert original["contour_status"] == "validated"

    # Emulate the v3 layout and incorrect x-sorted derived geometry.
    with sqlite3.connect(db) as connection:
        points = sorted(original["normalized_coordinates"]["upper"])
        connection.execute(
            "DELETE FROM normalized_coordinates WHERE airfoil_id = ? "
            "AND surface = 'upper'",
            (airfoil_id,),
        )
        connection.executemany(
            "INSERT INTO normalized_coordinates VALUES (?, 'upper', ?, ?, ?)",
            [(airfoil_id, i, x, y) for i, (x, y) in enumerate(points)],
        )
        connection.execute("ALTER TABLE airfoils DROP COLUMN contour_status")
        connection.execute(
            "UPDATE schema_metadata SET value = '3' WHERE key = 'schema_version'"
        )

    recovered = get_airfoil(db, airfoil_id)
    assert recovered["contour_status"] == "validated"
    assert recovered["geometry_id"] == original["geometry_id"]
    assert recovered["normalized_coordinates"] == original["normalized_coordinates"]
    assert recovered["sources"] == original["sources"]
    with connect(db) as connection:
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        assert (
            int(
                connection.execute(
                    "SELECT value FROM schema_metadata WHERE key = 'schema_version'"
                ).fetchone()["value"]
            )
            == SCHEMA_VERSION
        )
    repeated = import_provider(db, provider)
    assert repeated["duplicates"] == 1
    assert repeated["new_sources"] == 0


def test_uiuc_local_archive_checksum_provenance_and_idempotence(tmp_path, capsys):
    archive = tmp_path / "coord_seligFmt.zip"
    db = tmp_path / "catalog.sqlite3"
    with zipfile.ZipFile(archive, "w") as bundle:
        bundle.writestr("sample.dat", generate_naca_dat("4412"))
        bundle.writestr("broken.dat", "not coordinates")
    archive_hash = hashlib.sha256(archive.read_bytes()).hexdigest()
    provider = UiucArchiveProvider(archive)
    dry = import_provider(db, provider, dry_run=True)
    assert dry["accepted"] == dry["rejected"] == 1
    assert not db.exists()

    assert main(["airfoil", "--db", str(db), "import-uiuc", str(archive)]) == 0
    capsys.readouterr()
    geometry = get_airfoil(db, 1)
    source = geometry["sources"][0]
    assert source["provider_id"] == "uiuc-local-archive"
    assert source["dataset_version"] == f"sha256:{archive_hash}"
    assert source["source_url"] == UIUC_ARCHIVE_URL
    assert source["license"] is None
    assert source["original_filename"] == "sample.dat"
    manifest = build_manifest(db)
    assert manifest["contour_status_counts"] == {"validated": 1}
    assert manifest["validation_summary"]["rejected"] == 1
    assert (
        manifest["import_configuration"]["sessions"][0]["configuration"][
            "archive_sha256"
        ]
        == archive_hash
    )
    repeated = import_provider(db, provider)
    assert repeated["accepted"] == 1
    assert repeated["duplicates"] == 1
    assert repeated["new_sources"] == 0
