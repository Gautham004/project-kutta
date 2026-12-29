"""Command-line interface for importing and inspecting local airfoils."""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

from .database import get_airfoil, import_geometry, list_airfoils
from .geometry import GeometryError, parse_dat


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="kutta-airfoil")
    parser.add_argument("--db", default="airfoils.sqlite3", help="SQLite database path")
    commands = parser.add_subparsers(dest="command", required=True)

    import_command = commands.add_parser("import", help="import a DAT coordinate file")
    import_command.add_argument("file", type=Path)
    import_command.add_argument(
        "--format", choices=("auto", "selig", "lednicer"), default="auto"
    )
    import_command.add_argument("--name")
    import_command.add_argument("--source")
    import_command.add_argument("--source-reference")
    import_command.add_argument("--attribution")
    import_command.add_argument("--license", dest="license_name")

    list_command = commands.add_parser("list", help="list or filter database records")
    list_command.add_argument("--query")
    list_command.add_argument("--source")
    list_command.add_argument("--min-thickness", type=float)
    list_command.add_argument("--max-thickness", type=float)

    inspect_command = commands.add_parser("inspect", help="show a stored airfoil")
    inspect_command.add_argument("id", type=int)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        if args.command == "import":
            text = args.file.read_text(encoding="utf-8")
            geometry = parse_dat(text, args.format)
            airfoil_id, duplicate = import_geometry(
                args.db,
                geometry,
                name=args.name,
                source_name=args.source,
                source_reference=args.source_reference,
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
        if args.command == "list":
            records = list_airfoils(
                args.db,
                query=args.query,
                source_name=args.source,
                min_thickness=args.min_thickness,
                max_thickness=args.max_thickness,
            )
            for record in records:
                print(
                    f"{record['id']}\t{record['name']}\t"
                    f"t/c={record['max_thickness']:.6f}\t"
                    f"camber/c={record['max_camber']:.6f}\t"
                    f"source={record['source_name'] or '-'}"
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


if __name__ == "__main__":
    raise SystemExit(main())
