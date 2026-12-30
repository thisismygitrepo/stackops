import { asError, type CommandNode } from "../../../../../scripts/state";
import type { AppContext, Preset } from "../../../context";
import type { Activity } from "../../../activity";
import { type DomChild, h, icon } from "../../../../../scripts/dom";
import { type Capture, capture, query, software } from "../../../data";
import { agentButton } from "../../../agent_ask";
import { createCombo } from "../../../combo";
import { confirmAction } from "../../../overlays";
import { button, copyChip, emojiTile, notice, pill, sectionHead, skeleton } from "../../../widgets";
import { friendlyText, plural, titleOf, trailOf } from "../../../words";

// The parts the PowerShell prompt sheet and the Windows Terminal colours sheet are both made of. Each sheet brings its own words and its own
// reading of the machine. `prefix` starts a part's class names, so each sheet's stylesheet styles its own copy and neither needs the other's.

export function sheetHead(node: CommandNode, lede: string) {
  return h("header", { class: "tool-head" }, emojiTile(node.icon || "🎨", node.path, 56), h("div", {}, h("span", { class: "overline", text: trailOf(node) || "StackOps" }), h("h1", { text: titleOf(node) }), h("p", { text: lede })));
}

// The sheet's footer: asking an agent, and the tool's own form for the options the sheet leaves out.
export function fillFoot({ sheet, activity, tools, path, preset }: { sheet: ReturnType<typeof import("../../../overlays").openSheet>; activity: Activity; tools: AppContext["tools"]; path: string; preset: Preset }) {
  sheet.foot.hidden = false;
  sheet.foot.append(
    agentButton(activity, { commands: [path] }),
    button({
      label: "All options", glyph: "sliders", tone: "ghost", title: "This tool's own form, with every option the command has",
      onclick() {
        sheet.close();
        tools.open(path, { preset, plain: true });
      },
    }),
  );
}

// The way to get a program: its page in Apps where the catalog can install it on this system, and the program's own page where it cannot.
// The catalog takes a moment to read, so the button arrives after the words around it.
export function getIt({ prefix, app, label, address }: { prefix: string; app: string; label: string; address: string }) {
  const holder = h("div", { class: `${prefix}-get` }, h("div", { class: "skeleton" }));
  const outside = () => h("a", { class: "btn", href: address, target: "_blank", rel: "noopener noreferrer" }, icon("external", 16), h("span", { text: label }));
  const inApps = () => h("a", { class: "btn primary", href: `#/apps/${encodeURIComponent(app)}`, title: "Opens it in Apps, where one click installs it" }, icon("download", 16), h("span", { text: label }));
  software().then(
    (catalog) => holder.replaceChildren(app && catalog.apps?.some((item) => item.name === app) ? inApps() : outside()),
    () => holder.replaceChildren(outside()),
  );
  return holder;
}

// What a command that did not do its job said last. PowerShell prints an error over several lines, and the last one holds the reason.
const lastLine = (answer: Capture) => (answer.notes || answer.text).split("\n").filter((line) => line.trim() !== "").at(-1) ?? "";

// The main way: the command's own picker, in a terminal. The command to copy, and a button that runs the same picker in the activity panel.
// `blocked` is why the picker cannot run here, shown in place of the hint, and `extra` is a button that clears the way.
export function pickerSection({ prefix, lead, command, label, blocked, hint, extra, onStart }: { prefix: string; lead: string; command: string; label: string; blocked: string; hint: string; extra?: DomChild; onStart: () => void }) {
  const start = button({ label, glyph: "terminal", tone: "primary", title: "Runs the picker in the activity panel of this app", onclick: onStart });
  start.disabled = blocked !== "";
  return h(
    "section",
    { class: `${prefix}-section` },
    sectionHead("Choose in a terminal"),
    h("p", { text: lead }),
    blocked === "" && h("div", { class: `${prefix}-command` }, h("span", { text: "Run this in a terminal" }), copyChip(command)),
    h("div", { class: `${prefix}-run` }, start, extra),
    blocked === "" ? h("p", { class: `${prefix}-hint`, text: hint }) : h("p", { class: `${prefix}-reason` }, icon("alert", 15), h("span", { text: blocked })),
  );
}

// Picking by name, for someone who already knows which one: the command's own list to search, and Apply. No preview on purpose. `noun` is
// what the names are ("theme", "scheme"). `question(name)` returns what to ask before applying, or nothing when one more pick undoes it.
// `applied(name, receipt)` is called once the command says it is in place, and resolves to the words to show. The section is made once and
// kept, so what it last said stays in view while the sheet reads the machine again; `update` hands it the name in use.
export function createByName({ prefix, tokens, noun, title, lead, wanted, question, applied }: { prefix: string; tokens: string[]; noun: string; title: string; lead: DomChild | DomChild[]; wanted: string | undefined; question: (name: string) => Parameters<typeof confirmAction>[0] | null; applied: (name: string) => Promise<DomChild[]> }) {
  const holder = h("div", { class: `${prefix}-pick` });
  const outcome = h("p", { class: `${prefix}-outcome`, role: "status", hidden: true });
  let names: string[] = [];
  let current = "";
  let working = false;
  let combo: ReturnType<typeof createCombo> | null = null;
  let applyButton: HTMLButtonElement | null = null;

  const typed = () => combo?.input.value.trim() ?? "";
  const ready = () => names.includes(typed()) && typed() !== current && !working;
  const sync = () => applyButton && (applyButton.disabled = !ready());

  function say(tone: string, parts: DomChild | DomChild[]) {
    outcome.hidden = false;
    outcome.className = `${prefix}-outcome ${tone}`;
    outcome.replaceChildren(icon(tone === "good" ? "check" : "alert", 15), h("span", {}, parts));
  }

  async function apply() {
    if (!ready()) return;
    const name = typed();
    const ask = question(name);
    if (ask && !(await confirmAction(ask))) return;
    working = true;
    sync();
    try {
      const answer = await capture<{ applied: boolean; paths?: string[] }>([...tokens, `--theme=${name}`, "--json"]);
      if (!answer.json?.applied) throw new Error(lastLine(answer) || `The command ended without saying that the ${noun} is in place.`);
      say("good", await applied(name));
    } catch (cause) {
      const error = asError(cause);
      say("bad", `${name} was not set. ${friendlyText(error.message)}`);
    }
    working = false;
    sync();
  }

  // `fresh` runs the command's list again where an earlier answer is still remembered.
  async function build(fresh: boolean) {
    holder.replaceChildren(...skeleton(1, "row"));
    try {
      // These commands end without an error code even when they fail, so an answer without the list counts as a failure too.
      const answer = await query<{ themes: string[] }>([...tokens, "--list", "--json"], fresh);
      if (!Array.isArray(answer.json?.themes)) throw new Error(lastLine(answer) || `The command printed no ${noun}s.`);
      names = answer.json.themes;
    } catch (cause) {
      const error = asError(cause);
      holder.replaceChildren(notice({ glyph: "alert", tone: "bad", title: `The ${noun}s could not be listed`, body: friendlyText(error.message), action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => build(true) }) }));
      return;
    }
    combo = createCombo({
      value: wanted && names.includes(wanted) ? wanted : "", placeholder: `Find a ${noun} by name`, glyph: "search", label: `Name of the ${noun}`, emptyText: `No ${noun} has that in its name`,
      suggest: async (term: string) => names.filter((name: string) => name.toLowerCase().includes(term.trim().toLowerCase())).map((name: string) => ({ value: name, trail: name === current && pill("In use", "good") })),
      onInput: sync, onPick: sync,
    });
    applyButton = button({ label: "Apply", glyph: "check", onclick: apply });
    // The list takes Enter for itself while a suggestion is marked; once the box holds a name, Enter applies it.
    combo.input.addEventListener("keydown", (event) => event.key === "Enter" && !event.defaultPrevented && apply());
    holder.replaceChildren(combo.element, applyButton, h("span", { class: "count", text: plural(names.length, noun) }));
    sync();
  }

  build(false);
  return {
    element: h("section", { class: `${prefix}-section` }, sectionHead(title), h("p", {}, lead), holder, outcome),
    update(inUse: string) {
      current = inUse;
      sync();
    },
  };
}
