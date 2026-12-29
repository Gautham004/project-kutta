# Instructions for coding agents

- Inspect existing code and repository instructions before editing; preserve user-created files and behavior.
- Work on one development phase at a time and keep changes scoped to that phase.
- Keep engineering calculations deterministic, reproducible, and separate from interface code.
- Use SI units internally and document assumptions and applicable operating ranges.
- Never invent aerodynamic coefficients, solver results, validation evidence, or dataset provenance.
- Do not silently extrapolate beyond supported analysis ranges; return a clear unsupported/invalid status.
- Distinguish measured data from predicted data and identify applicable solver, geometry, conditions, and source.
- Do not conflate aircraft-level coefficients with two-dimensional section coefficients.
- Add focused tests for engineering calculations and invalid or unsupported inputs.
- Update documentation when behavior, assumptions, or interfaces change.
- Avoid unnecessary dependencies and paid services; keep functionality offline where practical.
- Respect software, dataset, geometry, font, and visual-asset licenses.
- Keep the website limited to precomputed demonstrations, tutorials, Learn content, documentation, and download links.
- Keep all engineering calculations, ranking, database operations, and simulations in the desktop application; share schemas and verification fixtures between its UI and Python engine rather than duplicating calculations.
- Defer desktop packaging and Windows-specific testing until the project owner has access to their computer.
- Do not describe illustrative airflow as CFD or 2D section analysis as full-aircraft performance.
- Never merge or deploy changes automatically; obtain explicit authorization.
