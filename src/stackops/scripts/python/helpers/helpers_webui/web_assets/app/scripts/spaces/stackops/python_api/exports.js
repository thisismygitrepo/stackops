import { h } from "/assets/scripts/dom.js";
import { capture } from "../../../data.js";
import { confirmAction } from "../../../overlays.js";
import { button, pathChip } from "../../../widgets.js";
import { chartFileCard, graphvizCard } from "../commands/export_cards.js";
import { allOptions, cardColumn, confirmReplace, exportCard, short } from "../commands/export_kit.js";
import { createSaveTarget } from "../commands/save_target.js";
import { sizeAt } from "./model.js";
import { TOOLS, countEntries, tabAddress } from "./words.js";

// The list as a JSON file, written by the command: afresh from the code and the docs on a source folder, else a copy of the shipped list.
function jsonCard({ tools, view, preset }) {
  let busy = false;
  const command = TOOLS.dump.split(" ");
  const card = exportCard({ id: "dump", glyph: "report", hue: 165, title: "The list as a JSON file", lede: "Every entry with its kind, how it is called, its description and where it lives, for a program to read." });
  const where = createSaveTarget({ label: "Where to save it", purpose: "stackops-api-json", suggest: () => "~/stackops-python-api.json", value: preset.output, onChange: () => sync() });
  const write = button({ label: "Write the file", glyph: "download", tone: "primary", onclick: () => save() });
  const sync = () => {
    write.disabled = busy || where.read() === null;
    write.title = where.read() === null ? "Say where the file goes first" : "";
  };

  async function save() {
    const target = where.read();
    if (!target || busy || !(await confirmReplace(target, "The list"))) return;
    busy = true;
    sync();
    card.say("busy", "Writing the file");
    try {
      await capture([...command, target.path]);
      card.say("good", "Written", h("p", {}, pathChip(target.path)));
      await where.written(target.path);
    } catch (error) {
      card.say("bad", "The file was not written", h("p", { text: error.message }));
    }
    busy = false;
    sync();
  }

  card.body.append(h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Where to save it" })), where.element));
  card.note(view().live ? "It is read afresh from the code and the docs when the file is written." : "This copy of StackOps is installed as a package, so the file is a copy of the list shipped with it.");
  card.actions.append(allOptions(tools, TOOLS.dump), h("span", { class: "spacer" }), write);
  sync();
  return card;
}

// The list that ships inside StackOps, which people who install the package get. It is a tracked file of the source folder, written by the
// same command, so bringing it up to date is only possible there and is asked about first.
function shippedCard({ view, model, onWritten }) {
  const { live, shipped, shipped_file: file } = view();
  const fresh = model().counts.fresh;
  const behind = live ? fresh + shipped.gone.length : 0;
  const card = exportCard({ id: "shipped", glyph: "cube", hue: 28, title: "The list shipped with StackOps", lede: "The copy of this list inside the package. Whoever installs StackOps without its source gets that one." });
  const update = button({ label: "Bring it up to date", glyph: "sync", tone: "primary", onclick: () => run() });
  update.disabled = !live || behind === 0;

  async function run() {
    const body = `This rewrites ${short(file)}, a file that git tracks in the source folder, with the list as the code and the docs give it now. That adds ${countEntries(fresh)} and removes ${shipped.gone.length.toLocaleString()} names. Nothing is committed.`;
    if (!(await confirmAction({ title: "Rewrite the shipped list?", body, confirm: "Rewrite it" }))) return;
    update.disabled = true;
    card.say("busy", "Writing the file");
    try {
      await capture([...TOOLS.dump.split(" "), file]);
      card.say("good", "The shipped list is up to date", h("p", { text: "The file is changed in the source folder and waits to be committed." }));
      onWritten();
    } catch (error) {
      card.say("bad", "The file was not written", h("p", { text: error.message }));
      update.disabled = false;
    }
  }

  card.element.classList.toggle("off", !live);
  card.body.append(h("dl", { class: "facts" }, h("dt", { text: "File" }), h("dd", {}, pathChip(file)), live && h("dt", { text: "Holds" }), live && h("dd", { text: `${shipped.entries.toLocaleString()} names in ${shipped.modules.toLocaleString()} modules` })));
  card.note(
    !live && h("p", { class: "warn", text: "This copy of StackOps is installed as a package. The shipped list can only be rewritten from a source folder, where the code and the docs it is made from are." }),
    live && behind > 0 && h("p", { class: "warn", text: `It is behind the code. ${countEntries(fresh)} are not in it yet, and ${shipped.gone.length.toLocaleString()} names it lists are gone.` }),
    live && behind === 0 && "It holds what the code and the docs give now. There is nothing to write.",
  );
  card.actions.append(h("span", { class: "spacer" }), update);
  return card;
}

// The tools this page does itself, as they are in a terminal.
function terminalCard({ tools }) {
  const card = exportCard({ id: "terminal", glyph: "code", hue: 20, title: "The same in a terminal", lede: "The Browse tab searches the list, shows it module by module and says how it is chosen. These are the terminal's versions." });
  const offer = (label, path, title) => button({ label, glyph: "terminal", title, onclick: () => tools.open(path, { plain: true }) });
  card.actions.append(
    offer("Search with a picker", TOOLS.search, "A fuzzy picker over every entry, with a summary of the one picked"),
    offer("Print the tree", TOOLS.tree, "The whole list drawn as a tree of text"),
    offer("Print the rules", TOOLS.explain, "The rules that decide what is in the list"),
  );
  return card;
}

// The Export tab: the list as JSON, the shipped copy of it, the graph as a Graphviz file and as a chart file, and the terminal's versions.
// `view()`, `model()` and `programs()` are read when the cards are made, which is once the list has arrived.
export function createExports({ activity, tools, view, model, programs, onWritten }) {
  let preset = {};
  let built = false;
  const grid = h("div", { class: "stackops-explore-cards" });
  const element = h("div", { class: "stackops-api-exports", hidden: true }, grid);
  return {
    element,
    // What a tool was opened with fills its card in, and a list that was read again shows in the cards, the next time they are made.
    arrive(given) {
      preset = given;
      built = false;
    },
    show() {
      if (built || !view()) return;
      built = true;
      const command = (path) => path.split(" ");
      const dot = graphvizCard({ tools, command: command(TOOLS.dot), purpose: "stackops-api-dot", stem: "stackops-python-api", deepest: model().deepest, count: (depth) => sizeAt(model(), depth), programs, preset });
      const chart = chartFileCard({ activity, tools, command: command(TOOLS.view), purpose: "stackops-api-chart", stem: "stackops-python-api", deepest: model().deepest, programs, title: "Save the Python API chart", preset });
      // Two columns of about the same height, each a stack of cards: cards of unequal height in one grid leave holes under the short ones.
      grid.replaceChildren(cardColumn(jsonCard({ tools, view, preset }), shippedCard({ view, model, onWritten }), dot), cardColumn(chart, terminalCard({ tools })));
      grid.querySelector('[data-card="chart-file"] header > div').append(h("a", { class: "link", href: tabAddress("chart"), text: "See it in the Chart tab first" }));
    },
    reveal(id) {
      const card = grid.querySelector(`[data-card="${id}"]`);
      if (!card) return;
      card.scrollIntoView({ block: "center" });
      card.classList.remove("called");
      void card.offsetWidth;
      card.classList.add("called");
    },
  };
}
