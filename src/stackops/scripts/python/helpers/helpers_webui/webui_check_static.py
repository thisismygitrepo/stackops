import json
import re
import shutil
import subprocess
import time
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_webui.pages import APP_PAGE, DEVELOPER_PAGE
from stackops.scripts.python.helpers.helpers_webui.vendor_assets import VENDOR_ASSETS
from stackops.scripts.python.helpers.helpers_webui.webui_check_constants import NODE_FLAGS, NODE_PROGRAM, SCRIPTS_FOLDER, STATIC_SCRIPT, STATIC_SECONDS
from stackops.scripts.python.helpers.helpers_webui.webui_check_model import Finding, FindingKind, StaticPass

PAGE_ASSET_PATTERN = re.compile(r'(?:href|src)="/assets/([^"]+)"')


class ScriptFinding(TypedDict):
    file: str
    line: int
    kind: FindingKind
    message: str


class VendorUse(TypedDict):
    file: str
    line: int
    name: str


class ScriptAnswer(TypedDict):
    modules: int
    stylesheets: int
    findings: list[ScriptFinding]
    vendor: list[VendorUse]


# The pass that needs no browser: every module parses, every imported name is exported where it is imported from, and every file a page or a
# module asks for by its full address is there. The modules are read by node (`webui_check_scripts/static_check.mjs`), never run.
def run_static_pass(assets_root: Path) -> StaticPass:
    started = time.monotonic()
    node = shutil.which(NODE_PROGRAM)
    if node is None:
        missing = Finding(where=NODE_PROGRAM, kind="tool", message="Node.js is not installed, so no module was parsed and no import was checked. Install it and run the check again.")
        return StaticPass(modules=0, stylesheets=0, seconds=time.monotonic() - started, findings=(missing, *_page_findings(assets_root=assets_root)))
    script = Path(__file__).with_name(SCRIPTS_FOLDER).joinpath(STATIC_SCRIPT)
    done = subprocess.run([node, *NODE_FLAGS, str(script), str(assets_root)], capture_output=True, text=True, encoding="utf-8", timeout=STATIC_SECONDS, check=False)
    if done.returncode != 0:
        failed = Finding(where=NODE_PROGRAM, kind="tool", message=f"""Reading the modules with node stopped with code {done.returncode}, so no import was checked: {done.stderr.strip()[-600:]}""")
        return StaticPass(modules=0, stylesheets=0, seconds=time.monotonic() - started, findings=(failed, *_page_findings(assets_root=assets_root)))
    answer = cast(ScriptAnswer, json.loads(done.stdout))
    findings = [
        Finding(where=f"""{found["file"]}:{found["line"]}""" if found["line"] else found["file"], kind=found["kind"], message=found["message"])
        for found in answer["findings"]
    ]
    findings.extend(
        Finding(where=f"""{use["file"]}:{use["line"]}""", kind="missing-file", message=f"""asks for "/vendor/{use["name"]}", which is not one of the files the server fetches""")
        for use in answer["vendor"]
        if use["name"] not in VENDOR_ASSETS
    )
    findings.extend(_page_findings(assets_root=assets_root))
    return StaticPass(modules=answer["modules"], stylesheets=answer["stylesheets"], seconds=time.monotonic() - started, findings=tuple(findings))


# The stylesheets and scripts the two pages name in their own markup (`pages.py`).
def _page_findings(assets_root: Path) -> list[Finding]:
    return [
        Finding(where=page_name, kind="missing-file", message=f"""asks for "/assets/{asset}", and there is no such file""")
        for page_name, page in (("the app page", APP_PAGE), ("the developer page", DEVELOPER_PAGE))
        for asset in PAGE_ASSET_PATTERN.findall(page)
        if not assets_root.joinpath(asset).is_file()
    ]
