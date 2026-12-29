# Data and datasets

This directory is reserved for source records and validated aerodynamic data. Phase 2C tested a publicly offered UIUC coordinate archive locally; no external database is approved for redistribution. Keep the downloaded data and generated database outside Git. See [verification results](../docs/PHASE_2C_VALIDATION.md).

Future ingestion must:

1. Acquire source data only where local use is permitted; verify redistribution rights separately before sharing it.
2. Preserve original records, source URLs, attribution, and license terms.
3. Parse and normalize coordinates to x/c and y/c, then validate geometry.
4. Detect duplicate geometries and extract properties.
5. Assign stable identifiers and store validated records.
6. Generate aerodynamic datasets with solver, version, conditions, provenance, and predicted/experimental classification.
7. Export compressed, versioned datasets for local desktop use.

Keep large generated polars and processed datasets out of Git. If they outgrow the repository, distribute versioned archives for the desktop application through a documented, free release/download mechanism with checksums and licensing metadata. Website demonstrations are separately curated, precomputed content; they are not browser-side analysis datasets or an interactive engineering database. Do not scrape sources or assume public availability permits redistribution.
