# Data management

Phase 2A adds a local SQLite airfoil geometry database and DAT import commands
to `kutta_core`. No external airfoil dataset is included or fetched. The user
supplies coordinate files and provenance values; source acquisition and
redistribution checks are deferred to Phase 2B.

## Planned record lifecycle

1. Import a user-supplied DAT file and record its format, source, attribution, license, reference, and identifier when known.
2. Preserve source-specific raw coordinates in row order and original units.
3. Parse Selig or Lednicer coordinates; normalize geometry and reject invalid ordering, crossing, zero thickness, or rotated chord coordinates.
4. Detect duplicate normalized geometries using the documented canonicalization/hash procedure; retain all names, source records, and raw inputs.
5. Extract maximum thickness and camber with their chordwise positions.
6. Store canonical geometry and provenance in the versioned SQLite schema.
7. Generate polars only with identified methods, versions, conditions, and status (future phase).
8. Export versioned, compressed datasets for local desktop use with coverage, checksums, and provenance (future phase).

Potential sources for future assessment: UIUC Airfoil Coordinates Database, AirfoilTools (subject to use/redistribution terms), analytical NACA definitions, published experiments, NASA technical reports, and user-imported coordinates. Public access alone does not grant redistribution rights. Do not scrape or download bulk data during Phase 1.

The desktop application owns database operations and engineering data use. Website demonstrations are curated, precomputed content and must not require browser-side engineering calculations or an operational airfoil database.

The current schema is version 2. Migration code upgrades the previous
unversioned Phase 2A schema and preserves its names, raw coordinates, geometry,
source metadata, license, attribution, and import timestamp. Canonical
normalized geometry is stored once per geometry ID; each source record retains
its own original raw coordinate rows.

## Storage and distribution

Keep small, licensed fixtures and processing recipes in Git. Do not commit large generated polars or processed bundles. If bundles exceed reasonable source-repository size, publish manually versioned release assets or another free, durable download location; document checksums, compatible application version, source licenses, and retrieval instructions. Do not add mandatory cloud storage or paid infrastructure.

Predicted and experimental data must remain distinguishable in schema and UI. Preserve raw provenance through every transformation and never overwrite source records with normalized output.
