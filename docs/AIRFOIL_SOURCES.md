# Airfoil source registry

Registry version: **2**

Assessment date: **2026-12-29**

This registry distinguishes source discovery, local acquisition, and
redistribution permission. Phase 2C verified the official UIUC catalog and
downloaded its publicly offered Selig ZIP for a local ingestion test.
The archive, coordinate files, SQLite database and full file manifest are not
bundled or redistributed. Automated remote acquisition remains disabled.

| Source / organization | Official URL | Formats and approximate size | Acquisition and access | License / attribution / redistribution | Data type and quality |
|---|---|---|---|---|---|
| UIUC Airfoil Coordinates Database — University of Illinois Urbana-Champaign, UIUC Applied Aerodynamics Group | <https://m-selig.ae.illinois.edu/ads/coord_database.html> | Public catalog lists approximately 1,739 files; official Selig-format ZIP dated December 28, 2026. | [Official ZIP](https://m-selig.ae.illinois.edu/ads/archives/coord_seligFmt.zip) downloaded once for isolated local testing; `import-uiuc` accepts a locally supplied copy. No automatic remote fetching. | Coordinate archive redistribution and automated acquisition terms not verified. Cite catalog and retain individual notices; no license assigned. | Geometry, not measured aerodynamic coefficients. Individual geometry quality and provenance vary. See [Phase 2C results](PHASE_2C_VALIDATION.md). |
| AirfoilTools — AirfoilTools | <https://airfoiltools.com/> | Site-dependent coordinate formats and dataset size were not verified. | The site was unreachable from this environment. No permitted bulk endpoint was verified. | Automated access, licensing, attribution, and redistribution terms are **unverified**. Do not scrape or bundle. | The site may present geometry and aerodynamic information; record-level provenance and experimental/predicted classification were not verified. |
| NASA Technical Reports Server — National Aeronautics and Space Administration | <https://ntrs.nasa.gov/> | Reports are documents, not a standardized coordinate dataset; inventory size for relevant reports was not verified. | The official URL is the report catalog. Specific download endpoints, API/bulk rules, and this environment's access were not verified. | A report's own notice and third-party material determine applicable use. No blanket permission to extract or redistribute report content is assumed. Attribute each report as its notice requires. | Reports can contain geometry, experimental measurements, predictions, or descriptions. Extracted geometry requires report-level interpretation and independent coordinate validation. |
| Analytical NACA four-digit definitions — National Advisory Committee for Aeronautics (NACA); local implementation by Project Kutta | <https://ntrs.nasa.gov/> (catalog entry point; no specific report was verified in this environment) | Generated Selig-style DAT text. Ten starter designations are documented in the airfoil database guide; no external dataset is downloaded. | Local deterministic generation from documented equations; no network access. | Project Kutta distributes its implementation under the repository license. No third-party coordinate files are included. Historical report provenance and report-specific rights should be reviewed before packaging associated source material. Generated geometry is attributed to Project Kutta's generator and is not measured data. | Analytical geometry only. Sampled metrics can differ from nominal NACA parameters because of finite resolution and piecewise-linear metric extraction. No aerodynamic coefficients are generated. |
| User-provided coordinates — supplied by the local user | User-selected local path | Existing parser supports Selig and Lednicer DAT coordinate layouts. No fixed size. | Explicit local file, directory, or ZIP import; no network request. | The user is responsible for lawful access. Attribution, license, reference, and dataset version may be supplied. Missing terms remain unknown and are not upgraded to permission. No automatic redistribution. | Geometry only unless the user separately supplies and identifies other data. Parser acceptance is a geometry check, not source verification or aerodynamic validation. |

## Enabled providers

The Python engine currently enables local DAT file, local directory, local ZIP,
analytical NACA four-digit providers, and a local UIUC archive provider. ZIP members are read in memory and
never extracted. Archive traversal paths, symbolic links, oversized members,
and oversized archives are rejected. Remote UIUC, AirfoilTools, and NTRS
providers are not enabled because automated acquisition and/or rights were not
verified. The provider interface is available for future authorized providers.

## Acquisition and distribution policy

1. Prefer an official, authorized bulk download and preserve its source URL,
   source version, original filename, exact coordinate text, acquisition date,
   checksum, attribution, and license notice.
2. Verify automation and redistribution rights independently. Public
   accessibility alone does not establish either permission.
3. Keep unverified data out of the repository, generated database, and release
   assets. Review any downloaded report or data file individually.
4. Do not claim that a source contains measured data unless its record
   documentation establishes that classification. Geometry is not an
   aerodynamic measurement.
5. Use `kutta airfoil sources` to inspect the registry shipped with the local
   engine. Source status changes require documented evidence and a reviewed
   registry update; a successful HTTP request is not sufficient evidence.

The source registry in `kutta_core.airfoils.providers` is descriptive metadata,
not a legal determination. External acquisition remains pending until verified
against the source's current official terms and specific dataset notices.

## Distinguish coordinate and experimental data terms

The [UIUC wind tunnel data page](https://m-selig.ae.illinois.edu/pd.html)
specifically discusses permissions and notice requirements for its Low-Speed
Airfoil Test program performance data. That statement is not a blanket
license for the separately maintained, multi-contributor coordinate archive.
The coordinate catalog explicitly offers a ZIP download, but its
redistribution terms were not located on the catalog or its FAQ. Keep the
test database private and use local acquisition; verify record-specific
notices and applicable terms before bundling anything.
