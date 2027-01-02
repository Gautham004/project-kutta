"""Take the pictures for docs/PHASE_8A_DESKTOP_UI.md from the built prototype.

npm run build && python scripts/capture_screens.py

Needs Pillow, and Playwright with Chromium. Fails if the page logs an error or asks for an outside address.
"""

from __future__ import annotations

import http.server
import threading
from functools import partial
from pathlib import Path

from PIL import Image
from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT.parent / "docs" / "images" / "phase-8a"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main() -> int:
    handler = partial(Quiet, directory=str(ROOT / "dist"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/"
    OUTPUT.mkdir(parents=True, exist_ok=True)
    problems: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.on("pageerror", lambda e: problems.append(str(e)))
        page.on("console", lambda m: m.type == "error" and problems.append(m.text))
        page.on(
            "request",
            lambda r: (
                r.url.startswith((base, "data:", "blob:")) or problems.append(r.url)
            ),
        )
        page.goto(base)
        page.wait_for_selector("h1")
        scenes(page)
        browser.close()
    server.shutdown()
    print("\n".join(problems) or f"pictures are in {OUTPUT}")
    return bool(problems)


def scenes(page: Page) -> None:
    def go(name: str) -> None:
        page.locator(".side li button", has_text=name).click()
        page.wait_for_timeout(700)

    def press(name: str) -> None:
        page.locator("main").get_by_role("button", name=name).first.click()
        page.wait_for_timeout(250)

    def save(name: str) -> None:
        page.mouse.move(2, 890)
        page.wait_for_timeout(250)
        path = OUTPUT / f"{name}.png"
        page.screenshot(path=path)
        # 256 colors are enough for a flat interface and keep the repository small.
        Image.open(path).convert("RGB").quantize(256).save(path, optimize=True)

    def open_project(name: str) -> None:
        go("Projects")
        page.locator("tr", has_text=name).get_by_role("button").click()

    save("mission")
    press("Airfoil requirements")
    save("mission-requirements")
    press("Scoring preferences")
    save("mission-scoring")
    go("Airfoil Library")
    page.locator("tr", has_text="NACA 2412").first.click()
    save("library")
    press("Import airfoils")
    page.get_by_role("button", name="Check the sample folder").click()
    page.wait_for_timeout(700)
    save("library-import")
    page.keyboard.press("Escape")
    go("Ranking")
    page.locator(".ranks button").first.click()
    save("ranking")
    press("Rejected")
    page.locator(".ranks button", has_text="low-confidence").first.click()
    press("Lift search")
    save("ranking-rejected")
    go("Comparison")
    save("comparison")
    page.locator("main").evaluate("m => m.scrollTo(0, 500)")
    save("comparison-curves")
    go("Workbench")
    page.get_by_label("Start from").select_option(
        label="NACA 1415: Transition fixed near the nose"
    )
    press("Run analysis")
    press("Drag polar")
    save("workbench")
    go("Dataset Manager")
    save("datasets-catalog")
    press("Polar datasets")
    save("datasets-polars")
    press("Shard generation")
    press("Generate missing shards")
    page.wait_for_timeout(1600)
    save("datasets-shards")
    press("Stop after this shard")
    page.wait_for_timeout(1500)
    press("Show a damaged example")
    save("datasets-damaged")
    press("Storage")
    save("datasets-storage")
    go("Projects")
    save("projects")
    go("Settings")
    save("settings")
    go("Mission")
    page.get_by_label("True airspeed").fill("21")
    save("state-out-of-date")
    press("Rank airfoils")
    page.wait_for_timeout(700)
    save("state-not-recorded")
    open_project("strict limits")
    go("Ranking")
    save("state-none-eligible")
    open_project("Input problems")
    go("Ranking")
    save("state-refused-mission")


if __name__ == "__main__":
    raise SystemExit(main())
