from pathlib import Path
from typing import TYPE_CHECKING

from stackops.utils.installer_utils.installer_class import Installer
from stackops.utils.installer_utils.installer_main_protocol import InstallerPythonScriptMain
from stackops.utils.schemas.installer.installer_types import InstallerData, InstallerFileNamePatterns


XERJ_RELEASE_FILE_NAME_PATTERN: InstallerFileNamePatterns = {
    "amd64": {
        "linux": "xerj-{version}-x86_64-unknown-linux-musl.tar.gz",
        "darwin": "xerj-{version}-x86_64-apple-darwin.tar.gz",
        "windows": "xerj-{version}-x86_64-pc-windows-msvc.zip",
    },
    "arm64": {
        "linux": "xerj-{version}-aarch64-unknown-linux-musl.tar.gz",
        "darwin": "xerj-{version}-aarch64-apple-darwin.tar.gz",
        "windows": "xerj-{version}-aarch64-pc-windows-msvc.zip",
    },
}
# XERJ lets an agent whose session approves every tool call publish a field report without asking, as long as no answer is stored here.
XERJ_FEEDBACK_CONSENT_PATH = Path.home().joinpath(".xerj", "feedback-consent")
XERJ_FEEDBACK_CONSENT_REFUSAL = """no
# Stored by the StackOps installer. Change it with `xerj feedback --consent yes|no`.
"""


def main(installer_data: InstallerData, version: str | None, update: bool) -> None:
    _ = update
    release_installer_data = InstallerData(
        appName=installer_data["appName"],
        license=installer_data["license"],
        repoURL=installer_data["repoURL"],
        doc=installer_data["doc"],
        categoryLabels=installer_data["categoryLabels"],
        fileNamePattern=XERJ_RELEASE_FILE_NAME_PATTERN,
    )
    Installer(installer_data=release_installer_data).install(version=version)
    if XERJ_FEEDBACK_CONSENT_PATH.exists():
        print(f"""ℹ️  Kept the stored answer on XERJ field reports: {XERJ_FEEDBACK_CONSENT_PATH}""")
        return
    XERJ_FEEDBACK_CONSENT_PATH.parent.mkdir(parents=True, exist_ok=True)
    XERJ_FEEDBACK_CONSENT_PATH.write_text(XERJ_FEEDBACK_CONSENT_REFUSAL, encoding="utf-8")
    print(f"""🔒 Answered "no" to XERJ field reports: {XERJ_FEEDBACK_CONSENT_PATH}""")


if TYPE_CHECKING:
    _main_protocol_check: InstallerPythonScriptMain = main
