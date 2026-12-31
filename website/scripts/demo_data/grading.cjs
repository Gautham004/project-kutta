"use strict";
/* Offline demonstration grading. Not part of the website and not the Kutta ranking engine.
 *
 * This is the deterministic grading code of the original interface design (missions, constraints, weighted objectives,
 * sensitivity, Pareto). generate.py runs it once to freeze two example studies. The published pages only display the
 * stored result. When the desktop engine's ranking phase is verified, replace this module with that engine's output.
 *
 * Usage: node grading.cjs plan sections.json            -> solver conditions that the studies need
 *        node grading.cjs build sections.json polars.json -> frozen studies
 * It never computes a coefficient: polars come from the Python engine at the exact conditions listed by "plan".
 */
const fs = require("fs");
const A = {};
const N = 61,
    NA = 29,
    X = Array.from({ length: N }, (_, i) => 0.5 * (1 - Math.cos((Math.PI * i) / (N - 1)))),
    AL = Array.from({ length: NA }, (_, i) => i - 8);
// Limits of the engine's NeuralFoil adapter.
const LIMITS = { reMin: 1e5, reMax: 1e8, machMax: 0.3 };
const TRANS = [
    { k: "free9", n: "Free transition, Ncrit 9", s: "Free, N9", nc: 9, xu: 1, xl: 1 },
    { k: "free5", n: "Free transition, Ncrit 5", s: "Free, N5", nc: 5, xu: 1, xl: 1 },
    { k: "free12", n: "Free transition, Ncrit 12", s: "Free, N12", nc: 12, xu: 1, xl: 1 },
    { k: "fix5", n: "Fixed at 5% chord, both surfaces", s: "Fixed 5%", nc: 9, xu: 0.05, xl: 0.05 },
    { k: "fixU", n: "Fixed at 5% chord, upper only", s: "Upper 5%", nc: 9, xu: 0.05, xl: 1 },
    { k: "fixL", n: "Fixed at 5% chord, lower only", s: "Lower 5%", nc: 9, xu: 1, xl: 0.05 },
];
const TR = {};
TRANS.forEach((t) => {
    TR[t.k] = t;
});
var lerp = function (a, b, t) {
        return a + (b - a) * t;
    },
    clamp = function (v, a, b) {
        return Math.max(a, Math.min(b, v));
    },
    num = function (v) {
        v = parseFloat(v);
        return isFinite(v) ? v : null;
    };

function interpX(ys, x) {
    if (x <= 0) return ys[0];
    if (x >= 1) return ys[N - 1];
    var k = (Math.acos(1 - 2 * x) / Math.PI) * (N - 1),
        j = Math.min(N - 2, Math.floor(k));
    return lerp(ys[j], ys[j + 1], (x - X[j]) / (X[j + 1] - X[j]));
}
function thickAt(f, xPct) {
    var x = xPct / 100;
    return 100 * (interpX(f.yu, x) - interpX(f.yl, x));
}
function measure(f) {
    var t = 0,
        xt = 0,
        c = 0,
        xc = 0;
    for (var x = 0.01; x < 0.99; x += 0.0025) {
        var u = interpX(f.yu, x),
            l = interpX(f.yl, x);
        if (u - l > t) {
            t = u - l;
            xt = x;
        }
        if (Math.abs(u + l) / 2 > Math.abs(c)) {
            c = (u + l) / 2;
            xc = x;
        }
    }
    f.t = t * 100;
    f.xt = xt * 100;
    f.c = Math.abs(c * 100) < 0.05 ? 0 : c * 100;
    f.xc = f.c ? xc * 100 : null;
    f.sym = f.c === 0;
    return f;
}
function isa(h) {
    var T = 288.15 - 0.0065 * clamp(h || 0, 0, 11000);
    return {
        T: T,
        rho: 1.225 * Math.pow(T / 288.15, 4.25588),
        mu: (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4),
        a: Math.sqrt(1.4 * 287.053 * T),
    };
}
function fmtRe(v) {
    return v == null || !isFinite(v)
        ? "–"
        : v >= 999500
          ? +(v / 1e6).toFixed(v >= 1e7 ? 0 : 2) + "M"
          : (v / 1e3).toFixed(0) + "k";
}

function supported(c) {
    const mach = c.mach || 0;
    if (!(c.re >= LIMITS.reMin && c.re <= LIMITS.reMax))
        return "Reynolds number " + fmtRe(c.re) + " is outside the supported range, 100k to 100M";
    if (mach > LIMITS.machMax) return "Mach " + mach.toFixed(2) + " is above the engine limit of 0.3";
    return TR[c.tr || "free9"] ? "" : "Unknown transition condition";
}
// Polars are looked up at the exact condition. Nothing is interpolated in Reynolds or Mach number.
const condKey = (c) => [Math.round(c.re), (c.mach || 0).toFixed(5), c.tr || "free9"].join("|");
let polars = null;
const wanted = new Map(),
    mem = new Map();
function finish(p) {
    let i;
    p.ld = p.cl.map(function (v, i) {
        return v / p.cd[i];
    });
    var q = 8;
    while (q < NA - 1 && p.cl[q + 1] > p.cl[q]) q++;
    for (i = q; i < NA; i++) if (p.cl[i] > p.cl[q] + 0.03) q = i;
    p.kmax = q;
    p.clmax = p.cl[q];
    p.astall = AL[q];
    p.drop = p.cl[q] - p.cl[Math.min(NA - 1, q + 4)];
    var k0 = 0;
    for (i = 1; i <= 8; i++) if (p.cl[i] < p.cl[k0]) k0 = i;
    p.kmin = k0;
    var kn = k0;
    while (kn < q && p.cl[kn + 1] <= 0.9 * p.clmax) kn++;
    p.knear = kn; // display convention: within 10% of cl,max counts as near stall
    p.ldmax = Math.max.apply(null, p.ld.slice(k0, q + 1));
    p.kld = p.ld.indexOf(p.ldmax);
    var z = k0;
    while (z < NA - 2 && p.cl[z + 1] < 0) z++;
    p.a0 = AL[z] + (0 - p.cl[z]) / (p.cl[z + 1] - p.cl[z]);
    return p;
}
function polar(id, c) {
    if (supported(c)) return null;
    const k = condKey(c),
        key = id + "|" + k;
    if (mem.has(key)) return mem.get(key);
    let p;
    if (!polars) {
        // planning pass: note the condition and return a neutral curve
        const t = TR[c.tr || "free9"];
        wanted.set(k, {
            key: k,
            reynolds: Math.round(c.re),
            mach: +(c.mach || 0).toFixed(5),
            n_crit: t.nc,
            xtr_upper: t.xu,
            xtr_lower: t.xl,
        });
        p = {
            al: AL,
            cl: AL.map((a) => 0.1 * a),
            cd: AL.map(() => 0.01),
            cm: AL.map(() => 0),
            conf: AL.map(() => 1),
        };
    } else {
        const q = polars[k] && polars[k][id];
        if (!q) throw new Error("No stored polar for " + key);
        p = { al: AL, cl: q.cl.slice(), cd: q.cd.slice(), cm: q.cm.slice(), conf: q.confidence.slice() };
    }
    mem.set(key, finish(p));
    return p;
}
function atCl(p, cl) {
    if (!p || cl == null) return null;
    for (var i = p.kmin; i < p.kmax; i++)
        if (p.cl[i] <= cl && p.cl[i + 1] >= cl) {
            var t = (cl - p.cl[i]) / (p.cl[i + 1] - p.cl[i] || 1),
                cd = Math.exp(lerp(Math.log(p.cd[i]), Math.log(p.cd[i + 1]), t));
            return {
                a: AL[i] + t,
                cl: cl,
                cd: cd,
                cm: lerp(p.cm[i], p.cm[i + 1], t),
                conf: lerp(p.conf[i], p.conf[i + 1], t),
                ld: cl / cd,
                near: cl > 0.9 * p.clmax,
            };
        }
    return null;
}

Object.assign(A, {
    AL,
    X,
    N,
    TRANS,
    trans: TR,
    foils: [],
    byId: {},
    num,
    clamp,
    lerp,
    interpX,
    thickAt,
    isa,
    fmtRe,
    supported,
    polar,
    atCl,
    sg: (v, d) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d == null ? 1 : d),
    mn: (s) => String(s).replace("-", "−"),
});
var num = A.num,
    P = function (f, re, mach, tr) {
        return A.polar(f.id, { re: re, mach: mach, tr: tr });
    };
var CON = ["Takeoff", "Climb", "Cruise", "Loiter", "Landing"];
var REL = {
    geometry: { n: "Geometry", d: "Measured directly from coordinates." },
    attached: { n: "Attached flow", d: "Below 90% of cl,max. The model’s most dependable range." },
    near: {
        n: "Near stall",
        d: "Within 10% of cl,max, cl,max itself included. Lower confidence: solvers often overpredict it.",
    },
    post: { n: "Post-stall", d: "Beyond cl,max. An indication of trend only." },
    measured: { n: "Measured", d: "Wind-tunnel data. None is loaded in this version." },
};

/* ---- metric registry: v(foil, ctx, params) gives a number, or null when the data cannot supply it ---- */
var at = function (f, x, cl, re) {
    return A.atCl(P(f, re, x.cr.mach, x.tr), cl);
};
var MET = {
    ldc: {
        n: "Cruise L/D",
        d: 0,
        dir: "max",
        rel: "attached",
        v: function (f, x) {
            return x.pt.Cruise ? x.pt.Cruise.ld : null;
        },
    },
    cdc: {
        n: "Cruise cd",
        d: 5,
        dir: "min",
        rel: "attached",
        v: function (f, x) {
            return x.pt.Cruise ? x.pt.Cruise.cd : null;
        },
    },
    low: {
        n: "Low-speed L/D, weighted",
        d: 0,
        dir: "max",
        rel: "attached",
        v: function (f, x) {
            var s = 0,
                w = 0;
            for (var i = 0; i < x.lows.length; i++) {
                var k = x.lows[i],
                    q = x.pt[k.n];
                if (!q) return null;
                s += q.ld * (k.w || 0.01);
                w += k.w || 0.01;
            }
            return s / w;
        },
    },
    endur: {
        n: "Endurance factor cl^1.5/cd",
        d: 0,
        dir: "max",
        rel: "attached",
        v: function (f, x) {
            var q = x.pt.Loiter || x.pt.Cruise;
            return q && q.cl > 0 ? Math.pow(q.cl, 1.5) / q.cd : null;
        },
    },
    clmax: {
        n: "Estimated cl,max",
        d: 2,
        dir: "max",
        rel: "near",
        v: function (f, x) {
            return x.ps ? x.ps.clmax : null;
        },
    },
    margin: {
        n: "cl margin to stall, slowest condition",
        d: 2,
        dir: "max",
        rel: "near",
        v: function (f, x) {
            return x.ps && x.slow ? x.ps.clmax - x.slow.cl : null;
        },
    },
    cm: {
        n: "Pitching moment |cm| at cruise",
        d: 3,
        dir: "min",
        rel: "attached",
        v: function (f, x) {
            return x.pt.Cruise ? Math.abs(x.pt.Cruise.cm) : null;
        },
    },
    tc: {
        n: "Thickness ratio, % c",
        d: 1,
        dir: "max",
        rel: "geometry",
        v: function (f) {
            return f.t;
        },
    },
    xt: {
        n: "Maximum-thickness location, % c",
        d: 0,
        dir: "max",
        rel: "geometry",
        v: function (f) {
            return f.xt;
        },
    },
    cam: {
        n: "Maximum camber, % c",
        d: 1,
        dir: "min",
        rel: "geometry",
        v: function (f) {
            return f.c;
        },
    },
    tat: {
        n: "Thickness at a chord position, % c",
        d: 1,
        dir: "max",
        rel: "geometry",
        par: ["x"],
        v: function (f, x, p) {
            return A.thickAt(f, p.x);
        },
    },
    spar: {
        n: "Thinner of the two spar stations, % c",
        d: 1,
        dir: "max",
        rel: "geometry",
        v: function (f, x) {
            return Math.min(A.thickAt(f, x.xf), A.thickAt(f, x.xr));
        },
    },
    depth: {
        n: "Smaller spar depth, mm",
        d: 0,
        dir: "max",
        rel: "geometry",
        v: function (f, x) {
            return x.chord ? 10 * x.chord * Math.min(A.thickAt(f, x.xf), A.thickAt(f, x.xr)) : null;
        },
    },
    drop: {
        n: "cl lost in 4° past stall",
        d: 2,
        dir: "min",
        rel: "post",
        v: function (f, x) {
            return x.ps ? Math.max(0, x.ps.drop) : null;
        },
    },
    retain: {
        n: "Own best L/D kept at every condition, %",
        d: 0,
        dir: "max",
        rel: "attached",
        v: function (f, x) {
            var w = 100;
            for (var i = 0; i < x.on.length; i++) {
                var k = x.on[i],
                    q = x.pt[k.n],
                    p = P(f, k.re, k.mach, x.tr);
                if (!q || !p) return null;
                w = Math.min(w, (100 * q.ld) / p.ldmax);
            }
            return w;
        },
    },
    cdat: {
        n: "cd at a chosen cl and Re",
        d: 5,
        dir: "min",
        rel: "attached",
        par: ["cl", "re"],
        v: function (f, x, p) {
            var q = at(f, x, p.cl, p.re);
            return q ? q.cd : null;
        },
    },
    ldat: {
        n: "L/D at a chosen cl and Re",
        d: 0,
        dir: "max",
        rel: "attached",
        par: ["cl", "re"],
        v: function (f, x, p) {
            var q = at(f, x, p.cl, p.re);
            return q ? q.ld : null;
        },
    },
    ldre: {
        n: "Best L/D at a chosen Re",
        d: 0,
        dir: "max",
        rel: "attached",
        par: ["re"],
        v: function (f, x, p) {
            var q = P(f, p.re, x.cr.mach, x.tr);
            return q ? q.ldmax : null;
        },
    },
    redeg: {
        n: "L/D lost between two Reynolds numbers, %",
        d: 0,
        dir: "min",
        rel: "attached",
        par: ["cl", "re", "re2"],
        v: function (f, x, p) {
            var a = at(f, x, p.cl, Math.max(p.re, p.re2)),
                b = at(f, x, p.cl, Math.min(p.re, p.re2));
            return a && b ? Math.max(0, 100 * (1 - b.ld / a.ld)) : null;
        },
    },
    surf: {
        n: "Worst L/D kept across transition cases, %",
        d: 0,
        dir: "max",
        rel: "attached",
        v: function (f, x) {
            var c = x.cr,
                r = A.atCl(P(f, c.re, c.mach, "free9"), c.cl),
                w = 100;
            if (!r) return null;
            for (var i = 0; i < A.TRANS.length; i++) {
                var q = A.atCl(P(f, c.re, c.mach, A.TRANS[i].k), c.cl);
                if (!q) return 0;
                w = Math.min(w, (100 * q.ld) / r.ld);
            }
            return w;
        },
    },
};
Object.keys(MET).forEach(function (k) {
    MET[k].k = k;
});
var PAR = {
    cl: { n: "at cl", def: 0.6 },
    re: { n: "at Re", def: 300000 },
    re2: { n: "down to Re", def: 150000 },
    x: { n: "at % chord", def: 30 },
};
function fmt(k, v) {
    return v == null || !isFinite(v) ? "–" : A.mn(v.toFixed(MET[k].d));
}

/* ---- the seven standard objectives. zero and full are the default target-based limits ---- */
var OBJ = [
    {
        k: "cruise",
        met: "ldc",
        n: "Cruise aerodynamic efficiency",
        s: "Cruise efficiency",
        d: "Section L/D at the cruise lift coefficient.",
        zero: 30,
        full: 90,
        learn: "ld",
    },
    {
        k: "low",
        met: "low",
        n: "Low-speed performance",
        s: "Low-speed performance",
        d: "Section L/D across takeoff, climb, loiter and landing, weighted by importance.",
        zero: 30,
        full: 90,
        learn: "ld",
    },
    {
        k: "lift",
        met: "clmax",
        n: "Maximum lift",
        s: "Maximum lift",
        d: "Estimated cl,max at the slowest condition. Lower-confidence prediction.",
        zero: 1.2,
        full: 1.8,
        learn: "stall",
    },
    {
        k: "moment",
        met: "cm",
        n: "Pitching moment",
        s: "Pitching moment",
        d: "Smaller |cm| at cruise scores higher. An indicator for trim, not a trim calculation.",
        zero: 0.15,
        full: 0.03,
        learn: "cm",
    },
    {
        k: "thick",
        met: "spar",
        n: "Spar packaging depth",
        s: "Spar packaging",
        d: "Thickness at the thinner spar station. A geometric indicator, not a structural result.",
        zero: 6,
        full: 12,
        learn: "tradeoffs",
    },
    {
        k: "stall",
        met: "drop",
        n: "Stall behavior",
        s: "Stall behavior",
        d: "Smaller cl loss in the 4° after cl,max. A post-stall estimate: use low weights.",
        zero: 0.4,
        full: 0.05,
        learn: "stall",
    },
    {
        k: "consist",
        met: "consist",
        n: "Consistency across conditions",
        s: "Off-design performance",
        d: "Worst-case L/D over the enabled conditions, against a reference.",
        zero: 40,
        full: 90,
        learn: "polar",
    },
];
function objectives(m) {
    var tb = m.method === "target",
        L = OBJ.map(function (o) {
            var t = (m.targets && m.targets[o.k]) || {},
                mk = o.k === "consist" ? (tb ? "retain" : "rel") : o.met;
            return {
                k: o.k,
                met: mk,
                n: o.n,
                s: o.s,
                d: o.d,
                learn: o.learn,
                goal: mk === "rel" ? "max" : MET[mk].dir,
                par: {},
                weight: +m.weights[o.k] || 0,
                zero: num(t.zero) == null ? o.zero : +t.zero,
                full: num(t.full) == null ? o.full : +t.full,
                rel: mk === "rel" ? "attached" : MET[mk].rel,
                dg: mk === "rel" ? 0 : MET[mk].d,
                un: mk === "rel" ? "Worst L/D against the best passing candidate, %" : MET[mk].n,
            };
        });
    return L.concat(
        (m.objs || []).map(function (o) {
            var M = MET[o.met];
            return {
                k: o.id,
                met: o.met,
                n: label(o),
                s: label(o),
                d: REL[M.rel].n + " metric",
                learn: M.rel === "geometry" ? "thick" : "ld",
                goal: o.goal,
                par: params(o),
                target: num(o.target),
                lo: num(o.lo),
                hi: num(o.hi),
                tol: num(o.tol),
                weight: +o.weight || 0,
                zero: num(o.zero),
                full: num(o.full),
                rel: M.rel,
                dg: M.d,
                un: M.n,
                custom: true,
            };
        }),
    );
}
function params(o) {
    var r = {};
    (MET[o.met].par || []).forEach(function (p) {
        r[p] = num(o[p]);
    });
    return r;
}
function label(o) {
    var M = MET[o.met],
        n = M.n;
    if (o.met === "cdat" || o.met === "ldat")
        n = (o.met === "cdat" ? "cd" : "L/D") + " at cl " + o.cl + ", Re " + A.fmtRe(num(o.re));
    else if (o.met === "ldre") n = "best L/D at Re " + A.fmtRe(num(o.re));
    else if (o.met === "tat") n = "thickness at " + o.x + "% chord";
    else if (o.met === "redeg")
        n =
            "L/D loss from Re " +
            A.fmtRe(Math.max(o.re, o.re2)) +
            " to " +
            A.fmtRe(Math.min(o.re, o.re2)) +
            " at cl " +
            o.cl;
    else
        n = n.replace(
            /^(Cruise|Estimated|Thickness|Maximum|Pitching|Worst|Own|Smaller|Thinner|Endurance|Low)/,
            function (s) {
                return s.toLowerCase();
            },
        );
    return (
        { max: "Maximize ", min: "Minimize ", target: "Target ", range: "Keep " }[o.goal] +
        n +
        (o.goal === "target"
            ? " of " + o.target
            : o.goal === "range"
              ? " between " + o.lo + " and " + o.hi
              : "")
    );
}
function checkObjective(o) {
    var e = [],
        M = MET[o.met];
    if (!M) return ["Choose a parameter."];
    (M.par || []).forEach(function (p) {
        var v = num(o[p]);
        if (v == null) e.push("Enter a value for “" + PAR[p].n + "”.");
        else if ((p === "re" || p === "re2") && A.supported({ re: v })) e.push(A.supported({ re: v }) + ".");
        else if (p === "x" && (v < 1 || v > 99)) e.push("Chord position must be between 1% and 99%.");
    });
    if (o.met === "redeg" && num(o.re) === num(o.re2)) e.push("Choose two different Reynolds numbers.");
    if (o.goal === "target" && num(o.target) == null) e.push("Enter the target value.");
    if (o.goal === "range" && (num(o.lo) == null || num(o.hi) == null || +o.lo >= +o.hi))
        e.push("Enter a range whose lower limit is below the upper one.");
    if (!(num(o.weight) > 0)) e.push("Give it a weight above zero.");
    return e;
}
// absolute score: depends on this airfoil and the stated targets, never on other candidates
function absScore(o, v) {
    if (v == null) return 0;
    var c = function (s) {
        return 100 * Math.max(0, Math.min(1, s));
    };
    if (o.goal === "target") {
        var t = o.tol || Math.abs(o.target) * 0.25 || 1;
        return c(1 - Math.abs(v - o.target) / t);
    }
    if (o.goal === "range") {
        var w = o.tol || o.hi - o.lo || 1;
        return c(1 - Math.max(0, o.lo - v, v - o.hi) / w);
    }
    if (o.zero == null || o.full == null || o.zero === o.full) return null;
    return c((v - o.zero) / (o.full - o.zero));
}
function relKey(o, v) {
    return v == null
        ? null
        : o.goal === "min"
          ? -v
          : o.goal === "target"
            ? -Math.abs(v - o.target)
            : o.goal === "range"
              ? -Math.max(0, o.lo - v, v - o.hi)
              : v;
}

/* ---- missions ---- */
var T = function (id, name, note, mass, span, area, h, v, w, imp, en) {
    return {
        id: id,
        name: name,
        note: note,
        mass: mass,
        span: span,
        area: area,
        alt: h,
        v: v,
        weights: w,
        imp: imp,
        endurance: en,
    };
};
var templates = [
    T(
        "uav",
        "Long-endurance UAV",
        "Loiter efficiency at low Reynolds number",
        12,
        3.2,
        0.96,
        500,
        [13, 15, 19, 15, 12.5],
        [25, 30, 10, 8, 10, 7, 10],
        [10, 15, 30, 35, 10],
        8,
    ),
    T(
        "cargo",
        "High-lift cargo aircraft",
        "Short-field lift with deep spar packaging",
        2600,
        16,
        28,
        1000,
        [31, 38, 53, 42, 30],
        [15, 20, 30, 5, 15, 10, 5],
        [25, 20, 25, 5, 25],
        3,
    ),
    T(
        "glider",
        "Glider",
        "Low sink rate and penetration",
        480,
        15,
        10.6,
        1500,
        [26, 27, 38, 26, 25],
        [30, 30, 5, 5, 10, 8, 12],
        [5, 20, 40, 30, 5],
        5,
    ),
    T(
        "ga",
        "General aviation aircraft",
        "Efficient cruise with forgiving stall",
        1100,
        11,
        16.2,
        2400,
        [31, 38, 60, 45, 30],
        [30, 10, 12, 12, 13, 15, 8],
        [10, 15, 50, 5, 20],
        4.5,
    ),
    T(
        "fast",
        "High-speed aircraft",
        "Compressible cruise near Mach 0.78",
        42000,
        28,
        93,
        10500,
        [72, 120, 231, 160, 66],
        [45, 5, 10, 10, 15, 5, 10],
        [10, 15, 55, 5, 15],
        3,
    ),
    T(
        "rc",
        "RC aircraft",
        "Hand launch, small chord, gentle stall",
        2.2,
        1.6,
        0.4,
        100,
        [9.5, 11, 15, 11, 9.5],
        [18, 22, 18, 7, 8, 17, 10],
        [10, 15, 35, 25, 15],
        0.3,
    ),
];
function upgrade(m) {
    // fills fields added since an older project was saved
    var d = {
        schema: 2,
        clMode: "approx",
        clRatio: 1,
        tr: m.trip ? "fix5" : "free9",
        method: "relative",
        tie: 3,
        xf: 25,
        xr: 65,
        objs: [],
        targets: {},
    };
    Object.keys(d).forEach(function (k) {
        if (m[k] === undefined) m[k] = d[k];
    });
    if (m.clT) {
        m.cond[2].cl = m.clT;
    }
    delete m.clT;
    delete m.trip;
    if (m.lim.spar === undefined) m.lim.spar = "";
    return m;
}
function mission(tid) {
    var t =
            templates.filter(function (x) {
                return x.id === tid;
            })[0] || templates[0],
        w = {};
    OBJ.forEach(function (o, i) {
        w[o.k] = t.weights[i];
    });
    return upgrade({
        name: t.name + " study",
        type: t.id,
        mass: t.mass,
        span: t.span,
        area: t.area,
        chord: +(t.area / t.span).toFixed(3),
        alt: t.alt,
        vmin: Math.min.apply(null, t.v),
        vmax: +(t.v[2] * 1.25).toFixed(1),
        endurance: t.endurance,
        direct: false,
        re: "",
        mach: "",
        amin: -4,
        amax: 14,
        cond: CON.map(function (n, i) {
            return { n: n, on: true, v: t.v[i], re: "", cl: "", w: t.imp[i] };
        }),
        lim: {
            tmin: "",
            tmax: "",
            clmin: "",
            cdmax: "",
            clmax: "",
            cm: "",
            camber: "",
            spar: "",
            sym: "any",
        },
        weights: w,
        solver: "neuralfoil",
        da: "1",
        conf: 60,
        db: "all",
    });
}
function derive(m) {
    var a = A.isa(num(m.alt) || 0),
        S = num(m.area),
        c = num(m.chord),
        mass = num(m.mass),
        W = (mass || 0) * 9.80665,
        vc = num(m.cond[2].v),
        out = { atm: a, W: W, issues: [], notes: [] };
    out.ar = num(m.span) && S ? (m.span * m.span) / S : null;
    out.ws = S ? W / S : null;
    var re0 = m.direct ? num(m.re) : null,
        m0 = m.direct ? num(m.mach) : null,
        k = num(m.clRatio) || 1;
    out.cond = m.cond.map(function (q) {
        var v = num(q.v),
            r = { n: q.n, on: q.on, v: v, w: num(q.w) || 0 };
        r.reAuto = re0 && v && vc ? (re0 * v) / vc : v && c ? (a.rho * v * c) / a.mu : null;
        r.re = num(q.re) || r.reAuto;
        r.mach = m0 != null && vc && v ? (m0 * v) / vc : v ? v / a.a : null;
        r.CL = v && S && mass ? (2 * W) / (a.rho * v * v * S) : null; // aircraft CL in steady 1 g flight, lift equal to weight
        r.clAuto = m.clMode === "approx" && r.CL ? r.CL * k : null;
        var e = num(q.cl);
        r.cl = e != null ? e : r.clAuto;
        r.src = e != null ? "entered" : r.cl != null ? "approximated" : "missing";
        return r;
    });
    out.cruise = out.cond[2];
    out.on = out.cond.filter(function (q) {
        return q.on;
    });
    [
        ["mass", "aircraft mass"],
        ["area", "wing area"],
        ["chord", "mean aerodynamic chord"],
    ].forEach(function (q) {
        if (!(num(m[q[0]]) > 0)) out.issues.push("Enter " + q[1] + ".");
    });
    if (!m.cond[2].on) out.issues.push("Cruise must stay enabled; it anchors the efficiency score.");
    out.on.forEach(function (q) {
        if (!q.v) out.issues.push("Enter a speed for " + q.n.toLowerCase() + ".");
        else {
            var e = q.re && A.supported({ re: q.re, mach: q.mach });
            if (e) out.issues.push(q.n + ": " + e + ". The analysis will not extrapolate.");
        }
        if (q.cl == null && q.v)
            out.issues.push(
                "Enter a section cl for " +
                    q.n.toLowerCase() +
                    ", or use the aircraft CL as an approximation.",
            );
        if (q.v && ((num(m.vmin) && q.v < m.vmin - 1e-9) || (num(m.vmax) && q.v > m.vmax + 1e-9)))
            out.notes.push(q.n + " speed is outside your minimum to maximum velocity range.");
    });
    if (m.solver !== "neuralfoil")
        out.issues.push(
            "Only the precomputed NeuralFoil table is available. The solver you chose needs the Python backend.",
        );
    if (!A.trans[m.tr]) out.issues.push("That transition condition needs an additional solver run.");
    if (
        out.on.some(function (q) {
            return q.src === "approximated";
        })
    )
        out.notes.push(
            "Section cl is approximated as " +
                (k === 1 ? "the aircraft CL" : k + " × the aircraft CL") +
                ". The local value depends on planform, twist, trim load and spanwise position.",
        );
    return out;
}

/* ---- analysis ---- */
function context(m, d, f) {
    var on = d.on.filter(function (q) {
            return q.cl != null && q.re;
        }),
        slow = on.slice().sort(function (a, b) {
            return a.v - b.v;
        })[0],
        lows = on.filter(function (q) {
            return q.n !== "Cruise" && CON.indexOf(q.n) >= 0;
        }); // user-defined conditions must be reachable but do not count as low speed
    var x = {
        on: on,
        lows: lows.length ? lows : on,
        slow: slow,
        cr: d.cruise,
        tr: m.tr,
        xf: num(m.xf) || 25,
        xr: num(m.xr) || 65,
        chord: num(m.chord),
        pt: {},
    };
    if (f) {
        on.forEach(function (q) {
            x.pt[q.n] = A.atCl(P(f, q.re, q.mach, m.tr), q.cl);
        });
        x.ps = slow ? P(f, slow.re, slow.mach, m.tr) : null;
        x.pc = P(f, d.cruise.re, d.cruise.mach, m.tr);
    }
    return x;
}
var r1 = function (v) {
    return Math.round(v * 10) / 10;
}; // geometry limits are checked at the precision shown on screen
function analyze(m) {
    var d = derive(m);
    if (d.issues.length) return { m: m, d: d, blocked: true, pass: [], out: [], n: 0, O: objectives(m) };
    var L = m.lim,
        O = objectives(m),
        pass = [],
        out = [],
        sw = O.reduce(function (a, o) {
            return a + o.weight;
        }, 0);
    var set = A.foils.filter(function (f) {
        return (
            m.db === "all" || (m.db === "exp" ? f.refs.length > 0 : m.db === "custom" ? f.custom : f.analytic)
        );
    });
    set.forEach(function (f) {
        var x = context(m, d, f),
            r = { id: f.id, f: f, x: x, pts: x.pt, fail: [], v: {}, s: {}, part: {} },
            c = x.pt.Cruise,
            F = function (t, code) {
                r.fail.push({ t: t, code: code });
            };
        if (!x.pc) {
            F(
                f.custom
                    ? "Awaiting aerodynamic analysis: a live solver has not run on this geometry"
                    : "No aerodynamic prediction stored for these conditions",
                "data",
            );
            out.push(r);
            return;
        }
        r.conf = 100;
        x.on.forEach(function (q) {
            var p = x.pt[q.n];
            if (p) r.conf = Math.min(r.conf, 100 * p.conf);
            else
                F(
                    "Cannot reach cl " +
                        q.cl.toFixed(2) +
                        " at " +
                        q.n.toLowerCase() +
                        " (predicted cl,max " +
                        P(f, q.re, q.mach, m.tr).clmax.toFixed(2) +
                        ")",
                    "lift",
                );
        });
        r.pc = x.pc;
        r.ps = x.ps;
        r.clmax = x.ps.clmax;
        r.astall = x.ps.astall;
        r.ld = c ? c.ld : null;
        r.cd = c ? c.cd : null;
        r.cm = c ? c.cm : null;
        r.a = c ? c.a : null;
        var lt = function (k, v, t) {
                var l = num(L[k]);
                if (
                    l != null && v != null && t === "min"
                        ? v < l - 1e-9
                        : l != null && v != null && v > l + 1e-9
                )
                    return l;
                return null;
            },
            q;
        if ((q = lt("tmin", r1(f.t), "min")) != null)
            F("t/c " + f.t.toFixed(1) + "% is below the " + q + "% minimum", "thickness");
        if ((q = lt("tmax", r1(f.t))) != null)
            F("t/c " + f.t.toFixed(1) + "% is above the " + q + "% maximum", "thickness");
        if ((q = lt("spar", r1(MET.spar.v(f, x)), "min")) != null)
            F(
                "Thinner spar station is " + MET.spar.v(f, x).toFixed(1) + "%, below the " + q + "% minimum",
                "thickness",
            );
        if ((q = lt("clmin", x.pc.clmax, "min")) != null)
            F("Predicted cl range at cruise ends at " + x.pc.clmax.toFixed(2) + ", below " + q, "lift");
        if ((q = lt("cdmax", r.cd)) != null) F("Cruise cd " + r.cd.toFixed(5) + " is above " + q, "drag");
        if ((q = lt("clmax", r.clmax, "min")) != null)
            F("Estimated cl,max " + r.clmax.toFixed(2) + " is below " + q, "lift");
        if ((q = lt("cm", r.cm == null ? null : Math.abs(r.cm))) != null)
            F("|cm| " + Math.abs(r.cm).toFixed(3) + " is above " + q, "moment");
        if ((q = lt("camber", r1(f.c))) != null)
            F("Camber " + f.c.toFixed(1) + "% is above " + q + "%", "camber");
        if (L.sym === "sym" && !f.sym) F("Not symmetric", "camber");
        if (L.sym === "cam" && f.sym) F("Not cambered", "camber");
        if (
            x.on.every(function (k) {
                return x.pt[k.n];
            }) &&
            r.conf < +m.conf
        )
            F(
                "Solver convergence confidence " +
                    r.conf.toFixed(0) +
                    "% is below the " +
                    m.conf +
                    "% threshold",
                "confidence",
            );
        (r.fail.length ? out : pass).push(r);
    });
    var best = {},
        on = context(m, d).on;
    on.forEach(function (k) {
        best[k.n] = Math.max.apply(
            null,
            pass.map(function (r) {
                return r.pts[k.n].ld;
            }),
        );
    });
    pass.forEach(function (r) {
        var w = 9;
        on.forEach(function (k) {
            var q = r.pts[k.n].ld / best[k.n];
            if (q < w) {
                w = q;
                r.weak = k.n;
            }
        });
        r.rel = 100 * w;
        O.forEach(function (o) {
            r.v[o.k] = o.met === "rel" ? r.rel : MET[o.met].v(r.f, r.x, o.par);
        });
    });
    O.forEach(function (o) {
        if (m.method === "target") {
            pass.forEach(function (r) {
                var s = absScore(o, r.v[o.k]);
                r.s[o.k] = s == null ? 0 : s;
                if (s == null) o.bad = true;
            });
            return;
        }
        var v = pass
                .map(function (r) {
                    return relKey(o, r.v[o.k]);
                })
                .filter(function (z) {
                    return z != null;
                }),
            lo = Math.min.apply(null, v),
            hi = Math.max.apply(null, v);
        pass.forEach(function (r) {
            var z = relKey(o, r.v[o.k]);
            r.s[o.k] = z == null ? 0 : hi - lo < 1e-9 ? 100 : (100 * (z - lo)) / (hi - lo);
        });
    });
    pass.forEach(function (r) {
        r.score = 0;
        O.forEach(function (o) {
            r.part[o.k] = sw ? (r.s[o.k] * o.weight) / sw : 0;
            r.score += r.part[o.k];
        });
        r.near = on
            .filter(function (k) {
                return r.pts[k.n].near;
            })
            .map(function (k) {
                return k.n;
            });
    });
    pass.sort(function (a, b) {
        return b.score - a.score || (a.id < b.id ? -1 : 1);
    });
    pass.forEach(function (r, i) {
        r.rank = i + 1;
        r.tie = i > 0 && pass[0].score - r.score <= +m.tie;
    });
    var ctx = context(m, d);
    return {
        m: m,
        d: d,
        n:
            set.length -
            out.filter(function (r) {
                return !r.pc;
            }).length,
        waiting: out.filter(function (r) {
            return !r.pc;
        }).length,
        pass: pass,
        out: out,
        O: O,
        sw: sw,
        on: on,
        slow: ctx.slow,
        best: best,
        share: share(O, sw),
        drive: drivers(pass, O),
    };
}
function share(O, sw) {
    var r = { geometry: 0, attached: 0, near: 0, post: 0 };
    O.forEach(function (o) {
        r[o.rel] += sw ? (100 * o.weight) / sw : 0;
    });
    r.low = r.near + r.post;
    r.warn = r.post > 10 || r.low > 30;
    return r;
}
// which objectives separate the candidates: spread of weighted points across passing sections
function drivers(pass, O) {
    var t = 0,
        L = O.map(function (o) {
            var v = pass.map(function (r) {
                    return r.part[o.k];
                }),
                m =
                    v.reduce(function (a, b) {
                        return a + b;
                    }, 0) / (v.length || 1),
                s = Math.sqrt(
                    v.reduce(function (a, b) {
                        return a + (b - m) * (b - m);
                    }, 0) / (v.length || 1),
                );
            t += s;
            return { o: o, sd: s };
        });
    L.forEach(function (x) {
        x.pct = t ? (100 * x.sd) / t : 0;
    });
    return L.sort(function (a, b) {
        return b.sd - a.sd;
    });
}
var memo = new Map();
function run(m) {
    var k = JSON.stringify(m),
        r = memo.get(k);
    if (!r) {
        r = analyze(m);
        if (memo.size > 400) memo.clear();
        memo.set(k, r);
    }
    return r;
}

/* ---- explanation text, written only from values in the run ---- */
function explain(R, r) {
    var O = R.O.filter(function (o) {
            return o.weight > 0;
        }),
        val = function (o) {
            return (
                o.un.replace(/, %.*$/, "").replace(/^./, function (c) {
                    return c;
                }) +
                ": " +
                (r.v[o.k] == null
                    ? "unavailable"
                    : A.mn(r.v[o.k].toFixed(o.dg)) + (/%/.test(o.un) ? "%" : ""))
            );
        };
    var by = O.slice().sort(function (a, b) {
            return r.part[b.k] - r.part[a.k];
        }),
        hi = O.filter(function (o) {
            return r.s[o.k] >= 65;
        })
            .sort(function (a, b) {
                return r.s[b.k] - r.s[a.k];
            })
            .slice(0, 3),
        lo = O.filter(function (o) {
            return r.s[o.k] <= 40;
        })
            .sort(function (a, b) {
                return r.s[a.k] - r.s[b.k];
            })
            .slice(0, 3);
    var e = {},
        line = function (o) {
            return o.s + ": " + r.s[o.k].toFixed(0) + " of 100. " + val(o) + ".";
        },
        two = by.slice(0, 2);
    e.why =
        "Ranked " +
        r.rank +
        " of " +
        R.pass.length +
        ". " +
        (two.length > 1
            ? two[0].s + " and " + two[1].s.toLowerCase() + " supply "
            : "Its main objective supplies ") +
        (
            (100 *
                two.reduce(function (a, o) {
                    return a + r.part[o.k];
                }, 0)) /
            (r.score || 1)
        ).toFixed(0) +
        "% of its score under your weighting.";
    e.strengths = hi.length
        ? hi.map(line)
        : ["No objective scores above 65. Its rank comes from balance rather than one strength."];
    e.limits = lo.length ? lo.map(line) : ["No weighted objective scores below 40."];
    var k = R.on.filter(function (q) {
            return q.n === r.weak;
        })[0],
        pw = r.pts[r.weak],
        b = R.pass.slice().sort(function (p, q) {
            return q.pts[r.weak].ld - p.pts[r.weak].ld;
        })[0];
    e.poor =
        r.weak +
        ", at cl " +
        k.cl.toFixed(2) +
        " and Re " +
        A.fmtRe(k.re) +
        ", is its weakest condition: L/D " +
        pw.ld.toFixed(0) +
        (b.id === r.id
            ? ", though no passing candidate does better there."
            : " against " + b.pts[r.weak].ld.toFixed(0) + " for " + b.f.name + ".") +
        (r.near.length
            ? " It runs within 10% of its predicted cl,max at " +
              r.near.join(" and ").toLowerCase() +
              ", where predictions are less dependable."
            : "");
    var v = R.pass[r.rank === 1 ? 1 : 0];
    if (v) {
        var df = O.map(function (o) {
                return { o: o, d: r.part[o.k] - v.part[o.k] };
            }).sort(function (a, b) {
                return b.d - a.d;
            }),
            z = df[df.length - 1];
        e.trade =
            "Against " +
            v.f.name +
            " (rank " +
            v.rank +
            ")" +
            (df[0].d > 0.05
                ? ", it gains most on " + df[0].o.s.toLowerCase() + " (" + A.sg(df[0].d) + " points)"
                : ", it gains on no objective") +
            (z.d < -0.05
                ? " and gives up most on " + z.o.s.toLowerCase() + " (" + A.sg(z.d) + " points)."
                : " and gives up nothing.");
    } else
        e.trade =
            "It is the only candidate that meets every constraint, so there is nothing to trade it against.";
    return e;
}

/* ---- sensitivity: reruns the same deterministic model with one input changed ---- */
var clone = function (o) {
    return JSON.parse(JSON.stringify(o));
};
function variant(m, kind, x) {
    var q = clone(m),
        d = derive(m);
    if (kind.indexOf("w:") === 0) {
        var k = kind.slice(2),
            c = q.objs.filter(function (o) {
                return o.id === k;
            })[0];
        if (c) c.weight = x;
        else q.weights[k] = x;
    }
    if (kind === "re")
        q.cond.forEach(function (c, i) {
            if (d.cond[i].re) c.re = d.cond[i].re * x;
        });
    if (kind === "cl")
        q.cond.forEach(function (c, i) {
            if (d.cond[i].cl != null) c.cl = d.cond[i].cl + x;
        });
    if (kind === "v") q.cond[2].v = num(m.cond[2].v) * x;
    if (kind === "tmin") q.lim.tmin = x;
    if (kind === "tr") q.tr = x;
    return q;
}
var SH = {
    cruise: "Cruise",
    low: "Low speed",
    lift: "Max lift",
    moment: "Pitch",
    thick: "Spar",
    stall: "Stall",
    consist: "Off-design",
};
function sensitivity(m, o) {
    o = Object.assign(
        {
            w: 2,
            re: 25,
            cl: 0.1,
            v: 10,
            t: 2,
            groups: { w: true, re: true, cl: true, v: true, t: true, tr: true },
        },
        o,
    );
    var base = run(m),
        S = [],
        G = o.groups,
        add = function (g, l, s, kind, x) {
            S.push({ g: g, l: l, s: s, m: variant(m, kind, x) });
        };
    if (base.blocked || !base.pass.length) return { base: base, scen: [], rows: [] };
    if (G.w)
        base.O.forEach(function (q) {
            if (q.weight > 0)
                add("w", q.s + " weight × " + o.w, SH[q.k] || "Custom", "w:" + q.k, q.weight * o.w);
        });
    if (G.re) {
        add("re", "Reynolds number −" + o.re + "%", "Re −" + o.re + "%", "re", 1 - o.re / 100);
        add("re", "Reynolds number +" + o.re + "%", "Re +" + o.re + "%", "re", 1 + o.re / 100);
    }
    if (G.cl) {
        add("cl", "Target section cl −" + o.cl, "cl −" + o.cl, "cl", -o.cl);
        add("cl", "Target section cl +" + o.cl, "cl +" + o.cl, "cl", +o.cl);
    }
    if (G.v) {
        add("v", "Cruise speed −" + o.v + "%", "Speed −" + o.v + "%", "v", 1 - o.v / 100);
        add("v", "Cruise speed +" + o.v + "%", "Speed +" + o.v + "%", "v", 1 + o.v / 100);
    }
    if (G.t) {
        var t0 = num(m.lim.tmin),
            b = t0 == null ? 10 : t0 + +o.t;
        add("t", "Minimum t/c " + b + "%", "t/c ≥ " + b + "%", "tmin", b);
    }
    if (G.tr)
        A.TRANS.forEach(function (t) {
            if (t.k !== m.tr && t.k !== "fixL") add("tr", t.n, t.s, "tr", t.k);
        });
    S.forEach(function (s) {
        var r = run(s.m);
        s.ok = !r.blocked;
        s.why = r.blocked ? r.d.issues[0] : "";
        s.rank = {};
        s.score = {};
        r.pass.forEach(function (p) {
            s.rank[p.id] = p.rank;
            s.score[p.id] = p.score;
        });
        s.first = r.pass[0] ? r.pass[0].f.name : "None";
    });
    var ok = S.filter(function (s) {
            return s.ok;
        }),
        rows = base.pass.map(function (p) {
            var rk = ok.map(function (s) {
                    return s.rank[p.id] || null;
                }),
                inn = rk.filter(Boolean),
                worst = null;
            ok.forEach(function (s) {
                var z = s.rank[p.id] || 999;
                if (!worst || z > worst.z) worst = { z: z, s: s };
            });
            var row = {
                id: p.id,
                f: p.f,
                base: p.rank,
                score: p.score,
                min: Math.min.apply(null, inn.concat(p.rank)),
                max: Math.max.apply(null, inn.concat(p.rank)),
                outs: rk.length - inn.length,
                top: rk.filter(function (z) {
                    return z && z <= 5;
                }).length,
                n: rk.length,
                worst: worst,
            };
            row.share = row.n ? row.top / row.n : 0;
            row.steady = p.rank <= 5 && row.share >= 0.8;
            row.move = Math.max(row.max - p.rank, p.rank - row.min);
            row.touchy = p.rank <= 10 && (row.outs > 0 || row.max - p.rank >= 5);
            return row;
        });
    return { base: base, scen: S, rows: rows };
}
function sweep(m, kind) {
    var c,
        X,
        n = "x",
        d = 0,
        f = 1;
    if (kind.indexOf("w:") === 0) {
        X = [0, 5, 10, 15, 20, 25, 30, 40, 50, 60];
        n = base(kind.slice(2)) + " weight";
        c = weightOf(m, kind.slice(2));
    } else if (kind === "re") {
        X = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5];
        n = "Reynolds number, multiple of the mission value";
        c = 1;
        d = 2;
    } else if (kind === "cl") {
        X = [-0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2];
        n = "Change in target section cl";
        c = 0;
        d = 2;
    } else if (kind === "v") {
        X = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2];
        f = num(m.cond[2].v);
        n = "Cruise speed, m/s";
        c = f;
        d = 1;
    } else {
        X = [8, 9, 10, 11, 12, 13, 14, 15, 16];
        n = "Minimum t/c allowed, %";
        c = num(m.lim.tmin);
    }
    if (kind.indexOf("w:") === 0 && X.indexOf(c) < 0)
        X = X.concat(c).sort(function (a, b) {
            return a - b;
        });
    function base(k) {
        var o = objectives(m).filter(function (q) {
            return q.k === k;
        })[0];
        return o ? o.s : k;
    }
    return {
        n: n,
        d: d,
        now: c,
        pts: X.map(function (x) {
            var r = run(variant(m, kind, x)),
                k = {},
                s = {};
            r.pass.forEach(function (p) {
                k[p.id] = p.rank;
                s[p.id] = p.score;
            });
            return { x: x * f, ok: !r.blocked, rank: k, score: s };
        }),
    };
}
function weightOf(m, k) {
    var o = objectives(m).filter(function (q) {
        return q.k === k;
    })[0];
    return o ? o.weight : 0;
}

/* ---- Pareto: non-dominated passing candidates for two metrics and their directions ---- */
function pareto(R, xk, yk, xd, yd, px, py) {
    var X = MET[xk],
        Y = MET[yk],
        g = function (r, ok) {
            return { r: r, id: r.id, ok: ok, x: X.v(r.f, r.x, px || {}), y: Y.v(r.f, r.x, py || {}) };
        },
        all = R.pass
            .map(function (r) {
                return g(r, true);
            })
            .concat(
                R.out.map(function (r) {
                    return g(r, false);
                }),
            ),
        pts = all.filter(function (p) {
            return p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y);
        });
    var sx = xd === "min" ? -1 : 1,
        sy = yd === "min" ? -1 : 1,
        P = pts.filter(function (p) {
            return p.ok;
        });
    P.forEach(function (p) {
        p.front = !P.some(function (q) {
            return (
                q !== p &&
                q.x * sx >= p.x * sx &&
                q.y * sy >= p.y * sy &&
                (q.x * sx > p.x * sx || q.y * sy > p.y * sy)
            );
        });
    });
    return {
        pts: pts,
        front: P.filter(function (p) {
            return p.front;
        }).sort(function (a, b) {
            return a.x - b.x;
        }),
        missing: all.length - pts.length,
    };
}

module.exports = {
    A,
    finish,
    condKey,
    setPolars: (p) => {
        polars = p;
        mem.clear();
        memo.clear();
    },
    wanted,
    measure,
    objectives,
    mission,
    derive,
    run,
    explain,
    sensitivity,
    sweep,
    pareto,
    templates,
    MET,
    REL,
    OBJ,
    CON,
};
