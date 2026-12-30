import type { AppContext, Preset } from "../../context";
import "../../../styles/stackops_commands.css";
import { createCommandsPage } from "./commands/page";

// This view's stylesheet comes with it, on its first visit, the way its script does: the app's start does not grow with it. The view waits
// for it, so it is never drawn bare.

// StackOps itself › Every command, which stands in for the six tools of `devops self explore-cli`. It is made once, by whichever asks first:
// the page showing it at its address, or one of the tools being opened by name.
let page: ReturnType<typeof createCommandsPage> | null = null;

export function createPart(context: AppContext) {
  page ??= createCommandsPage(context);
  return page;
}

// `path` is the tool that was opened (feature_lists/stackops_explore.ts): the view goes to the tab that does its job.
export function open(context: AppContext, { preset }: { preset: Preset }, path: string) {
  createPart(context).arrive(path, preset ?? {});
}
