import hashlib
import json
import math
import zipfile
from dataclasses import replace

import pytest

from kutta_core.airfoils import providers as airfoil_providers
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
    naca_source_record,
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


def test_zip_import_enforces_member_total_size_and_file_count_limits(
    tmp_path, monkeypatch
):
    oversized_archive = tmp_path / "oversized.zip"
    with zipfile.ZipFile(oversized_archive, "w") as archive:
        archive.writestr("a.dat", b"123456789")
    member_limited = LocalZipProvider(oversized_archive)
    member_limited.max_member_size = 8
    member_result = list(member_limited.records())
    assert "exceeds 8 byte limit" in member_result[0].acquisition_error

    total_archive = tmp_path / "total.zip"
    with zipfile.ZipFile(total_archive, "w") as archive:
        archive.writestr("a.dat", b"1234567")
        archive.writestr("b.dat", b"1234567")
    total_limited = LocalZipProvider(total_archive)
    total_limited.max_total_uncompressed_size = 12
    total_result = list(total_limited.records())
    assert "12 byte total uncompressed" in total_result[0].acquisition_error

    count_archive = tmp_path / "count.zip"
    with zipfile.ZipFile(count_archive, "w") as archive:
        for index in range(3):
            archive.writestr(f"{index}.dat", VALID)
    count_limited = LocalZipProvider(count_archive)
    count_limited.max_member_count = 2
    monkeypatch.setattr(
        airfoil_providers.zipfile,
        "ZipFile",
        lambda *_args, **_kwargs: pytest.fail(
            "member-count limit must run before ZipFile materializes entries"
        ),
    )
    count_result = list(count_limited.records())
    assert "more than 2 members" in count_result[0].acquisition_error


def test_zip_import_enforces_central_directory_limit_before_member_read(tmp_path):
    archive_path = tmp_path / "central-directory.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("section.dat", VALID)
    provider = LocalZipProvider(archive_path)
    provider.max_central_directory_size = 1

    result = list(provider.records())

    assert len(result) == 1
    assert "central directory exceeds 1 byte limit" in result[0].acquisition_error


def test_zip_import_reports_unsupported_members_and_rejects_symlinks(tmp_path):
    archive_path = tmp_path / "unsupported.zip"
    link = zipfile.ZipInfo("link.dat")
    link.external_attr = 0o120777 << 16
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("notes.txt", "not a coordinate format")
        archive.writestr(link, "target.dat")

    report = import_provider(
        tmp_path / "airfoils.sqlite3", LocalZipProvider(archive_path)
    )

    assert report["rejected"] == 2
    assert {item["reason"] for item in report["items"]} == {
        "unsupported archive member type; expected .dat",
        "symbolic links are not accepted in ZIP archives",
    }


def test_zip_import_reports_corrupted_members(tmp_path):
    archive_path = tmp_path / "corrupted.zip"
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("corrupted.dat", VALID)
    archive_bytes = bytearray(archive_path.read_bytes())
    payload_start = archive_bytes.index(b"PK\x03\x04") + 30
    filename_length = int.from_bytes(
        archive_bytes[payload_start - 4 : payload_start - 2], "little"
    )
    extra_length = int.from_bytes(
        archive_bytes[payload_start - 2 : payload_start], "little"
    )
    archive_bytes[payload_start + filename_length + extra_length + 5] ^= 0x01
    archive_path.write_bytes(archive_bytes)

    report = import_provider(
        tmp_path / "airfoils.sqlite3", LocalZipProvider(archive_path)
    )

    assert report["rejected"] == 1
    assert "cannot read archive member" in report["items"][0]["reason"]


def test_zip_import_reports_unsupported_compression_method(tmp_path):
    archive_path = tmp_path / "unsupported-compression.zip"
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("section.dat", VALID)
    archive_bytes = bytearray(archive_path.read_bytes())
    local_header = archive_bytes.index(b"PK\x03\x04")
    central_header = archive_bytes.index(b"PK\x01\x02")
    archive_bytes[local_header + 8 : local_header + 10] = (99).to_bytes(2, "little")
    archive_bytes[central_header + 10 : central_header + 12] = (99).to_bytes(
        2, "little"
    )
    archive_path.write_bytes(archive_bytes)

    report = import_provider(
        tmp_path / "airfoils.sqlite3", LocalZipProvider(archive_path)
    )

    assert report["rejected"] == 1
    assert "cannot read archive member" in report["items"][0]["reason"]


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


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("attribution", "Updated attribution"),
        ("license_name", "MIT"),
        ("source_reference", "https://example.invalid/reference"),
        ("source_identifier", "catalog-id-2"),
        ("display_name", "Alternate designation"),
        ("dataset_version", "naca-fixture-v2"),
    ],
)
def test_dry_run_uses_actual_source_fingerprint_for_metadata_overrides(
    tmp_path, field, value
):
    class Provider:
        provider_id = "analytical-naca"
        dataset_version = "naca-four-digit-generator-2"

        def __init__(self, record):
            self.record = record

        def records(self):
            yield self.record

    database = tmp_path / f"{field}.sqlite3"
    record = naca_source_record("2412", points=51)
    provider = Provider(record)
    import_provider(database, provider)
    options = {field: value}
    before_bytes = database.read_bytes()
    before_mtime = database.stat().st_mtime_ns

    dry_run = import_provider(database, provider, dry_run=True, **options)

    assert dry_run["new_sources"] == 1
    assert database.read_bytes() == before_bytes
    assert database.stat().st_mtime_ns == before_mtime
    actual = import_provider(database, provider, **options)

    assert actual["new_sources"] == 1
    assert actual["duplicates"] == 1
    assert database_stats(database)["source_records"] == 2


@pytest.mark.parametrize("changed", ["coordinate_format", "original_filename"])
def test_dry_run_matches_actual_source_fingerprint_for_file_metadata(tmp_path, changed):
    class Provider:
        provider_id = "analytical-naca"
        dataset_version = "naca-four-digit-generator-2"

        def __init__(self, record):
            self.record = record

        def records(self):
            yield self.record

    initial = naca_source_record("2412", points=51)
    database = tmp_path / f"{changed}.sqlite3"
    import_provider(database, Provider(initial))

    if changed == "original_filename":
        replacement = replace(initial, original_filename="NACA2412 alternate.dat")
    else:
        parsed = parse_dat(initial.raw_content.decode())
        upper = parsed.upper_surface
        lower = parsed.lower_surface
        rows = [parsed.name, f"{len(upper)} {len(lower)}"]
        rows.extend(f"{x:.12f} {y:.12f}" for x, y in upper)
        rows.extend(f"{x:.12f} {y:.12f}" for x, y in lower)
        raw = ("\n".join(rows) + "\n").encode()
        replacement = replace(
            initial,
            raw_content=raw,
            checksum=hashlib.sha256(raw).hexdigest(),
            coordinate_format="lednicer",
        )
    provider = Provider(replacement)

    dry_run = import_provider(database, provider, dry_run=True)
    actual = import_provider(database, provider)

    assert dry_run["new_sources"] == 1
    assert actual["new_sources"] == 1
    assert actual["duplicates"] == 1


def test_repeated_dry_run_reports_no_new_source_and_does_not_create_database(tmp_path):
    provider = type(
        "Provider",
        (),
        {
            "provider_id": "analytical-naca",
            "dataset_version": "naca-four-digit-generator-2",
            "records": lambda self: iter([naca_source_record("2412", points=51)]),
        },
    )()
    database = tmp_path / "dry-run.sqlite3"

    absent = import_provider(database, provider, dry_run=True)
    import_provider(database, provider)
    present = import_provider(database, provider, dry_run=True)

    assert absent["new_sources"] == 1
    assert present["new_sources"] == 0
    assert present["duplicates"] == 1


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
    for surface in (geometry.upper_surface, geometry.lower_surface):
        assert any(
            x == pytest.approx(0.0) and y == pytest.approx(0.0) for x, y in surface
        )
    assert open_geometry.upper_surface[-1][1] - open_geometry.lower_surface[-1][1] > 0


@pytest.mark.parametrize(
    ("designation", "m", "p", "thickness"),
    [("0012", 0.0, 0.0, 0.12), ("2412", 0.02, 0.4, 0.12), ("4412", 0.04, 0.4, 0.12)],
)
@pytest.mark.parametrize("spacing", ["uniform", "cosine"])
def test_naca_coordinates_match_independent_reference_equations(
    designation, m, p, thickness, spacing
):
    point_count = 41
    edge_coefficient = -0.1036
    chordwise = [
        (index / (point_count - 1))
        if spacing == "uniform"
        else (1 - math.cos(math.pi * index / (point_count - 1))) / 2
        for index in range(point_count)
    ]

    def reference_surface(x):
        yt = (
            5
            * thickness
            * (
                0.2969 * x**0.5
                - 0.1260 * x
                - 0.3516 * x**2
                + 0.2843 * x**3
                + edge_coefficient * x**4
            )
        )
        if m == 0:
            yc, slope = 0.0, 0.0
        elif x < p:
            yc = m / p**2 * (2 * p * x - x**2)
            slope = 2 * m / p**2 * (p - x)
        else:
            yc = m / (1 - p) ** 2 * (1 - 2 * p + 2 * p * x - x**2)
            slope = 2 * m / (1 - p) ** 2 * (p - x)
        angle = math.atan(slope)
        return (
            (x - yt * math.sin(angle), yc + yt * math.cos(angle)),
            (x + yt * math.sin(angle), yc - yt * math.cos(angle)),
        )

    expected = [reference_surface(x)[0] for x in reversed(chordwise)]
    expected.extend(reference_surface(x)[1] for x in chordwise[1:])
    generated = [
        tuple(map(float, line.split()))
        for line in generate_naca_dat(
            designation, points=point_count, spacing=spacing, trailing_edge="closed"
        ).splitlines()[1:]
    ]

    assert len(generated) == len(expected)
    for actual, reference in zip(generated, expected, strict=True):
        assert actual == pytest.approx(reference, abs=5e-12)
    assert parse_dat(
        generate_naca_dat(
            designation, points=point_count, spacing=spacing, trailing_edge="closed"
        )
    )


@pytest.mark.parametrize(
    ("designation", "upper", "lower"),
    [
        ("0012", (0.25, 0.0594075), (0.25, -0.0594075)),
        (
            "2412",
            (0.247773783509, 0.076553273105),
            (0.252226216491, -0.042178273105),
        ),
        (
            "4412",
            (0.245556916150, 0.093616118002),
            (0.254443083850, -0.024866118002),
        ),
    ],
)
def test_naca_reference_coordinates_at_quarter_chord(designation, upper, lower):
    rows = generate_naca_dat(
        designation, points=5, spacing="uniform", trailing_edge="closed"
    ).splitlines()[1:]
    coordinates = [tuple(map(float, row.split())) for row in rows]

    assert coordinates[3] == pytest.approx(upper, abs=5e-12)
    assert coordinates[5] == pytest.approx(lower, abs=5e-12)


def test_open_trailing_edge_preserves_normal_offset_endpoints_and_generator_version():
    record = naca_source_record("2412", points=101, trailing_edge="open")
    geometry = parse_dat(record.raw_content.decode())

    assert record.dataset_version == "naca-four-digit-generator-2"
    assert geometry.upper_surface[-1][0] > 1
    assert geometry.lower_surface[-1][0] < 1
    assert geometry.upper_surface[-1][1] > geometry.lower_surface[-1][1]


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
    assert record["sources"][0]["dataset_version"] == "naca-four-digit-generator-2"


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
