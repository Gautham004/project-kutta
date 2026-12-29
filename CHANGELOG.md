# Changelog

Notable changes to Project Kutta are documented here.

## Unreleased

- Established the initial repository and Python development foundation.
- Documented the desktop-first architecture and content-only project website.
- Added Phase 2A local airfoil coordinate parsing, geometry validation, versioned SQLite storage, provenance retention, and CLI commands.
- Added Phase 2B local DAT, directory, and safe in-memory ZIP ingestion with per-file outcomes, durable import sessions, dry-run validation, reports, statistics, and dataset manifests.
- Added deterministic analytical NACA four-digit geometry generation with configurable point count, spacing, and trailing-edge convention.
- Added schema version 3 provenance fields and import-session tables, plus an external source registry that keeps unverified remote acquisition disabled.
