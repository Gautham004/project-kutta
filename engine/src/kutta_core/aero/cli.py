"""CLI commands for local section aerodynamics."""

from __future__ import annotations

import argparse
import csv
import io
import json
import sqlite3
import sys
from collections.abc import Sequence
from pathlib import Path

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import (
    DEFAULT_MACH,
    DEFAULT_N_CRIT,
    DEFAULT_XTR,
    OperatingPoint,
    SectionResult,
)
from kutta_core.aero.neuralfoil_adapter import (
    DEFAULT_MODEL_SIZE,
    MODEL_SIZES,
    NeuralFoilSolver,
)
from kutta_core.aero.polar import alpha_grid, run_sweep
from kutta_core.airfoils.database import get_airfoil
from kutta_core.airfoils.geometry import GeometryError, parse_dat
from kutta_core.airfoils.naca import naca_source_record

_CSV_COLUMNS = (
    ("geometry", "geometry_id"),
    ("geometry", "name"),
    ("solver", "name"),
    ("solver", "version"),
    ("solver", "model"),
    ("solver", "adapter_version"),
    ("conditions", "alpha_deg"),
    ("conditions", "reynolds"),
    ("conditions", "mach"),
    ("conditions", "n_crit"),
    ("conditions", "xtr_upper"),
    ("conditions", "xtr_lower"),
    ("outputs", "cl"),
    ("outputs", "cd"),
    ("outputs", "cm"),
    ("outputs", "cl_over_cd"),
    ("outputs", "confidence"),
    ("outputs", "transition_upper"),
    ("outputs", "transition_lower"),
)


def add_parser(subparsers: argparse._SubParsersAction) -> None:
    """Add the aero command and its subcommands to the Kutta CLI."""
    parser = subparsers.add_parser(
        "aero", help="predict two-dimensional section aerodynamics"
    )
    parser.add_argument("--db", default="airfoils.sqlite3", help="SQLite database path")
    commands = parser.add_subparsers(dest="aero_command", required=True)

    commands.add_parser("status", help="show solver availability and limits as JSON")

    analyze = commands.add_parser("analyze", help="analyze one operating point")
    _add_geometry_arguments(analyze)
    analyze.add_argument("--reynolds", type=float, required=True)
    analyze.add_argument("--alpha", type=float, required=True, help="degrees")
    _add_condition_arguments(analyze)

    polar = commands.add_parser("polar", help="analyze an angle-of-attack sweep")
    _add_geometry_arguments(polar)
    polar.add_argument(
        "--reynolds",
        type=float,
        nargs="+",
        required=True,
        help="one or more Reynolds numbers",
    )
    polar.add_argument("--alpha-min", type=float, required=True, help="degrees")
    polar.add_argument("--alpha-max", type=float, required=True, help="degrees")
    polar.add_argument("--alpha-step", type=float, required=True, help="degrees")
    _add_condition_arguments(polar)
    polar.add_argument("--format", choices=("json", "csv"), default="json")
    polar.add_argument("--output", type=Path, help="write to a file")


def _add_geometry_arguments(parser: argparse.ArgumentParser) -> None:
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--airfoil-id", type=int, help="record ID in the database")
    source.add_argument("--dat", type=Path, help="local DAT coordinate file")
    source.add_argument("--naca", help="analytical NACA four-digit designation")
    parser.add_argument(
        "--trailing-edge",
        choices=("open", "closed"),
        default="closed",
        help="trailing-edge convention for --naca (default: closed)",
    )


def _add_condition_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--mach", type=float, default=DEFAULT_MACH)
    parser.add_argument("--n-crit", type=float, default=DEFAULT_N_CRIT)
    parser.add_argument(
        "--xtr-upper",
        type=float,
        default=DEFAULT_XTR,
        help="forced upper transition x/c; 1 leaves it free",
    )
    parser.add_argument(
        "--xtr-lower",
        type=float,
        default=DEFAULT_XTR,
        help="forced lower transition x/c; 1 leaves it free",
    )
    parser.add_argument("--model", choices=MODEL_SIZES, default=DEFAULT_MODEL_SIZE)


def run(args: argparse.Namespace) -> int:
    """Execute a parsed aero subcommand.

    Exit codes: 0 if at least one point has a prediction, 1 if the airfoil was not
    found, and 2 for invalid requests or if every point failed.
    """
    if args.aero_command == "status":
        print(json.dumps(_status(), indent=2))
        return 0
    try:
        geometry = _load_geometry(args)
        if geometry is None:
            print(f"airfoil id {args.airfoil_id} not found", file=sys.stderr)
            return 1
        solver = NeuralFoilSolver(args.model)
        if args.aero_command == "analyze":
            point = OperatingPoint(
                args.alpha,
                args.reynolds,
                args.mach,
                args.n_crit,
                args.xtr_upper,
                args.xtr_lower,
            )
            results = (solver.analyze(geometry, point),)
            print(json.dumps(results[0].to_dict(), indent=2, allow_nan=False))
        else:
            sweep = run_sweep(
                solver,
                geometry,
                alphas_deg=alpha_grid(args.alpha_min, args.alpha_max, args.alpha_step),
                reynolds=args.reynolds,
                mach=args.mach,
                n_crit=args.n_crit,
                xtr_upper=args.xtr_upper,
                xtr_lower=args.xtr_lower,
            )
            results = sweep.results
            text = (
                _csv(results)
                if args.format == "csv"
                else json.dumps(sweep.to_dict(), indent=2, allow_nan=False) + "\n"
            )
            if args.output:
                args.output.write_text(text, encoding="utf-8", newline="")
                print(f"wrote {len(results)} points to {args.output}", file=sys.stderr)
            else:
                sys.stdout.write(text)
    except (OSError, ValueError, sqlite3.Error) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    if any(result.status.has_prediction for result in results):
        return 0
    print(
        f"error: {results[0].status.value}: {results[0].failure_reason}",
        file=sys.stderr,
    )
    return 2


def _status() -> dict[str, object]:
    solver = NeuralFoilSolver()
    availability = solver.availability()
    return {
        "solvers": [
            {
                "name": solver.name,
                "available": availability.available,
                "version": availability.version,
                "dependencies": availability.dependencies,
                "message": availability.message,
                "adapter_version": solver.adapter_version,
                "models": list(MODEL_SIZES),
                "default_model": DEFAULT_MODEL_SIZE,
                "capabilities": solver.capabilities.to_dict(),
            }
        ]
    }


def _load_geometry(args: argparse.Namespace) -> SectionGeometry | None:
    if args.airfoil_id is not None:
        # Opening a missing path would create an empty database.
        if not Path(args.db).is_file():
            raise GeometryError(f"database not found: {args.db}")
        record = get_airfoil(args.db, args.airfoil_id)
        return None if record is None else SectionGeometry.from_record(record)
    if args.dat is not None:
        content = args.dat.read_bytes()
        return SectionGeometry.from_airfoil(
            parse_dat(content.decode("utf-8-sig")),
            source=_source("local-dat", args.dat.name, content),
        )
    source = naca_source_record(args.naca, trailing_edge=args.trailing_edge)
    return SectionGeometry.from_airfoil(
        parse_dat(source.raw_content.decode()),
        source={
            "provider_id": source.provider_id,
            "source_name": None,
            "source_reference": source.source_reference,
            "original_filename": source.original_filename,
            "file_checksum": source.checksum,
            "dataset_version": source.dataset_version,
        },
    )


def _source(provider_id: str, filename: str, content: bytes) -> dict[str, str | None]:
    import hashlib

    return {
        "provider_id": provider_id,
        "source_name": None,
        "source_reference": None,
        "original_filename": filename,
        "file_checksum": hashlib.sha256(content).hexdigest(),
        "dataset_version": None,
    }


def _csv(results: Sequence[SectionResult]) -> str:
    """Return a flat table. Empty cells mark unavailable values."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(
        [
            "result_schema_version",
            "data_classification",
            "status",
            *("_".join(path) for path in _CSV_COLUMNS),
            "warning_codes",
            "failure_reason",
        ]
    )
    for result in results:
        data = result.to_dict()
        writer.writerow(
            [
                data["result_schema_version"],
                data["data_classification"],
                data["status"],
                *(data[group][key] for group, key in _CSV_COLUMNS),
                ";".join(warning["code"] for warning in data["warnings"]),
                data["failure_reason"],
            ]
        )
    return buffer.getvalue()
