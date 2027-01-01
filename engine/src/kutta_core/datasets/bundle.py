"""Deterministic gzip transport of a verified local polar SQLite file."""

from __future__ import annotations

import gzip
import hashlib
from pathlib import Path
from typing import Any

from kutta_core.datasets.polar import (
    MAX_FILE_BYTES,
    DatasetError,
    PolarDataset,
    _hash_id,
    _publish,
    _temporary,
)

CHUNK = 1024 * 1024


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def compress_dataset(source: Path, destination: Path) -> dict[str, Any]:
    """Verify source, gzip with fixed header, and publish without overwriting."""
    temporary = _temporary(destination)
    try:
        with PolarDataset(source) as dataset, source.open("rb") as stream:
            with (
                temporary.open("wb") as target,
                gzip.GzipFile(
                    filename="", mode="wb", fileobj=target, compresslevel=9, mtime=0
                ) as zipped,
            ):
                while chunk := stream.read(CHUNK):
                    zipped.write(chunk)
            report = {
                "dataset_id": dataset.manifest["dataset_id"],
                "sqlite_bytes": source.stat().st_size,
                "compressed_bytes": temporary.stat().st_size,
                "compressed_sha256": file_sha256(temporary),
            }
        _publish(temporary, destination)
        return report
    finally:
        temporary.unlink(missing_ok=True)


def unpack_dataset(
    source: Path, destination: Path, expected_sha256: str
) -> dict[str, Any]:
    """Check transport hash, bound decompression, verify all logical content."""
    if not _hash_id(expected_sha256):
        raise DatasetError("a 64-character lowercase SHA-256 is required")
    if not source.is_file() or source.stat().st_size > MAX_FILE_BYTES:
        raise DatasetError("missing compressed dataset or file exceeds size limit")
    if file_sha256(source) != expected_sha256:
        raise DatasetError("compressed dataset SHA-256 mismatch")
    temporary = _temporary(destination)
    try:
        total = 0
        with gzip.open(source, "rb") as stream, temporary.open("wb") as target:
            while chunk := stream.read(CHUNK):
                total += len(chunk)
                if total > MAX_FILE_BYTES:
                    raise DatasetError("decompressed dataset exceeds size limit")
                target.write(chunk)
        with PolarDataset(temporary) as dataset:
            manifest = dataset.manifest
        _publish(temporary, destination)
        return manifest
    finally:
        temporary.unlink(missing_ok=True)
