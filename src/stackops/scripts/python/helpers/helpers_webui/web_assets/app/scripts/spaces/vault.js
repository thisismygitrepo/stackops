import { h } from "/assets/scripts/dom.js";
import { agentButton } from "../agent_ask.js";
import { PLACES } from "../agent_places.js";
import { partLoaders } from "../features.js";
import { createParts, viewHead } from "../space_kit.js";
import { button } from "../widgets.js";
import { createLogins } from "./vault/logins.js";
import { createToolSections } from "./vault/overview_tools.js";

// The secrets StackOps keeps. The page is the list of logins with its search (vault/logins.js), and under it the tool cards
// (vault/overview_tools.js). The tools' views that are pages of their own swap in at #/vault/<part> (feature_lists/vault.js).
export function createVaultSpace(context) {
  const { activity, tools } = context;
  const toolSections = createToolSections({ tools });
  const logins = createLogins({ activity, tools, onRead: toolSections.paintFiles });
  const overview = h(
    "div",
    {},
    viewHead({
      title: "Vault", lede: "The logins, keys and tokens StackOps keeps for you, ready to load into a terminal or a program.",
      actions: [agentButton(activity, PLACES.vault), button({ label: "Add a login", glyph: "plus", tone: "primary", onclick: logins.add })],
    }),
    logins.element,
    toolSections.elements,
  );
  const element = h("section", { class: "view", hidden: true }, overview);

  function showOverview() {
    logins.show();
    toolSections.readBitwarden();
  }

  return { element, show: createParts({ element, built: { "": { element: overview, show: showOverview } }, loaders: partLoaders("vault"), context }) };
}
