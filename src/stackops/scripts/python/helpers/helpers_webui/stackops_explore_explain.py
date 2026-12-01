import ast
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.stackops_explore_python_api import flatten, read_root, reads_live


ROOT_PACKAGE = "stackops"


class ExplainStep(TypedDict):
    ok: bool
    text: str


class Explanation(TypedDict):
    name: str
    listed: bool
    live: bool
    steps: list[ExplainStep]
    fix: str


def step(ok: bool, text: str) -> ExplainStep:
    return {"ok": ok, "text": text}


def spoken(names: list[str]) -> str:
    return ", ".join(f"""`{name}`""" for name in names)


# Why one member of a module that the docs name is, or is not, in the list. It follows `_module_members` and `_include_member`, branch by branch.
def explain_member(tree: ast.Module, member: str, method: str, whole: bool, named: set[str]) -> tuple[list[ExplainStep], str]:
    from stackops.scripts.python.graph.python_api_graph import (
        EXCLUDED_PUBLIC_NAMES,
        _include_member,  # pyright: ignore[reportPrivateUsage]
        _module_all,  # pyright: ignore[reportPrivateUsage]
        _node_name,  # pyright: ignore[reportPrivateUsage]
    )

    exported = _module_all(tree)
    kept = named | (exported or set())
    node = next((item for item in tree.body if _node_name(item) == member), None)
    if node is None:
        return [step(False, f"""The module has no class, function or constant named `{member}` at its top level. A name it only imports from elsewhere is not listed.""")], ""
    if not _include_member(name=member, include_all=whole, explicit_names=kept, exported_names=exported):
        if member.startswith("_"):
            return [step(False, "Its name starts with an underscore. A private name is listed only when a docs page imports it by name.")], f"""Import `{member}` in a code example under docs/api."""
        if member in EXCLUDED_PUBLIC_NAMES:
            wiring = spoken(sorted(EXCLUDED_PUBLIC_NAMES))
            return [step(False, f"""{wiring} wire up the command line. They are listed only when a docs page imports them by name.""")], f"""Import `{member}` in a code example under docs/api."""
        if exported is not None and member not in exported:
            return [step(False, "The module says what it exports in `__all__`, and this name is not in it.")], f"""Add `{member}` to the module's `__all__`, or import it in a code example under docs/api."""
        return [step(False, f"""The docs name only {spoken(sorted(named))} from this module, not the module as a whole.""")], f"""Import `{member}` in a code example under docs/api, or name the whole module on a page there."""
    if isinstance(node, ast.Assign | ast.AnnAssign) and not member.isupper():
        return [step(False, "It is a variable. Of the values a module holds, only constants written in capitals are listed.")], ""
    sort = "class" if isinstance(node, ast.ClassDef) else "constant" if isinstance(node, ast.Assign | ast.AnnAssign) else "function"
    found = [step(True, f"""`{member}` is a {sort} at the top of the module, and {"a docs page imports it by name" if member in named else "its name is public"}.""")]
    if not method:
        return found, ""
    if not isinstance(node, ast.ClassDef):
        return [*found, step(False, f"""`{member}` is not a class, so nothing inside it is listed.""")], ""
    if not any(isinstance(item, ast.FunctionDef | ast.AsyncFunctionDef) and item.name == method for item in node.body):
        return [*found, step(False, f"""The class has no method named `{method}` of its own. Inherited methods and attributes are not listed.""")], ""
    if method.startswith("_"):
        return [*found, step(False, "The method's name starts with an underscore, and private methods are left out.")], ""
    return [*found, step(True, f"""`{method}` is a public method of the class.""")], ""


# The steps the rules take for a name on a source folder, and what would get it listed where something would.
def trace_name(name: str, listed: bool) -> tuple[list[ExplainStep], str]:
    from stackops.scripts.python.graph.python_api_graph import (
        REPO_ROOT,
        SRC_ROOT,
        _resolve_target,  # pyright: ignore[reportPrivateUsage]
        collect_api_module_selections,
    )

    resolved = _resolve_target(target=name, src_root=SRC_ROOT)
    if resolved is None or (resolved[0] == ROOT_PACKAGE and resolved[2] is not None):
        return [step(False, "No module of StackOps matches this name." if name.split(".")[0] == ROOT_PACKAGE else f"""The list holds only names that start with `{ROOT_PACKAGE}`.""")], ""
    module, path, object_name = resolved
    steps = [step(True, f"""It belongs to the module `{module}`, in {Path(path).relative_to(REPO_ROOT).as_posix()}.""")]
    selection = collect_api_module_selections(repo_root=REPO_ROOT).get(module)
    if selection is None:
        if listed and object_name is None:
            return [*steps, step(True, "It is listed as the package that holds listed modules. No page under docs/api names it, so it has no members of its own in the list.")], ""
        fix = f"""Add `::: {module}` to a page under docs/api, or import from it in a code example there."""
        return [*steps, step(False, "No page under docs/api names this module, so nothing in it is listed.")], fix
    pages = ", ".join(sorted(selection.docs_pages))
    if selection.include_all:
        steps.append(step(True, f"""The docs name the whole module, in {pages}."""))
    else:
        steps.append(step(True, f"""The docs import only {spoken(sorted(selection.explicit_names))} from it, in {pages}. They do not name the module as a whole."""))
    if object_name is None:
        return steps, ""
    member, _, rest = object_name.partition(".")
    if "." in rest:
        return [*steps, step(False, "Only a module's own members and the methods of its classes are listed, nothing deeper.")], ""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    member_steps, fix = explain_member(tree=tree, member=member, method=rest, whole=selection.include_all, named=selection.explicit_names)
    return [*steps, *member_steps], fix


# Why a dotted name is, or is not, in the Python API list. What the list holds decides the answer; the steps say how the rules get there.
def explain_name(name: str) -> Explanation:
    live = reads_live()
    listed = any(entry["name"] == name for entry in flatten(read_root(live)))
    stated = "It is in the list" if listed else "It is not in the list"
    if not live:
        return {"name": name, "listed": listed, "live": False, "steps": [step(listed, f"""{stated} shipped with this copy of StackOps.""")], "fix": ""}
    steps, fix = trace_name(name=name, listed=listed)
    if all(item["ok"] for item in steps) != listed:
        # The steps and the list disagree, which the rules as written here do not foresee: the list is what the commands show, so it stands alone.
        return {"name": name, "listed": listed, "live": True, "steps": [step(listed, f"""{stated}.""")], "fix": ""}
    return {"name": name, "listed": listed, "live": True, "steps": steps, "fix": fix}
