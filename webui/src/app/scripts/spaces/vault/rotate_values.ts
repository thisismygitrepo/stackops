import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { iconButton, pill } from "../../widgets";
import { MASK, sizeWords } from "./rotate_words";
import { copyPending, telling } from "./words";

export type ValueActions = {
  readPresent(key: string): Promise<Wire.VaultRotatePresent>;
  onCopied(key: string): void;
  onChange(): void;
};

const COPIED_MILLISECONDS = 1400;
// A box as tall as what it holds, up to the limit its style sets.
const fit = (area: HTMLTextAreaElement) => {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight + 2}px`;
};
const relabel = (control: HTMLButtonElement, glyph: string, label: string) => {
  control.replaceChildren(icon(glyph, 16));
  control.title = label;
  control.setAttribute("aria-label", label);
};

// One value of the secret: what it holds now, and a box for what takes its place. The present value is not in the page: Show fetches it into
// this row until it is hidden again, and Copy puts it on the clipboard without showing it, for someone who wants to keep it before it is
// written over. `readPresent(key)` gives a promise of `{ text }`. A box left empty leaves the value as it is.
// What is typed is covered the way a password box covers it; a text area is used because a value can run over several lines.
export function valueRow(row: Wire.VaultRotateValue, { readPresent, onCopied, onChange }: ValueActions) {
  let shown = false;
  let open = false;
  let asJson = row.json;
  const present = h("code", { class: "vault-rotate-present covered", text: MASK });
  const look = iconButton("eye", `Show what ${row.key} holds now`, telling(async () => {
    const text = shown ? null : (await readPresent(row.key)).text;
    shown = !shown;
    present.textContent = shown ? text || "Empty" : MASK;
    present.classList.toggle("covered", !shown);
    present.classList.toggle("blank", shown && text === "");
    relabel(look, shown ? "eyeOff" : "eye", `${shown ? "Hide" : "Show"} what ${row.key} holds now`);
  }));
  const copy = iconButton("copy", `Copy what ${row.key} holds now, to keep it somewhere before it is replaced`, telling(async () => {
    if (!(await copyPending(() => readPresent(row.key).then((value) => value.text)))) return;
    onCopied(row.key);
    copy.replaceChildren(icon("check", 16));
    copy.classList.add("copied");
    setTimeout(() => {
      copy.replaceChildren(icon("copy", 16));
      copy.classList.remove("copied");
    }, COPIED_MILLISECONDS);
  }));

  const area = h("textarea", { class: "text-input vault-rotate-new covered", rows: "1", placeholder: "Paste or type the new value", spellcheck: "false", autocomplete: "off", autocapitalize: "off", "aria-label": `New value for ${row.key}` });
  const eye = iconButton("eye", "Show what you typed", () => {
    open = !open;
    area.classList.toggle("covered", !open);
    relabel(eye, open ? "eyeOff" : "eye", open ? "Hide what you typed" : "Show what you typed");
    fit(area);
  });
  const clear = iconButton("close", `Empty the box, so ${row.key} stays as it is`, () => {
    area.value = "";
    changed();
    area.focus();
  });
  const json = row.json && h("button", { class: "chip-button vault-rotate-json", type: "button", text: "JSON", title: `${row.key} holds a number, true or false, a list or an object today. Pressed, the new value is saved as one too; let go, it is saved as text.` });
  const state = h("span");
  const size = h("span", { class: "dim" });
  const trim = h("button", { class: "link", type: "button", text: "Trim it", onclick: () => ((area.value = area.value.trim()), changed(), area.focus()) });
  const loose = h("span", { class: "vault-rotate-loose", hidden: true }, h("span", { text: "It starts or ends with a space or a line break." }), trim);
  const under = h("div", { class: "vault-rotate-under", hidden: true }, size, loose, json);
  const element = h(
    "div",
    { class: "vault-rotate-value" },
    h("div", { class: "vault-rotate-value-head" }, h("code", { text: row.key }), row.json && pill("JSON"), h("span", { class: "spacer" }), state),
    h("div", { class: "vault-rotate-line" }, h("span", { class: "vault-rotate-tag", text: "Now" }), present, h("span", { class: "vault-rotate-acts" }, look, copy)),
    h("div", { class: "vault-rotate-line" }, h("span", { class: "vault-rotate-tag", text: "New" }), area, h("span", { class: "vault-rotate-acts" }, eye, clear)),
    under,
  );

  function paint() {
    const filled = area.value !== "";
    element.classList.toggle("filled", filled);
    state.replaceChildren(filled ? pill("Gets the new value", "accent") : pill("Stays as it is"));
    clear.hidden = !filled;
    under.hidden = !filled;
    size.textContent = sizeWords(area.value);
    loose.hidden = area.value === area.value.trim() || area.value.trim().includes("\n");
    if (json) json.setAttribute("aria-pressed", String(asJson));
    fit(area);
  }
  function changed() {
    paint();
    onChange();
  }
  area.addEventListener("input", changed);
  if (json) json.addEventListener("click", () => ((asJson = !asJson), changed()));
  paint();

  return {
    element, area, key: row.key,
    filled: () => area.value !== "",
    size: () => sizeWords(area.value),
    // The new value as it is saved. Throws when the box does not hold the JSON it is marked as.
    read(): unknown {
      if (!asJson) return area.value;
      try {
        return JSON.parse(area.value);
      } catch {
        throw new Error(`${row.key} is kept as JSON, and what you typed is not valid JSON. Let go of JSON on its row to save it as text.`);
      }
    },
  };
}
