from dataclasses import dataclass
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import ITEM_ACTION, ITEM_STATE, MIGRATION_ACTION


@dataclass(frozen=True, slots=True)
class ItemPlan:
    path: str
    state: ITEM_STATE
    action: ITEM_ACTION
    note: str
    text: str | None
    beside_text: str | None
    drops_beside: bool


@dataclass(frozen=True, slots=True)
class ItemReport:
    path: str
    state: ITEM_STATE
    action: ITEM_ACTION
    beside: str | None
    note: str


@dataclass(frozen=True, slots=True)
class MigrationReport:
    id: str
    pending: bool
    action: MIGRATION_ACTION
    note: str


@dataclass(frozen=True, slots=True)
class LayoutReport:
    installed: int
    current: int


@dataclass(frozen=True, slots=True)
class InstructionsReport:
    root: Path
    exists: bool
    applied: bool
    stackops: str
    installed_by: str | None
    layout: LayoutReport
    update_available: bool
    items: list[ItemReport]
    migrations: list[MigrationReport]
