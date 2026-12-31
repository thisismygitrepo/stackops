# Routines and Workflows

A routine is a script, a saved prompt or a terminal layout that runs on a schedule. A workflow is several such steps that depend on each other.

StackOps has no scheduler and no run history of its own for these. [Dagu](https://docs.dagu.sh) runs them: one program, no database, one YAML file per workflow. `devops routines` is a thin front for it, and nothing more.

---

## Who does what

| Part | Done by |
| --- | --- |
| Installing Dagu and creating its workflow folder | `devops routines setup` |
| Showing whether Dagu is installed and running, where the workflow folder stands, and which routines are registered | `devops routines status` |
| Writing a starter workflow file for a prompt, a script or a layout | `devops routines new` |
| Schedules, running now, stopping, timeouts, retries, history, logs and the web page | Dagu itself: `dagu --help` |
| Keeping the workflow folder in your dotfiles | `devops config dotfiles collect` and `sync` |
| Starting Dagu and keeping it running | You |

Once a workflow file is written, StackOps does nothing more with it. Edit it as the [Dagu documentation](https://docs.dagu.sh) describes; `dagu schema dag` lists every field.

---

## Set up

```bash
devops routines setup
devops routines new morning-inbox --target triageInbox --schedule "30 7 * * 1-5"
dagu start morning-inbox
dagu start-all
```

`setup` installs Dagu when it is missing and creates the workflow folder, `~/.config/dagu/dags`. `new` writes `morning-inbox.yaml` there. `dagu start` runs it once now, and `dagu start-all` starts Dagu's scheduler and web page.

---

## In the web UI

Machine › Routines (`#/machine/routines`) shows the same things on one page:

- how Dagu stands: one line for what is in order (Dagu installed and running, where its workflow folder is, whether that folder is kept in your dotfiles), and a card for each thing still to put right, with the button for it, which runs the command a terminal would (`devops routines setup`, or the `devops config dotfiles` command that applies)
- the registered routines, one row each: its schedule, what it runs, and the machine it is kept to, with Edit for its file
- New routine: pick a saved prompt, a script or a layout from what the machine has, then its name, when it runs and where
- a link to Dagu's own page for what ran, how long it took and its output, and one to each routine there, once Dagu is running

The page has no button that starts Dagu, for the reason in the next section. While Dagu is not running, its “Start it at sign-in” button opens Machine › Startup programs with `dagu start-all` typed in as the command to add.

---

## Starting Dagu is yours

StackOps does not start Dagu and does not keep it running. A routine runs when its time comes only while `dagu start-all` (or `dagu scheduler`) is running; `devops routines status` shows whether it is.

How Dagu starts by itself is your choice:

- an entry in your `startup.yaml`: run `utils machine autostart-add "dagu start-all" --kind command` (or put it in one of your scripts and add it with `utils machine autostart-add SCRIPT`)
- a service of your operating system
- by hand, or anything else

A workflow step runs with the environment Dagu was started in, so start Dagu where `PATH` has `agents`, `terminal` and `uv`. `utils machine autostart-add` gives its entry the `PATH` of the shell that adds it.

---

## What a starter holds

```yaml
description: "Run the saved prompt triageInbox"
labels: [stackops, prompt]

schedule: "30 7 * * 1-5"

preconditions:
  - eval: "`hostname`"
    expected: "re:^my-laptop(\\..*)?$"

timeout_sec: 1800
retry_policy:
  limit: 0

steps:
  - id: run
    run: "agents run-prompt --non-interactive --context-name triageInbox"
```

| Lines | Meaning |
| --- | --- |
| `schedule` | A cron expression, or a word such as `@daily` or `@every 2h`. Left out when `--schedule` is not given, and the routine then runs only when started by hand |
| `preconditions` | Keeps the routine to the machine it was written on. Left out with `--any-machine` |
| `timeout_sec` | A run is stopped after 30 minutes |
| `retry_policy` | A failed run is not tried again; the next run is the next scheduled one |
| `steps` | One step. `--kind prompt` runs a saved prompt, `--kind script` runs a `.py` with `uv`, a `.sh` with `bash` or a `.ps1` with `pwsh`, and `--kind layout` launches a terminal layout of your dotfiles |

A layout's command ends once its sessions are up, so Dagu shows the run as finished while they keep working.

---

## Several machines

The workflow folder is an entry of the bundled dotfiles catalog:

```bash
devops config dotfiles collect --which dagu
devops config dotfiles sync down --source user --which dagu
```

The first moves the folder into your dotfiles and links it back. The second links it on another machine. `devops routines status` prints the one that applies.

Every machine that links the folder and runs Dagu reads every file in it. That is why a starter carries the `preconditions` block: on a machine with another name the run ends as "aborted" and nothing is executed. The block compares the output of `hostname`, so edit it if the machine is renamed.

History and logs are Dagu's own data. They are not in the workflow folder and stay on each machine.

---

## Dagu's own first steps

These are Dagu's behavior, seen with Dagu 2.28:

- The first Dagu command that finds the workflow folder empty adds six example workflows to it. None of them has an active schedule. Delete them, or set `skip_examples: true` in `~/.config/dagu/config.yaml` before the first start. `devops routines` itself never adds them.
- The web page asks for an admin account the first time it is opened.
