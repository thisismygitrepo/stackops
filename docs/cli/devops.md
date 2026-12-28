# devops

`devops` is the main operational CLI for package installation, repo automation, config sync, data sync, self-management, networking, script execution, vault access, security scans, and routines.

---

## Usage

```bash
devops [OPTIONS] COMMAND [ARGS]...
```

`--non-interactive`, `-N` (or `STACKOPS_NON_INTERACTIVE`) never prompts or opens a picker or editor; it is also enabled automatically without a terminal.

## Current top-level commands

| Command | Purpose |
| --- | --- |
| `software` | Install software and manage installer catalogs |
| `repos` | Manage development repositories |
| `config` | Configuration and dotfile workflows |
| `data` | Backup and restore configured data paths; encrypt or decrypt local files and folders |
| `self` | StackOps self-management and developer workflows |
| `network` | Sharing, transfer, address, SSH, and device helpers |
| `scripts` | Run, list, locate, and edit scripts |
| `vault` | Search and load secrets, manage entries, and access Bitwarden |
| `security` | Scan installed apps or files with VirusTotal and keep per-run history |
| `routines` | Set up routines and workflows, which Dagu runs |

---

## `software install`

```bash
devops software install [OPTIONS] [WHICH]
```

Current options:

- `--group` to treat `WHICH` as one or more comma-separated bundle names
- `--source` to select `library`, `user`, or `all` installer catalogs; defaults to `all`
- `--custom-path` to replace the user catalog with another file; `--source all` still merges it with the library catalog
- `--interactive` to choose packages interactively
- `--update` to reinstall or upgrade when supported
- `--version` to request a specific version or tag

Example:

```bash
devops software install --group sysabc
devops software explore
devops software explore ai-agents-assistants
devops software install lazygit,fd --update
```

Use `software explore` to browse installer `categoryLabels` before choosing packages, `check` to report binary availability without installing, `uninstall` to remove an installed app, `list` to browse definitions, `report` to rank entries by their saved GitHub commit dates, `update-attrs` to refresh those dates, `path` to locate catalogs, `init` to create a starter user catalog, `edit` to modify it, and `validate` to check it.

`install`, `explore`, `list`, `report`, and `path` support `--source library`, `user`, or `all` and accept `--custom-path` for the user catalog; a custom path works with `user` or `all`, but not `library`. `update-attrs` updates one catalog at a time: `--source library` (its default) or `user`, with `--custom-path` for `user`. `init`, `edit`, and `validate` accept `--custom-path` and only `--source user`, which is also their default. `check` and `uninstall` take neither option.

User catalog entries may reference `.sh`, `.ps1`, or `.py` installer scripts by file name; place them in an `installer_scripts/` directory next to the catalog (`~/dotfiles/stackops/config/installer_scripts/` by default). `software path` prints both script directories, and `software validate` fails if a referenced script is missing or its name is not unique across the user and library script directories.

---

## Current command groups

These are the child commands exposed by the current live help.

`repos`:

- `sync`
- `register`
- `list`
- `edit`
- `path`
- `init`
- `validate`
- `action`
- `version`
- `guard`

`config`:

- `interactive`
- `dotfiles`
- `edit`
- `path`
- `init`
- `validate`
- `copy-assets`
- `export-example`
- `init-script`
- `terminal`
- `setup`

`config dotfiles` provides `sync`, `collect`, `register`, `export`, `import`, `path`, `init`, `validate`, and `status`. `path`, `init`, and `validate` locate, initialize, or validate the managed mapping. They are also available as `config path/init/validate dotfiles`; `config export-example dotfiles` exports its example and schema. Secrets are managed under `vault`.

`config dotfiles register` and `data register` accept only `--source user`, which is also the default. `--source` uses `-s`. Dotfile registration stores files under the user `mapper/files` directory by default; `--destination` selects an explicit storage directory.

`config dotfiles sync --source` / `-s` selects `user`, `library`, or `all` mappings. `library` contains only bundled settings mappings backed by `~/.config/stackops/settings`; `user` uses your mapper, and `all` combines both. An entry in your mapper replaces the library entry with the same group and name: `library` skips it and `all` uses yours. `devops config dotfiles collect` builds your mapper from what is on this machine: personal files (ssh, gpg, rclone, and similar) and your own versions of library settings (yazi, helix, and so on). It stores them in `~/dotfiles`, links them back, and skips anything identical to the packaged settings or already managed another way. Without options it only prints the plan; `--which` or `--interactive` selects the groups to collect. Sync processes all entries selected by that source and `--which`.

Generic `config` management commands and the dotfile/data `path`, `init`, and `validate` commands use `--custom-path` to select an explicit file. Standalone `repos` management commands retain `--path`.

`data`:

- `sync`
- `register`
- `list`
- `subset`
- `encrypt`
- `decrypt`
- `path`
- `init`
- `validate`
- `edit`

`data edit` and `config edit data` both edit the backup mapping.

`self`:

- `install`
- `clone`
- `update`
- `status`
- `explore-cli`
- `explore-python-api`
- `readme`
- `docs`
- `build-installer`
- `download-installer`
- `release`
- `build-docker`
- `build-graph`
- `build-assets`

`network`:

- `share-terminal`
- `share-server`
- `send`
- `receive`
- `share-temp-file`
- `show-address`
- `vscode-share`
- `ssh`
- `cloudflare`
- `device`

`vault`:

- `search`
- `load`
- `stats`
- `subset`
- `add`
- `rotate`
- `delete`
- `path`
- `init`
- `validate`
- `bitwarden`

`vault bitwarden`:

- `search`
- `load`
- `login-and-unlock`
- `export-session`
- `sync`
- `clean-cache`

`security`:

- `scan`
- `status`
- `list`
- `upload`
- `download`
- `install`
- `report`
- `history`
- `export`

`routines`:

- `setup`
- `status`
- `new`
- `path`

`security` lives directly under `devops`. `self` contains StackOps management commands and `status` for inspecting machine, repository, application, and configuration state; its developer commands (`docs`, `release`, `build-docker`, `build-graph`, and `build-assets`) are only available with a local source checkout at `~/code/stackops`. `self build-assets` provides `cli-graph`, `charts`, and `skill-refs`.

---

## `repos guard`

`guard` syncs a Git repository through an encrypted archive in cloud storage. Your local working files and `.git` history stay readable; GPG encrypts the archive before upload and decrypts it locally after download. Git handles merging on your machine, while rclone transfers the encrypted archive.

```bash
devops repos guard ~/code/private-repo --cloud myremote --message "sync before travel"
```

When both the local repository and cloud archive exist, the flow is:

```mermaid
flowchart TB
    subgraph cloud["Cloud storage · rclone remote"]
        remote["Repository archive<br/>repo.zip.gpg · encrypted"]
    end

    subgraph machine["Local machine"]
        downloaded["Downloaded archive<br/>repo.zip.gpg · encrypted"]
        copy["Temporary copy of cloud repository<br/>Readable files + .git"]
        local["Your local Git repository<br/>Readable files + .git"]
        integration["Isolated Git worktree<br/>Merge local and downloaded history"]
        updated["Updated local Git repository<br/>Readable files + .git"]
        archive["Repository ZIP<br/>Files + .git history · unencrypted"]
        encrypted["Archive ready to upload<br/>repo.zip.gpg · encrypted"]

        downloaded -->|"2. GPG decrypt + unzip"| copy
        local -->|"3. Commit changes; create worktree"| integration
        copy -->|"4. Git fetch HEAD + merge"| integration
        integration -->|"5. Fast-forward after successful merge"| updated
        updated -->|"6. Zip repository"| archive
        archive -->|"7. GPG encrypt"| encrypted
    end

    remote -->|"1. Download with rclone"| downloaded
    encrypted -->|"8. Upload with rclone; replace cloud archive"| remote
```

- **Encryption:** by default, GPG encrypts to your own key; restoring requires its private key. Supplying `--password` selects symmetric encryption with that password; `--password-file`, `-F` (a file, or `-` for stdin) does the same and keeps the password off the command line.
- **Archive contents:** repository files and `.git` history are encrypted together. `--gitignore`, `-I` takes `include` or `respect` for Git-ignored files; when omitted, a registered repository keeps its saved setting and an unregistered one excludes them.
- **Settings:** without `--cloud`, guard uses the storage profile saved for the repository in the repository specification (`--specs-path`, `-s`), otherwise the default rclone remote from the StackOps config.
- **Mode:** `--mode`, `-M` selects `merge` (the default), `overwrite-local` to replace the local repository with the cloud copy, or `overwrite-remote` to replace the cloud archive with the local repository. Overwrite modes never merge.
- **First sync:** if the cloud archive is missing, guard stops without uploading unless `--create-remote`, `-R` is passed; with it, guard commits local changes and publishes the first encrypted archive. If the local repository is missing, it downloads, decrypts, and restores the cloud copy.
- **Conflicts:** guard handles merge conflicts in the isolated worktree using `--on-conflict`: `ask` (the default), `stop-on-conflict`, `merge-accept-remote`, or `merge-accept-local`. Stopping preserves that worktree and the downloaded copy for inspection; the live repository keeps its local commit without receiving merge conflict markers.

---

## `repos version`

Capture and restore named repository states in the workspace's `versions.json`:

| Command | Behavior |
| --- | --- |
| `declare VERSION --message TEXT` | Record repository commits, branches, remote information, and whether each working tree is dirty |
| `list` | List declared versions |
| `status VERSION` | Compare a declared version with the current repositories |
| `checkout VERSION` | Restore an existing repository collection to the declared commits and branches; `--dry-run` previews without fetching or changing repositories |

All four accept `--directory`, `-d` to select the workspace; the default is the current directory. `declare --recursive`, `-r` includes nested repositories. `declare`, `status`, and `checkout` accept `--specs-path`, `-s` for the repository registry that holds sync settings; `list`, `status`, and `checkout` accept `--json`, `-j`. Checkout refuses dirty current repositories and versions captured with dirty repositories; it fetches a missing commit from the recorded remotes or guard archive (`--password`, `-p` for password-encrypted archives, or `--password-file`, `-F` to read it from a file or stdin) but does not clone missing repositories.

```bash
devops repos version declare baseline --message "Before dependency updates" --directory ./workspace
devops repos version list --directory ./workspace
devops repos version status baseline --directory ./workspace
devops repos version checkout baseline --directory ./workspace --dry-run
```

---

## `data encrypt` and `data decrypt`

These local operations use GPG without uploading data or registering a backup entry. `encrypt PATH` accepts a file or folder; folders are archived first. `decrypt PATH` accepts a `.gpg` file and extracts a recognized folder archive after decryption. Both preserve the input and refuse an existing output path unless `--overwrite`, `-f` is passed.

Both commands accept `--encryption`, `-e` (`symmetric`/`s` or `asymmetric`/`a`), `--password`, `-p`, and `--output`, `-o`. Symmetric encryption is the default and prompts for a password when omitted; `--password-file`, `-F` (a file, or `-` for stdin) and `--password-env`, `-E` (an environment variable name) supply it without a prompt. For asymmetric encryption, `encrypt --recipient`, `-r` selects a GPG key; otherwise it uses the user's own key. Folder encryption supports `--compression`, `-c` with `zip` (default), `tar.gz`, `tar.bz2`, or `tar.xz`.

```bash
devops data encrypt ./notes.txt
devops data decrypt ./notes.txt.gpg --output ./restored-notes.txt
devops data encrypt ./project --encryption asymmetric --compression tar.gz
devops data decrypt ./project.tar.gz.gpg --encryption asymmetric --output ./restored-project
```

---

## `scripts`

```bash
devops scripts run [OPTIONS] [NAME] [SCRIPT_ARGS]...
```

Current behavior:

- `NAME` can be a predefined script name or a raw command string
- when `NAME` is a direct script file path, `run` executes it without searching the configured script roots. An explicit file overrides `--source`, including `--source dynamic`
- `--source`, `-s` selects search locations: `all/a`, `workspace/w`, `user/u`, `library/l`, or `dynamic/d`
- `--source workspace` or `-s w` searches `<workspace-root>/.stackops/scripts` and `.stackops/scripts` in each immediate child directory of the root that has one, labelled `workspace:<child>`. The root is the enclosing Git repository root, including from a subdirectory, or the current directory when it contains at least two immediate child Git repositories. Outside these locations, explicit `workspace` fails and `all` searches the remaining sources
- `--github USERNAME`, `-g USERNAME` searches only `github.com/USERNAME/machineconfig/scripts`, subfolders included, for `.py`, `.sh`, and `.ps1` scripts on the default branch of that public repository, then downloads the match to `~/tmp_results/tmp_scripts/github/USERNAME` and runs it. A local file named `NAME` is ignored. It cannot be combined with `--source` or `--command`
- `--interactive`, `-i` enables interactive selection, so `NAME` can be omitted
- `--command`, `-c` runs the input as a command
- `scripts list` prints available scripts (`--json`, `-j` for names, paths, and sources); `scripts path [NAME]` prints a resolved path or the search locations; `scripts edit NAME` opens a script from `workspace/w`, `user/u`, or `library/l`, or searches those locations with `all/a`, in the `--editor`, `-e` of choice (`hx`, `nano`, or `code`; omitted, `default_editor` from the StackOps config, else `hx`)
- `--subprocess`, `-S` runs shell scripts in a child Bash or PowerShell process instead of sourcing them in the caller
- put StackOps run options before `NAME`; arguments after it are forwarded to the script

Examples:

```bash
devops scripts list
devops scripts run -s library deploy
devops scripts run -s workspace deploy
devops scripts run -S deploy.sh
devops scripts run --github thisismygitrepo gh accounts
devops scripts run --command "echo hello"
devops scripts path deploy
devops scripts edit deploy --source user
```

---

## `routines`

Routines and workflows are scripts, prompts and layouts that run on a schedule. [Dagu](https://docs.dagu.sh) runs them, and StackOps is only a front for it: `devops routines` installs Dagu, shows how it stands and writes starter workflow files. Running, stopping, history and the web page are Dagu's own commands (`dagu --help`). See [Routines and workflows](../guide/routines.md).

StackOps does not start Dagu or keep it running. Start it with `dagu start-all`; how it starts by itself is yours to choose: an entry in your `startup.yaml` (`utils machine autostart-add`), a service of your operating system, or anything else.

```bash
devops routines setup
devops routines status [--json]
devops routines new NAME [OPTIONS]
devops routines path
```

Current behavior:

- `setup` installs Dagu from the software catalog when it is not on `PATH`, creates Dagu's workflow folder (`~/.config/dagu/dags`) when it is missing, and prints the same report as `status`. It leaves the folder alone when your dotfiles already hold a copy that is not linked on this machine, and prints the command that links it. It does not start Dagu.
- `status` reports whether Dagu is installed, whether a Dagu process that runs workflows on schedule is running (`dagu start-all` or `dagu scheduler`), how many workflow files there are, and whether the workflow folder is kept in your dotfiles. It then lists each routine with its schedule, where it runs (this machine only, another machine, every machine, or its own conditions) and the command of its first step, read from the file as written, and ends with the address of Dagu's own page, taken from Dagu's settings file. `--json`/`-j` prints the same as JSON; the Routines page of the web UI is drawn from it.
- The workflow folder is one of the entries of the bundled dotfiles catalog. `devops config dotfiles collect --which dagu` moves it into your dotfiles and links it back; on another machine `devops config dotfiles sync down --source user --which dagu` links it there. `status` prints the one that applies.
- `new NAME` writes `NAME.yaml` into the workflow folder and has Dagu check it; a file Dagu does not take is removed and its objection is printed. `--kind`/`-k` chooses what it runs: `prompt` (the default; a saved prompt, through `agents run-prompt --non-interactive --context-name`), `script` (one of your scripts: a `.py` run by `uv`, a `.sh` by `bash`, a `.ps1` by `pwsh`), or `layout` (a terminal layout of your dotfiles). `--target`/`-t` names the prompt or layout, or the script by name or file path as `devops scripts run` takes it; it defaults to `NAME`. `--schedule`/`-s` sets when it runs, as a cron expression or a word such as `@daily`; without it the starter has no schedule.
- A starter keeps the routine to the machine it was written on, with a `preconditions:` block that compares `hostname`, because every machine that shares the folder and runs Dagu reads the file. On another machine a run ends as "aborted". `--any-machine`/`-a` leaves the block out.
- A starter stops a run after 30 minutes and does not retry a failed one. These are lines in the file, as is everything else: StackOps does nothing more with a routine once it is written.
- `path` prints the workflow folder and its place in the dotfiles as JSON.

Examples:

```bash
devops routines setup
devops routines new morning-inbox --target triageInbox --schedule "30 7 * * 1-5"
devops routines new backup --kind script --target backup.py --schedule "@daily"
devops routines new work --kind layout --any-machine
devops routines status
dagu start morning-inbox
```

---

## `vault`

```bash
devops vault COMMAND [ARGS]...
```

Current behavior:

- `search` lists matching StackOps secret bundles without loading environment variables; `--load/-L` also defines them in the calling shell, `--copy/-C KEY` copies one environment key's value to the clipboard, and `--json` prints the matching entries including secret values
- `load` selects bundles and loads their environment variables; it uses the same terms and selectors as `search`, and `--command/-c` runs one command with them instead
- `add` appends a new login entry, or replaces an existing one with `--replace`; `stats` and `subset` inspect or export selected entries
- `rotate` replaces values in one secret bundle and records its rotation date; `delete` removes secret bundles, whole logins, or single keys
- `path`, `init`, and `validate` manage the secrets file and schema
- `--source/-s` selects `workspace/w` or `user/u`; `search`, `load`, `stats`, `rotate`, and `delete` also accept `all/a`
- The workspace secrets file is `<workspace-root>/.stackops/secrets/secrets.json`. The root is the enclosing Git repository root, including from a subdirectory, or the current directory when it contains at least two immediate child Git repositories. Reads also include `.stackops/secrets/secrets.json` from each immediate child directory of the root that has one, labelled `workspace:<child>`; `add`, `subset`, `init`, and `validate` use the root file, while `rotate` and `delete` update the file that holds the matched selection. Outside these locations, explicit `workspace` fails and `all` includes only `user`; select `user` or pass a custom file
- `--custom-path/-p` selects exactly one secrets file and overrides `--source`, including `--source all`
- With no source or custom file, `search` and `load` prefer an existing workspace file and otherwise use the user file; `stats` reads all available sources
- `bitwarden search` lists matching Bitwarden items without secret values; `--copy/-C` copies `password`, `username`, or `totp` to the system clipboard, `--load/-L` defines the item's custom fields as environment variables, and `--json` or `--raw` print the items including secret values
- `bitwarden load` loads a Bitwarden item's custom fields into environment variables, or runs one command with them via `--command/-c`
- `bitwarden login-and-unlock` loads Bitwarden API credentials from StackOps secrets, unlocks the vault, and saves `BW_SESSION` locally
- `bitwarden export-session` defines the saved `BW_SESSION` in the calling shell, the way `load` defines variables; it requires the StackOps shell wrapper
- `bitwarden sync` synchronizes Bitwarden with the server and refreshes cached searches
- `bitwarden clean-cache` removes cached search results and any saved session token

Examples:

```bash
devops vault search github
devops vault load github --name github
devops vault load github --source user
devops vault search github --source all
devops vault search github --custom-path ./secrets.json
devops vault add --source workspace
devops vault rotate --source user --name github-personal
devops vault delete --name github-personal --dry-run
devops vault validate --custom-path ./secrets.json
devops vault bitwarden login-and-unlock --account-name dev
devops vault bitwarden search github --copy password
devops vault bitwarden load github-token
devops v s github --json
devops vault bitwarden export-session
devops vault bitwarden sync
devops vault bitwarden clean-cache
```

---

## Working with nested apps

The nested groups above are lazily loaded Typer apps. The exact leaf commands and flags live under those subtrees, so use help at the branch you care about:

```bash
devops repos --help
devops software --help
devops scripts --help
devops config --help
devops data --help
devops self --help
devops network --help
devops vault --help
devops vault bitwarden --help
devops self status --help
devops security --help
devops self docs --help
devops config terminal --help
```
