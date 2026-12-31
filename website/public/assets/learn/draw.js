/* Drawing helpers shared by the Learn figures. Colors have one meaning across all figures. */
(function () {
  "use strict";
  const COLOR = {
    flow: "#38C9F5", // moving air
    solid: "#ECEEF4", // outline of a solid object
    body: "#262A35", // fill of a solid object
    high: "#FF9F45", // compression, high pressure, important disturbance
    low: "#5BD68C", // expansion or a highlighted positive change
    force: "#FF6FB4", // force on an object
    aux: "#A08BFF", // second quantity, named in the legend
    text: "#ECEEF4",
    muted: "#A3A8B8",
    line: "#3A3D4A",
    grid: "#20222B",
    back: "#0C0D12",
  };
  const FONT = '"Geist", "Helvetica Neue", Arial, sans-serif',
    MONO = '"Geist Mono", ui-monospace, monospace';
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Repeatable random numbers, so every visit and every still picture shows the same motion.
  function random(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function path(g, points, o = {}) {
    if (points.length < 2) return;
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    if (o.close) g.closePath();
    if (o.fill) {
      g.fillStyle = o.fill;
      g.fill();
    }
    if (o.color) {
      g.strokeStyle = o.color;
      g.lineWidth = o.width || 1.5;
      g.setLineDash(o.dash || []);
      g.lineJoin = "round";
      g.lineCap = o.cap || "round";
      g.stroke();
      g.setLineDash([]);
    }
  }
  const line = (g, x1, y1, x2, y2, color, width, dash) =>
    path(
      g,
      [
        [x1, y1],
        [x2, y2],
      ],
      { color, width, dash },
    );
  function dot(g, x, y, r, fill, stroke, width) {
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, 2 * Math.PI);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = width || 1.5;
      g.stroke();
    }
  }
  function arrow(g, x1, y1, x2, y2, color, width = 2, head = 9) {
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L < 1.5) return;
    const h = Math.min(head, L * 0.7),
      ux = (x2 - x1) / L,
      uy = (y2 - y1) / L,
      bx = x2 - ux * h,
      by = y2 - uy * h;
    line(g, x1, y1, bx + ux, by + uy, color, width);
    path(
      g,
      [
        [x2, y2],
        [bx - uy * h * 0.48, by + ux * h * 0.48],
        [bx + uy * h * 0.48, by - ux * h * 0.48],
      ],
      { close: true, fill: color },
    );
  }
  // Labels sit on a dark plate so they stay readable over moving particles.
  function halves(s) {
    const m = s.length / 2;
    let at = -1;
    for (let i = 0; i < s.length; i++)
      if (s[i] === " " && (at < 0 || Math.abs(i - m) < Math.abs(at - m))) at = i;
    return at < 0 ? [s] : [s.slice(0, at), s.slice(at + 1)];
  }
  function text(g, string, x, y, o = {}) {
    const size = o.size || 13;
    g.font = `${o.weight || 400} ${size}px ${o.mono ? MONO : FONT}`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    let lines = String(string).split("\n");
    if (o.view && lines.length === 1 && g.measureText(lines[0]).width > o.view.w - 16)
      lines = halves(lines[0]);
    const w = Math.max(...lines.map((s) => g.measureText(s).width)),
      H = size * 1.35,
      h = H * lines.length;
    let left = o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x;
    if (o.view) left = clamp(left, 6, Math.max(6, o.view.w - w - 6));
    if (o.plate !== false) {
      g.fillStyle = o.plate || "rgba(12,13,18,.82)";
      g.beginPath();
      g.roundRect
        ? g.roundRect(left - 5, y - h / 2 - 2, w + 10, h + 3, 4)
        : g.rect(left - 5, y - h / 2 - 2, w + 10, h + 3);
      g.fill();
    }
    g.fillStyle = o.color || COLOR.text;
    lines.forEach((s, i) =>
      g.fillText(
        s,
        left + (o.align === "center" ? (w - g.measureText(s).width) / 2 : 0),
        y - h / 2 + H * (i + 0.5),
      ),
    );
    return w;
  }
  function wall(g, x1, y, x2, below = true) {
    line(g, x1, y, x2, y, COLOR.solid, 2);
    g.strokeStyle = COLOR.line;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = x1; x < x2; x += 12) {
      g.moveTo(x + 8, y + (below ? 1 : -1));
      g.lineTo(x, y + (below ? 9 : -9));
    }
    g.stroke();
  }
  // Tapered streak through a list of points, brightest at the end.
  function streak(g, points, color, alpha = 1, width = 2) {
    const n = points.length - 1;
    g.lineCap = "round";
    for (let i = 0; i < n; i++) {
      g.strokeStyle = rgba(color, alpha * ((i + 1) / n) ** 1.3);
      g.lineWidth = width * (0.45 + (0.55 * (i + 1)) / n);
      g.beginPath();
      g.moveTo(points[i][0], points[i][1]);
      g.lineTo(points[i + 1][0], points[i + 1][1]);
      g.stroke();
    }
  }
  // Small line plot. curves: [{points, color, dash, label}], mark: [x, y]
  function plot(g, box, o) {
    const [x0, x1] = o.x,
      [y0, y1] = o.y,
      X = (v) => box.x + ((v - x0) / (x1 - x0)) * box.w,
      Y = (v) => box.y + box.h - ((v - y0) / (y1 - y0)) * box.h;
    line(g, box.x, box.y, box.x, box.y + box.h, COLOR.muted, 1);
    line(g, box.x, box.y + box.h, box.x + box.w, box.y + box.h, COLOR.muted, 1);
    (o.xTicks || []).forEach((v) => {
      line(g, X(v), box.y + box.h, X(v), box.y + box.h + 4, COLOR.muted, 1);
      text(g, v, X(v), box.y + box.h + 13, {
        size: 11,
        align: "center",
        mono: true,
        color: COLOR.muted,
        plate: false,
      });
    });
    (o.yTicks || []).forEach((v) => {
      line(g, box.x - 4, Y(v), box.x, Y(v), COLOR.muted, 1);
      text(g, v, box.x - 7, Y(v), { size: 11, align: "right", mono: true, color: COLOR.muted, plate: false });
    });
    g.save();
    g.beginPath();
    g.rect(box.x, box.y - 4, box.w + 4, box.h + 6);
    g.clip();
    o.curves.forEach((c) =>
      path(
        g,
        c.points.filter((p) => p[1] != null).map((p) => [X(p[0]), Y(p[1])]),
        { color: c.color, width: c.width || 2, dash: c.dash },
      ),
    );
    g.restore();
    if (o.mark) {
      line(g, X(o.mark[0]), Y(o.mark[1]), X(o.mark[0]), box.y + box.h, COLOR.muted, 1, [3, 3]);
      dot(g, X(o.mark[0]), Y(o.mark[1]), 5, COLOR.force, COLOR.solid, 1.5);
    }
    if (o.xLabel)
      text(g, o.xLabel, box.x + box.w / 2, box.y + box.h + (o.xTicks ? 30 : 14), {
        size: 12,
        align: "center",
        color: COLOR.muted,
        plate: false,
      });
    if (o.yLabel) text(g, o.yLabel, box.x, box.y - 13, { size: 12, color: COLOR.muted, plate: false });
    return { X, Y };
  }
  // NACA four-digit style outline, chord from 0 to 1, y up. Starts at the trailing edge and runs over the top.
  function foil(thickness = 0.12, camber = 0.02, position = 0.4, n = 40) {
    const up = [],
      low = [];
    for (let i = 0; i <= n; i++) {
      const x = 0.5 * (1 - Math.cos((Math.PI * i) / n)),
        t =
          5 *
          thickness *
          (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
      const c = !camber
        ? 0
        : x < position
          ? (camber / position ** 2) * (2 * position * x - x * x)
          : (camber / (1 - position) ** 2) * (1 - 2 * position + 2 * position * x - x * x);
      up.push([x, c + t]);
      low.push([x, c - t]);
    }
    return { up, low, outline: up.slice().reverse().concat(low.slice(1)) };
  }
  // Height of a list of points at x, by straight lines between points.
  function heightAt(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++)
      if (x <= points[i][0])
        return lerp(
          points[i - 1][1],
          points[i][1],
          (x - points[i - 1][0]) / (points[i][0] - points[i - 1][0] || 1),
        );
    return points[points.length - 1][1];
  }

  /* Smooth swirling motion for illustrations: a sum of drifting waves in a stream function, so neighboring points move
   * together and no fluid appears or disappears. It is not a simulation. */
  function swirls(seed, count, smallest, largest, drift = 1) {
    const r = random(seed),
      waves = Array.from({ length: count }, (_, i) => {
        const size = largest * Math.pow(smallest / largest, i / Math.max(1, count - 1)),
          a = r() * 2 * Math.PI,
          k = (2 * Math.PI) / size;
        return {
          x: k * Math.cos(a),
          y: k * Math.sin(a),
          k,
          w: (0.5 + r()) * k * drift * 0.22,
          p: r() * 2 * Math.PI,
          a: Math.pow(size / largest, 0.35) / Math.sqrt(count),
        };
      });
    return (x, y, t, from = 0, to = count) => {
      let u = 0,
        v = 0;
      for (let i = from; i < to; i++) {
        const q = waves[i],
          c = Math.cos(q.x * x + q.y * y - q.w * t + q.p) * q.a * 1.4;
        u += (c * q.y) / q.k;
        v -= (c * q.x) / q.k;
      }
      return [u, v];
    };
  }

  /* Illustrated flow past a shape. Streamlines are pushed aside by the shape's half heights above and below a center line,
   * fading with distance, and speed follows from keeping the flow between streamlines constant. Not a flow solution. */
  function around({ middle = () => 0, top, bottom, reach = 1, from = -4, to = 9 }) {
    // Close streamlines follow the shape exactly. Distant ones follow smoothed copies of it.
    const N = 420,
      step = (to - from) / N,
      levels = 6,
      widest = reach * 1.1;
    const table = (f) => {
      const raw = Array.from({ length: N + 1 }, (_, i) => f(from + i * step)),
        list = [raw];
      for (let k = 1; k < levels; k++) {
        const half = Math.max(1, Math.round((widest * (k / (levels - 1)) ** 1.5) / step / 1.7));
        let a = raw;
        for (let pass = 0; pass < 3; pass++) {
          const sum = [0],
            out = new Array(N + 1);
          for (let i = 0; i <= N; i++) sum.push(sum[i] + a[i]);
          for (let i = 0; i <= N; i++) {
            const l = Math.max(0, i - half),
              r = Math.min(N, i + half);
            out[i] = (sum[r + 1] - sum[l]) / (r - l + 1);
          }
          a = out;
        }
        list.push(a);
      }
      return list;
    };
    const M = table(middle),
      T = table(top),
      B = table(bottom);
    const read = (tables, x, s) => {
      const p = clamp((x - from) / step, 0, N - 1e-6),
        i = Math.floor(p),
        f = p - i,
        q = Math.min(1, Math.abs(s) / (reach * 1.8)) ** (1 / 1.5) * (levels - 1),
        k = Math.min(levels - 2, Math.floor(q)),
        m = q - k,
        a = tables[k],
        b = tables[k + 1];
      return (a[i] + (a[i + 1] - a[i]) * f) * (1 - m) + (b[i] + (b[i + 1] - b[i]) * f) * m;
    };
    const y = (x, s) =>
      read(M, x, s) + s + (s >= 0 ? read(T, x, s) : -read(B, x, s)) * Math.exp(-Math.abs(s) / reach);
    const speed = (x, s) =>
      1 / clamp(1 - (read(s >= 0 ? T : B, x, s) / reach) * Math.exp(-Math.abs(s) / reach), 0.35, 1.6);
    const advance = (x, s, d) => {
      const e = 0.01,
        m = (y(x + e, s) - y(x - e, s)) / (2 * e);
      return x + (d * speed(x, s)) / Math.sqrt(1 + m * m);
    };
    return { y, speed, advance };
  }
  // Keeps the last result of a function of the settings, so shapes are rebuilt only when a control moves.
  function remember(f) {
    let key = null,
      value;
    return (p) => {
      const k = JSON.stringify(p);
      if (k !== key) {
        key = k;
        value = f(p);
      }
      return value;
    };
  }

  /* Short-lived tracer particles on an illustrated flow. Each keeps its streamline s and only moves along it. */
  function tracers(count, seed, box) {
    const r = random(seed),
      list = Array.from({ length: count }, () => ({
        x: lerp(box.x0, box.x1, r()),
        s: lerp(box.s0, box.s1, r()),
        age: r() * 6,
        life: 4 + 5 * r(),
      }));
    return {
      list,
      step(flow, dt, rate) {
        list.forEach((q) => {
          q.x = flow.advance(q.x, q.s, rate * dt);
          q.age += dt;
          if (q.x > box.x1 || q.age > q.life) {
            const wrapped = q.x > box.x1;
            q.x = wrapped ? box.x0 : lerp(box.x0, box.x1, r());
            q.s = lerp(box.s0, box.s1, r());
            q.age = 0;
            q.life = 4 + 5 * r();
          }
        });
      },
      draw(g, flow, X, Y, color, length = 0.2, alpha = 0.95, width = 2) {
        list.forEach((q) => {
          const fade = Math.min(1, q.age * 3, (q.life - q.age) * 2),
            pts = [];
          if (fade <= 0) return;
          let x = q.x;
          for (let i = 0; i < 6; i++) {
            pts.unshift([X(x), Y(flow.y(x, q.s))]);
            x -= flow.advance(x, q.s, length / 5) - x;
          }
          streak(g, pts, color, alpha * fade, width);
        });
      },
    };
  }
  window.KuttaDraw = {
    tracers,
    COLOR,
    FONT,
    MONO,
    rgba,
    clamp,
    lerp,
    smooth,
    random,
    path,
    line,
    dot,
    arrow,
    text,
    wall,
    streak,
    plot,
    foil,
    heightAt,
    swirls,
    around,
    remember,
  };
})();
