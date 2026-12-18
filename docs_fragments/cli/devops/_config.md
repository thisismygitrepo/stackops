## config

Configuration management.

```bash
devops config [SUBCOMMAND] [ARGS]...
```

Manage dotfiles, guided setup, the StackOps user files, init scripts, packaged assets, and terminal profile/theme setup.

Current `devops config --help` exposes:

| Command | Description |
|---------|-------------|
| `dotfiles` | Sync packaged settings and user dotfiles; collect, register, export, and import the dotfiles listed in the user `mapper/dotfiles.yaml` |
| `setup` | Guided creation of StackOps user configuration files |
| `path` | Print the selected configuration file and schema paths as JSON |
| `init` | Create a missing configuration file and its schema without opening an editor |
| `validate` | Validate the selected configuration file against its schema and parser |
| `edit` | Open one StackOps user file in an editor, creating it from the packaged example with its schema when missing, and validate it afterwards |
| `export-example` | Write a packaged example file and its schema |
| `init-script` | Print or run a packaged shell init or machine setup script |
| `terminal` | Shell profile and terminal theme commands |
| `interactive` | Run the interactive machine configuration flow |
| `copy-assets` | Copy packaged scripts and settings onto the machine |

`devops config dotfiles` also provides `path`, `init`, and `validate` for its managed mapping. Each accepts `--custom-path`, `-p` to select another file. Use `init` to create a missing mapping from the packaged starter example and `register` to copy or symlink an existing dotfile and record its mapping.

`edit`, `path`, `init`, `validate`, and `export-example` take one of these file kinds; the `setup` flows cover `config`, `layouts`, `dotfiles`, `data`, and `secrets`:

| Kind | User file | Schema |
|------|-----------|--------|
| `config` | `~/dotfiles/stackops/config/config.yaml` | `config.schema.json` |
| `layouts` | `~/dotfiles/stackops/config/layout.yaml` | `layout.schema.json` |
| `startup` | `~/dotfiles/stackops/config/startup.yaml` | `startup.schema.json` |
| `dotfiles` | `~/dotfiles/stackops/mapper/dotfiles.yaml` | `dotfiles.schema.json` |
| `data` | `~/dotfiles/stackops/mapper/data.yaml` | `data.schema.json` |
| `secrets` | `~/dotfiles/stackops/secrets/secrets.json` | `secrets.schema.json` |
| `repos` | `~/dotfiles/stackops/mapper/repos.json` | `repos_schema.json` |
| `software` | `~/dotfiles/stackops/config/installer_data.yaml` | `installer_data.schema.json` |
| `prompts` | `<workspace-root>/.stackops/agents/prompts.yaml` | `prompts.schema.json` |
| `mcp` | `<workspace-root>/.stackops/mcp.json` | `mcp.schema.json` |

`prompts` and `mcp` are workspace files: outside a workspace root (described in the `secrets` section below), `edit`, `path`, `init`, and `validate` need `--custom-path`.

The `config` file used to be `config.json`. Until January 2028, any StackOps command that finds a `config.json` there and no `config.yaml` converts it to `config.yaml`, refreshes the schema beside it, and keeps the old file as `config.json.before_stackops_yaml_migration`.

### interactive

Run the guided machine configuration flow.

```bash
devops config interactive
```

It needs an interactive terminal. It shows a checklist and runs only the steps you tick: install the StackOps CLI, install the `sysabc` and `termabc` package groups, configure the shell profile, link the library configs, link your user configs, clone your repositories, and retrieve your backup data. The last three need `~/dotfiles`; when it is missing, the flow offers to import it first. Ticking nothing exits without changes.

### setup

Create or update StackOps user configuration through focused guided flows:

```bash
devops config setup [SUBCOMMAND] [ARGS]...
```

| Command | Description |
|---------|-------------|
| `cloud` | Select an rclone remote, its root folder and the encryption of copies, and create or update the StackOps config and schema |
| `agent` | Select the default coding agent and save it in the StackOps config |
| `multiplexer` | Select the default session and agent multiplexers and save them in the StackOps config |
| `local-model` | Select the default local model and its server and save them in the StackOps config |
| `editor` | Select the default editor and save it in the StackOps config |
| `browser` | Select the default browser and save it in the StackOps config |
| `data` | Interactively register a backup entry and install its YAML schema |
| `dotfiles` | Interactively register a dotfile and install its YAML schema |
| `layouts` | Install starter terminal layouts and their JSON schema |
| `secrets` | Interactively create the user secrets file and schema |

`cloud` writes up to three keys. `default_rclone_config` is the rclone remote used when a command names no cloud. `default_cloud_root` is the folder on that remote that `cloud sync` and `cloud copy` keep inferred paths under when `--root` is omitted, and that `devops data sync` uses; the built-in fallback is `myhome`. `default_cloud_encryption` (`symmetric` or `asymmetric`) is what `cloud copy` applies when neither `--encryption` nor a password is passed; without the key a copy is plaintext, and `cloud copy --encryption none` keeps one copy plaintext. An encrypted copy is stored as `NAME.gpg`, so the key also changes which remote file a download looks for. Asked interactively, `--root` and `--encryption` (`symmetric`/`s`, `asymmetric`/`a`, or `none`/`n`, which removes the key) skip their question; with `--yes`, a root or encryption that is not passed is left as it is.

`multiplexer` writes two keys. `default_session_multiplexer` (`tmux`, `herdr`, `tuios`, `aoe`, or `zellij`) is used by `terminal run`, `run-all`, `attach`, `kill`, `trace`, `summary`, and `export` when `--backend` is omitted; the built-in fallback is `tmux`. `default_agent_multiplexer` (`tuios`, `herdr`, or `aoe`) is used by `agents status` when `--backend` is omitted; the built-in fallback is `tuios`. An explicit `--backend` always wins. Commands that support fewer multiplexers (`run-all` supports only tmux, tuios, and zellij; `export` has no aoe) reject a configured value they cannot use instead of silently switching.

`local-model` writes two keys. `default_local_backend` (`ollama` or `vllm`) is used by `agents local doctor` and `discover` when `--backend` is omitted; the built-in fallback is `ollama`. `default_local_model` is your favourite model in that server's naming: an Ollama tag, or a Hugging Face model ID for vLLM. `agents local doctor` marks it, and `agents local serve` starts it when no model is named and the server is `vllm`. `default_local_model` is rejected without `default_local_backend`. Pass both `--backend`/`-b` and `--model`/`-m` to skip the prompts; the prompt lists the models the server reports, and any name is accepted, downloaded or not.

`editor` writes `default_editor` (`hx`, `nano`, or `code`), which the `edit` commands (`devops config edit`, `devops data edit`, `devops repos edit`, `devops software edit`, `devops scripts edit`, `terminal edit`, `utils file edit`) and the `--edit` flag of `agents run-prompt` and `agents add-mcp` open a file with when no editor is named; the built-in fallback is `hx`. `browser` writes `default_browser` (`chrome`, `brave`, `edge`, `firefox`, or `safari`), which the `agents browser` commands use when `--browser` is omitted; the built-in fallback is `chrome`. Commands that work on saved profiles take `chrome`, `brave`, `edge`, or `firefox`, and `agents browser profiles` takes the Chromium ones; with a default they do not take, they ask for `--browser`.

Examples:

```bash
devops config setup cloud
devops config setup cloud --cloud myremote --yes
devops config setup cloud --cloud myremote --root myhome --encryption symmetric --yes
devops config setup agent --agent claude
devops config setup multiplexer --session tuios --agent herdr
devops config setup local-model --backend ollama --model qwen3-coder:30b
devops config setup editor --editor nano
devops config setup browser --browser brave
devops config setup data
devops config setup layouts
```

### dotfiles

Dotfile management lives under a nested Typer app, mirroring `devops data` for backups:

```bash
devops config dotfiles [SUBCOMMAND] [ARGS]...
```

| Command | Description |
|---------|-------------|
| `sync` | Apply dotfile mappings with `symlink` or `copy` |
| `collect` | Collect well-known personal files into `~/dotfiles` and record them in the user mapper |
| `register` | Copy or symlink a file into managed storage and register its mapping |
| `export` | Export `~/dotfiles` for machine migration |
| `import` | Import an exported dotfiles archive |
| `status` | Report mapper sizes, sync state, known dotfiles not in your mapper, and storage, without changing anything |

Open the user mapper itself with `devops config edit dotfiles`.

#### sync

Apply the current dotfile mapping set.

```bash
devops config dotfiles sync <up|down> [OPTIONS]
```

Key arguments and options from current help:

| Item | Description |
|------|-------------|
| `direction` | Required. Use `up` to push default paths into the managed location, or `down` to apply managed files back to default paths |
| `--method`, `-m` | Use `symlink` (default) or `copy` |
| `--source`, `-s` | Select mappings from `library`, `user`, or `all` (default) |
| `--on-conflict`, `-c` | Conflict policy: `throw-error` (default), `overwrite-self-managed`, `backup-self-managed`, `overwrite-default-path`, or `backup-default-path` |
| `--which`, `-w` | Limit the run to specific mapping names, or use `all` |

If `--which` is omitted, the command falls back to interactive selection.

With `--which all`, an entry that has no file on this machine, neither at its original path nor at its managed path, is skipped without a message, and a group whose entries were all skipped shows `nothing to sync`. An entry is still reported as failed when you name its group in `--which` or pick it interactively, or when only the side the sync does not read from exists (for `down`, an original with no managed copy).

For library-backed public configs, copy packaged settings first when needed:

```bash
devops config copy-assets settings
```

Examples:

```bash
# Apply all packaged settings with symlinks
devops config dotfiles sync down --source library --method symlink --which all

# Push local changes to your own mappings back into the managed area
devops config dotfiles sync up --source user --method copy
```

#### collect

Build your user mapper from the dotfiles on this machine. It covers two catalogs:

- personal files from the packaged personal catalog (ssh, gpg, rclone, git credentials, and similar), stored mostly under `~/dotfiles/creds/...`;
- your own versions of the library settings (yazi, helix, starship, and so on), stored at the library's relative path under `~/dotfiles` instead of `~/.config/stackops`, e.g. `~/dotfiles/settings/yazi/yazi_linux.toml`.

Each chosen entry is stored in `~/dotfiles`, linked back, and recorded in the user mapper; entries for other operating systems that share the same managed path are recorded too, so other machines only need `sync down`. A recorded settings entry replaces the library entry with the same group and name, so `sync --source library` leaves it alone and `--source all` uses yours.

Collect never touches anything you already manage your own way. It skips an entry when its original links somewhere else, when it is identical to (or links to) the packaged settings, when the original and the managed copy both exist, when the original cannot be read, when a directory-contents entry's original is a file, when its paths overlap a mapping in your mapper, or when your mapper has its own group with the same name. An original that already links to the managed path, or a managed copy whose original is missing, is recorded without moving anything. Re-running adds only new entries.

```bash
devops config dotfiles collect                  # print the plan only
devops config dotfiles collect --json           # print the plan as JSON, no changes
devops config dotfiles collect --interactive    # pick groups from the plan
devops config dotfiles collect --which yazi,ssh # or --which all
```

The `Collectable groups` line printed under the plan lists the values `--which` accepts on this machine; a group with nothing left to collect (every entry skipped or already recorded) still appears in the plan's Group column but is rejected.

#### register

Copy or symlink a config file or directory into the managed dotfiles area and add or update its mapping in the user mapper. Registration always records the mapping.

Without `--destination`, the managed file is stored flat under `~/dotfiles/stackops/mapper/files/` as `<location-hash>.<original-name>`, for example `5781a41fbab95a09.bot-db.md`.

```bash
devops config dotfiles register [OPTIONS] [FILE]
```

`FILE` is required unless `--interactive` is used.

Key options from current help:

| Option | Description |
|--------|-------------|
| `--method`, `-m` | Store it with `copy` (default) or `symlink` semantics |
| `--on-conflict`, `-c` | Conflict strategy during the initial transfer |
| `--destination`, `-d` | Override the default self-managed destination |
| `--name`, `-n` | Entry name in the user mapper; defaults to the file stem |
| `--group`, `-S` | Group name to write inside the user mapper (default `default`) |
| `--os`, `-o` | Restrict the mapping to one OS or a comma-separated list |
| `--shared`, `-H` | Place the managed file under a shared layout when using `--destination` |
| `--note`, `-N` | Free-text note stored on the entry; omit to keep an existing note, pass an empty string to clear it |
| `--interactive`, `-i` | Prompt for the register fields one step at a time |

Examples:

```bash
# Register a file and record it in the default mapper group
devops config dotfiles register ~/.config/htop/htoprc

# Register a directory with symlink semantics
devops config dotfiles register ~/.config/nvim --method symlink --group editors
```

#### export

Package and encrypt `~/dotfiles` for transfer to another machine.

```bash
devops config dotfiles export
```

The command prompts for an encryption password unless `--password-file` or `--password-env` supplies it, then writes the encrypted archive to `~/dotfiles.zip.gpg` or to `--output`. Without `--ssh` or `--serve`, the archive is only written locally.

| Option | Description |
|--------|-------------|
| `--ssh`, `-s` | Send the archive to another machine over SSH |
| `--remote`, `-r` | SSH destination `user@host`; requires `--ssh`, prompted when omitted |
| `--output`, `-o` | Destination for the encrypted `.zip.gpg` archive; must not exist yet |
| `--password-file`, `-F` | Read the password from a file, or `-` for stdin |
| `--password-env`, `-E` | Read the password from this environment variable |
| `--serve`, `-S` | Serve the encrypted archive on the LAN (port 8888) until interrupted; cannot be combined with `--ssh` |

#### import

Import an encrypted dotfiles archive from a local path or URL (`--url`, `-u`), replacing `~/dotfiles`. The command prompts for the archive location and the decryption password when they are not supplied; `--password-file`, `-F` and `--password-env`, `-E` work as in `export`. `--ssh`, `-s` copies the dotfiles from `--remote user@host` over SSH instead; `--url` and the password options do not apply to it.

```bash
devops config dotfiles import --url /path/to/dotfiles.zip.gpg
devops config dotfiles import --ssh --remote user@host
```

#### status

Read-only overview of your dotfiles on this machine. It changes nothing.

- **Mappers**: groups and entries in your mapper and the library mapper, per OS, and how many library entries yours replace.
- **Sync**: the state of each mapped entry for this OS (configured, not configured, missing paths, expected directories, link mismatch, differing copies or contents), counted for your mapper and the library; your entries that are not configured are listed.
- **Known dotfiles not in your mapper**: what `collect` finds on this machine, by category (collectable, skipped, in your mapper, same as the packaged settings, absent, other OS). Collectable and skipped entries are listed one per row, or one row per group when there are more than 25.
- **Storage**: file count and size of `~/dotfiles` (what `export` archives) and of your managed copies, mapper entries whose managed copy lies outside `~/dotfiles` (export does not carry them), and files in `~/dotfiles/stackops/mapper/files` that no mapper entry references.

Options from current help:

| Option | Description |
|--------|-------------|
| `--json`, `-j` | Print the selected sections as JSON |
| `--mappers`, `-m` | Show the mappers section |
| `--sync`, `-s` | Show the sync section |
| `--radar`, `-r` | Show the known-dotfiles section |
| `--storage`, `-d` | Show the storage section |
| `--expand`, `-e` | List every entry in the shown sections: your mapper's groups and the replaced library entries, every synced entry (yours and the library's), every catalog entry for this OS, and the size of each managed copy |
| `--which`, `-w` | Only these groups, comma-separated, as in `sync` and `collect`. Known-dotfile verdicts still account for your whole mapper, and the `~/dotfiles` total and unreferenced stored files stay global |

The section flags pick what to show; without any, all four are shown. Short flags combine.

```bash
devops config dotfiles status         # all sections, summarized
devops config dotfiles status -msr    # everything but storage
devops config dotfiles status -re     # only known dotfiles, every entry listed
devops config dotfiles status -w ssh,yazi -e  # just these groups, in full
```

### edit

Open one StackOps user file in `hx`, `nano`, or `code`. Omitting `--editor` uses `default_editor` from the StackOps config, else `hx`.

```bash
devops config edit <config|layouts|startup|dotfiles|data|secrets|repos|software|prompts|mcp> [--custom-path PATH] [--editor hx|nano|code] [--install-lsp]
```

When the file does not exist yet, it is created from the packaged example for its kind (the content `export-example` writes) with a reference to its schema, and the schema is installed next to it. Secrets files are created with mode `0600`. After the editor closes, the file is validated. `--install-lsp`, `-l` installs the YAML or JSON language server when it is missing; it requires `--editor hx`.

Use `--custom-path`, `-p` to edit a file of the same kind somewhere else, for example a workspace secrets file:

```bash
devops config edit secrets --custom-path .stackops/secrets/secrets.json
```

`path`, `init`, and `validate` take the same kind and `--custom-path`, `-p` without opening an editor:

```bash
devops config path config
devops config init layouts
devops config validate secrets --custom-path .stackops/secrets/secrets.json
```

### copy-assets

Copy packaged helper assets from the library onto the current machine.

```bash
devops config copy-assets <scripts|settings|all>
```

Examples:

```bash
devops config copy-assets scripts
devops config copy-assets all
```

### secrets

StackOps secrets are managed under `devops vault`. `search` inspects matching bundle labels and environment keys; `load` prepares their values for the calling shell, or runs one command with them when given `--command`, `-c`. Neither command prints secret values by default. `search --json` explicitly prints matching entries, including their values; `load` has no `--json` option. `search --load`, `-L` also defines the matches in the calling shell, and `search --copy KEY`, `-C` copies one value to the clipboard. `stats` shows aggregate inventory counts without printing secret values: `--details`, `-d` adds the top non-secret labels such as tags and scopes (`--top`, `-t` sets how many, default 8), and `--show-paths`, `-P` includes the secrets file paths in the source table.

```bash
devops vault search github personal-access-token
devops vault search --interactive
devops vault search mail --all-matches --json
devops vault load --name aws-dev --tag iam-access-key
devops vault load --source user github token
devops vault load --all-matches --source all cloudf
devops vault subset ./team-secrets.json --source user
devops vault add --source user
devops vault rotate --name aws-dev --key AWS_SECRET_ACCESS_KEY
devops vault delete --name github-personal --dry-run
devops vault init --source workspace
devops vault validate --source workspace
```

The command aliases are `search/s`, `load/l`, `stats/t`, `subset/u`, `add/a`, `rotate/r`, `delete/d`, `path/p`, `init/i`, and `validate/v`. `init` and `validate` require an explicit `--source workspace|user` (aliases `w/u`) or `--custom-path`.

Terms are case-insensitive substring matches across login and secret names, tags, scopes, metadata, and environment keys. By default, selection must identify one bundle. Use `--all-matches`, `-a` for every match or `--interactive`, `-i` to choose with the TV picker. `load --all-matches` rejects conflicting values for the same environment variable. `--preview-secrets`, `-P` shows values in the interactive preview; `--verbose`, `-v` shows metadata without values.

Exact, case-sensitive selectors can be combined with query terms: `--name/-n`, `--secret-name/-N`, `--tag/--tags/-t`, `--login-tag/-l`, `--secret-tag/-T`, `--scope/-S`, and `--key/-k`. Tag, scope, and key options are repeatable.

`--source/-s` accepts `workspace/w` or `user/u`; `search`, `load`, `stats`, `rotate`, and `delete` also accept `all/a`. `--custom-path/-p` selects exactly one secrets file and overrides `--source`, including `all`. With neither supplied, `search`, `load`, `rotate`, and `delete` prefer an existing workspace file and otherwise use the user file. `stats` defaults to `all`; `subset` and `add` default to `workspace`.

The workspace file is `<workspace-root>/.stackops/secrets/secrets.json`. The root is the enclosing Git repository root, including from a subdirectory, or the current directory when it contains at least two immediate child Git repositories. Reads also include `.stackops/secrets/secrets.json` from each immediate child directory of the root that has one, labelled `workspace:<child>`; commands that write one file use the root file. Outside these locations, explicit `workspace` fails and `all` includes only `user`.

`subset OUTPUT_PATH` selects login entries from one source, interactively or with `--name/-n`, `--entry-index/-I`, or `--all-matches/-a`, and writes a secrets file. `--on-conflict/-c throw-error|overwrite|append` controls an existing output file. `add` prompts for a new login entry and appends it; `--create/-c` also permits creating the file, `--replace/-r` replaces the existing login with the same name, and `--input/-i` reads the login as JSON from a file or stdin instead of prompting. `--schema/-S` prints the JSON Schema of that input and exits, `--json/-j` prints a result without secret values (it requires `--input`), `--non-interactive/-n` requires `--input` and never prompts, and `--dry-run/-d` validates the entry and destination without writing. `rotate` replaces the values of existing keys in one bundle and records the rotation date. `delete` removes matching bundles, whole logins, or, with `--key`, single keys; it confirms unless `--yes/-y` is passed. Use `devops config edit secrets` to edit the user file, or pass `--custom-path` for another file.

Bitwarden operations have their own provider group:

```bash
devops vault bitwarden login-and-unlock
devops vault bitwarden search github
devops vault bitwarden load github-token
devops vault bitwarden sync
devops vault bitwarden export-session
devops vault bitwarden clean-cache
```

`login-and-unlock` authenticates and saves a session. `load` defines an item's custom fields as environment variables in the calling shell. `export-session` defines the saved `BW_SESSION` in the calling shell the same way, for an already unlocked saved session; it does not unlock the vault. The command aliases are `search/s`, `load/L`, `login-and-unlock/l`, `export-session/e`, `sync/S`, and `clean-cache/c`; the Bitwarden group alias is `b`. `search` and `load` accept `--id`, `-I` to select one exact item ID instead of searching by name, `--fresh`, `-f` to bypass the local search cache, and `--plain`, `-p` to list matches as plain text lines instead of a table. `search` also has `--show`, `-w` to print the selected item's credentials in the terminal (insecure), `--no-totp`, `-o` to skip fetching TOTP codes for `--json` and `--show`, and `--silent`, `-q` to print results only. `login-and-unlock --login-name`, `-n` names the StackOps secrets login that stores the Bitwarden API credentials (default `bitwarden`). `search` and `load` also take `--sync`, `-y` to sync the vault with the server first and bypass the local search cache.

### export-example

Write a packaged example file and its schema, by default under `.stackops/examples` in the current working directory.

```bash
devops config export-example <config|layouts|startup|dotfiles|data|secrets|repos|software|prompts|mcp> [OPTIONS]
```

```bash
devops config export-example layouts
devops config export-example secrets --data
devops config export-example secrets --schema
devops config export-example config --default-path
devops config export-example config --default-path --overwrite
```

Key options:

| Option | Description |
|--------|-------------|
| `--data`, `-d` | Write only the example data file |
| `--schema`, `-s` | Write only the schema file |
| `--default-path`, `-p` | Write to the real user file path from the table above instead of `.stackops/examples` |
| `--overwrite`, `-f` | Overwrite existing output files |

When neither `--data` nor `--schema` is passed, both files are written. The command refuses to write anything if any selected output already exists, unless `--overwrite` is passed. The examples are small starter files with placeholder entries, the same content `edit` and `init` use to create a missing file.

### init-script

Print one of the packaged shell init or machine setup scripts, or run it.

```bash
devops config init-script <init|ia|live> [--run]
```

| Value | Meaning |
|-------|---------|
| `init` | Shell init script for the current platform |
| `ia` | Interactive setup bootstrap script |
| `live` | Live-from-GitHub bootstrap script |

Use `--run`, `-R` to run the script instead of printing it.

### terminal

Terminal setup lives under a nested Typer app:

```bash
devops config terminal [SUBCOMMAND] [ARGS]...
```

`devops config terminal --help` currently exposes:

| Command | Description |
|---------|-------------|
| `config-shell` | Create or configure the default shell profile or Nushell profile |
| `starship-theme` | Interactive Starship prompt theme selection (`s`) |
| `pwsh-theme` | Interactive PowerShell prompt theme selection |
| `wezterm-theme` | Interactive WezTerm theme selection |
| `ghostty-theme` | Interactive Ghostty theme selection |
| `windows-terminal-theme` | Interactive Windows Terminal color scheme selection |
| `tmux-style` | Oh My Tmux install, local config, preset, option, reload, and status helpers (`t`) |

Each theme command opens a picker by default; `--theme`, `-t` applies an exact name without it, `--list`, `-l` lists the available names, and `--json`, `-j` prints the names or the applied result as JSON.

Examples:

```bash
devops config terminal config-shell --shell default
devops config terminal config-shell --shell nushell
devops config terminal wezterm-theme
devops config terminal ghostty-theme
devops config terminal starship-theme --list
devops config terminal tmux-style install-oh-my-tmux
devops config terminal t i
devops config terminal tmux-style apply-stackops-local --overwrite
devops config terminal tmux-style preset catppuccin-mocha --reload
devops config terminal tmux-style set-option tmux_conf_theme_colour_4 '#89b4fa' --reload
```

`config-shell --shell default` targets your login shell, not your operating system: PowerShell on Windows, otherwise the shell named by `$SHELL`, or the account's login shell when `$SHELL` is unset (`bash` → `~/.bashrc`, `zsh` → `~/.zshrc`). Both bash and zsh source the same `settings/shells/bash_zsh/init.sh`. Any other login shell is rejected; run the command with `SHELL` set to a bash or zsh path to choose one explicitly.

`tmux-style install-oh-my-tmux` delegates to the shared `devops software install oh-my-tmux` installer. The remaining subcommands operate on the Oh My Tmux local customization file, defaulting to the home-dotfile layout (`~/.tmux.conf.local`) created by that installer. Use `--location xdg` for the XDG layout (`$XDG_CONFIG_HOME/tmux/tmux.conf.local`). `install-oh-my-tmux --apply-stackops-local`, `-a` also replaces `~/.tmux.conf.local` with the StackOps Oh My Tmux local config after installation. `install-oh-my-tmux --update`, `-u` fast-forwards an existing Oh My Tmux checkout, and `--overwrite`, `-f` backs up and replaces an existing `~/.tmux.conf.local`. `set-option --raw`, `-R` writes the value without shell quoting, and `--reload`, `-r` reloads tmux after updating the local config.

---
