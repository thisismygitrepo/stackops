import "../../../styles/stackops_python_api.css";
import "../../../styles/stackops_commands.css";
import { h } from "../../../../scripts/dom";
import { request } from "../../../../scripts/state";
import { createPythonApiPage } from "./python_api/page";
import { API, countEntries } from "./python_api/words";

// This view's stylesheets come with it, on its first visit, the way its script does: the app's start does not grow with them. The first
// is its own; the second is the Every command view's, which holds what the two views share (the chart and the cards of the Export tab).
// The view waits for both, so it is never drawn bare.

// StackOps itself › Python API, which stands in for the six tools of `devops self explore-python-api`. It is made once, by whichever asks
// first: the page showing it at its address, or one of the tools being opened by name.
let page = null;

export function createPart(context) {
  page ??= createPythonApiPage(context);
  return page;
}

// `path` is the tool that was opened (feature_lists/stackops_explore.js): the view goes to the tab that does its job.
export function open(context, { preset }, path) {
  createPart(context).arrive(path, preset ?? {});
}

// For the view's card on the page's overview: how big the list is, and whether the copy shipped with StackOps has fallen behind the code.
export async function glance() {
  const summary = await request("GET", `${API}/summary`);
  const size = `${countEntries(summary.entries)} in ${summary.modules.toLocaleString()} modules`;
  return summary.behind > 0 ? { text: `${size}. The shipped list is ${summary.behind.toLocaleString()} behind.`, tone: "warn" } : { text: size, tone: "" };
}
