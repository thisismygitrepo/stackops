import type { AppContext, Preset } from "../../context";
import "../../../styles/stackops_python_api.css";
import "../../../styles/stackops_commands.css";
import { createPythonApiPage } from "./python_api/page";

// This view's stylesheets come with it, on its first visit, the way its script does: the app's start does not grow with them. The first
// is its own; the second is the Every command view's, which holds what the two views share (the chart and the cards of the Export tab).
// The view waits for both, so it is never drawn bare.

// StackOps itself › Python API, which stands in for the six tools of `devops self explore-python-api`. It is made once, by whichever asks
// first: the page showing it at its address, or one of the tools being opened by name.
let page: ReturnType<typeof createPythonApiPage> | null = null;

export function createPart(context: AppContext) {
  page ??= createPythonApiPage(context);
  return page;
}

// `path` is the tool that was opened (feature_lists/stackops_explore.ts): the view goes to the tab that does its job.
export function open(context: AppContext, { preset }: { preset: Preset }, path: string) {
  createPart(context).arrive(path, preset ?? {});
}
