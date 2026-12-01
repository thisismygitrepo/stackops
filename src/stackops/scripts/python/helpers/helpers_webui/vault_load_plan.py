import platform
import shlex
from dataclasses import dataclass, replace
from pathlib import Path
from typing import TypedDict, cast

from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_candidates import SecretCandidate, SecretSelectors, filter_secret_candidates
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_support import clean_optional_selector, clean_selector_values
from stackops.scripts.python.helpers.helpers_devops.cli_config_secrets_validation import is_valid_env_name
from stackops.scripts.python.helpers.helpers_webui.vault_form import VaultProblem
from stackops.scripts.python.helpers.helpers_webui.vault_load_constants import GONE, MOVED_ON, LoadStart
from stackops.scripts.python.helpers.helpers_webui.vault_load_launch import launch_arguments
from stackops.scripts.python.helpers.helpers_webui.vault_load_listing import OpenedSource, open_sources, terminal_shell
from stackops.secrets.search import render_secret_value


# One `devops vault load` call: the file it reads and the exact selectors that pick out, in that file, only secrets the person ticked.
# `every` says the selectors pick more than one of them, which the command only takes when told to load every match.
@dataclass(frozen=True)
class LoadLink:
    path: Path
    selectors: SecretSelectors
    every: bool


# What `activity.start` is to run, and the names it defines in the order they are defined. Neither holds a value.
class LoadPlan(TypedDict):
    arguments: list[str]
    defines: list[str]


# A secret as the view names it: its login, the account where two logins share a name, and the secret.
def label_of(candidate: SecretCandidate) -> str:
    account = candidate.login_entry.get("accountName")
    return f"""{candidate.login_name}{"" if account is None else f" · {account}"} / {candidate.secret_name}"""


# The ticked secrets of the files as they are now, in the order the files list them. A tick is refused once its file has changed.
def _chosen(opened: list[OpenedSource], picks: list[object], versions: dict[str, object]) -> list[tuple[OpenedSource, list[SecretCandidate]]] | VaultProblem:
    asked = [cast(dict[str, object], pick) for pick in picks if isinstance(pick, dict)]
    wanted: set[tuple[object, object, object]] = {(pick.get("source"), pick.get("entry"), pick.get("secret")) for pick in asked}
    found: list[tuple[OpenedSource, list[SecretCandidate]]] = []
    for source in opened:
        ticked = [candidate for candidate in source.candidates if (source.name, candidate.entry_index, candidate.secret_index) in wanted]
        if any(name == source.name for name, _entry, _secret in wanted) and versions.get(source.name) != source.version:
            return VaultProblem(status=409, message=MOVED_ON)
        if len(ticked) > 0:
            found.append((source, ticked))
    if sum(len(ticked) for _source, ticked in found) != len(wanted):
        return VaultProblem(status=404, message=GONE)
    return found


# The command's own rules for what one terminal can be given: every name is one a terminal takes, and a name two secrets share has one value.
def _refusal(chosen: list[SecretCandidate]) -> VaultProblem | None:
    first: dict[str, SecretCandidate] = {}
    for candidate in chosen:
        unfit = [name for name in candidate.key_values if not is_valid_env_name(name)]
        if len(unfit) > 0:
            return VaultProblem(status=422, message=f"""“{label_of(candidate)}” has a value name a terminal cannot take: {", ".join(unfit)}. Rename it on the Vault page, or untick that secret.""")
        for name, value in candidate.key_values.items():
            holder = first.setdefault(name, candidate)
            if render_secret_value(holder.key_values[name]) != render_secret_value(value):
                return VaultProblem(status=422, message=f"""{name} gets different values from “{label_of(holder)}” and “{label_of(candidate)}”. A terminal holds one value under a name, so untick one of them.""")
    return None


# From loose to exact: one of its tags, which takes everything tagged alike in one call, then the login alone, which takes all its secrets,
# then the secret, then everything else that tells it apart.
# The words are trimmed the way the command trims what it is given, so a selector is only trusted when the command would read it the same.
def _ladder(candidate: SecretCandidate) -> list[SecretSelectors]:
    nothing = SecretSelectors(login_name=None, secret_name=None, tags=(), login_tags=(), secret_tags=(), scopes=(), keys=())
    tagged = [replace(nothing, tags=clean_selector_values([tag])) for tag in (*candidate.login_tags, *candidate.secret_tags)]
    login = replace(nothing, login_name=clean_optional_selector(candidate.login_name))
    secret = replace(login, secret_name=clean_optional_selector(candidate.secret_name))
    keyed = replace(secret, keys=clean_selector_values(list(candidate.key_values)))
    labelled = replace(keyed, login_tags=clean_selector_values(list(candidate.login_tags)), secret_tags=clean_selector_values(list(candidate.secret_tags)), scopes=clean_selector_values(list(candidate.scopes)))
    return [*tagged, login, secret, keyed, labelled]


# The fewest calls this finds that load exactly the ticked secrets of one file, each checked with the command's own filter.
def _links(source: OpenedSource, ticked: list[SecretCandidate]) -> list[LoadLink] | VaultProblem:
    wanted = {(candidate.entry_index, candidate.secret_index) for candidate in ticked}
    covered: set[tuple[int, int]] = set()
    links: list[LoadLink] = []
    for candidate in ticked:
        place = (candidate.entry_index, candidate.secret_index)
        if place in covered:
            continue
        for selectors in _ladder(candidate):
            matched = {(match.entry_index, match.secret_index) for match in filter_secret_candidates(source.candidates, selectors)}
            if place in matched and matched <= wanted:
                links.append(LoadLink(path=source.path, selectors=selectors, every=len(matched) > 1))
                covered |= matched
                break
        else:
            return VaultProblem(
                status=422,
                message=f"""“{label_of(candidate)}” cannot be told apart from another secret in the same file: both carry the same names and labels. Tick them together, or rename one on the Vault page.""",
            )
    return links


def _link_arguments(link: LoadLink) -> list[str]:
    selectors = link.selectors
    return [
        f"""--custom-path={link.path}""",
        *([] if selectors.login_name is None else [f"""--name={selectors.login_name}"""]),
        *([] if selectors.secret_name is None else [f"""--secret-name={selectors.secret_name}"""]),
        *(f"""--tag={tag}""" for tag in selectors.tags),
        *(f"""--key={key}""" for key in selectors.keys),
        *(f"""--login-tag={tag}""" for tag in selectors.login_tags),
        *(f"""--secret-tag={tag}""" for tag in selectors.secret_tags),
        *(f"""--scope={scope}""" for scope in selectors.scopes),
        *(["--all-matches"] if link.every else []),
    ]


# Works out the run that gives one terminal, or one program, the ticked secrets. Nothing is started and nothing is changed here: the page
# hands the arguments to the Activity panel. They name files, logins, secrets and value names, never a value.
def plan_load(body: object, working_directory: str) -> LoadPlan | VaultProblem:
    payload = cast(dict[str, object], body) if isinstance(body, dict) else {}
    base, custom, picks, versions = payload.get("base", working_directory), payload.get("custom", ""), payload.get("picks"), payload.get("versions")
    start, command = payload.get("start"), payload.get("command", "")
    if not isinstance(base, str) or not isinstance(custom, str) or not isinstance(picks, list) or not isinstance(versions, dict) or not isinstance(command, str):
        return VaultProblem(status=400, message="`base`, `custom` and `command` must be text, `picks` a list and `versions` an object.")
    opened = open_sources(base_directory=base, custom=custom)
    match opened:
        case VaultProblem():
            return opened
        case list():
            chosen = _chosen(opened=opened, picks=cast(list[object], picks), versions=cast(dict[str, object], versions))
    match chosen:
        case VaultProblem():
            return chosen
        case list():
            every = [candidate for _source, ticked in chosen for candidate in ticked]
    if len(every) == 0:
        return VaultProblem(status=400, message="Tick at least one secret to load.")
    refusal = _refusal(every)
    if refusal is not None:
        return refusal
    links: list[LoadLink] = []
    for source, ticked in chosen:
        found = _links(source=source, ticked=ticked)
        match found:
            case VaultProblem():
                return found
            case list():
                links.extend(found)
    defines = list(dict.fromkeys(name for candidate in every for name in candidate.key_values))
    match start:
        case "shell":
            shell = terminal_shell()
            if shell == "":
                return VaultProblem(status=422, message="This machine names no shell to open a terminal with. Run one program with the secrets instead.")
            begin: LoadStart = "shell"
            tail = [shell]
        case "program":
            try:
                tail = shlex.split(command)
            except ValueError:
                return VaultProblem(status=422, message="The program line has a quote that is never closed.")
            if len(tail) == 0:
                return VaultProblem(status=422, message="Say which program to run with the secrets.")
            begin = "program"
        case _:
            return VaultProblem(status=400, message="`start` must be shell or program.")
    arguments = launch_arguments(system_name=platform.system(), links=[_link_arguments(link) for link in links], start=begin, tail=tail, typed=command.strip(), names=defines)
    match arguments:
        case VaultProblem():
            return arguments
        case list():
            return {"arguments": arguments, "defines": defines}
