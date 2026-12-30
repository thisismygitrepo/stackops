import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { plural } from "../../words";
import { itemKey, placeSteps } from "./file_words";

type ReportItem = { key: string; standing: string; title: string; where: string };

const SHOWN_AT_FIRST = 4;
const clock = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Everything a check found, one entry per place: a finding about six values is six things that can each be put right. A place is known by
// the names that lead to it and by where it stands in the file, since either can change between two checks: a login is renamed, or one
// before it is deleted. It counts as the same place while one of the two still fits.
function itemsOf(report: Wire.VaultFileReport) {
  const items = new Map<string, ReportItem>();
  for (const finding of report.findings) {
    for (const place of finding.places.length > 0 ? finding.places : [null]) {
      const key = itemKey(finding, place);
      const standing = place ? itemKey(finding, { key: `#${place.login}/${place.secret}/${place.field}` }) : key;
      items.set(key, { key, standing, title: finding.title, where: place ? placeSteps(place).join(" › ") : "" });
    }
  }
  return [...items.values()];
}

// What is different between two checks of one file: what was put right and what is new. `asked` says the person pressed for this check,
// so "nothing changed" is an answer worth giving.
export function changesBetween(before: Wire.VaultFileReport, after: Wire.VaultFileReport, asked: boolean) {
  const [old, now] = [itemsOf(before), itemsOf(after)];
  const known = (items: ReportItem[]) => new Set(items.flatMap((item) => [item.key, item.standing]));
  const [then, here] = [known(old), known(now)];
  return {
    asked, since: before.checked, edited: before.version !== after.version,
    fixed: old.filter((item) => !here.has(item.key) && !here.has(item.standing)),
    added: now.filter((item) => !then.has(item.key) && !then.has(item.standing)),
  };
}

function row(item: ReportItem, tone: string, lead: string) {
  return h("li", { class: `vault-file-change ${tone}` }, icon(tone === "good" ? "check" : "plus", 13), h("span", {}, lead && h("b", { text: lead }), item.title, item.where && h("em", { text: ` · ${item.where}` })));
}

// The line under a file's verdict that says what the last check changed. Nothing is drawn where there is nothing to say.
export function changesView(changes: ReturnType<typeof changesBetween> | undefined) {
  if (!changes) return null;
  const { fixed, added, since, asked, edited } = changes;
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
      if (more) more.remove();
    },
  });
  return h(
    "div",
    { class: `vault-file-changes ${added.length > 0 ? "mixed" : "better"}`, role: "status" },
    h(
      "header", {}, icon("refresh", 15), h("strong", { text: `Since the check at ${clock(since)}` }),
      fixed.length > 0 && h("span", { class: "pill good", text: `${plural(fixed.length, "thing")} put right` }),
      added.length > 0 && h("span", { class: "pill warn", text: `${added.length} new` }),
    ),
    list, more,
  );
}

export { clock };
