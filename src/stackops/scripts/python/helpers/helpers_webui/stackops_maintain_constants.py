from typing import Final

# How long docker gets to say whether it is running. A daemon that is down answers at once; one that hangs is shown as not answering.
DOCKER_TIMEOUT_SECONDS: Final[float] = 4.0
# The names the build script gives things (`jobs/shell/docker_build_and_publish.sh`): the image it builds for a variant, the recipe it builds
# it from, and the dated tag it pushes beside `latest`.
DOCKER_IMAGE_NAME: Final[str] = "stackops-{variant}"
DOCKER_RECIPE_PATH: Final[str] = "jobs/dockers/Dockerfile_{variant}"
DOCKER_SCRIPT_PATH: Final[str] = "jobs/shell/docker_build_and_publish.sh"
DOCKER_DATED_TAG_FORMAT: Final[str] = "%y-%m"
# The values of a vault entry that name another registry than Docker Hub, as the build script reads them.
DOCKER_REGISTRY_KEYS: Final[tuple[str, ...]] = ("DOCKER_IMAGE_REGISTRY", "DOCKER_REGISTRY")

# The commit and the tag a published release gets, as `stackops_publish.publish_stackops_release` writes them.
RELEASE_COMMIT_TITLE: Final[str] = "chore(release): bump to v{version}"
RELEASE_TAG: Final[str] = "v{version}"
# The two files `uv version` rewrites, ahead of the ones the release command edits itself.
RELEASE_METADATA_FILES: Final[tuple[str, ...]] = ("pyproject.toml", "uv.lock")

# The two maps the skill-refs tool writes into the skill's references folder (`stackops_skill_refs.write_stackops_skill_references`).
SKILL_REFERENCE_NAMES: Final[tuple[str, ...]] = ("cli-map.md", "source-map.md")
# The built architecture graph is copied under this name into the folder the web UI serves reports from, so it can be opened in a tab.
GRAPH_REPORT_NAME: Final[str] = "stackops_architecture_graph.html"
