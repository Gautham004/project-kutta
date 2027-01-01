/* Textbook relations used by the Learn figures. They are for teaching only and are separate from the Kutta engine.
 * Unless a function says otherwise: calorically perfect gas, angles in radians, SI units.
 * Reference: NACA Report 1135. Tested by website/scripts/test_learn.cjs. */
(function () {
  "use strict";
  const GAMMA = 1.4,
    R_AIR = 287.053;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const soundSpeed = (temperature, g = GAMMA, R = R_AIR) => Math.sqrt(g * R * temperature);
  // Undefined below Mach 1, where no Mach wave exists.
  const machAngle = (M) => (M >= 1 ? Math.asin(1 / M) : null);

  // Static-to-total ratios for isentropic flow.
  function isentropic(M, g = GAMMA) {
    const T = 1 / (1 + ((g - 1) / 2) * M * M);
    return { T, p: Math.pow(T, g / (g - 1)), rho: Math.pow(T, 1 / (g - 1)) };
  }

  // Ratios are downstream over upstream. Only defined for supersonic upstream flow.
  function normalShock(M, g = GAMMA) {
    if (!(M > 1)) return null;
    const m = M * M,
      p = 1 + ((2 * g) / (g + 1)) * (m - 1),
      rho = ((g + 1) * m) / ((g - 1) * m + 2);
    const M2 = Math.sqrt((1 + ((g - 1) / 2) * m) / (g * m - (g - 1) / 2));
    const p0 = Math.pow(rho, g / (g - 1)) * Math.pow((g + 1) / (2 * g * m - (g - 1)), 1 / (g - 1));
    return { M2, p, rho, T: p / rho, p0 };
  }

  // Theta-beta-Mach relation: flow deflection produced by a shock at angle beta.
  function deflection(M, beta, g = GAMMA) {
    const m = M * M,
      s = Math.sin(beta);
    return Math.atan((2 / Math.tan(beta)) * ((m * s * s - 1) / (m * (g + Math.cos(2 * beta)) + 2)));
  }
  // Largest deflection with an attached shock, and the shock angle where it occurs (closed form).
  function maxDeflection(M, g = GAMMA) {
    if (!(M > 1)) return null;
    const m = M * M,
      k = (g + 1) / 4;
    const s = (k * m - 1 + Math.sqrt((g + 1) * (1 + ((g - 1) / 2) * m + ((g + 1) / 16) * m * m))) / (g * m);
    const beta = Math.asin(Math.sqrt(clamp(s, 0, 1)));
    return { beta, theta: deflection(M, beta, g) };
  }
  // Weak attached solution, or null when the shock detaches.
  function obliqueShock(M, theta, g = GAMMA) {
    const limit = maxDeflection(M, g);
    if (!limit || theta > limit.theta) return null;
    let low = machAngle(M),
      high = limit.beta;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      if (deflection(M, mid, g) < theta) low = mid;
      else high = mid;
    }
    const beta = (low + high) / 2,
      Mn1 = M * Math.sin(beta);
    if (Mn1 <= 1 + 1e-9) return { beta, Mn1: 1, M2: M, p: 1, rho: 1, T: 1, p0: 1 };
    const n = normalShock(Mn1, g);
    return { beta, Mn1, M2: n.M2 / Math.sin(beta - theta), p: n.p, rho: n.rho, T: n.T, p0: n.p0 };
  }

  // Prandtl-Meyer function and its inverse.
  function prandtlMeyer(M, g = GAMMA) {
    if (M < 1) return null;
    const k = Math.sqrt((g + 1) / (g - 1)),
      r = Math.sqrt(M * M - 1);
    return k * Math.atan(r / k) - Math.atan(r);
  }
  const maxPrandtlMeyer = (g = GAMMA) => (Math.PI / 2) * (Math.sqrt((g + 1) / (g - 1)) - 1);
  function machFromPrandtlMeyer(nu, g = GAMMA) {
    if (nu < 0 || nu >= maxPrandtlMeyer(g)) return null;
    let low = 1,
      high = 2;
    while (prandtlMeyer(high, g) < nu) high *= 2;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      if (prandtlMeyer(mid, g) < nu) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }
  // Isentropic turn away from the flow. Ratios are downstream over upstream.
  function expansion(M, theta, g = GAMMA) {
    if (!(M >= 1)) return null;
    const M2 = machFromPrandtlMeyer(prandtlMeyer(M, g) + theta, g);
    if (!M2) return null;
    const a = isentropic(M, g),
      b = isentropic(M2, g);
    return { M2, mu1: machAngle(M), mu2: machAngle(M2), p: b.p / a.p, rho: b.rho / a.rho, T: b.T / a.T };
  }

  // Pressure coefficient where local flow is sonic, and the Prandtl-Glauert estimate of the lowest one on a section.
  function criticalCp(M, g = GAMMA) {
    const ratio = Math.pow((1 + ((g - 1) / 2) * M * M) / (1 + (g - 1) / 2), g / (g - 1));
    return (2 / (g * M * M)) * (ratio - 1);
  }
  const glauert = (cp, M) => cp / Math.sqrt(1 - M * M);
  function criticalMach(cpMin, g = GAMMA) {
    let low = 0.05,
      high = 0.999;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      if (glauert(cpMin, mid) > criticalCp(mid, g)) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }

  /* Thin biconvex section, y = 2 tau x (1 - x) on each side, at zero lift. Linear theory: the Prandtl-Glauert rule below
   * Mach 1 and Ackeret's rule above it. Not valid close to Mach 1. Derivation and symmetry are checked in the tests. */
  const biconvex = {
    slope: (x, tau) => 2 * tau * (1 - 2 * x),
    cp: (x, tau, M) =>
      M > 1
        ? (2 * biconvex.slope(x, tau)) / Math.sqrt(M * M - 1)
        : ((-4 * tau) / Math.PI / Math.sqrt(1 - M * M)) * (2 + (1 - 2 * x) * Math.log(x / (1 - x))),
    drag: (tau, M) => (M > 1 ? (16 * tau * tau) / (3 * Math.sqrt(M * M - 1)) : 0),
  };
  // Reynolds number in a round pipe from the volume flow (m3/s), diameter (m) and kinematic viscosity (m2/s).
  const pipeReynolds = (flow, diameter, nu) => (4 * flow) / (Math.PI * diameter * nu);

  // International Standard Atmosphere below 11 km, Sutherland viscosity.
  function atmosphere(altitude) {
    const T = 288.15 - 0.0065 * clamp(altitude, 0, 11000);
    return {
      T,
      p: 101325 * Math.pow(T / 288.15, 5.25588),
      rho: 1.225 * Math.pow(T / 288.15, 4.25588),
      mu: viscosity(T),
      a: soundSpeed(T),
    };
  }
  const viscosity = (T) => (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4);

  /* Boundary layer velocity profiles, y in layer thicknesses. f is the integral of the profile. */
  const LAMINAR = {
    u: (e) => (e >= 1 ? 1 : 2 * e - 2 * e ** 3 + e ** 4),
    f: (e) => (e >= 1 ? 0.7 + e - 1 : e * e - e ** 4 / 2 + e ** 5 / 5),
  };
  const TURBULENT = {
    u: (e) => (e >= 1 ? 1 : Math.pow(Math.max(0, e), 1 / 7)),
    f: (e) => (e >= 1 ? 7 / 8 + e - 1 : (7 / 8) * Math.pow(Math.max(0, e), 8 / 7)),
  };
  // Flat-plate thickness (Blasius 99% and one-seventh power law) and mean friction coefficients.
  const plate = {
    laminar: (x, Re) => (5 * x) / Math.sqrt(Re),
    turbulent: (x, Re) => (0.37 * x) / Math.pow(Re, 0.2),
    laminarFriction: (Re) => 1.328 / Math.sqrt(Re),
    turbulentFriction: (Re) => 0.074 / Math.pow(Re, 0.2),
  };

  // Shedding frequency number of a circular cylinder, fitted by Roshko (NACA Report 1191). Null below the onset.
  function strouhal(Re) {
    if (Re < 48) return null;
    const low = 0.212 * (1 - 21.2 / Re),
      high = 0.212 * (1 - 12.7 / Re),
      t = clamp((Re - 150) / 150, 0, 1);
    return low + (high - low) * t;
  }

  /* Lifting-line theory for a straight, tapered, twisted wing (Fourier collocation, odd terms).
   * Returns the lift coefficient, span efficiency, and the distributions of circulation and section lift. */
  function liftingLine({ aspect, taper = 1, alpha, washout = 0, slope = 2 * Math.PI, terms = 24 }) {
    const n = terms,
      A = [],
      b = [],
      root = 2 / (aspect * (1 + taper)); // chords in spans
    const chord = (c) => root * (1 - (1 - taper) * Math.abs(c));
    for (let i = 1; i <= n; i++) {
      const t = (i * Math.PI) / (2 * n),
        s = Math.sin(t),
        m = (chord(Math.cos(t)) * slope) / 4;
      A.push(
        Array.from({ length: n }, (_, j) => {
          const k = 2 * j + 1;
          return Math.sin(k * t) * (k * m + s);
        }),
      );
      b.push(m * (alpha - washout * Math.abs(Math.cos(t))) * s);
    }
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < n; r++) {
        const q = A[r][c] / A[c][c];
        for (let k = c; k < n; k++) A[r][k] -= q * A[c][k];
        b[r] -= q * b[c];
      }
    }
    const a = new Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * a[k];
      a[r] = s / A[r][r];
    }
    const CL = Math.PI * aspect * a[0],
      delta = a.slice(1).reduce((s, v, i) => s + (2 * i + 3) * (v / a[0]) ** 2, 0);
    const circulation = (y) => {
      const t = Math.acos(clamp(y, -1, 1));
      return 2 * a.reduce((s, v, j) => s + v * Math.sin((2 * j + 1) * t), 0);
    };
    return {
      CL,
      e: 1 / (1 + delta),
      CDi: ((CL * CL) / (Math.PI * aspect)) * (1 + delta),
      circulation,
      sectionLift: (y) => (2 * circulation(y)) / chord(y),
      chord,
    };
  }

  const api = {
    GAMMA,
    R_AIR,
    clamp,
    soundSpeed,
    machAngle,
    isentropic,
    normalShock,
    deflection,
    maxDeflection,
    obliqueShock,
    prandtlMeyer,
    maxPrandtlMeyer,
    machFromPrandtlMeyer,
    expansion,
    criticalCp,
    glauert,
    criticalMach,
    biconvex,
    pipeReynolds,
    atmosphere,
    viscosity,
    LAMINAR,
    TURBULENT,
    plate,
    strouhal,
    liftingLine,
  };
  if (typeof module !== "undefined") module.exports = api;
  else window.KuttaPhysics = api;
})();
