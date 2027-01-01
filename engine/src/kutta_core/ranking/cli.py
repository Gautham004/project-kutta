"""Phase 5 ranking CLI; no solver is imported until the adapter runs."""

from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

from kutta_core.aero.neuralfoil_adapter import (
    DEFAULT_MODEL_SIZE,
    MODEL_SIZES,
    NeuralFoilSolver,
)
from kutta_core.datasets import PolarDataset
from kutta_core.mission.io import read_mission
from kutta_core.ranking.cached import rank_cached_mission
from kutta_core.ranking.candidates import from_dat, from_database, from_naca
from kutta_core.ranking.engine import rank_mission
from kutta_core.ranking.io import read_policy
from kutta_core.ranking.models import (
    MAX_CANDIDATES,
    RESULT_SCHEMA_VERSION,
    RankingInputError,
)


def add_parser(subparsers: argparse._SubParsersAction) -> None:
    parser = subparsers.add_parser(
        "rank", help="rank local candidate sections for a mission"
    )
    commands = parser.add_subparsers(dest="ranking_command", required=True)
    evaluate = commands.add_parser(
        "evaluate", help="compare candidate sections using a local policy"
    )
    evaluate.add_argument("mission", type=Path)
    evaluate.add_argument("policy", type=Path)
    evaluate.add_argument(
        "--naca", nargs="+", default=[], help="NACA four-digit designations"
    )
    evaluate.add_argument(
        "--airfoil-id",
        type=int,
        nargs="+",
        default=[],
        help="local database record IDs",
    )
    evaluate.add_argument(
        "--dat", type=Path, nargs="+", default=[], help="local DAT files"
    )
    evaluate.add_argument("--db", type=Path, default=Path("airfoils.sqlite3"))
    evaluate.add_argument(
        "--trailing-edge", choices=("open", "closed"), default="closed"
    )
    source = evaluate.add_mutually_exclusive_group()
    source.add_argument("--model", choices=MODEL_SIZES, default=None)
    source.add_argument(
        "--experimental-dataset",
        type=Path,
        help="use one verified local polar dataset; no live solver/fallback",
    )


def run(args: argparse.Namespace) -> int:
    try:
        count = len(args.naca) + len(args.airfoil_id) + len(args.dat)
        if not 1 <= count <= MAX_CANDIDATES:
            raise RankingInputError(f"provide 1–{MAX_CANDIDATES} candidates")
        mission = read_mission(args.mission)
        policy = read_policy(args.policy)
        candidates = [
            *(from_naca(n, args.trailing_edge) for n in args.naca),
            *(from_database(args.db, i) for i in args.airfoil_id),
            *(from_dat(p) for p in args.dat),
        ]
        if args.experimental_dataset is not None:
            with PolarDataset(args.experimental_dataset) as dataset:
                result = rank_cached_mission(mission, candidates, policy, dataset)
        else:
            result = rank_mission(
                mission,
                candidates,
                policy,
                NeuralFoilSolver(args.model or DEFAULT_MODEL_SIZE),
            )
        code = 0 if result["status"] == "SUCCESS" else 2
    except (OSError, ValueError, sqlite3.Error) as exc:
        result = {
            "ranking_result_schema_version": RESULT_SCHEMA_VERSION,
            "status": "INVALID_INPUT",
            "failure_reason": str(exc),
        }
        code = 2
    print(json.dumps(result, indent=2, allow_nan=False))
    return code
