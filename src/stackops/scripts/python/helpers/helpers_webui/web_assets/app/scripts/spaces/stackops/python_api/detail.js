import { h, icon, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { button, copyChip, pill, sectionHead } from "../../../widgets.js";
import { copyButton } from "../commands/copy_button.js";
import { go } from "../words.js";
import { askWhy, stepsOf } from "./explain.js";
import { kindMark } from "./list.js";
import { countEntries, entryAddress, importLine, kindOf, tabAddress } from "./words.js";

// The way back to the list, for a window too narrow to show the list and what is picked side by side (the stylesheet shows it only then).
const backToList = () => button({ label: "The whole list", glyph: "back", small: true, onclick: () => go(tabAddress("browse")) });

// Where an entry's code and its docs are. Inside a source folder these are files to open; in an installed package they only name the place.
function placeOf(entry, sourceFolder) {
  if (!entry.file) return null;
  const whole = (path) => (sourceFolder ? `${sourceFolder}/${path}` : path);
  const shown = (path) => (sourceFolder ? tildify(whole(path), state.boot.home) : path);
  return h(
    "section",
    {},
    sectionHead("Where it lives"),
    h(
      "dl",
      { class: "facts stackops-api-places" },
      h("dt", { text: "Code" }),
      h("dd", {}, copyChip(entry.line ? `${whole(entry.file)}:${entry.line}` : whole(entry.file), entry.line ? `${shown(entry.file)}, line ${entry.line}` : shown(entry.file))),
      entry.pages.length > 0 && h("dt", { text: "Docs" }),
      entry.pages.length > 0 && h("dd", {}, entry.pages.map((page) => copyChip(whole(page), shown(page)))),
    ),
    !sourceFolder && h("p", { class: "dim", text: "This copy of StackOps is installed as a package, so these are places in the source, not files to open here." }),
  );
}

// Why the entry is in the list: what the docs say of its module, and the rules followed for this one name when asked.
function reasonOf(entry, view) {
  const reason = view.reasons[entry.module];
  const steps = h("div", { class: "stackops-api-why" });
  const ask = button({
    label: "Follow the rules for it", glyph: "search", small: true,
    onclick: async () => {
      ask.disabled = true;
      try {
        steps.replaceChildren(...stepsOf(await askWhy(entry.name)).filter(Boolean));
      } catch (error) {
        steps.replaceChildren(h("p", { class: "stackops-api-trouble", text: error.message }));
      }
      ask.disabled = false;
    },
  });
  const named = reason && !reason.whole ? `The docs import only ${reason.named.join(", ")} from its module. They do not name the module as a whole.` : "The docs name its module as a whole, so every public class, function and constant in it is listed.";
  return h(
    "section",
    {},
    sectionHead("Why it is listed"),
    h("p", { class: "stackops-api-story", text: reason ? named : "This copy is installed as a package and holds the finished list, not the docs it was chosen from." }),
    view.live && h("div", { class: "stackops-api-actions" }, ask),
    steps,
  );
}

function insideOf(title, entries) {
  if (entries.length === 0) return null;
  return h(
    "section",
    {},
    sectionHead(title, h("span", { class: "count", text: countEntries(entries.length) })),
    h("ul", { class: "stackops-api-inside" }, entries.map((child) => h("li", {}, h("a", { href: entryAddress(child.name) }, kindMark(child, 20), h("strong", { text: child.short }), child.help && h("span", { text: child.help }))))),
  );
}

function entryCard(entry, view) {
  const line = importLine(entry);
  const owner = entry.kind === "method" ? entry.owner.slice(entry.module.length + 1) : "";
  const story = entry.doc && entry.doc.trim() !== entry.help ? entry.doc.trim() : entry.help;
  return [
    h(
      "header",
      { class: "stackops-api-head" },
      kindMark(entry, 46),
      h("div", {}, h("span", { class: "overline", text: entry.isModule ? "Python API" : entry.module }), h("h3", { text: entry.isModule ? entry.name : entry.short }), h("div", { class: "stackops-api-pills" }, pill(kindOf(entry).word), entry.fresh && pill("Not in the shipped list yet", "warn"))),
    ),
    h(
      "section",
      {},
      sectionHead("Import it"),
      h("div", { class: "stackops-api-line" }, icon("code", 16), h("code", { text: line }), copyButton(() => line)),
      owner && h("p", { class: "dim", text: `A method of ${owner}. Import the class, then call ${entry.short} on one of its objects.` }),
    ),
    entry.signature && h("section", {}, sectionHead("How it is called"), h("pre", { class: "stackops-api-signature", text: entry.signature })),
    h("section", {}, sectionHead("What it says of itself"), h("p", { class: `stackops-api-story${story ? "" : " dim"}`, text: story || "Its code has no description." })),
    insideOf(entry.isModule ? "What it holds" : "Its methods", entry.children),
    placeOf(entry, view.source_folder),
    reasonOf(entry, view),
  ];
}

// What is picked in the list, beside it. With nothing picked the side holds the explain panel, which the page hands over as `fallback`.
export function createDetail({ fallback }) {
  const card = h("article", { class: "stackops-api-card" });
  const element = h("aside", { class: "stackops-api-detail" }, fallback, card);
  let shown = null;
  return {
    element,
    // The card is made again only when another entry is picked or the list was read again, so the steps asked for are not thrown away by a repaint.
    show(entry, view) {
      fallback.hidden = entry !== null;
      card.hidden = entry === null;
      const key = entry ? `${entry.name}|${view.entries.length}|${view.live}` : "";
      if (key === shown || entry === null) return void (shown = key);
      shown = key;
      card.replaceChildren(h("div", { class: "stackops-api-back" }, backToList()), ...entryCard(entry, view).filter(Boolean));
      element.scrollTop = 0;
    },
  };
}
