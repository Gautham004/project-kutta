"""Run Phase 6B local-only UIUC cases or bundled Ladson sensitivity diagnostics."""

import argparse
import json
import sys
from pathlib import Path

from kutta_core.aero import NeuralFoilSolver
from kutta_core.validation import MODEL
from kutta_core.validation_extended import compare_uiuc, ladson_sensitivity

DATA = (
    Path(__file__).resolve().parents[1]
    / "reference_cases"
    / "ladson_naca0012_expdata.dat"
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--uiuc-dir", type=Path, help="Local pinned DRG files")
    source.add_argument("--ladson-sensitivity", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    solver = NeuralFoilSolver(MODEL)
    try:
        report = (
            compare_uiuc(args.uiuc_dir, solver)
            if args.uiuc_dir
            else ladson_sensitivity(DATA, solver)
        )
        output = json.dumps(report, indent=2, allow_nan=False) + "\n"
        if args.output:
            args.output.write_text(output, encoding="utf-8")
        else:
            print(output, end="")
    except (OSError, ValueError) as error:
        print(f"Experimental comparison failed: {error}", file=sys.stderr)
        return 2
    if args.uiuc_dir:
        return 2 if report["screen_status"] == "INCOMPLETE" else 0
    # Sensitivity is diagnostic only, but missing solver/coverage is explicit.
    return (
        2
        if any(r["screen_status"] == "INCOMPLETE" for r in report["variants"].values())
        else 0
    )


if __name__ == "__main__":
    raise SystemExit(main())
