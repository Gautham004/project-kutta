import subprocess
import sys

import kutta_core


def test_package_import_and_version() -> None:
    assert kutta_core.__version__ == "0.1.0.dev0"


def test_module_cli_reports_diagnostic_without_analysis() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "kutta_core"],
        check=True,
        capture_output=True,
        text=True,
    )

    assert "Kutta core 0.1.0.dev0" in result.stdout
    assert "Section aerodynamics: optional" in result.stdout
    assert "Mission conditions: implemented" in result.stdout
    assert "Airfoil ranking: not implemented" in result.stdout
