from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypeAlias

from stackops.utils.schemas.config.browser_types import BrowserName

DeclutterTargetKind: TypeAlias = Literal["cache", "temporary", "site_cache"]


@dataclass(frozen=True, slots=True)
class DeclutteredTarget:
    path: Path
    relative_label: str
    size_bytes: int
    file_count: int
    kind: DeclutterTargetKind


@dataclass(frozen=True, slots=True)
class RemainingFolderSummary:
    relative_label: str
    size_bytes: int


@dataclass(frozen=True, slots=True)
class BrowserProfileDeclutterResult:
    browser: BrowserName
    profile_path: Path
    dry_run: bool
    deep: bool
    removed_targets: tuple[DeclutteredTarget, ...]
    removed_paths: tuple[Path, ...]
    skipped_active_temporary_paths: tuple[Path, ...]
    deep_reclaimable_bytes: int
    largest_remaining: tuple[RemainingFolderSummary, ...]
    size_before_bytes: int
    size_after_bytes: int
    recovered_bytes: int
    removed_file_count: int


@dataclass(frozen=True, slots=True)
class DeclutterLockWaitEvent:
    pass


@dataclass(frozen=True, slots=True)
class DeclutterProcessCheckEvent:
    browser: BrowserName
    profile_count: int


@dataclass(frozen=True, slots=True)
class DeclutterProfileStartEvent:
    profile_index: int
    profile_count: int
    profile_name: str


@dataclass(frozen=True, slots=True)
class DeclutterScanProgressEvent:
    profile_name: str
    target_count: int
    scanned_files: int
    scanned_bytes: int


@dataclass(frozen=True, slots=True)
class DeclutterDeleteStartEvent:
    profile_name: str
    target_count: int
    total_files: int
    total_bytes: int


@dataclass(frozen=True, slots=True)
class DeclutterDeleteProgressEvent:
    profile_name: str
    current_label: str
    deleted_files: int
    total_files: int
    deleted_bytes: int
    total_bytes: int


@dataclass(frozen=True, slots=True)
class DeclutterMeasureProgressEvent:
    profile_name: str
    scanned_files: int
    scanned_bytes: int


@dataclass(frozen=True, slots=True)
class DeclutterProfileDoneEvent:
    profile_index: int
    profile_count: int
    result: BrowserProfileDeclutterResult


DeclutterProgressEvent: TypeAlias = (
    DeclutterLockWaitEvent
    | DeclutterProcessCheckEvent
    | DeclutterProfileStartEvent
    | DeclutterScanProgressEvent
    | DeclutterDeleteStartEvent
    | DeclutterDeleteProgressEvent
    | DeclutterMeasureProgressEvent
    | DeclutterProfileDoneEvent
)
DeclutterProgressCallback: TypeAlias = Callable[[DeclutterProgressEvent], None]
