"use strict";
/* Turns two example missions into fixed records for the website. See grading.cjs for scope and limits. */
const fs = require("fs");
const G = require("./grading.cjs"),
    { A } = G;

const NOTE = "Example values from the interface design. Not a real aircraft.";
const STUDIES = [
    {
        id: "uav",
        template: "uav",
        title: "Long-endurance UAV study",
        short: "Long-endurance UAV",
        lim: { tmin: "10" },
        note: NOTE,
    },
    {
        id: "ga",
        template: "ga",
        title: "General aviation study",
        short: "General aviation aircraft",
        lim: { tmin: "14" },
        note: NOTE,
    },
];
const PARETO = [
    ["ldc", "clmax", "max", "max"],
    ["cm", "ldc", "min", "max"],
    ["tc", "ldc", "max", "max"],
];
const SWEEPS = ["w:cruise", "w:low", "re", "cl", "v", "tmin"];
const SENS = { w: 2, re: 25, cl: 0.1, v: 10, t: 2 };
// Learn: the six sections of the landing scene.
const SHOWN = ["naca4412", "naca2412", "naca0012", "naca6409", "naca4418", "naca2415"];
const LEARN_RE = [1e5, 2e5, 3e5, 5e5, 7e5, 1e6, 1.5e6, 2e6, 3e6, 4.5e6, 6e6];
const LEARN_TR = ["free12", "free9", "free5", "fix5"];
const SELECTION = {
    endurance: { template: "uav", x: "ldc", y: "low", label: "Average low-speed L/D", digits: 0 },
    highlift: { template: "ga", x: "ldc", y: "clmax", label: "Estimated cl,max", digits: 2 },
    stability: { template: "ga", x: "ldc", y: "cm", label: "Pitching moment magnitude |cm|", digits: 3 },
    tradeoffs: { template: "ga", x: "ldc", y: "tc", label: "Thickness ratio, %", digits: 1 },
};

const r = (v, d) => (v == null || !isFinite(v) ? null : +v.toFixed(d));
const list = (a, d) => a.map((v) => r(v, d));
const study = (s) => {
    const m = G.mission(s.template);
    Object.assign(m.lim, s.lim);
    m.name = s.title;
    return m;
};
const pol = (p) => ({
    cl: list(p.cl, 4),
    cd: list(p.cd, 6),
    cm: list(p.cm, 4),
    k: [p.kmin, p.knear, p.kmax, p.kld],
});

function freezeStudy(s) {
    const m = study(s),
        R = G.run(m),
        S = G.sensitivity(m, SENS),
        d = R.d;
    if (R.blocked) throw new Error(s.id + ": " + d.issues.join(" "));
    const O = R.O.filter((o) => o.weight > 0),
        SR = Object.fromEntries(S.rows.map((x) => [x.id, x]));
    const point = (p) =>
        p && { a: r(p.a, 2), cd: r(p.cd, 6), cm: r(p.cm, 4), ld: r(p.ld, 1), near: !!p.near };
    const common = (x) => ({
        id: x.id,
        ld: r(x.ld, 1),
        cd: r(x.cd, 6),
        cm: r(x.cm, 4),
        clmax: r(x.clmax, 3),
        conf: r(x.conf, 1),
        spar: [r(A.thickAt(x.f, +m.xf), 2), r(A.thickAt(x.f, +m.xr), 2)],
        pts: Object.fromEntries(R.on.map((q) => [q.n, point(x.pts[q.n])])),
    });
    const geo = R.out.filter((x) => x.fail.some((f) => f.code === "thickness" || f.code === "camber")).length;
    return {
        id: s.id,
        title: s.title,
        short: s.short,
        note: s.note,
        aircraft: {
            mass: m.mass,
            span: m.span,
            area: m.area,
            chord: m.chord,
            altitude: m.alt,
            spars: [+m.xf, +m.xr],
        },
        limits: { tmin: m.lim.tmin || null, cm: m.lim.cm || null, confidence: m.conf },
        tie: m.tie,
        transition: A.trans[m.tr].n,
        transitionShort: A.trans[m.tr].s,
        conditions: R.on.map((q) => ({
            n: q.n,
            v: q.v,
            re: Math.round(q.re),
            mach: r(q.mach, 4),
            CL: r(q.CL, 3),
            cl: r(q.cl, 3),
            src: q.src,
            weight: q.w,
        })),
        notes: d.notes,
        count: R.n,
        geometryExcluded: geo,
        objectives: O.map((o) => ({
            k: o.k,
            n: o.s,
            unit: o.un,
            digits: o.dg,
            learn: o.learn,
            rel: G.REL[o.rel].n,
            weight: r((100 * o.weight) / R.sw, 1),
        })),
        pass: R.pass.map((x) => {
            const e = G.explain(R, x),
                w = SR[x.id];
            return {
                ...common(x),
                rank: x.rank,
                score: r(x.score, 2),
                tie: !!x.tie,
                near: x.near,
                obj: Object.fromEntries(
                    O.map((o) => [o.k, [r(x.v[o.k], 5), r(x.s[o.k], 1), r(x.part[o.k], 2)]]),
                ),
                why: e.why.replace("under your weighting", "under the example weighting"),
                trade: e.trade,
                poor: e.poor,
                strengths: e.strengths,
                limits: e.limits,
                range: [w.min, w.max, w.outs, w.n],
            };
        }),
        out: R.out.map((x) => ({ ...common(x), fails: x.fail.map((f) => ({ code: f.code, t: f.t })) })),
        drive: R.drive
            .filter((q) => q.o.weight > 0)
            .map((q) => ({ n: q.o.s, learn: q.o.learn, pct: r(q.pct, 0) })),
        share: ["attached", "geometry", "near", "post"]
            .filter((k) => R.share[k] > 0)
            .map((k) => ({ k, n: G.REL[k].n, d: G.REL[k].d, pct: r(R.share[k], 0) })),
        shareLow: R.share.warn ? [r(R.share.low, 0), r(R.share.near, 0), r(R.share.post, 0)] : null,
        sensitivity: {
            cases: S.scen.map((q) => ({
                l: q.l,
                s: q.s,
                g: q.g,
                ok: q.ok,
                why: q.why,
                rank: q.rank,
                score: Object.fromEntries(Object.entries(q.score).map(([k, v]) => [k, r(v, 1)])),
            })),
            steady: S.rows.filter((x) => x.steady).map((x) => [x.id, Math.round(100 * x.share)]),
            touchy: S.rows
                .filter((x) => x.touchy)
                .slice(0, 5)
                .map((x) => [x.id, x.base, x.worst.z === 999 ? null : x.worst.z, x.worst.s.l]),
            first: [
                S.rows[0].worst.z === 999 ? null : S.rows[0].worst.z,
                S.rows[0].worst.s.l,
                S.rows[0].max === 1 && !S.rows[0].outs,
            ],
        },
        sweeps: SWEEPS.map((k) => {
            const W = G.sweep(m, k);
            return {
                k,
                n: W.n,
                d: W.d,
                now: W.now,
                pts: W.pts.map((q) => ({
                    x: r(q.x, 3),
                    ok: q.ok,
                    rank: q.rank,
                    score: Object.fromEntries(Object.entries(q.score).map(([i, v]) => [i, r(v, 1)])),
                })),
            };
        }),
        pareto: PARETO.map(([xk, yk, xd, yd]) => {
            const Q = G.pareto(R, xk, yk, xd, yd),
                M = G.MET,
                ax = (k, dir) => ({ n: M[k].n, d: M[k].d, dir });
            return {
                x: ax(xk, xd),
                y: ax(yk, yd),
                missing: Q.missing,
                pts: Q.pts.map((z) => [z.id, r(z.x, 5), r(z.y, 5), z.ok ? 1 : 0, z.front ? 1 : 0]),
                front: Q.front.map((z) => z.id),
            };
        }),
        polars: Object.fromEntries(
            R.on.map((q) => [
                q.n,
                Object.fromEntries(
                    A.foils.map((f) => [f.id, pol(A.polar(f.id, { re: q.re, mach: q.mach, tr: m.tr }))]),
                ),
            ]),
        ),
    };
}

function freezeLearn() {
    const curves = (id, re, tr) => pol(A.polar(id, { re, mach: 0, tr }));
    return {
        shown: SHOWN,
        reynolds: LEARN_RE,
        polars: Object.fromEntries(SHOWN.map((id) => [id, LEARN_RE.map((re) => curves(id, re, "free9"))])),
        transition: {
            reynolds: 5e5,
            cases: LEARN_TR.map((k) => ({
                n: A.trans[k].s,
                polars: Object.fromEntries(SHOWN.map((id) => [id, curves(id, 5e5, k)])),
            })),
        },
        selection: Object.fromEntries(
            Object.entries(SELECTION).map(([k, q]) => {
                const R = G.run(G.mission(q.template)),
                    v = (x, key) => G.MET[key].v(x.f, x.x);
                if (!R.pass.length) throw new Error("No section passes the " + q.template + " template");
                return [
                    k,
                    {
                        template: G.templates.find((t) => t.id === q.template).name,
                        label: q.label,
                        digits: q.digits,
                        dots: R.pass.map((x) => [x.id, r(v(x, q.x), 2), r(v(x, q.y), 4), x.rank]),
                    },
                ];
            }),
        ),
    };
}

const [, , mode, sectionsFile, polarsFile] = process.argv;
const sections = JSON.parse(fs.readFileSync(sectionsFile, "utf8"));
sections.forEach((s) => {
    const f = { ...s, custom: false, refs: [], analytic: true };
    A.foils.push(f);
    A.byId[f.id] = f;
});
if (mode === "build") G.setPolars(JSON.parse(fs.readFileSync(polarsFile, "utf8")));
const result = { studies: STUDIES.map(freezeStudy), learn: freezeLearn() };
process.stdout.write(JSON.stringify(mode === "plan" ? [...G.wanted.values()] : result));
