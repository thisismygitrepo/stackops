import { useState, useSyncExternalStore, useEffect } from "react";
import type { AppContext } from "../../context";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { showSheet } from "../../overlays";
import { button, callout, emojiTile } from "../../widgets";
import { setup, reasonOf } from "./model";
import { ASSETS_HASH, WIZARD_PATH, WIZARD_TITLE } from "./words";

// What the wizard's checklist offers, in its order, with what each choice does and where the same thing is done by itself.
// `needsDotfiles` marks the ones that stop to ask for your dotfiles folder when it is not on this machine.
const CHOICES = [
  {
    emoji: "🐍",
    title: "Install the StackOps commands",
    does: "Installs StackOps with uv, so its commands work in every terminal.",
    where: ["#/machine/update", "Update StackOps"],
  },
  { emoji: "📥", title: "Install the basics", does: "A package manager first, then git and bun.", where: ["#/apps", "Apps"] },
  { emoji: "⚡", title: "Install terminal essentials", does: "The command-line apps StackOps builds on, as one bundle.", where: ["#/apps", "Apps"] },
  {
    emoji: "🐚",
    title: "Set up the shell profile",
    does: "Adds StackOps' line to your shell profile, then copies the packaged settings of every tool into place, over what is there.",
    where: ["#/sessions/shell-profile", "Shell profile"],
  },
  {
    emoji: "🔗",
    title: "Link the packaged settings",
    does: "Copies the packaged settings to this machine and points each tool at them, replacing the settings a tool has now.",
    where: [ASSETS_HASH, "Packaged files"],
  },
  {
    emoji: "🧷",
    title: "Link your own dotfiles",
    does: "Points each tool at the file your dotfiles list names for it, replacing what is there.",
    where: ["#/dotfiles", "Dotfiles"],
    advanced: true,
    needsDotfiles: true,
  },
  {
    emoji: "📚",
    title: "Retrieve repositories",
    does: "Clones every project on your projects list.",
    where: ["#/projects", "Projects"],
    advanced: true,
    needsDotfiles: true,
  },
  {
    emoji: "💾",
    title: "Retrieve data",
    does: "Downloads everything on your backup list from your cloud storage.",
    where: ["#/data", "Data"],
    advanced: true,
    needsDotfiles: true,
  },
];

// The full guided route, `devops config interactive`. A sheet and not a page: there is nothing to explore, only what the wizard offers and one
// button. The wizard itself runs in the activity panel, because it is a checklist in a terminal.
export function open({ activity }: AppContext) {
  void showSheet({ label: WIZARD_TITLE, wide: true }, close => <Wizard activity={activity} close={close} />);
}

function Wizard({ activity, close }: { activity: AppContext["activity"]; close: () => void }) {
  const { value } = useSyncExternalStore(setup.subscribe, () => setup.reading);
  useEffect(() => {
    setup.sync();
  }, []);
  const [starting, setStarting] = useState(false);
  const note =
    value &&
    (value.dotfiles_folder
      ? callout({ tone: "", title: "Your dotfiles folder is on this machine", text: "The three advanced choices read their lists from it." })
      : callout({
          tone: "warn",
          title: "Your dotfiles folder is not on this machine yet",
          text: "The three advanced choices need it. Tick one and the wizard first offers to fetch the folder from another machine, over the local network or SSH.",
        }));
  const body = (
    <div className="sheet-body">
      <header className="tool-head">
        {emojiTile("🤖", WIZARD_PATH, 56)}
        <div>
          <span className="overline">Settings</span>
          <h1>{WIZARD_TITLE}</h1>
          <p>
            One guided run for a new machine. It opens a checklist in the activity panel with nothing ticked. Tick what you want with Space, press
            Enter, and it does those in turn.
          </p>
        </div>
      </header>
      {note}
      <ol className="settings-wizard-list">
        {CHOICES.map(choice => (
          <li>
            {emojiTile(choice.emoji, choice.title, 38)}
            <div>
              <strong>
                {choice.title}
                {choice.advanced && <em>Advanced</em>}
              </strong>
              <p>{choice.does}</p>
            </div>
            <a className="settings-step-link" href={choice.where[0]} title="Do only this, on its own page">
              <span>{choice.where[1]}</span>
              {icon("arrow", 13)}
            </a>
          </li>
        ))}
      </ol>
      <p className="dim settings-wizard-foot">
        Each page named on the right does one of these by itself, with more to see before it runs. When the wizard ends it loads your shell profile
        again.
      </p>
    </div>
  );

  const foot = (
    <div className="sheet-foot">
      {agentButton(activity, { commands: [WIZARD_PATH] })}
      <span className="dim">Nothing changes until you tick something there.</span>
      <span className="spacer" />
      {button({ label: "Close", tone: "ghost", onclick: () => close() })}
      {button({
        label: "Start the wizard",
        glyph: "play",
        tone: "primary",
        async onclick() {
          if (starting) return;
          setStarting(true);
          try {
            await activity.start({
              title: WIZARD_TITLE,
              emoji: "🤖",
              arguments: WIZARD_PATH.split(" "),
              interactive: true,
              reveal: true,
              wide: true,
            });
            close();
          } catch (error) {
            setStarting(false);
            toast(reasonOf(error));
          }
        },
      })}
    </div>
  );
  return (
    <>
      {body}
      {foot}
    </>
  );
}
