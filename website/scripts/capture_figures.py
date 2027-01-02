"""Take the still picture of every lesson animation.

    python3 website/scripts/capture_figures.py              all lessons
    python3 website/scripts/capture_figures.py stall drag   only these

The pictures stand in for the animation without JavaScript and serve as previews on the
Learn page. Run this after changing a figure, then run build_learn.py. It needs
Playwright with Chromium, which nothing else in the website depends on.
"""

from __future__ import annotations

import base64
import http.server
import sys
import threading
from functools import partial

from build_learn import POSTERS, PUBLIC, Curriculum
from playwright.sync_api import sync_playwright

TAKE = """async (host, settings) => {
  const player = host.player, canvas = host.querySelector("canvas");
  player.still(settings);
  const save = (width, quality) => {
    const copy = document.createElement("canvas"), scale = width / canvas.width;
    copy.width = width;
    copy.height = Math.round(canvas.height * scale);
    const g = copy.getContext("2d", { alpha: false });
    g.imageSmoothingQuality = "high";
    g.drawImage(canvas, 0, 0, copy.width, copy.height);
    return copy.toDataURL("image/webp", quality).split(",")[1];
  };
  return [save(960, 0.8), save(480, 0.76)];
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main() -> int:
    book = Curriculum()
    chosen = sys.argv[1:] or list(book.lessons)
    handler = partial(Quiet, directory=str(PUBLIC))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    POSTERS.mkdir(parents=True, exist_ok=True)
    total = 0
    with sync_playwright() as play:
        browser = play.chromium.launch()
        page = browser.new_page(
            viewport={"width": 1300, "height": 900}, device_scale_factor=1.5
        )
        for name in chosen:
            page.goto(f"http://127.0.0.1:{server.server_port}/learn/{name}.html")
            page.wait_for_function(
                "[...document.querySelectorAll('.fig')].every((f) => f.player)"
            )
            page.evaluate("document.fonts.ready")
            lesson = book.lessons[name]
            first = page.locator("#animation")
            pictures = first.evaluate(TAKE, lesson.get("still", {}))
            names = ["", "-s"]
            if "second" in lesson:
                other = page.locator("#animation-2")
                still = lesson["second"].get("still", {})
                pictures.append(other.evaluate(TAKE, still)[0])
                names.append("-2")
            for suffix, data in zip(names, pictures, strict=True):
                raw = base64.b64decode(data)
                total += len(raw)
                (POSTERS / f"{name}{suffix}.webp").write_bytes(raw)
        browser.close()
    server.shutdown()
    print(f"{len(chosen)} lessons, {total / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
