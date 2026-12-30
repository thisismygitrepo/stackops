
import type { Explanation } from "../catalog";

// The words of the Load secrets explainer (devops vault load, and the page that starts it). The drawing is app/explainers/vault_load.svg.
// Sources: helpers_devops/cli_config_secrets_selection.py, cli_config_secrets_actions.py, cli_config_secrets_support.py, vault_environment.py, scripts/linux/wrap_stackops, helpers_webui/vault_load_plan.py, vault_load_launch.py, runs.py, spaces/vault/load_*.js and SECURITY.md.
const HANDOFF = "~/tmp_results/tmp_scripts/stackops";
const YOURS = "~/dotfiles/stackops/secrets/secrets.json";
const PROJECT = ".stackops/secrets/secrets.json";

export const WORDS: Explanation = {
  title: "How a secret reaches a terminal",
  headline: "Names are shown, values are handed over",
  lead: [
    "The vault is kept in JSON files on this machine, and they are not encrypted. Loading reads the secrets you chose and sets each value as an environment variable of one shell, under its own name.",
    "The page and the command show names. A value shows only where you ask for it. Once loaded, it can be read by that shell and by whatever is started from it, until the shell ends. This is how it goes on macOS and Linux.",
  ],
  variants: { label: "The values go to", options: [["page", "A terminal from this page"], ["shell", "The shell you are in"]] },
  steps: [
    {
      name: "Choose", where: "before anything runs", tone: "plain", places: ["you"],
      text: {
        page: "You tick the secrets a terminal should have. The page lists every name they would set, such as `OPENAI_API_KEY`, before anything starts. A value is not in the page. One is fetched only when you ask to show or copy it on its row.",
        shell: "You name what to load with words or with exact options. Words are matched against the labels of each login and secret and the names of its values, never against a value. More than one match is refused, unless you add `--all-matches` or choose with `--interactive`.",
      },
      command: { shell: "devops vault load openai" },
      sees: {
        page: "The list holds the secrets of your own vault file, of this project's and of any other file you choose.",
        shell: "The line you typed is all your shell history gets. It holds your words and no value.",
      },
    },
    {
      name: "Start", where: "from you to the command", tone: "plain", places: ["you", "command"],
      text: {
        page: "You press Open the terminal. The server works out a `devops vault load` run for your ticks and checks it against the vault files as they are now. The run ends in `--command`, which says what to start with the values. The Activity panel then starts that run.",
        shell: `In a bash or zsh that StackOps set up, \`devops\` goes through a small wrapper function. The wrapper makes up a file path under \`${HANDOFF}\` for this one run and passes it to the command alone. Without the wrapper the command stops, because it has no way into your shell.`,
      },
      sees: {
        page: "The run's arguments name the file, the logins, the secrets and the value names. No value is among them, and none is in the task's title.",
        shell: "With `--command 'aws s3 ls'` no wrapper is needed. The command starts that one program with the values, the way this page starts a terminal, and your shell never holds them.",
      },
    },
    {
      name: "Read", where: "from the vault file", tone: "store", places: ["vault", "command"],
      text: {
        page: `\`devops vault load\` opens the vault file each ticked secret is in and picks those secrets out. Your own file is \`${YOURS}\`. This project's is \`${PROJECT}\` at the project's root.`,
        shell: `\`devops vault load\` opens the vault file and picks the secret out. With no \`--source\` it reads this project's file, \`${PROJECT}\` at the project's root, when there is one. Otherwise it reads your own, \`${YOURS}\`.`,
      },
      sees: "The file is plain JSON. Whatever can read that file can read every value in it.",
    },
    {
      name: "Hand over", where: "from the command to the shell", tone: "lock", places: ["command", "terminal"],
      text: {
        page: "The command starts a new process with the values as its environment variables, so they go from one program's memory to the next. That process says what the terminal holds, by name and never by value, and then becomes your shell. With One program the command starts that program instead, as typed and without a shell.",
        shell: "The command writes the values to a file only your account can read, one `export` line each, and beside it a short script without values. It prints the names and exits. The wrapper then reads the script into your shell. That sets the variables and deletes the file of values.",
      },
      sees: {
        page: "One call of the command writes no file. Ticks from several logins can take more calls, and each further call passes its values through a private file that is deleted once read.",
        shell: `For that moment the values are on disk, under \`${HANDOFF}\`. A run that is cut off in between can leave the file there. The short script stays and holds no value.`,
      },
    },
    {
      name: "Use", where: "in that shell", tone: "lock", places: ["terminal"],
      text: {
        page: "Whatever you run in that terminal can read the values, and so can anything those programs start. A terminal you open elsewhere does not have them.",
        shell: "Your shell now holds the values. Every program you start from it gets a copy, and so does anything those programs start. Other terminals do not have them.",
      },
      sees: {
        page: "The Activity panel keeps what that terminal prints. A value you print there can stay in the task's output until you remove the task.",
        shell: "StackOps does not watch what a program does with a value once it has it.",
      },
    },
    {
      name: "Gone", where: "when that shell ends", tone: "plain", places: ["terminal"],
      text: {
        page: "The loaded values are gone when that terminal ends. That is when you type `exit`, press Stop or remove its task. Hiding the Activity panel does not end it. A program you started there that is still running keeps the copy it got.",
        shell: "The values stay until that shell ends. `unset OPENAI_API_KEY` drops one sooner. A program that is already running keeps the copy it got.",
      },
      sees: {
        page: "Loading does not change the vault file. To have the values again, load them again.",
        shell: "Loading does not change the vault file. A new terminal starts without the values.",
      },
    },
  ],
  ledger: {
    title: "Who holds what", when: "once the values are loaded",
    columns: [{ name: "Names", tone: "plain" }, { name: "Values", tone: "lock" }],
    rows: [
      ["The vault file", true, true],
      ["This page", true, false],
      ["The command line of the load", true, false],
      ["A file on the way", false, false],
      ["That shell and what runs in it", true, true],
      ["Any other terminal", false, false],
    ],
    notes: [
      {
        page: "The page shows a value only when you ask for it, on that value's row.",
        shell: "During the load the values were in a private file for a moment. Your shell deleted it after reading it.",
      },
    ],
  },
};
