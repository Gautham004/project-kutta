"""Offline source providers for airfoil coordinate records."""

from __future__ import annotations

import hashlib
import stat
import struct
import zipfile
import zlib
from collections.abc import Iterator
from dataclasses import dataclass, replace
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
    max_total_uncompressed_size = 512 * 1024 * 1024
    max_member_count = 10000
    max_central_directory_size = 16 * 1024 * 1024

    def __init__(self, archive: str | Path):
        self.archive = Path(archive)

    @property
    def configuration(self) -> dict[str, int | str]:
        return {
            "max_member_size": self.max_member_size,
            "max_archive_size": self.max_archive_size,
            "max_total_uncompressed_size": self.max_total_uncompressed_size,
            "max_member_count": self.max_member_count,
            "max_central_directory_size": self.max_central_directory_size,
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
                    acquisition_error=(
                        f"archive exceeds {self.max_archive_size} byte limit"
                    ),
                )
                return
            member_count, central_directory_size = self._archive_summary()
            if member_count > self.max_member_count:
                yield _record(
                    self.provider_id,
                    self.archive.name,
                    b"",
                    str(self.archive),
                    None,
                    acquisition_error=(
                        f"archive contains more than {self.max_member_count} members"
                    ),
                )
                return
            if central_directory_size > self.max_central_directory_size:
                yield _record(
                    self.provider_id,
                    self.archive.name,
                    b"",
                    str(self.archive),
                    None,
                    acquisition_error=(
                        "archive central directory exceeds "
                        f"{self.max_central_directory_size} byte limit"
                    ),
                )
                return
            with zipfile.ZipFile(self.archive) as source:
                members = source.infolist()
                total_size = sum(
                    member.file_size for member in members if not member.is_dir()
                )
                if total_size > self.max_total_uncompressed_size:
                    yield _record(
                        self.provider_id,
                        self.archive.name,
                        b"",
                        str(self.archive),
                        None,
                        acquisition_error=(
                            "archive exceeds "
                            f"{self.max_total_uncompressed_size} byte total "
                            "uncompressed size limit"
                        ),
                    )
                    return
                for member in sorted(members, key=lambda item: item.filename):
                    if member.is_dir() or not member.filename.casefold().endswith(
                        ".dat"
                    ):
                        if not member.is_dir():
                            yield _record(
                                self.provider_id,
                                member.filename,
                                b"",
                                f"{self.archive}!{member.filename}",
                                None,
                                acquisition_error=(
                                    "unsupported archive member type; expected .dat"
                                ),
                            )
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
                        NotImplementedError,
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
        except (OSError, struct.error, zipfile.BadZipFile) as error:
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
            return f"archive member exceeds {self.max_member_size} byte limit"
        return None

    def _archive_summary(self) -> tuple[int, int]:
        """Read ZIP footer metadata before ZipFile materializes member objects."""
        file_size = self.archive.stat().st_size
        tail_size = min(file_size, 65557)
        with self.archive.open("rb") as stream:
            stream.seek(file_size - tail_size)
            tail = stream.read(tail_size)
            eocd_index = tail.rfind(b"PK\x05\x06")
            if eocd_index < 0:
                raise zipfile.BadZipFile("ZIP end-of-central-directory record missing")
            eocd = struct.unpack_from("<4s4H2LH", tail, eocd_index)
            disk_number, central_disk = eocd[1], eocd[2]
            member_count, central_directory_size, central_offset = (
                eocd[4],
                eocd[5],
                eocd[6],
            )
            if member_count > self.max_member_count:
                return member_count, central_directory_size
            if disk_number or central_disk:
                raise zipfile.BadZipFile("multi-disk ZIP archives are unsupported")
            if central_directory_size == 0xFFFFFFFF:
                locator_index = eocd_index - 20
                if (
                    locator_index < 0
                    or tail[locator_index : locator_index + 4] != b"PK\x06\x07"
                ):
                    raise zipfile.BadZipFile("ZIP64 locator is missing")
                locator = struct.unpack_from("<4sLQL", tail, locator_index)
                zip64_offset = locator[2]
                stream.seek(zip64_offset)
                zip64 = struct.unpack("<4sQ2H2L4Q", stream.read(56))
                if zip64[0] != b"PK\x06\x06":
                    raise zipfile.BadZipFile("ZIP64 end record is invalid")
                member_count = zip64[7]
                central_directory_size = zip64[8]
                central_offset = zip64[9]
            if central_directory_size > self.max_central_directory_size:
                return member_count, central_directory_size
            stream.seek(central_offset)
            central_directory = stream.read(central_directory_size)
            if len(central_directory) != central_directory_size:
                raise zipfile.BadZipFile("ZIP central directory is truncated")
            actual_count = 0
            position = 0
            while position < len(central_directory):
                if central_directory[position : position + 4] != b"PK\x01\x02":
                    raise zipfile.BadZipFile("ZIP central directory is malformed")
                header = struct.unpack_from("<4s6H3L5H2L", central_directory, position)
                filename_size, extra_size, comment_size = header[10:13]
                position += 46 + filename_size + extra_size + comment_size
                if position > len(central_directory):
                    raise zipfile.BadZipFile("ZIP central directory entry is truncated")
                actual_count += 1
                if actual_count > self.max_member_count:
                    return actual_count, central_directory_size
            if actual_count != member_count:
                raise zipfile.BadZipFile(
                    "ZIP member count does not match central directory"
                )
            return actual_count, central_directory_size


UIUC_CATALOG_URL = "https://m-selig.ae.illinois.edu/ads/coord_database.html"
UIUC_ARCHIVE_URL = "https://m-selig.ae.illinois.edu/ads/archives/coord_seligFmt.zip"
SOURCE_REGISTRY_VERSION = "2"


class UiucArchiveProvider(LocalZipProvider):
    """User-supplied official UIUC archive; never fetches or redistributes data."""

    provider_id = "uiuc-local-archive"

    def __init__(self, archive: str | Path):
        super().__init__(archive)
        if self.archive.stat().st_size > self.max_archive_size:
            raise ValueError("UIUC archive exceeds local ZIP size limit")
        with self.archive.open("rb") as stream:
            self.archive_sha256 = hashlib.file_digest(stream, "sha256").hexdigest()
        self.dataset_version = f"sha256:{self.archive_sha256}"

    @property
    def configuration(self) -> dict[str, int | str]:
        return {
            **super().configuration,
            "catalog_url": UIUC_CATALOG_URL,
            "archive_url": UIUC_ARCHIVE_URL,
            "archive_sha256": self.archive_sha256,
            "origin": "user-supplied archive; origin not authenticated",
        }

    def records(self) -> Iterator[SourceRecord]:
        for record in super().records():
            yield replace(
                record,
                source_reference=UIUC_ARCHIVE_URL,
                attribution="UIUC Airfoil Coordinates Database; original authors vary",
                dataset_version=self.dataset_version,
            )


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
        UIUC_CATALOG_URL,
        "Official Selig-style DAT ZIP; individual files may vary",
        "Approximately 1,739 according to catalog (2026-12-29)",
        f"Official user-downloadable ZIP: {UIUC_ARCHIVE_URL}",
        "Local import only; origin is user asserted, not authenticated",
        "Coordinate archive redistribution terms unverified; do not bundle",
        "Preserve catalog citation and record-specific notices",
        "Naming, sampling, and coordinate quality vary; validate each file",
        "No automatic remote acquisition; local archive import enabled",
        "Unverified for coordinate archive; do not redistribute",
        "Geometry collection, not verified aerodynamic measurements",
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
