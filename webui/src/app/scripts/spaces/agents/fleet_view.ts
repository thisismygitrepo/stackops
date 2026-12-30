import type * as Wire from "../../../../api/contracts";
import type { Machine, MachineAnswer } from "./fleet";
import { formatClock, h, icon, tildify, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openMachine } from "../../other_machines";
import { openPopover } from "../../overlays";
import { button, callout, searchInput } from "../../widgets";
import { plural } from "../../words";
type Line = (name: string) => string;
type StateLabel = { tone: string; glyph: string; chip: string; text?: Line; lead?: Line; hint?: Line };
type Strip = {
  names: string[];
  answers: ReadonlyMap<string, MachineAnswer>;
  busy: (name: string) => boolean;
  filter: string | null;
  here: number;
  away: number;
  onFilter: (choice: string | null) => void;
  onRead: (name: string) => void;
};
type Picker = {
  model: () => { machines: Machine[]; ssh: boolean; settingsFile: string; failure: string };
  onSwitch: (name: string, shown: boolean) => Promise<void>;
};

const FIND_FROM = 8;
const TIP_GAP = 8;
const PROXY = "it is reached through a proxy command, and connecting to it can open a sign-in window";

// How a machine stands (`FleetState` in agents_fleet_constants.py): the few words on its chip, its colour, the sentence of its line under
// the chips, and whose words follow that sentence. `hint` is for a state the machine switcher has a way on from: what opening the machine
// there leads to. It offers to install or update StackOps only on a machine whose sign-in asks nothing, which holds for the two states
// that say so: this list got as far as running a command there without a question.
const STATES: Record<Wire.FleetState, StateLabel> = {
  read: { tone: "good", glyph: "pointer", chip: "" },
  press: { tone: "wait", glyph: "pointer", chip: "waiting for your click", text: (name: string) => `${name} is read only when you press this button, never by itself: ${PROXY}.` },
  unreachable: { tone: "bad", glyph: "alert", chip: "cannot be reached", text: (name: string) => `${name} cannot be reached.`, lead: () => "SSH said: " },
  sign_in: { tone: "warn", glyph: "key", chip: "asks for a sign-in", text: (name: string) => `${name} asks for a password, a key passphrase or a host key to be accepted, and this list cannot answer that.`, hint: (name: string) => `Opening ${name} can: the question is asked in the Activity panel.`, lead: () => "SSH said: " },
  missing: { tone: "warn", glyph: "info", chip: "no StackOps", text: (name: string) => `No StackOps answered on ${name}: it is not installed there, or not where a command over SSH finds it.`, hint: (name: string) => `Opening ${name} offers to install StackOps there.`, lead: (name: string) => `${name} said: ` },
  old: { tone: "warn", glyph: "info", chip: "StackOps too old", text: (name: string) => `StackOps on ${name} is too old to list its agents for another machine.`, hint: (name: string) => `Opening ${name} offers to update it.`, lead: () => "It said: " },
  slow: { tone: "bad", glyph: "clock", chip: "no answer in time", text: (name: string) => `${name} did not answer in time.`, lead: () => "" },
  failed: { tone: "bad", glyph: "alert", chip: "could not be listed", text: (name: string) => `The agents on ${name} could not be listed.`, lead: () => "" },
};

// Which machine an agent is on, for its card: shown on every card once another machine is in the list.
export const machineTag = (machine: string | undefined) => h("span", { class: `fleet-where${machine ? " away" : ""}` }, icon(machine ? "server" : "monitor", 12), h("span", { text: machine || "This machine" }));

// One card for a button that cannot be used, shown over it when it is pointed at, reached with the keyboard or pressed: the browser's own
// tooltip comes after a wait of a second or more and never on a touch screen. The same card as the padlocks of Machine › Autostart.
const tip = h("div", { class: "fleet-tip", role: "tooltip", id: "fleet-tip", hidden: true });
let tipAnchor: HTMLElement | null = null;
const pressedElsewhere = (event: Event) => {
  if (tipAnchor !== null && !(event.target instanceof Node && tipAnchor.contains(event.target))) hideTip();
};

function hideTip() {
  if (tipAnchor === null) return;
  tipAnchor.removeAttribute("aria-describedby");
  tipAnchor = null;
  tip.hidden = true;
  window.removeEventListener("scroll", hideTip, true);
  document.removeEventListener("pointerdown", pressedElsewhere, true);
}

function showTip(anchor: HTMLElement, title: string, text: string) {
  if (tipAnchor === anchor) return;
  hideTip();
  if (!tip.isConnected) document.body.append(tip);
  tip.replaceChildren(h("strong", {}, icon("lock", 13), h("span", { text: title })), h("span", { text }));
  tip.hidden = false;
  tipAnchor = anchor;
  anchor.setAttribute("aria-describedby", tip.id);
  const box = anchor.getBoundingClientRect();
  const above = box.top >= tip.offsetHeight + TIP_GAP + 12;
  tip.style.left = `${Math.max(12, Math.min(box.right - tip.offsetWidth, window.innerWidth - tip.offsetWidth - 12))}px`;
  tip.style.top = `${above ? box.top - tip.offsetHeight - TIP_GAP : Math.max(12, Math.min(box.bottom + TIP_GAP, window.innerHeight - tip.offsetHeight - 12))}px`;
  window.addEventListener("scroll", hideTip, { capture: true, passive: true });
  document.addEventListener("pointerdown", pressedElsewhere, true);
}

// The card goes with its button when the view is drawn again.
export const settleTip = () => tipAnchor !== null && !tipAnchor.isConnected && hideTip();

export function lockedButton({ label, glyph, title, text }: { label: string; glyph: string; title: string; text: string }) {
  const show = (event: Event) => event.currentTarget instanceof HTMLElement && showTip(event.currentTarget, title, text);
  return h(
    "button",
    { class: "btn small fleet-locked", type: "button", "aria-disabled": "true", onpointerenter: show, onpointerleave: hideTip, onfocus: show, onblur: hideTip, onclick: show, onkeydown: (event) => event instanceof KeyboardEvent && event.key === "Escape" && hideTip() },
    icon(glyph, 14),
    h("span", { text: label }),
  );
}

// The button that hands a machine over to the machine switcher of the top bar (`openMachine` in other_machines.tsx), which opens it in this
// tab with every step it has for it. A page that was itself opened from another machine has no second hop, so there the button keeps
// its place and says why it cannot be used.
export function openButton(name: string) {
  const away = state.boot.opened_from;
  if (away) return lockedButton({ label: `Open ${name}`, glyph: "server", title: "Not from this page", text: `This page shows ${away.machine}, opened from ${away.name}. A page that was opened from another machine cannot open a third one.` });
  const control = button({ label: `Open ${name}`, glyph: "server", small: true, title: `Open ${name} in this tab with the machine switcher`, onclick: () => openMachine(name) });
  control.dataset.fleetKey = `open ${name}`;
  return control;
}

// The line of a machine that did not simply answer: what stands in the way, what SSH or the machine said, and the button that reads it.
// A machine behind a proxy command keeps its line after it answered, since that button is the only thing that ever reads it.
function machineNote(name: string, answer: MachineAnswer | undefined, busy: boolean, onRead: Strip["onRead"]) {
  if (!answer) return null;
  const { tone, glyph, text, lead, hint } = STATES[answer.state];
  const read = answer.state === "read";
  if (read && !answer.press_only) return null;
  // What opening the machine leads to is said only where the button beside it can be used.
  const way = hint && !state.boot.opened_from ? ` ${hint(name)}` : "";
  const sentence = read && answer.read_at !== null ? `${name} was read at ${formatClock(answer.read_at)} and is read again only when you press this button: ${PROXY}.` : `${text?.(name)}${way}`;
  const pressOnly = !read && answer.state !== "press" && answer.press_only ? ` It is tried again only when you press this button: ${PROXY}.` : "";
  const label = busy ? `Reading ${name}…` : read ? `Read ${name} again` : answer.state === "press" ? `Read ${name}` : "Try again";
  // While it reads, the button says so and takes no press. It is not switched off, which would take the keyboard's place in the page away.
  const act = h("button", { class: "btn small", type: "button", "aria-disabled": busy && "true", "data-fleet-key": `read ${name}`, onclick: () => !busy && onRead(name) }, busy ? h("i", { class: "ring" }) : icon("refresh", 14), h("span", { text: label }));
  return h("div", { class: "fleet-note", "data-tone": tone }, icon(glyph, 16), h("div", {}, h("span", { text: `${sentence}${pressOnly}` }), answer.said && h("code", { text: `${lead?.(name) ?? ""}${answer.said}` })), h("div", { class: "fleet-acts" }, hint && openButton(name), act));
}

// The strip over the cards: one chip for every machine in the list with how it stands, which also narrows the list to that machine,
// and under the chips the lines of the machines that need a word or a press. `busy(name)` is true while a spinner is due for a machine.
export function renderStrip(strip: HTMLElement, { names, answers, busy, filter, here, away, onFilter, onRead }: Strip) {
  const held = document.activeElement instanceof HTMLElement && strip.contains(document.activeElement) ? document.activeElement.dataset.fleetKey : undefined;
  const chip = (value: string | null, tone: string | null, spinning: boolean, name: string, words: string, title: string) =>
    h(
      "button",
      { class: "chip-button fleet-chip", type: "button", "aria-pressed": String(filter === value), "data-tone": tone, "data-fleet-key": `chip ${value}`, title, onclick: () => onFilter(filter === value ? null : value) },
      tone !== null && h("i", { class: spinning ? "ring" : "" }),
      h("span", { text: name }),
      h("em", { text: words }),
    );
  const machine = (name: string) => {
    const answer = answers.get(name);
    if (!answer) return chip(name, "", true, name, "reading…", `Show only the agents on ${name}`);
    const words = answer.state === "read" ? plural(answer.snapshot?.agents.length ?? 0, "agent") : STATES[answer.state].chip;
    return chip(name, STATES[answer.state].tone, busy(name), name, words, `Show only the agents on ${name}${answer.read_at ? `. Read at ${formatClock(answer.read_at)}` : ""}`);
  };
  const notes = names.map((name: string) => machineNote(name, answers.get(name), busy(name), onRead)).filter(Boolean);
  strip.replaceChildren(
    h("div", { class: "chip-row", role: "group", "aria-label": "Machines in this list" }, chip(null, null, false, "All machines", plural(here + away, "agent"), "Show the agents of every machine"), chip("", null, false, "This machine", plural(here, "agent"), "Show only the agents on this machine"), names.map(machine)),
    ...(notes.length > 0 ? [h("div", { class: "fleet-notes" }, notes)] : []),
  );
  if (held !== undefined) strip.querySelector<HTMLElement>(`[data-fleet-key="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
}

// The popover of the "Other machines" button: every machine the SSH config names with its switch. `model()` gives the list as it is now.
export function openMachines(anchor: HTMLElement, { model, onSwitch }: Picker) {
  const list = h("div", { class: "fleet-list", role: "group", "aria-label": "Show agents from" });
  const busy = new Set<string>();
  let term = "";
  const row = (machine: Machine) =>
    h(
      "button",
      {
        class: "toggle-row", type: "button", role: "switch", "aria-checked": String(machine.shown), "aria-busy": String(busy.has(machine.name)), "aria-label": `Show agents from ${machine.name}`,
        onclick: async () => {
          if (busy.has(machine.name)) return;
          busy.add(machine.name);
          draw();
          await onSwitch(machine.name, !machine.shown).catch((error: Error) => toast(error.message));
          busy.delete(machine.name);
          draw();
        },
      },
      h("div", {}, h("span", { class: "field-label" }, h("span", { text: machine.name })), machine.address !== machine.name && h("span", { class: "field-hint", text: machine.address })),
      h("i", { class: "switch" }),
    );
  function draw() {
    const { machines, failure } = model();
    const found = machines.filter((machine) => `${machine.name} ${machine.address}`.toLowerCase().includes(term));
    const held = list.contains(document.activeElement) ? document.activeElement?.getAttribute("aria-label") : null;
    // A list that did not load says so above, and is not called empty.
    const nothing = machines.length > 0 ? "No machine matches." : failure ? "" : "Your SSH config names no machines.";
    list.replaceChildren(...found.map(row), ...(found.length === 0 && nothing ? [h("p", { class: "dim", text: nothing })] : []));
    if (held != null) list.querySelector<HTMLElement>(`[aria-label="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }
  const { machines, ssh, settingsFile, failure } = model();
  const find = searchInput({ placeholder: "Find a machine", oninput: (typed) => ((term = typed.trim().toLowerCase()), draw()) });
  draw();
  openPopover(
    anchor,
    h(
      "div",
      { class: "tune-panel fleet-panel" },
      h("div", { class: "tune-head" }, h("h3", { text: "Show agents from other machines" })),
      h("p", { text: "Nothing is contacted until you switch a machine on here. A machine that is switched on is read over SSH, with the keys you already have, each time this list loads or refreshes. A machine that is switched off is left alone." }),
      h("p", { text: "A machine that is reached through a proxy command is read only when you press its button in the list, every time, because connecting to it can open a sign-in window." }),
      !ssh && callout({ tone: "warn", title: "This machine has no ssh program", text: "Other machines are read over SSH, so none can be read from here." }),
      failure && callout({ tone: "bad", title: "The list of machines did not load", text: failure }),
      machines.length >= FIND_FROM && find.element,
      list,
      settingsFile && h("p", { class: "dim", text: `The machines are taken from ${tildify(settingsFile, state.boot.home)}.` }),
    ),
  );
}
