## scripts

Run, list, locate, and edit Python or shell scripts from configured sources.

```bash
devops scripts run [OPTIONS] [NAME] [SCRIPT_ARGS]...
devops scripts list [--source SOURCE] [--json]
devops scripts path [NAME] [--source SOURCE]
devops scripts edit [NAME] [--source SOURCE] [--editor hx|nano|code]
```

The group alias is `x`; command aliases are `run/r`, `list/l`, `path/p`, and `edit/e`.

### Options

| Option | Short | Description |
|--------|-------|-------------|
| `--source` | `-s` | Script location: `all/a`, `workspace/w`, `user/u`, `library/l`, or `dynamic/d`; defaults to `all` |
| `--github` | `-g` | For `run`: search `github.com/<username>/machineconfig/scripts` for `.py`, `.sh`, and `.ps1` scripts instead of `--source` |
| `--interactive` | `-i` | Choose matching scripts interactively for run, path, or edit |
| `--command` | `-c` | Run NAME as a shell command |
| `--subprocess` | `-S` | Run shell scripts in a child shell instead of sourcing them |
| `--editor` | `-e` | Editor for `edit`: `hx`, `nano`, or `code`; omitted, `default_editor` from the StackOps config, else `hx` |
| `--json` | `-j` | For `list`: print script names, paths, and sources as JSON |

Put `run` options before NAME. Arguments after NAME belong to the script.

`workspace` searches `<workspace-root>/.stackops/scripts` and `.stackops/scripts` in each immediate child directory of the root that has one, labelled `workspace:<child>`. The root is the enclosing Git repository root, including from a subdirectory, or the current directory when it contains at least two immediate child Git repositories. Outside these locations, explicit `workspace` fails and `all` searches the remaining sources. A direct script file path overrides `--source`.

### Examples

```bash
devops scripts run my_script
devops scripts list
devops scripts run --interactive
devops scripts run --source user my_script
devops scripts run --github thisismygitrepo gh accounts
devops scripts run --source workspace my_script --script-option value
devops scripts path my_script
devops scripts edit my_script --editor code
```

`path` without a name prints search locations as JSON. `edit` uses the local `workspace/w`, `user/u`, and `library/l` sources; `all/a` searches those sources.

---
