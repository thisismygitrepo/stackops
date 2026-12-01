import { h } from "/assets/scripts/dom.js";
import { createPathField } from "../../path_picker/field.js";
import { button, sectionHead } from "../../widgets.js";

// A vault file somewhere else: tools can be pointed at one anywhere, and this shows how such a file is kept. `onChange(path)` hears the
// path to look at, and an empty one when the box is emptied. `slot` is where the page draws what it found there.
export function createCustom({ onChange }) {
  const slot = h("ol", { class: "vault-path-route lone" });
  const clear = button({ label: "Clear", small: true, tone: "ghost", onclick: () => set("") });
  const field = createPathField({
    label: "A vault file somewhere else", kind: "file", purpose: "vault-path", placeholder: "Type a path, or browse to a vault file",
    onInput: (text) => text.trim() === "" && set(""),
    onPick: (path, how) => how.by !== "set" && set(path),
  });
  field.input.addEventListener("keydown", (event) => event.key === "Enter" && !event.defaultPrevented && set(field.input.value.trim()));

  function set(path) {
    if (field.input.value.trim() !== path) field.setValue(path);
    clear.hidden = path === "";
    onChange(path);
  }
  clear.hidden = true;

  return {
    slot,
    element: h(
      "section",
      { class: "block vault-path-custom" },
      sectionHead("A vault file somewhere else", h("span", { class: "spacer" }), clear),
      h("p", { class: "vault-path-lead", text: "A tool can be pointed at a vault file anywhere, such as a copy made for a teammate or for one machine. Pick one to see how it is kept." }),
      field.element,
      slot,
    ),
    // For a path handed over by whoever opened the page: shown in the box without asking the page to load again.
    show(path) {
      field.setValue(path);
      clear.hidden = path === "";
    },
  };
}
