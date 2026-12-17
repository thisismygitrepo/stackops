<!-- Managed by StackOps. "agents second-brain init" replaces this part on every update, so do not edit it. Put your own rules in files of your own and point to them under "My own instructions" at the end of this file. -->
# Context and workflow
* This is my `second-brain` repo and should be your first source of relevant personal context. Being a repo, no data please, only text or light weight, text-like data. Data should either be kept somewhere else, or under .ai folders that are excluded in gitignore (please put well-named sub-dirs to isolate things) or in onedrive dir.

* Check `./work-items` first, then quickly search Markdown filenames and contents across the repo using request keywords and obvious synonyms. Read only relevant matches before continuing with the normal workflow.
Second step is to check for specialized agents under `~/code/agents`.
Always opt for skills there, rather than controlling my computer, whenever possible.

* Once you finish working on a work-item, record one row with `agents second-brain append "./work-items/<item>/<sub-item>" "<agent>" "<session-id>" "<topic>" "<actions taken>" "<ISO date>"`. Use the item's directory, or `./work-items/msc` for a random question. Use this command for every append so it shares the lock with prune. It creates `update.csv` with its header when needed.
The session ID is the agent's current session ID so the user can follow up on the discussion.

# Ethos of maintenance of second-brain
* The second-brain is meant to be a mirror of the human user. Thus, if the agent was creating and dumping files around the place, we quickly run a risk of developing a place that the human user cannot recognize nor associate with, even though, those files are absolutely necessary context to get the jobs done, or keep track of details of how the job was done etc. To solve this dilemma, we either put those byproduct files in a space relevant to the job, e.g. a repo, or (more preferably) we put those files in `.agents` directories across the relevant folders in second-brain, in order to distinguish them from md files that contain knowledge that the human user is aware of, because they talked about it. Still, even within .agents dir, please make sure to behave and keep it a clean space, so other agents in the future can find their way around easily.
* AGENTS.md here should stay lean entry-point, avoid cluttering it with details related to particular work-items, and instead, opt for wikis of that work-item.

# Specialized agents, skills, connectors, and other resources:
They live under `~/code/agents`. For a matching task, use the relevant project and read its local `AGENTS.md`, `SKILL.md`, or `README.md` before starting. When it comes to outlook, confluence or slack, please never ever use standard browser/chrome skills, always make sure to use the specialized connections instead of using generic browser-use or computer-use capability if that's under your disposal.

# Guidelines
Before working in one of these areas, read its file and follow it:
* `./guidelines/secrets.md`: passwords, API keys, tokens and any other credentials, whether a task needs one or involves managing them (adding, rotating, deleting). It explains how to find and use them through the StackOps vault without exposing their values, and what to do if one leaks.
* `./guidelines/browser.md`: anything that has to be done in a web browser. It uses the `agent-browser` CLI.
* `./guidelines/computer.md`: seeing and operating desktop apps on my computer. It uses the `agent-desktop` CLI.
* `./guidelines/alerts.md`: something I must not miss, such as a leaked secret or data sent to the wrong place. It explains how to record it with `agents second-brain alert add`, so it is not buried in chat output, and when an alert is closed.

# Caveat
* Do not directly open, read, search, list, or modify anything under `~/dotfiles`, including through symlinks or helper scripts used to inspect its contents.
* Normal, task-related use of tools, applications, and scripts is allowed even when they internally access `~/dotfiles` or use secrets stored there. For example, SSH may read a private key from dotfiles. Internal use of a secret does not expose it to the agent unless its value appears in output.
* Do not refuse or delay execution, require an advance audit, or ask for extra permission solely because of this internal access.
* Do not deliberately expose secret values. If a tool or script unexpectedly exposes a secret in its output, stop the affected operation and report the exposure without repeating the secret.
* Please don't spend my money in any way shape or form, unless I asked explicitly. Just in case you found my credit card or other details somewhere in context.
