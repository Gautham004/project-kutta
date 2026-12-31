"""NeuralFoil adapter. NeuralFoil and NumPy are imported only on use.

NeuralFoil is a neural-network surrogate trained on XFOIL results. It is called
through its public coordinate API, which needs NumPy only at run time.
"""

from __future__ import annotations

import importlib
import importlib.metadata
import math
import re
from collections.abc import Sequence
from typing import Any

from kutta_core.aero.base import (
    AeroSolver,
    PreparedGeometry,
    PreprocessingError,
    RawPrediction,
    SolverAvailability,
    SolverCapabilities,
)
from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import AnalysisWarning, OperatingPoint
from kutta_core.aero.validation import Limit
from kutta_core.airfoils.geometry import GeometryError

ADAPTER_VERSION = "1"
MODEL_SIZES = ("xsmall", "small", "medium", "large", "xlarge")
DEFAULT_MODEL_SIZE = "large"

# The result keys, model names, and Mach input all changed in NeuralFoil 0.4.
MINIMUM_VERSION = (0, 4, 10)
MAXIMUM_VERSION = (0, 5)
INSTALL_HINT = 'at the repository root, run: python -m pip install -e "./engine[aero]"'

# NeuralFoil fits 18 shape parameters, so fewer points cannot determine a shape.
MIN_CONTOUR_POINTS = 22
# Largest distance from a contour point to NeuralFoil's fitted shape, in chords.
# The basis is documented in docs/NEURALFOIL_INTEGRATION.md.
FIT_WARNING_DEVIATION = 0.002
FIT_MAXIMUM_DEVIATION = 0.005

LOW_CONFIDENCE_THRESHOLD = 0.9
VERY_LOW_CONFIDENCE_THRESHOLD = 0.5

CAPABILITIES = SolverCapabilities(
    limits={
        "alpha_deg": Limit(
            -20.0,
            20.0,
            "Kutta limit; upstream training reaches about +/-40 deg but most cases "
            "lie within +/-20 deg",
        ),
        "reynolds": Limit(
            1e5,
            1e8,
            "Kutta minimum, since upstream advises against use below 1e5 without "
            "measurements; the maximum is the upstream training range",
        ),
        "mach": Limit(
            0.0,
            0.3,
            "Kutta low-subsonic limit; upstream trains to Mach 0.7 but does not "
            "model shocks and publishes no accuracy figures above Mach 0",
        ),
        "n_crit": Limit(
            4.0,
            14.0,
            "Kutta limit from the range of flow environments listed in the XFOIL "
            "user guide; upstream accepts 0 to 18",
        ),
    },
    mach_treatment=(
        "Mach is passed to NeuralFoil's own subsonic input; Kutta applies no "
        "compressibility correction; Mach 0 is incompressible"
    ),
    provides_confidence=True,
    low_confidence_threshold=LOW_CONFIDENCE_THRESHOLD,
    limitations=(
        "Two-dimensional section prediction, not wing or aircraft performance.",
        "Surrogate of XFOIL, not a measurement, CFD, or experimental validation.",
        "Confidence roughly indicates how likely XFOIL is to converge; it is not "
        "an error estimate or a probability of accuracy.",
        "Maximum lift and stall angle tend to be overpredicted, and confidence "
        "does not flag this.",
        "The solver sees a smooth 18-parameter fit, so steps, gaps, and small "
        "surface details are lost.",
        "Shocks, transonic, and supersonic flow are not modeled.",
    ),
)

# Conditions of the upstream accuracy comparison against converged XFOIL cases.
_PUBLISHED_ALPHA = (-4.0, 12.0)
_PUBLISHED_REYNOLDS = (2e5, 5e6)


class NeuralFoilSolver(AeroSolver):
    """Predict section coefficients with one of NeuralFoil's packaged networks."""

    name = "NeuralFoil"
    adapter_version = ADAPTER_VERSION
    capabilities = CAPABILITIES

    def __init__(self, model_size: str = DEFAULT_MODEL_SIZE):
        # NeuralFoil silently substitutes another network for retired names.
        if model_size not in MODEL_SIZES:
            raise ValueError(
                f"unsupported NeuralFoil model {model_size!r}; choose from "
                f"{', '.join(MODEL_SIZES)}"
            )
        self.model = model_size

    def availability(self) -> SolverAvailability:
        try:
            importlib.import_module("neuralfoil")
            version = importlib.metadata.version("neuralfoil")
            dependencies = {"numpy": importlib.metadata.version("numpy")}
        except ImportError as error:  # Includes PackageNotFoundError
            return SolverAvailability(
                False,
                message=f"NeuralFoil cannot be imported ({error}); {INSTALL_HINT}",
            )
        except Exception as error:  # A broken binary dependency can raise anything
            return SolverAvailability(
                False, message=f"NeuralFoil failed to load ({error}); {INSTALL_HINT}"
            )
        if not _is_supported_version(version):
            return SolverAvailability(
                False,
                version,
                dependencies,
                f"NeuralFoil {version} is not supported by this adapter, which "
                f"needs >=0.4.10,<0.5; {INSTALL_HINT}",
            )
        return SolverAvailability(True, version, dependencies)

    def prepare_geometry(self, geometry: SectionGeometry) -> PreparedGeometry:
        import numpy as np

        contour = geometry.contour()
        if len(contour) < MIN_CONTOUR_POINTS:
            raise GeometryError(
                f"contour has {len(contour)} points; NeuralFoil's shape fit needs at "
                f"least {MIN_CONTOUR_POINTS}"
            )
        coordinates = np.array(contour, dtype=float)
        report = _fit_report(coordinates)
        report["contour_points"] = len(contour)
        report["trailing_edge_gap"] = geometry.trailing_edge_gap
        deviation = report["fit_max_deviation"]
        if not deviation <= FIT_MAXIMUM_DEVIATION:  # Also catches NaN
            raise PreprocessingError(
                f"NeuralFoil's fitted shape departs from the contour by "
                f"{deviation:.3%} of chord near x/c="
                f"{report['fit_max_deviation_x']:.3f}; the limit is "
                f"{FIT_MAXIMUM_DEVIATION:.3%}"
            )
        warnings = ()
        if deviation > FIT_WARNING_DEVIATION:
            warnings = (
                AnalysisWarning(
                    "geometry_fit_deviation",
                    f"NeuralFoil analyzed a smoothed shape that departs from the "
                    f"contour by {deviation:.3%} of chord",
                ),
            )
        return PreparedGeometry(coordinates, report, warnings)

    def predict(
        self, prepared: PreparedGeometry, points: Sequence[OperatingPoint]
    ) -> Sequence[RawPrediction]:
        import neuralfoil
        import numpy as np

        def column(name: str) -> Any:
            return np.array([getattr(point, name) for point in points], dtype=float)

        aero = neuralfoil.get_aero_from_coordinates(
            prepared.payload,
            alpha=column("alpha_deg"),
            Re=column("reynolds"),
            mach=column("mach"),
            n_crit=column("n_crit"),
            xtr_upper=column("xtr_upper"),
            xtr_lower=column("xtr_lower"),
            model_size=self.model,
        )
        return _raw_predictions(aero, len(points))

    def condition_warnings(self, point: OperatingPoint) -> tuple[AnalysisWarning, ...]:
        warnings = []
        if point.reynolds < 5e5:
            detail = (
                "separation bubbles can dominate drag"
                if point.reynolds < 2e5
                else "laminar separation is a risk"
            )
            warnings.append(
                AnalysisWarning(
                    "low_reynolds",
                    f"at this Reynolds number {detail}; XFOIL-based predictions can "
                    "differ substantially from measurements",
                )
            )
        outside = []
        if not _PUBLISHED_ALPHA[0] <= point.alpha_deg <= _PUBLISHED_ALPHA[1]:
            outside.append("alpha")
        if not _PUBLISHED_REYNOLDS[0] <= point.reynolds <= _PUBLISHED_REYNOLDS[1]:
            outside.append("Reynolds number")
        if point.mach != 0:
            outside.append("Mach number")
        if point.n_crit != 9:
            outside.append("n_crit")
        if outside:
            warnings.append(
                AnalysisWarning(
                    "outside_published_accuracy_conditions",
                    "upstream's published accuracy comparison with XFOIL does not "
                    f"cover this {', '.join(outside)}",
                )
            )
        return tuple(warnings)

    def _confidence_warnings(self, outputs) -> tuple[AnalysisWarning, ...]:
        if outputs.confidence < VERY_LOW_CONFIDENCE_THRESHOLD:
            return (
                AnalysisWarning(
                    "very_low_confidence",
                    f"solver confidence {outputs.confidence:.3f} is below "
                    f"{VERY_LOW_CONFIDENCE_THRESHOLD:g}; upstream advises not to use "
                    "such results",
                ),
            )
        return super()._confidence_warnings(outputs)


def _is_supported_version(version: str) -> bool:
    match = re.match(r"(\d+)\.(\d+)(?:\.(\d+))?", version)
    if not match:
        return False
    numbers = tuple(int(part or 0) for part in match.groups())
    return MINIMUM_VERSION <= numbers and numbers[:2] < MAXIMUM_VERSION


def _raw_predictions(aero: Any, count: int) -> list[RawPrediction]:
    """Read NeuralFoil's result dictionary without filling in missing values."""
    import numpy as np

    def values(*path: str) -> list[float | None]:
        node = aero
        for key in path:
            # NeuralFoil's mapping also answers retired keys, so test real keys.
            if key not in dict.keys(node):
                return [None] * count
            node = node[key]
        array = np.asarray(node, dtype=float)
        if array.shape != (count,):
            raise ValueError(
                f"NeuralFoil returned {'.'.join(path)} with shape {array.shape} for "
                f"{count} operating points"
            )
        return array.tolist()

    columns = (
        values("CL"),
        values("CD"),
        values("CM"),
        values("analysis_confidence"),
        values("transition", "upper"),
        values("transition", "lower"),
    )
    return [RawPrediction(*row) for row in zip(*columns, strict=True)]


def _fit_report(coordinates: Any) -> dict[str, Any]:
    """Measure how far NeuralFoil's fitted shape lies from the contour points.

    NeuralFoil has no public report of its fit, so this reads the parameters from
    the same internal function that the public coordinate API calls. They are used
    for this check only. If the internals change, analysis stops with an error
    instead of continuing without the check.
    """
    import numpy as np

    try:
        from neuralfoil._geometry import fit_kulfan_parameters

        shape, placement = fit_kulfan_parameters(coordinates)
        upper = np.array(shape["upper_weights"], dtype=float)
        lower = np.array(shape["lower_weights"], dtype=float)
        leading_edge = float(shape["leading_edge_weight"])
        trailing_edge = float(shape["TE_thickness"])
        origin = np.array([placement.x_leading_edge, placement.y_leading_edge], float)
        chord, incidence = float(placement.chord), float(placement.incidence)
    except (ImportError, AttributeError, KeyError, TypeError) as error:
        raise PreprocessingError(
            f"NeuralFoil's geometry fit could not be inspected: {error}"
        ) from error

    x = (1 - np.cos(np.linspace(0, np.pi, 401))) / 2
    fitted_upper = _cst_surface(x, upper, leading_edge, trailing_edge)
    fitted_lower = _cst_surface(x, lower, leading_edge, -trailing_edge)
    fitted = np.column_stack(
        [
            np.concatenate([x[::-1], x[1:]]),
            np.concatenate([fitted_upper[::-1], fitted_lower[1:]]),
        ]
    )
    # Place the unit-chord fit back into the coordinates that were supplied.
    angle = -math.radians(incidence)
    cosine, sine = math.cos(angle), math.sin(angle)
    fitted = origin + chord * fitted @ np.array([[cosine, sine], [-sine, cosine]])

    start, step = fitted[:-1], np.diff(fitted, axis=0)
    offset = coordinates[:, None, :] - start
    fraction = np.clip((offset * step).sum(-1) / (step**2).sum(-1), 0, 1)
    distance = np.linalg.norm(offset - fraction[..., None] * step, axis=-1).min(1)
    worst = int(np.argmax(distance))
    return {
        "representation": "CST (Kulfan), 8 weights per side, leading-edge and "
        "trailing-edge terms",
        "fit_max_deviation": float(distance[worst]),
        "fit_max_deviation_x": float(coordinates[worst, 0]),
        "fit_rms_deviation": float(np.sqrt(np.mean(distance**2))),
        "fitted_trailing_edge_thickness": trailing_edge,
    }


def _cst_surface(x: Any, weights: Any, leading_edge: float, trailing_edge: float):
    """Evaluate one side of a CST section with Kulfan's leading-edge term."""
    import numpy as np

    order = len(weights) - 1
    shape = sum(
        weight * math.comb(order, i) * x**i * (1 - x) ** (order - i)
        for i, weight in enumerate(weights)
    )
    return (
        np.sqrt(x) * (1 - x) * shape
        + leading_edge * x * (1 - x) ** (order + 1.5)
        + trailing_edge * x / 2
    )
