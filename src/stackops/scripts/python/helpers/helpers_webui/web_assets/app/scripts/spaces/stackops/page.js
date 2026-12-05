import { h } from "/assets/scripts/dom.js";
import { rise } from "../../motion.js";
import { createParts, linkCard } from "../../space_kit.js";
import { AREAS, GROUP_VIEWS, addressOf } from "./words.js";

// One module per view, fetched on its first visit. Each exports `createPart(context)`, which returns `{ element, show(rest) }`, and may
// export `glance(context)`, which resolves to `{ text, tone }`: a few words on how its subject stands, for its card here.
const VIEWS = {
  commands: () => import("./commands.js"),
  "python-api": () => import("./python_api.js"),
  guide: () => import("./guide.js"),
  offline: () => import("./offline.js"),
  maintain: () => import("./maintain.js"),
  check: () => import("./check.js"),
};

// The Toolbox shows this in place of the collection's tool cards (features.js), under the collection's own title, and hands it the rest of
// the address: nothing for the overview, the word of a view, or the name of a collection that lies inside this one.
export function createPart(context) {
  const lines = new Map();
  const cards = h(
    "div",
    { class: "tool-grid" },
    AREAS.map((area) => {
      const card = linkCard({ href: addressOf(area.id), emoji: area.emoji, name: area.commands[0], title: area.title, blurb: area.blurb });
      lines.set(area.id, card.querySelector(".tool-card-text").appendChild(h("em", { class: "stackops-glance", hidden: true })));
      return card;
    }),
  );
  const overview = h("div", {}, rise(cards));
  const element = h("div", {}, overview);

  // Read once per visit of the overview. A view without a glance, or one whose glance fails, leaves its card as the plain link it is.
  function readGlances() {
    for (const [id, line] of lines) {
      VIEWS[id]()
        .then((view) => view.glance?.(context))
        .then((found) => {
          line.hidden = !found?.text;
          line.textContent = found?.text ?? "";
          line.className = `stackops-glance ${found?.tone ?? ""}`;
        })
        .catch(() => {});
    }
  }

  const showView = createParts({ element, built: { "": { element: overview, show: readGlances } }, loaders: VIEWS, context });
  return { element, show: (rest) => showView(Object.hasOwn(GROUP_VIEWS, rest[0] ?? "") ? [GROUP_VIEWS[rest[0]], ...rest.slice(1)] : rest) };
}
