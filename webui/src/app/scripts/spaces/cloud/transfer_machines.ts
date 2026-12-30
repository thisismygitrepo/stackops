import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openPopover } from "../../overlays";
import { searchInput } from "../../widgets";
import { HERE, TYPED_MACHINE } from "./transfer_words";

// The machines a transfer went to or came from before, latest first, kept in this browser. They lead the list.
const USED_KEY = "stackops-webui-transfer-machines";
const USED_KEPT = 12;
const ROWS_SHOWN = 80;

export const usedMachines = (): string[] => JSON.parse(localStorage.getItem(USED_KEY) ?? "[]");
export const noteUsedMachine = (name: string) => localStorage.setItem(USED_KEY, JSON.stringify([name, ...usedMachines().filter((used) => used !== name)].slice(0, USED_KEPT)));

// What the SSH settings say about a machine, in one line: who signs in, at which address, and the port when it is not the usual one.
export const detailOf = (machine: Wire.TransferMachine) => `${machine.user ? `${machine.user}@` : ""}${machine.address || machine.name}${machine.port && machine.port !== "22" ? `, port ${machine.port}` : ""}`;
const hereDetail = () => `${state.boot.user} on ${state.boot.host.split(".")[0]}`;

// The machine of one end: a button that names it and opens the list to pick another from. This machine comes first, then the machines of the
// SSH settings with what those say about each, the ones used before leading. The box finds a machine in a long list and also takes
// `user@address` for one the settings do not name. `known()` is the list as the server read it. `onPick(machine)` hears a pick: HERE or a name.
export function createMachinePicker({ label, known, onPick }: { label: string; known: () => Wire.TransferMachine[]; onPick: (name: string) => void }) {
  let picked: string | null = null;
  const face = h("span", { class: "cloud-transfer-machine-face" });
  const element = h("button", { class: "cloud-transfer-machine", type: "button", "aria-haspopup": "dialog", onclick: () => show() }, face, h("span", { class: "cloud-transfer-machine-caret" }, icon("down", 14)));

  const entryOf = (name: string) => known().find((machine) => machine.name === name);
  const textOf = (name: string, detail: string) => h("span", { class: "cloud-transfer-machine-text" }, h("strong", { text: name }), detail && h("span", { text: detail }));

  function paint() {
    element.classList.toggle("unset", picked === null);
    element.setAttribute("aria-label", `${label}: ${picked === null ? "not chosen" : picked === HERE ? "this machine" : picked}`);
    if (picked === null) return void face.replaceChildren(icon("server", 18), textOf("Choose a machine", "One of your other machines"));
    if (picked === HERE) return void face.replaceChildren(icon("monitor", 18), textOf("This machine", hereDetail()));
    const entry = entryOf(picked);
    face.replaceChildren(icon("server", 18), textOf(picked, entry ? detailOf(entry) : "Not in your SSH settings"));
  }

  function show() {
    const list = h("div", { class: "cloud-transfer-machine-list" });
    const find = searchInput({ placeholder: "Find a machine, or type user@address", oninput: () => draw() });
    const popover = openPopover(element, h("div", { class: "tune-panel cloud-transfer-machines" }, h("div", { class: "tune-head" }, h("h3", { text: label })), find.element, list), { align: "start" });
    const used = usedMachines();
    const rank = (machine: Wire.TransferMachine) => (used.includes(machine.name) ? used.indexOf(machine.name) : used.length);
    const pick = (machine: string) => {
      popover.close();
      onPick(machine);
    };
    const row = (machine: string, glyph: string, name: string, detail: string) =>
      h("button", { class: "cloud-transfer-machine-row", type: "button", "aria-current": String(machine === picked), onclick: () => pick(machine) }, icon(glyph, 16), textOf(name, detail), machine === picked && icon("check", 15));

    function draw() {
      const typed = find.input.value.trim();
      const term = typed.toLowerCase();
      const found = known().filter((machine) => `${machine.name} ${machine.address} ${machine.user}`.toLowerCase().includes(term)).sort((first, second) => rank(first) - rank(second));
      const here = "this machine".includes(term) || hereDetail().toLowerCase().includes(term);
      const asTyped = typed !== "" && TYPED_MACHINE.test(typed) && !entryOf(typed);
      list.replaceChildren(
        ...(here ? [row(HERE, "monitor", "This machine", hereDetail())] : []),
        ...found.slice(0, ROWS_SHOWN).map((machine) => row(machine.name, "server", machine.name, detailOf(machine))),
        ...(asTyped ? [row(typed, "plus", `Use ${typed}`, "Not in your SSH settings. It is used as typed.")] : []),
        ...(found.length > ROWS_SHOWN ? [h("p", { class: "cloud-transfer-machine-note", text: `Showing the first ${ROWS_SHOWN} of ${found.length.toLocaleString()}. Type to find the rest.` })] : []),
        ...(known().length === 0 && !asTyped ? [h("p", { class: "cloud-transfer-machine-note", text: "Your SSH settings name no other machine. Type one as user@address to use it this once." })] : []),
        ...(known().length > 0 && found.length === 0 && !here && !asTyped ? [h("p", { class: "cloud-transfer-machine-note", text: "No machine by that name. An address is typed as user@address." })] : []),
      );
    }

    // Enter takes the first row, and the arrows walk the rows, so the list works without the mouse.
    find.input.addEventListener("keydown", (event) => {
      const first = list.querySelector("button");
      if (event.key === "Enter" && first) first.click();
      else if (event.key === "ArrowDown" && first) first.focus();
      else return;
      event.preventDefault();
    });
    list.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const rows = [...list.querySelectorAll("button")];
      const next = rows.findIndex((row) => row === document.activeElement) + (event.key === "ArrowDown" ? 1 : -1);
      (rows[next] ?? (next < 0 ? find.input : rows.at(-1))).focus();
    });
    draw();
    find.input.focus();
  }

  paint();
  return {
    element, paint,
    set(machine: string | null) {
      picked = machine;
      paint();
    },
  };
}
