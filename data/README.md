# Data and datasets

This directory is reserved for source records and validated aerodynamic data. No external database has been acquired or approved for redistribution.

Future ingestion must:

1. Acquire source data only where use and redistribution are permitted.
2. Preserve original records, source URLs, attribution, and license terms.
3. Parse and normalize coordinates to x/c and y/c, then validate geometry.
4. Detect duplicate geometries and extract properties.
5. Assign stable identifiers and store validated records.
6. Generate aerodynamic datasets with solver, version, conditions, provenance, and predicted/experimental classification.
7. Export compressed, versioned browser-compatible datasets.

Keep large generated polars and processed datasets out of Git. If they outgrow the repository, distribute versioned archives through a documented, free release/download mechanism with checksums and licensing metadata. Do not scrape sources or assume public availability permits redistribution.
