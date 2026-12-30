import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import type { Preset } from "../../../context";
import { h } from "../../../../../scripts/dom";
import { button, field, textBox } from "../../../widgets";
import { outcomeCard, runCard, startWatched } from "../../security/tools_run";
import { PATHS, countRepositories, reasonIn, shownPath } from "../words";

// Saving a version: a name, a note, and one button. The command reads every repository in the workspace and asks each Git host which branches
// it has, so it runs as a task this card watches. It changes nothing in the repositories. `onSaved(name)` reads the list again and answers with
// the version as the list now has it.
export function createSaveForm({ activity, onSaved }: { activity: Activity; onSaved: (name: string) => Promise<W.VersionView | null> }) {
  let view: W.VersionsView | null = null;
  let busy = false;
  let deep = false;
  const name = textBox("", { placeholder: "A short name, such as before-upgrade", "aria-label": "Name of the version", oninput: () => paint() });
  const note = textBox("", { placeholder: "What this state is, for whoever reads it later", "aria-label": "Note on the version", oninput: () => paint() });
  const covers = h("p", { class: "field-hint" });
  const problem = h("span", { class: "tool-problem" });
  const outcome = h("div", { class: "projects-versions-outcome" });
  const go = button({ label: "Save version", glyph: "check", tone: "primary", onclick: () => save() });
  const deeper = h(
    "button",
    { class: "toggle-row", type: "button", role: "switch", "aria-checked": "false", onclick: () => ((deep = !deep), deeper.setAttribute("aria-checked", String(deep)), paint()) },
    h("span", { class: "projects-versions-switch" }, h("strong", { text: "Look inside subfolders too" }), h("span", { class: "field-hint", text: "Default: off, so only the repositories right inside the workspace are recorded." })),
    h("i", { class: "switch" }),
  );
  for (const box of [name, note]) box.addEventListener("keydown", (event) => event.key === "Enter" && !go.disabled && go.click());

  function problems() {
    const typed = name.value.trim();
    return [
      (!view || !view.exists) && "Choose a workspace first.",
      view?.problem && "The versions file of this workspace cannot be read, so nothing can be added to it.",
      typed === "" && "Name the version.",
      typed.startsWith("-") && "A name cannot start with a dash.",
      view?.versions.some((version) => version.version === typed) && `A version named “${typed}” is saved here already.`,
      note.value.trim() === "" && "Leave a note that says what this state is.",
      view?.repositories_now === 0 && !deep && "No repository sits right inside this folder. Turn the switch on if they sit deeper.",
    ].filter(Boolean);
  }

  function paint() {
    const open = problems();
    const touched = name.value.trim() !== "" || note.value.trim() !== "";
    problem.textContent = busy || !touched ? "" : (open[0] || "");
    go.disabled = busy || open.length > 0;
    covers.textContent = view?.exists
      ? `It records where ${view.repositories_now > 1 ? `the ${countRepositories(view.repositories_now)} in ${shownPath(view.workspace)} stand` : view.repositories_now === 1 ? `the repository in ${shownPath(view.workspace)} stands` : "each repository stands"} right now: the branch, the commit and, for one on a Git host, what the host has. Nothing in the repositories changes.`
      : "";
  }

  async function save() {
    if (!view || busy || problems().length > 0) return;
    const typed = name.value.trim();
    busy = true;
    paint();
    let run: Awaited<ReturnType<typeof startWatched>> | null = null;
    const progress = runCard({ title: `Saving “${typed}”`, onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say("Reading every repository, and asking each Git host which branches it has");
    outcome.replaceChildren(progress.element);
    try {
      // The note goes as one word with its option, so a note that starts with a dash is still read as the note.
      run = await startWatched(activity, { title: `Save version ${typed}`, emoji: "📌", arguments: [...PATHS.declare.split(" "), typed, `--message=${note.value.trim()}`, "--directory", view.workspace, ...(deep ? ["--recursive"] : [])] });
      const end = await run.ended;
      progress.end();
      const dismiss = button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => outcome.replaceChildren() });
      if (end.ok) {
        const saved = await onSaved(typed);
        name.value = note.value = "";
        const record = saved && saved.dirty > 0;
        outcome.replaceChildren(
          outcomeCard({
            tone: "good", title: `“${typed}” is saved`,
            body: saved ? `It records ${countRepositories(saved.repositories.length)}.${record ? ` ${saved.dirty} of them held uncommitted work, which a version does not keep, so this one is a record only.` : ""}` : "",
            actions: [dismiss],
          }),
        );
      } else {
        const watched = run;
        outcome.replaceChildren(
          outcomeCard({
            tone: "bad", title: end.stopped ? "Saving was stopped" : `“${typed}” was not saved`, body: end.stopped ? "Nothing was written." : reasonIn(end.text) || "The command gave no reason.",
            actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => watched.show() }), dismiss],
          }),
        );
      }
    } catch (cause) {
      const error = asError(cause);
      progress.end();
      outcome.replaceChildren(outcomeCard({ tone: "bad", title: `“${typed}” was not saved`, body: error.message }));
    }
    busy = false;
    paint();
  }

  paint();
  return {
    element: h(
      "section",
      { class: "projects-versions-card projects-versions-save" },
      h("header", {}, h("h2", { text: "Save where things stand now" })),
      h("div", { class: "projects-versions-save-fields" }, field("Name", name), field("Note", note)),
      covers,
      deeper,
      h("div", { class: "projects-versions-save-go" }, problem, go),
      outcome,
    ),
    update(next: W.VersionsView | null) {
      view = next;
      paint();
    },
    // What whoever opened the tool filled in, by the command's parameter names.
    adopt(preset: Preset) {
      if (typeof preset.version === "string") name.value = preset.version;
      if (typeof preset.message === "string") note.value = preset.message;
      paint();
      name.focus();
    },
  };
}
