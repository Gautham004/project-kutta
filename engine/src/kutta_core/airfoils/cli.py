"""CLI commands for importing and inspecting local airfoil geometry."""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

from kutta_core.airfoils.catalog import (
    CATALOG_PROFILES,
    NacaFamilyProvider,
    audit_catalog,
)
from kutta_core.airfoils.database import (
    database_stats,
    get_airfoil,
    get_import_report,
    list_airfoils,
)
from kutta_core.airfoils.geometry import GeometryError
from kutta_core.airfoils.ingestion import (
    import_provider,
    report_json,
    validate_provider,
)
from kutta_core.airfoils.manifest import build_manifest, write_manifest
from kutta_core.airfoils.naca import AnalyticalNacaProvider
from kutta_core.airfoils.providers import (
    LocalDatProvider,
    LocalDirectoryProvider,
    LocalZipProvider,
    UiucArchiveProvider,
    source_registry,
)


def add_parser(subparsers: argparse._SubParsersAction) -> None:
    """Add the airfoil command and its subcommands to the Kutta CLI."""
    parser = subparsers.add_parser("airfoil", help="manage local airfoil geometry")
    parser.add_argument("--db", default="airfoils.sqlite3", help="SQLite database path")
    commands = parser.add_subparsers(dest="airfoil_command", required=True)

    import_parser = commands.add_parser("import", help="import a DAT file")
    import_parser.add_argument("file", type=Path)
    import_parser.add_argument(
        "--format", choices=("auto", "selig", "lednicer"), default="auto"
    )
    import_parser.add_argument("--name", help="display name or alias")
    import_parser.add_argument("--source", help="source/catalog name")
    import_parser.add_argument("--source-reference")
    import_parser.add_argument("--source-identifier")
    import_parser.add_argument("--attribution")
    import_parser.add_argument("--license", dest="license_name")
    import_parser.add_argument("--dataset-version")

    directory_parser = commands.add_parser(
        "import-directory", help="import DAT files from a local directory"
    )
    directory_parser.add_argument("directory", type=Path)
    directory_parser.add_argument("--recursive", action="store_true")
    directory_parser.add_argument("--dry-run", action="store_true")
    _add_provenance_arguments(directory_parser)

    archive_parser = commands.add_parser(
        "import-archive", help="import DAT files from a local ZIP archive"
    )
    archive_parser.add_argument("archive", type=Path)
    archive_parser.add_argument("--dry-run", action="store_true")
    _add_provenance_arguments(archive_parser)

    uiuc_parser = commands.add_parser(
        "import-uiuc", help="import a locally downloaded UIUC coordinate ZIP"
    )
    uiuc_parser.add_argument("archive", type=Path)
    uiuc_parser.add_argument("--dry-run", action="store_true")

    validate_parser = commands.add_parser(
        "validate", help="validate a DAT file, directory, or ZIP without storing it"
    )
    validate_parser.add_argument("input", type=Path)
    validate_parser.add_argument("--recursive", action="store_true")

    naca_parser = commands.add_parser(
        "generate-naca",
        help="generate and import an analytical NACA four-digit section",
    )
    naca_parser.add_argument("designation")
    naca_parser.add_argument("--points", type=int, default=201)
    naca_parser.add_argument(
        "--spacing", choices=("cosine", "uniform"), default="cosine"
    )
    naca_parser.add_argument(
        "--trailing-edge", choices=("open", "closed"), default="closed"
    )

    family_parser = commands.add_parser(
        "generate-naca-family", help="populate a versioned analytical NACA family"
    )
    family_parser.add_argument("--profile", choices=CATALOG_PROFILES, default="starter")
    family_parser.add_argument("--dry-run", action="store_true")

    commands.add_parser(
        "audit", help="audit an existing catalog and report local geometry readiness"
    )

    commands.add_parser("sources", help="list registered data sources")
    commands.add_parser("stats", help="show local database counts")

    report_parser = commands.add_parser(
        "import-report", help="show a bulk import session report"
    )
    report_parser.add_argument("session_id")

    manifest_parser = commands.add_parser(
        "manifest", help="write or print a versioned dataset manifest"
    )
    manifest_parser.add_argument("--output", type=Path)
    manifest_parser.add_argument(
        "--dataset-name", default="Project Kutta local airfoil geometry"
    )
    manifest_parser.add_argument("--dataset-version", default="unversioned")

    list_parser = commands.add_parser("list", help="list or filter airfoils")
    list_parser.add_argument("--query", help="case-insensitive name substring")
    list_parser.add_argument("--source")
    list_parser.add_argument("--min-thickness", type=float)
    list_parser.add_argument("--max-thickness", type=float)

    inspect_parser = commands.add_parser("inspect", help="inspect a stored airfoil")
    inspect_parser.add_argument("id", type=int)


def run(args: argparse.Namespace) -> int:
    """Execute a parsed airfoil subcommand."""
    try:
        if args.airfoil_command == "import":
            report = import_provider(
                args.db,
                LocalDatProvider(args.file, coordinate_format=args.format),
                source_name=args.source,
                source_reference=args.source_reference,
                source_identifier=args.source_identifier,
                attribution=args.attribution,
                license_name=args.license_name,
                dataset_version=args.dataset_version,
                display_name=args.name,
            )
            item = report["items"][0]
            if item["status"] == "rejected":
                print(f"error: {item['reason']}", file=sys.stderr)
                return 2
            print(
                json.dumps(
                    {
                        "id": item["airfoil_id"],
                        "name": item["name"],
                        "geometry_id": item["geometry_id"],
                        "duplicate": item["duplicate"],
                        "session_id": report["session_id"],
                    }
                )
            )
            return 0
        if args.airfoil_command == "sources":
            print(json.dumps(source_registry(), indent=2))
            return 0
        if args.airfoil_command == "stats":
            stats = database_stats(args.db)
            path = Path(args.db)
            stats["database_bytes"] = path.stat().st_size if path.exists() else 0
            print(json.dumps(stats, indent=2))
            return 0
        if args.airfoil_command == "import-report":
            report = get_import_report(args.db, args.session_id)
            if report is None:
                print(f"import session {args.session_id} not found", file=sys.stderr)
                return 1
            print(json.dumps(report, indent=2))
            return 0
        if args.airfoil_command == "manifest":
            if args.output:
                manifest = write_manifest(
                    args.db,
                    args.output,
                    dataset_name=args.dataset_name,
                    dataset_version=args.dataset_version,
                )
            else:
                manifest = build_manifest(
                    args.db,
                    dataset_name=args.dataset_name,
                    dataset_version=args.dataset_version,
                )
            print(json.dumps(manifest, indent=2, sort_keys=True))
            return 0
        if args.airfoil_command == "audit":
            report = audit_catalog(args.db)
            print(json.dumps(report, indent=2, sort_keys=True, allow_nan=False))
            return 0 if report["review_required_count"] == 0 else 2
        if args.airfoil_command == "generate-naca-family":
            report = import_provider(
                args.db, NacaFamilyProvider(args.profile), dry_run=args.dry_run
            )
            print(report_json(report))
            return 0 if report["rejected"] == 0 else 2
        if args.airfoil_command == "generate-naca":
            provider = AnalyticalNacaProvider(
                args.designation,
                points=args.points,
                spacing=args.spacing,
                trailing_edge=args.trailing_edge,
            )
            print(report_json(import_provider(args.db, provider)))
            return 0
        if args.airfoil_command == "import-uiuc":
            provider = UiucArchiveProvider(args.archive)
            print(
                report_json(
                    import_provider(
                        args.db, provider, dry_run=args.dry_run, progress=_progress
                    )
                )
            )
            return 0
        if args.airfoil_command in {"import-directory", "import-archive"}:
            provider = (
                LocalDirectoryProvider(args.directory, recursive=args.recursive)
                if args.airfoil_command == "import-directory"
                else LocalZipProvider(args.archive)
            )
            print(
                report_json(
                    import_provider(
                        args.db,
                        provider,
                        dry_run=args.dry_run,
                        progress=_progress,
                        source_name=args.source_name,
                        source_reference=args.source_reference,
                        attribution=args.attribution,
                        license_name=args.license_name,
                        dataset_version=args.dataset_version,
                    )
                )
            )
            return 0
        if args.airfoil_command == "validate":
            if args.input.is_dir():
                provider = LocalDirectoryProvider(args.input, recursive=args.recursive)
            elif args.input.suffix.casefold() == ".zip":
                provider = LocalZipProvider(args.input)
            else:
                provider = LocalDatProvider(args.input)
            print(report_json(validate_provider(provider, _progress)))
            return 0
        if args.airfoil_command == "list":
            records = list_airfoils(
                args.db,
                query=args.query,
                source_name=args.source,
                min_thickness=args.min_thickness,
                max_thickness=args.max_thickness,
            )
            for record in records:
                print(
                    f"{record['id']}\t{', '.join(record['aliases'])}\t"
                    f"t/c={record['max_thickness']:.6f}\t"
                    f"camber/c={record['max_camber']:.6f}\t"
                    f"sources={len(record['sources'])}\t"
                    f"contour={record['contour_status']}"
                )
            return 0
        record = get_airfoil(args.db, args.id)
        if record is None:
            print(f"airfoil id {args.id} not found", file=sys.stderr)
            return 1
        print(json.dumps(record, indent=2))
        return 0
    except (OSError, UnicodeError, GeometryError, sqlite3.Error) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    except ValueError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2


def _add_provenance_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--source", dest="source_name")
    parser.add_argument("--source-reference")
    parser.add_argument("--attribution")
    parser.add_argument("--license", dest="license_name")
    parser.add_argument("--dataset-version")


def _progress(count: int, filename: str) -> None:
    print(f"processed {count}: {filename}", file=sys.stderr)
