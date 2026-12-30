import type { Feature } from "../context";

// The purpose-built views of the two explorers of StackOps itself: every command (`devops self explore-cli ...`) and the Python API (`devops self explore-python-api ...`), in the shape features.ts describes. `load` paths are relative to this folder.
// Each is a view of the StackOps itself page (spaces/stackops/page.js): its `open` goes to that view's address.
// The six tools of each explorer share one view, so a tool's entry hands the view its own path, and the view goes to the tab that does that
// tool's job and brings its part into view: the search box, the tree, a card of the Export tab, the chart.
const commands = () => import("../spaces/stackops/commands");
const pythonApi = () => import("../spaces/stackops/python_api");
const partOf = (load: typeof commands | typeof pythonApi, path: string): Feature["load"] => () => load().then((module) => ({ open: (context, given) => module.open(context, given, path) }));
const entries = (group: string, names: string[], load: typeof commands | typeof pythonApi) => names.map((name) => ({ path: `${group} ${name}`, load: partOf(load, `${group} ${name}`) }));

export const STACKOPS_EXPLORE_FEATURES: Feature[] = [
  ...entries("devops self explore-cli", ["search", "run", "tree", "dot", "view", "tui"], commands),
  ...entries("devops self explore-python-api", ["search", "tree", "dot", "view", "dump", "explain-filter"], pythonApi),
];
