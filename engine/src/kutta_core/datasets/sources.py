"""Geometry sources for local polar dataset generation."""

from dataclasses import replace
from pathlib import Path

from kutta_core.aero import SectionGeometry
from kutta_core.airfoils.database import get_airfoil
from kutta_core.airfoils.geometry import parse_dat
from kutta_core.airfoils.naca import NACA_GENERATOR_VERSION, naca_source_record
from kutta_core.datasets.polar import DatasetError


def analytical_section(
    designation: str, trailing_edge: str = "closed"
) -> SectionGeometry:
    source = naca_source_record(designation, trailing_edge=trailing_edge)
    return SectionGeometry.from_airfoil(
        parse_dat(source.raw_content.decode()),
        source={
            "provider_id": source.provider_id,
            "source_reference": source.source_reference,
            "file_checksum": source.checksum,
            "dataset_version": source.dataset_version,
            "generator_version": NACA_GENERATOR_VERSION,
            "designation": source.designation,
            "points": 201,
            "spacing": "cosine",
            "trailing_edge": trailing_edge,
            "attribution": source.attribution,
            "license": source.license_name,
        },
    )


def catalog_section(database: Path, record_id: int) -> SectionGeometry:
    if not database.is_file():
        raise DatasetError(f"catalog not found: {database}")
    record = get_airfoil(database, record_id)
    if not record:
        raise DatasetError(f"catalog geometry {record_id} not found")
    return catalog_record_section(record)


def catalog_record_section(record: dict) -> SectionGeometry:
    """Preserve catalog metadata from an already-read record."""
    geometry = SectionGeometry.from_record(record)
    return replace(
        geometry,
        sources=tuple(
            {
                **source,
                "attribution": raw.get("attribution"),
                "license": raw.get("license"),
            }
            for source, raw in zip(geometry.sources, record["sources"], strict=True)
        ),
    )
