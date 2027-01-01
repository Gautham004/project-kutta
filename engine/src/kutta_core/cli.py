"""Command-line diagnostics for the installed Kutta core package."""

import argparse
import platform
from collections.abc import Sequence

from kutta_core import __version__
from kutta_core.aero import cli as aero_cli
from kutta_core.airfoils import cli as airfoil_cli
from kutta_core.datasets import cli as dataset_cli
from kutta_core.mission import cli as mission_cli
from kutta_core.ranking import cli as ranking_cli


def main(argv: Sequence[str] | None = None) -> int | None:
    """Run local commands or print package diagnostics without arguments."""
    parser = argparse.ArgumentParser(prog="kutta")
    subparsers = parser.add_subparsers(dest="command")
    airfoil_cli.add_parser(subparsers)
    aero_cli.add_parser(subparsers)
    mission_cli.add_parser(subparsers)
    ranking_cli.add_parser(subparsers)
    dataset_cli.add_parser(subparsers)
    args = parser.parse_args(argv)
    if args.command == "airfoil":
        return airfoil_cli.run(args)
    if args.command == "aero":
        return aero_cli.run(args)
    if args.command == "mission":
        return mission_cli.run(args)
    if args.command == "rank":
        return ranking_cli.run(args)
    if args.command == "dataset":
        return dataset_cli.run(args)
    print(f"Kutta core {__version__}")
    print(f"Python {platform.python_version()}")
    print("Section aerodynamics: optional, see 'kutta aero status'")
    print("Mission conditions: implemented, see 'kutta mission --help'")
    print("Airfoil ranking: implemented, see 'kutta rank --help'")
    print("Local polar datasets: implemented, see 'kutta dataset --help'")
    return None
