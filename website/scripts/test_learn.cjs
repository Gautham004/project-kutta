"use strict";
/* Checks the Learn page's textbook relations against published values. Run: node website/scripts/test_learn.cjs */
const P = require("../public/assets/learn/physics.js");
const deg = (r) => (r * 180) / Math.PI,
    rad = (d) => (d * Math.PI) / 180;
let failed = 0,
    count = 0;
function near(name, value, expected, tolerance) {
    count++;
    if (!(Math.abs(value - expected) <= tolerance)) {
        failed++;
        console.error(`${name}: ${value}, expected ${expected} within ${tolerance}`);
    }
}
const isNull = (name, value) => {
    count++;
    if (value !== null) {
        failed++;
        console.error(`${name}: expected null, got ${value}`);
    }
};

// NACA Report 1135, table II: normal shock, gamma 1.4 [M, M2, p, rho, T, p0]
[
    [1.5, 0.7011, 2.4583, 1.8621, 1.3202, 0.9298],
    [2, 0.5774, 4.5, 2.6667, 1.6875, 0.7209],
    [3, 0.4752, 10.3333, 3.8571, 2.679, 0.3283],
    [5, 0.4152, 29, 5, 5.8, 0.0617],
].forEach(([M, M2, p, rho, T, p0]) => {
    const s = P.normalShock(M);
    near(`shock M2 at ${M}`, s.M2, M2, 1e-4);
    near(`shock p at ${M}`, s.p, p, 1e-3);
    near(`shock rho at ${M}`, s.rho, rho, 1e-3);
    near(`shock T at ${M}`, s.T, T, 1e-3);
    near(`shock p0 at ${M}`, s.p0, p0, 1e-4);
    near(
        `stagnation temperature is kept at ${M}`,
        (s.T * P.isentropic(M).T) / P.isentropic(s.M2).T,
        1,
        1e-12,
    );
});
isNull("no normal shock at Mach 1", P.normalShock(1));
isNull("no normal shock below Mach 1", P.normalShock(0.8));
// Table I and II: isentropic ratios, Prandtl-Meyer angle, Mach angle
[
    [1, 0.5283, 0.6339, 0.8333],
    [2, 0.1278, 0.23, 0.5556],
    [3, 0.02722, 0.07623, 0.3571],
].forEach(([M, p, rho, T]) => {
    const s = P.isentropic(M);
    near(`p/p0 ${M}`, s.p, p, 1e-4);
    near(`rho ${M}`, s.rho, rho, 1e-4);
    near(`T ${M}`, s.T, T, 1e-4);
});
[
    [1, 0, 90],
    [1.5, 11.9052, 41.8103],
    [2, 26.3798, 30],
    [3, 49.7573, 19.4712],
    [5, 76.9202, 11.537],
].forEach(([M, nu, mu]) => {
    near(`nu ${M}`, deg(P.prandtlMeyer(M)), nu, 1e-3);
    near(`mu ${M}`, deg(P.machAngle(M)), mu, 1e-3);
    near(`inverse nu ${M}`, P.machFromPrandtlMeyer(P.prandtlMeyer(M)), M, 1e-6);
});
near("largest Prandtl-Meyer angle", deg(P.maxPrandtlMeyer()), 130.454, 1e-3);
isNull("no Mach wave in subsonic flow", P.machAngle(0.9));
isNull("no expansion beyond the limit", P.expansion(2, rad(110)));
// Oblique shock: Mach 2 at 10 degrees and Mach 3 at 20 degrees, weak solution
let o = P.obliqueShock(2, rad(10));
near("beta M2 10deg", deg(o.beta), 39.31, 0.01);
near("M2 M2 10deg", o.M2, 1.641, 1e-3);
near("p M2 10deg", o.p, 1.707, 1e-3);
o = P.obliqueShock(3, rad(20));
near("beta M3 20deg", deg(o.beta), 37.76, 0.01);
near("M2 M3 20deg", o.M2, 1.994, 1e-3);
near("p M3 20deg", o.p, 3.771, 2e-3);
near("max deflection M2", deg(P.maxDeflection(2).theta), 22.97, 0.01);
near("max deflection M3", deg(P.maxDeflection(3).theta), 34.07, 0.01);
isNull("detached at Mach 2 and 25 degrees", P.obliqueShock(2, rad(25)));
near("zero turn gives a Mach wave", deg(P.obliqueShock(2, 1e-7).beta), 30, 0.01);
for (let M = 1.05; M <= 5; M += 0.05)
    for (let t = 0.5; t < 45; t += 1.5) {
        const s = P.obliqueShock(M, rad(t));
        if (s) {
            near(`theta round trip ${M} ${t}`, deg(P.deflection(M, s.beta)), t, 1e-6);
            near("weak branch", s.beta <= P.maxDeflection(M).beta + 1e-9 ? 1 : 0, 1, 0);
        }
    }
// Expansion from Mach 1.5 to exactly Mach 2: the turn is the difference of the tabulated angles
const e = P.expansion(1.5, rad(26.3798 - 11.9052));
near("expansion M2", e.M2, 2, 1e-4);
near("expansion p", e.p, 0.1278 / 0.2724, 1e-3);
near("expansion T", e.T, 0.5556 / 0.6897, 1e-3);
// Critical Mach number: thin symmetric section with minimum low-speed Cp of -0.43
near("critical Mach", P.criticalMach(-0.43), 0.74, 0.01);
near("critical Cp at Mach 1", P.criticalCp(1), 0, 1e-12);
// Atmosphere and sound
near("sound speed at 15 C", P.soundSpeed(288.15), 340.3, 0.1);
near("ISA density at 5 km", P.atmosphere(5000).rho, 0.7364, 1e-3);
near("ISA pressure at 11 km", P.atmosphere(11000).p, 22632, 40);
near("air viscosity at 15 C", P.viscosity(288.15), 1.789e-5, 2e-8);
// Boundary layer shapes: no slip, smooth edge, and steeper wall gradient for turbulent flow
[P.LAMINAR, P.TURBULENT].forEach((q, i) => {
    near("no slip " + i, q.u(0), 0, 0);
    near("edge speed " + i, q.u(1), 1, 1e-12);
    let sum = 0;
    for (let k = 0; k < 20000; k++) sum += q.u((k + 0.5) / 20000) / 20000;
    near("integral " + i, q.f(1), sum, 1e-4);
});
near(
    "turbulent friction exceeds laminar",
    P.plate.turbulentFriction(1e6) > P.plate.laminarFriction(1e6) ? 1 : 0,
    1,
    0,
);
isNull("no shedding at Re 40", P.strouhal(40));
near("Strouhal at Re 1000", P.strouhal(1000), 0.21, 0.005);
near("Strouhal at Re 100", P.strouhal(100), 0.167, 0.003);
// Lifting line: an elliptic-like limit and the classic efficiency of a rectangular wing
const L = P.liftingLine({ aspect: 6, taper: 1, alpha: rad(5) });
near("rectangular AR 6 lift slope", L.CL / rad(5), 4.53, 0.06);
near("rectangular AR 6 efficiency", L.e, 0.953, 0.01);
near(
    "tapered wing is more efficient",
    P.liftingLine({ aspect: 6, taper: 0.4, alpha: rad(5) }).e > L.e ? 1 : 0,
    1,
    0,
);
near("induced drag identity", L.CDi, L.CL ** 2 / (Math.PI * 6 * L.e), 1e-12);
near("circulation is zero at the tip", L.circulation(1), 0, 1e-12);

// Thin biconvex section: no drag below Mach 1, Ackeret's 16/3 tau^2 / sqrt(M^2 - 1) above it.
const pressureDrag = (M, tau, n = 20000) => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const x = (i + 0.5) / n;
        sum += (2 * P.biconvex.cp(x, tau, M) * P.biconvex.slope(x, tau)) / n;
    }
    return sum;
};
near("subsonic biconvex section has no pressure drag", pressureDrag(0.6, 0.08), 0, 1e-9);
near("supersonic biconvex wave drag", pressureDrag(2, 0.08), P.biconvex.drag(0.08, 2), 1e-7);
near("biconvex wave drag at Mach sqrt 2", P.biconvex.drag(0.06, Math.SQRT2), (16 / 3) * 0.0036, 1e-12);
// Incompressible mid-chord value: u/U = 4 tau / pi, so Cp = -8 tau / pi.
near("biconvex mid-chord suction", P.biconvex.cp(0.5, 0.1, 0), -0.8 / Math.PI, 1e-12);
near("pipe Reynolds number is V D / nu", P.pipeReynolds(Math.PI * 1e-4, 0.02, 1e-6), 20000, 1e-6);

// Figures with their own calculation, loaded the way the pages load them.
const fs = require("node:fs"),
    path = require("node:path"),
    assets = path.join(__dirname, "../public/assets"),
    figures = {};
global.window = {
    KuttaPhysics: P,
    KuttaFigure: { define: (name, definition) => (figures[name] = definition) },
};
const run = (file) => new Function("window", fs.readFileSync(path.join(assets, file), "utf8"))(global.window);
["learn/draw.js", ...["section", "refine", "polar", "parcel", "traffic"].map((n) => `learn/figures/${n}.js`)].forEach(run);
const shown = (name, p, row) => parseFloat(figures[name].readouts(p)[row][1].replace("−", "-"));

// Ideal section: lift from circulation, thin-airfoil limits, and the center of pressure.
const flat = { show: "centers", alpha: 5, camber: 0, thickness: 0.1 };
near("thin section lift is 2 pi sin(alpha)", shown("section", flat, 0), 2 * Math.PI * Math.sin(rad(5)), 0.01);
near("thin section center of pressure", shown("section", { ...flat, thickness: 6 }, 1), 25, 1);
near(
    "camber moment, -pi f/c",
    shown("section", { show: "centers", alpha: 0, camber: 2, thickness: 6 }, 2),
    -Math.PI * 0.02,
    0.006,
);
near("no camber, no angle, no lift", shown("section", { ...flat, alpha: 0 }, 0), 0, 1e-9);

// Grid refinement: the observed order must match the scheme.
const error = (n, scheme) => figures.refine.solve(n, scheme).error;
near("second-order scheme", Math.log2(error(200, "central") / error(400, "central")), 2, 0.05);
near("first-order scheme", Math.log2(error(800, "upwind") / error(1600, "upwind")), 1, 0.05);

// Parcels keep their mass: the drawn area divided by the first area is one over the density ratio.
["shock", "fan"].forEach((kind) =>
    [
        [1.8, 8],
        [3, 20],
    ].forEach(([mach, turn]) => {
        const k = figures.parcel.solve({ mach, turn }),
            wave = kind === "shock" ? k.shock : k.fan;
        near(`${kind} parcel area at Mach ${mach}`, figures.parcel.areaRatio(k, kind) * wave.rho, 1, 0.02);
    }),
);
// Cars pass every point at the same rate, so spacing follows speed.
[0, 1].forEach((sight) => {
    const gap = figures.traffic.gap;
    near("traffic spacing follows speed", gap(0.99, sight) / gap(0.01, sight), 1 / figures.traffic.PACK, 0.02);
});

// The replayed predictions start at the same angle as the stored data.
["data/sections.js", "data/learn.js"].forEach(run);
const stored = Object.entries(global.window).find(([, v]) => v && v.meta && v.meta.alphas)[1];
near("first stored angle", stored.meta.alphas[0], -8, 0);
near(
    "stored angles per curve",
    global.window.KUTTA_LEARN.polars.naca2412[0].cl.length,
    stored.meta.alphas[1] - stored.meta.alphas[0] + 1,
    0,
);

console.log(`${count - failed} of ${count} physics checks passed`);
process.exit(failed ? 1 : 0);
