import { h, icon } from "/assets/scripts/dom.js";
import { plural } from "../../words.js";
import { itemKey, placeSteps } from "./file_words.js";

const SHOWN_AT_FIRST = 4;
const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Everything a check found, one entry per place: a finding about six values is six things that can each be put right.
function itemsOf(report) {
  const items = new Map();
  for (const finding of report.findings) {
    for (const place of finding.places.length > 0 ? finding.places : [null]) {
      items.set(itemKey(finding, place), { title: finding.title, level: finding.level, where: place ? placeSteps(place).join(" › ") : "" });
    }
  }
  return items;
}

// What is different between two checks of one file: what was put right, what is new, and how much is still there. `asked` says the person
// pressed for this check, so "nothing changed" is an answer worth giving.
export function changesBetween(before, after, asked) {
  const [old, now] = [itemsOf(before), itemsOf(after)];
  return {
    asked, since: before.checked, edited: before.version !== after.version,
    fixed: [...old].filter(([key]) => !now.has(key)).map(([, item]) => item),
    added: [...now].filter(([key]) => !old.has(key)).map(([key, item]) => ({ ...item, key })),
    kept: [...now].filter(([key]) => old.has(key)).length,
  };
}

function row(item, tone, lead) {
  return h("li", { class: `vault-file-change ${tone}` }, icon(tone === "good" ? "check" : "plus", 13), h("span", {}, lead && h("b", { text: lead }), item.title, item.where && h("em", { text: ` · ${item.where}` })));
}

// The line under a file's verdict that says what the last check changed. Nothing is drawn where there is nothing to say.
export function changesView(changes) {
  if (!changes) return null;
  const { fixed, added, kept, since, asked, edited } = changes;
  if (fixed.length === 0 && added.length === 0) {
    if (!asked) return null;
    return h(
      "div", { class: "vault-file-changes same", role: "status" }, icon("refresh", 15),
      h("p", {}, h("strong", { text: `Nothing has changed since the check at ${clock(since)}. ` }), edited ? "The file was edited in between, without touching anything the check looks at." : "The file is as it was."),
    );
  }
  const rows = [...fixed.map((item) => row(item, "good", "")), ...added.map((item) => row(item, "new", "New: "))];
  const list = h("ul", {}, rows.slice(0, SHOWN_AT_FIRST));
  const more = rows.length > SHOWN_AT_FIRST && h("button", {
    class: "link", type: "button", text: `Show all ${rows.length}`,
    onclick: () => {
      list.replaceChildren(...rows);
      more.remove();
    },
  });
  return h(
    "div",
    { class: `vault-file-changes ${added.length > 0 ? "mixed" : "better"}`, role: "status" },
    h(
      "header", {}, icon("refresh", 15), h("strong", { text: `Since the check at ${clock(since)}` }),
      fixed.length > 0 && h("span", { class: "pill good", text: `${plural(fixed.length, "thing")} put right` }),
      added.length > 0 && h("span", { class: "pill warn", text: `${added.length} new` }),
      h("span", { class: "dim", text: kept > 0 ? `${kept} still there` : "nothing else is left" }),
    ),
    list, more,
  );
}

export { clock };
