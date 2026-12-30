import { type CopySource, type CopySelection, CUSTOM, PATH, capital, carryTicks, fileWords, fromOf, several, switchedOn } from "./copy_words";
import type * as Wire from "../../../../api/contracts";
import { HttpError, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import "../../../styles/vault_subset.css";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction, openSheet } from "../../overlays";
import { button, emojiTile, notice, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { copySubset } from "./copy_api";
import { doneView } from "./copy_done";
import { createFromPicker } from "./copy_from";
import { createPickList } from "./copy_list";
import { createPlan } from "./copy_plan";
import { createTargetField } from "./copy_target";
import { VAULT_HASH, busyButton, loadProblem } from "./tools_kit";
import { valueCount } from "./words";

// This view's stylesheet comes with it, on its first use, and the view waits for it so it is never drawn bare.

const CHECK_PATH = "devops vault validate";
const CONFLICTS: Record<string, string> = { append: "append", a: "append", overwrite: "overwrite", o: "overwrite" };
// What is said when the file the ticks were made in turns out to have changed: how many of them still stand.
const movedWords = (had: number, kept: number) =>
  `The vault file changed on disk, so it was read again. ${kept === had ? "Everything you ticked is still there as it was, and still ticked." : kept === 0 ? "Nothing you ticked is still there as it was, so nothing is ticked." : `${kept} of the ${had} logins you ticked ${kept === 1 ? "is still there as it was" : "are still there as they were"}, and still ticked.`}`;

// Copy part of the vault, as a side sheet: a job with a start and an end, done over the list it started from. On one side the logins of a
// vault file to tick, on the other where the copy goes and what it does there, login by login. Logins are chosen by their labels; no value
// is read into the page. `preset` holds what a caller hands over, by the command's own names.
export function open({ activity, tools }: AppContext, { preset }: { preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const sheet = openSheet({ label: titleOf(node), wide: true });
  sheet.panel.classList.add("vault-copy-sheet");
  sheet.body.classList.add("vault-copy-shell");
  const chosen = new Set<number>();
  let source: CopySource;
  // The file the ticks belong to: the last one that could be chosen from. It outlives the moments a file is being read again.
  let ticked: CopySource | null = null;
  // What the caller asked to have ticked, honoured for the first file shown.
  let given = { names: several(preset.names), places: several(preset.entry_indices).map(Number), all: switchedOn(preset.all_matches) };
  let marks: CopySelection = { twins: new Set(), namesakes: new Set() };

  const body = h("div", { class: "vault-copy-body" }, skeleton(4, "row"));
  const count = h("span", { class: "count" });
  const note = h("span", { class: "vault-copy-tally" });
  const problem = h("span", { class: "tool-problem", role: "alert" });
  const holder = h("div", { class: "vault-copy-holder" });
  // The button is set again once it has let go: whether a copy can be made is this sheet's to say, not the button's.
  const go = busyButton({ label: "Copy", glyph: "copy", tone: "primary" }, () => copy().finally(() => setTimeout(paint)));
  const from = createFromPicker({ preset, onPick: pick });
  const list = createPickList({ chosen, onChange: paint });
  const target = createTargetField({ path: typeof preset.output_path === "string" ? preset.output_path : "", conflict: CONFLICTS[preset.on_conflict] ?? "", onChange: settle });
  const plan = createPlan({ onLeaveOut: (places) => (places.forEach((place) => chosen.delete(place)), list.sync(), paint()) });
  const columns = h(
    "div",
    { class: "vault-copy-columns" },
    h("section", { class: "vault-copy-step vault-copy-choose" }, sectionHead("Copy from", from.element, h("span", { class: "spacer" }), count), from.file, holder),
    h("section", { class: "vault-copy-step vault-copy-side" }, sectionHead("Copy to"), h("div", { class: "vault-copy-parcel" }, target.element, plan.element)),
  );
  const foot = [
    agentButton(activity, { ...PLACES.vault, title: titleOf(node), commands: [PATH], about: "Copies the logins a person ticks from one vault file into another: a new file, or one that is there, added to or replaced." }),
    note, problem,
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true, preset: handOver() }) }),
    button({ label: "Cancel", onclick: () => sheet.close() }),
    go,
  ];
  sheet.body.append(
    h("header", { class: "tool-head" }, emojiTile(node.icon || "📦", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Vault" }), h("h1", { text: titleOf(node) }), h("p", { text: "Write the logins you tick, whole, to another vault file. The file they come from stays as it is." }))),
    body,
  );
  sheet.foot.append(...foot);

  const usable = () => Boolean(source) && !source.problem && !source.pending && !source.blank && source.logins.length > 0;
  const picked = () => (usable() ? source.logins.filter((login) => chosen.has(login.index)) : []);
  // What has been chosen so far, in the command's own names, for its form to start from.
  function handOver() {
    const where = target.read();
    const file: Preset = !source || source.blank ? {} : source.name === "user" || source.name === "workspace" ? { secrets_source: source.name } : { custom_path: source.path };
    return { ...file, ...(where.path && { output_path: where.path }), ...(where.conflict === "append" || where.conflict === "overwrite" ? { on_conflict: where.conflict } : {}), ...(picked().length > 0 && { entry_indices: picked().map((login) => login.index).join(" ") }) };
  }

  // What stands where the list would be, for a file nothing can be chosen from.
  function standIn() {
    if (source.pending) return h("div", {}, skeleton(4, "row"));
    if (source.blank && from.lone())
      return notice({ glyph: "lock", title: "No vault file here holds a login yet", body: "Add a login on the Vault page first, or name another vault file to copy from in the box above.", action: button({ label: "Go to the Vault page", small: true, onclick: () => (sheet.close(), (location.hash = VAULT_HASH)) }) });
    if (source.blank) return notice({ glyph: "folder", title: "Which vault file?", body: "Type its path in the box above, or press Browse. Its logins are then listed here by name. No value is read into the page." });
    if (source.name === CUSTOM) return notice({ glyph: "alert", tone: "bad", title: "Nothing can be copied from this file", body: source.problem });
    return notice({ glyph: "alert", tone: "bad", title: `${capital(fileWords(source.name))} cannot be read`, body: "Something in it is not written the way the vault expects. The check says what, and where.", action: state.nodes.has(CHECK_PATH) && button({ label: "Check the vault file", small: true, onclick: () => (sheet.close(), tools.open(CHECK_PATH)) }) });
  }

  function pick(next: CopySource) {
    source = next;
    if (usable()) {
      const again = ticked !== null && ticked.name === next.name && ticked.path === next.path;
      const asked = (login: Wire.VaultListedLogin) => given.names.includes(login.name) || given.places.includes(login.index) || (given.all && given.names.length === 0 && given.places.length === 0);
      const kept = again ? carryTicks(ticked!.logins, next.logins, chosen) : new Set(next.logins.filter(asked).map((login) => login.index));
      if (again && ticked!.version !== next.version && chosen.size > 0) problem.textContent = movedWords(chosen.size, kept.size);
      chosen.clear();
      kept.forEach((place) => chosen.add(place));
      given = { names: [], places: [], all: false };
      ticked = next;
      list.show(next.logins, next.name);
    }
    holder.replaceChildren(usable() ? list.element : standIn());
    target.show(usable() ? fromOf(next) : null, [
      ...from.others().map((other) => ({ label: other.exists ? `Add to ${fileWords(other.name)}` : `Start ${fileWords(other.name)}`, path: other.path, way: "append", suggestion: false })),
      { label: "A new file in your home folder", path: `${state.boot.home}/vault-copy.json`, way: "", suggestion: true },
    ]);
    paint();
  }

  function paint() {
    const logins = picked();
    const where = target.read();
    count.textContent = usable() ? `${logins.length} of ${source.logins.length} chosen` : "";
    plan.paint({ logins, where, ...marks });
    const why = !usable() ? (source?.problem ? "Nothing can be copied from this file." : "Choose the vault file to copy from.") : logins.length === 0 ? "Tick the logins to copy." : where.why;
    go.querySelector("span")!.textContent = logins.length === 0 ? "Copy" : `${where.replaces ? "Replace with" : where.conflict === "append" ? "Add" : "Copy"} ${plural(logins.length, "login")}`;
    // A copy that takes something away says so on the button too.
    go.classList.toggle("danger", where.replaces);
    go.classList.toggle("primary", !where.replaces);
    go.disabled = why !== "";
    go.title = why;
    // Beside the button, the whole of what pressing it does, in a line.
    const file = where.found?.listed ? fileWords(where.found.listed) : where.shown.split(/[\\/]/).at(-1);
    const size = `${plural(logins.length, "login")} with ${plural(logins.reduce((total, login) => total + valueCount(login), 0), "value")}`;
    note.textContent = why || (where.replaces ? `${size} ${logins.length === 1 ? "replaces" : "replace"} what is in ${file}` : where.conflict === "append" ? `${size} ${logins.length === 1 ? "is" : "are"} added to ${file}` : where.found?.listed ? `${size} ${logins.length === 1 ? "starts" : "start"} ${file}` : `${size} ${logins.length === 1 ? "goes" : "go"} to a new file, ${file}`);
    note.classList.toggle("waiting", why !== "");
  }

  // The place the copy goes to has been looked at. What it already holds is marked on the list, and a file that is no longer the one the
  // list was read from is read again before anything is copied by its places.
  function settle() {
    const { found, looking } = target.read();
    // While the place is being looked at again, what was last known of it stays on the list.
    if (looking) return paint();
    if (found?.version && usable() && found.version !== source.version) return refresh();
    const held = found?.state === "vault" ? found.holds : [];
    const twins = new Set(held.flatMap((item) => item.twins));
    const names = new Set(held.map((item) => item.name));
    marks = { twins, namesakes: new Set(usable() ? source.logins.filter((login) => !twins.has(login.index) && names.has(login.name)).map((login) => login.index) : []) };
    list.mark(marks);
    paint();
  }
  // What went wrong with the last try stays until the person does something about it.
  for (const kind of ["input", "click"]) body.addEventListener(kind, () => (problem.textContent = ""));

  async function copy() {
    const where = target.read();
    const logins = picked();
    const sent = source;
    if (logins.length === 0 || !where.ready || !where.found) return;
    problem.textContent = "";
    const loses = where.found.state === "vault" ? `${where.shown} holds ${plural(where.found.holds.length, "login")} now. All of it is replaced by the ${plural(logins.length, "chosen login")}, and cannot be brought back.` : `Everything in ${where.shown} is replaced by the ${plural(logins.length, "chosen login")}. What it holds now cannot be brought back.`;
    if (where.replaces && !(await confirmAction({ title: "Replace the file that is there?", body: loses, confirm: "Replace it", tone: "danger" }))) return;
    try {
      const done = await copySubset({ ...fromOf(sent), version: sent.version, indices: logins.map((login) => login.index), path: where.path, conflict: where.conflict });
      markStale();
      sheet.foot.replaceChildren(h("span", { class: "spacer" }), button({ label: "Copy more", title: "Back to the list, to copy more logins to the same file", onclick: () => more(done) }), button({ label: "Done", tone: "primary", onclick: () => sheet.close() }));
      body.replaceChildren(doneView({ done, logins, source: sent, way: where.conflict, tools, close: () => sheet.close() }));
    } catch (error) {
      // A file that changed since it was read is read again: a place in the file no longer means the same login.
      if (error instanceof HttpError && error.payload?.moved) await refresh();
      else problem.textContent = error instanceof Error ? error.message : String(error);
      target.look();
    }
  }

  // Back to choosing after a copy, with the file just written as the place more logins are added to.
  function more(done: Wire.VaultSubsetCopied) {
    chosen.clear();
    sheet.foot.replaceChildren(...foot);
    target.go(done.path, "append");
    load();
  }

  function refresh() {
    markStale();
    return load();
  }

  async function load() {
    try {
      await from.load();
    } catch (error) {
      body.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
      return;
    }
    if (columns.isConnected) return;
    body.replaceChildren(columns);
    if (usable()) list.search.input.focus({ preventScroll: true });
  }

  sheet.foot.hidden = false;
  go.disabled = true;
  load();
}
