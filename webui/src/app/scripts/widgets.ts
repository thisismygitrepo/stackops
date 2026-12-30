import { h, icon, tildify, toast, type DomChild } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { countUp } from "./motion";
import { hueOf, initialsOf } from "./words";

type Click = EventListener;
interface ButtonOptions {
  label?: string;
  glyph?: string;
  tone?: string;
  small?: boolean;
  title?: string;
  onclick?: Click;
}

export function button({ label, glyph, tone = "plain", small = false, title, onclick }: ButtonOptions) {
  return h("button", { class: `btn ${tone}${small ? " small" : ""}`, type: "button", title, onclick }, glyph && icon(glyph, small ? 14 : 16), label && h("span", { text: label }));
}

export const iconButton = (glyph: string, label: string, onclick: Click) => h("button", { class: "icon-btn", type: "button", title: label, "aria-label": label, onclick }, icon(glyph, 16));
export const pill = (text: string, tone = "") => h("span", { class: `pill ${tone}`, text });
export const avatar = (name: string, size = 44) => h("span", { class: "avatar", style: `--hue:${hueOf(name)};--size:${size}px`, text: initialsOf(name) });
export const glyphTile = (glyph: string, hue: number, size = 44) => h("span", { class: "tile", style: `--hue:${hue};--size:${size}px` }, icon(glyph, Math.round(size * 0.46)));
export const emojiTile = (emoji: string, name: string, size = 44) => h("span", { class: "tile emoji", style: `--hue:${hueOf(name)};--size:${size}px`, text: emoji });
export const skeleton = (count: number, shape: string) => Array.from({ length: count }, (_, index) => h("div", { class: `skeleton ${shape}`, style: `--i:${index}` }));

interface Notice {
  glyph: string;
  title: string;
  body?: string;
  action?: DomChild;
  tone?: string;
}

export function notice({ glyph, title, body, action, tone = "" }: Notice) {
  return h("div", { class: `notice ${tone}` }, h("span", { class: "notice-glyph" }, icon(glyph, 22)), h("h3", { text: title }), body && h("p", { text: body }), action);
}

// A remark in a tone, or a link to where it is dealt with when `href` is given. The class names are Health's, where it was first used; its rules are in agents_health.css.
export function callout({ tone, title, text, where, lead, href, extra }: {
  tone: string; title: string; text: string; where?: string; lead?: string; href?: string; extra?: DomChild | DomChild[];
}) {
  return h(
    href ? "a" : "div",
    { class: `health-callout ${tone}`, href },
    h("span", { class: "callout-glyph" }, icon(tone === "" ? "info" : "alert", 17)),
    h("div", { class: "callout-text" }, h("strong", {}, lead && h("em", { text: `${lead} · ` }), title), text && h("p", { text }), where && !href && pathChip(where), extra),
    href && icon("arrow", 15),
  );
}

export function sectionHead(title: string, ...tail: DomChild[]) {
  return h("div", { class: "section-head" }, h("h2", { text: title }), ...tail);
}

export function highlight(text: string, term: string) {
  const index = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (index < 0) return [text];
  return [text.slice(0, index), h("mark", { text: text.slice(index, index + term.length) }), text.slice(index + term.length)];
}

export function searchInput({ placeholder, oninput }: { placeholder: string; oninput: (text: string) => void }) {
  const input: HTMLInputElement = h("input", { type: "search", placeholder, spellcheck: "false", autocomplete: "off", "aria-label": placeholder, oninput: () => oninput(input.value) });
  return { element: h("label", { class: "search-input" }, icon("search", 15), input), input };
}

// A one-line box to type in, and a control under its label with an optional hint: the parts of a form that is laid out by hand.
export const textBox = (value: string, properties?: Parameters<typeof h>[1]) => h("input", { class: "text-input", type: "text", value, spellcheck: "false", autocomplete: "off", autocapitalize: "off", ...properties });
export const field = (label: string, control: DomChild, hint?: string) => h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: label })), control, hint && h("span", { class: "field-hint", text: hint }));

export function segmented<const Value>(options: ReadonlyArray<readonly [Value, string]>, onPick: (value: Value) => void) {
  const buttons = options.map(([value, label]) => h("button", { type: "button", text: label, onclick: () => onPick(value) }));
  const thumb = h("i", { class: "segmented-thumb" });
  const element = h("div", { class: "segmented", role: "group" }, thumb, buttons);
  let index = -1;
  const place = () => {
    const chosen = buttons[index];
    if (chosen) thumb.style.cssText = `width:${chosen.offsetWidth}px;transform:translateX(${chosen.offsetLeft}px)`;
  };
  // A control can be set before it is on the page (a panel's remembered options), where a button has no width yet. So the highlight is also placed whenever the control gets or changes its size.
  new ResizeObserver(place).observe(element);
  function set(value: Value) {
    index = options.findIndex(([candidate]) => candidate === value);
    buttons.forEach((item, position) => item.setAttribute("aria-pressed", String(position === index)));
    element.classList.toggle("unset", index < 0);
    requestAnimationFrame(place);
  }
  // For captions that carry a count which changes while the control is on the page.
  function label(texts: readonly string[]) {
    buttons.forEach((item, position) => (item.textContent = texts[position] ?? ""));
    requestAnimationFrame(place);
  }
  return { element, set, label };
}

export function stat({ glyph, hue, label, href }: { glyph: string; hue: number; label: string; href?: string }) {
  const number = h("strong", { text: "—" });
  const hint = h("span", { class: "stat-hint" });
  const element = h(href ? "a" : "div", { class: "stat lit", href }, glyphTile(glyph, hue, 38), h("div", { class: "stat-text" }, h("span", { class: "stat-label", text: label }), number, hint));
  return {
    element,
    set(value: number | string, note?: string) {
      if (typeof value === "number") countUp(number, value);
      else number.textContent = value;
      hint.textContent = note ?? "";
      element.classList.add("ready");
    },
  };
}

// Resolves to whether the text was copied, so each caller shows its own sign of it. Where the browser does not allow copying it says so, with `instead` as what to do about it.
export async function copyText(text: string, instead = "") {
  if (navigator.clipboard) await navigator.clipboard.writeText(text);
  else toast(`The browser only allows copying on localhost or HTTPS. ${instead}`.trimEnd());
  return Boolean(navigator.clipboard);
}

export function copyChip(text: string, label = text) {
  const element = h("button", { class: "copy-chip", type: "button", title: "Copy" }, h("span", { text: label }), icon("copy", 13));
  element.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (!(await copyText(text))) return;
    element.classList.add("copied");
    setTimeout(() => element.classList.remove("copied"), 1200);
  });
  return element;
}

export const pathChip = (path: string) => copyChip(path, tildify(path, state.boot.home));

// Copy and Save for any text output; `read` is called at click time. Save is there because browsers only allow copying on localhost or HTTPS.
export function outputActions(read: () => string, name: string) {
  const copy: HTMLButtonElement = iconButton("copy", "Copy the output", async () => {
    if (!(await copyText(read(), "Save the output instead."))) return;
    copy.replaceChildren(icon("check", 16));
    setTimeout(() => copy.replaceChildren(icon("copy", 16)), 1200);
  });
  const save = iconButton("download", "Save the output as a file", () => {
    const address = URL.createObjectURL(new Blob([read()], { type: "text/plain" }));
    h("a", { href: address, download: `${name}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(address), 1000);
  });
  return [copy, save] as const;
}

// A pair whose value is nothing is left out, `false` included, so a value can be written as `condition && node`.
export function keyValue(pairs: ReadonlyArray<readonly [string, DomChild]>) {
  return h("dl", { class: "facts" }, pairs.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false).flatMap(([key, value]) => [h("dt", { text: key }), h("dd", {}, value)]));
}
