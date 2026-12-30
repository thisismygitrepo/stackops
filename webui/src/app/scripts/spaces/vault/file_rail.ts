import type * as Wire from "../../../../api/contracts";
import type { FileEntry } from "./file_page";
import { h, icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openPopover } from "../../overlays";
import { createPathField } from "../../path_picker/field";
import { button, iconButton } from "../../widgets";
import { CUSTOM, fileName, keyOfFile, verdictWords } from "./file_words";
import { mark } from "./tools_kit";
import { kindOf, placeLabel } from "./words";

const STEP_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 };

// The files the check is made on, each with how it stands, to pick one from: the person's own, the project's and its members', and any
// file added with the path picker. `onPick(file)` hears a pick, `onAdd(path)` a file to add and `onRemove(file)` one to take off the list.
export function createRail({ onPick, onAdd, onRemove }: { onPick(file: Wire.VaultFileNamed): void; onAdd(path: string): void; onRemove(file: Wire.VaultFileNamed): void }) {
  const list = h("div", { class: "vault-file-rail-list", role: "tablist", "aria-label": "Vault files", "aria-orientation": "vertical" });
  const add = button({ label: "Check another file", glyph: "plus", small: true, title: "Any vault file on this machine: a copy, a team's file, one you are about to bring in", onclick: () => openAdd() });
  const element = h("nav", { class: "vault-file-rail", "aria-label": "Which file" }, h("h2", { class: "overline", text: "Files" }), list, add);

  // The box every path in the app is typed into: completion, Browse, a dropped file and the last picks. A pick from any of them is checked
  // straight away, and so is what was typed, on Enter or the button.
  function openAdd() {
    const take = (path: string) => {
      if (path.trim() === "") return field.input.focus();
      popover.close();
      onAdd(path.trim());
    };
    const field = createPathField({ label: "A vault file to check", kind: "file", purpose: "vault-check", placeholder: "Type a path, or pick a file", places: true, dropZone: true, start: state.settings.workingDirectory, onPick: (path) => take(path) });
    field.input.addEventListener("keydown", (event) => event.key === "Enter" && !event.defaultPrevented && take(field.input.value));
    const popover = openPopover(
      add,
      h(
        "div",
        { class: "vault-file-add" },
        h("h3", { text: "Check another file" }),
        h("p", { text: "It is read where it is and checked the same way. Nothing is copied, and no value is read into the page." }),
        field.element,
        h("div", { class: "dialog-actions" }, button({ label: "Check it", glyph: "check", tone: "primary", small: true, onclick: () => take(field.input.value) })),
      ),
      { align: "start" },
    );
    field.input.focus();
  }

  // The arrow keys move between the files, the way they do between tabs; only the chosen one is a Tab stop.
  list.addEventListener("keydown", (event) => {
    const move = STEP_KEYS[event.key];
    const tabs = [...list.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = tabs.findIndex((tab) => tab === document.activeElement);
    if (move === undefined || at < 0) return;
    event.preventDefault();
    tabs[Math.max(0, Math.min(tabs.length - 1, at + move))].click();
  });

  function row(file: Wire.VaultFileNamed, entry: FileEntry, chosen: boolean) {
    const words = entry.failed ? { tone: "note", short: "Could not be checked" } : !entry.report ? { tone: "busy", short: "Checking" } : entry.busy ? { ...verdictWords(file, entry.report), tone: "busy" } : verdictWords(file, entry.report);
    const custom = file.name === CUSTOM;
    return h(
      "div",
      { class: `vault-file-tab ${words.tone}`, "data-key": keyOfFile(file) },
      h(
        "button",
        { type: "button", role: "tab", "aria-selected": String(chosen), tabindex: chosen ? "0" : "-1", title: file.path, onclick: () => onPick(file) },
        mark(words.tone),
        h("span", { class: "vault-file-tab-text" }, h("strong", { text: custom ? fileName(file) : placeLabel(file.name) }), h("span", { text: words.short }), custom && h("em", { text: `\u200e${tildify(file.path, state.boot.home)}` })),
        !custom && icon(kindOf(file.name) === "user" ? "key" : "folder", 15),
      ),
      custom && iconButton("close", `Take ${fileName(file)} off this list. The file itself is left alone.`, () => onRemove(file)),
    );
  }

  return {
    element,
    // `entries` holds, by file, what is known of it: `{ report, busy, failed }`. Focus stays on the chosen file across a repaint.
    paint(files: Wire.VaultFileNamed[], entries: Map<string, FileEntry>, selected: string) {
      const held = list.contains(document.activeElement);
      list.replaceChildren(...files.map((file) => row(file, entries.get(keyOfFile(file)) ?? {}, keyOfFile(file) === selected)));
      if (held) list.querySelector<HTMLElement>(`[aria-selected="true"]`)?.focus({ preventScroll: true });
    },
  };
}
