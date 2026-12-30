import { asError } from "../../../../../scripts/state";
import { type BrowseModel, sizeAt } from "./model";
import { type ExportAccess, allOptions, cardColumn, exportCard, uvMissing } from "./export_kit";
import type { AppContext, Preset } from "../../../context";
import { h } from "../../../../../scripts/dom";
import { button } from "../../../widgets";
import { chartFileCard, graphvizCard } from "./export_cards";
import { TOOLS, tabAddress } from "./words";

// The terminal browser: the same tree, walked with the keyboard. It is a program for a terminal, so it runs in the Activity panel.
function browserCard({ activity, tools, programs }: ExportAccess) {
  const card = exportCard({ id: "tui", glyph: "terminal", hue: 150, title: "Terminal browser", lede: "The same tree in a terminal, walked with the arrow keys." });
  const start = button({
    label: "Open it in the Activity panel", glyph: "play", tone: "primary",
    onclick: async () => {
      start.disabled = true;
      try {
        await activity.start({ title: "Command browser", emoji: "📚", arguments: TOOLS.tui.split(" "), interactive: true, reveal: true, wide: true });
        card.say(null);
      } catch (cause) {
        const error = asError(cause);
        card.say("bad", "It did not start", h("p", { text: error.message }));
      }
      start.disabled = !programs().uv;
    },
  });
  start.disabled = !programs().uv;
  card.element.classList.toggle("off", !programs().uv);
  card.note(
    !programs().uv && uvMissing(programs(), "The browser is fetched and started with it, so it cannot open without it."),
    "The first run downloads what it is drawn with, so it needs the internet. Press q in it to leave.",
  );
  card.actions.append(allOptions(tools, TOOLS.tui), h("span", { class: "spacer" }), start);
  return card;
}

// The three tools this page does itself, as they are in a terminal: still one press away for whoever wants the terminal's version.
function terminalCard({ tools }: { tools: AppContext["tools"] }) {
  const card = exportCard({ id: "terminal", glyph: "code", hue: 20, title: "The same in a terminal", lede: "The Browse tab searches, walks the tree and builds a command's line. These are the terminal's versions of those three." });
  const offer = (label: string, path: string, title: string) => button({ label, glyph: "terminal", title, onclick: () => tools.open(path, { plain: true }) });
  card.actions.append(
    offer("Search with a picker", TOOLS.search, "A fuzzy picker over every command, with a summary of the one picked"),
    offer("Pick, fill in and run", TOOLS.run, "Asks for each option in turn, then types, runs or prints the line"),
    offer("Print the tree", TOOLS.tree, "The whole tree drawn as text"),
  );
  return card;
}

// The Export tab: the tree as a Graphviz file and as a chart file, the terminal browser, and the terminal's own search, runner and tree.
// `model()` and `programs()` are read when they are needed, since both arrive after the tab can be on screen.
export function createExports({ activity, tools, model, programs }: ExportAccess & { model(): BrowseModel }) {
  let preset: Preset = {};
  const grid = h("div", { class: "stackops-explore-cards" });
  const element = h("div", { class: "stackops-commands-exports", hidden: true }, grid);
  let built = false;
  return {
    element,
    // What a tool was opened with fills its card in, the next time the cards are made.
    arrive(given: Preset) {
      preset = given;
      built = false;
    },
    show() {
      if (built) return;
      built = true;
      const dot = graphvizCard({ tools, command: TOOLS.dot.split(" "), purpose: "stackops-commands-dot", stem: "stackops-commands", deepest: model().deepest, count: (depth) => sizeAt(model(), depth), programs, preset });
      const chart = chartFileCard({ activity, tools, command: TOOLS.view.split(" "), purpose: "stackops-commands-chart", stem: "stackops-commands", deepest: model().deepest, programs, title: "Save the command chart", preset });
      // Two columns of about the same height, each a stack of cards: cards of unequal height in one grid leave holes under the short ones.
      grid.replaceChildren(cardColumn(dot, browserCard({ activity, tools, programs }), terminalCard({ tools })), cardColumn(chart));
      chart.element.querySelector("header > div")?.append(h("a", { class: "link", href: tabAddress("chart"), text: "See it in the Chart tab first" }));
    },
    // Brings one card into view and marks it for a moment, for a tool that was opened by name.
    reveal(id: string) {
      const card = grid.querySelector<HTMLElement>(`[data-card="${id}"]`);
      if (!card) return;
      card.scrollIntoView({ block: "center" });
      card.classList.remove("called");
      void card.offsetWidth;
      card.classList.add("called");
    },
  };
}
