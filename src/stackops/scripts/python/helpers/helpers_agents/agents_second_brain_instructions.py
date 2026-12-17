from datetime import date
from pathlib import Path

from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle import (
    DamagedText,
    MarkedText,
    UnmarkedText,
    beside_path,
    compose_block_file,
    read_block,
    read_bundled_files,
    text_hash,
    write_text_in_place,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_bundle_constants import (
    BLOCK_BEGIN,
    BLOCK_END,
    BLOCK_FILE,
    ITEM_STATE,
    LAYOUT,
    LAYOUT_WITHOUT_RECORD,
    OWN_HEADING,
    STATES_A_RUN_CHANGES,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_instruction_models import (
    InstructionsReport,
    ItemPlan,
    ItemReport,
    LayoutReport,
)
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_migration_until_2027_12 import KNOWN_EARLIER_TEXTS, migrate_alerts_file
from stackops.scripts.python.helpers.helpers_agents.agents_second_brain_record import (
    InstallRecord,
    RecordProblem,
    read_install_record,
    write_install_record,
)
from stackops.version import get_stackops_version


def _plan_unmarked(*, shipped: str, old_text: str, apply: bool) -> ItemPlan:
    lines = old_text.split("\n")
    rest: str | None = None
    for line_count, known_hash in KNOWN_EARLIER_TEXTS[BLOCK_FILE]:
        if len(lines) >= line_count and text_hash(text="".join(f"""{line}\n""" for line in lines[:line_count])) == known_hash:
            rest = "\n".join(lines[line_count:])
            break
    after = f"""\n{old_text}""" if rest is None else rest
    if OWN_HEADING not in after.split("\n"):
        after = f"""\n{OWN_HEADING}\n""" if after.strip() == "" else f"""{after.rstrip("\n")}\n\n{OWN_HEADING}\n"""
    return ItemPlan(
        path=BLOCK_FILE,
        state="unmarked",
        action="added" if rest is None else "adopted",
        note=(
            ""
            if rest is not None
            else f"""{BLOCK_FILE} had no StackOps part, so it was put above your text. Check that your text below it does not repeat it."""
            if apply
            else f"""{BLOCK_FILE} has no StackOps part. A run puts it above your text and changes none of your text."""
        ),
        text=compose_block_file(before="", shipped=shipped, after=after),
        beside_text=None,
        drops_beside=False,
    )


def _plan_item(*, relative_path: str, shipped: str, on_disk: str | None, base: str | None, overwrite: bool, apply: bool) -> ItemPlan:
    if on_disk is None:
        new_text = shipped if relative_path != BLOCK_FILE else compose_block_file(before="", shipped=shipped, after=f"""\n{OWN_HEADING}\n""")
        return ItemPlan(path=relative_path, state="missing", action="created", note="", text=new_text, beside_text=None, drops_beside=False)
    current, replaced = on_disk, shipped
    if relative_path == BLOCK_FILE:
        block = read_block(text=on_disk)
        match block:
            case DamagedText():
                return ItemPlan(
                    path=relative_path, state="damaged", action="refused", text=None, beside_text=None, drops_beside=False,
                    note=(
                        f"""{BLOCK_FILE} is left alone, because {block.reason}. Put one line {BLOCK_BEGIN} before the StackOps part """
                        f"""and one line {BLOCK_END} after it, then run the command again."""
                    ),
                )
            case UnmarkedText():
                return _plan_unmarked(shipped=shipped, old_text=block.text, apply=apply)
            case MarkedText():
                current, replaced = block.block, compose_block_file(before=block.before, shipped=shipped, after=block.after)

    shipped_hash, current_hash = text_hash(text=shipped), text_hash(text=current)
    known_earlier = {known_hash for _line_count, known_hash in KNOWN_EARLIER_TEXTS.get(relative_path, ())}
    state: ITEM_STATE
    if current_hash == shipped_hash:
        state = "current"
    elif base is None:
        state = "behind" if current_hash in known_earlier else "conflict"
    elif current_hash == base:
        state = "behind"
    else:
        state = "edited" if shipped_hash == base else "conflict"

    if state == "current":
        return ItemPlan(path=relative_path, state=state, action="unchanged", note="", text=None, beside_text=None, drops_beside=False)
    if state == "behind":
        return ItemPlan(path=relative_path, state=state, action="updated", note="", text=replaced, beside_text=None, drops_beside=False)
    if overwrite:
        return ItemPlan(path=relative_path, state=state, action="overwritten", note="", text=replaced, beside_text=None, drops_beside=True)
    if state == "edited":
        return ItemPlan(path=relative_path, state=state, action="kept", note="", text=None, beside_text=None, drops_beside=False)
    what = f"""the StackOps part of {relative_path}""" if relative_path == BLOCK_FILE else relative_path
    beside = beside_path(relative_path=relative_path)
    return ItemPlan(
        path=relative_path, state=state, action="offered", text=None, beside_text=shipped, drops_beside=False,
        note=(
            f"""You changed {what} and StackOps ships a newer text. Yours is kept and the new one is beside it as {beside}. Merge what you want, then delete that file."""
            if apply
            else f"""You changed {what} and StackOps ships a newer text. A run keeps yours and writes the new one beside it as {beside}."""
        ),
    )


def inspect_instructions(*, second_brain_root: Path, overwrite: bool, apply: bool, today: date) -> InstructionsReport | RecordProblem:
    exists = second_brain_root.is_dir()
    record = read_install_record(second_brain_root=second_brain_root)
    bases: dict[str, str]
    installed_by: str | None
    installed_layout: int
    match record:
        case RecordProblem():
            return record
        case InstallRecord():
            bases, installed_by, installed_layout = record.files, record.stackops, record.layout
        case None:
            bases, installed_by, installed_layout = {}, None, LAYOUT_WITHOUT_RECORD
    bundled = read_bundled_files()
    plans: list[ItemPlan] = []
    for relative_path in sorted(bundled, key=lambda shipped_path: (shipped_path != BLOCK_FILE, shipped_path)):
        target = second_brain_root.joinpath(relative_path)
        on_disk = target.read_bytes().decode("utf-8") if target.exists() else None
        plans.append(
            _plan_item(
                relative_path=relative_path, shipped=bundled[relative_path], on_disk=on_disk, base=bases.get(relative_path), overwrite=overwrite, apply=apply
            )
        )

    if apply:
        second_brain_root.mkdir(parents=True, exist_ok=True)
        for plan in plans:
            beside = second_brain_root.joinpath(beside_path(relative_path=plan.path))
            if plan.text is not None:
                write_text_in_place(path=second_brain_root.joinpath(plan.path), text=plan.text)
            if plan.beside_text is not None:
                write_text_in_place(path=beside, text=plan.beside_text)
            if plan.drops_beside and beside.exists():
                beside.unlink()
    migrations = [migrate_alerts_file(second_brain_root=second_brain_root, apply=apply, today=today)]

    update_available = (
        any(plan.state in STATES_A_RUN_CHANGES for plan in plans) or any(migration.pending for migration in migrations) or installed_layout < LAYOUT
    )
    if apply:
        installed_hashes = {path: installed_hash for path, installed_hash in bases.items() if path in bundled}
        installed_hashes.update({plan.path: text_hash(text=bundled[plan.path]) for plan in plans if plan.action != "refused"})
        write_install_record(
            second_brain_root=second_brain_root, record=InstallRecord(layout=LAYOUT, stackops=get_stackops_version(), files=installed_hashes)
        )
        after_run = inspect_instructions(second_brain_root=second_brain_root, overwrite=False, apply=False, today=today)
        match after_run:
            case RecordProblem():
                return after_run
            case InstructionsReport():
                update_available = after_run.update_available

    items = [
        ItemReport(
            path=plan.path,
            state=plan.state,
            action=plan.action,
            beside=beside_path(relative_path=plan.path) if second_brain_root.joinpath(beside_path(relative_path=plan.path)).exists() else None,
            note=plan.note,
        )
        for plan in plans
    ]
    return InstructionsReport(
        root=second_brain_root,
        exists=exists,
        applied=apply,
        stackops=get_stackops_version(),
        installed_by=installed_by,
        layout=LayoutReport(installed=installed_layout, current=LAYOUT),
        update_available=update_available,
        items=items,
        migrations=migrations,
    )
