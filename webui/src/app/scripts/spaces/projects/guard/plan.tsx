import { useState } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { Combo } from "../../../combo";
import { field, textBox } from "../../../widgets";
import { LockFields, useLock } from "../lock";
import { CONFLICTS, IGNORED, MODES } from "./words";
import type { CopyStatus } from "./status";

type Mode = (typeof MODES)[number]["id"];
type Conflict = (typeof CONFLICTS)[number]["id"];
type Ignored = (typeof IGNORED)[number]["id"];
export type Choices = { mode: Mode; onConflict: Conflict; cloud: string; message: string; gitignore: Ignored; create: boolean };

function dropdown<T extends string>(
  label: string,
  glyph: string,
  options: readonly { id: T; text: string; hint?: string }[],
  value: T,
  pick: (id: T) => void,
) {
  return field(
    label,
    <Combo
      label={label}
      glyph={glyph}
      readOnly
      value={(options.find(item => item.id === value) ?? options[0]).text}
      suggest={() => options.map(({ id, text, hint }) => ({ id, value: text, hint }))}
      onPick={({ id }) => pick(id)}
    />,
  );
}

export function usePlan(
  state: W.GuardState,
  target: W.GuardTarget | null,
  copy: CopyStatus | null,
  cloud: string,
  chooseCloud: (name: string) => void,
) {
  const [chosen, setChosen] = useState<Mode>("merge");
  const [onConflict, setConflict] = useState<Conflict>("ask");
  const [message, setMessage] = useState("");
  const [gitignore, setIgnored] = useState<Ignored>("");
  const lock = useLock(state.own_key);
  const missing = target?.state === "Missing";
  const noCopy = copy?.phase === "done" && !copy.look.problem && !copy.look.found;
  const blocked: Record<Mode, string> = {
    "overwrite-local": noCopy ? "The cloud holds no copy to take." : "",
    "overwrite-remote": missing ? "Nothing is on this machine to upload." : "",
    merge: "",
  };
  const mode = blocked[chosen] ? "merge" : chosen;
  const create = mode === "merge" && !missing && noCopy;
  const choices: Choices = { mode, onConflict, cloud, message: message.trim(), gitignore, create };
  const usual = target?.cloud || state.default_cloud;
  const clouds = [
    usual
      ? {
          id: "",
          text: `Default: ${usual}`,
          hint: target?.guarded ? "Saved with this repository in your project list." : "The cloud StackOps uses when none is named.",
        }
      : { id: "", text: "Choose a cloud", hint: "StackOps has no default cloud yet." },
    ...state.clouds.filter(item => item.name !== usual).map(item => ({ id: item.name, text: item.name, hint: item.kind })),
  ];
  // The card of the plan. `foot` is its main button and what stands in its way; `off` greys the choices out, and they cannot be changed
  // while they are `locked`.
  const form = (foot: React.ReactNode, off: boolean, locked: boolean) => (
    <section className="projects-guard-card projects-guard-plan">
      <header>
        <h2>What to do</h2>
      </header>
      <div className={off ? "projects-guard-fields off" : "projects-guard-fields"} inert={off || locked}>
        {missing && (
          <p className="projects-guard-reason">
            {icon("info", 14)}
            <span>Nothing is at this path on this machine. A sync brings the repository back from its encrypted copy.</span>
          </p>
        )}
        {!missing && (
          <div className="projects-guard-choices" role="group">
            {MODES.map(choice => (
              <button
                key={choice.id}
                className="projects-guard-choice"
                type="button"
                disabled={!!blocked[choice.id]}
                aria-pressed={mode === choice.id}
                onClick={() => setChosen(choice.id)}
              >
                <i className="projects-guard-radio" />
                <span>
                  <strong>{choice.title}</strong>
                  <span>{choice.text}</span>
                  {blocked[choice.id] && <em>{blocked[choice.id]}</em>}
                </span>
              </button>
            ))}
          </div>
        )}
        {!missing && !create && mode === "merge" && dropdown("If both changed the same lines", "lanes", CONFLICTS, onConflict, setConflict)}
        {dropdown("Cloud", "globe", clouds, cloud, account => {
          setChosen("merge");
          chooseCloud(account);
        })}
        <LockFields lock={lock} />
        <details className="fold projects-guard-more">
          <summary>{icon("chevron", 14)}More</summary>
          <div className="fields">
            {field(
              "Note on the commit",
              textBox(message, {
                placeholder: "sync",
                "aria-label": "Note on the commit of uncommitted work",
                onChange: event => setMessage(event.target.value),
              }),
              "Work that is not committed yet is committed before a sync, under this note. Left empty, the note is “sync”.",
            )}
            {dropdown("Files Git ignores", "eyeOff", IGNORED, gitignore, setIgnored)}
          </div>
        </details>
      </div>
      {foot}
    </section>
  );
  return { choices, lock, form, noCopy };
}
