import shutil
import subprocess
from datetime import date
from pathlib import Path
from typing import TypedDict, cast, get_args, get_type_hints

from stackops.scripts.python.helpers.helpers_webui.stackops_maintain_constants import (
    DOCKER_DATED_TAG_FORMAT,
    DOCKER_IMAGE_NAME,
    DOCKER_RECIPE_PATH,
    DOCKER_SCRIPT_PATH,
    DOCKER_TIMEOUT_SECONDS,
)


# One image the build command can make. `recipe` is the Dockerfile it is built from and `base` the image that recipe starts from.
# `built_at` is when the image on this machine was made, as docker writes it, and empty when there is none.
class ImageView(TypedDict):
    variant: str
    image: str
    recipe: str
    recipe_exists: bool
    base: str
    built_at: str
    size: int


# Docker on this machine and the images of StackOps it holds. `answering` says the docker program reached its engine; when it did not,
# `trouble` is what it said. `shell` says there is a bash to run the build script with, which a Windows machine may lack. `dated_tag` is
# the second tag a publish pushes today, beside `latest`.
class DockerView(TypedDict):
    shell: bool
    installed: bool
    answering: bool
    version: str
    trouble: str
    script_exists: bool
    dated_tag: str
    images: list[ImageView]


def ask_docker(arguments: list[str]) -> tuple[bool, str]:
    try:
        result = subprocess.run(["docker", *arguments], capture_output=True, text=True, timeout=DOCKER_TIMEOUT_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        return False, f"""It did not answer within {DOCKER_TIMEOUT_SECONDS:.0f} seconds."""
    except OSError as error:
        return False, error.strerror or str(error)
    said = (result.stdout if result.returncode == 0 else result.stderr).strip()
    return result.returncode == 0, said.splitlines()[-1] if said else ""


def read_docker_view(root: Path) -> DockerView:
    from stackops.scripts.python.helpers.helpers_devops.cli_self_info import build_docker

    # The variants are the ones the command's own parameter lists.
    variants = cast(tuple[str, ...], get_args(get_args(get_type_hints(build_docker, include_extras=True)["variant"])[0]))
    installed = shutil.which("docker") is not None
    answering, said = ask_docker(arguments=["version", "--format", "{{.Server.Version}}"]) if installed else (False, "")
    images: list[ImageView] = []
    for variant in variants:
        image = f"""{DOCKER_IMAGE_NAME.format(variant=variant)}:latest"""
        recipe = Path(DOCKER_RECIPE_PATH.format(variant=variant))
        recipe_exists = root.joinpath(recipe).is_file()
        base = ""
        if recipe_exists:
            starts = [line.split()[1] for line in root.joinpath(recipe).read_text(encoding="utf-8").splitlines() if line.startswith("FROM ") and len(line.split()) > 1]
            base = starts[0] if len(starts) > 0 else ""
        built_at, size = "", 0
        if answering:
            found, facts = ask_docker(arguments=["image", "inspect", "--format", "{{.Created}} {{.Size}}", image])
            if found and len(facts.split()) == 2 and facts.split()[1].isdecimal():
                built_at, size = facts.split()[0], int(facts.split()[1])
        images.append({"variant": variant, "image": image, "recipe": recipe.as_posix(), "recipe_exists": recipe_exists, "base": base, "built_at": built_at, "size": size})
    return {
        "shell": shutil.which("bash") is not None,
        "installed": installed,
        "answering": answering,
        "version": said if answering else "",
        "trouble": "" if answering else said,
        "script_exists": root.joinpath(DOCKER_SCRIPT_PATH).is_file(),
        "dated_tag": date.today().strftime(DOCKER_DATED_TAG_FORMAT),
        "images": images,
    }
