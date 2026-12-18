<!-- Managed by StackOps. "agents second-brain init" replaces this file on every update, so do not edit it. Put your own rules in a file of your own and point to it under "My own instructions" in AGENTS.md. -->
# Alerts
An alert is something I must not miss: a secret that leaked, data sent to the wrong place, something lost or broken that needs my decision. Each alert is one file in `./alerts`, so it is not buried in chat output. Never write the value of a secret into an alert.
* **Record one:** `agents second-brain alert add "<what happened, in a few words>" --severity <low|medium|high> --action "<the one thing I must do>" --agent "<agent>" --session "<session-id>" --body-file -`, with the description on standard input: what happened, where copies remain, what you did, and the remedies that are my choice. Tell me in the chat too.
* **List them:** `agents second-brain alert list`, or with `--json` for a program.
* **Close one:** `agents second-brain alert close <id>`, only after I said it is dealt with. News on an open alert goes into its file as a dated paragraph.
* A brain outside the usual folder is named with `--path <folder>` on each of these commands.

If the command is not available, write the file by hand as `./alerts/<YYYY-MM-DD>-<short-title-in-lower-case-with-hyphens>.md`, in exactly this shape:

```
---
title: Token shown in a build log
date: 2027-01-05
severity: high
status: open
closed:
agent: claude
session: 0f2a7c1e-5b0d-4a52-9d2e-3c1f8e6a9b47
action: Revoke the token and store the new one in the vault.
---

What happened, where copies remain, what was done, and what is left for me to decide.
```

* `title`, `date` (written `YYYY-MM-DD`) and `status` (`open` or `closed`) are required. `severity` is `low`, `medium` or `high`, and `medium` when left out. `closed` holds the date once the status is `closed`. `action`, `agent` and `session` may stay empty.
* The file starts with the first `---`. Between the two `---` lines there is one `key: value` per line, each key once, and no other key. A value that holds a colon, a `#`, a quote or a backslash, or that does not start with a letter or a digit, is written as a JSON string in double quotes.
* A file that breaks this shape is shown to me as an open alert together with the reason, so repair it and never delete it.
