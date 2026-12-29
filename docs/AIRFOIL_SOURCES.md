# Airfoil source registry

Registry version: **1**

Assessment date: **2026-12-29**

This registry distinguishes source discovery from permission verification.
Project Kutta did not acquire or bundle any external airfoil dataset for Phase
2B. Network name resolution was unavailable when the official pages were
checked, so terms, download mechanisms, inventories, and record-level notices
could not be verified. “Unverified” is not permission: automated acquisition
and redistribution remain disabled for those sources.

| Source / organization | Official URL | Formats and approximate size | Acquisition and access | License / attribution / redistribution | Data type and quality |
|---|---|---|---|---|---|
| UIUC Airfoil Coordinates Database — University of Illinois Urbana-Champaign, UIUC Applied Aerodynamics Group | <https://m-selig.ae.illinois.edu/ads.html> | Coordinate files are expected to be DAT-like; exact formats and inventory size were not verified. | The page was unreachable from this environment. No authorized bulk mechanism or automated-access rules were verified. | Terms, attribution requirements, and redistribution rights are **unverified**. Do not scrape, automate downloads, or bundle files until the applicable terms are checked. | Geometry collection. Some entries may have associated references or measurements, but no aerodynamic data are asserted for any particular file. Naming, sampling, and geometry quality may vary. |
| AirfoilTools — AirfoilTools | <https://airfoiltools.com/> | Site-dependent coordinate formats and dataset size were not verified. | The site was unreachable from this environment. No permitted bulk endpoint was verified. | Automated access, licensing, attribution, and redistribution terms are **unverified**. Do not scrape or bundle. | The site may present geometry and aerodynamic information; record-level provenance and experimental/predicted classification were not verified. |
| NASA Technical Reports Server — National Aeronautics and Space Administration | <https://ntrs.nasa.gov/> | Reports are documents, not a standardized coordinate dataset; inventory size for relevant reports was not verified. | The official URL is the report catalog. Specific download endpoints, API/bulk rules, and this environment's access were not verified. | A report's own notice and third-party material determine applicable use. No blanket permission to extract or redistribute report content is assumed. Attribute each report as its notice requires. | Reports can contain geometry, experimental measurements, predictions, or descriptions. Extracted geometry requires report-level interpretation and independent coordinate validation. |
| Analytical NACA four-digit definitions — National Advisory Committee for Aeronautics (NACA); local implementation by Project Kutta | <https://ntrs.nasa.gov/> (catalog entry point; no specific report was verified in this environment) | Generated Selig-style DAT text. Ten starter designations are documented in the airfoil database guide; no external dataset is downloaded. | Local deterministic generation from documented equations; no network access. | Project Kutta distributes its implementation under the repository license. No third-party coordinate files are included. Historical report provenance and report-specific rights should be reviewed before packaging associated source material. Generated geometry is attributed to Project Kutta's generator and is not measured data. | Analytical geometry only. Sampled metrics can differ from nominal NACA parameters because of finite resolution and piecewise-linear metric extraction. No aerodynamic coefficients are generated. |
| User-provided coordinates — supplied by the local user | User-selected local path | Existing parser supports Selig and Lednicer DAT coordinate layouts. No fixed size. | Explicit local file, directory, or ZIP import; no network request. | The user is responsible for lawful access. Attribution, license, reference, and dataset version may be supplied. Missing terms remain unknown and are not upgraded to permission. No automatic redistribution. | Geometry only unless the user separately supplies and identifies other data. Parser acceptance is a geometry check, not source verification or aerodynamic validation. |

## Enabled providers

The Python engine currently enables local DAT file, local directory, local ZIP,
and analytical NACA four-digit providers. ZIP members are read in memory and
never extracted. Archive traversal paths, symbolic links, oversized members,
and oversized archives are rejected. The remote UIUC, AirfoilTools, and NTRS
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
