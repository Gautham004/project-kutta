"""DAT coordinate parsing, normalization, validation, and geometry metrics."""

from __future__ import annotations

import hashlib
import itertools
import json
import math
from bisect import bisect_right
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

Point = tuple[float, float]


class GeometryError(ValueError):
    """Raised when an airfoil coordinate file cannot describe valid geometry."""


@dataclass(frozen=True)
class AirfoilGeometry:
    """Parsed coordinates and derived geometry in normalized chord units."""

    name: str
    format: str
    raw_coordinates: tuple[Point, ...]
    upper_surface: tuple[Point, ...]
    lower_surface: tuple[Point, ...]
    max_thickness: float
    max_thickness_x: float
    max_camber: float
    max_camber_x: float
    geometry_id: str

    def normalized_json(self) -> str:
        return json.dumps(
            {"upper": self.upper_surface, "lower": self.lower_surface},
            separators=(",", ":"),
        )

    def raw_json(self) -> str:
        return json.dumps(self.raw_coordinates, separators=(",", ":"))


def parse_dat(text: str, file_format: str = "auto") -> AirfoilGeometry:
    """Parse a Selig contour or Lednicer two-surface DAT file."""
    if file_format not in {"auto", "selig", "lednicer"}:
        raise GeometryError(f"unsupported DAT format: {file_format}")

    lines = text.splitlines()
    if not any(line.strip() for line in lines):
        raise GeometryError("coordinate file is empty")
    title = next((line.strip() for line in lines if line.strip()), "unnamed airfoil")
    title = title.lstrip("#;! ").strip() or "unnamed airfoil"

    header_index, counts = _find_lednicer_header(lines)
    lednicer_detected = file_format == "lednicer" or (
        file_format == "auto"
        and header_index is not None
        and counts is not None
        and _lednicer_count_matches(lines, header_index, counts)
    )
    if lednicer_detected:
        if not counts or header_index is None:
            raise GeometryError("Lednicer format requires two surface point counts")
        raw, upper, lower = _parse_lednicer(lines, header_index, counts)
        detected_format = "lednicer"
        leading_point = _shared_leading_point(upper, lower)
    else:
        raw = _parse_selig_points(lines)
        upper, lower, leading_point = _split_selig(raw)
        detected_format = "selig"

    upper, lower = _normalize_and_validate(upper, lower, leading_point)
    max_thickness, max_thickness_x, max_camber, max_camber_x = _metrics(
        _metric_surface(upper), _metric_surface(lower)
    )
    if max_thickness <= 1e-10:
        raise GeometryError("zero-thickness geometry is not a valid airfoil")
    geometry_id = _geometry_identifier(upper, lower)
    return AirfoilGeometry(
        name=title,
        format=detected_format,
        raw_coordinates=tuple(raw),
        upper_surface=tuple(upper),
        lower_surface=tuple(lower),
        max_thickness=max_thickness,
        max_thickness_x=max_thickness_x,
        max_camber=max_camber,
        max_camber_x=max_camber_x,
        geometry_id=geometry_id,
    )


def _find_lednicer_header(
    lines: Sequence[str],
) -> tuple[int | None, tuple[int, int] | None]:
    for index, line in enumerate(lines):
        parts = line.split()
        if len(parts) != 2:
            continue
        try:
            values = tuple(float(part) for part in parts)
        except ValueError:
            continue
        if not all(math.isfinite(value) and value.is_integer() for value in values):
            continue
        upper_count, lower_count = (int(value) for value in values)
        if upper_count >= 2 and lower_count >= 2:
            return index, (upper_count, lower_count)
    return None, None


def _lednicer_count_matches(
    lines: Sequence[str], header_index: int, counts: tuple[int, int]
) -> bool:
    points = _coordinate_lines(lines[header_index + 1 :], strict=False)
    return len(points) == sum(counts)


def _parse_lednicer(
    lines: Sequence[str], header_index: int, counts: tuple[int, int]
) -> tuple[list[Point], list[Point], list[Point]]:
    points = _coordinate_lines(lines[header_index + 1 :], strict=True)
    upper_count, lower_count = counts
    if len(points) != upper_count + lower_count:
        raise GeometryError(
            "Lednicer point counts do not match coordinate rows "
            f"({upper_count + lower_count} expected, {len(points)} found)"
        )
    first = points[:upper_count]
    second = points[upper_count:]
    first = _orient_surface(first)
    second = _orient_surface(second)
    _validate_surface_order(first, "first Lednicer")
    _validate_surface_order(second, "second Lednicer")
    upper, lower = _classify_surfaces(first, second)
    return points, upper, lower


def _parse_selig_points(lines: Sequence[str]) -> list[Point]:
    points: list[Point] = []
    title_allowed = True
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith(("#", ";", "!")):
            continue
        values = _try_coordinate(stripped)
        if values is not None:
            points.append(values)
            title_allowed = False
        elif title_allowed:
            title_allowed = False
        else:
            raise GeometryError(f"invalid coordinate row: {stripped!r}")
    if len(points) < 5:
        raise GeometryError("Selig file must contain at least five coordinate rows")
    return points


def _coordinate_lines(lines: Iterable[str], strict: bool) -> list[Point]:
    points: list[Point] = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith(("#", ";", "!")):
            continue
        point = _try_coordinate(stripped)
        if point is None:
            if strict:
                raise GeometryError(f"invalid coordinate row: {stripped!r}")
            continue
        points.append(point)
    return points


def _try_coordinate(line: str) -> Point | None:
    parts = line.split()
    if len(parts) != 2:
        return None
    try:
        point = float(parts[0]), float(parts[1])
    except ValueError:
        return None
    if not all(math.isfinite(value) for value in point):
        raise GeometryError(f"non-finite coordinate: {line!r}")
    return point


def _split_selig(
    points: Sequence[Point],
) -> tuple[list[Point], list[Point], Point]:
    trailing_x = (points[0][0] + points[-1][0]) / 2
    trailing_y = (points[0][1] + points[-1][1]) / 2
    foremost = min(range(1, len(points) - 1), key=lambda i: points[i][0])
    span = trailing_x - points[foremost][0]
    if not math.isfinite(span) or span <= 1e-12:
        raise GeometryError("airfoil chord must be positive")

    # Prefer the physical nose unless a nearby chord-aligned datum accounts
    # for a normal-offset leading-edge overhang. Never search the entire
    # contour for y == trailing_y: a camber line may cross it farther aft.
    leading_index = foremost
    if abs(points[foremost][1] - trailing_y) > span * 1e-5:
        candidates = [
            i
            for i in range(1, len(points) - 1)
            if points[i][0] <= points[foremost][0] + span * 0.02
            and abs(points[i][1] - trailing_y) <= span * 1e-5
            and _valid_surface_order(list(reversed(points[: i + 1])))
            and _valid_surface_order(points[i:])
        ]
        if candidates:
            leading_index = min(
                candidates, key=lambda i: (abs(points[i][1] - trailing_y), points[i][0])
            )
    first = list(reversed(points[: leading_index + 1]))
    second = list(points[leading_index:])
    _validate_surface_order(first, "Selig first")
    _validate_surface_order(second, "Selig second")
    upper, lower = _classify_surfaces(first, second)
    return upper, lower, points[leading_index]


def _orient_surface(points: Sequence[Point]) -> list[Point]:
    """Orient an already ordered block by its endpoints, never by sorting."""
    if points[0][0] > points[-1][0]:
        return list(reversed(points))
    return list(points)


def _valid_surface_order(points: Sequence[Point]) -> bool:
    # LE-to-TE permits only a short initial excursion forward of the datum.
    # A reversal farther aft or another turnaround is malformed ordering.
    if len(points) < 3 or points[-1][0] <= points[0][0]:
        return False
    span = points[-1][0] - points[0][0]
    forward = False
    for left, right in itertools.pairwise(points):
        delta = right[0] - left[0]
        if delta > span * 1e-12:
            forward = True
        elif delta < -span * 1e-12:
            if forward or right[0] < points[0][0] - 0.02 * span:
                return False
    return forward


def _validate_surface_order(points: Sequence[Point], label: str) -> None:
    if not _valid_surface_order(points):
        raise GeometryError(
            f"malformed {label} coordinate ordering: expected leading-to-trailing "
            "edge order with at most one small leading-edge turn"
        )


def _classify_surfaces(
    first: Sequence[Point], second: Sequence[Point]
) -> tuple[list[Point], list[Point]]:
    # Classify at a common chordwise position rather than comparing averages
    # that depend on how densely each surface happens to be sampled.
    shared_start = max(first[0][0], second[0][0])
    shared_end = min(first[-1][0], second[-1][0])
    if shared_end <= shared_start:
        raise GeometryError("surfaces have no common chord interval")
    mid = (shared_start + shared_end) / 2
    first_y = _interpolate(_metric_surface(first), mid)
    second_y = _interpolate(_metric_surface(second), mid)
    return (
        (list(first), list(second))
        if first_y >= second_y
        else (list(second), list(first))
    )


def _shared_leading_point(upper: Sequence[Point], lower: Sequence[Point]) -> Point:
    # Both Lednicer blocks have already been oriented. Only their leading
    # endpoints can define a shared datum (not an arbitrary matching row).
    return (
        (upper[0][0] + lower[0][0]) / 2,
        (upper[0][1] + lower[0][1]) / 2,
    )


def _normalize_and_validate(
    upper: Sequence[Point], lower: Sequence[Point], leading_point: Point
) -> tuple[list[Point], list[Point]]:
    upper = _unique_ordered_surface(upper, "upper")
    lower = _unique_ordered_surface(lower, "lower")
    if len(upper) < 3 or len(lower) < 3:
        raise GeometryError(
            "each surface must contain at least three distinct x values"
        )

    leading_x, leading_y = leading_point
    trailing_x = (upper[-1][0] + lower[-1][0]) / 2
    chord = trailing_x - leading_x
    if not math.isfinite(chord) or chord <= 1e-12:
        raise GeometryError("airfoil chord must be positive")
    tolerance = max(chord * 1e-5, 1e-9)
    for label, surface in (("upper", upper), ("lower", lower)):
        edge_distance = math.hypot(surface[0][0] - leading_x, surface[0][1] - leading_y)
        if edge_distance > tolerance:
            raise GeometryError(
                f"{label} surface does not pass through the leading edge"
            )
    trailing_y = (upper[-1][1] + lower[-1][1]) / 2
    offset = trailing_y - leading_y
    cosine, sine = 1.0, 0.0
    # Retain the legacy small-offset tolerance for stable IDs. For a larger
    # misalignment, a rigid rotation (not a shear or y correction) aligns
    # the line from the shared datum to the actual trailing-edge midpoint.
    if abs(offset) > chord * 1e-5:
        angle = math.atan2(offset, chord)
        if abs(angle) > math.radians(5):
            raise GeometryError(
                "rotated chord exceeds 5 degrees; align the input chord before import"
            )
        chord = math.hypot(chord, offset)
        cosine, sine = math.cos(angle), math.sin(angle)

    def normalize(surface: Sequence[Point]) -> list[Point]:
        return [
            (
                ((x - leading_x) * cosine + (y - leading_y) * sine) / chord,
                (-(x - leading_x) * sine + (y - leading_y) * cosine) / chord,
            )
            for x, y in surface
        ]

    normalized_upper = _unique_ordered_surface(normalize(upper), "upper normalized")
    normalized_lower = _unique_ordered_surface(normalize(lower), "lower normalized")
    metric_upper = _metric_surface(normalized_upper)
    metric_lower = _metric_surface(normalized_lower)
    for x in sorted(
        {0.0, 1.0} | {x for x, _ in metric_upper + metric_lower if 0.0 <= x <= 1.0}
    ):
        top = _interpolate(metric_upper, x)
        bottom = _interpolate(metric_lower, x)
        if top + 1e-8 < bottom:
            raise GeometryError(f"surfaces cross at x/c={x:.8g}")
    return normalized_upper, normalized_lower


def _unique_ordered_surface(points: Sequence[Point], label: str) -> list[Point]:
    if any(not all(math.isfinite(value) for value in point) for point in points):
        raise GeometryError(f"{label} surface has non-finite coordinates")
    result: list[Point] = []
    for point in points:
        if result and point == result[-1]:
            continue
        result.append(point)
    _validate_surface_order(result, label)
    # Distinct points with repeated x are valid on the leading turn. On
    # the monotone interpolation branch, ambiguous vertical segments remain
    # unsupported and are rejected rather than silently averaged.
    branch = _metric_surface(result)
    for left, right in itertools.pairwise(branch):
        if right[0] - left[0] <= 1e-12:
            raise GeometryError(f"{label} surface has ambiguous duplicate x values")
    return result


def _metric_surface(surface: Sequence[Point]) -> list[Point]:
    """Return the monotone outer branch for vertical chordwise metrics.

    The initial forward-facing nose segment is retained in the contour,
    not shuffled into the outer branch. All metric stations lie at or
    aft of the shared leading-edge datum.
    """
    foremost = min(range(len(surface)), key=lambda i: surface[i][0])
    return list(surface[foremost:])


def _interpolate(surface: Sequence[Point], x: float) -> float:
    if x <= surface[0][0]:
        return surface[0][1]
    if x >= surface[-1][0]:
        return surface[-1][1]
    index = bisect_right(surface, x, key=lambda point: point[0])
    left, right = surface[index - 1], surface[index]
    fraction = (x - left[0]) / (right[0] - left[0])
    return left[1] + fraction * (right[1] - left[1])


def _metrics(
    upper: Sequence[Point], lower: Sequence[Point]
) -> tuple[float, float, float, float]:
    sample_x = sorted({0.0, 1.0} | {x for x, _ in upper + lower if 0.0 <= x <= 1.0})
    thickness_values: list[tuple[float, float]] = []
    camber_values: list[tuple[float, float]] = []
    for x in sample_x:
        top = _interpolate(upper, x)
        bottom = _interpolate(lower, x)
        thickness_values.append((top - bottom, x))
        camber_values.append(((top + bottom) / 2, x))
    max_thickness, thickness_x = max(thickness_values)
    max_camber, camber_x = max(camber_values, key=lambda value: abs(value[0]))
    return max_thickness, thickness_x, abs(max_camber), camber_x


def _geometry_identifier(upper: Sequence[Point], lower: Sequence[Point]) -> str:
    # Preserve Phase 2B point-set identities and references. Sorting is
    # restricted to the digest, never the geometry used for plotting/solving.
    canonical = {
        "upper": [[round(x, 8), round(y, 8)] for x, y in sorted(upper)],
        "lower": [[round(x, 8), round(y, 8)] for x, y in sorted(lower)],
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()
