import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { type DomChild, h, icon, shellQuote, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { createCombo } from "../../../combo";
import { confirmAction } from "../../../overlays";
import { button, copyChip, glyphTile } from "../../../widgets";

export interface ExportAccess extends Pick<AppContext, "activity" | "tools"> {
  programs(): Wire.ExportPrograms;
}

export const short = (path: string) => tildify(path, state.boot.home);
export const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
export const lineOf = (tokens: string[]) => tokens.map(shellQuote).join(" ");

// One export of a graph, as a card: what it makes, its few choices, its buttons and, under them, how the last try went. `id` is what a
// tool that opens the view names to bring its card into view.
export function exportCard({ id, glyph, hue, title, lede }: { id: string; glyph: string; hue: number; title: string; lede: string }) {
  const body = h("div", { class: "stackops-explore-fields" });
  const notes = h("div", { class: "stackops-explore-notes" });
  const actions = h("div", { class: "stackops-explore-actions" });
  const outcome = h("div", { class: "stackops-explore-outcome-slot", role: "status" });
  const element = h(
    "section",
    { class: "stackops-explore-card", "data-card": id },
    h("header", {}, glyphTile(glyph, hue, 42), h("div", {}, h("h3", { text: title }), h("p", { text: lede }))),
    body,
    notes,
    actions,
    outcome,
  );
  return {
    element, body, notes, actions,
    // How the last try went, or nothing while there was none.
    say(tone: "good" | "bad" | "busy" | null, title?: string, ...more: DomChild[]) {
      outcome.replaceChildren(...(tone === null ? [] : [h("div", { class: `stackops-explore-outcome ${tone}` }, icon(tone === "good" ? "check" : tone === "busy" ? "clock" : "alert", 16), h("div", {}, h("strong", { text: title }), ...more.filter(Boolean)))]));
    },
    note(...lines: (HTMLElement | string | false)[]) {
      notes.replaceChildren(...lines.filter((line) => line !== false).map((line) => (typeof line === "string" ? h("p", { text: line }) : line)));
    },
  };
}

export const cardColumn = (...cards: { element: HTMLElement }[]) => h("div", { class: "stackops-explore-column" }, cards.map((card) => card.element));

// A value from a short list of our own, with the one the command uses when nothing is picked shown as "Default: …". `options` is a list of
// [value, words] whose first entry is that default, kept as "".
export function choiceBox({ label, options, value = "", onPick }: { label: string; options: readonly (readonly [string, string])[]; value?: string; onPick(value: string): void }) {
  const usual = `Default: ${options[0][1]}`;
  const combo = createCombo({
    label, readOnly: true, placeholder: usual,
    suggest: () => options.map(([key, text]) => ({ value: key, label: key === "" ? usual : text, fill: false })),
    onPick: (option) => {
      combo.setValue(option.value === "" ? "" : option.label);
      onPick(option.value);
    },
  });
  const initial = options.find(([key]) => key === value)?.[1];
  if (value !== "" && initial !== undefined) combo.setValue(initial);
  return h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: label })), combo.element);
}

export function switchRow({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle(on: boolean): void }) {
  const row = h("button", { class: "field toggle-row", type: "button", role: "switch", "aria-checked": String(on) }, h("div", {}, h("div", { class: "field-label" }, h("span", { text: label })), hint && h("p", { class: "field-hint", text: hint })), h("i", { class: "switch" }));
  row.addEventListener("click", () => {
    const next = row.getAttribute("aria-checked") !== "true";
    row.setAttribute("aria-checked", String(next));
    onToggle(next);
  });
  return row;
}

// How many levels of the graph an export takes: all of them unless one is picked. `deepest` is the level of the graph's deepest entry.
export function depthBox({ deepest, value = "", onPick }: { deepest: number; value?: string; onPick(value: string): void }) {
  const levels = Array.from({ length: Math.max(deepest - 1, 0) }, (_, index: number) => [String(index + 1), index === 0 ? "The first level only" : `The first ${index + 1} levels`] as const);
  return choiceBox({ label: "How deep", options: [["", "Every level"], ...levels], value, onPick });
}

// Asked before a file that is already there is written over. Resolves to whether to go on.
export function confirmReplace(target: { path: string; replaces: boolean }, what: string) {
  if (!target.replaces) return Promise.resolve(true);
  return confirmAction({ title: `Replace ${lastName(target.path)}?`, body: `${short(target.path)} is there already. ${what} is written over it, and what it holds now is gone.`, confirm: "Replace it", tone: "danger" });
}

// The tool's own form, for the options a card leaves out.
export function allOptions(tools: AppContext["tools"], path: string) {
  return button({ label: "All options", glyph: "sliders", tone: "ghost", small: true, title: "Opens the command's own form, with every option it has", onclick: () => tools.open(path, { plain: true }) });
}

// A line for a terminal, to copy. It is copied with whole paths and shown with the home folder shortened.
export const commandChip = (tokens: string[]) => copyChip(lineOf(tokens), tokens.map(short).join(" "));

// What a card says when the uv its command is started with is not there, with the line that installs it.
export function uvMissing(programs: Wire.ExportPrograms, what: string) {
  return h("p", { class: "bad" }, h("span", { text: `uv is not at ${short(programs.uv_path)}, where StackOps looks for it. ${what} This line in a terminal installs it there:` }), copyChip(programs.uv_installer));
}
