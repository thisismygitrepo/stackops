import hashlib
import io
import os
import shutil
import tarfile
import threading
from pathlib import Path
from typing import Final, Literal
from urllib.parse import unquote

from stackops.scripts.python.helpers.helpers_webui.constants import VENDOR_CACHE_FOLDER, VENDOR_DOWNLOAD_TIMEOUT_SECONDS

type NovncSource = Literal["system", "cached", "download"]

NOVNC_VERSION: Final[str] = "1.6.0"
NOVNC_ARCHIVE_URL: Final[str] = f"""https://github.com/novnc/noVNC/archive/refs/tags/v{NOVNC_VERSION}.tar.gz"""
NOVNC_ARCHIVE_SHA256: Final[str] = "5066103959ef4e9b10f37e5a148627360dd8414e4cf8a7db92bdbd022e728aaa"
NOVNC_ARCHIVE_PREFIX: Final[str] = f"""noVNC-{NOVNC_VERSION}/"""
NOVNC_SYSTEM_DIRS: Final[tuple[Path, ...]] = (
    Path("/usr/share/novnc"),
    Path("/usr/local/share/novnc"),
    Path("/opt/homebrew/share/novnc"),
    Path("/usr/share/webapps/novnc"),
)
NOVNC_ALLOWED_PREFIXES: Final[tuple[str, ...]] = ("core/", "vendor/pako/")
NOVNC_ALLOWED_SUFFIXES: Final[frozenset[str]] = frozenset({".js", ".mjs"})
NOVNC_REQUIRED_FILES: Final[tuple[str, ...]] = ("core/rfb.js", "vendor/pako/lib/zlib/deflate.js")

_DOWNLOAD_LOCK = threading.Lock()


def _is_valid_novnc_root(root: Path) -> bool:
    return root.is_dir() and all(root.joinpath(rel).is_file() for rel in NOVNC_REQUIRED_FILES)


def _novnc_cache_dir() -> Path:
    xdg_cache_home = os.environ.get("XDG_CACHE_HOME", "")
    cache_root = Path(xdg_cache_home).expanduser() if xdg_cache_home != "" else Path.home().joinpath(".cache")
    return cache_root.joinpath("stackops", VENDOR_CACHE_FOLDER, f"""novnc-{NOVNC_VERSION}""")


def _find_system_novnc() -> Path | None:
    for candidate in NOVNC_SYSTEM_DIRS:
        if _is_valid_novnc_root(root=candidate):
            return candidate
    return None


def describe_novnc_source() -> NovncSource:
    if _find_system_novnc() is not None:
        return "system"
    if _is_valid_novnc_root(root=_novnc_cache_dir()):
        return "cached"
    return "download"


def _extract_novnc_archive(archive_bytes: bytes, destination: Path) -> None:
    digest = hashlib.sha256(archive_bytes).hexdigest()
    if digest != NOVNC_ARCHIVE_SHA256:
        raise ValueError(f"""Downloaded noVNC archive does not match its pinned SHA-256 (got {digest}).""")
    destination.parent.mkdir(parents=True, exist_ok=True)
    staging = destination.with_name(f"""{destination.name}.{os.getpid()}.{threading.get_ident()}.part""")
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True, exist_ok=True)
    try:
        with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as archive:
            for member in archive.getmembers():
                if not member.isfile() or not member.name.startswith(NOVNC_ARCHIVE_PREFIX):
                    continue
                relative = member.name.removeprefix(NOVNC_ARCHIVE_PREFIX)
                if not relative.startswith(NOVNC_ALLOWED_PREFIXES):
                    continue
                if ".." in Path(relative).parts:
                    continue
                extracted = archive.extractfile(member)
                if extracted is None:
                    continue
                target = staging.joinpath(relative)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(extracted.read())
        if not _is_valid_novnc_root(root=staging):
            raise ValueError("Extracted noVNC archive is missing required core files.")
        if destination.exists():
            shutil.rmtree(staging)
        else:
            staging.replace(destination)
    except Exception:
        if staging.exists():
            shutil.rmtree(staging, ignore_errors=True)
        raise


def resolve_novnc_root() -> Path:
    system_root = _find_system_novnc()
    if system_root is not None:
        return system_root
    cache_dir = _novnc_cache_dir()
    if _is_valid_novnc_root(root=cache_dir):
        return cache_dir
    with _DOWNLOAD_LOCK:
        if _is_valid_novnc_root(root=cache_dir):
            return cache_dir
        import requests

        response = requests.get(NOVNC_ARCHIVE_URL, timeout=VENDOR_DOWNLOAD_TIMEOUT_SECONDS)
        response.raise_for_status()
        _extract_novnc_archive(archive_bytes=response.content, destination=cache_dir)
        return cache_dir


def sanitize_novnc_subpath(subpath: str) -> str | None:
    if subpath == "":
        return None
    for candidate in (subpath, unquote(subpath)):
        if candidate.startswith("/") or "\\" in candidate or "\x00" in candidate:
            return None
        if any(segment in ("", ".", "..") for segment in candidate.split("/")):
            return None
    if not subpath.startswith(NOVNC_ALLOWED_PREFIXES):
        return None
    if Path(subpath).suffix.lower() not in NOVNC_ALLOWED_SUFFIXES:
        return None
    return subpath


def resolve_novnc_file(subpath: str) -> Path | None:
    clean = sanitize_novnc_subpath(subpath=subpath)
    if clean is None:
        return None
    root = resolve_novnc_root().resolve()
    candidate = root.joinpath(clean).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return None
    return candidate if candidate.is_file() else None
