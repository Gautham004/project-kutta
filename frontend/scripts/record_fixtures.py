"""Record real engine output for the desktop UI prototype.

    python frontend/scripts/record_fixtures.py

Runs the public `kutta` commands in a temporary directory and saves what they print in
frontend/src/fixtures/. The prototype replays these files, because it is not connected to
the engine. Nothing here edits, calibrates or invents a coefficient.

Needs `pip install -e "./engine[aero]"`. All sections come from the analytical NACA
generator, so no third-party geometry is stored.

Changes made to the recorded output, all of them to save space or hide local details:
- contour points are thinned to every second one, for drawing only
- polar sweeps keep per-point metadata once, and numbers have 5 significant digits
- random session IDs, timestamps and temporary paths are replaced

A few catalog and shard records are broken on purpose, so that the interface has real
error reports to show. They are listed in `constructed` in catalog.json and shards.json.
"""

from __future__ import annotations

import json
import re
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INPUTS = Path(__file__).resolve().parent / "inputs"
FIXTURES = ROOT / "frontend" / "src" / "fixtures"
VERIFIED = ROOT / "verification" / "fixtures"
WORK = Path(tempfile.mkdtemp(prefix="kutta-record-"))
DB = WORK / "catalog.sqlite3"
COMMANDS: list[str] = []
SHARD_NODES, TOTAL_NODES = 1530, 12852


def scrub(text: str) -> str:
    return text.replace(str(WORK) + "/", "").replace(str(ROOT) + "/", "")


def kutta(*args: object, codes: tuple[int, ...] = (0,)) -> dict | list:
    words = [str(a) for a in args]
    run = subprocess.run(
        [sys.executable, "-m", "kutta_core", *words],
        capture_output=True,
        text=True,
        check=False,
    )
    if run.returncode not in codes:
        raise SystemExit(
            f"{words}: exit {run.returncode}\n{(run.stderr or run.stdout)[-600:]}"
        )
    line = scrub("kutta " + " ".join(words))
    if line not in COMMANDS:
        COMMANDS.append(line)
    return json.loads(scrub(run.stdout or run.stderr))


def save(name: str, value: object) -> None:
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (FIXTURES / f"{name}.json").write_text(text + "\n", encoding="utf-8")
    print(f"{name}.json {len(text) / 1024:.0f} KB")


def short(value: object) -> object:
    return float(f"{value:.5g}") if isinstance(value, float) else value


def sample_files() -> Path:
    """Made-up user files: three usable outlines and four that the parser must refuse."""
    folder = WORK / "my-sections"
    folder.mkdir()
    spare, spare_ids = WORK / "spare.sqlite3", []

    def outline(designation: str, edge: str, points: int) -> list[str]:
        kutta(
            "airfoil", "--db", spare, "generate-naca", designation,
            "--points", points, "--trailing-edge", edge,
        )  # fmt: skip
        newest = len(spare_ids) + 1
        spare_ids.append(newest)
        record = kutta("airfoil", "--db", spare, "inspect", newest)
        return record["sources"][0]["raw_content"].strip().splitlines()[1:]

    custom, other = outline("3413", "open", 61), outline("4411", "open", 61)
    same = outline("2412", "closed", 201)  # the same points as a catalog section
    COMMANDS[:] = [c for c in COMMANDS if "spare" not in c]
    files = {
        "root-section.dat": ["Root section, draft 3", *custom],
        "mid-section.dat": ["Mid section", *other],
        "tip-section.dat": ["Tip section", *same],
        "too-short.dat": ["Too short", "1 0", "0 0", "1 0"],
        "crossed.dat": ["Crossed", *custom[:30], *custom[30:60][::-1], *custom[60:]],
        "text-in-data.dat": ["Notes", *other[:10], "chord 300 mm", *other[10:]],
        "one-side.dat": ["Upper side only", *other[:61]],
    }
    for name, lines in files.items():
        (folder / name).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return folder


def catalog() -> list[dict]:
    kutta("airfoil", "--db", DB, "generate-naca-family", "--profile", "starter")
    folder = sample_files()
    notes = ("--source", "User files", "--attribution", "Example user, sample data")
    dry_run = kutta(
        "airfoil", "--db", DB, "import-directory", folder, "--dry-run", *notes,
        codes=(0, 1, 2),
    )  # fmt: skip
    report = kutta(
        "airfoil", "--db", DB, "import-directory", folder, *notes, codes=(0, 1, 2)
    )
    # Break the stored copy of one user file, as a damaged database would.
    with sqlite3.connect(DB) as db:
        db.execute(
            "UPDATE airfoil_sources SET raw_content = raw_content || ' ' "
            "WHERE original_filename LIKE '%root-section.dat'"
        )
    audit = kutta("airfoil", "--db", DB, "audit", codes=(0, 2))
    sections = []
    for record in audit["records"]:
        full = kutta("airfoil", "--db", DB, "inspect", record["airfoil_id"])
        points = {
            side: [[round(x, 5), round(y, 5)] for x, y in thin(rows(full, side))]
            for side in ("upper", "lower")
        }
        sections.append(
            {
                "airfoil_id": full["id"],
                "geometry_id": full["geometry_id"],
                "aliases": full["aliases"],
                "coordinate_format": full["sources"][0]["coordinate_format"],
                "points_per_side": [len(rows(full, s)) for s in ("upper", "lower")],
                "outline": points,
            }
        )
    del COMMANDS[4:]
    COMMANDS.append("kutta airfoil --db catalog.sqlite3 inspect <id>, for every record")
    session = "00000000-0000-4000-8000-000000000001"
    for item in (dry_run, report):
        if "session_id" in item:
            item["session_id"] = session
    save(
        "catalog",
        {
            "constructed": [
                "my-sections/*.dat are sample files written by the recorder.",
                "The stored copy of root-section.dat was altered after import "
                + "to show a failed integrity check.",
            ],
            "audit": audit,
            "sections": sections,
            "stats": kutta("airfoil", "--db", DB, "stats"),
            "sources": kutta("airfoil", "--db", DB, "sources"),
            "import_dry_run": dry_run,
            "import_report": report,
        },
    )
    return audit["records"]


def rows(record: dict, side: str) -> list[tuple[float, float]]:
    return [
        (p["x_over_c"], p["y_over_c"]) if isinstance(p, dict) else tuple(p)
        for p in record["normalized_coordinates"][side]
    ]


def thin(points: list) -> list:
    return points if len(points) < 120 else [*points[:-1:2], points[-1]]


STUDIES = {
    "uav": (VERIFIED / "mission-example-v1.json", VERIFIED / "ranking-policy-example-v1.json"),
    "ga": (INPUTS / "ga-mission.json", INPUTS / "ga-policy.json"),
    "strict": (VERIFIED / "mission-example-v1.json", INPUTS / "strict-policy.json"),
    "problem": (INPUTS / "problem-mission.json", INPUTS / "problem-policy.json"),
}  # fmt: skip


def studies(ids: list[int]) -> dict[str, dict]:
    missions = {}
    for name, (mission, policy) in STUDIES.items():
        missions[name] = kutta("mission", "calculate", mission, codes=(0, 2))
        ranking = kutta(
            "rank", "evaluate", mission, policy, "--db", DB, "--airfoil-id", *ids,
            codes=(0, 2),
        )  # fmt: skip
        save(
            f"study-{name}",
            {
                "mission_input": json.loads(mission.read_text()),
                "policy_input": json.loads(policy.read_text()),
                "candidate_airfoil_ids": ids,
                "mission_result": missions[name],
                "ranking_result": ranking,
            },
        )
    return missions


def sweep(airfoil_id: int, reynolds: float, mach: float, **extra: object) -> dict:
    options = {"n-crit": 9, "xtr-upper": 1, "xtr-lower": 1, "model": "large", **extra}
    flags = [word for k, v in options.items() for word in (f"--{k}", v)]
    raw = kutta(
        "aero", "--db", DB, "polar", "--airfoil-id", airfoil_id,
        "--reynolds", repr(reynolds), "--mach", repr(mach),
        "--alpha-min", -8, "--alpha-max", 16, "--alpha-step", 0.5, *flags,
        codes=(0, 1, 2),
    )  # fmt: skip
    first, messages = raw["points"][0], {}
    points = []
    for point in raw["points"]:
        for warning in point["warnings"]:
            messages[warning["code"]] = warning["message"]
        points.append(
            {
                "alpha_deg": point["conditions"]["alpha_deg"],
                "status": point["status"],
                "failure_reason": point["failure_reason"],
                "warnings": [w["code"] for w in point["warnings"]],
                **{k: short(v) for k, v in point["outputs"].items()},
            }
        )
    return {
        "airfoil_id": airfoil_id,
        "geometry_id": first["geometry"]["geometry_id"],
        "solver": first["solver"],
        "conditions": {
            k: first["conditions"][k]
            for k in ("reynolds", "mach", "n_crit", "xtr_upper", "xtr_lower")
        },
        "requested_points": raw["requested_points"],
        "usable_points": raw["usable_points"],
        "status_counts": raw["status_counts"],
        "warning_messages": messages,
        "limitations": first["limitations"],
        "points": points,
    }


def polars(ids: list[int], missions: dict[str, dict], names: dict[str, int]) -> None:
    shared = ("solver", "limitations", "warning_messages")
    for study in ("uav", "ga"):
        result = {
            "phases": {},
            "solver": None,
            "limitations": [],
            "warning_messages": {},
        }
        for phase in missions[study]["phases"]:
            flight, sweeps = phase["flight"], []
            for airfoil_id in ids:
                one = sweep(airfoil_id, flight["reynolds"], flight["mach"])
                result["solver"], result["limitations"] = (
                    one["solver"],
                    one["limitations"],
                )
                result["warning_messages"].update(one["warning_messages"])
                points = one.pop("points")
                columns = {
                    k: [p[k] for p in points]
                    for k in points[0]
                    if k != "failure_reason"
                }
                # A column with one value throughout is stored once.
                one["columns"] = {
                    k: v if any(x != v[0] for x in v) else {"all": v[0]}
                    for k, v in columns.items()
                }
                sweeps.append({k: v for k, v in one.items() if k not in shared})
            result["phases"][phase["name"]] = sweeps
        save(f"polars-{study}", result)

    cruise = missions["uav"]["phases"][0]["flight"]
    base = (cruise["reynolds"], cruise["mach"])
    runs = []
    for name in ("NACA 1415", "NACA 2412", "NACA 4412"):
        for label, reynolds, mach, extra in (
            ("Mission cruise, free transition", *base, {}),
            ("Turbulent air, Ncrit 4", *base, {"n-crit": 4}),
            ("Very quiet air, Ncrit 13", *base, {"n-crit": 13}),
            ("Transition fixed near the nose", *base, {"xtr-upper": 0.05, "xtr-lower": 0.05}),
            ("Smaller model of the solver", *base, {"model": "small"}),
            ("Re 1,000,000", 1_000_000.0, 0.1, {}),
            ("Re 3,000,000", 3_000_000.0, 0.15, {}),
            ("Below the Reynolds limit", 60_000.0, 0.03, {}),
        ):  # fmt: skip
            runs.append({"label": label, **sweep(names[name], reynolds, mach, **extra)})
    save("workbench", {"runs": runs, "solver_status": kutta("aero", "status")})
    COMMANDS[:] = [c for c in COMMANDS if not c.startswith("kutta aero --db")]
    COMMANDS.append(
        "kutta aero --db catalog.sqlite3 polar --airfoil-id <id> --reynolds <phase> "
        "--mach <phase> --alpha-min -8 --alpha-max 16 --alpha-step 0.5, for every "
        "record and phase, and for the workbench runs"
    )


def shards(ready: list[dict]) -> None:
    folder, plan = WORK / "shards", WORK / "shards" / "plan.json"
    folder.mkdir()
    ids = [r["airfoil_id"] for r in ready if r["aliases"][0].startswith("NACA")]
    kutta(
        "dataset", "plan-shards", "--db", DB, "--output", plan, "--airfoil-id", *ids,
        "--alpha-min", -4, "--alpha-max", 12, "--alpha-step", 1,
        "--reynolds", 100000, 200000, 500000, 1000000, 3000000, 6000000,
        "--mach", 0, 0.1, 0.2, "--shard-nodes", SHARD_NODES,
        "--total-node-budget", TOTAL_NODES,
    )  # fmt: skip
    reports = [kutta("dataset", "inspect-shards", plan, "--directory", folder)]
    while not reports[-1]["complete"]:
        kutta("dataset", "build-shards", plan, "--db", DB, "--directory", folder)
        reports.append(kutta("dataset", "inspect-shards", plan, "--directory", folder))
    pinned = json.loads(plan.read_text())
    lookups = []
    known = {g["name"]: g["geometry_id"] for g in pinned["geometries"]}
    for label, name, alpha, reynolds, mach in (
        ("Between grid points", "NACA 2412", 2.5, 300000, 0.05),
        ("On a grid point", "NACA 2412", 4, 500000, 0.1),
        ("Above the Mach range", "NACA 2412", 4, 500000, 0.29),
        ("Next to a low-confidence point", "NACA 6421", -3.5, 120000, 0.05),
    ):
        result = kutta(
            "dataset", "lookup-shards", plan, "--directory", folder,
            "--geometry-id", known[name], "--alpha", alpha, "--reynolds", reynolds,
            "--mach", mach, codes=(0, 2),
        )  # fmt: skip
        lookups.append({"label": label, "result": result})
    # Damage one finished shard, then ask the engine what it finds.
    broken = folder / reports[4]["shards"][2]["filename"]
    with broken.open("r+b") as file:
        file.seek(broken.stat().st_size // 2)
        file.write(b"\0" * 4096)
    for row in reports[5]["shards"][5:]:
        (folder / row["filename"]).unlink()
    damaged = kutta(
        "dataset", "inspect-shards", plan, "--directory", folder, codes=(0, 2)
    )
    single = WORK / "six-sections.sqlite3"
    kutta(
        "dataset", "build", "--output", single,
        "--naca", "0009", "0012", "2412", "4412", "6409", "6421",
        "--reynolds", 100000, 200000, 500000, 1000000, "--mach", 0, 0.1, 0.2,
        "--alpha-min", -4, "--alpha-max", 12, "--alpha-step", 1,
    )  # fmt: skip
    manifest = kutta("dataset", "inspect", single)
    bundle = WORK / "six-sections.sqlite3.gz"
    packed = kutta("dataset", "compress", single, "--output", bundle)
    save(
        "shards",
        {
            "constructed": [
                "One finished shard was overwritten with zeros, to show a failed check."
            ],
            "plan": pinned,
            "plan_bytes": plan.stat().st_size,
            "progress": reports,
            "damaged": damaged,
            "lookups": lookups,
            "single": {
                "manifest": manifest,
                "sqlite_bytes": single.stat().st_size,
                "compressed_bytes": bundle.stat().st_size,
                "compress_report": packed,
            },
        },
    )


def main() -> int:
    FIXTURES.mkdir(parents=True, exist_ok=True)
    records = catalog()
    ready = [r for r in records if r["local_geometry_ready"]]
    ids = sorted(r["airfoil_id"] for r in ready)
    names = {alias: r["airfoil_id"] for r in ready for alias in r["aliases"]}
    missions = studies(ids)
    polars(ids, missions, names)
    shards(ready)
    commit = subprocess.run(
        ["git", "-C", str(ROOT), "log", "-1", "--format=%h", "--", "engine/src"],
        capture_output=True, text=True, check=True,
    ).stdout.strip()  # fmt: skip
    save(
        "provenance",
        {
            "what": "Recorded output of the Project Kutta engine for the UI prototype",
            "classification": "predicted; physical validity NOT_ESTABLISHED",
            "engine_source_commit": commit,
            "commands": [
                re.sub(r"( \d+){8,}", " <all ready ids>", c) for c in COMMANDS
            ],
        },
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
