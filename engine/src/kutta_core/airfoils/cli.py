"""CLI commands for importing and inspecting local airfoil geometry."""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

from kutta_core.airfoils.database import get_airfoil, import_geometry, list_airfoils
from kutta_core.airfoils.geometry import GeometryError, parse_dat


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
            text = args.file.read_text(encoding="utf-8")
            geometry = parse_dat(text, args.format)
            airfoil_id, duplicate = import_geometry(
                args.db,
                geometry,
                name=args.name,
                source_name=args.source,
                source_reference=args.source_reference,
                source_identifier=args.source_identifier,
                attribution=args.attribution,
                license_name=args.license_name,
            )
            print(
                json.dumps(
                    {
                        "id": airfoil_id,
                        "name": args.name or geometry.name,
                        "geometry_id": geometry.geometry_id,
                        "duplicate": duplicate,
                    }
                )
            )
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
                    f"sources={len(record['sources'])}"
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
