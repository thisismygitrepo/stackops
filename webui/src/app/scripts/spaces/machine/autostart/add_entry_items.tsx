import type * as Wire from "../../../../../api/contracts";
import { api, state } from "../../../../../scripts/state";
import { avatar, highlight } from "../../../widgets";
import { plural } from "../../../words";
import { scriptRow } from "../../scripts/script_row";
import { fileOf, haystackOf, keyOf } from "../../scripts/words";
import { addCommand, addLayout, addScript, readLayouts } from "./api";

// The place of the scripts in the dotfiles, as the server names it: the one place that is the same on every machine.
const DOTFILES_PLACE = "user";
// A Python script is the same script on every system; a shell script is offered on the system it is written for.
const startsHere = (script: Wire.ScriptView) => (state.boot.platform === "Windows" ? [".py", ".ps1"] : [".py", ".sh"]).includes(script.suffix);
// The three things that can be set to start on their own, with the words the dialog uses for each and where a person makes one. A
// script and a layout are picked from what the dotfiles hold; a command is typed.
export const KINDS = {
  script: {
    label: "A script",
    search: "Search your scripts",
    list: "Scripts that can start on their own",
    pick: "Pick the script to start on its own.",
    glyph: "terminal",
    none: "No script to add yet",
    about:
      "A startup script is one of the scripts StackOps keeps: a Python file, or a shell script written for this system. Write one on the Scripts page, then add it here.",
    open: "Open Scripts",
    hash: "#/scripts",
  },
  layout: {
    label: "A layout",
    search: "Search your layouts",
    list: "Layouts that can be launched on their own",
    pick: "Pick the layout to launch on its own.",
    glyph: "layers",
    none: "No layout to add yet",
    about:
      "A startup layout is one of the terminal layouts saved in your dotfiles: its tabs and panes are started in the background, ready to attach to. Save one on the Sessions page, then add it here.",
    open: "Open Sessions",
    hash: "#/sessions",
  },
  command: {
    label: "A command",
    search: "",
    pick: "",
    glyph: "terminal",
    none: "",
    about: "",
    open: "",
    hash: "",
  },
};

// A typed command as something to add: the startup list in the dotfiles names it by its own text, so other machines can start it too.
export const commandChoice = (text: string) => ({
  kind: "command" as const,
  key: "command",
  title: text,
  haystack: "",
  listed: true,
  runs: `${text} runs`,
  add: (when: Wire.StartupWhen, systems: string[]) => addCommand(text, when, systems),
});

type RowOptions = { term: string; chosen: boolean; onPick(): void };
export type StartupChoice = Awaited<ReturnType<typeof readItems>>["items"][number];

function layoutRow(layout: Wire.SavedLayout, { term, chosen, onPick }: RowOptions) {
  return (
    <button className="prompt-row" type="button" role="option" aria-selected={chosen} tabIndex={chosen ? 0 : -1} onClick={onPick}>
      {avatar(layout.name, 38)}
      <span className="prompt-row-text">
        <strong>{highlight(layout.name, term)}</strong>
        <span className="prompt-row-meta">
          <span className="dim">{`${plural(layout.tabs, "tab")} · ${plural(layout.panes, "pane")}`}</span>
        </span>
      </span>
    </button>
  );
}

// What can be picked, of both kinds, each with what the dialog needs of it: `title` is what it is called once it is added, `runs` how it
// is started, `listed` whether the startup list can name it, and `add` sends it to the server.
export async function readItems() {
  const base = state.settings.workingDirectory;
  const [{ places }, saved] = await Promise.all([
    api.scripts(base),
    readLayouts().catch((error: unknown) => ({ layouts: [], problem: error instanceof Error ? error.message : String(error) })),
  ]);
  const scripts = places.flatMap(place => place.scripts.map(script => ({ ...script, source: place.name }))).filter(startsHere);
  const several = new Set(scripts.map(script => script.source)).size > 1;
  return {
    problem: "problem" in saved ? saved.problem : "",
    items: [
      ...scripts.map(script => ({
        kind: "script" as const,
        key: keyOf(script),
        title: fileOf(script),
        haystack: haystackOf(script),
        listed: script.source === DOTFILES_PLACE,
        runs: `${fileOf(script)} runs`,
        row: (context: RowOptions) => scriptRow(script, { ...context, several }),
        add: (when: Wire.StartupWhen, systems: string[]) => addScript(base, script.path, when, systems),
      })),
      ...saved.layouts.map(layout => ({
        kind: "layout" as const,
        key: `layout\n${layout.name}`,
        title: `The layout ${layout.name}`,
        haystack: layout.name.toLowerCase(),
        listed: true,
        runs: `The layout ${layout.name} opens in the background`,
        row: (context: RowOptions) => layoutRow(layout, context),
        add: (when: Wire.StartupWhen, systems: string[]) => addLayout(layout.name, when, systems),
      })),
    ],
  };
}
