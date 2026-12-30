import type * as Wire from "../../../../../api/contracts";
import { h } from "../../../../../scripts/dom";
import { api, state } from "../../../../../scripts/state";
import { capture, markStale, query } from "../../../data";
import { openDialog } from "../../../overlays";
import { avatar, button, highlight, notice, searchInput, segmented, textBox } from "../../../widgets";
import { plural } from "../../../words";
import { fileOf, placeLabel } from "../../scripts/words";
import { readLayouts } from "../autostart/api";
import { type Rhythm, CLOCKED, DEFAULT_TIME, KINDS, NAME_PATTERN, NEW_ARGUMENTS, RHYTHMS, nameFrom, scheduleOf, whenWords } from "./words";

type Choice = { key: string; title: string; blurb: string; target: string; runs: string };

const STEP_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
const PROMPTS_ARGUMENTS = ["agents", "run-prompt", "--list", "--json"];
// What runs each kind of script in a routine. A shell script belongs to the system it is written for.
const RUNNERS: Record<string, string> = { ".py": "uv", ".sh": "bash", ".ps1": "PowerShell" };
const WHERES = [["here", "This machine only"], ["any", "Every machine"]] as const;

// What can be picked, by kind: the saved prompts as the Agents page lists them, the scripts as the Scripts page does, and the layouts saved
// in the dotfiles. A list that could not be read says so in its own tab and leaves the other two usable.
async function readLists() {
  const scriptsHere = state.boot.platform === "Windows" ? [".py", ".ps1"] : [".py", ".sh"];
  const listed = <T>(reading: Promise<T>, build: (answer: T) => Choice[]) => reading.then((answer) => ({ items: build(answer), problem: "" }), (error) => ({ items: [], problem: error.message }));
  const [prompt, script, layout] = await Promise.all([
    listed(query<Wire.PromptCatalog>(PROMPTS_ARGUMENTS), ({ json }) =>
      (json?.prompts ?? []).map((saved) => ({ key: `${saved.source}\n${saved.name}`, title: saved.name, blurb: saved.description || saved.group || "", target: saved.name, runs: `An agent runs the saved prompt ${saved.name}` })),
    ),
    listed(api.scripts(state.settings.workingDirectory), ({ places }) =>
      places.flatMap((place) => place.scripts.filter((found) => scriptsHere.includes(found.suffix)).map((found) => ({
        key: `${place.name}\n${found.name}`, title: fileOf(found), blurb: placeLabel(place.name), target: found.path, runs: `${RUNNERS[found.suffix]} runs ${fileOf(found)}`,
      }))),
    ),
    listed(readLayouts(), ({ layouts }) =>
      layouts.map((saved) => ({ key: saved.name, title: saved.name, blurb: `${plural(saved.tabs, "tab")} · ${plural(saved.panes, "pane")}`, target: saved.name, runs: `StackOps launches the layout ${saved.name} in the background` })),
    ),
  ]);
  return { prompt, script, layout };
}

// The dialog a routine is written from: what it runs, picked from what the machine has, then its name, when it runs and where. Writing it
// is what `devops routines new` does, and Dagu checks the file before it is kept. Nothing is run. `onWritten` is handed the routine's name.
export async function openNewRoutine({ standing, onWritten }: { standing: Wire.RoutinesStanding; onWritten(name: string): void }) {
  const lists = await readLists();
  let kind: Wire.RoutineKind = "prompt";
  let term = "";
  let chosen: Choice | null = null;
  let named = false;
  let rhythm: Rhythm = "daily";
  let where: typeof WHERES[number][0] = "here";

  const dialog = openDialog({ label: "New routine", size: "routines-new" });
  const list = h("div", { class: "prompt-list routines-new-list", role: "listbox" });
  const blank = h("div", { class: "routines-new-blank" });
  const hint = h("p", { class: "routines-new-hint" });
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const write = button({ label: "Write the routine", glyph: "plus", tone: "primary", onclick: store });
  const kindPick = segmented((Object.keys(KINDS) as Wire.RoutineKind[]).map((id) => [id, KINDS[id].label] as const), (value) => {
    kind = value;
    term = "";
    chosen = null;
    search.input.value = "";
    paint();
    search.input.focus();
  });
  const search = searchInput({
    placeholder: "",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paint();
    },
  });
  const name = textBox("", {
    placeholder: "morning-inbox", "aria-label": "Name of the routine", maxlength: "40",
    oninput: () => {
      named = name.value !== "";
      paint();
    },
  });
  const time = h("input", { class: "text-input routines-new-time", type: "time", value: DEFAULT_TIME, "aria-label": "Time of day", oninput: () => paint() });
  const custom = textBox("", { class: "text-input routines-new-cron", placeholder: "30 7 * * 1-5", "aria-label": "Schedule, as a cron expression", oninput: () => paint() });
  const rhythmPick = segmented(RHYTHMS, (value) => {
    rhythm = value;
    paint();
    if (rhythm === "custom") custom.focus();
  });
  const wherePick = segmented(WHERES, (value) => {
    where = value;
    paint();
  });
  const nameField = h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Name" })), name, h("span", { class: "field-hint" }));
  const whenField = h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "When it runs" })), h("div", { class: "routines-new-when" }, rhythmPick.element, time, custom), h("span", { class: "field-hint" }));
  const whereField = h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Where it runs" })), wherePick.element, h("span", { class: "field-hint" }));
  const options = h("div", { class: "routines-new-options" }, nameField, whenField, whereField);

  const shown = () => lists[kind].items.filter((item) => !term || `${item.title} ${item.blurb}`.toLowerCase().includes(term));
  const leaveFor = (hash: string) => {
    dialog.close();
    location.hash = hash;
  };

  function pick(item: Choice) {
    chosen = item;
    if (!named) name.value = nameFrom(item.title);
    paint();
  }

  function paint() {
    const words = KINDS[kind];
    const all = lists[kind].items;
    const found = shown();
    // What the search no longer shows is no longer the one picked: what is written is always on screen.
    if (chosen && !found.some((item) => item.key === chosen?.key)) chosen = null;
    kindPick.set(kind);
    rhythmPick.set(rhythm);
    wherePick.set(where);
    search.element.hidden = all.length === 0;
    search.input.placeholder = words.search;
    search.input.setAttribute("aria-label", words.search);
    list.replaceChildren(
      ...found.map((item) =>
        h(
          "button",
          { class: "prompt-row", type: "button", role: "option", "aria-selected": String(chosen !== null && item.key === chosen?.key), tabindex: chosen !== null && item.key === chosen?.key ? "0" : "-1", onclick: () => pick(item) },
          avatar(item.title, 38),
          h("span", { class: "prompt-row-text" }, h("strong", {}, highlight(item.title, term)), item.blurb && h("span", { class: "prompt-row-blurb", text: item.blurb })),
        ),
      ),
    );
    list.hidden = found.length === 0;
    blank.replaceChildren(
      ...(lists[kind].problem
        ? [notice({ glyph: "alert", tone: "bad", title: "This list could not be read", body: lists[kind].problem })]
        : all.length === 0
          ? [notice({ glyph: words.glyph, title: words.none, body: words.about, action: button({ label: words.open, small: true, onclick: () => leaveFor(words.hash) }) })]
          : found.length === 0
            ? [notice({ glyph: "search", title: "Nothing matches", body: "Try a different word." })]
            : []),
    );
    options.hidden = chosen === null;
    time.hidden = !CLOCKED.includes(rhythm);
    custom.hidden = rhythm !== "custom";
    const taken = standing.routines.some((routine) => routine.name === name.value);
    const nameProblem = name.value === "" ? "" : !NAME_PATTERN.test(name.value) ? "Letters, digits, dashes, dots and underscores, forty at most." : taken ? "A routine with this name is already there." : "";
    nameField.lastChild!.textContent = nameProblem || "Its workflow file is named after it.";
    nameField.classList.toggle("invalid", nameProblem !== "");
    whenField.lastChild!.textContent = rhythm === "custom" ? "Five fields: minute, hour, day of month, month, day of week. Dagu checks it when the routine is written." : rhythm === "none" ? "It gets no schedule. A schedule can be added to its file later." : "";
    whereField.lastChild!.textContent = where === "here"
      ? `Kept to ${standing.machine}. Your other machines read the same file once the folder is in your dotfiles, and skip it.`
      : "It runs on every machine that reads the file and runs Dagu.";
    problem.textContent = "";
    write.disabled = chosen === null || name.value === "" || nameProblem !== "" || (rhythm === "custom" && custom.value.trim() === "");
    hint.textContent = chosen ? `${chosen.runs} ${whenWords(rhythm, time.value || DEFAULT_TIME, custom.value)}, ${where === "here" ? "on this machine" : "on every machine"}. Nothing is run now.` : all.length > 0 ? words.pick : "";
  }

  async function store() {
    if (write.disabled || !chosen) return;
    write.disabled = true;
    const schedule = scheduleOf(rhythm, time.value || DEFAULT_TIME, custom.value);
    try {
      await capture([...NEW_ARGUMENTS, name.value, "--kind", kind, "--target", chosen.target, ...(schedule ? ["--schedule", schedule] : []), ...(where === "any" ? ["--any-machine"] : [])]);
      const written = name.value;
      dialog.close();
      markStale();
      onWritten(written);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      write.disabled = false;
      problem.textContent = error.message;
    }
  }

  // The arrow keys move the pick from the search box and from the list.
  function step(event: KeyboardEvent) {
    const move = STEP_KEYS[event.key];
    const found = shown();
    if (move === undefined || found.length === 0) return;
    event.preventDefault();
    const at = chosen ? found.findIndex((item) => item.key === chosen?.key) : -1;
    pick(found[Math.max(0, Math.min(found.length - 1, at + move))]);
    const row = list.querySelector<HTMLButtonElement>(`[aria-selected="true"]`);
    row?.scrollIntoView({ block: "nearest" });
    if (event.currentTarget === list) row?.focus();
  }
  search.input.addEventListener("keydown", step);
  list.addEventListener("keydown", step);

  dialog.body.append(
    h("div", { class: "routines-new-head" }, h("h2", { text: "New routine" }), h("p", { text: "Pick what it runs, then when and where. Dagu runs it; nothing is run now." })),
    h("div", { class: "routines-new-tools" }, kindPick.element, search.element),
    list,
    blank,
    options,
    hint,
    h("div", { class: "dialog-actions routines-new-actions" }, problem, button({ label: "Cancel", onclick: () => dialog.close() }), write),
  );
  paint();
  search.input.focus();
  return dialog.closed;
}
