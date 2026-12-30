import { h } from "../../../../scripts/dom";
import { backLink } from "../../space_kit";
import { PAGE_ADDRESS, PAGE_TITLE } from "./words";

// The head every view of the page starts with: the way back to the page, the view's title and what it is for, and its buttons. The Toolbox
// draws the page's own title above it, so a view's title is a second-level heading.
export function partHead({ title, lede, actions }: { title: string; lede: string; actions?: HTMLElement[] }) {
  return h(
    "header",
    { class: "view-head" },
    h("div", { class: "view-title" }, backLink(PAGE_ADDRESS, PAGE_TITLE), h("h2", { text: title }), lede && h("p", { text: lede })),
    actions && h("div", { class: "view-actions" }, actions),
  );
}
