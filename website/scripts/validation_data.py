"""Freeze the numbers shown on the Verification page.

    python website/scripts/validation_data.py

Runs the engine's own comparison with the bundled NASA TM 4074 data and stores every
measured point, prediction and error in validation_data.json. Needs the optional solver
(pip install -e "./engine[aero]"). build_static.py draws the page from the stored file.

The UIUC figures are copied from docs/PHASE_6B_VERIFICATION.md as summary values.
The UIUC measurements themselves are not stored: their redistribution terms have not
been met, so the website must not show individual points.
"""

from __future__ import annotations

import json
from pathlib import Path

from kutta_core.aero import NeuralFoilSolver
from kutta_core.validation import MODEL, compare_ladson

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = ROOT / "verification" / "reference_cases" / "ladson_naca0012_expdata.dat"

UIUC = {
    "sections": [
        # section, scoped, both pass, cl pass, cd pass, cl MAE, cd MAE
        ["NACA 2414", 30, 3, 3, 25, 0.11811, 0.001148],
        ["NACA 2415", 30, 8, 9, 20, 0.07134, 0.001939],
        ["Total", 60, 11, 12, 45, 0.09473, 0.001544],
    ],
    "groups": [
        # section and nominal Reynolds number, cl RMSE, cd RMSE, both pass, scoped
        ["2414 / 100k", 0.14143, 0.001817, 2, 10],
        ["2414 / 200k", 0.11492, 0.001481, 1, 10],
        ["2414 / 300k", 0.11990, 0.001117, 0, 10],
        ["2415 / 100k", 0.10829, 0.003955, 0, 10],
        ["2415 / 200k", 0.07125, 0.001889, 3, 10],
        ["2415 / 300k", 0.04927, 0.001625, 5, 10],
    ],
    "variants": [
        # variant, usable, both pass, cl MAE, cd MAE, status
        ["Open TE, 5% trip (baseline)", 29, 20, 0.03836, 0.000194, "Failed"],
        ["Closed TE, 5% trip", 29, 29, 0.01093, 0.000183, "Passed screen"],
        ["Open TE, 2% trip", 11, 11, 0.01138, 0.000241, "Incomplete"],
        ["Open TE, free transition", 29, 5, 0.03415, 0.002251, "Failed"],
    ],
}


def main() -> None:
    report = compare_ladson(DATA, NeuralFoilSolver(MODEL))
    rows = []
    for row in report["rows"]:
        item = {
            "grit": row["series"].split()[0],
            "alpha": row["alpha_deg"],
            "cl": row["measured"]["cl"],
            "cd": row["measured"]["cd"],
            "status": row["comparison_status"],
        }
        if row["error"]:
            outputs = row["prediction"]["outputs"]
            item |= {
                "cl_predicted": round(outputs["cl"], 5),
                "cd_predicted": round(outputs["cd"], 6),
                "cl_error": round(row["error"]["cl"], 5),
                "cd_error": round(row["error"]["cd"], 6),
                "confidence": round(outputs["confidence"], 4),
            }
        rows.append(item)
    keys = ("source", "solver", "conditions", "criteria", "summary", "series")
    frozen = {key: report[key] for key in keys}
    frozen |= {
        "case": report["case_id"],
        "screen": report["screen_status"],
        "validation": report["validation_status"],
        "limitations": report["limitations"],
        "rows": rows,
        "uiuc": UIUC,
    }
    text = json.dumps(frozen, indent=1, ensure_ascii=False, allow_nan=False)
    (HERE / "validation_data.json").write_text(text + "\n", encoding="utf-8")
    print(f"{report['case_id']}: {report['screen_status']}, {len(rows)} rows")


if __name__ == "__main__":
    main()
