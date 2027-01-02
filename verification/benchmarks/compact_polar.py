"""Research-only lossless logical-node encoding; not a supported dataset format."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

from kutta_core.datasets.bundle import file_sha256
from kutta_core.datasets.polar import (
    MAX_FILE_BYTES,
    DatasetError,
    PolarDataset,
    _hash_node,
    _publish,
    _temporary,
    canonical,
)

# Deliberately incompatible with the production polar application ID.
APPLICATION_ID = 0x4B504345  # KPCE (research)
ROWS = (
    "SELECT geometry_id, mach_index, re_index, alpha_index, payload "
    "FROM point ORDER BY geometry_id, mach_index, re_index, alpha_index"
)
COMPACT_ROWS = """
SELECT g.geometry_id, p.mach_index, p.re_index, p.alpha_index,
       m.json, p.outputs_json
FROM point p
JOIN geometry g ON g.id = p.geometry_index
JOIN metadata m ON m.id = p.metadata_id
ORDER BY p.geometry_index, p.mach_index, p.re_index, p.alpha_index
"""
SCHEMA = """
CREATE TABLE manifest (id INTEGER PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE geometry (id INTEGER PRIMARY KEY, geometry_id TEXT NOT NULL UNIQUE);
CREATE TABLE metadata (id INTEGER PRIMARY KEY, json TEXT NOT NULL UNIQUE);
CREATE TABLE point (
    geometry_index INTEGER NOT NULL REFERENCES geometry(id),
    mach_index INTEGER NOT NULL,
    re_index INTEGER NOT NULL,
    alpha_index INTEGER NOT NULL,
    metadata_id INTEGER NOT NULL REFERENCES metadata(id),
    outputs_json TEXT NOT NULL,
    PRIMARY KEY (geometry_index, mach_index, re_index, alpha_index)
) WITHOUT ROWID;
"""


def verify_compact(source: PolarDataset, connection: sqlite3.Connection) -> int:
    """Verify all logical rows and the original manifest/node digest exactly."""
    if (
        connection.execute("PRAGMA application_id").fetchone()[0] != APPLICATION_ID
        or connection.execute("PRAGMA quick_check").fetchall() != [("ok",)]
        or connection.execute("PRAGMA foreign_key_check").fetchall()
    ):
        raise DatasetError("invalid compact research database")
    if connection.execute("SELECT id, json FROM manifest").fetchall() != [
        (1, canonical(source.manifest))
    ]:
        raise DatasetError("compact manifest differs")
    digest = hashlib.sha256()
    count = 0
    original = iter(source.connection.execute(ROWS))
    for gid, mi, ri, ai, meta, outputs in connection.execute(COMPACT_ROWS):
        key = (gid, mi, ri, ai)
        payload = {**json.loads(meta), "outputs": json.loads(outputs)}
        expected = next(original, None)
        if (
            expected is None
            or key != expected[:4]
            or canonical(payload) != canonical(json.loads(expected[4]))
        ):
            raise DatasetError("compact node differs from original")
        _hash_node(digest, key, payload)
        count += 1
    if (
        next(original, None) is not None
        or digest.hexdigest() != source.manifest["node_sha256"]
    ):
        raise DatasetError("compact node count or checksum mismatch")
    if count != source.manifest["coverage"]["requested"]:
        raise DatasetError("compact node count mismatch")
    return count


def compact_prototype(source_path: Path, destination: Path) -> dict:
    """Deduplicate repeated metadata without rounding numeric output JSON."""
    temporary = _temporary(destination)
    try:
        with (
            PolarDataset(source_path) as source,
            closing(sqlite3.connect(temporary)) as conn,
        ):
            page_size = conn.execute("PRAGMA page_size").fetchone()[0]
            conn.execute(f"PRAGMA max_page_count={MAX_FILE_BYTES // page_size}")
            conn.execute(f"PRAGMA application_id={APPLICATION_ID}")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.executescript(SCHEMA)
            conn.execute(
                "INSERT INTO manifest VALUES (1, ?)", (canonical(source.manifest),)
            )
            gids = {
                g["geometry_id"]: i
                for i, g in enumerate(source.manifest["geometries"], 1)
            }
            conn.executemany(
                "INSERT INTO geometry VALUES (?, ?)", [(i, g) for g, i in gids.items()]
            )
            meta_ids = {}
            buffer = []
            for gid, mi, ri, ai, payload_json in source.connection.execute(ROWS):
                payload = json.loads(payload_json)
                outputs = canonical(payload.pop("outputs"))
                metadata = canonical(payload)
                mid = meta_ids.get(metadata)
                if mid is None:
                    mid = len(meta_ids) + 1
                    conn.execute("INSERT INTO metadata VALUES (?, ?)", (mid, metadata))
                    meta_ids[metadata] = mid
                buffer.append((gids[gid], mi, ri, ai, mid, outputs))
                if len(buffer) == 512:
                    conn.executemany(
                        "INSERT INTO point VALUES (?, ?, ?, ?, ?, ?)", buffer
                    )
                    buffer.clear()
            if buffer:
                conn.executemany("INSERT INTO point VALUES (?, ?, ?, ?, ?, ?)", buffer)
            conn.commit()
            count = verify_compact(source, conn)
            report = {
                "dataset_id": source.manifest["dataset_id"],
                "node_sha256": source.manifest["node_sha256"],
                "nodes_checked": count,
                "unique_metadata_records": len(meta_ids),
                "original_sqlite_bytes": source_path.stat().st_size,
                "compact_sqlite_bytes": temporary.stat().st_size,
            }
        _publish(temporary, destination)
        return report
    finally:
        temporary.unlink(missing_ok=True)


def gzip_size(source: Path, destination: Path) -> int:
    temporary = _temporary(destination)
    try:
        with (
            source.open("rb") as data,
            temporary.open("wb") as target,
            gzip.GzipFile(
                filename="", mode="wb", fileobj=target, mtime=0, compresslevel=9
            ) as zipped,
        ):
            shutil.copyfileobj(data, zipped, 1024 * 1024)
        _publish(temporary, destination)
        return temporary.stat().st_size
    finally:
        temporary.unlink(missing_ok=True)


def benchmark(source_directory: Path, destination: Path) -> dict:
    files = sorted(source_directory.glob("*-fine.sqlite3"))
    if not files:
        raise DatasetError("no fine-grid study files")
    destination.mkdir(parents=True, exist_ok=False)
    rows = []
    for source in files:
        original_hash = file_sha256(source)
        compact = destination / source.name
        report = compact_prototype(source, compact)
        report["original_gzip_bytes"] = gzip_size(
            source, destination / (source.stem + "-original.gz")
        )
        report["compact_gzip_bytes"] = gzip_size(
            compact, destination / (source.stem + "-compact.gz")
        )
        if original_hash != file_sha256(source):
            raise DatasetError("source was modified")
        rows.append({"file": source.name, **report})
    return {
        "benchmark_version": 1,
        "mode": "RESEARCH_ONLY_NOT_A_SUPPORTED_DATASET",
        "physical_validity": "NOT_ESTABLISHED",
        "files": len(rows),
        "total_nodes_exact": sum(r["nodes_checked"] for r in rows),
        **{
            key: sum(r[key] for r in rows)
            for key in (
                "original_sqlite_bytes",
                "compact_sqlite_bytes",
                "original_gzip_bytes",
                "compact_gzip_bytes",
            )
        },
        "results": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-directory", required=True, type=Path)
    parser.add_argument("--directory", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(benchmark(args.source_directory, args.directory), indent=2))
