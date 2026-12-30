import shutil
import subprocess
from pathlib import Path

from hatchling.builders.config import BuilderConfig
from hatchling.builders.hooks.plugin.interface import BuildHookInterface


class WebUIBuildHook(BuildHookInterface[BuilderConfig]):
    def initialize(self, version: str, build_data: dict[str, object]) -> None:
        root = Path(self.root)
        if version == "editable" or (root / "PKG-INFO").is_file():
            return

        npm = shutil.which("npm")
        if npm is None:
            raise RuntimeError("Building StackOps from a checkout requires Node.js and npm to compile the Web UI.")
        subprocess.run([npm, "run", "build:clean"], cwd=root / "webui", check=True)
