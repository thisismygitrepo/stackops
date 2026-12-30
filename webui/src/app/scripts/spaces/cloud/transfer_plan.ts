import type { Preset } from "../../context";
import { h, icon } from "../../../../scripts/dom";
import { segmented } from "../../widgets";
import { HERE, argumentsOf, joinPath, lastName, nameOfMachine, summaryParts } from "./transfer_words";
import type { TransferFacts } from "./transfer_api";
import type { EndReading } from "./transfer_end";

const WAYS = {
  packed: "It is packed into one archive, sent, and unpacked there. Quicker for many files. The archive needs room beside the folder while it is sent.",
  loose: "Each file is sent on its own. Slow for many small files, and it needs no extra room.",
};

function createSwitch({ label, onChange }: { label: string; onChange: () => void }) {
  let value = false;
  const hint = h("span");
  const element = h("button", { class: "toggle-row cloud-transfer-switch", type: "button", role: "switch", "aria-checked": "false", onclick: () => set(!value, true) }, h("span", { class: "cloud-transfer-switch-text" }, h("strong", { text: label }), hint), h("i", { class: "switch" }));
  function set(next: boolean, tell: boolean = false) {
    value = next;
    element.setAttribute("aria-checked", String(value));
    if (tell) onChange();
  }
  return { element, set, value: () => value, say: (text: string) => (hint.textContent = text) };
}

// What a transfer comes to, under the two ends: the choices that matter for what is being sent, each in a sentence of its own, and one line
// that says exactly what goes from where to where. `read(from, to)` paints it from the two ends and answers with what the Start button needs:
// what is still missing, the command's arguments, and what to ask before something is replaced.
export function createPlan({ facts, onChange }: { facts: () => TransferFacts; onChange: () => void }) {
  let packed = true;
  const way = segmented([["packed", "As one archive"], ["loose", "File by file"]], (picked) => ((packed = picked === "packed"), onChange()));
  const wayHint = h("p", { class: "cloud-transfer-choice-hint" });
  const wayRow = h("div", { class: "cloud-transfer-choice" }, h("div", { class: "cloud-transfer-choice-head" }, h("strong", { text: "How the folder travels" }), way.element), wayHint);
  const replace = createSwitch({ label: "Replace it", onChange });
  const relay = createSwitch({ label: "Send it through your cloud storage instead", onChange });
  relay.element.classList.add("cloud-transfer-relay");
  const sentence = h("p", { class: "cloud-transfer-sentence" });
  // The choices that what is being sent calls for come first, then the sentence. The other route is rarely wanted, so it stands last.
  const element = h("div", { class: "cloud-transfer-plan" }, wayRow, replace.element, sentence, relay.element);

  function read(from: EndReading, to: EndReading) {
    const cloud = facts()?.cloud ?? "";
    const item = from.item;
    const kind = item ? (item.kind ?? from.said) : null;
    const there = to.there;
    const other = from.machine === HERE ? to.machine : from.machine;
    const toOther = to.machine !== null && to.machine !== HERE;
    const viaCloud = cloud !== "" && relay.value();
    const checked = (from.checked ?? to.checked)?.verdict ?? null;

    wayRow.hidden = kind !== "folder" || viaCloud;
    way.set(packed ? "packed" : "loose");
    wayHint.textContent = WAYS[packed ? "packed" : "loose"];
    // Only a copy that goes to another machine has this choice: brought to this machine, the command replaces what is there without asking.
    const replaceable = toOther && !viaCloud && there !== null && (there.taken || !there.known);
    replace.element.hidden = !replaceable;
    replace.say(there?.taken ? `The ${there.kind} that is there now is deleted first, then the copy is written. Left off, the transfer stops when it meets it.` : `Whatever is already called ${to.name} there is deleted first. Left off, the transfer stops if it meets something by that name.`);
    relay.element.hidden = cloud === "";
    relay.say(`Uploaded to ${cloud} from one machine and downloaded on the other, for when the line between the two is slow. Both need ${cloud} set up.`);

    // What stands between this and a start, first things first. One that is `calm` is only something not chosen yet.
    const problems = [
      (from.machine === null || to.machine === null || from.machine === to.machine) && { calm: true, text: "Choose the other machine." },
      from.text === "" ? { calm: true, text: "Choose what to send." } : from.problem && { text: from.problem },
      to.machine !== null && to.text === "" ? { calm: true, text: "Choose the folder to put it in." } : to.name === "" && item ? { calm: true, text: "Give the copy a name." } : to.problem && { text: to.problem },
      checked && !checked.can && { text: `${other} is not ready for a transfer yet.` },
      replaceable && there.taken && !replace.value() && { text: "Switch on “Replace it”, or give the copy another name." },
      viaCloud && there?.taken && { text: "Through the cloud, nothing that is already there is replaced. Give the copy another name." },
    ].filter((issue): issue is { calm?: boolean; text: string } => Boolean(issue));
    const settled = from.settled && to.settled;
    const source = from.machine;
    const destination = to.machine;
    const complete = item !== null && there !== null && source !== null && destination !== null && source !== destination;

    const replaces = complete && !viaCloud && (toOther ? replace.value() && replaceable : there.taken);
    sentence.hidden = !complete;
    if (complete) {
      const parts = summaryParts({ from: source, to: destination, item, name: to.name, folder: to.text, replaced: replaces && there.taken && !(there.kind === "folder" && !toOther) ? there.kind : "", way: kind !== "folder" ? "" : packed ? "packed" : "loose", cloud: viaCloud ? cloud : "" });
      sentence.replaceChildren(icon("arrow", 16), h("span", {}, parts.map((part) => (typeof part === "string" ? part : h("strong", { text: part.strong })))));
    }

    const lost = !replaces ? "" : !toOther && there.kind === "folder" ? "Files in it that have the same names are replaced by the copies, and the rest stays." : there.taken ? `The ${there.kind} that is there now is deleted and the copy takes its place. It cannot be brought back.` : `If something called ${to.name} is already in ${to.text} there, it is deleted and the copy takes its place. It cannot be brought back.`;
    return {
      problems, settled, ready: complete && settled && problems.length === 0,
      // A machine that did not pass the look may still be tried, and the button says that it is a try.
      doubtful: checked !== null && checked.can && checked.tone === "bad", note: checked !== null && checked.can && checked.tone === "bad" ? `${other} did not pass the look above. The transfer may still get through.` : "",
      label: to.machine === null ? "Copy" : `Copy to ${nameOfMachine(to.machine)}`,
      title: complete ? `Copy ${lastName(item.path)} ${toOther ? `to ${to.machine}` : `from ${from.machine}`}` : "",
      confirm: replaces ? { title: `Replace ${to.name} on ${nameOfMachine(destination)}?`, body: lost, confirm: "Replace and copy", tone: "danger" } : null,
      arguments: complete ? argumentsOf({ from: source, to: destination, source: item.path, target: joinPath(to.text, to.name), kind, packed, replace: replace.value() && replaceable, relay: viaCloud }) : [],
      // What the command's own form starts with, by the command's parameter names, when the person asks for every option.
      preset: {
        ...(from.machine !== null && from.text && { source: from.machine === HERE ? from.text : `${from.machine}:${from.text}` }),
        ...(to.machine !== null && to.text && to.name && { target: to.machine === HERE ? joinPath(to.text, to.name) : `${to.machine}:${joinPath(to.text, to.name)}` }),
        ...(kind === "folder" && !viaCloud && (packed ? { zip_first: "on" } : { recursive: "on" })), ...(replace.value() && replaceable && { overwrite_existing: "on" }), ...(viaCloud && { cloud: "on" }),
      },
    };
  }

  return {
    element, read,
    // What whoever opened the view set, by the command's parameter names.
    adopt(preset: Preset) {
      const on = (value: unknown) => value === true || value === "on";
      if (on(preset.recursive) && !on(preset.zip_first)) packed = false;
      replace.set(on(preset.overwrite_existing));
      relay.set(on(preset.cloud));
    },
  };
}
