"""Two-dimensional section aerodynamics through local, optional solvers.

Importing this package never imports a solver or NumPy. Solver dependencies are
loaded only when an analysis or an availability check asks for them.
"""

from kutta_core.aero.base import AeroSolver, SolverCapabilities
from kutta_core.aero.geometry import SectionGeometry
from kutta_core.aero.models import (
    RESULT_SCHEMA_VERSION,
    AnalysisStatus,
    OperatingPoint,
    SectionResult,
)
from kutta_core.aero.neuralfoil_adapter import NeuralFoilSolver
from kutta_core.aero.polar import SweepResult, alpha_grid, analyze_airfoils, run_sweep

__all__ = [
    "RESULT_SCHEMA_VERSION",
    "AeroSolver",
    "AnalysisStatus",
    "NeuralFoilSolver",
    "OperatingPoint",
    "SectionGeometry",
    "SectionResult",
    "SolverCapabilities",
    "SweepResult",
    "alpha_grid",
    "analyze_airfoils",
    "run_sweep",
]
