import { h } from "../../../../scripts/dom";
import { button, iconButton, searchInput } from "../../widgets";
import { tallyOf } from "./search_states";

// The search of the list of logins: the box, with the keys that work the list from it and the way to the command's own form, and what a
// search left on show, with what to do with all of it at once. `on` holds the page's answers: text(typed), showAll(), loadThese(),
// options(), step(move) and open().
export function createSearchBar(on: { text(value: string): void; showAll(): void; loadThese(): void; options(): void; step(move: number): void; open(): void }) {
  const search = searchInput({ placeholder: "Search by login, account, tag, scope or the name of a value", oninput: (value) => on.text(value) });
  const clear = iconButton("close", "Clear the search", () => on.showAll());
  search.element.append(clear, h("span", { class: "vault-find-keys" }, h("kbd", { text: "↑" }), h("kbd", { text: "↓" }), "to move", h("kbd", { text: "Enter" }), "to open"));
  const tally = h("p", { class: "vault-find-tally" });
  const everything = button({ label: "Show everything", small: true, tone: "ghost", onclick: () => on.showAll() });
  const loadThese = button({ label: "Load these into a terminal", glyph: "terminal", small: true, tone: "primary", title: "Opens the tool that makes these secrets' values available to a terminal or a program", onclick: () => on.loadThese() });
  const loadLabel = loadThese.querySelector("span")!;
  const summary = h("div", { class: "vault-find-summary", hidden: true }, tally, h("span", { class: "spacer" }), everything, loadThese);
  const element = h("div", { class: "vault-find-bar" }, search.element, button({ label: "All options", glyph: "sliders", title: "The search command's own form, with every option it has", onclick: () => on.options() }));

  // The keys work the list from the box, so the hands stay where the typing is. Escape puts away what was typed.
  search.input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") on.step(event.key === "ArrowDown" ? 1 : -1);
    else if (event.key === "Enter") on.open();
    else if (event.key === "Escape" && search.input.value !== "") on.text((search.input.value = ""));
    else return;
    event.preventDefault();
  });

  return {
    element, summary, input: search.input,
    // `narrowed` says the search asks for something and `placed` that one vault file is chosen. `secrets` and `logins` count what is on
    // show, `total` every secret there is.
    paint({ narrowed, placed, secrets, total, logins }: Parameters<typeof tallyOf>[0] & { narrowed: boolean; placed: boolean }) {
      clear.hidden = search.input.value === "";
      summary.hidden = !narrowed && !placed;
      tally.replaceChildren(...tallyOf({ secrets, total, logins }));
      loadThese.hidden = !narrowed || secrets === 0;
      loadLabel.textContent = secrets === 1 ? "Load it into a terminal" : `Load these ${secrets} into a terminal`;
    },
  };
}
