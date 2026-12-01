import { debounce, h, icon } from "/assets/scripts/dom.js";
import { segmented, textBox } from "../../widgets.js";
import { plural, relativeTime } from "../../words.js";
import { createCheck } from "./transfer_check.js";
import { noMachinesNote } from "./transfer_empty.js";
import { judgeItem, judgeLanding, tidy } from "./transfer_judge.js";
import { createMachinePicker, detailOf, usedMachines } from "./transfer_machines.js";
import { createPlaceBox } from "./transfer_place.js";
import { HERE, sizeWords } from "./transfer_words.js";

const TYPING_PAUSE_MILLISECONDS = 300;
const OFFERED = 6;
const ROLES = {
  from: { word: "From", pick: "The machine it is on now", label: "What to send", wants: "any", purpose: "transfer" },
  to: { word: "To", pick: "The machine it goes to", label: "The folder to put it in", wants: "folder", purpose: "transfer-into" },
};
const STATUS_GLYPHS = { bad: "alert", warn: "alert", good: "check", "": "info" };
const NOTHING = { item: null, there: null, tone: "", words: "" };

// One end of a transfer, as a card: the machine, picked from the ones this machine knows; for another machine, whether it answers; and the
// place on it. The From end names what is sent and says what that is. The To end names the folder it goes into and what it is called there,
// and says whether something by that name is already there. `known()` lists the machines and `facts()` is the rest of what the server said.
// `onMachine(role, machine)` hears a pick, since the other end may have to change with it. `onChange()` hears everything else.
export function createEnd({ role, context, facts, known, leave, onMachine, onChange }) {
  const words = ROLES[role];
  let machine = null;
  let box = null;
  let judged = NOTHING;
  let looking = false;
  let ticket = 0;
  // What the person says the thing is, where the machine it is on cannot be looked at.
  let said = "file";
  const touched = { folder: false, name: false };

  const picker = createMachinePicker({ label: words.pick, known, onPick: (picked) => onMachine(role, picked) });
  const check = createCheck({ ...context, facts, leave, onChange: () => (box?.sync(), check.busy() ? paint() : judge()) });
  const boxHolder = h("div");
  const status = h("p", { class: "cloud-transfer-status", hidden: true });
  const name = textBox("", { "aria-label": "What the copy is called there", placeholder: "The name it has now", oninput: () => ((touched.name = true), judgeSoon()) });
  const nameRow = h("label", { class: "cloud-transfer-name", hidden: role !== "to" }, h("span", { text: "Called" }), name);
  const saidPick = segmented([["file", "A file"], ["folder", "A folder"]], (picked) => ((said = picked), saidPick.set(said), onChange()));
  const saidRow = h("div", { class: "cloud-transfer-said", hidden: true }, h("span", { text: `This page cannot look at it, so say what it is:` }), saidPick.element);
  const body = h("div", { class: "cloud-transfer-end-body" }, h("span", { class: "cloud-transfer-label", text: words.label }), boxHolder, nameRow, saidRow, status);
  const empty = h("div", { class: "cloud-transfer-empty", hidden: true });
  const element = h("section", { class: `cloud-transfer-end ${role}` }, h("header", { class: "cloud-transfer-end-head" }, h("span", { class: "cloud-transfer-role", text: words.word }), picker.element), check.element, body, empty);

  const canLook = () => machine !== null && machine !== HERE && check.read()?.check.looked === true;
  const itemFacts = (item) => (item.kind === null ? "" : [item.kind === "folder" ? "A folder" : "A file", sizeWords(item), item.holds !== null && item.holds !== undefined && `${item.more ? "more than " : ""}${plural(item.holds, "name")} inside`, item.modified && `changed ${relativeTime(item.modified)}`].filter(Boolean).join(" · "));

  // No machine picked yet: the first few this machine knows, the ones used before leading, each one press away.
  function offered() {
    const used = usedMachines();
    const rank = (entry) => (used.includes(entry.name) ? used.indexOf(entry.name) : used.length);
    const listed = [...known()].sort((first, second) => rank(first) - rank(second));
    const chip = (text, glyph, title, onclick) => h("button", { class: "pick-chip", type: "button", title, onclick }, icon(glyph, 13), h("span", { text }));
    return [
      h("p", { class: "cloud-transfer-hint", text: `Choose the machine ${role === "to" ? "it goes to" : "it is on now"}. The other end is this machine.` }),
      h("div", { class: "pick-quick" }, listed.slice(0, OFFERED).map((entry) => chip(entry.name, "server", detailOf(entry), () => onMachine(role, entry.name))), listed.length > OFFERED && chip(`All ${listed.length.toLocaleString()} machines`, "search", "Find a machine in the whole list", () => picker.element.click())),
    ];
  }

  function paint() {
    const unset = machine === null;
    element.dataset.machine = unset ? "unset" : machine === HERE ? "here" : "other";
    body.hidden = unset;
    empty.hidden = !unset;
    if (unset) empty.replaceChildren(...(known().length === 0 ? [noMachinesNote({ ...context, facts, leave })] : offered()));
    saidRow.hidden = !(role === "from" && !looking && judged.item?.kind === null);
    const text = looking ? `Looking${machine === HERE ? "" : ` on ${machine}`}` : judged.words || (judged.item ? itemFacts(judged.item) : "");
    const tone = looking ? "busy" : judged.words ? judged.tone : "found";
    status.hidden = text === "";
    status.className = `cloud-transfer-status ${tone}`;
    status.replaceChildren(looking ? h("i", { class: "ring" }) : icon(tone === "found" ? (judged.item?.kind === "folder" ? "folder" : "report") : STATUS_GLYPHS[tone], 14), h("span", { text }));
    onChange();
  }

  // Reads the place again. An answer for an earlier text is dropped. Another machine is not asked while it is still being checked: the
  // check judges once more when it is done.
  async function judge(fresh = false) {
    const mine = (ticket += 1);
    // A second look at what was already judged keeps the first answer on show until the new one is in, so nothing on the page jumps.
    if (!fresh) judged = NOTHING;
    looking = box !== null && !check.busy() && box.read() !== "";
    paint();
    if (!looking) return;
    let found;
    try {
      found = role === "from" ? await judgeItem(machine, box.read(), canLook()) : await judgeLanding(machine, box.read(), name.value.trim(), canLook(), fresh);
    } catch (error) {
      found = { tone: "bad", words: error.message };
    }
    if (mine !== ticket) return;
    judged = { ...NOTHING, ...found };
    looking = false;
    paint();
  }
  const judgeSoon = debounce(() => judge(), TYPING_PAUSE_MILLISECONDS);

  // `carry` is the text the new machine's box starts with. Left out, the text stays when the box stays on the same side, and a path written
  // from `~` stays in any case, since every machine reads that as its own home folder.
  function setMachine(next, carry) {
    const had = box?.read() ?? "";
    const text = carry ?? (machine !== null && next !== null && ((machine === HERE) === (next === HERE) || had.startsWith("~")) ? had : "");
    machine = next;
    picker.set(machine);
    box = machine === null ? null : createPlaceBox({ machine, wants: words.wants, label: words.label, value: text, purpose: words.purpose, canLook, onChange: () => ((touched.folder = true), judgeSoon()) });
    boxHolder.replaceChildren(...(box ? [box.element] : []));
    check.run(machine === HERE ? null : machine);
    judge();
  }

  return {
    element, setMachine, judge, paintMachine: picker.paint,
    machine: () => machine,
    // What this end holds now. `settled` is false while a look is on its way; `checked` is how the other machine answered, or null.
    read: () => ({
      machine, text: box ? tidy(box.read()) : "", name: name.value.trim(), item: judged.item, said, there: judged.there, problem: judged.tone === "bad" ? judged.words : "",
      settled: !looking && !check.busy(), checked: machine === null || machine === HERE ? null : check.read(),
    }),
    // What whoever opened the view, or a swap of the ends, puts here: the machine with its text, and for the To end the name. A name that
    // `follows` is one that goes on keeping to what is sent.
    adopt(given) {
      touched.folder = given.text !== undefined && given.text !== "";
      touched.name = !given.follows && given.name !== undefined && given.name !== "";
      name.value = given.name ?? "";
      setMachine(given.machine, given.text ?? "");
    },
    // The To end keeps to what is sent, as long as its folder and its name were not set by hand: the same folder, under the same name.
    follow(given) {
      const moved = [!touched.folder && box && given.folder !== box.read() && (box.write(given.folder), true), !touched.name && given.name !== name.value && ((name.value = given.name), true)];
      if (moved.some(Boolean)) judge();
    },
  };
}
