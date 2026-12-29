import hashlib
import json
import zipfile

import pytest

from kutta_core.airfoils.database import (
    SCHEMA_VERSION,
    connect,
    database_stats,
    get_airfoil,
    get_import_report,
)
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.ingestion import import_provider, validate_provider
from kutta_core.airfoils.manifest import build_manifest
from kutta_core.airfoils.naca import (
    generate_naca_dat,
    parse_naca_designation,
)
from kutta_core.airfoils.providers import (
    LocalDatProvider,
    LocalDirectoryProvider,
    LocalZipProvider,
    SourceRecord,
)
from kutta_core.cli import main

VALID = """Test section
1 0
0.7 0.06
0.3 0.09
0 0
0.3 -0.09
0.7 -0.06
1 0
"""

INVALID = """broken section
not coordinates
"""


def test_directory_bulk_import_isolates_bad_files_and_keeps_raw_content(tmp_path):
    source = tmp_path / "input"
    source.mkdir()
    (source / "valid.dat").write_text(VALID, encoding="utf-8")
    (source / "bad.dat").write_text(INVALID, encoding="utf-8")
    database = tmp_path / "airfoils.sqlite3"

    report = import_provider(database, LocalDirectoryProvider(source))

    assert report["files_processed"] == 2
    assert report["accepted"] == 1
    assert report["rejected"] == 1
    assert report["status"] == "completed_with_errors"
    assert "invalid coordinate row" in report["items"][0]["reason"]
    record = get_airfoil(database, report["items"][1]["airfoil_id"])
    with connect(database) as connection:
        rejected_raw = connection.execute(
            """
            SELECT raw_content FROM import_session_items
            WHERE session_id = ? AND original_filename = 'bad.dat'
            """,
            (report["session_id"],),
        ).fetchone()["raw_content"]
    assert rejected_raw == INVALID.encode()
    assert record["sources"][0]["raw_content"] == VALID
    assert record["sources"][0]["original_filename"] == "valid.dat"
    assert record["sources"][0]["provider_id"] == "local-directory"
    assert record["sources"][0]["license"] is None


def test_empty_directory_and_recursive_directory_traversal(tmp_path):
    root = tmp_path / "inputs"
    root.mkdir()
    (root / "nested").mkdir()
    (root / "nested" / "section.dat").write_text(VALID, encoding="utf-8")
    database = tmp_path / "empty.sqlite3"

    empty = import_provider(database, LocalDirectoryProvider(root))
    recursive = import_provider(database, LocalDirectoryProvider(root, recursive=True))

    assert empty["files_processed"] == 0
    assert empty["status"] == "completed"
    assert recursive["accepted"] == 1
    assert recursive["items"][0]["original_filename"] == "nested/section.dat"


def test_zip_import_rejects_traversal_without_extracting(tmp_path):
    archive_path = tmp_path / "airfoils.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("safe.dat", VALID)
        archive.writestr("../outside.dat", VALID)
        archive.writestr("..\\outside-windows.dat", VALID)
        archive.writestr("C:\\outside-drive.dat", VALID)
    database = tmp_path / "airfoils.sqlite3"

    report = import_provider(database, LocalZipProvider(archive_path))

    assert report["accepted"] == 1
    assert report["rejected"] == 3
    assert all(
        item["reason"] == "unsafe archive path"
        for item in report["items"]
        if item["status"] == "rejected"
    )
    assert not (tmp_path.parent / "outside.dat").exists()


def test_repeated_imports_are_idempotent_and_keep_distinct_source_records(tmp_path):
    source = tmp_path / "section.dat"
    source.write_text(VALID, encoding="utf-8")
    database = tmp_path / "airfoils.sqlite3"

    first = import_provider(database, LocalDatProvider(source))
    second = import_provider(database, LocalDatProvider(source))
    stats = database_stats(database)
    report = get_import_report(database, first["session_id"])

    assert first["new_sources"] == 1
    assert second["duplicates"] == 1
    assert second["new_sources"] == 0
    assert stats["geometries"] == 1
    assert stats["source_records"] == 1
    assert report["status"] == "completed"
    assert report["items"][0]["status"] == "accepted"

    alias_text = VALID.replace("Test section", "Equivalent alias")
    alias_path = tmp_path / "alias.dat"
    alias_path.write_text(alias_text, encoding="utf-8")
    third = import_provider(database, LocalDatProvider(alias_path))
    record = get_airfoil(database, third["items"][0]["airfoil_id"])
    assert third["duplicates"] == 1
    assert record["aliases"] == ["Equivalent alias", "Test section"]
    assert len(record["sources"]) == 2


def test_dry_run_does_not_create_or_modify_database(tmp_path):
    source = tmp_path / "section.dat"
    source.write_text(VALID, encoding="utf-8")
    database = tmp_path / "not-created.sqlite3"

    report = import_provider(database, LocalDatProvider(source), dry_run=True)

    assert report["dry_run"] is True
    assert report["accepted"] == 1
    assert report["session_id"] is None
    assert not database.exists()


def test_provider_checksum_mismatch_is_rejected_in_real_and_dry_run_imports(tmp_path):
    class BadChecksumProvider:
        provider_id = "test-provider"
        dataset_version = None

        def records(self):
            yield SourceRecord(
                designation="Bad checksum",
                provider_id=self.provider_id,
                original_filename="bad-checksum.dat",
                raw_content=VALID.encode(),
                source_reference="test:bad-checksum",
                attribution=None,
                license_name=None,
                acquired_at="2026-01-01T00:00:00Z",
                checksum="0" * 64,
            )

    database = tmp_path / "checksum.sqlite3"
    dry_run = import_provider(database, BadChecksumProvider(), dry_run=True)
    imported = import_provider(database, BadChecksumProvider())

    assert dry_run["rejected"] == imported["rejected"] == 1
    assert "checksum does not match" in dry_run["items"][0]["reason"]
    assert database_stats(database)["geometries"] == 0


def test_cli_supports_import_validate_sources_and_manifest(tmp_path, capsys):
    directory = tmp_path / "inputs"
    directory.mkdir()
    (directory / "section.dat").write_text(VALID, encoding="utf-8")
    database = tmp_path / "airfoils.sqlite3"

    assert main(["airfoil", "validate", str(directory)]) == 0
    assert json.loads(capsys.readouterr().out)["accepted"] == 1
    assert (
        main(
            [
                "airfoil",
                "--db",
                str(database),
                "import-directory",
                str(directory),
            ]
        )
        == 0
    )
    imported = json.loads(capsys.readouterr().out)
    assert imported["accepted"] == 1
    assert (
        main(
            [
                "airfoil",
                "--db",
                str(database),
                "import-report",
                imported["session_id"],
            ]
        )
        == 0
    )
    assert json.loads(capsys.readouterr().out)["files_processed"] == 1
    assert main(["airfoil", "sources"]) == 0
    assert "uiuc" in capsys.readouterr().out
    assert main(["airfoil", "--db", str(database), "manifest"]) == 0
    manifest = json.loads(capsys.readouterr().out)
    assert manifest["compatible_schema_version"] == SCHEMA_VERSION
    assert manifest["geometry_count"] == 1
    assert build_manifest(database)["source_record_count"] == 1


def test_naca_nominal_parameters_geometry_and_edge_conventions():
    parameters = parse_naca_designation("2412")
    geometry = parse_dat(
        generate_naca_dat("2412", points=801, spacing="cosine", trailing_edge="closed")
    )
    open_geometry = parse_dat(
        generate_naca_dat("2412", points=801, trailing_edge="open")
    )

    assert parameters.maximum_camber == pytest.approx(0.02)
    assert parameters.camber_position == pytest.approx(0.4)
    assert parameters.maximum_thickness == pytest.approx(0.12)
    assert geometry.max_thickness == pytest.approx(0.12, abs=0.001)
    assert geometry.max_camber == pytest.approx(0.02, abs=0.001)
    assert geometry.max_camber_x == pytest.approx(0.4, abs=0.01)
    assert geometry.upper_surface[0][0] == pytest.approx(0.0)
    assert geometry.lower_surface[0][0] == pytest.approx(0.0)
    assert geometry.upper_surface[-1][1] == pytest.approx(0.0, abs=1e-10)
    assert geometry.lower_surface[-1][1] == pytest.approx(0.0, abs=1e-10)
    assert open_geometry.upper_surface[-1][1] - open_geometry.lower_surface[-1][1] > 0


@pytest.mark.parametrize(
    ("spacing", "trailing_edge"),
    [("uniform", "open"), ("cosine", "closed")],
)
def test_naca_configuration_is_deterministic(spacing, trailing_edge):
    first = generate_naca_dat(
        "0012", points=51, spacing=spacing, trailing_edge=trailing_edge
    )
    second = generate_naca_dat(
        "NACA 0012", points=51, spacing=spacing, trailing_edge=trailing_edge
    )
    assert first == second


def test_naca_invalid_resolution_and_designation_are_rejected():
    with pytest.raises(ValueError, match="between 5 and 10001"):
        generate_naca_dat("0012", points=4)
    with pytest.raises(ValueError, match="four-digit"):
        generate_naca_dat("23012")


@pytest.mark.parametrize(
    "designation",
    [
        "0006",
        "0009",
        "0012",
        "0015",
        "0018",
        "0021",
        "2412",
        "2415",
        "4412",
        "4415",
    ],
)
def test_starter_naca_designations_generate_valid_geometry(designation):
    assert (
        parse_dat(generate_naca_dat(designation, points=51)).name
        == f"NACA {designation}"
    )


def test_geometrically_distinct_variants_with_similar_names_stay_distinct(tmp_path):
    database = tmp_path / "variants.sqlite3"
    first_text = VALID.replace("Test section", "NACA-like")
    second_text = first_text.replace("0.09", "0.08")
    first = parse_dat(first_text)
    second = parse_dat(second_text)
    first_file = tmp_path / "one.dat"
    second_file = tmp_path / "two.dat"
    first_file.write_text(first_text, encoding="utf-8")
    second_file.write_text(second_text, encoding="utf-8")

    import_provider(database, LocalDatProvider(first_file))
    import_provider(database, LocalDatProvider(second_file))

    assert first.geometry_id != second.geometry_id
    assert database_stats(database)["geometries"] == 2


def test_analytical_naca_cli_import_is_tagged_as_generated(tmp_path, capsys):
    database = tmp_path / "airfoils.sqlite3"

    assert (
        main(
            [
                "airfoil",
                "--db",
                str(database),
                "generate-naca",
                "0012",
                "--points",
                "101",
            ]
        )
        == 0
    )
    report = json.loads(capsys.readouterr().out)
    record = get_airfoil(database, report["items"][0]["airfoil_id"])
    assert record["sources"][0]["provider_id"] == "analytical-naca"
    assert record["sources"][0]["attribution"] == "Generated locally by Project Kutta"
    assert record["sources"][0]["dataset_version"] == "naca-four-digit-generator-1"


def test_interrupted_import_keeps_completed_items_and_marks_session_failed(tmp_path):
    source = tmp_path / "inputs"
    source.mkdir()
    (source / "a.dat").write_text(VALID, encoding="utf-8")
    (source / "b.dat").write_text(
        VALID.replace("Test section", "Other"), encoding="utf-8"
    )

    def interrupt_after_first(count, _filename):
        if count == 1:
            raise RuntimeError("interrupted test")

    with pytest.raises(RuntimeError, match="interrupted test"):
        import_provider(
            tmp_path / "airfoils.sqlite3",
            LocalDirectoryProvider(source),
            progress=interrupt_after_first,
        )

    with connect(tmp_path / "airfoils.sqlite3") as connection:
        report = connection.execute(
            "SELECT id, status, files_processed FROM import_sessions"
        ).fetchone()
    assert report["status"] == "failed"
    assert report["files_processed"] == 1


def test_archive_validation_is_offline_and_reports_malformed_coordinates(tmp_path):
    archive_path = tmp_path / "bad.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("bad.dat", INVALID)

    report = validate_provider(LocalZipProvider(archive_path))

    assert report["rejected"] == 1
    assert "invalid coordinate row" in report["items"][0]["reason"]


def test_invalid_file_import_does_not_discard_valid_neighbor(tmp_path):
    source = tmp_path / "mixed"
    source.mkdir()
    (source / "valid.dat").write_text(VALID, encoding="utf-8")
    (source / "malformed.dat").write_text("Bad\n1 0\nnope\n", encoding="utf-8")
    report = import_provider(
        tmp_path / "airfoils.sqlite3", LocalDirectoryProvider(source)
    )

    assert report["accepted"] == 1
    assert report["rejected"] == 1
    assert report["items"][0]["reason"]


def test_synthetic_thousand_file_bulk_import_and_duplicate_handling(tmp_path):
    class SyntheticProvider:
        provider_id = "synthetic-benchmark"
        dataset_version = "synthetic-1"

        def records(self):
            for index in range(1000):
                geometry_index = index if index < 900 else index - 900
                thickness = 0.04 + geometry_index / 10000
                title = f"Synthetic airfoil {index:04}"
                raw = (
                    f"{title}\n"
                    "1 0\n"
                    f"0.75 {thickness * 0.5:.8f}\n"
                    f"0.5 {thickness:.8f}\n"
                    f"0.25 {thickness * 0.75:.8f}\n"
                    "0 0\n"
                    f"0.25 {-thickness * 0.75:.8f}\n"
                    f"0.5 {-thickness:.8f}\n"
                    f"0.75 {-thickness * 0.5:.8f}\n"
                    "1 0\n"
                ).encode()
                filename = f"synthetic-{index:04}.dat"
                yield SourceRecord(
                    designation=title,
                    provider_id=self.provider_id,
                    original_filename=filename,
                    raw_content=raw,
                    source_reference=f"synthetic:{index}",
                    attribution="Synthetic test fixture",
                    license_name="Test-only",
                    acquired_at="2026-01-01T00:00:00Z",
                    checksum=hashlib.sha256(raw).hexdigest(),
                    dataset_version=self.dataset_version,
                )

    database = tmp_path / "synthetic.sqlite3"
    report = import_provider(database, SyntheticProvider())
    stats = database_stats(database)

    assert report["files_processed"] == 1000
    assert report["accepted"] == 1000
    assert report["duplicates"] == 100
    assert stats["geometries"] == 900
    assert stats["source_records"] == 1000
