import { useState, type ReactNode } from "react";
import type { ListState, SetupState } from "../../../../../api/contracts";
import { Icon, toast } from "../../../../../scripts/dom";
import { api } from "../../../../../scripts/state";
import { Combo } from "../../../combo";
import type { AppContext } from "../../../context";
import { confirmAction } from "../../../overlays";
import { plural } from "../../../words";
import { Button } from "../../../controls";
import { quietRun, reasonOf } from "../model";
import type { STEPS, stepsDone } from "../words";

const UNREAD = "This cannot be read or set while the StackOps defaults file fails its check.";
const pageLink = (href: string, label: string) => (
  <a className="settings-step-link" href={href}>
    <span>{label}</span>
    <Icon name="arrow" size={13} />
  </a>
);

type PickerProps = Pick<AppContext, "activity"> & {
  value: SetupState;
  picked: string;
  pick: (name: string) => void;
};

export function AgentPicker({ activity, value, picked, pick }: PickerProps) {
  const [saving, setSaving] = useState(false);
  const combo = (
    <Combo
      value={picked}
      {...{
        label: "Default coding agent",
        readOnly: true,
        emptyText: "No agents to choose from",
        placeholder: value.agent ? `Yours: ${value.agent}` : `Default: ${value.agent_in_use}`,
        suggest: () =>
          value.agents.map(name => ({
            value: name,
            label: name,
            hint: name === value.agent ? "Your choice now" : name === value.agent_in_use ? "In use now, not chosen" : "",
          })),
        onPick: option => pick(option.value),
      }}
    />
  );

  async function save() {
    setSaving(true);
    try {
      const saved = await quietRun(activity, {
        title: `Make ${picked} the default agent`,
        emoji: "🤖",
        runArguments: ["devops", "config", "setup", "agent", "--agent", picked],
      });
      if (saved) {
        pick("");
        toast(`${picked} is now the default coding agent.`, "info");
      }
    } catch (error) {
      toast(reasonOf(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-step-pick">
      {combo}
      <Button data-action="main" small primary={Boolean(picked) && picked !== value.agent} onClick={save} disabled={saving || !picked || picked === value.agent}>
        Save
      </Button>
    </div>
  );
}

const CLOUD_PATH = "devops config setup cloud";

// The cloud backups go to: one of the accounts rclone knows, saved by the same command the guided setup runs. The folder on that cloud and
// whether copies are encrypted stay as they are; those two are lines of the StackOps defaults file.
export function CloudPicker({ activity, value }: Pick<PickerProps, "activity" | "value">) {
  const [picked, pick] = useState("");
  const [saving, setSaving] = useState(false);
  const combo = (
    <Combo
      value={picked}
      {...{
        label: "Cloud for backups",
        readOnly: true,
        emptyText: "rclone has no cloud account yet",
        placeholder: value.cloud ? `Yours: ${value.cloud}` : "Choose a cloud",
        suggest: async () => {
          const { fields } = await api.choices(CLOUD_PATH);
          return (fields.cloud?.choices ?? []).map(name => ({ value: name, label: name, hint: name === value.cloud ? "Your choice now" : "" }));
        },
        onPick: option => pick(option.value),
      }}
    />
  );

  async function save() {
    setSaving(true);
    try {
      const saved = await quietRun(activity, {
        title: `Back up to ${picked}`,
        emoji: "⛅",
        runArguments: [...CLOUD_PATH.split(" "), "--cloud", picked, "--yes"],
      });
      if (saved) {
        pick("");
        toast(`Backups now go to ${picked}.`, "info");
      }
    } catch (error) {
      toast(reasonOf(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-step-pick">
      {combo}
      <Button data-action="main" small primary={Boolean(picked) && picked !== value.cloud} onClick={save} disabled={saving || !picked || picked === value.cloud}>
        Save
      </Button>
    </div>
  );
}

type Step = (typeof STEPS)[number];
type StepDetail = { about: string; state: string; problem?: string; actions: ReactNode };

export function describeStep(
  step: Step,
  value: SetupState,
  done: ReturnType<typeof stepsDone>,
  { activity }: AppContext,
  pickers: { agent: ReactNode; cloud: ReactNode },
  next: boolean,
): StepDetail {
  const unread = done[step.id] === null;
  const guided = (label: string, title: string, hint: string) => (
    <Button
      data-action="main"
      small
      primary={next}
      title={hint}
      onClick={() =>
        activity
          .start({ title, emoji: step.emoji, arguments: step.path.split(" "), interactive: true, reveal: true })
          .catch(error => toast(error.message))
      }
    >
      {label}
    </Button>
  );
  const listed = (list: ListState, word: string, empty: string, none: string) =>
    list.problem ? "" : !list.exists ? none : !list.count ? empty : `${plural(list.count, word)} on your list.`;

  switch (step.id) {
    case "cloud":
      return {
        about:
          "Where backups go when a command names no cloud. StackOps keeps the name of one of your rclone remotes, and the sign-in stays with rclone.",
        state: unread ? UNREAD : value.cloud ? `Backups go to ${value.cloud}.` : "No cloud chosen. Backing up asks which one every time.",
        actions: !unread && (
          <>
            {pickers.cloud}
            {pageLink("#/data", "Data")}
          </>
        ),
      };
    case "agent":
      return {
        about: "The coding agent that agent commands start when you name none.",
        state: unread
          ? UNREAD
          : value.agent
            ? `${value.agent} is your choice.`
            : `Not chosen. Commands use ${value.agent_in_use} until you pick one.`,
        actions: !unread && (
          <>
            {pickers.agent}
            {pageLink("#/agents", "Agents")}
          </>
        ),
      };
    case "multiplexer": {
      const role = (chosen: string, used: string, what: string) =>
        chosen ? `${used} for ${what} is your choice` : `${used} for ${what} is the built-in default`;
      // The step is set up once both defaults are the person's own choice. While only one of them is, the button names the other and opens
      // the page on it. A bare "Choose" would lead to a page whose first default already reads "Your choice".
      const unpicked = unread ? [] : [!value.session_multiplexer && "session", !value.agent_multiplexer && "agent"].filter(Boolean);
      const label = done.multiplexer
        ? "Change"
        : unpicked.length === 1
          ? `Choose for ${unpicked[0] === "session" ? "sessions" : "agents"}`
          : "Choose";
      const href = unpicked.length === 1 ? `#/sessions/multiplexer/${unpicked[0]}` : "#/sessions/multiplexer";
      return {
        about: "The program that holds your terminal sessions, and the one agents are looked for in.",
        state: unread
          ? UNREAD
          : `${role(value.session_multiplexer, value.session_multiplexer_in_use, "sessions")}; ${role(value.agent_multiplexer, value.agent_multiplexer_in_use, "agents")}.`,
        actions: !unread && (
          <a data-action="main" className={`btn small ${next ? "primary" : "plain"}`} href={href}>
            <span>{label}</span>
          </a>
        ),
      };
    }
    case "data":
      return {
        about: "Files and folders StackOps keeps a copy of in your cloud storage.",
        state: listed(value.backups, "backup", "Your backup list is empty.", "No backup list yet."),
        problem: value.backups.problem,
        actions: (
          <>
            {guided("Add one, step by step", "Add a backup, step by step", "Asks what to back up and where, in the activity panel")}
            {pageLink("#/data", "Data")}
          </>
        ),
      };
    case "dotfiles":
      return {
        about: "Settings files of your tools, kept in your dotfiles folder and linked back to where each tool looks.",
        state: listed(value.dotfiles, "file", "Your dotfiles list is empty.", "No dotfiles list yet."),
        problem: value.dotfiles.problem,
        actions: (
          <>
            {guided("Add one, step by step", "Add a dotfile, step by step", "Asks which file to take in, in the activity panel")}
            {pageLink("#/dotfiles", "Dotfiles")}
          </>
        ),
      };
    case "layouts": {
      const install = async (overwrite: boolean) => {
        const sure =
          !overwrite ||
          (await confirmAction({
            title: "Replace your layouts?",
            confirm: "Replace them",
            tone: "danger",
            body: `Your layouts file${value.layouts.count ? ` and the ${plural(value.layouts.count ?? 0, "layout")} in it` : ""} are overwritten with the starter layouts StackOps ships. There is no undo.`,
          }));
        if (!sure) return;
        const went = await quietRun(activity, {
          title: "Install the starter layouts",
          emoji: step.emoji,
          runArguments: [...step.path.split(" "), ...(overwrite ? ["--overwrite"] : [])],
        }).catch(error => toast(error.message));
        if (went) toast("The starter layouts are in your layouts file.", "info");
      };
      return {
        about: "Ready-made terminal workspaces to start from. Edit them or add your own on Sessions.",
        state: value.layouts.problem
          ? ""
          : value.layouts.exists
            ? `${plural(value.layouts.count ?? 0, "layout")} in your file.`
            : "No layouts file yet.",
        problem: value.layouts.problem,
        actions: (
          <>
            {value.layouts.exists ? (
              <Button data-action="main" small title="Overwrites your layouts file. Asks first." onClick={() => install(true)}>
                Replace with the starters
              </Button>
            ) : (
              <Button data-action="main" small primary={next} onClick={() => install(false)}>
                Install starter layouts
              </Button>
            )}
            {pageLink("#/sessions", "Sessions")}
          </>
        ),
      };
    }
    case "secrets":
      return {
        about: "Logins and keys StackOps can hand to the commands that need them. Only you can read the file.",
        state: value.logins.problem ? "" : value.logins.exists ? `${plural(value.logins.count ?? 0, "login")} saved.` : "No vault yet.",
        problem: value.logins.problem,
        actions: value.logins.exists ? (
          <a data-action="main" className="btn small plain" href="#/vault">
            <span>Open the vault</span>
          </a>
        ) : (
          guided(
            "Create it, step by step",
            "Create the vault",
            "Asks for a first login in the activity panel. What you type for a secret stays hidden.",
          )
        ),
      };
  }
}
