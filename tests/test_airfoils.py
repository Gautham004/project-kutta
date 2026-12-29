import math

import pytest

from kutta_airfoils.cli import main
from kutta_airfoils.database import get_airfoil, import_geometry, list_airfoils
from kutta_airfoils.geometry import GeometryError, parse_dat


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
        database, geometry, source_name="Synthetic", attribution="Test fixture"
    )
    duplicate_id, was_duplicate = import_geometry(database, geometry, name="Alias")
    record = get_airfoil(database, airfoil_id)

    assert not duplicate
    assert was_duplicate
    assert duplicate_id == airfoil_id
    assert record["raw_coordinates"] == [
        list(point) for point in geometry.raw_coordinates
    ]
    assert record["normalized_coordinates"]["upper"] == [
        list(point) for point in geometry.upper_surface
    ]
    assert record["source_name"] == "Synthetic"


def test_database_search_filters_by_name_source_and_thickness(tmp_path):
    database = tmp_path / "airfoils.sqlite3"
    import_geometry(database, parse_dat(selig_text("Thin")), source_name="fixture")
    import_geometry(database, parse_dat(naca_0012_text(), "selig"), source_name="naca")

    results = list_airfoils(
        database, query="thin", source_name="fixture", min_thickness=0.19
    )
    assert [record["name"] for record in results] == ["Thin"]


def test_geometry_id_is_stable_across_selig_and_lednicer():
    selig = parse_dat(selig_text())
    lednicer = parse_dat(lednicer_text())

    assert selig.geometry_id == lednicer.geometry_id


def test_cli_import_list_and_inspect(tmp_path, capsys):
    source = tmp_path / "synthetic.dat"
    database = tmp_path / "airfoils.sqlite3"
    source.write_text(selig_text(), encoding="utf-8")

    assert main(["--db", str(database), "import", str(source), "--source", "test"]) == 0
    imported = capsys.readouterr()
    assert '"duplicate": false' in imported.out

    assert main(["--db", str(database), "list", "--source", "test"]) == 0
    listed = capsys.readouterr()
    assert "Synthetic symmetric" in listed.out

    assert main(["--db", str(database), "inspect", "1"]) == 0
    inspected = capsys.readouterr()
    assert '"raw_coordinates"' in inspected.out
