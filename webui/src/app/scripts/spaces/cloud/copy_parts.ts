import { type DomChild, h, icon, tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { formatBytes, plural, relativeTime } from "../../words";
import type { CopyWay } from "./copy_words";

type TicketEnd = { place: string; glyph: string; name: string; detail: string };

export const shownPath = (path: string) => tildify(path, state.boot.home);

// The app's icons have an arrow down onto a line for a download and none for the way up, so this draws its mirror.
export function upIcon(size: number) {
  const drawn = icon("download", size);
  drawn.innerHTML = '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>';
  return drawn;
}
export const wayIcon = (way: CopyWay, size: number) => (way === "upload" ? upIcon(size) : icon("download", size));

// What sits at a place, in a few words: a file's size, or how many files a folder holds and their size. A count can stop at a limit.
export function measureWords(found: Wire.PathMeasure) {
  const changed = found.modified ? `changed ${relativeTime(found.modified)}` : "";
  if (found.kind === "file") return [formatBytes(found.size), changed].filter(Boolean).join(" · ");
  const most = found.capped ? "more than " : "";
  return [`${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, changed].filter(Boolean).join(" · ");
}

// One stop on the way a copy takes: its number on the rail, which turns into a tick once the stop has all it needs, a title, and its content.
export function createStop({ number, title, hint }: { number: number; title: string; hint?: string }) {
  const mark = h("span", { class: "cloud-copy-stop-mark", "aria-hidden": "true" });
  const body = h("div", { class: "cloud-copy-stop-body" });
  const element = h("section", { class: "cloud-copy-stop" }, mark, h("div", { class: "cloud-copy-stop-main" }, h("header", { class: "cloud-copy-stop-head" }, h("h2", { text: title }), hint && h("span", { text: hint })), body));
  const set = (done: boolean) => {
    element.classList.toggle("done", done);
    mark.replaceChildren(done ? icon("check", 15) : String(number));
  };
  set(false);
  return { element, body, set };
}

// A choice that is on or off, with what it leads to in a sentence that changes with it, and room under it for what an on choice needs.
// `set({ on, words, fixed })`: `fixed` is a choice the rest of the plan decides, so it cannot be pressed.
export function createTreat({ glyph, title, onToggle, more = [] }: { glyph: string; title: string; onToggle: () => void; more?: DomChild[] }) {
  const note = h("span");
  const extra = h("div", { class: "cloud-copy-treat-more", hidden: true }, more);
  const head = h(
    "button",
    { class: "cloud-copy-treat-head", type: "button", role: "switch", "aria-checked": "false", onclick: () => onToggle() },
    h("span", { class: "cloud-copy-treat-glyph" }, icon(glyph, 17)),
    h("span", { class: "cloud-copy-treat-text" }, h("strong", { text: title }), note),
    h("i", { class: "switch" }),
  );
  const element = h("div", { class: "cloud-copy-treat" }, head, extra);
  return {
    element,
    set({ on, words, fixed = false }: { on: boolean; words: string; fixed?: boolean }) {
      head.setAttribute("aria-checked", String(on));
      head.disabled = fixed;
      element.classList.toggle("on", on);
      note.textContent = words;
      extra.hidden = !on || extra.childElementCount === 0;
    },
  };
}

// A line under a control that says what was found, in a tone: "" for a plain remark, "warn", "bad" or "good".
export function remark(tone: string, ...content: DomChild[]) {
  return h("p", { class: `cloud-copy-remark ${tone}` }, icon(tone === "good" ? "check" : tone === "" ? "info" : "alert", 14), h("span", {}, content));
}

// One end of the ticket: the place, the name the thing has there, and a line about it.
const end = ({ place, glyph, name, detail }: TicketEnd) =>
  h("div", { class: "cloud-copy-ticket-end" }, h("span", { class: "cloud-copy-ticket-place" }, icon(glyph, 13), h("span", { text: place })), h("strong", { title: name, text: name }), h("span", { class: "cloud-copy-ticket-detail", title: detail, text: detail }));

// What is about to happen, as a ticket: where the thing is now, where it will be and under what name, what is done to it on the way, and
// what stays as it is. `steps` are `{ tone, glyph, text }`, in the order they happen.
export function ticket({ from, to, steps, words }: { from: TicketEnd; to: TicketEnd; steps: { tone?: string; glyph: string; text: string }[]; words: string }) {
  return h(
    "div",
    { class: "cloud-copy-ticket", role: "status" },
    h("div", { class: "cloud-copy-ticket-way" }, end(from), h("span", { class: "cloud-copy-ticket-arrow", "aria-hidden": "true" }, icon("arrow", 18)), end(to)),
    h("ul", { class: "cloud-copy-ticket-steps" }, steps.map((step) => h("li", { class: step.tone ?? "" }, icon(step.glyph, 13), h("span", { text: step.text })))),
    h("p", { class: "cloud-copy-ticket-words", text: words }),
  );
}

// What stands in the ticket's place while the plan is not whole: the one thing to do next.
export const waiting = (text: string) => h("p", { class: "cloud-copy-waiting" }, icon("info", 15), h("span", { text }));
