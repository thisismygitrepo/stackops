from email import message_from_string
from importlib.metadata import PackageNotFoundError, distribution
from pathlib import Path
from typing import Literal, TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_guide_constants import PICTURE_MEDIA_TYPES, README_FILE_NAME


class ReadmeView(TypedDict):
    origin: Literal["folder", "package"]
    path: str
    modified: float | None
    version: str
    homepage: str
    text: str
    problem: str


# The readme the way `devops self readme` finds it: the file in the source folder when StackOps runs from one, and otherwise the copy that
# travels inside the installed package. The command prints it for a terminal, so its text is read here for the page to lay out.
def read_readme() -> ReadmeView:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root
    from stackops.version import get_stackops_version

    try:
        package = distribution("stackops")
    except PackageNotFoundError:
        package = None
    links: list[str] = [] if package is None else package.metadata.get_all("Project-URL", [])
    homepage = next((link.partition(",")[2].strip() for link in links if link.startswith("Homepage")), "")
    view: ReadmeView = {"origin": "package", "path": "", "modified": None, "version": get_stackops_version(), "homepage": homepage, "text": "", "problem": ""}
    repo_root = developer_repo_root()
    if repo_root is not None:
        readme_path = repo_root.joinpath(README_FILE_NAME)
        view = {**view, "origin": "folder", "path": str(readme_path)}
        if not readme_path.is_file():
            return {**view, "problem": "The source folder has no README.md."}
        try:
            return {**view, "text": readme_path.read_text(encoding="utf-8"), "modified": readme_path.stat().st_mtime}
        except (OSError, UnicodeError) as error:
            return {**view, "problem": f"""README.md could not be read: {error}"""}
    metadata_text = None if package is None else package.read_text("METADATA")
    if metadata_text is None:
        return {**view, "problem": "The installed package does not say what it contains, so its readme cannot be found."}
    payload = message_from_string(metadata_text).get_payload()
    if not isinstance(payload, str) or payload.strip() == "":
        return {**view, "problem": "The installed package came without a readme."}
    return {**view, "text": payload}


# A picture the readme points at with a path of its own, which only the source folder has. Nothing outside that folder is ever answered.
def resolve_picture(relative: str) -> tuple[Path, str] | None:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_repo import developer_repo_root

    repo_root = developer_repo_root()
    if repo_root is None or relative == "":
        return None
    root = repo_root.resolve()
    picture = root.joinpath(relative).resolve()
    media_type = PICTURE_MEDIA_TYPES.get(picture.suffix.lower())
    if media_type is None or not picture.is_relative_to(root) or not picture.is_file():
        return None
    return picture, media_type
