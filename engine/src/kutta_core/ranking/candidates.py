"""Local candidate loading; geometry metrics and provenance reuse Phase 2."""

from __future__ import annotations

import hashlib
from pathlib import Path

from kutta_core.aero.geometry import SectionGeometry
from kutta_core.airfoils.database import get_airfoil
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import naca_source_record
from kutta_core.ranking.models import Candidate, RankingInputError


def from_naca(designation: str, trailing_edge: str = "closed") -> Candidate:
    source = naca_source_record(designation, trailing_edge=trailing_edge)
    geometry = parse_dat(source.raw_content.decode())
    section = SectionGeometry.from_airfoil(
        geometry,
        source={
            "provider_id": source.provider_id,
            "source_name": None,
            "source_reference": source.source_reference,
            "original_filename": source.original_filename,
            "file_checksum": source.checksum,
            "dataset_version": source.dataset_version,
        },
    )
    return Candidate(section, geometry.max_thickness)


def from_dat(path: Path) -> Candidate:
    content = path.read_bytes()
    geometry = parse_dat(content.decode("utf-8-sig"))
    section = SectionGeometry.from_airfoil(
        geometry,
        source={
            "provider_id": "local-dat",
            "source_name": None,
            "source_reference": None,
            "original_filename": path.name,
            "file_checksum": hashlib.sha256(content).hexdigest(),
            "dataset_version": None,
        },
    )
    return Candidate(section, geometry.max_thickness)


def from_database(path: Path, airfoil_id: int) -> Candidate:
    if not path.is_file():
        raise RankingInputError(f"database not found: {path}")
    if airfoil_id <= 0:
        raise RankingInputError("airfoil IDs must be positive")
    record = get_airfoil(path, airfoil_id)
    if record is None:
        raise RankingInputError(f"airfoil id {airfoil_id} not found")
    return Candidate(SectionGeometry.from_record(record), record["max_thickness"])
