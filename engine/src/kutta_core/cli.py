"""Command-line diagnostics for the installed Kutta core package."""

import platform

from kutta_core import __version__


def main() -> None:
    """Print package and interpreter information without running analysis."""
    print(f"Kutta core {__version__}")
    print(f"Python {platform.python_version()}")
    print("Engineering analysis: not implemented")
