import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { asError, request } from "../../../../../scripts/state";
import { button, pill, sectionHead } from "../../../widgets";
import { API, codeMarked } from "./words";

const EXAMPLE = "stackops.utils.code.run_shell_script";
// Below this width the panel stands over the list and not beside it (the stylesheet's rule), so its rules start folded away.
const NARROW = "(max-width: 1080px)";

// What the server found for a name, step by step: each rule it passed or the one it failed at, and what would get it listed.
export function stepsOf(found: Wire.Explanation) {
  return [
    h("div", { class: "stackops-api-verdict" }, pill(found.listed ? "In the list" : "Not in the list", found.listed ? "good" : "warn"), h("code", { text: found.name })),
    h("ol", { class: "stackops-api-steps" }, found.steps.map((item) => h("li", { class: item.ok ? "ok" : "no" }, icon(item.ok ? "check" : "close", 14), h("span", {}, codeMarked(item.text, h))))),
    found.fix && h("p", { class: "stackops-api-fix" }, h("strong", { text: "To get it listed. " }), h("span", {}, codeMarked(found.fix, h))),
    !found.live && h("p", { class: "dim", text: "Why a name is in or out can only be worked out from a source folder, where the docs and the code are. This copy is installed as a package, so it can only say what the list shipped with it holds." }),
  ].filter((node) => node instanceof HTMLElement);
}

export const askWhy = (name: string) => request<Wire.Explanation>("GET", `${API}/explain?${new URLSearchParams({ name })}`);

// Beside the list while nothing is picked: the rules that decide what is in it, in the command's own words, and a box that says for any
// dotted name whether it is in the list and which rule decided that. `live` says whether the rules can be followed here.
export function createExplain() {
  const rules = h("ol", { class: "stackops-api-rules" });
  const box = h("input", { class: "text-input", type: "text", spellcheck: "false", autocomplete: "off", autocapitalize: "off", placeholder: EXAMPLE, "aria-label": "A dotted Python name" });
  const result = h("div", { class: "stackops-api-why", role: "status" });
  const lede = h("p", { class: "dim" });
  let ticket = 0;

  async function check() {
    const name = box.value.trim() || EXAMPLE;
    const mine = (ticket += 1);
    box.value = name;
    result.replaceChildren(h("p", { class: "dim", text: "Following the rules" }));
    try {
      const found = await askWhy(name);
      if (mine === ticket) result.replaceChildren(...stepsOf(found));
    } catch (cause) {
      const error = asError(cause);
      if (mine === ticket) result.replaceChildren(h("p", { class: "stackops-api-trouble", text: error.message }));
    }
  }

  const form = h("form", { class: "stackops-api-check", onsubmit: (event) => (event.preventDefault(), check()) }, box, button({ label: "Check", glyph: "search", onclick: () => check() }));
  const fold = h("details", { class: "fold", open: !matchMedia(NARROW).matches }, h("summary", {}, icon("chevron", 14), h("span", { text: "The rules" })), rules);
  const element = h(
    "article",
    { class: "stackops-api-card stackops-api-explain" },
    h("header", { class: "stackops-api-head plain" }, h("div", {}, h("h3", { text: "How this list is chosen" }), lede)),
    fold,
    h("section", {}, sectionHead("Is a name in the list, and why"), form, result),
  );
  return {
    element,
    paint(view: Wire.ApiView) {
      lede.textContent = view.live ? "The list is not every name in the code. These rules decide what is in it." : "The list is not every name in the code. These rules decided what was put in it when this copy was built.";
      rules.replaceChildren(...view.rules.map((rule) => h("li", {}, codeMarked(rule, h))));
    },
    // For a tool that was opened to explain the list: the box takes the focus, with a name in it if one was given.
    focus(name: string) {
      if (name) box.value = name;
      box.focus();
      if (name) check();
    },
  };
}
