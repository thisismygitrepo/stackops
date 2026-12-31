import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { type StartupChoice, KINDS, commandChoice, readItems } from "./add_entry_items";
import { useState } from "react";
import { Choices } from "../choice";
import { Button, Segments } from "../../../controls";
import { toggled, usePageRead } from "../../read";
import { state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { showDialog } from "../../../overlays";
import { field, glyphTile, iconButton, notice, skeleton, textBox } from "../../../widgets";

export const ADD_COMMAND = "utils machine autostart-add";
export const REMOVE_COMMAND = "utils machine autostart-remove";
export const APPLY_COMMAND = "utils machine autostart-apply";
// The systems as the startup list names them, with what a person calls each. `state.boot.platform` is one of the names.
const SYSTEMS: Record<string, string> = { linux: "Linux", darwin: "macOS", windows: "Windows" };
// Only an administrator can have something start before a sign-in on macOS and Windows, so the choice is offered on Linux alone.
const WHENS = [
  ["login", "When you sign in"],
  ["boot", "When the computer starts"],
] as const;
// The dialog something is added to startup from: one of the scripts StackOps keeps that can start on this system, as the Scripts page
// lists them, one of the layouts saved in the dotfiles, or a command line typed here. Adding is what `utils machine autostart-add` does.
// Nothing is started: it first runs at the next sign-in. A layout, a command, or a script of the dotfiles, is also written to the startup
// list there, for this system and the others that are picked, so the person's other machines can start it too. `onAdded` is handed what
// it is called and when it starts once the system has taken it. `command` opens it on a command line that is already typed.
type AddProps = { activity: AppContext["activity"]; command?: string; onAdded(title: string, when: Wire.StartupWhen): void };
export function openAddEntry(props: AddProps) {
  return showDialog({ label: "Add to startup", size: "autostart-add" }, close => <AddEntry {...props} close={close} />);
}

function AddEntry({ activity, command = "", onAdded, close }: AddProps & { close(): void }) {
  const { data, error } = usePageRead(readItems);
  const [kind, setKind] = useState<keyof typeof KINDS>(command ? "command" : "script");
  const [text, setText] = useState("");
  const [line, setLine] = useState(command);
  const [picked, setChosen] = useState<StartupChoice | null>(null);
  const [when, setWhen] = useState<Wire.StartupWhen>("login");
  const [elsewhere, setElsewhere] = useState(new Set<string>());
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  if (error) return notice({ glyph: "alert", tone: "bad", title: "Your scripts could not be read", body: error.message });
  if (!data) return skeleton(4, "row");
  const term = text.trim().toLowerCase();
  const all = data.items.filter(item => item.kind === kind);
  const chosen = kind === "command" ? (line.trim() ? commandChoice(line.trim()) : null) : picked;
  const others = [...elsewhere].map(system => SYSTEMS[system]);
  const listed = chosen && chosen.listed && when === "login";
  const moment = when === "boot" ? "each time this computer starts, from the next start on" : "each time you sign in, from your next sign-in on";
  const onlyHere = chosen && !chosen.listed ? " It starts on this machine only, since it is not one of the scripts in your dotfiles." : "";
  const pick = (item: StartupChoice) => {
    setChosen(item);
    setProblem("");
  };
  async function store() {
    if (!chosen || saving) return;
    setSaving(true);
    try {
      await chosen.add(when, listed ? [...elsewhere] : []);
      close();
      onAdded(chosen.title, when);
    } catch (error) {
      setSaving(false);
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <>
      <header className="file-head">
        {glyphTile("power", 252, 46)}
        <div className="file-title">
          <span className="overline">Startup programs</span>
          <h2>Add to startup</h2>
        </div>
        {iconButton("close", "Close", () => close())}
      </header>
      <Choices
        prefix="autostart-add"
        kinds={KINDS}
        kind={kind}
        items={all.filter(item => item.haystack.includes(term))}
        text={text}
        chosen={picked}
        pick={pick}
        leave={close}
        submit={store}
        problem={kind === "layout" ? data.problem : ""}
        problemTitle="Your layouts could not be read"
        changeKind={value => {
          setKind(value);
          setText("");
          setChosen(null);
          setProblem("");
        }}
        search={value => {
          setText(value);
          if (chosen && !chosen.haystack.includes(value.trim().toLowerCase())) setChosen(null);
        }}
        render={(item, selected) => item.row({ term, chosen: selected, onPick: () => pick(item) })}
        typed={
          kind === "command" &&
          field(
            "Command",
            textBox(line, {
              placeholder: "dagu start-all",
              spellCheck: false,
              autoComplete: "off",
              autoCapitalize: "off",
              autoFocus: true,
              onChange: event => {
                setLine(event.target.value);
                setProblem("");
              },
              onKeyDown: event => event.key === "Enter" && store(),
            }),
            "As you would type it in a terminal. It is started directly, not through a shell, so pipes and && do not work in it.",
          )
        }
      />
      {chosen && (listed || state.boot.platform === "Linux") && (
        <div className="autostart-add-options">
          {state.boot.platform === "Linux" && (
            <div className="field">
              <span className="field-label">
                <span>When it starts</span>
              </span>
              <Segments options={WHENS} chosen={when} onPick={setWhen} />
              <span className="field-hint">
                {when === "boot" &&
                  "Your account's services then start with the computer and stay after you sign out, so whatever else your account starts at sign-in does too."}
              </span>
            </div>
          )}
          {listed && (
            <div className="field">
              <span className="field-label">
                <span>Also list it for</span>
              </span>
              <div className="chip-row">
                {Object.entries(SYSTEMS)
                  .filter(([, name]) => name !== state.boot.platform)
                  .map(([system, name]) => (
                    <button
                      className="chip-button"
                      type="button"
                      key={system}
                      data-system={system}
                      aria-pressed={elsewhere.has(system)}
                      onClick={() => setElsewhere(toggled(elsewhere, system))}
                    >
                      {name}
                    </button>
                  ))}
              </div>
              <span className="field-hint">
                {others.length > 0
                  ? `Your startup list names it for ${state.boot.platform}, ${others.join(" and ")}. Your ${others.join(" and ")} machines can then start it too, from this page.`
                  : `Your startup list names it for ${state.boot.platform} only. Tick a system to let your machines that run it start it too.`}
              </span>
            </div>
          )}
        </div>
      )}
      <p className="autostart-add-hint">
        {chosen ? `${chosen.runs} ${moment}. Nothing is started now.${onlyHere}` : all.length > 0 ? KINDS[kind].pick : ""}
      </p>
      <p className="autostart-add-problem" role="alert">
        {problem}
      </p>
      <footer className="vault-form-foot">
        {agentButton(activity, {
          title: "Add to startup",
          commands: [ADD_COMMAND, REMOVE_COMMAND, APPLY_COMMAND],
          about:
            "Where one of the scripts StackOps keeps, one of the terminal layouts saved in the dotfiles, or a command line the person types, is set to start every time the person signs in or, on Linux, when the computer starts, and is written to the startup list in the dotfiles for the person's other machines.",
        })}
        <Button onClick={() => close()}>Cancel</Button>
        <Button primary glyph="power" disabled={!chosen || saving} onClick={store}>
          {when === "boot" ? "Start with the computer" : "Start at sign-in"}
        </Button>
      </footer>
    </>
  );
}
