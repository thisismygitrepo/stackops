import hashlib
import os
import platform
import stat
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Literal, assert_never

from stackops.utils.path_core import delete_path
from stackops.utils.schemas.installer.installer_types import CPU_ARCHITECTURES, OPERATING_SYSTEMS
from stackops.utils.source_of_truth import INSTALL_TMP_DIR


ANDROID_REPOSITORY_BASE_URL: Final[str] = "https://dl.google.com/android/repository/"
ANDROID_REPOSITORY_XML_URL: Final[str] = f"""{ANDROID_REPOSITORY_BASE_URL}repository2-3.xml"""
ANDROID_REPOSITORY_TIMEOUT_SECONDS: Final[int] = 30
CHANNEL_NAME_TO_MAX_LEVEL: Final[dict[str, int]] = {"stable": 0, "beta": 1, "dev": 2, "canary": 3}
CHANNEL_ID_TO_LEVEL: Final[dict[str, int]] = {"channel-0": 0, "channel-1": 1, "channel-2": 2, "channel-3": 3}
ANDROID_PACKAGE_KIND = Literal["platform-tools", "cmdline-tools"]


@dataclass(frozen=True, slots=True)
class AndroidSdkArchive:
    package_path: str
    version: str
    revision_key: tuple[int, int, int]
    channel_id: str
    url: str
    sha1: str


def resolve_android_sdk_root() -> Path:
    for env_name in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        configured = os.environ.get(env_name, "").strip()
        if configured != "":
            return Path(configured).expanduser().resolve()
    match platform.system():
        case "Linux":
            return Path.home().joinpath("Android", "Sdk")
        case "Darwin":
            return Path.home().joinpath("Library", "Android", "sdk")
        case "Windows":
            local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
            base_dir = Path(local_app_data) if local_app_data != "" else Path.home().joinpath("AppData", "Local")
            return base_dir.joinpath("Android", "Sdk")
        case unsupported_os:
            raise NotImplementedError(f"""Android SDK is not supported on {unsupported_os}.""")


def fetch_android_repository_xml(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=ANDROID_REPOSITORY_TIMEOUT_SECONDS) as response:
        data: bytes = response.read()
    return data


def _google_host_os(operating_system: OPERATING_SYSTEMS) -> str:
    match operating_system:
        case "linux":
            return "linux"
        case "darwin":
            return "macosx"
        case "windows":
            return "windows"
        case _:
            assert_never(operating_system)


def _google_host_arch(architecture: CPU_ARCHITECTURES) -> str:
    match architecture:
        case "amd64":
            return "x64"
        case "arm64":
            return "aarch64"
        case _:
            assert_never(architecture)


def _parse_revision(package_element: ET.Element) -> tuple[str, tuple[int, int, int]]:
    revision = package_element.find("revision")
    if revision is None:
        raise ValueError("Missing <revision> in Android SDK repository entry.")
    major = int(revision.findtext("major", "0"))
    minor = int(revision.findtext("minor", "0"))
    micro = int(revision.findtext("micro", "0"))
    return f"""{major}.{minor}.{micro}""", (major, minor, micro)


def _select_host_archive(package_element: ET.Element, target_os: str, target_arch: str) -> tuple[str, str] | None:
    exact_match: tuple[str, str] | None = None
    generic_match: tuple[str, str] | None = None
    for archive in package_element.findall("archives/archive"):
        if archive.findtext("host-os") != target_os:
            continue
        url = archive.findtext("complete/url")
        sha1 = archive.findtext("complete/checksum")
        if url is None or sha1 is None:
            continue
        host_arch = archive.findtext("host-arch")
        resolved_url = url if url.startswith(("https://", "http://")) else f"""{ANDROID_REPOSITORY_BASE_URL}{url}"""
        if host_arch == target_arch:
            exact_match = (resolved_url, sha1)
        elif host_arch is None:
            generic_match = (resolved_url, sha1)
    return exact_match if exact_match is not None else generic_match


def _collect_archives(
    xml_bytes: bytes,
    package_kind: ANDROID_PACKAGE_KIND,
    operating_system: OPERATING_SYSTEMS,
    architecture: CPU_ARCHITECTURES,
) -> list[AndroidSdkArchive]:
    root = ET.fromstring(xml_bytes)
    target_os = _google_host_os(operating_system=operating_system)
    target_arch = _google_host_arch(architecture=architecture)
    archives: list[AndroidSdkArchive] = []
    for package_element in root.findall(".//remotePackage"):
        package_path = package_element.attrib.get("path", "")
        matches_kind = (
            package_path == "platform-tools"
            if package_kind == "platform-tools"
            else package_path.startswith("cmdline-tools;")
        )
        if not matches_kind:
            continue
        channel_element = package_element.find("channelRef")
        channel_id = channel_element.attrib.get("ref", "channel-0") if channel_element is not None else "channel-0"
        selected = _select_host_archive(package_element=package_element, target_os=target_os, target_arch=target_arch)
        if selected is None:
            continue
        version_text, revision_key = _parse_revision(package_element=package_element)
        archives.append(
            AndroidSdkArchive(
                package_path=package_path,
                version=version_text,
                revision_key=revision_key,
                channel_id=channel_id,
                url=selected[0],
                sha1=selected[1],
            )
        )
    return archives


def _version_matches(archive: AndroidSdkArchive, normalized_request: str) -> bool:
    if archive.version == normalized_request:
        return True
    if archive.revision_key[2] == 0 and f"""{archive.revision_key[0]}.{archive.revision_key[1]}""" == normalized_request:
        return True
    if archive.package_path.startswith("cmdline-tools;"):
        suffix = archive.package_path.removeprefix("cmdline-tools;")
        if suffix.casefold() == normalized_request.casefold():
            return True
    return False


def resolve_android_sdk_archive(
    xml_bytes: bytes,
    package_kind: ANDROID_PACKAGE_KIND,
    operating_system: OPERATING_SYSTEMS,
    architecture: CPU_ARCHITECTURES,
    requested_version: str | None,
) -> AndroidSdkArchive:
    archives = _collect_archives(
        xml_bytes=xml_bytes,
        package_kind=package_kind,
        operating_system=operating_system,
        architecture=architecture,
    )
    if len(archives) == 0:
        raise ValueError(f"""No {package_kind} archive found for {operating_system}/{architecture} in Android SDK repository.""")

    normalized_request = "stable" if requested_version is None or requested_version.strip() == "" else requested_version.strip()
    lowered_request = normalized_request.casefold()
    if lowered_request == "latest":
        lowered_request = "stable"

    if lowered_request in CHANNEL_NAME_TO_MAX_LEVEL:
        max_channel_level = CHANNEL_NAME_TO_MAX_LEVEL[lowered_request]
        eligible = [
            archive for archive in archives if CHANNEL_ID_TO_LEVEL.get(archive.channel_id, 99) <= max_channel_level
        ]
        if len(eligible) == 0:
            raise ValueError(f"""No {package_kind} archive found for channel '{lowered_request}'.""")
        return max(
            eligible,
            key=lambda candidate: (
                candidate.revision_key,
                candidate.package_path == "cmdline-tools;latest",
                "-alpha" not in candidate.package_path,
                CHANNEL_ID_TO_LEVEL.get(candidate.channel_id, -1),
            ),
        )

    stripped_version = normalized_request.removeprefix("r").removeprefix("v")
    exact_matches = [archive for archive in archives if _version_matches(archive=archive, normalized_request=stripped_version)]
    if len(exact_matches) == 0:
        available = ", ".join(f"""{item.package_path}@{item.version} ({item.channel_id})""" for item in sorted(archives, key=lambda a: a.revision_key))
        raise ValueError(f"""Requested {package_kind} version '{requested_version}' not found. Available: {available}""")
    return max(exact_matches, key=lambda candidate: (candidate.revision_key, "-alpha" not in candidate.package_path))


def _extract_zip_preserving_permissions(zip_path: Path, destination_dir: Path) -> None:
    resolved_destination = destination_dir.resolve()
    with zipfile.ZipFile(zip_path) as archive:
        for member in archive.infolist():
            member_path = destination_dir.joinpath(member.filename)
            resolved_parent = member_path.parent.resolve()
            if not resolved_parent.is_relative_to(resolved_destination):
                raise ValueError(f"""Unsafe archive path outside extraction root: {member.filename}""")
            if member.is_dir():
                member_path.mkdir(parents=True, exist_ok=True)
                continue
            member_path.parent.mkdir(parents=True, exist_ok=True)
            unix_mode_full = member.external_attr >> 16
            if stat.S_ISLNK(unix_mode_full) and platform.system() != "Windows":
                link_target = archive.read(member).decode("utf-8")
                resolved_target = member_path.parent.joinpath(link_target).resolve()
                if not resolved_target.is_relative_to(resolved_destination):
                    raise ValueError(f"""Unsafe archive symlink target outside extraction root: {member.filename} -> {link_target}""")
                member_path.unlink(missing_ok=True)
                member_path.symlink_to(link_target)
                continue
            if not member_path.resolve().is_relative_to(resolved_destination):
                raise ValueError(f"""Unsafe archive path outside extraction root: {member.filename}""")
            with archive.open(member, "r") as source_stream, member_path.open("wb") as target_stream:
                while chunk := source_stream.read(1024 * 1024):
                    target_stream.write(chunk)
            unix_mode = unix_mode_full & 0o777
            if unix_mode != 0 and platform.system() != "Windows":
                member_path.chmod(unix_mode)


def download_and_extract_android_archive(archive: AndroidSdkArchive) -> Path:
    INSTALL_TMP_DIR.mkdir(parents=True, exist_ok=True)
    staging_dir = Path(tempfile.mkdtemp(prefix=f"""stackops-{archive.package_path.replace(";", "-")}-""", dir=INSTALL_TMP_DIR))
    zip_path = staging_dir.joinpath(Path(archive.url).name)
    extract_dir = staging_dir.joinpath("extracted")
    try:
        print(f"""⬇️  Downloading {archive.package_path} {archive.version} ({archive.channel_id}) from {archive.url}""")
        hasher = hashlib.sha1()
        with urllib.request.urlopen(archive.url, timeout=ANDROID_REPOSITORY_TIMEOUT_SECONDS) as response, zip_path.open("wb") as handle:
            while chunk := response.read(1024 * 1024):
                hasher.update(chunk)
                handle.write(chunk)
        actual_sha1 = hasher.hexdigest()
        if actual_sha1.casefold() != archive.sha1.casefold():
            raise ValueError(f"""SHA-1 mismatch for {archive.url}: expected {archive.sha1}, got {actual_sha1}""")
        extract_dir.mkdir(parents=True, exist_ok=True)
        _extract_zip_preserving_permissions(zip_path=zip_path, destination_dir=extract_dir)
        zip_path.unlink(missing_ok=True)
        return staging_dir
    except Exception:
        delete_path(staging_dir, verbose=False)
        raise
