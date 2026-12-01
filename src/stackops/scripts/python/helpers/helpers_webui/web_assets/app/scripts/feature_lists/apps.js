// The purpose-built views of the Apps page's catalog tools (`devops software report`, `devops software update-attrs`), in the shape features.js describes. `load` paths are relative to this folder.
// The two commands share one view, the Project activity section of Apps: the report is its list, and the refresh is the button that reads
// the dates again. Each hands the view one more word with whatever it was opened with, saying which command led there.
const activity = (tool) => async () => {
  const view = await import("../spaces/apps/activity.js");
  return { createPart: view.createPart, open: (context, given) => view.open(context, { ...given, tool }) };
};

export const APPS_FEATURES = [
  { path: "devops software report", space: "apps", part: "activity", load: activity("report") },
  { path: "devops software update-attrs", space: "apps", part: "activity", load: activity("refresh") },
];
