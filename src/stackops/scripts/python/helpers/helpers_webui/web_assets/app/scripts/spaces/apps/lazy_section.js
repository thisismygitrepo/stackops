import { h } from "/assets/scripts/dom.js";
import { button, notice, skeleton } from "../../widgets.js";

// A section of a page that is fetched on its first visit, so the app's start does not grow with it. `make` resolves to the section,
// `{ element, show(rest) }`. Until it arrives its place holds a few grey rows, and a section that does not arrive says so in that place.
// The page shows and hides `element`, then calls `show`.
export function lazySection(make) {
  const element = h("div", { hidden: true }, skeleton(6, "row"));
  let part = null;

  async function show(rest) {
    if (!part) {
      let made;
      try {
        made = await make();
      } catch (error) {
        element.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This section didn't load", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => show(rest) }) }));
        return;
      }
      // Two visits can be waiting for the section at once. The first one back keeps its copy.
      if (!part) {
        part = made;
        element.replaceChildren(made.element);
      }
    }
    // The page may have moved on to another section while this one was on its way.
    if (!element.hidden) part.show(rest);
  }

  return { element, show };
}
