import { useState } from "react";
import type { SessionMultiplexer } from "../../../../api/contracts";
import { query } from "../../data";
import { recall, remember } from "../../memory";
import { showDialog } from "../../overlays";
import { button } from "../../widgets";
import { plural } from "../../words";

type Source = "shell" | "current-command" | "start-command";
const MEMORY = "sessions save-layout";
const SOURCES: Record<Source, { label: string; hint: string }> = {
  shell: { label: "An empty shell", hint: "Each pane opens in its folder and waits for you." },
  "current-command": { label: "What it runs now", hint: "Each pane starts what is running in it at this moment." },
  "start-command": { label: "What it was started with", hint: "Each pane starts the command it was opened with." },
};
// What each multiplexer can tell about a pane, which is what a saved layout can start it with. One that is not here cannot be saved.
const OFFERED: Partial<Record<SessionMultiplexer, Source[]>> = {
  tmux: ["shell", "current-command", "start-command"],
  zellij: ["shell", "current-command", "start-command"],
  tuios: ["shell", "current-command"],
  herdr: ["shell"],
};
export const canSave = (backend: SessionMultiplexer) => backend in OFFERED;

export async function userLayoutPath() {
  const { json } = await query<{ user: { path: string } }>(["terminal", "path"]);
  if (!json?.user.path) throw new Error("The path to your layouts could not be read.");
  return json.user.path;
}

function SaveDialog({ names, sources, replaced, close }: { names: string[]; sources: Source[]; replaced: string[]; close: (source?: Source) => void }) {
  const [source, setSource] = useState<Source>(() => sources.find(item => item === recall(MEMORY).get("source")) ?? sources[0]);
  const one = names.length === 1;
  const title = one ? `Save “${names[0]}” as a layout` : `Save ${names.length} sessions as layouts`;
  return (
    <>
      <h2>{title}</h2>
      <p>
        {one ? "Its tabs, panes and folders go" : "The tabs, panes and folders of each one go"} into your layouts under the same name, ready to launch again.
      </p>
      {replaced.length > 0 && (
        <p>
          {replaced.length === 1 ? `Your layout “${replaced[0]}” has this name already and is replaced.` : `${plural(replaced.length, "layout")} of yours have these names already and are replaced.`}
        </p>
      )}
      {sources.length > 1 && (
        <div className="sessions-save-pick" role="radiogroup" aria-label="What each pane starts with">
          <span className="overline">Each pane starts with</span>
          {sources.map(item => (
            <button key={item} type="button" role="radio" aria-checked={item === source} className="sessions-save-choice" onClick={() => setSource(item)}>
              <i aria-hidden="true" />
              <span>
                <strong>{SOURCES[item].label}</strong>
                <span className="field-hint">{SOURCES[item].hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="dialog-actions">
        {button({ label: "Cancel", onclick: () => close() })}
        {button({
          label: replaced.length ? "Replace and save" : "Save",
          tone: "primary",
          onclick() {
            remember(MEMORY, new Map([["source", source]]));
            close(source);
          },
        })}
      </div>
    </>
  );
}

// Asks how to save the named sessions and answers with the command that does it, or nothing when the person backed out.
export async function askToSave(names: string[], backend: SessionMultiplexer) {
  const sources = OFFERED[backend];
  if (!sources) throw new Error(`${backend} cannot save a session as a layout.`);
  const [path, mine] = await Promise.all([
    userLayoutPath(),
    query<{ layouts: { name: string }[] }>(["terminal", "list", "--json", "--source", "user"], true).then(
      ({ json }): string[] => json?.layouts.map(layout => layout.name) ?? [],
      (): string[] => [],
    ),
  ]);
  const replaced = names.filter(name => mine.includes(name));
  const source = await showDialog<Source>({ label: "Save as a layout", size: "small sessions-save" }, close => (
    <SaveDialog names={names} sources={sources} replaced={replaced} close={close} />
  ));
  if (!source) return undefined;
  return ["terminal", "export", "--sessions", names.join(","), "--output", path, "--merge", "--backend", backend, "--command-source", source];
}
