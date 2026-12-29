"""Offline source providers for airfoil coordinate records."""

from __future__ import annotations

import hashlib
import stat
import zipfile
import zlib
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Protocol


@dataclass(frozen=True)
class SourceRecord:
    """Acquired coordinate content with source-level provenance."""

    designation: str
    provider_id: str
    original_filename: str
    raw_content: bytes
    source_reference: str | None
    attribution: str | None
    license_name: str | None
    acquired_at: str
    checksum: str
    dataset_version: str | None = None
    coordinate_format: str = "auto"
    acquisition_error: str | None = None


class SourceProvider(Protocol):
    """Provider contract; coordinate parsing and storage stay downstream."""

    provider_id: str
    dataset_version: str | None

    def records(self) -> Iterator[SourceRecord]: ...


def _record(
    provider_id: str,
    filename: str,
    content: bytes,
    source_reference: str | None,
    dataset_version: str | None,
    *,
    coordinate_format: str = "auto",
    acquisition_error: str | None = None,
) -> SourceRecord:
    designation = Path(filename).stem or filename
    try:
        for line in content.decode("utf-8-sig").splitlines():
            candidate = line.strip()
            if not candidate or candidate.startswith(("#", ";", "!")):
                continue
            parts = candidate.split()
            if len(parts) == 2:
                try:
                    float(parts[0])
                    float(parts[1])
                except ValueError:
                    designation = candidate
            else:
                designation = candidate
            break
    except UnicodeDecodeError:
        pass
    return SourceRecord(
        designation=designation,
        provider_id=provider_id,
        original_filename=filename,
        raw_content=content,
        source_reference=source_reference,
        attribution=None,
        license_name=None,
        acquired_at=datetime.now(UTC)
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z"),
        checksum=hashlib.sha256(content).hexdigest(),
        dataset_version=dataset_version,
        coordinate_format=coordinate_format,
        acquisition_error=acquisition_error,
    )


class LocalDatProvider:
    provider_id = "local-dat"
    dataset_version = None

    def __init__(self, path: str | Path, *, coordinate_format: str = "auto"):
        self.path = Path(path)
        self.coordinate_format = coordinate_format

    @property
    def configuration(self) -> dict[str, str]:
        return {"coordinate_format": self.coordinate_format}

    def records(self) -> Iterator[SourceRecord]:
        try:
            content = self.path.read_bytes()
        except OSError as error:
            yield _record(
                self.provider_id,
                self.path.name,
                b"",
                str(self.path),
                None,
                acquisition_error=f"cannot read file: {error}",
            )
            return
        yield _record(
            self.provider_id,
            self.path.name,
            content,
            str(self.path),
            None,
            coordinate_format=self.coordinate_format,
        )


class LocalDirectoryProvider:
    provider_id = "local-directory"
    dataset_version = None

    def __init__(self, directory: str | Path, *, recursive: bool = False):
        self.directory = Path(directory)
        self.recursive = recursive

    @property
    def configuration(self) -> dict[str, bool]:
        return {"recursive": self.recursive}

    def records(self) -> Iterator[SourceRecord]:
        if not self.directory.is_dir():
            yield _record(
                self.provider_id,
                self.directory.name or str(self.directory),
                b"",
                str(self.directory),
                None,
                acquisition_error="input path is not a directory",
            )
            return
        candidates = (
            self.directory.rglob("*") if self.recursive else self.directory.iterdir()
        )
        for path in sorted(candidates):
            if not path.is_file() or path.suffix.casefold() != ".dat":
                continue
            try:
                path.resolve().relative_to(self.directory.resolve())
                content = path.read_bytes()
                relative_name = path.relative_to(self.directory).as_posix()
                yield _record(
                    self.provider_id,
                    relative_name,
                    content,
                    str(path),
                    None,
                )
            except (OSError, ValueError) as error:
                yield _record(
                    self.provider_id,
                    path.name,
                    b"",
                    str(path),
                    None,
                    acquisition_error=f"cannot read file: {error}",
                )


class LocalZipProvider:
    provider_id = "local-zip"
    dataset_version = None
    max_member_size = 16 * 1024 * 1024
    max_archive_size = 256 * 1024 * 1024

    def __init__(self, archive: str | Path):
        self.archive = Path(archive)

    @property
    def configuration(self) -> dict[str, int]:
        return {
            "max_member_size": self.max_member_size,
            "max_archive_size": self.max_archive_size,
        }

    def records(self) -> Iterator[SourceRecord]:
        try:
            if self.archive.stat().st_size > self.max_archive_size:
                yield _record(
                    self.provider_id,
                    self.archive.name,
                    b"",
                    str(self.archive),
                    None,
                    acquisition_error="archive exceeds 256 MiB limit",
                )
                return
            with zipfile.ZipFile(self.archive) as source:
                for member in sorted(source.infolist(), key=lambda item: item.filename):
                    if member.is_dir() or not member.filename.casefold().endswith(
                        ".dat"
                    ):
                        continue
                    unsafe_reason = self._unsafe_member_reason(member)
                    if unsafe_reason:
                        yield _record(
                            self.provider_id,
                            member.filename,
                            b"",
                            f"{self.archive}!{member.filename}",
                            None,
                            acquisition_error=unsafe_reason,
                        )
                        continue
                    try:
                        content = source.read(member)
                    except (
                        OSError,
                        RuntimeError,
                        EOFError,
                        zlib.error,
                        zipfile.BadZipFile,
                    ) as error:
                        yield _record(
                            self.provider_id,
                            member.filename,
                            b"",
                            f"{self.archive}!{member.filename}",
                            None,
                            acquisition_error=f"cannot read archive member: {error}",
                        )
                        continue
                    yield _record(
                        self.provider_id,
                        member.filename,
                        content,
                        f"{self.archive}!{member.filename}",
                        None,
                    )
        except (OSError, zipfile.BadZipFile) as error:
            yield _record(
                self.provider_id,
                self.archive.name,
                b"",
                str(self.archive),
                None,
                acquisition_error=f"cannot read ZIP archive: {error}",
            )

    def _unsafe_member_reason(self, member: zipfile.ZipInfo) -> str | None:
        posix_name = PurePosixPath(member.filename)
        windows_name = PureWindowsPath(member.filename)
        if (
            posix_name.is_absolute()
            or windows_name.is_absolute()
            or windows_name.drive
            or ".." in posix_name.parts
            or ".." in windows_name.parts
        ):
            return "unsafe archive path"
        if stat.S_ISLNK(member.external_attr >> 16):
            return "symbolic links are not accepted in ZIP archives"
        if member.file_size > self.max_member_size:
            return "archive member exceeds 16 MiB limit"
        return None


@dataclass(frozen=True)
class SourceDescriptor:
    source_id: str
    organization: str
    url: str
    coordinate_formats: str
    approximate_size: str
    download_mechanism: str
    restrictions: str
    licensing: str
    attribution: str
    quality_limits: str
    automated_acquisition: str
    redistribution: str
    data_types: str


SOURCE_REGISTRY = (
    SourceDescriptor(
        "uiuc",
        "University of Illinois Urbana-Champaign, UIUC Applied Aerodynamics Group",
        "https://m-selig.ae.illinois.edu/ads.html",
        "Coordinate files (DAT variants; exact inventory not checked)",
        "Not verified",
        "Website-listed files; bulk mechanism not verified in this environment",
        "Terms and access conditions not verified",
        "Unverified; do not bundle or redistribute",
        "Not verified",
        "User-contributed files may vary in naming, sampling, and quality",
        "Not verified; no automated provider enabled",
        "Not verified; no redistribution",
        "Geometry collection; associated aerodynamic data not asserted",
    ),
    SourceDescriptor(
        "airfoiltools",
        "AirfoilTools",
        "https://airfoiltools.com/",
        "Site-dependent coordinate downloads; exact formats not verified",
        "Not verified",
        (
            "Individual downloads may be exposed by the site; no authorized bulk "
            "mechanism verified"
        ),
        "Terms and automated access rules not verified",
        "Unverified; do not scrape or bundle",
        "Not verified",
        "Not independently assessed",
        "Not verified; disabled",
        "Not verified; no redistribution",
        "Site may combine geometry and aerodynamic data; specific records not assessed",
    ),
    SourceDescriptor(
        "ntrs",
        "NASA Technical Reports Server",
        "https://ntrs.nasa.gov/",
        "Report documents, not a standardized airfoil coordinate format",
        "Not verified",
        "Official report search/download service; API/bulk terms not verified",
        "Document-specific notices and third-party material may apply",
        "Unverified per report; no blanket redistribution assumption",
        "Follow the individual report's notice",
        "Geometry must be extracted and independently checked against each report",
        "Not verified for automated report acquisition; disabled",
        "Only where report-specific terms permit",
        "Published reports can contain geometry, experimental data, or predicted data",
    ),
    SourceDescriptor(
        "naca-4digit",
        "Analytical NACA four-digit definitions (implementation in Project Kutta)",
        "https://ntrs.nasa.gov/",
        "Generated Selig-style DAT text",
        "Ten documented starter designations; not an external dataset",
        "Generated locally from documented equations",
        "No external files acquired",
        (
            "Implementation is original project code; underlying historical "
            "reports need source-specific review"
        ),
        "Record as analytically generated, not measured",
        (
            "Sampled coordinates yield approximate metrics that differ from "
            "nominal parameters"
        ),
        "Local generation permitted",
        "Project code license applies; external source data are not bundled",
        "Geometry only",
    ),
    SourceDescriptor(
        "user-provided",
        "User-provided files",
        "User-supplied local path",
        "Selig or Lednicer DAT supported by existing parser",
        "Unbounded; supplied by user",
        "Local file, directory, or ZIP archive",
        "User is responsible for lawful access and use",
        "Captured from user input when supplied; missing values remain unknown",
        "Captured from user input when supplied",
        "Validated by the existing coordinate parser and geometry checks",
        "Local import only",
        "Not automatically redistributed",
        "Geometry; aerodynamic evidence is not inferred",
    ),
)


def source_registry() -> list[dict[str, str]]:
    """Return source entries suitable for CLI output."""
    return [
        {field: str(value) for field, value in vars(source).items()}
        for source in SOURCE_REGISTRY
    ]
