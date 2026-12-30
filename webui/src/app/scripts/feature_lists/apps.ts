import type { Feature } from "../context";

// The purpose-built views of the Apps page's catalog tools (`devops software report`, `devops software update-attrs`), in the shape features.ts describes. `load` paths are relative to this folder.
// The two commands share one view, the Project activity section of Apps: the report is its list, and the refresh is the button that reads
// the dates again. Each hands the view one more word with whatever it was opened with, saying which command led there.
const activity = (tool: "report" | "refresh"): Feature["load"] => async () => {
  const view = await import("../spaces/apps/activity");
  return { open: (context, given) => view.open(context, { ...given, tool }) };
};

export const APPS_FEATURES: Feature[] = [
  { path: "devops software report", space: "apps", part: "activity", load: activity("report") },
  { path: "devops software update-attrs", space: "apps", part: "activity", load: activity("refresh") },
];
