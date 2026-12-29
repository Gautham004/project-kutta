import math
import sqlite3

import pytest

from kutta_core.airfoils.database import (
    SCHEMA_VERSION,
    connect,
    get_airfoil,
    import_geometry,
    list_airfoils,
)
from kutta_core.airfoils.geometry import GeometryError, parse_dat
from kutta_core.cli import main


def selig_text(name="Synthetic symmetric"):
    return f"""{name}
1.0 0.0
0.5 0.1
0.0 0.0
0.5 -0.1
1.0 0.0
"""


def lednicer_text():
    return """Synthetic symmetric Lednicer
3 3
0.0 0.0
0.5 0.1
1.0 0.0
0.0 0.0
0.5 -0.1
1.0 0.0
"""


def naca_0012_text(points=101):
    upper = []
    lower = []
    for index in range(points):
        x = index / (points - 1)
        thickness = (
            5
            * 0.12
            * (
                0.2969 * math.sqrt(x)
                - 0.1260 * x
                - 0.3516 * x**2
                + 0.2843 * x**3
                - 0.1015 * x**4
            )
        )
        upper.append((x, thickness))
        lower.append((x, -thickness))
    contour = list(reversed(upper)) + lower[1:]
    rows = "\n".join(f"{x:.12f} {y:.12f}" for x, y in contour)
    return f"NACA 0012 analytic fixture\n{rows}\n"


def test_selig_parses_and_normalizes_chord():
    geometry = parse_dat(selig_text())

    assert geometry.format == "selig"
    assert geometry.upper_surface[0] == (0.0, 0.0)
    assert geometry.upper_surface[-1][0] == 1.0
    assert geometry.max_thickness == pytest.approx(0.2)
    assert geometry.max_thickness_x == pytest.approx(0.5)
    assert geometry.max_camber == pytest.approx(0.0)


def test_normalization_and_camber_location_for_offset_chord():
    geometry = parse_dat("""Offset cambered
4 3
3 3.3
2 3
3 3.1
4 3
""")

    assert geometry.upper_surface[0] == (0.0, 0.0)
    assert geometry.upper_surface[-1][0] == 1.0
    assert geometry.max_thickness == pytest.approx(0.1)
    assert geometry.max_thickness_x == pytest.approx(0.5)
    assert geometry.max_camber == pytest.approx(0.1)
    assert geometry.max_camber_x == pytest.approx(0.5)


def test_maximum_camber_reports_magnitude_for_negative_camber():
    geometry = parse_dat("""Negative camber
1 0
0.5 -0.05
0 0
0.5 -0.15
1 0
""")

    assert geometry.max_camber == pytest.approx(0.1)
    assert geometry.max_camber_x == pytest.approx(0.5)


def test_lednicer_parses_two_surface_blocks():
    geometry = parse_dat(lednicer_text())

    assert geometry.format == "lednicer"
    assert len(geometry.raw_coordinates) == 6
    assert geometry.max_thickness == pytest.approx(0.2)


@pytest.mark.parametrize("header", ["3 3", "3.0 3.0"])
def test_lednicer_accepts_integer_and_integer_decimal_counts(header):
    text = lednicer_text().replace("3 3", header, 1)

    assert parse_dat(text).format == "lednicer"


def test_analytical_naca_0012_thickness_and_location():
    geometry = parse_dat(naca_0012_text())

    assert geometry.max_thickness == pytest.approx(0.12, abs=0.0002)
    assert geometry.max_thickness_x == pytest.approx(0.3, abs=0.015)
    assert geometry.max_camber == pytest.approx(0.0, abs=1e-12)
    assert geometry.max_camber_x == 0.0


def test_invalid_coordinate_rows_and_crossed_surfaces_are_rejected():
    with pytest.raises(GeometryError, match="cross"):
        parse_dat("""Crossed
1 0
0.75 0.2
0.5 0.05
0.25 0.2
0 0
0.25 0.1
0.5 0.1
0.75 0.3
1 0
""")
    with pytest.raises(GeometryError, match="invalid coordinate row"):
        parse_dat("""Bad row
1 0
0.5 0.1
0 0
oops
0.5 -0.1
1 0
""")


def test_zero_thickness_geometry_is_rejected():
    with pytest.raises(GeometryError, match="zero-thickness"):
        parse_dat("""Zero thickness
1 0
0.75 0
0.5 0
0.25 0
0 0
0.25 0
0.5 0
0.75 0
1 0
""")


def test_malformed_selig_ordering_is_not_sorted_into_valid_geometry():
    with pytest.raises(GeometryError, match="malformed Selig"):
        parse_dat("""Wrong point order
1 0
0.5 0.1
0.75 0.08
0 0
0.5 -0.1
1 0
""")


def test_rotated_chord_geometry_is_rejected_with_actionable_message():
    with pytest.raises(GeometryError, match="rotated chord"):
        parse_dat("""Rotated chord
1 0.1
0.5 0.2
0 0
0.5 0
1 0.1
""")


def test_malformed_lednicer_surface_ordering_is_rejected():
    with pytest.raises(GeometryError, match="malformed.*ordering"):
        parse_dat("""Wrong Lednicer order
3 3
0 0
0.8 0.1
0.5 0.1
0 0
0.5 -0.1
1 0
""")


def test_lednicer_count_mismatch_is_invalid():
    with pytest.raises(GeometryError, match="point counts"):
        parse_dat(
            """Count mismatch
3 3
0 0
1 0
0 0
""",
            "lednicer",
        )


def test_database_keeps_raw_coordinates_and_detects_duplicate(tmp_path):
    geometry = parse_dat(selig_text())
    database = tmp_path / "airfoils.sqlite3"

    airfoil_id, duplicate = import_geometry(
        database,
        geometry,
        source_name="Synthetic source",
        source_reference="catalog/001",
        attribution="Synthetic attribution",
        license_name="CC0",
    )
    scaled_text = "Scaled alias\n" + "\n".join(
        f"{x * 2 + 5} {y * 2 + 3}" for x, y in geometry.raw_coordinates
    )
    second_geometry = parse_dat(scaled_text)
    duplicate_id, was_duplicate = import_geometry(
        database,
        second_geometry,
        name="Alias",
        source_name="Second source",
        source_reference="catalog/002",
        license_name="MIT",
    )
    _, same_source_duplicate = import_geometry(
        database,
        second_geometry,
        name="Alias",
        source_name="Second source",
        source_reference="catalog/002",
        license_name="MIT",
    )
    record = get_airfoil(database, airfoil_id)

    assert not duplicate
    assert was_duplicate
    assert same_source_duplicate
    assert duplicate_id == airfoil_id
    assert set(record["aliases"]) == {"Synthetic symmetric", "Alias"}
    assert record["normalized_coordinates"]["upper"] == [
        list(point) for point in geometry.upper_surface
    ]
    assert len(record["sources"]) == 2
    assert (
        record["sources"][0]["raw_coordinates"]
        != record["sources"][1]["raw_coordinates"]
    )
    assert record["sources"][0]["license"] == "CC0"
    assert record["sources"][1]["source_name"] == "Second source"
    assert len(list_airfoils(database)) == 1


def test_database_search_filters_by_name_source_and_thickness(tmp_path):
    database = tmp_path / "airfoils.sqlite3"
    import_geometry(database, parse_dat(selig_text("Thin")), source_name="fixture")
    import_geometry(database, parse_dat(naca_0012_text(), "selig"), source_name="naca")

    results = list_airfoils(
        database, query="thin", source_name="fixture", min_thickness=0.19
    )
    assert results[0]["aliases"] == ["Thin"]


def test_geometry_id_is_stable_across_selig_and_lednicer():
    selig = parse_dat(selig_text())
    lednicer = parse_dat(lednicer_text())

    assert selig.geometry_id == lednicer.geometry_id


def test_cli_import_list_and_inspect(tmp_path, capsys):
    source = tmp_path / "synthetic.dat"
    database = tmp_path / "airfoils.sqlite3"
    source.write_text(selig_text(), encoding="utf-8")

    assert (
        main(
            [
                "airfoil",
                "--db",
                str(database),
                "import",
                str(source),
                "--source",
                "test",
            ]
        )
        == 0
    )
    imported = capsys.readouterr()
    assert '"duplicate": false' in imported.out

    assert main(["airfoil", "--db", str(database), "list", "--source", "test"]) == 0
    listed = capsys.readouterr()
    assert "Synthetic symmetric" in listed.out

    assert main(["airfoil", "--db", str(database), "inspect", "1"]) == 0
    inspected = capsys.readouterr()
    assert '"sources"' in inspected.out


def test_unversioned_phase_2a_database_migrates_with_provenance(tmp_path):
    database = tmp_path / "legacy.sqlite3"
    with sqlite3.connect(database) as connection:
        connection.executescript(
            """
            CREATE TABLE airfoils (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                geometry_id TEXT NOT NULL UNIQUE,
                format TEXT NOT NULL, max_thickness REAL NOT NULL,
                max_thickness_x REAL NOT NULL, max_camber REAL NOT NULL,
                max_camber_x REAL NOT NULL, source_name TEXT, source_reference TEXT,
                attribution TEXT, license TEXT, imported_at TEXT NOT NULL
            );
            CREATE TABLE raw_coordinates (
                airfoil_id INTEGER NOT NULL, sequence INTEGER NOT NULL,
                x REAL NOT NULL, y REAL NOT NULL,
                PRIMARY KEY (airfoil_id, sequence)
            );
            CREATE TABLE normalized_coordinates (
                airfoil_id INTEGER NOT NULL, surface TEXT NOT NULL,
                sequence INTEGER NOT NULL, x_over_c REAL NOT NULL,
                y_over_c REAL NOT NULL, PRIMARY KEY (airfoil_id, surface, sequence)
            );
            """
        )
        connection.execute(
            """
            INSERT INTO airfoils VALUES (
            7, 'Legacy name', 'legacy-geometry', 'selig', 0.2, 0.5,
                0.0, 0.0, 'Legacy source', 'legacy/ref', 'Legacy attribution',
                'CC0', '2025-01-02T03:04:05Z'
            )
            """
        )
        connection.executemany(
            "INSERT INTO raw_coordinates VALUES (7, ?, ?, ?)",
            [(0, 1, 0), (1, 0.5, 0.1), (2, 0, 0)],
        )
        connection.executemany(
            "INSERT INTO normalized_coordinates VALUES (7, ?, ?, ?, ?)",
            [
                ("upper", 0, 0, 0),
                ("upper", 1, 0.5, 0.1),
                ("upper", 2, 1, 0),
                ("lower", 0, 0, 0),
                ("lower", 1, 0.5, -0.1),
                ("lower", 2, 1, 0),
            ],
        )

    record = get_airfoil(database, 7)
    with connect(database) as connection:
        version = int(
            connection.execute(
                "SELECT value FROM schema_metadata WHERE key = 'schema_version'"
            ).fetchone()["value"]
        )

    assert version == SCHEMA_VERSION == 4
    assert record["contour_status"] == "legacy_unverified"
    assert record["aliases"] == ["Legacy name"]
    assert record["sources"][0]["source_name"] == "Legacy source"
    assert record["sources"][0]["license"] == "CC0"
    assert record["sources"][0]["imported_at"] == "2025-01-02T03:04:05Z"
    assert record["sources"][0]["provider_id"] == "manual"
    assert record["sources"][0]["raw_content"] is None
    assert record["sources"][0]["raw_coordinates"] == [[1, 0], [0.5, 0.1], [0, 0]]


def test_database_rejects_a_schema_version_newer_than_supported(tmp_path):
    database = tmp_path / "future.sqlite3"
    with sqlite3.connect(database) as connection:
        connection.execute(
            "CREATE TABLE schema_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
        )
        connection.execute(
            "INSERT INTO schema_metadata VALUES ('schema_version', '99')"
        )

    with pytest.raises(sqlite3.DatabaseError, match="newer than supported"):
        connect(database)
