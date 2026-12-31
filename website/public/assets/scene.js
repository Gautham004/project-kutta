/* Landing scene: a wing section with moving airflow trails, drawn on a canvas. Illustration only.
 * The trails come from website/scripts/demo_data/generate_scene.py. They are not CFD and carry no coefficients. */
(function () {
  var D = window.KUTTA_SCENE;
  var C = {
    up: [
      [255, 54, 149],
      [214, 70, 190],
      [160, 92, 236],
      [128, 100, 239],
      [96, 132, 242],
      [66, 172, 245],
      [56, 201, 245],
    ],
    lo: [
      [255, 199, 107],
      [255, 160, 112],
      [255, 110, 130],
      [255, 54, 149],
      [128, 100, 239],
    ],
  };
  var mix = function (A, t) {
    var k = Math.min(A.length - 1.001, Math.max(0, t * (A.length - 1))),
      i = Math.floor(k),
      u = k - i;
    return A[i]
      .map(function (v, j) {
        return Math.round(v + (A[i + 1][j] - v) * u);
      })
      .join(",");
  };
  var ease = function (t) {
    return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
  };
  function Scene(cv, opt) {
    var g = cv.getContext("2d"),
      box = cv.parentNode,
      S = D.s,
      NL = S[0].y.length,
      HN = NL / 2,
      NX = D.n,
      cur = 0,
      from = 0,
      tm = -9,
      t0 = performance.now(),
      held = 0,
      raf = 0,
      dead = false,
      vis = true,
      W = 0,
      H = 0,
      R = 1,
      lite = 0,
      slow = 0,
      last = 0;
    var mq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false },
      paused = !!opt.paused,
      HOLD = 7,
      MORPH = 1.6,
      SPAN = 0.95;
    var X = [];
    for (var i = 0; i < NX; i++) X.push(D.x0 + ((D.x1 - D.x0) * i) / (NX - 1));
    var planes = [];
    for (i = 0; i < 9; i++) planes.push(-1.45 + i * 0.335);
    var sec = S[0].sec.map(function (p) {
        return p.slice();
      }),
      ys = S[0].y.map(function (l) {
        return l.map(function (v) {
          return v / 1e4;
        });
      });
    function blend(u) {
      var a = S[from],
        b = S[cur],
        k = ease(u),
        i,
        j;
      for (i = 0; i < sec.length; i++) {
        sec[i][0] = a.sec[i][0] + (b.sec[i][0] - a.sec[i][0]) * k;
        sec[i][1] = a.sec[i][1] + (b.sec[i][1] - a.sec[i][1]) * k;
      }
      for (j = 0; j < NL; j++)
        for (i = 0; i < NX; i++) ys[j][i] = (a.y[j][i] + (b.y[j][i] - a.y[j][i]) * k) / 1e4;
    }
    var cam = { cy: 1, sy: 0, cp: 1, sp: 0, d: 4, f: 1, ox: 0, oy: 0, tx: 0.62, ty: 0.02 };
    function look(t) {
      var m = W < 760,
        yaw = -0.62 + 0.055 * Math.sin(t * 0.21),
        pit = 0.33 + 0.03 * Math.sin(t * 0.16 + 1);
      cam.cy = Math.cos(yaw);
      cam.sy = Math.sin(yaw);
      cam.cp = Math.cos(pit);
      cam.sp = Math.sin(pit);
      cam.d = 4.3;
      cam.f = m ? Math.min(1.35 * W, 620) : Math.min(1.08 * W, 1.95 * H);
      cam.ox = m ? W * 0.56 : W * (W < 1100 ? 0.8 : 0.85);
      cam.oy = m ? 92 : H * (W < 1100 ? 0.2 : 0.335);
    }
    function P(x, y, z) {
      var a = x - cam.tx,
        b = y - cam.ty,
        x1 = a * cam.cy + z * cam.sy,
        z1 = -a * cam.sy + z * cam.cy,
        y1 = b * cam.cp - z1 * cam.sp,
        z2 = b * cam.sp + z1 * cam.cp,
        k = cam.f / (cam.d - z2);
      return [cam.ox + x1 * k, cam.oy - y1 * k, k];
    }
    // beyond the solved window a trail relaxes to its last height
    function yAt(l, x) {
      var u = ((x - D.x0) / (D.x1 - D.x0)) * (NX - 1);
      if (u <= 0) return l[0];
      if (u >= NX - 1) return l[NX - 1];
      var k = Math.floor(u);
      return l[k] + (l[k + 1] - l[k]) * (u - k);
    }
    function run(j, z, a, b, n) {
      var l = ys[j],
        s = (b - a) / n,
        i,
        x,
        q;
      g.beginPath();
      for (i = 0; i <= n; i++) {
        x = a + s * i;
        q = P(x, yAt(l, x), z);
        if (i) g.lineTo(q[0], q[1]);
        else g.moveTo(q[0], q[1]);
      }
    }
    function trails(t, upper, front) {
      var off = upper ? 0 : HN;
      g.globalCompositeOperation = "lighter";
      g.lineCap = "round";
      for (var p = 0; p < planes.length; p++) {
        var z = planes[p],
          out = Math.abs(z) > SPAN;
        if (z > SPAN !== front) continue;
        if (lite > 1 && p % 2) continue;
        var dep = 0.42 + (0.58 * (z + 1.45)) / 2.7;
        for (var q = 0; q < HN; q++) {
          if (lite && q % 2 && q > 3) continue;
          var j = off + q,
            col = mix(upper ? C.up : C.lo, (q / (HN - 1)) * (upper ? 1 : 0.9)),
            al = dep * (q < 5 ? 1 : 0.75),
            kw = cam.f / 1500;
          run(j, z, -4.6, 4.3, 46);
          g.strokeStyle = "rgba(" + col + "," + (0.17 * al).toFixed(3) + ")";
          g.lineWidth = 1.1 * kw + 0.3;
          g.stroke();
          var h = Math.sin(j * 12.9898 + p * 78.233) * 43758.5453;
          h -= Math.floor(h);
          for (var c = 0; c < 2; c++) {
            // moving light: a short run drawn three times, brighter towards its head
            var v = 0.52 + 0.2 * h,
              L = 1.3 + 0.7 * h,
              x1 = -4.4 + ((t * v + h * 9 + c * 4.6) % 9.2),
              x0 = x1 - L;
            if (x1 < -4.6) continue;
            run(j, z, Math.max(-4.6, x0), x1, 16);
            g.strokeStyle = "rgba(" + col + "," + (0.2 * al).toFixed(3) + ")";
            g.lineWidth = 5.5 * kw;
            g.stroke();
            run(j, z, Math.max(-4.6, x1 - L * 0.7), x1, 12);
            g.strokeStyle = "rgba(" + col + "," + (0.55 * al).toFixed(3) + ")";
            g.lineWidth = 1.9 * kw;
            g.stroke();
            run(j, z, Math.max(-4.6, x1 - L * 0.28), x1, 6);
            g.strokeStyle = "rgba(255,240,250," + (0.5 * al).toFixed(3) + ")";
            g.lineWidth = 1.2 * kw;
            g.stroke();
          }
        }
      }
      g.globalCompositeOperation = "source-over";
    }
    function outline(z) {
      g.beginPath();
      for (var i = 0; i < sec.length; i++) {
        var q = P(sec[i][0], sec[i][1], z);
        if (i) g.lineTo(q[0], q[1]);
        else g.moveTo(q[0], q[1]);
      }
      g.closePath();
    }
    function wing(t, scan, lock) {
      var n = sec.length - 1,
        Q = [],
        i,
        a,
        b;
      for (i = 0; i < n; i++) {
        // one panel per edge, far ones first
        a = P(sec[i][0], sec[i][1], -SPAN);
        b = P(sec[i + 1][0], sec[i + 1][1], -SPAN);
        var c = P(sec[i + 1][0], sec[i + 1][1], SPAN),
          d = P(sec[i][0], sec[i][1], SPAN),
          dx = sec[i + 1][0] - sec[i][0],
          dy = sec[i + 1][1] - sec[i][1],
          len = Math.hypot(dx, dy) || 1,
          nx = -dy / len,
          ny = dx / len;
        var ar = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        Q.push([a, b, c, d, nx, ny, ar, (a[2] + b[2]) / 2, sec[i][0]]);
      }
      Q.sort(function (u, v) {
        return u[7] - v[7];
      });
      for (i = 0; i < Q.length; i++) {
        var q = Q[i];
        if (q[6] > 0) continue;
        var up = Math.max(0, q[5]),
          le = Math.max(0, -q[4]),
          base = 24 + 34 * up + 44 * le * le,
          x = q[8];
        var pk = 74 * Math.exp(-Math.pow((x - 0.12) / 0.13, 2)) * up,
          cy = 50 * Math.exp(-Math.pow((x - 0.62) / 0.3, 2)) * up,
          r = base + pk + cy * 0.12,
          gg = base + 2 + pk * 0.2 + cy * 0.8,
          bb = base + 9 + pk * 0.62 + cy;
        var G = g.createLinearGradient(q[0][0], q[0][1], q[3][0], q[3][1]),
          s = function (k) {
            return "rgb(" + Math.round(r * k) + "," + Math.round(gg * k) + "," + Math.round(bb * k) + ")";
          };
        G.addColorStop(0, s(0.5));
        G.addColorStop(0.7, s(0.95));
        G.addColorStop(1, s(1.3));
        g.beginPath();
        g.moveTo(q[0][0], q[0][1]);
        g.lineTo(q[1][0], q[1][1]);
        g.lineTo(q[2][0], q[2][1]);
        g.lineTo(q[3][0], q[3][1]);
        g.closePath();
        g.fillStyle = G;
        g.fill();
        g.strokeStyle = G;
        g.lineWidth = 0.8;
        g.stroke();
      }
      // stations along the span, upper side only
      var le = 0;
      for (i = 1; i < sec.length; i++) if (sec[i][0] < sec[le][0]) le = i;
      var top = function (z, st, w) {
        g.beginPath();
        for (var i = le; i < sec.length; i++) {
          var q = P(sec[i][0], sec[i][1] + 0.002, z);
          if (i > le) g.lineTo(q[0], q[1]);
          else g.moveTo(q[0], q[1]);
        }
        g.strokeStyle = st;
        g.lineWidth = w;
        g.stroke();
      };
      for (i = 1; i < 6; i++) top(-SPAN + (i * SPAN) / 3, "rgba(236,238,244,0.2)", 1);
      if (scan >= 0) {
        var zs = -SPAN + 2 * SPAN * scan;
        g.globalCompositeOperation = "lighter";
        top(zs, "rgba(56,201,245,0.25)", 7);
        top(zs, "rgba(56,201,245,0.95)", 1.8);
        g.globalCompositeOperation = "source-over";
      }
      outline(SPAN);
      g.fillStyle = "#14161D";
      g.fill();
      g.lineJoin = "round";
      if (lock > 0) {
        g.strokeStyle = "rgba(255,54,149," + (0.28 * lock).toFixed(3) + ")";
        g.lineWidth = 8;
        g.stroke();
      }
      g.strokeStyle = lock > 0.5 ? "#FF3695" : "#ECEEF4";
      g.lineWidth = 2.4;
      g.stroke();
      a = P(sec[le][0], sec[le][1], SPAN);
      b = P(sec[0][0], sec[0][1], SPAN);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.setLineDash([9, 4, 2, 4]);
      g.strokeStyle = "rgba(236,238,244,0.4)";
      g.lineWidth = 1;
      g.stroke();
      g.setLineDash([]);
    }
    function draw(now) {
      var t = (now - t0) / 1000,
        u = (t - tm) / MORPH,
        since = t - tm,
        still = mq.matches;
      look(still ? 0 : t);
      if (u < 1.1 || since < 0.1) blend(still ? 1 : u);
      g.setTransform(R, 0, 0, R, 0, 0);
      g.fillStyle = "#08090C";
      g.fillRect(0, 0, W, H);
      var tt = still ? 21 : t + 30,
        scan = still ? -1 : since > MORPH && since < MORPH + 2.2 ? ease((since - MORPH) / 2.2) : -1,
        lock = still ? 1 : ease((since - MORPH - 2.2) / 0.5) * (1 - ease((-0.3 - (HOLD - since)) / 0.3));
      trails(tt, false, false);
      wing(t, scan, lock);
      trails(tt, true, false);
      trails(tt, false, true);
      trails(tt, true, true);
      var m = W < 760,
        G; // keep the words readable
      if (m) {
        G = g.createLinearGradient(0, 120, 0, 250);
        G.addColorStop(0, "rgba(8,9,12,0)");
        G.addColorStop(1, "rgba(8,9,12,0.94)");
      } else {
        G = g.createLinearGradient(0, 0, W * 0.66, 0);
        G.addColorStop(0, "rgba(8,9,12,0.97)");
        G.addColorStop(0.5, "rgba(8,9,12,0.9)");
        G.addColorStop(0.76, "rgba(8,9,12,0.52)");
        G.addColorStop(1, "rgba(8,9,12,0)");
      }
      g.fillStyle = G;
      g.fillRect(0, 0, W, H);
      G = g.createLinearGradient(0, H * 0.72, 0, H);
      G.addColorStop(0, "rgba(8,9,12,0)");
      G.addColorStop(1, "rgba(8,9,12,1)");
      g.fillStyle = G;
      g.fillRect(0, H * 0.72, W, H * 0.28);
      var st = still || since > MORPH + 2.2 ? 2 : since > MORPH ? 1 : 0;
      if (st !== api.stage) {
        api.stage = st;
        opt.onStage && opt.onStage(st, cur);
      }
      return t;
    }
    function tick(now) {
      raf = 0;
      if (dead) return;
      if (!cv.isConnected) {
        api.stop();
        return;
      }
      var t = draw(now),
        gap = now - last;
      last = now;
      if (gap > 30 && gap < 400) {
        if (++slow > 14 && lite < 2) {
          lite++;
          slow = 0;
          if (lite === 2) {
            R = 1;
            size();
          }
        }
      } else slow = Math.max(0, slow - 1);
      if (!held && t - tm > HOLD) pick((cur + 1) % S.length, t);
      next();
    }
    function next() {
      if (!raf && vis && !paused && !mq.matches && !dead) raf = requestAnimationFrame(tick);
    }
    function pick(k, t) {
      from = cur;
      cur = k;
      tm = t == null ? (performance.now() - t0) / 1000 : t;
      api.stage = -1;
      opt.onPick && opt.onPick(k);
    }
    function size() {
      var b = box.getBoundingClientRect(),
        w = Math.round(box.clientWidth || b.width),
        h = Math.round(box.clientHeight || b.height);
      if (!w || !h) return;
      W = w;
      H = h;
      R = lite > 1 ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      cv.width = W * R;
      cv.height = H * R;
      draw(performance.now());
    }
    var api = {
      stage: -1,
      get cur() {
        return cur;
      },
      pick: function (k) {
        held = 1;
        pick(k);
        if (paused || mq.matches) {
          from = k;
          blend(1);
          tm = -9;
          draw(performance.now());
        }
      },
      pause: function (p) {
        paused = p;
        if (!p) held = 0;
        next();
      },
      stop: function () {
        dead = true;
        cancelAnimationFrame(raf);
        ro && ro.disconnect();
        io && io.disconnect();
        try {
          mq.removeEventListener("change", onM);
        } catch (e) {}
      },
    };
    var onM = function () {
      draw(performance.now());
      next();
    };
    try {
      mq.addEventListener("change", onM);
    } catch (e) {}
    var ro = window.ResizeObserver ? new ResizeObserver(size) : null,
      io = window.IntersectionObserver
        ? new IntersectionObserver(function (e) {
            vis = e[e.length - 1].isIntersecting;
            next();
          })
        : null;
    ro && ro.observe(box);
    io && io.observe(cv);
    size();
    next();
    return api;
  }
  window.KuttaScene = {
    list: D.s.map(function (s) {
      return { id: s.id, name: s.name };
    }),
    start: function (cv, opt) {
      try {
        return cv.getContext && cv.getContext("2d") ? Scene(cv, opt || {}) : null;
      } catch (e) {
        return null;
      }
    },
  };
})();
