"""Reproducible analytical NACA four-digit geometry generation."""

from __future__ import annotations

import hashlib
import math
import re
from collections.abc import Iterator
from dataclasses import dataclass

from kutta_core.airfoils.providers import SourceRecord

NACA_GENERATOR_VERSION = "2"
_DESIGNATION = re.compile(r"^(?:NACA\s*)?([0-9]{4})$", re.IGNORECASE)


@dataclass(frozen=True)
class NacaParameters:
    designation: str
    maximum_camber: float
    camber_position: float
    maximum_thickness: float


def parse_naca_designation(designation: str) -> NacaParameters:
    """Parse a NACA four-digit designation into nominal dimensionless values."""
    match = _DESIGNATION.fullmatch(designation.strip())
    if not match:
        raise ValueError("only NACA four-digit designations are supported")
    digits = match.group(1)
    m = int(digits[0]) / 100
    p = int(digits[1]) / 10
    t = int(digits[2:]) / 100
    if t <= 0:
        raise ValueError("NACA thickness must be greater than zero")
    if m > 0 and not 0 < p < 1:
        raise ValueError("cambered NACA sections require camber position 1-9")
    return NacaParameters(f"NACA {digits}", m, p, t)


def generate_naca_dat(
    designation: str,
    *,
    points: int = 201,
    spacing: str = "cosine",
    trailing_edge: str = "closed",
) -> str:
    """Generate an analytical four-digit section as Selig-style DAT text.

    The historical NACA thickness polynomial is used with -0.1036 for a
    closed trailing edge and -0.1015 for the finite-gap open convention.
    """
    parameters = parse_naca_designation(designation)
    if not 5 <= points <= 10001:
        raise ValueError("points must be between 5 and 10001 inclusive")
    if spacing not in {"cosine", "uniform"}:
        raise ValueError("spacing must be 'cosine' or 'uniform'")
    if trailing_edge not in {"open", "closed"}:
        raise ValueError("trailing_edge must be 'open' or 'closed'")

    x_values = []
    for index in range(points):
        fraction = index / (points - 1)
        x_values.append(
            (1 - math.cos(math.pi * fraction)) / 2 if spacing == "cosine" else fraction
        )

    upper: list[tuple[float, float]] = []
    lower: list[tuple[float, float]] = []
    edge_coefficient = -0.1036 if trailing_edge == "closed" else -0.1015
    for x in x_values:
        thickness = (
            5
            * parameters.maximum_thickness
            * (
                0.2969 * math.sqrt(x)
                - 0.1260 * x
                - 0.3516 * x**2
                + 0.2843 * x**3
                + edge_coefficient * x**4
            )
        )
        camber = _camber_line(x, parameters.maximum_camber, parameters.camber_position)
        slope = _camber_slope(x, parameters.maximum_camber, parameters.camber_position)
        theta = math.atan(slope)
        sin_theta = math.sin(theta)
        cos_theta = math.cos(theta)
        upper.append((x - thickness * sin_theta, camber + thickness * cos_theta))
        lower.append((x + thickness * sin_theta, camber - thickness * cos_theta))

    contour = list(reversed(upper)) + lower[1:]
    rows = [parameters.designation]
    rows.extend(f"{x:.12f} {y:.12f}" for x, y in contour)
    return "\n".join(rows) + "\n"


def _camber_line(x: float, maximum: float, position: float) -> float:
    if maximum == 0:
        return 0.0
    if x < position:
        return maximum / position**2 * (2 * position * x - x**2)
    return maximum / (1 - position) ** 2 * (1 - 2 * position + 2 * position * x - x**2)


def _camber_slope(x: float, maximum: float, position: float) -> float:
    if maximum == 0:
        return 0.0
    if x < position:
        return 2 * maximum / position**2 * (position - x)
    return 2 * maximum / (1 - position) ** 2 * (position - x)


def naca_source_record(
    designation: str,
    *,
    points: int = 201,
    spacing: str = "cosine",
    trailing_edge: str = "closed",
) -> SourceRecord:
    """Create provenance for a locally generated NACA section."""
    text = generate_naca_dat(
        designation, points=points, spacing=spacing, trailing_edge=trailing_edge
    )
    encoded = text.encode("utf-8")
    parsed = parse_naca_designation(designation)
    return SourceRecord(
        designation=parsed.designation,
        provider_id="analytical-naca",
        original_filename=f"{parsed.designation.replace(' ', '')}.dat",
        raw_content=encoded,
        source_reference=(
            "Analytical NACA four-digit equations; see docs/airfoil-database.md"
        ),
        attribution="Generated locally by Project Kutta",
        license_name=None,
        acquired_at="",
        checksum=hashlib.sha256(encoded).hexdigest(),
        dataset_version=f"naca-four-digit-generator-{NACA_GENERATOR_VERSION}",
        coordinate_format="selig",
    )


class AnalyticalNacaProvider:
    """Provider yielding one reproducible locally generated geometry."""

    provider_id = "analytical-naca"

    def __init__(
        self,
        designation: str,
        *,
        points: int = 201,
        spacing: str = "cosine",
        trailing_edge: str = "closed",
    ):
        self.designation = designation
        self.points = points
        self.spacing = spacing
        self.trailing_edge = trailing_edge
        self.dataset_version = f"naca-four-digit-generator-{NACA_GENERATOR_VERSION}"
        self.coordinate_format = "selig"

    @property
    def configuration(self) -> dict[str, str | int]:
        return {
            "designation": parse_naca_designation(self.designation).designation,
            "points": self.points,
            "spacing": self.spacing,
            "trailing_edge": self.trailing_edge,
            "generator_version": NACA_GENERATOR_VERSION,
        }

    def records(self) -> Iterator[SourceRecord]:
        yield naca_source_record(
            self.designation,
            points=self.points,
            spacing=self.spacing,
            trailing_edge=self.trailing_edge,
        )
