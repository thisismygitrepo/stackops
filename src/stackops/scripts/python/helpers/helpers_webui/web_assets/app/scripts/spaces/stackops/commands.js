import { h } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { plural } from "../../words.js";
import { createCommandsPage } from "./commands/page.js";

// This view's stylesheet comes with it, on its first visit, the way its script does: the app's start does not grow with it. The view waits
// for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/stackops_commands.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

// StackOps itself › Every command, which stands in for the six tools of `devops self explore-cli`. It is made once, by whichever asks first:
// the page showing it at its address, or one of the tools being opened by name.
let page = null;

export function createPart(context) {
  page ??= createCommandsPage(context);
  return page;
}

// `path` is the tool that was opened (feature_lists/stackops_explore.js): the view goes to the tab that does its job.
export function open(context, { preset }, path) {
  createPart(context).arrive(path, preset ?? {});
}

// For the view's card on the page's overview: how big the command line is. The app holds the tree already, so nothing is asked of the server.
export function glance() {
  const collections = [...state.nodes.values()].filter((node) => node.kind === "group").length;
  return Promise.resolve({ text: `${plural(state.boot.tree.leaves, "command")} in ${plural(collections, "collection")}`, tone: "" });
}
