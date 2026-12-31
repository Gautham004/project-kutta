/* Classroom formulas for the Learn page: closed-form textbook models that respond to the sliders.
 * They describe ideal flow, not a real section, and are never used for a prediction, a score or a ranking. */
(function () {
  "use strict";
  // International Standard Atmosphere below 11 km, with Sutherland viscosity.
  function atmosphere(altitude) {
    const T = 288.15 - 0.0065 * altitude;
    return {
      density: 1.225 * Math.pow(T / 288.15, 4.25588),
      viscosity: (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4),
      sound: Math.sqrt(1.4 * 287.053 * T),
    };
  }
  // Pohlhausen's quartic laminar profile and the one-seventh power law.
  const heights = Array.from({ length: 41 }, (_, i) => Math.pow(i / 40, 2.5));
  const laminar = (gradient) =>
    heights.map((e) => [2 * e - 2 * e ** 3 + e ** 4 + (gradient / 6) * e * (1 - e) ** 3, e]);
  const turbulent = () => heights.map((e) => [Math.pow(e, 1 / 7), e]);
  // Prandtl-Glauert factor for subsonic lift.
  const compressibility = (mach) => 1 / Math.sqrt(1 - mach * mach);
  window.KuttaTeaching = { atmosphere, laminar, turbulent, compressibility };
})();
