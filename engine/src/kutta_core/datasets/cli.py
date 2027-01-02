"""Local-only generation, inspection, lookup and portable dataset commands."""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
import zlib
from pathlib import Path

from kutta_core.aero import (
    NeuralFoilSolver,
    OperatingPoint,
    alpha_grid,
)
from kutta_core.aero.neuralfoil_adapter import DEFAULT_MODEL_SIZE, MODEL_SIZES
from kutta_core.datasets.bundle import compress_dataset, unpack_dataset
from kutta_core.datasets.polar import (
    DatasetError,
    PolarDataset,
    PolarGrid,
    build_dataset,
)
from kutta_core.datasets.shards import (
    DEFAULT_SHARD_NODES,
    DEFAULT_TOTAL_NODES,
    build_shards,
    create_plan,
    inspect_shards,
    load_plan,
    lookup_shards,
    write_plan,
)
from kutta_core.datasets.sources import analytical_section, catalog_section


def _transition(parser):
    parser.add_argument("--n-crit", type=float, default=9.0)
    parser.add_argument("--xtr-upper", type=float, default=1.0)
    parser.add_argument("--xtr-lower", type=float, default=1.0)


def add_parser(subparsers: argparse._SubParsersAction) -> None:
    parser = subparsers.add_parser("dataset", help="build/query local predicted polars")
    commands = parser.add_subparsers(dest="dataset_command", required=True)
    build = commands.add_parser("build", help="generate immutable SQLite polar dataset")
    build.add_argument("--output", type=Path, required=True)
    source = build.add_mutually_exclusive_group(required=True)
    source.add_argument("--naca", nargs="+", help="analytical four-digit sections")
    source.add_argument("--airfoil-id", type=int, nargs="+", help="local catalog IDs")
    build.add_argument("--db", type=Path, default=Path("airfoils.sqlite3"))
    build.add_argument(
        "--trailing-edge",
        choices=("open", "closed"),
        default=None,
        help="NACA only; defaults to closed",
    )
    build.add_argument("--model", choices=MODEL_SIZES, default=DEFAULT_MODEL_SIZE)
    build.add_argument("--alpha-min", type=float, default=-4.0)
    build.add_argument("--alpha-max", type=float, default=12.0)
    build.add_argument("--alpha-step", type=float, default=1.0)
    build.add_argument("--reynolds", type=float, nargs="+", required=True)
    build.add_argument("--mach", type=float, nargs="+", default=[0.0])
    _transition(build)
    inspect = commands.add_parser("inspect", help="verify checksum and show manifest")
    inspect.add_argument("dataset", type=Path)
    lookup = commands.add_parser("lookup", help="read exact/interpolated coefficients")
    lookup.add_argument("dataset", type=Path)
    lookup.add_argument("--geometry-id", required=True)
    lookup.add_argument("--alpha", type=float, required=True)
    lookup.add_argument("--reynolds", type=float, required=True)
    lookup.add_argument("--mach", type=float, default=0.0)
    _transition(lookup)
    compress = commands.add_parser("compress", help="export verified gzip bundle")
    compress.add_argument("dataset", type=Path)
    compress.add_argument("--output", type=Path, required=True)
    unpack = commands.add_parser("unpack", help="verify and unpack gzip bundle")
    unpack.add_argument("bundle", type=Path)
    unpack.add_argument("--sha256", required=True)
    unpack.add_argument("--output", type=Path, required=True)
    plan = commands.add_parser("plan-shards", help="pin an audited local shard plan")
    plan.add_argument("--output", type=Path, required=True)
    plan.add_argument("--db", type=Path, required=True)
    selection = plan.add_mutually_exclusive_group(required=True)
    selection.add_argument("--airfoil-id", type=int, nargs="+")
    selection.add_argument("--all-ready", action="store_true")
    plan.add_argument("--model", choices=MODEL_SIZES, default=DEFAULT_MODEL_SIZE)
    plan.add_argument("--alpha-min", type=float, default=-4.0)
    plan.add_argument("--alpha-max", type=float, default=12.0)
    plan.add_argument("--alpha-step", type=float, default=1.0)
    plan.add_argument("--reynolds", type=float, nargs="+", required=True)
    plan.add_argument("--mach", type=float, nargs="+", default=[0.0])
    plan.add_argument("--shard-nodes", type=int, default=DEFAULT_SHARD_NODES)
    plan.add_argument("--total-node-budget", type=int, default=DEFAULT_TOTAL_NODES)
    _transition(plan)
    generate = commands.add_parser(
        "build-shards", help="resume bounded shard generation"
    )
    generate.add_argument("plan", type=Path)
    generate.add_argument("--db", type=Path, required=True)
    generate.add_argument("--directory", type=Path, required=True)
    generate.add_argument("--max-new-shards", type=int, default=1)
    status = commands.add_parser(
        "inspect-shards", help="verify and report shard coverage"
    )
    status.add_argument("plan", type=Path)
    status.add_argument("--directory", type=Path, required=True)
    query = commands.add_parser("lookup-shards", help="lookup in one pinned shard")
    query.add_argument("plan", type=Path)
    query.add_argument("--directory", type=Path, required=True)
    query.add_argument("--geometry-id", required=True)
    query.add_argument("--alpha", type=float, required=True)
    query.add_argument("--reynolds", type=float, required=True)
    query.add_argument("--mach", type=float, default=0.0)
    _transition(query)


def _geometries(args):
    if args.naca:
        return [
            analytical_section(d, args.trailing_edge or "closed") for d in args.naca
        ]
    if args.trailing_edge is not None:
        raise DatasetError(
            "trailing-edge option applies only to analytical NACA sections"
        )
    return [catalog_section(args.db, record_id) for record_id in args.airfoil_id]


def run(args: argparse.Namespace) -> int:
    command = args.dataset_command
    try:
        if command in ("build", "plan-shards"):
            grid = PolarGrid(
                alpha_grid(args.alpha_min, args.alpha_max, args.alpha_step),
                tuple(args.reynolds),
                tuple(args.mach),
                args.n_crit,
                args.xtr_upper,
                args.xtr_lower,
            )
            if command == "build":
                result = build_dataset(
                    args.output, _geometries(args), grid, NeuralFoilSolver(args.model)
                )
            else:
                plan = create_plan(
                    args.db,
                    args.airfoil_id,
                    grid,
                    NeuralFoilSolver(args.model),
                    shard_nodes=args.shard_nodes,
                    total_node_budget=args.total_node_budget,
                )
                write_plan(args.output, plan)
                count = len(plan["geometries"])
                per_shard = args.shard_nodes // grid.node_count
                result = {
                    "plan_version": plan["plan_version"],
                    "plan_id": plan["plan_id"],
                    "mode": plan["mode"],
                    "physical_validity": plan["physical_validity"],
                    "geometry_count": count,
                    "requested_nodes": count * grid.node_count,
                    "shard_count": (count + per_shard - 1) // per_shard,
                    "shard_node_limit": args.shard_nodes,
                }
        elif command == "build-shards":
            plan = load_plan(args.plan)
            result = build_shards(
                plan,
                args.db,
                args.directory,
                NeuralFoilSolver(plan["solver"]["model"]),
                max_new_shards=args.max_new_shards,
            )
        elif command == "inspect-shards":
            result = inspect_shards(load_plan(args.plan), args.directory)
        elif command == "lookup-shards":
            result = lookup_shards(
                load_plan(args.plan),
                args.directory,
                args.geometry_id,
                OperatingPoint(
                    args.alpha,
                    args.reynolds,
                    args.mach,
                    args.n_crit,
                    args.xtr_upper,
                    args.xtr_lower,
                ),
            )
        elif command == "inspect":
            with PolarDataset(args.dataset) as dataset:
                result = dataset.manifest
        elif command == "lookup":
            with PolarDataset(args.dataset) as dataset:
                result = dataset.lookup(
                    args.geometry_id,
                    OperatingPoint(
                        args.alpha,
                        args.reynolds,
                        args.mach,
                        args.n_crit,
                        args.xtr_upper,
                        args.xtr_lower,
                    ),
                )
        elif command == "compress":
            result = compress_dataset(args.dataset, args.output)
        else:
            result = unpack_dataset(args.bundle, args.output, args.sha256)
        print(json.dumps(result, indent=2, allow_nan=False))
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        sqlite3.Error,
        EOFError,
        zlib.error,
    ) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    if command in ("lookup", "lookup-shards") and result["status"] not in (
        "EXACT",
        "INTERPOLATED",
    ):
        return 2
    if command == "build" and not result["coverage"]["success"]:
        return 2
    if command == "inspect-shards" and result["invalid_shards"]:
        return 2
    return 0
