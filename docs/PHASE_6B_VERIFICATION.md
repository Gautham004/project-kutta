# Phase 6B — Low-Reynolds-number experiments and sensitivity

**Screen failed; model validity remains not established.** Phase 6B extends
[Phase 6A](PHASE_6_VERIFICATION.md) using two cambered sections from an
independent wind-tunnel program, and separately investigates the original lift
bias. The work is local, reproducible, and does not change the solver or
ranking engine. The thresholds and diagnostic variants were fixed before
evaluation; results are not calibrated against these measurements.

## 1. Independent low-speed reference

Data were produced under the **UIUC Low-Speed Airfoil Test program**:
M. S. Selig et al., *Summary of Low-Speed Airfoil Data*, Volume 2.
See the [official data page](https://m-selig.ae.illinois.edu/pd.html) and
[Volume 2](https://m-selig.ae.illinois.edu/uiuc_lsat/Low-Speed-Airfoil-Data-V2.pdf),
section 4.5 and figures beginning at 5.45 and 5.49. The publication describes
the clean NACA 2414/2415 cases and explains the influence of laminar separation
bubbles. The program's model survey also identifies different surface finishes;
the exact measured contours and surface characteristics are not reproduced.

The official download directory was inaccessible in this environment. Two
independent public mirrors supplied byte-identical copies of the files;
their headers identify the airfoil, builder, clean configuration, measured
average Reynolds number, source run, and data-reduction program. The tabulated
rows have not been independently checked against all original tables or the
official archive. The official page states that the data were revised in 1998;
these file headers identify the FORMAT compilation date in 1997.

| File | Pinned Git blob | SHA-256 |
| --- | --- | --- |
| NACA2414.DRG | `0e20737b32814481ec266507974428f2f82b4639` | `19db30f70ef27e8f14d9ac033cee382d2f311c8e3693b92809b0c2a8a422e090` |
| NACA2415.DRG | `22b7c6ec5e7d358c66584f82b977a44cb29d6fba` | `b499cccc2eb097fbb778e75f7e7e3b2be93ff457a08e695650e396e52424e19f` |

Pinned mirror 1: [NACA2414.DRG](https://github.com/neel542/airfoil-research/blob/0245d11d57aa6f1b58d283d600b38aa231f9e788/data/uiuc_lsat/vol2/NACA2414.DRG),
[NACA2415.DRG](https://github.com/neel542/airfoil-research/blob/0245d11d57aa6f1b58d283d600b38aa231f9e788/data/uiuc_lsat/vol2/NACA2415.DRG).
Pinned mirror 2: [NACA2414.DRG](https://github.com/ThomasDavid0/AircraftDesign/blob/3e6d358cdd57bef00ef249fdaf2eea3fc6f9b3a3/src/acdesign/data/uiuc/NACA2414.DRG),
[NACA2415.DRG](https://github.com/ThomasDavid0/AircraftDesign/blob/3e6d358cdd57bef00ef249fdaf2eea3fc6f9b3a3/src/acdesign/data/uiuc/NACA2415.DRG).

The source permits use with specified redistribution conditions, including
the license, copyright notice and LSAT Manifesto. We have not assembled and
verified the complete required distribution package; raw files remain under
ignored `data/raw/`, **not in Git**. Only the provenance and derived aggregate
findings are committed. The script is offline and requires user-supplied files
that match the checksums exactly. The source data, any local reports containing
them, and redistribution terms remain separate from Kutta's code license.

## 2. Fixed comparison protocol

| Setting | Value |
| --- | --- |
| Model | NeuralFoil large; adapter v1 |
| Sections | Analytical NACA 2414 and 2415; generator v2, open TE, 201 cosine points per surface |
| Data layout | DRG paired Cl and Cd at the same measured angle, no pairing with separate LFT sweeps |
| Reynolds | Recorded average for each series; nominal groups 60k, 100k, 200k, 300k |
| Mach | 0.0 (incompressible approximation; exact Mach not supplied in DRG) |
| Transition | Free on both surfaces, Ncrit=9 (assumption; not measured) |
| Scope | Re >= 100,000 and -4.1 <= alpha <= 12 degrees |
| Lift tolerance | Absolute Cl error <= 0.05 |
| Drag tolerance | Absolute Cd error <= 0.002 |
| Coverage | All scoped rows must return SUCCESS and meet both exploratory tolerances |

Same thresholds as Phase 6A, chosen for comparison rather than representing
experimental uncertainty. The lower nominal 60k group is excluded by the
existing solver envelope; all measurements remain in the local JSON. The
four spanwise drag values are preserved as reported; they are not converted
to an uncertainty estimate. The file reports average Reynolds rather than
per-point conditions. No interpolation is used for coefficient residuals.

## 3. Actual recorded results

Run on Python 3.12.16, NeuralFoil 0.4.10, NumPy 2.6.0, large model, adapter v1.

| Section | Scoped | Both pass | Cl passes | Cd passes | Cl MAE | Cd MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NACA 2414 | 30 | 3 | 3 | 25 | 0.11811 | 0.001148 |
| NACA 2415 | 30 | 8 | 9 | 20 | 0.07134 | 0.001939 |
| Total | 60 | 11 | 12 | 45 | 0.09473 | 0.001544 |

All 60 scoped predictions returned SUCCESS; 28 of 88 measured observations
were excluded (22 below supported Re and six outside the angle screen).
The overall screen failed. Signed lift bias was +0.11811 and +0.06006
respectively, and signed drag bias was +0.000070 and -0.001763. Every scoped
prediction carried the low-Reynolds warning, with the nominal 100k group also
outside upstream published accuracy conditions. These data do not establish
validity at low Re, even though the solver can evaluate the inputs.

| Section and nominal Re | Cl RMSE | Cd RMSE | Both pass / scoped |
| --- | ---: | ---: | ---: |
| 2414 / 100k | 0.14143 | 0.001817 | 2/10 |
| 2414 / 200k | 0.11492 | 0.001481 | 1/10 |
| 2414 / 300k | 0.11990 | 0.001117 | 0/10 |
| 2415 / 100k | 0.10829 | 0.003955 | 0/10 |
| 2415 / 200k | 0.07125 | 0.001889 | 3/10 |
| 2415 / 300k | 0.04927 | 0.001625 | 5/10 |

The nominal analytical contours and assumed flow environment do not match
the tested physical models exactly. Especially at low Reynolds number, the
transition/separation-bubble behavior and model finish can strongly affect
the measured polar. The differences cannot be assigned solely to the solver.

## 4. Drag-only ranking sensitivity

For each nominal 100k, 200k and 300k group, compare the two sections at
target Cl = 0.3, 0.6, 0.9. Interpolate Cd linearly between adjacent samples
on the initial rising Cl branch, independently for measured and predicted
series, with no extrapolation or bridging unusable predictions. Treat a
difference of at most one drag count (0.0001) as indifferent. This band is
a project choice, not measurement uncertainty. The two experimental series
in a nominal group have slightly differing average Reynolds numbers; the
comparison does not correct those differences. It is not the full Phase 5
mission-weighted ranking, which also considers non-drag metrics.

| Nominal group | Cl=0.3 | Cl=0.6 | Cl=0.9 |
| --- | --- | --- | --- |
| 100k | Agreement | Agreement | Agreement |
| 200k | Agreement | Agreement | Agreement |
| 300k | Agreement | Opposite ordering | Opposite ordering |

The measured and predicted lower-drag section agreed in **7/9 cases**.
At 300k and target Cl of 0.6 and 0.9, the measured-interpolated preference
was NACA 2415 while the predicted-interpolated preference was NACA 2414.
The observed drag differences are small, and no quantified experimental
uncertainty is available to establish statistical significance. This is
evidence that preliminary drag-only ordering can change with prediction
error, not a claim that one section is universally better.

## 5. Investigating the NACA 0012 lift discrepancy

Re-use the original Phase 6A dataset solely for one-factor-at-a-time model
sensitivity. No variant is selected for production or described as
independently validated. All cases use the same 29 scoped observations,
nominal Re=6M, Mach=0.15, and Ncrit=9.

| Variant | Usable | Both pass | Cl MAE | Cd MAE | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| Open TE, 5% trip (baseline) | 29 | 20 | 0.03836 | 0.000194 | Failed |
| Closed TE, 5% trip | 29 | 29 | 0.01093 | 0.000183 | Passed screen |
| Open TE, 2% trip | 11 | 11 | 0.01138 | 0.000241 | Incomplete |
| Open TE, free transition | 29 | 5 | 0.03415 | 0.002251 | Failed |

The closed trailing edge reduced the original lift MAE by approximately 72%
and all scoped points met the original screening thresholds. This suggests
geometry representation deserves investigation, but the variant is **not**
evidence that the actual wind-tunnel geometry was closed. The 2% trip
variant returned 18 low-confidence results, so the metrics for its remaining
11 predictions are not directly comparable to the full-coverage cases.
Free transition underpredicted drag, consistent with transition assumptions
being consequential. These variants reuse the same data; they do not replace
the Phase 6A baseline or change any production solver setup.

## 6. Reproduce locally

From repository root with the optional solver installed:

```sh
python -m pip install -e "./engine[aero,dev]"
# Obtain the two exact .DRG files from the sources above and place them in
# data/raw/uiuc-lsat/ (ignored by Git).
python verification/benchmarks/experimental_extension.py \
    --uiuc-dir data/raw/uiuc-lsat --output uiuc-report.json
python verification/benchmarks/experimental_extension.py \
    --ladson-sensitivity --output ladson-sensitivity.json
```

Exit 0 means complete scoped coverage, not that the empirical screen passed.
Exit 2 means input/output error or incomplete coverage, including an
incomplete diagnostic variant. The sensitivity run above returns 2
because the 2% trip case has low confidence; it still writes the full JSON
report. Reports contain measured data; do not redistribute UIUC reports
without satisfying the source terms. Unit tests use synthetic fixtures and
the existing bundled NASA comparison; CI does not fetch external files.

## 7. Applicability and remaining work

- The existing adapter accepts Re >= 100k and low subsonic conditions within
  its documented numerical input limits. This is **not a validated accuracy
  envelope**. No lower-Re predictions are made for the 60k data.
- With measured geometry, source-specific roughness/transition metadata and
  uncertainty, repeat comparisons against more disparate airfoils and
  independent cases. The current examples are two closely related cambered
  sections and one symmetric section; they cannot justify generalized claims.
- Add verified XFOIL comparisons and investigate the measured model geometry
  and transition conditions. Do not use confidence as an accuracy bound.
- Extend ranking robustness analysis to full mission weights, constraints,
  and measured uncertainties where available. Phase 7 can build versioned
  datasets of clearly labeled predictions, but not validated performance.
