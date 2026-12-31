/* Example meshes around a section, built in the browser, and the common cell shapes. */
(function () {
  "use strict";
  const D = window.KuttaDraw,
    C = D.COLOR,
    F = D.foil(0.14, 0.02, 0.4, 60),
    SHAPE = F.outline.slice(0, -1);
  const surface = (() => {
    const len = [0];
    for (let i = 1; i <= SHAPE.length; i++) {
      const a = SHAPE[i - 1],
        b = SHAPE[i % SHAPE.length];
      len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const L = len[SHAPE.length];
    return (s) => {
      const w = (((s % 1) + 1) % 1) * L;
      let i = 0;
      while (len[i + 1] < w) i++;
      const a = SHAPE[i],
        b = SHAPE[(i + 1) % SHAPE.length],
        t = (w - len[i]) / (len[i + 1] - len[i] || 1);
      return [D.lerp(a[0], b[0], t), D.lerp(a[1], b[1], t)];
    };
  })();
  const outer = (s) => {
      const a = s * 6.2832;
      return [0.55 + 1.5 * Math.cos(a), 1.05 * Math.sin(a)];
    },
    point = (s, f) => {
      const a = surface(s),
        b = outer(s);
      return [D.lerp(a[0], b[0], f), D.lerp(a[1], b[1], f)];
    };
  const build = D.remember((p) => {
    const n = Math.round(24 * p.fine),
      r = D.random(5),
      cells = [],
      quads = p.type === "structured" ? 99 : p.type === "hybrid" ? 5 : 0,
      layers = Math.round(9 * p.fine),
      rings = [];
    let f = 0,
      h = quads ? 0.012 / p.fine : 0.055 / p.fine;
    const growth = quads ? 1 + 0.42 / Math.sqrt(p.fine) : 1 + 0.2 / Math.sqrt(p.fine);
    for (let k = 0; f < 1 && k < 60; k++) {
      const fixed = k <= quads,
        m = fixed ? n * 2 : Math.max(16, Math.round(n * 2 * (1 - 0.45 * f)));
      rings.push({
        f,
        pts: Array.from({ length: m }, (_, i) => {
          const j = fixed || f === 0 ? 0 : (r() - 0.5) * 0.55,
            off = fixed ? 0 : (k % 2) * 0.5;
          return {
            s: (i + off + j) / m,
            p: point((i + off + j) / m, fixed ? f : Math.min(1, f + (r() - 0.5) * h * 0.5)),
          };
        }),
      });
      f += h;
      h *= growth;
    }
    void layers;
    rings.push({
      f: 1,
      pts: Array.from({ length: rings[rings.length - 1].pts.length }, (_, i) => {
        const s = i / rings[rings.length - 1].pts.length;
        return { s, p: outer(s) };
      }),
    });
    for (let k = 1; k < rings.length; k++) {
      const A = rings[k - 1].pts,
        B = rings[k].pts;
      if (k <= quads && A.length === B.length) {
        for (let i = 0; i < A.length; i++) {
          const j = (i + 1) % A.length;
          cells.push({ k, q: true, v: [A[i].p, A[j].p, B[j].p, B[i].p] });
        }
        continue;
      }
      let i = 0,
        j = 0;
      const sa = (x) => A[x % A.length].s + Math.floor(x / A.length),
        sb = (x) => B[x % B.length].s + Math.floor(x / B.length);
      while (i < A.length || j < B.length) {
        if (j >= B.length || (i < A.length && sa(i + 1) <= sb(j + 1))) {
          cells.push({ k, v: [A[i % A.length].p, A[(i + 1) % A.length].p, B[j % B.length].p] });
          i++;
        } else {
          cells.push({ k, v: [A[i % A.length].p, B[(j + 1) % B.length].p, B[j % B.length].p] });
          j++;
        }
      }
    }
    return { cells, rings: rings.length };
  });
  const SOLIDS = [
    [
      "Hexahedron",
      [
        [-1, -1, -1],
        [1, -1, -1],
        [1, 1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ],
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [1, 2, 6, 5],
        [2, 3, 7, 6],
        [3, 0, 4, 7],
      ],
      "6 faces: efficient in\nregular regions",
    ],
    [
      "Tetrahedron",
      [
        [1, 1, 1],
        [-1, -1, 1],
        [-1, 1, -1],
        [1, -1, -1],
      ],
      [
        [0, 1, 2],
        [0, 1, 3],
        [0, 2, 3],
        [1, 2, 3],
      ],
      "4 faces: fills any\nshape automatically",
    ],
    [
      "Prism",
      [
        [-1, -1, -0.8],
        [1, -1, -0.8],
        [0, -1, 1],
        [-1, 1, -0.8],
        [1, 1, -0.8],
        [0, 1, 1],
      ],
      [
        [0, 1, 2],
        [3, 4, 5],
        [0, 1, 4, 3],
        [1, 2, 5, 4],
        [2, 0, 3, 5],
      ],
      "5 faces: thin layers\nover a surface mesh",
    ],
    [
      "Pyramid",
      [
        [-1, -0.8, -1],
        [1, -0.8, -1],
        [1, -0.8, 1],
        [-1, -0.8, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 2, 3],
        [0, 1, 4],
        [1, 2, 4],
        [2, 3, 4],
        [3, 0, 4],
      ],
      "5 faces: joins hexahedra\nto tetrahedra",
    ],
    [
      "Polyhedron",
      (() => {
        const h = (y, r, o) =>
          Array.from({ length: 6 }, (_, i) => [
            r * Math.cos((i * Math.PI) / 3 + o),
            y,
            r * Math.sin((i * Math.PI) / 3 + o),
          ]);
        return h(-0.95, 0.7, 0).concat(h(0, 1.15, 0), h(0.95, 0.7, 0));
      })(),
      [
        [0, 1, 2, 3, 4, 5],
        [12, 13, 14, 15, 16, 17],
        ...Array.from({ length: 6 }, (_, i) => [i, (i + 1) % 6, 6 + ((i + 1) % 6), 6 + i]),
        ...Array.from({ length: 6 }, (_, i) => [6 + i, 6 + ((i + 1) % 6), 12 + ((i + 1) % 6), 12 + i]),
      ],
      "many faces: many\nneighbors per cell",
    ],
  ];
  window.KuttaFigure.define("mesh", {
    ratio: 0.54,
    narrow: 1.0,
    model: "concept",
    still: 9,
    warm: 9,
    note: (p) =>
      p.show === "cells"
        ? "Typical three-dimensional cell shapes. Which one is best depends on the solver and on where the cell sits."
        : "These meshes are generated in your browser for illustration. They are far coarser than meshes used for real predictions, and they have not been run through a solver.",
    controls: (p) =>
      p.show === "cells"
        ? []
        : [
            {
              key: "type",
              label: "Mesh type",
              options: [
                ["structured", "Structured"],
                ["unstructured", "Unstructured"],
                ["hybrid", "Hybrid"],
              ],
              value: "hybrid",
            },
            {
              key: "fine",
              label: "Fineness",
              min: 0.7,
              max: 2,
              step: 0.1,
              value: 1.2,
              format: (v) => (v < 1 ? "coarse" : v < 1.5 ? "medium" : "fine"),
            },
          ],
    legend: (p) =>
      p.show === "cells"
        ? [
            [C.flow, "Cell edges"],
            [C.high, "Cell faces, where flow passes between neighbors", "area"],
          ]
        : [
            ...(p.type !== "unstructured" ? [[C.flow, "Four-sided cells"]] : []),
            ...(p.type !== "structured" ? [[C.aux, "Triangular cells"]] : []),
            [C.solid, "Airfoil", "area"],
          ],
    readouts: (p) => (p.show === "cells" ? [] : [["Cells in this picture", String(build(p).cells.length)]]),
    init: () => ({ t: 0 }),
    change(s) {
      s.t = Math.min(s.t, 20);
    },
    step(s, dt) {
      s.t += dt;
    },
    draw(g, s, p, v) {
      if (p.show === "cells") {
        const cols = v.narrow ? 2 : 5,
          rows = Math.ceil(5 / cols),
          cw = v.w / cols,
          ch = v.h / rows;
        SOLIDS.forEach(([name, pts, faces, text], i) => {
          const x0 = (i % cols) * cw + cw / 2,
            y0 = Math.floor(i / cols) * ch + ch * 0.4,
            S = Math.min(cw, ch) * (v.narrow ? 0.2 : 0.25),
            a = s.t * 0.6 + i,
            q = pts.map(([x, y, z]) => {
              const X = x * Math.cos(a) + z * Math.sin(a),
                Z = -x * Math.sin(a) + z * Math.cos(a),
                c = Math.cos(0.45),
                k = Math.sin(0.45);
              return [x0 + X * S, y0 - (y * c - Z * k) * S, y * k + Z * c];
            });
          faces
            .map((f) => ({ f, z: f.reduce((t, j) => t + q[j][2], 0) / f.length }))
            .sort((m, n) => m.z - n.z)
            .forEach(({ f, z }) =>
              D.path(
                g,
                f.map((j) => q[j]),
                {
                  close: true,
                  fill: D.rgba(C.high, z > 0 ? 0.13 : 0.05),
                  color: z > 0 ? C.flow : D.rgba(C.flow, 0.4),
                  width: z > 0 ? 2.2 : 1.3,
                },
              ),
            );
          D.text(g, name, x0, y0 + S * 1.6 + 18, { align: "center", weight: 600, plate: false });
          if (!v.narrow)
            D.text(g, text, x0, y0 + S * 1.6 + 44, {
              align: "center",
              size: v.narrow ? 11 : 12,
              color: C.muted,
              plate: false,
            });
        });
        return;
      }
      const k = build(p),
        S = v.w / 2.35,
        X = (x) => v.w * 0.5 + (x - 0.52) * S,
        Y = (y) => v.h * 0.52 - y * S,
        shown = Math.min(k.rings, 1 + s.t * 5);
      k.cells.forEach((c) => {
        if (c.k > shown) return;
        D.path(
          g,
          c.v.map((q) => [X(q[0]), Y(q[1])]),
          { close: true, color: c.q ? D.rgba(C.flow, 0.75) : D.rgba(C.aux, 0.75), width: 1 },
        );
      });
      D.path(
        g,
        SHAPE.map((q) => [X(q[0]), Y(q[1])]),
        { close: true, fill: C.body, color: C.solid, width: 2.4 },
      );
      D.text(
        g,
        {
          structured: "Rows and columns wrap around the shape",
          unstructured: "Triangles fill the space in any order",
          hybrid: "Thin layers at the surface, triangles beyond",
        }[p.type],
        v.w / 2,
        20,
        { align: "center", weight: 600, size: v.narrow ? 12 : 15 },
      );
    },
  });
})();
