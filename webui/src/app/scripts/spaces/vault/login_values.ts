import type * as Wire from "../../../../api/contracts";
import { h, icon, toast } from "../../../../scripts/dom";
import { copyChip, iconButton, pill } from "../../widgets";
import { marked } from "./search_words";
import { MASK, copyPending } from "./words";

const COPIED_MILLISECONDS = 1200;
// A value that was asked to be shown is covered again after this long, so it does not stay on a screen that was left open.
const SHOWN_MILLISECONDS = 30000;

// A button that copies one value. The value is fetched at the click and goes straight to the clipboard: it is never drawn.
export function copyButton(name: string, read: () => Promise<string>) {
  const control = iconButton("copy", `Copy the value of ${name}`, async (event) => {
    event.stopPropagation();
    try {
      if (!(await copyPending(read))) return;
      control.replaceChildren(icon("check", 16));
      control.classList.add("copied");
      setTimeout(() => {
        control.replaceChildren(icon("copy", 16));
        control.classList.remove("copied");
      }, COPIED_MILLISECONDS);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  });
  return control;
}

// One value of a secret: its name, as much of the value as the page was sent, and two ways to the rest. Show fetches the value into this row
// and covers it again half a minute later; Copy puts it on the clipboard without showing it. `read` gives a promise of the whole value as
// text. `covered` says the page was not sent the whole value, `terms` are the search's words, marked in the name, and `asked` says the
// search was narrowed to this name.
export function valueRow(row: Wire.VaultValueView, read: () => Promise<string>, { covered, terms, asked }: { covered: boolean; terms: string[]; asked: boolean }) {
  const text = h("code", { class: "vault-value" });
  const name = copyChip(row.key);
  name.title = "Copy the name";
  name.firstElementChild?.replaceChildren(...marked(row.key, terms));
  name.classList.toggle("vault-asked", asked);
  let timer = 0;
  let open = false;
  const paint = (shown: string | null) => {
    text.textContent = shown === "" ? "Empty" : (shown ?? MASK);
    text.classList.toggle("covered", shown === null);
    text.classList.toggle("blank", shown === "");
  };
  const face = () => {
    eye.replaceChildren(icon(open ? "eyeOff" : "eye", 16));
    eye.title = `${open ? "Hide" : "Show"} the value of ${row.key}`;
    eye.setAttribute("aria-label", eye.title);
  };
  const hide = () => {
    clearTimeout(timer);
    open = false;
    paint(row.text);
    face();
  };
  const eye = iconButton("eye", `Show the value of ${row.key}`, async () => {
    if (open) return hide();
    try {
      const whole = await read();
      open = true;
      paint(whole);
      face();
      timer = window.setTimeout(hide, SHOWN_MILLISECONDS);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  });
  paint(row.text);
  return h("li", { class: "vault-row" }, h("span", { class: "vault-key" }, name, row.json && pill("JSON")), text, h("span", { class: "vault-row-actions" }, covered && eye, copyButton(row.key, read)));
}
