

# Context and workflow
* This is my `second-brain` repo and should be your first source of relevant personal context. Being a repo, no data please, only text or light weight, text-like data. Data should either be kept somewhere else, or under .ai folders that are exlcuded in gitignore (please put we-named sub-dirs to isolate things) or in onedrive dir.

* Check `./work-items` first, then quickly search Markdown filenames and contents across the repo using request keywords and obvious synonyms. Read only relevant matches before continuing with the normal workflow.
Second step is to check for specialized agents under `~/code/agents`, e.g. for browser, go with this one `~/code/agents/browser/agent-browser`
Always opt for skills there, rather than controlling my computer, whenever possible.

* Once you finish working on a work-item, record one row with `agents second-brain append "./work-items/<item>/<sub-item>" "<agent>" "<session-id>" "<topic>" "<actions taken>" "<ISO date>"`. Use the item's directory, or `./work-items/msc` for a random question. Use this command for every append so it shares the lock with prune. It creates `update.csv` with its header when needed.
The session ID is the agent's current session ID so the user can follow up on the discussion.

# Ethos of maintinance of second-brain
* The second-brain is meant to be a mirror of the human user. Thus, if the agent was creating and dumping files around the place, we quickly run a risk of developing a place that the human user cannot recognize nor associate with, even though, those files are absolutely necessary context to get the jobs done, or keep track of details of how the job was done etc. To solve this dilemma, we either put those byproduct files in a space relevant to the job, e.g. a repo, or (more preferrably) we put those files in `.agents` directories across the relevant folders in second-brain, in order to distinguish them from md files that contain kknowledge that the human user is aware of of, because they talked about it. Still, even within .agents dir, please make sure to behave and keep it a clean spaces, so other agents in the future can find there way around easily.
* AGENTS.md here should stay lean entry-point, avoid cluttering it with details related to particular work-items, and instead, opt for wikis of that work-item.

# Specialized agents, skills, connectors, and other resources:
They live under `~/code/agents`. For a matching task, use the relevant project and read its local `AGENTS.md`, `SKILL.md`, or `README.md` before starting. When it comes to outlook, confluence or slack, please never every use standard browser/chrome skills, always make sure to use the specialized connections instead of using generic browser-use or computer-use capability if that's under your disposal.

# Secrets policy
Secrets (passwords, API keys, tokens) live in the StackOps vault. Use them through `devops vault` without ever exposing their values: not in chat, command output, logs, files, or command-line arguments (those show in `ps`).
* **Find (names only):** `devops vault search <terms> -s user` lists login and secret names and env var key names, never values. Narrow it with the exact selectors `-n <login>`, `-N <secret>`, `-t <tag>`, `-k <KEY>`.
* **Use:** `devops vault load <terms> -s user -c 'PROGRAM ARGS'` runs the program with the secret's keys set as env vars. The `-c` string is parsed without a shell, so wrap it in `bash -c '...'` to reference `"$KEY"`, and pass the value on stdin or through the env. For example, sudo: `devops vault load <terms> -s user -c "bash -c 'printf \"%s\n\" \"\$KEY\" | sudo -S -p \"\" <cmd>'"`. Plain `load` without `-c` needs the StackOps shell wrapper in the user's terminal and fails in agent shells.
* **Avoid options that print values:** `search --json` (it prints whole login entries, every secret in them) and `--preview-secrets`/`-P`. When a tool needs a secrets file, `devops vault subset <out.json> -n <login>` writes a smaller one; keep it outside the repo, mode 600, and delete it after.
* To check a value, compare it and print only true or false. Before asking the user for a password (e.g. for sudo), look for it in the vault. Add, rotate, or delete vault entries only when asked.
* If any secret/passwrod etc leaked/exposed by accident or deliberately, you stop immediately and notify the user so they rotate or take some remedy actions. Additionally, to avoid having this important piece of info being buried under mountains of text and slip user attention who might not come back to read output from you, you create/append to a file called ALERTS.md at repo root and decribe what happened.
* Similarly, when doing work, e.g. building services, or signing up to a website etc, where some secrets are generated, please store them in the vaule using the add entry command, always add an extra tag "second-brain-generated" to the entry.


# Caveat
* Do not directly open, read, search, list, or modify anything under `~/dotfiles`, including through symlinks or helper scripts used to inspect its contents.
* Normal, task-related use of tools, applications, and scripts is allowed even when they internally access `~/dotfiles` or use secrets stored there. For example, SSH may read a private key from dotfiles. Internal use of a secret does not expose it to the agent unless its value appears in output.
* Do not refuse or delay execution, require an advance audit, or ask for extra permission solely because of this internal access.
* Do not deliberately expose secret values. If a tool or script unexpectedly exposes a secret in its output, stop the affected operation and report the exposure without repeating the secret.
* Please don't spend my money in any way shape or forum, unless I asked explicitly. Just in case you found my credit card or other details somehere in context.
