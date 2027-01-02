/* Interactive line, polar and scatter charts, drawn as SVG from a specification. Presentation only. */
(function () {
  "use strict";
  const template = window.KuttaView
    .template(`<figure data-plot="{{ title }}" style="margin: 0; position: relative; font-family: inherit; color: #ECEEF4; background: #15161C">
<figcaption style="display: flex; flex-wrap: wrap; gap: 2px 14px; justify-content: space-between; align-items: baseline; padding-bottom: 6px"><span style="font-size: 16px; font-weight: 600">{{ title }}</span><template data-if="learn"><button data-on-click="learn" style="font: inherit; font-size: 14px; color: #ECEEF4; background: none; border: 0; border-bottom: 1.5px dotted #38C9F5; padding: 2px 0; cursor: pointer">How to read this</button></template></figcaption>
<div style="position: relative">
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 330" role="img" aria-label="{{ aria }}" data-on-pointermove="move" data-on-pointerdown="move" data-on-pointerleave="leave" data-on-click="pick" style="display: block; width: 100%; height: auto; touch-action: pan-y; cursor: {{ cur }}">
<template data-for="b in bands"><path d="{{ b.d }}" fill="{{ b.fill }}"></path><text x="{{ b.x }}" y="277" text-anchor="middle" font-size="12" fill="#A3A8B8">{{ b.l }}</text></template>
<template data-for="t in yt"><path d="{{ t.d }}" stroke="{{ t.c }}" stroke-width="1" fill="none"></path><text x="64" y="{{ t.y }}" text-anchor="end" font-size="13" font-family="'Geist Mono', monospace" fill="#A3A8B8">{{ t.l }}</text></template>
<template data-for="t in xt"><path d="{{ t.d }}" stroke="{{ t.c }}" stroke-width="1" fill="none"></path><text x="{{ t.x }}" y="299" text-anchor="middle" font-size="13" font-family="'Geist Mono', monospace" fill="#A3A8B8">{{ t.l }}</text></template>
<path d="{{ frame }}" stroke="#ECEEF4" stroke-width="1" fill="none"></path>
<text x="{{ mid }}" y="323" text-anchor="middle" font-size="14" fill="#ECEEF4">{{ xl }}</text>
<text transform="translate(13 147) rotate(-90)" text-anchor="middle" font-size="14" fill="#ECEEF4">{{ yl }}</text>
<path d="{{ front }}" fill="none" stroke="#A08BFF" stroke-width="1.6" stroke-dasharray="6 4"></path>
<template data-for="s in lines"><path d="{{ s.d }}" fill="none" stroke="{{ s.color }}" stroke-width="{{ s.w }}" stroke-dasharray="{{ s.dash }}" stroke-linejoin="round"></path><path d="{{ s.tail }}" fill="none" stroke="{{ s.color }}" stroke-width="1.4" stroke-dasharray="1.5 4"></path></template>
<template data-for="e in ends"><text x="{{ e.x }}" y="{{ e.y }}" font-size="12.5" fill="#ECEEF4">{{ e.l }}</text></template>
<template data-for="p in dots"><path d="{{ p.d }}" fill="{{ p.fill }}" stroke="{{ p.stroke }}" stroke-width="{{ p.sw }}"></path></template>
<template data-for="p in marks"><circle cx="{{ p.x }}" cy="{{ p.y }}" r="5" fill="#FF3695" stroke="#ECEEF4" stroke-width="1.2"></circle><text x="{{ p.lx }}" y="{{ p.ly }}" text-anchor="{{ p.an }}" font-size="13" fill="#ECEEF4" stroke="#15161C" stroke-width="4" paint-order="stroke">{{ p.label }}</text></template>
<path d="{{ cross }}" stroke="#ECEEF4" stroke-width="0.8" stroke-dasharray="3 3" fill="none"></path>
<template data-for="p in hits"><circle cx="{{ p.x }}" cy="{{ p.y }}" r="4.5" fill="#15161C" stroke="{{ p.c }}" stroke-width="2"></circle></template>
</svg>
<template data-if="tip"><div style="position: absolute; top: 4%; left: {{ tipL }}; right: {{ tipR }}; pointer-events: none; background: #ECEEF4; color: #08090C; padding: 8px 12px; font-size: 13px; line-height: 1.5; font-family: 'Geist Mono', monospace; white-space: nowrap; border-radius: 3px; z-index: 2"><div style="font-weight: 500">{{ tipHead }}</div><template data-for="r in tipRows"><div>{{ r.t }}</div></template></div></template>
</div>
<template data-if="legend"><div style="display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 6px 0 0 14%; font-size: 14px"><template data-for="s in lines"><span style="display: inline-flex; align-items: center; gap: 7px"><svg width="26" height="8" aria-hidden="true"><path d="M0 4H26" stroke="{{ s.color }}" stroke-width="{{ s.w }}" stroke-dasharray="{{ s.dash }}"></path></svg>{{ s.name }}</span></template><template data-if="hasTail"><span style="display: inline-flex; align-items: center; gap: 7px"><svg width="26" height="8" aria-hidden="true"><path d="M0 4H26" stroke="#A3A8B8" stroke-width="1.4" stroke-dasharray="1.5 4"></path></svg>{{ tailName }}</span></template></div></template>
</figure>`);
  function ticks(a, b, n) {
    const raw = (b - a) / n,
      m = Math.pow(10, Math.floor(Math.log10(raw))),
      s = [1, 2, 2.5, 5, 10].map((k) => k * m).filter((k) => k >= raw * 0.999)[0],
      o = [];
    for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s)
      o.push(Math.abs(v) < s * 1e-6 ? 0 : v);
    const d = Math.max(0, -Math.floor(Math.log10(s) + 1e-9) + (/^2\.5/.test((s / m).toString()) ? 1 : 0));
    return o.map((v) => ({ v: v, l: v.toFixed(Math.min(d, 5)).replace("-", "−") }));
  }
  function values(chart) {
    const q = chart.spec,
      none = "M0 0",
      off = {
        title: "",
        aria: "",
        yt: [],
        xt: [],
        lines: [],
        dots: [],
        marks: [],
        hits: [],
        bands: [],
        ends: [],
        cross: none,
        front: none,
        frame: none,
        mid: 0,
        tip: false,
        legend: false,
        xl: "",
        yl: "",
        tipRows: [],
        tipHead: "",
        learn: null,
        cur: "crosshair",
        hasTail: false,
        tailName: "",
      };
    if (!q) return off;
    const S = q.series || [],
      D = q.dots || [],
      all = S.reduce((a, s) => a.concat(s.pts), [])
        .concat(D.map((d) => [d.x, d.y]))
        .filter((p) => p[0] != null && p[1] != null);
    if (!all.length) return Object.assign(off, { title: q.title });
    const mn = (i) =>
        Math.min.apply(
          null,
          all.map((p) => p[i]),
        ),
      mx = (i) =>
        Math.max.apply(
          null,
          all.map((p) => p[i]),
        );
    let x0 = q.x0 ?? mn(0),
      x1 = q.x1 ?? mx(0),
      y0 = q.y0 ?? mn(1),
      y1 = q.y1 ?? mx(1);
    if (x1 - x0 < 1e-9) {
      x0 -= 1;
      x1 += 1;
    }
    if (y1 - y0 < 1e-9) {
      y0 -= 1;
      y1 += 1;
    }
    if (q.y0 == null) y0 -= (y1 - y0) * 0.06;
    if (q.y1 == null) y1 += (y1 - y0) * 0.08;
    if (q.x0 == null && D.length) x0 -= (x1 - x0) * 0.05;
    if (q.x1 == null && D.length) x1 += (x1 - x0) * 0.05;
    const R = 500 - (q.mr || 0),
      Wd = R - 72,
      flip = q.flipY,
      X = (v) => 72 + ((v - x0) / (x1 - x0)) * Wd,
      Y = (v) => (flip ? 12 + ((v - y0) / (y1 - y0)) * 270 : 282 - ((v - y0) / (y1 - y0)) * 270),
      f = (n) => n.toFixed(1);
    const inb = (p) =>
      p[0] != null &&
      p[1] != null &&
      p[0] >= x0 - 1e-9 &&
      p[0] <= x1 + 1e-9 &&
      p[1] >= y0 - 1e-9 &&
      p[1] <= y1 + 1e-9;
    const line = (pts) => {
      let d = "",
        pen = false,
        prev = null;
      const at = (c, p) => c + f(X(p[0])) + " " + f(Y(p[1]));
      pts.forEach((p) => {
        if (p[0] == null || p[1] == null) {
          pen = false;
          prev = null;
          return;
        }
        const ok = inb(p);
        if (ok) {
          if (prev && !pen) {
            d += at("M", clip(prev, p, x0, x1, y0, y1));
            pen = true;
          }
          d += at(pen ? "L" : "M", p);
          pen = true;
        } else {
          if (pen) d += at("L", clip(p, prev, x0, x1, y0, y1));
          pen = false;
        }
        prev = p;
      });
      return d || none;
    };
    const shape = (x, y, r, k) =>
      k === "sq"
        ? "M" + f(x - r) + " " + f(y - r) + "h" + 2 * r + "v" + 2 * r + "h-" + 2 * r + "Z"
        : k === "di"
          ? "M" +
            f(x) +
            " " +
            f(y - r * 1.3) +
            "l" +
            r * 1.3 +
            " " +
            r * 1.3 +
            "l-" +
            r * 1.3 +
            " " +
            r * 1.3 +
            "l-" +
            r * 1.3 +
            " -" +
            r * 1.3 +
            "Z"
          : "M" +
            f(x - r) +
            " " +
            f(y) +
            "a" +
            r +
            " " +
            r +
            " 0 1 0 " +
            2 * r +
            " 0a" +
            r +
            " " +
            r +
            " 0 1 0 -" +
            2 * r +
            " 0Z";
    const V = Object.assign(off, {
      title: q.title,
      aria: q.title + ". " + (S.length ? S.map((s) => s.name).join(", ") : D.length + " sections"),
      xl: q.xl,
      yl: q.yl,
      legend: S.length > 0 && q.legend !== false,
      learn: q.learn || null,
      mid: (72 + R) / 2,
      frame: "M72 12V282H" + R,
      cur: q.onPick ? "pointer" : "crosshair",
      yt: ticks(y0, y1, q.yn || 5).map((t) => ({
        l: t.l,
        y: f(Y(t.v) + 4),
        d: "M72 " + f(Y(t.v)) + "H" + R,
        c: t.v === 0 ? "#62677A" : "#20222B",
      })),
      xt: ticks(x0, x1, q.xn || 6).map((t) => ({
        l: t.l,
        x: f(X(t.v)),
        d: "M" + f(X(t.v)) + " 12V282",
        c: t.v === 0 ? "#62677A" : "#20222B",
      })),
      lines: S.map((s) => ({
        name: s.name,
        color: s.color,
        dash: s.dash || "",
        w: s.w || 2,
        d: line(s.cut != null ? s.pts.slice(0, s.cut + 1) : s.pts),
        tail: s.cut != null ? line(s.pts.slice(s.cut)) : none,
      })),
    });
    V.hasTail = S.some((s) => s.cut != null);
    V.tailName = q.tail || "Post-stall estimate";
    V.bands = (q.bands || [])
      .map((b) => {
        const a = Math.max(x0, b.x0),
          c = Math.min(x1, b.x1);
        return c > a
          ? {
              d: "M" + f(X(a)) + " 12H" + f(X(c)) + "V282H" + f(X(a)) + "Z",
              fill: b.fill,
              l: X(c) - X(a) > 60 ? b.l : "",
              x: f((X(a) + X(c)) / 2),
            }
          : null;
      })
      .filter(Boolean);
    V.front = q.front && q.front.length > 1 ? line(q.front) : none;
    V.dots = D.filter((d) => inb([d.x, d.y])).map((d) => ({
      d: shape(X(d.x), Y(d.y), d.r || 5, d.shape),
      fill: d.fill || "#38C9F5",
      stroke: d.stroke || "#ECEEF4",
      sw: d.sw || 1.2,
    }));
    if (q.markers)
      S.forEach((s) =>
        s.pts
          .filter(inb)
          .forEach((p) =>
            V.dots.push({ d: shape(X(p[0]), Y(p[1]), 2.4), fill: s.color, stroke: s.color, sw: 1 }),
          ),
      );
    if (q.ends) {
      let used = [];
      V.ends = S.map((s) => {
        const p = s.pts.filter(inb).slice(-1)[0];
        return p ? { y: Y(p[1]) + 4, x: X(p[0]) + 7, l: s.short || s.name } : null;
      })
        .filter(Boolean)
        .sort((a, b) => a.y - b.y)
        .map((e) => {
          while (used.some((u) => Math.abs(u - e.y) < 13)) e.y += 2;
          used.push(e.y);
          return { x: f(e.x), y: f(e.y), l: e.l };
        });
    }
    V.marks = (q.marks || [])
      .filter((m) => inb([m.x, m.y]))
      .map((m) => {
        const r = X(m.x) > 350;
        return {
          x: f(X(m.x)),
          y: f(Y(m.y)),
          lx: f(X(m.x) + (r ? -9 : 9)),
          ly: f(Math.max(24, Y(m.y) + (m.dy || -9))),
          an: r ? "end" : "start",
          label: m.label,
        };
      });
    const h = chart.h,
      xd = q.xd ?? 1,
      yd = q.yd ?? 3,
      n = (v) => v.toFixed(yd).replace("-", "−");
    chart.near = null;
    if (h) {
      let cx = h.x,
        cy = h.y;
      if (D.length || q.xy) {
        let best = null,
          bd = 1e9;
        const P = D.length
          ? D.filter((d) => inb([d.x, d.y])).map((d) => ({
              x: d.x,
              y: d.y,
              n: d.name,
              id: d.id,
              c: "#ECEEF4",
              note: d.note,
            }))
          : S.reduce(
              (a, s) =>
                a.concat(
                  s.pts.filter(inb).map((p, i) => ({ x: p[0], y: p[1], a: p[2], n: s.name, c: s.color })),
                ),
              [],
            );
        P.forEach((p) => {
          const d = Math.hypot(X(p.x) - cx, Y(p.y) - cy);
          if (d < bd) {
            bd = d;
            best = p;
          }
        });
        if (best && bd < 60) {
          chart.near = best;
          cx = X(best.x);
          cy = Y(best.y);
          V.hits = [{ x: f(cx), y: f(cy), c: best.c }];
          V.tipHead = best.n + (best.a != null ? "  α " + best.a.toFixed(1).replace("-", "−") + "°" : "");
          V.tipRows = [
            { t: q.xs + " " + best.x.toFixed(xd).replace("-", "−") },
            { t: q.ys + " " + n(best.y) },
          ].concat(best.note ? [{ t: best.note }] : []);
          V.tip = true;
          V.cross = "M" + f(cx) + " 12V282M72 " + f(cy) + "H" + R;
        }
      } else {
        const xv = x0 + ((cx - 72) / Wd) * (x1 - x0),
          rows = [];
        S.forEach((s) => {
          for (let i = 0; i < s.pts.length - 1; i++) {
            const a = s.pts[i],
              b = s.pts[i + 1];
            if (a[1] == null || b[1] == null) continue;
            const lo = Math.min(a[0], b[0]),
              hi = Math.max(a[0], b[0]);
            if (xv >= lo && xv <= hi && hi > lo) {
              let y = a[1] + ((b[1] - a[1]) * (xv - a[0])) / (b[0] - a[0]);
              if (q.step) y = Math.abs(xv - a[0]) < Math.abs(xv - b[0]) ? a[1] : b[1];
              if (y >= y0 && y <= y1) V.hits.push({ x: f(cx), y: f(Y(y)), c: s.color });
              rows.push({
                y,
                t:
                  (S.length > 1 ? s.name + "  " : q.ys + " ") +
                  n(y) +
                  (s.cut != null && i >= s.cut ? "  " + (q.tail ? "not searched" : "post-stall") : ""),
              });
              break;
            }
          }
        });
        if (q.step) rows.sort((a, b) => a.y - b.y);
        if (rows.length) {
          V.tip = true;
          V.tipHead = q.xs + " " + xv.toFixed(xd).replace("-", "−") + (S.length > 1 ? "   " + q.ys : "");
          V.tipRows = rows;
          V.cross = "M" + f(cx) + " 12V282";
        }
      }
      const half = cx > (72 + R) / 2;
      V.tipL = half ? "auto" : (cx + 12) / 5.2 + "%";
      V.tipR = half ? (532 - cx) / 5.2 + "%" : "auto";
    }
    V.move = (e) => {
      const r = e.currentTarget.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * 520,
        y = ((e.clientY - r.top) / r.height) * 330;
      chart.h = x >= 66 && x <= R + 6 && y <= 292 ? { x: Math.min(R, Math.max(72, x)), y: y } : null;
      draw(chart);
    };
    V.leave = () => {
      chart.h = null;
      draw(chart);
    };
    V.pick = () => {
      if (q.onPick && chart.near && chart.near.id) q.onPick(chart.near.id);
    };
    return V;
  }

  function clip(o, p, x0, x1, y0, y1) {
    let t = 0;
    const g = (a, b, l) => {
      const k = (l - a) / (b - a);
      if (k > t && k <= 1) t = k;
    };
    if (o[0] < x0) g(o[0], p[0], x0);
    if (o[0] > x1) g(o[0], p[0], x1);
    if (o[1] < y0) g(o[1], p[1], y0);
    if (o[1] > y1) g(o[1], p[1], y1);
    return [o[0] + (p[0] - o[0]) * t, o[1] + (p[1] - o[1]) * t];
  }
  function draw(chart) {
    window.KuttaView.render(chart.host, template, values(chart));
  }
  window.KuttaChart = {
    draw(host, spec) {
      const chart = host.kuttaChart || (host.kuttaChart = { host, h: null, near: null });
      if (chart.spec === spec) return;
      if (!chart.spec || !spec || chart.spec.title !== spec.title) chart.h = null;
      chart.spec = spec;
      draw(chart);
    },
  };
})();
