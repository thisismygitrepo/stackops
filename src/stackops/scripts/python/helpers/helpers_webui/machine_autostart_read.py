import platform
import shutil

from stackops.scripts.python.helpers.helpers_utils.autostart import collect_autostart_entries
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_constants import (
    DESKTOP_FILE_SOURCE,
    EVERY_ACCOUNT_SOURCE_STARTS,
    RUN_KEY_SOURCE,
    STARTUP_FOLDER_SOURCE,
    SYSTEMD_RUNNING_FOLDER,
    SYSTEMD_SOURCE,
)
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_linux import read_linux_own_entries, read_linux_system_units
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_macos import read_macos
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_model import StartupCount, StartupEntry, StartupPicture, StartupProblem
from stackops.scripts.python.helpers.helpers_webui.machine_autostart_windows import read_windows_own_entries


# Linux and Windows: the command's own list, with the entries the page can switch read again by the page itself, since the command says
# too little about them: what starts for the person alone, named by `own_sources`, and on Linux the services of the computer itself,
# named by `switched_boot_sources`, which the administrator switches. They are told apart by the name the command lists them under.
# The rest stays as the command gives it: what it does not say about an entry (its file, whether it runs now) is left empty, and it has no
# switch. Of those, what starts at sign-in is taken to be the person's own unless its name says it is there for every account. On Windows
# what is there for every account takes an administrator, whom the page has no way to ask there; on Linux what is left is a line of a boot
# table or the old boot script, which has no switch at all.
def _listed_picture(system: str, own_entries: list[StartupEntry], own_sources: tuple[str, ...], switched_boot_sources: tuple[str, ...]) -> StartupPicture:
    entries: list[StartupEntry] = []
    for entry in collect_autostart_entries():
        if (entry.scope == "login" and entry.source in own_sources) or (entry.scope == "boot" and entry.source in switched_boot_sources):
            continue
        every_account = entry.scope == "boot" or entry.source.startswith(EVERY_ACCOUNT_SOURCE_STARTS)
        entries.append(
            StartupEntry(
                id=f"""listed:{entry.source}:{entry.scope}:{entry.name}""",
                kind="listed",
                name=entry.name,
                title=entry.name.removesuffix(".service"),
                description=entry.description,
                category=entry.category,
                scope=entry.scope,
                source=entry.source,
                stock=entry.stock,
                whose="system" if entry.stock else "apps" if every_account else "yours",
                owner="",
                enabled=True,
                manner="always",
                triggers=[],
                program="",
                file="",
                live="unknown",
                pid=None,
                last_exit=None,
                actions=[],
                lock="system" if entry.stock else "administrator" if every_account and system == "Windows" else "no_switch",
                admin=False,
            )
        )
    return StartupPicture(platform=system, entries=[*entries, *own_entries], notes=[])


# Everything that starts on its own, or why it cannot be told. A system the command has no reader for is `unsupported`, and so is a Linux
# system that systemd does not run, whether or not the program is there; a reader that stopped halfway is `failed`, with what it said.
def read_startup() -> StartupPicture | StartupProblem:
    system = platform.system()
    try:
        match system:
            case "Darwin":
                return read_macos()
            case "Linux" if shutil.which("systemctl") is None or not SYSTEMD_RUNNING_FOLDER.is_dir():
                return StartupProblem(reason="unsupported", message="This system does not use systemd, which is where StackOps looks for what starts on its own.")
            case "Linux":
                return _listed_picture(
                    system=system, own_entries=[*read_linux_system_units(), *read_linux_own_entries()],
                    own_sources=(SYSTEMD_SOURCE, DESKTOP_FILE_SOURCE), switched_boot_sources=(SYSTEMD_SOURCE,),
                )
            case "Windows":
                return _listed_picture(system=system, own_entries=read_windows_own_entries(), own_sources=(RUN_KEY_SOURCE, STARTUP_FOLDER_SOURCE), switched_boot_sources=())
            case _:
                return StartupProblem(reason="unsupported", message=f"""StackOps does not know where {system or "this system"} keeps what starts on its own.""")
    except RuntimeError as error:
        return StartupProblem(reason="failed", message=str(error))


# The same list, counted, so the Machine page need not be sent a thousand entries to say one line about them.
def count_startup() -> StartupCount | StartupProblem:
    picture = read_startup()
    match picture:
        case StartupProblem():
            return picture
        case _:
            own = [entry for entry in picture["entries"] if not entry["stock"]]
            return StartupCount(starting=sum(1 for entry in own if entry["enabled"]), off=sum(1 for entry in own if not entry["enabled"]))
