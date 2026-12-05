import os
from dataclasses import dataclass

from stackops.scripts.python.graph.visualize.graph_paths import DEFAULT_GRAPH_PATH
from stackops.utils.source_of_truth import LIBRARY_ROOT
from stackops.version import get_stackops_version


# The code a server loads once and keeps: the installed version, and for every Python file of the package, and the command list the pages are
# built from, when it was last written and how long it is. Read when the server starts and again whenever a page asks whether the two differ.
# Contents are not read: that takes five times as long, and a file that is written again is almost always a changed one.
@dataclass(frozen=True)
class CodeState:
    version: str
    files: dict[str, tuple[int, int]]


# The same walk for a package installed from a wheel and for one that runs from a source folder: about 1,500 files, a few tens of milliseconds.
def read_code_state() -> CodeState:
    root = str(LIBRARY_ROOT)
    files: dict[str, tuple[int, int]] = {}
    folders = [root]
    while folders:
        folder = folders.pop()
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    if entry.is_dir(follow_symlinks=False):
                        if entry.name != "__pycache__":
                            folders.append(entry.path)
                    elif entry.name.endswith(".py") or entry.name == DEFAULT_GRAPH_PATH.name:
                        status = entry.stat()
                        files[entry.path[len(root) + 1 :]] = (status.st_mtime_ns, status.st_size)
        except FileNotFoundError:
            # An update that is running takes files and folders away between the listing and the look at each one. What is gone counts as changed.
            continue
    return CodeState(version=get_stackops_version(), files=files)
