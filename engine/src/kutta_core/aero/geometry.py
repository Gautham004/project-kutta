"""Solver-facing section geometry that preserves the stored contour."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from kutta_core.airfoils.geometry import (
    AirfoilGeometry,
    GeometryError,
    Point,
    _validate_surface_order,
)

_DATUM_TOLERANCE = 1e-4


@dataclass(frozen=True)
class SectionGeometry:
    """Ordered normalized surfaces with their identity and provenance.

    Both surfaces run along the contour from the shared leading-edge datum to
    the trailing edge. They are never sorted by x: a short excursion ahead of
    the datum is legitimate for normal-offset sections.
    """

    geometry_id: str
    name: str
    upper_surface: tuple[Point, ...]
    lower_surface: tuple[Point, ...]
    contour_status: str
    aliases: tuple[str, ...] = ()
    airfoil_id: int | None = None
    sources: tuple[dict[str, Any], ...] = ()

    @classmethod
    def from_airfoil(
        cls, geometry: AirfoilGeometry, *, source: dict[str, Any] | None = None
    ) -> SectionGeometry:
        """Wrap geometry that has just passed the DAT parser's checks."""
        return cls(
            geometry_id=geometry.geometry_id,
            name=geometry.name,
            upper_surface=geometry.upper_surface,
            lower_surface=geometry.lower_surface,
            contour_status="validated",
            aliases=(geometry.name,),
            sources=(source,) if source else (),
        )

    @classmethod
    def from_record(cls, record: Mapping[str, Any]) -> SectionGeometry:
        """Convert a ``database.get_airfoil`` record without touching SQLite.

        The stored contour status is kept, so that a solver can refuse a
        ``legacy_unverified`` record.
        """
        surfaces = record["normalized_coordinates"]
        aliases = tuple(record["aliases"])
        return cls(
            geometry_id=record["geometry_id"],
            name=aliases[0] if aliases else record["geometry_id"][:12],
            upper_surface=tuple((x, y) for x, y in surfaces["upper"]),
            lower_surface=tuple((x, y) for x, y in surfaces["lower"]),
            contour_status=record["contour_status"],
            aliases=aliases,
            airfoil_id=record["id"],
            sources=tuple(
                {
                    key: source[key]
                    for key in (
                        "provider_id",
                        "source_name",
                        "source_reference",
                        "original_filename",
                        "file_checksum",
                        "dataset_version",
                    )
                }
                for source in record["sources"]
            ),
        )

    def validate(self) -> None:
        """Raise GeometryError unless the contour is safe to hand to a solver."""
        if self.contour_status != "validated":
            raise GeometryError(
                f"contour status is {self.contour_status!r}; reimport the original "
                "coordinate file so that its contour order can be verified"
            )
        for label, surface in (
            ("upper", self.upper_surface),
            ("lower", self.lower_surface),
        ):
            if len(surface) < 3:
                raise GeometryError(f"{label} surface has fewer than three points")
            if not all(math.isfinite(value) for point in surface for value in point):
                raise GeometryError(f"{label} surface has non-finite coordinates")
            _validate_surface_order(surface, label)
            if math.hypot(*surface[0]) > _DATUM_TOLERANCE:
                raise GeometryError(f"{label} surface does not start at the datum")
        trailing_x = (self.upper_surface[-1][0] + self.lower_surface[-1][0]) / 2
        trailing_y = (self.upper_surface[-1][1] + self.lower_surface[-1][1]) / 2
        if math.hypot(trailing_x - 1, trailing_y) > _DATUM_TOLERANCE:
            raise GeometryError("contour is not normalized to unit chord")
        # A counterclockwise contour encloses positive area. Solvers may reverse
        # a clockwise one silently, which would hide exchanged surfaces.
        contour = self.contour()
        area = sum(
            a[0] * b[1] - b[0] * a[1]
            for a, b in zip(contour, contour[1:] + contour[:1], strict=True)
        )
        if area <= 0:
            raise GeometryError("upper and lower surfaces are exchanged or degenerate")

    def contour(self) -> tuple[Point, ...]:
        """Return trailing edge, upper surface, nose, lower surface, trailing edge.

        The shared leading-edge point appears once. Distinct leading points and
        both ends of a finite trailing edge are kept exactly as stored.
        """
        lower = self.lower_surface
        if self.upper_surface[0] == lower[0]:
            lower = lower[1:]
        return tuple(reversed(self.upper_surface)) + lower

    @property
    def trailing_edge_gap(self) -> float:
        """Distance between the two trailing endpoints in chord units."""
        return math.dist(self.upper_surface[-1], self.lower_surface[-1])

    def identity(self) -> dict[str, Any]:
        """Return the geometry reference stored with every result."""
        return {
            "geometry_id": self.geometry_id,
            "name": self.name,
            "aliases": list(self.aliases),
            "airfoil_id": self.airfoil_id,
            "contour_status": self.contour_status,
            "sources": [dict(source) for source in self.sources],
        }
