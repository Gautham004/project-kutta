"""Generate the decorative airflow trails of the landing scene.

    python website/scripts/demo_data/generate_scene.py

Run generate.py first. Each trail is a streamline of a friction-free panel solution
(Hess-Smith sources with one vortex strength) around one drawn section, seeded at
fixed distances from the dividing streamline so that sections blend smoothly. This is
an illustration. It is not CFD, and no coefficient or ranking uses it. Needs NumPy.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[2] / "public" / "assets" / "data"
ANGLE_DEG = 5.0
OFFSETS = np.array([0.004, 0.012, 0.022, 0.036, 0.054, 0.078, 0.11, 0.155, 0.215, 0.30])
STATIONS = np.linspace(-1.5, 2.7, 85)
CENTER = np.array([0.5, 0.0])


def read(name: str):
    text = (DATA / name).read_text(encoding="utf-8")
    return json.loads(text[text.index("=", text.index("window.")) + 1 : -2])


def trails(section, grid):
    a = np.radians(ANGLE_DEG)
    upper, lower = np.array(section["yu"]), np.array(section["yl"])
    edge = (upper[-1] + lower[-1]) / 2
    upper = upper + (edge - upper[-1]) * grid**4
    lower = lower + (edge - lower[-1]) * grid**4
    body = np.r_[np.c_[grid, lower][::-1], np.c_[grid, upper][1:]]
    count = len(body) - 1
    start, step = body[:-1], np.diff(body, axis=0)
    length = np.hypot(*step.T)
    along = step / length[:, None]
    normal = np.c_[-along[:, 1], along[:, 0]]
    middle = start + step / 2

    def influence(points, own=False):
        r = points[:, None] - start[None]
        xi, eta = (r * along).sum(2), (r * normal).sum(2)
        ratio = (xi**2 + eta**2) / ((xi - length) ** 2 + eta**2)
        u = 0.5 * np.log(ratio) / (2 * np.pi)
        v = (np.arctan2(eta, xi - length) - np.arctan2(eta, xi)) / (2 * np.pi)
        if own:
            np.fill_diagonal(v, 0.5)
            np.fill_diagonal(u, 0)
        source = u[..., None] * along + v[..., None] * normal
        return source, v[..., None] * along - u[..., None] * normal

    source, vortex = influence(middle, True)
    stream = np.array([np.cos(a), np.sin(a)])
    matrix, right = np.zeros((count + 1, count + 1)), np.zeros(count + 1)
    matrix[:count, :count] = (source * normal[:, None]).sum(2)
    matrix[:count, count] = (vortex.sum(1) * normal).sum(1)
    right[:count] = -(normal @ stream)
    ends = [0, count - 1]
    matrix[count, :count] = sum(source[i] @ along[i] for i in ends)
    matrix[count, count] = sum(vortex[i].sum(0) @ along[i] for i in ends)
    right[count] = -sum(along[i] @ stream for i in ends)
    strength = np.linalg.solve(matrix, right)

    def velocity(points):
        s, v = influence(points)
        return (
            stream
            + np.einsum("ijk,j->ik", s, strength[:count])
            + strength[count] * v.sum(1)
        )

    turn = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])

    def to_wind(points):
        return (points - CENTER) @ turn.T + CENTER

    def direction(points):
        w = velocity(points)
        return w / np.maximum(np.hypot(*w.T), 0.12)[:, None]

    def trace(heights, h=0.012, stop=2.75):
        q = (np.c_[np.full(len(heights), -1.5), heights] - CENTER) @ turn + CENTER
        path = [to_wind(q)]
        for _ in range(700):
            k1 = direction(q)
            k2 = direction(q + h / 2 * k1)
            k3 = direction(q + h / 2 * k2)
            k4 = direction(q + h * k3)
            q = q + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
            path.append(to_wind(q))
            if path[-1][:, 0].min() > stop:
                break
        return np.array(path)

    outline = to_wind(body)
    center_height = outline[np.abs(outline[:, 0] - 0.5) < 0.03][:, 1].mean()
    low, high = -0.6, 0.4
    for _ in range(4):  # find the dividing streamline upstream
        heights = np.linspace(low, high, 25)
        path = trace(heights, 0.02, 1.3)
        above = [
            np.interp(0.5, np.maximum.accumulate(path[:, j, 0]), path[:, j, 1])
            > center_height
            for j in range(25)
        ]
        j = int(np.argmax(above))
        low, high = heights[j - 1], heights[j]
    divide = (low + high) / 2
    path = trace(np.r_[divide + OFFSETS, divide - OFFSETS], 0.01)
    rows = []
    for j in range(2 * len(OFFSETS)):
        x = np.maximum.accumulate(path[:, j, 0] + np.arange(len(path)) * 1e-9)
        rows.append(np.interp(STATIONS, x, path[:, j, 1]))
    return outline, rows


def main() -> None:
    sections = {s["id"]: s for s in read("sections.js")["sections"]}
    grid = 0.5 * (1 - np.cos(np.pi * np.arange(61) / 60))
    shapes = []
    for key in read("learn.js")["shown"]:
        outline, rows = trails(sections[key], grid)
        shapes.append(
            {
                "id": key,
                "name": sections[key]["name"],
                "sec": [[round(float(v), 4) for v in p] for p in outline],
                "y": [[int(round(v * 1e4)) for v in row] for row in rows],
            }
        )
    scene = {"x0": -1.5, "x1": 2.7, "n": len(STATIONS), "s": shapes}
    path = DATA / "scene.js"
    path.write_text(
        "/* Generated by website/scripts/demo_data/generate_scene.py. "
        "Illustration only. */\n"
        f"window.KUTTA_SCENE={json.dumps(scene, separators=(',', ':'))};\n",
        encoding="utf-8",
    )
    print(f"{path.name}: {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
