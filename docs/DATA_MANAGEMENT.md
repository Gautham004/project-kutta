# Data management

No airfoil database or external dataset is included in this foundation. Data ingestion and solver generation are future work.

## Planned record lifecycle

1. Acquire permitted source records and document access date, source, attribution, and redistribution terms.
2. Preserve the untouched original record.
3. Parse and normalize coordinates; validate finite values, ordering, closure, and geometry requirements.
4. Detect duplicate geometries using a documented canonicalization/hash procedure; retain source aliases.
5. Extract geometric properties with algorithm/version metadata.
6. Assign a stable identifier independent of display name.
7. Store validated records and their provenance.
8. Generate polars only with identified methods, versions, conditions, and status.
9. Export versioned, compressed datasets for local desktop use with coverage, checksums, and provenance.

Potential sources for future assessment: UIUC Airfoil Coordinates Database, AirfoilTools (subject to use/redistribution terms), analytical NACA definitions, published experiments, NASA technical reports, and user-imported coordinates. Public access alone does not grant redistribution rights. Do not scrape or download bulk data during Phase 1.

The desktop application owns database operations and engineering data use. Website demonstrations are curated, precomputed content and must not require browser-side engineering calculations or an operational airfoil database.

## Storage and distribution

Keep small, licensed fixtures and processing recipes in Git. Do not commit large generated polars or processed bundles. If bundles exceed reasonable source-repository size, publish manually versioned release assets or another free, durable download location; document checksums, compatible application version, source licenses, and retrieval instructions. Do not add mandatory cloud storage or paid infrastructure.

Predicted and experimental data must remain distinguishable in schema and UI. Preserve raw provenance through every transformation and never overwrite source records with normalized output.
