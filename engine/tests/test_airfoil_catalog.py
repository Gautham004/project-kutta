"""Population and audit of local-only analytical and imported geometry."""

import hashlib
import json
import sqlite3
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from kutta_core.airfoils.catalog import (
    NacaFamilyProvider,
    audit_catalog,
    naca_family,
)
from kutta_core.airfoils.database import (
    database_stats,
    get_import_report,
)
from kutta_core.airfoils.ingestion import import_provider
from kutta_core.airfoils.naca import (
    AnalyticalNacaProvider,
    generate_naca_dat,
    naca_source_record,
)
from kutta_core.airfoils.providers import LocalDirectoryProvider
from kutta_core.cli import main
from kutta_core.datasets.polar import canonical
from kutta_core.datasets.sources import catalog_section


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_profiles_are_versioned_unique_and_reproducible():
    starter, expanded = naca_family("starter"), naca_family("expanded")
    assert len(starter) == len(set(starter)) == 42
    assert len(expanded) == len(set(expanded)) == 703
    assert set(starter) < set(expanded)
    assert expanded == tuple(sorted(expanded))
    assert expanded[0] == "0006"
    assert expanded[-1] == "6724"
    assert all(name[1] == "0" for name in expanded if name[0] == "0")
    assert NacaFamilyProvider("expanded").configuration["profile_version"] == 1
    assert next(NacaFamilyProvider().records()) == naca_source_record("0006")
    with pytest.raises(ValueError, match="unknown NACA family"):
        naca_family("unknown")


def test_family_dry_run_and_repeat_source_idempotence(tmp_path):
    db = tmp_path / "catalog.sqlite"
    provider = NacaFamilyProvider()
    dry = import_provider(db, provider, dry_run=True)
    assert dry["accepted"] == dry["new_sources"] == 42
    assert not db.exists()

    first = import_provider(db, AnalyticalNacaProvider("2412"))
    result = import_provider(db, provider)
    assert result["accepted"] == 42
    assert result["duplicates"] == 1
    assert result["new_sources"] == 41
    assert database_stats(db)["geometries"] == 42
    session = get_import_report(db, result["session_id"])
    assert session["configuration"]["profile"] == "starter"
    assert len(session["configuration"]["designations"]) == 42

    before = digest(db)
    audit = audit_catalog(db)
    assert digest(db) == before
    schema = json.loads(
        (
            Path(__file__).resolve().parents[2] / "schemas/catalog-audit-v1.schema.json"
        ).read_text(encoding="utf-8")
    )
    Draft202012Validator(schema).validate(audit)
    assert audit["local_geometry_ready_count"] == 42
    assert audit["source_status_counts"] == {"VERIFIED": 42}
    assert audit["physical_validity"] == "NOT_ESTABLISHED"
    assert audit["redistribution_permission"] == "NOT_DETERMINED"
    assert len(audit["candidate_airfoil_ids"]) == 42
    assert audit["records"] == sorted(
        audit["records"], key=lambda record: record["geometry_id"]
    )

    # Identity of the audit contour must match Phase 7's dataset digest.
    target = next(
        row
        for row in audit["records"]
        if row["airfoil_id"] == first["items"][0]["airfoil_id"]
    )
    section = catalog_section(db, target["airfoil_id"])
    assert (
        target["contour_sha256"]
        == hashlib.sha256(canonical(section.contour()).encode()).hexdigest()
    )

    repeat = import_provider(db, provider, dry_run=True)
    assert repeat["duplicates"] == 42 and repeat["new_sources"] == 0
    assert digest(db) == before
    repeat = import_provider(db, provider)
    assert repeat["duplicates"] == 42 and repeat["new_sources"] == 0
    assert database_stats(db)["source_records"] == 42
    assert audit_catalog(db)["candidate_airfoil_ids"] == audit["candidate_airfoil_ids"]


def test_audit_reports_alias_ambiguity_and_historical_rejections(tmp_path):
    directory = tmp_path / "input"
    directory.mkdir()
    for name in ("0012", "2412"):
        data = generate_naca_dat(name).replace(f"NACA {name}", "Demo foil", 1)
        (directory / f"{name}.dat").write_text(data, encoding="utf-8")
    (directory / "bad.dat").write_text("broken\ninvalid\n", encoding="utf-8")
    db = tmp_path / "catalog.sqlite"
    report = import_provider(db, LocalDirectoryProvider(directory))
    assert report["accepted"] == 2 and report["rejected"] == 1
    audit = audit_catalog(db)
    assert audit["geometry_count"] == audit["local_geometry_ready_count"] == 2
    assert len(audit["ambiguous_aliases"]["demo foil"]) == 2
    assert all(row["ambiguous_aliases"] == ["Demo foil"] for row in audit["records"])
    assert audit["historical_rejection_attempts"][0]["attempts"] == 1
    assert audit["historical_import_session_counts"] == {"completed_with_errors": 1}


@pytest.mark.parametrize(
    "mutation, status, reason",
    [
        (
            "UPDATE airfoil_sources SET file_checksum = 'bad'",
            "MISMATCH",
            "source file checksum mismatch",
        ),
        (
            "UPDATE raw_coordinates SET y = y + 0.001 WHERE sequence = 10",
            "MISMATCH",
            "parsed source coordinates mismatch",
        ),
        (
            "UPDATE normalized_coordinates SET y_over_c = y_over_c + 0.01 "
            "WHERE surface = 'upper' AND sequence = 10",
            "VERIFIED",
            "no verified source reproduces the ordered contour",
        ),
        (
            "UPDATE airfoils SET max_thickness = max_thickness + 0.02",
            "VERIFIED",
            "stored geometry metrics disagree",
        ),
        (
            "UPDATE airfoil_sources SET raw_content = NULL",
            "UNVERIFIABLE",
            "no verified source reproduces the ordered contour",
        ),
        (
            "UPDATE airfoils SET contour_status = 'legacy_unverified'",
            "VERIFIED",
            "stored contour",
        ),
    ],
)
def test_audit_quarantines_suspicious_records(tmp_path, mutation, status, reason):
    db = tmp_path / "catalog.sqlite"
    import_provider(db, AnalyticalNacaProvider("2412"))
    with sqlite3.connect(db) as connection:
        connection.execute(mutation)
    before = digest(db)
    audit = audit_catalog(db)
    record = audit["records"][0]
    assert audit["candidate_airfoil_ids"] == []
    assert audit["review_required_count"] == 1
    assert record["source_records"][0]["status"] == status
    assert reason in json.dumps(record)
    assert digest(db) == before


def test_audit_refuses_missing_old_and_structurally_invalid_catalog(tmp_path):
    db = tmp_path / "catalog.sqlite"
    with pytest.raises(ValueError, match="not found"):
        audit_catalog(db)
    assert not db.exists()
    import_provider(db, AnalyticalNacaProvider("0012"))
    with sqlite3.connect(db) as connection:
        connection.execute("UPDATE schema_metadata SET value = '3'")
    before = digest(db)
    with pytest.raises(ValueError, match="requires schema"):
        audit_catalog(db)
    assert digest(db) == before
    with sqlite3.connect(db) as connection:
        connection.execute("UPDATE schema_metadata SET value = '4'")
        connection.execute("DELETE FROM airfoil_aliases")
    before = digest(db)
    with pytest.raises(ValueError, match="foreign_key_check"):
        audit_catalog(db)
    assert digest(db) == before


def test_cli_outputs_json_and_review_required_exit_status(tmp_path, capsys):
    db = tmp_path / "catalog.sqlite"
    command = ["airfoil", "--db", str(db)]
    assert main([*command, "generate-naca-family", "--dry-run"]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["accepted"] == 42 and not db.exists()
    assert main([*command, "audit"]) == 2
    assert "catalog not found" in capsys.readouterr().err
    import_provider(db, AnalyticalNacaProvider("0012"))
    assert main([*command, "audit"]) == 0
    assert json.loads(capsys.readouterr().out)["local_geometry_ready_count"] == 1
    with sqlite3.connect(db) as connection:
        connection.execute("UPDATE airfoil_sources SET file_checksum = NULL")
    assert main([*command, "audit"]) == 2
    assert json.loads(capsys.readouterr().out)["review_required_count"] == 1
