"""Run the fixed NASA TM 4074 experimental screen and emit strict JSON."""

import argparse
import json
import sys
from pathlib import Path

from kutta_core.aero import NeuralFoilSolver
from kutta_core.validation import MODEL, compare_ladson

DATA = (
    Path(__file__).resolve().parents[1]
    / "reference_cases"
    / "ladson_naca0012_expdata.dat"
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Write JSON instead of stdout")
    parser.add_argument(
        "--require-screen-pass",
        action="store_true",
        help="Return nonzero if any eligible prediction misses the tolerance",
    )
    args = parser.parse_args()
    try:
        report = compare_ladson(DATA, NeuralFoilSolver(MODEL))
        output = json.dumps(report, indent=2, allow_nan=False) + "\n"
        if args.output:
            args.output.write_text(output, encoding="utf-8")
        else:
            print(output, end="")
    except (OSError, ValueError) as error:
        print(f"Experimental comparison failed: {error}", file=sys.stderr)
        return 2
    if report["screen_status"] == "INCOMPLETE":
        return 2
    if args.require_screen_pass and report["screen_status"] != "SCREEN_PASSED":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
