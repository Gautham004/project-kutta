"""Command-line interface for Phase 4 mission calculations."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

from kutta_core.mission.atmosphere import standard_atmosphere
from kutta_core.mission.calculator import calculate_mission
from kutta_core.mission.io import read_mission
from kutta_core.mission.models import (
    RESULT_SCHEMA_VERSION,
    MissionInputError,
    MissionStatus,
    UnsupportedCondition,
)


def add_parser(subparsers: argparse._SubParsersAction) -> None:
    parser = subparsers.add_parser("mission", help="calculate mission operating points")
    commands = parser.add_subparsers(dest="mission_command", required=True)
    calculate = commands.add_parser(
        "calculate", help="evaluate a local mission JSON file"
    )
    calculate.add_argument("file", type=Path)
    atmosphere = commands.add_parser("atmosphere", help="show standard atmosphere JSON")
    atmosphere.add_argument(
        "--altitude-m", type=float, required=True, help="geopotential"
    )


def run(args: argparse.Namespace) -> int:
    """Exit 0 for complete calculations, 2 for any failure/partial calculation."""
    try:
        if args.mission_command == "atmosphere":
            state = standard_atmosphere(args.altitude_m)
            print(json.dumps({"status": "SUCCESS", **asdict(state)}, allow_nan=False))
            return 0
        result = calculate_mission(read_mission(args.file))
        print(json.dumps(result.to_dict(), indent=2, allow_nan=False))
        return 0 if result.status == MissionStatus.SUCCESS else 2
    except (MissionInputError, UnsupportedCondition) as exc:
        print(
            json.dumps(
                {
                    "result_schema_version": RESULT_SCHEMA_VERSION,
                    "status": "UNSUPPORTED_CONDITION"
                    if isinstance(exc, UnsupportedCondition)
                    else "INVALID_INPUT",
                    "failure_reason": str(exc),
                },
                indent=2,
                allow_nan=False,
            )
        )
        return 2
