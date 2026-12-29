"""DAT coordinate parsing, normalization, validation, and geometry metrics."""

from __future__ import annotations

import hashlib
import itertools
import json
import math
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
    if _maximum_thickness(upper, lower) <= 1e-10:
        raise GeometryError("zero-thickness geometry is not a valid airfoil")
    max_thickness, max_thickness_x, max_camber, max_camber_x = _metrics(upper, lower)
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
    _validate_surface_order(first, "first Lednicer")
    _validate_surface_order(second, "second Lednicer")
    first_mean = sum(y for _, y in first) / len(first)
    second_mean = sum(y for _, y in second) / len(second)
    upper, lower = (first, second) if first_mean >= second_mean else (second, first)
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
    trailing_y = (points[0][1] + points[-1][1]) / 2
    leading_index = min(
        range(1, len(points) - 1),
        key=lambda index: (abs(points[index][1] - trailing_y), points[index][0]),
    )
    first = list(points[: leading_index + 1])
    second = list(points[leading_index:])
    if not _is_monotonic_x(first) and not _has_leading_edge_turn(first):
        raise GeometryError(
            "malformed Selig coordinate ordering: contour side has multiple "
            "chordwise reversals"
        )
    if not _is_monotonic_x(second) and not _has_leading_edge_turn(second):
        raise GeometryError(
            "malformed Selig coordinate ordering: contour side has multiple "
            "chordwise reversals"
        )
    first_mean = sum(y for _, y in first) / len(first)
    second_mean = sum(y for _, y in second) / len(second)
    upper, lower = (first, second) if first_mean >= second_mean else (second, first)
    return upper, lower, points[leading_index]


def _has_leading_edge_turn(points: Sequence[Point]) -> bool:
    signs = [
        1 if right[0] > left[0] else -1
        for left, right in itertools.pairwise(points)
        if abs(right[0] - left[0]) > 1e-12
    ]
    return (
        len(signs) >= 2
        and signs[0] == -1
        and signs[-1] == 1
        and sum(left != right for left, right in itertools.pairwise(signs)) == 1
    )


def _is_monotonic_x(points: Sequence[Point]) -> bool:
    differences = [right[0] - left[0] for left, right in itertools.pairwise(points)]
    nonzero = [difference for difference in differences if abs(difference) > 1e-12]
    return bool(nonzero) and (
        all(difference >= -1e-12 for difference in differences)
        or all(difference <= 1e-12 for difference in differences)
    )


def _validate_surface_order(points: Sequence[Point], label: str) -> None:
    if not _is_monotonic_x(points) and not _has_leading_edge_turn(points):
        raise GeometryError(
            f"malformed {label} Lednicer coordinate ordering: x must be monotonic "
            "except for one leading-edge turn"
        )


def _shared_leading_point(upper: Sequence[Point], lower: Sequence[Point]) -> Point:
    all_x = [x for x, _ in upper + lower]
    tolerance = max((max(all_x) - min(all_x)) * 1e-5, 1e-9)
    shared = [
        ((upper_x + lower_x) / 2, (upper_y + lower_y) / 2)
        for upper_x, upper_y in upper
        for lower_x, lower_y in lower
        if abs(upper_x - lower_x) <= tolerance and abs(upper_y - lower_y) <= tolerance
    ]
    if shared:
        return min(shared, key=lambda point: point[0])
    upper_le = min(upper, key=lambda point: point[0])
    lower_le = min(lower, key=lambda point: point[0])
    return (
        (upper_le[0] + lower_le[0]) / 2,
        (upper_le[1] + lower_le[1]) / 2,
    )


def _normalize_and_validate(
    upper: Sequence[Point], lower: Sequence[Point], leading_point: Point
) -> tuple[list[Point], list[Point]]:
    upper = _unique_sorted_surface(upper, "upper")
    lower = _unique_sorted_surface(lower, "lower")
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
        edge_distance = min(
            math.hypot(x - leading_x, y - leading_y) for x, y in surface
        )
        if edge_distance > tolerance:
            raise GeometryError(
                f"{label} surface does not pass through the leading edge"
            )
    trailing_y = (upper[-1][1] + lower[-1][1]) / 2
    if abs(trailing_y - leading_y) > chord * 1e-5:
        raise GeometryError(
            "rotated chord geometries are unsupported; rotate coordinates so "
            "the leading-to-trailing-edge chord is parallel to the x axis"
        )
    normalized_upper = [
        ((x - leading_x) / chord, (y - leading_y) / chord) for x, y in upper
    ]
    normalized_lower = [
        ((x - leading_x) / chord, (y - leading_y) / chord) for x, y in lower
    ]
    for x in sorted(
        {0.0, 1.0}
        | {x for x, _ in normalized_upper + normalized_lower if 0.0 <= x <= 1.0}
    ):
        top = _interpolate(normalized_upper, x)
        bottom = _interpolate(normalized_lower, x)
        if top + 1e-8 < bottom:
            raise GeometryError(f"surfaces cross at x/c={x:.8g}")
    return normalized_upper, normalized_lower


def _unique_sorted_surface(points: Sequence[Point], label: str) -> list[Point]:
    if any(not all(math.isfinite(value) for value in point) for point in points):
        raise GeometryError(f"{label} surface has non-finite coordinates")
    ordered = sorted(points, key=lambda point: point[0])
    result: list[Point] = []
    for point in ordered:
        if result and abs(point[0] - result[-1][0]) <= 1e-12:
            if abs(point[1] - result[-1][1]) > 1e-8:
                raise GeometryError(f"{label} surface has ambiguous duplicate x values")
            continue
        result.append(point)
    return result


def _interpolate(surface: Sequence[Point], x: float) -> float:
    if x <= surface[0][0]:
        return surface[0][1]
    if x >= surface[-1][0]:
        return surface[-1][1]
    for left, right in itertools.pairwise(surface):
        if left[0] <= x <= right[0]:
            fraction = (x - left[0]) / (right[0] - left[0])
            return left[1] + fraction * (right[1] - left[1])
    raise GeometryError(f"cannot interpolate at x/c={x}")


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


def _maximum_thickness(upper: Sequence[Point], lower: Sequence[Point]) -> float:
    return max(
        _interpolate(upper, x) - _interpolate(lower, x)
        for x in sorted({0.0, 1.0} | {x for x, _ in upper + lower if 0 <= x <= 1})
    )


def _geometry_identifier(upper: Sequence[Point], lower: Sequence[Point]) -> str:
    canonical = {
        "upper": [[round(x, 8), round(y, 8)] for x, y in upper],
        "lower": [[round(x, 8), round(y, 8)] for x, y in lower],
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()
