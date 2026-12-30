import type { Feature } from "../context";

// The purpose-built views of the tools for whoever maintains StackOps (`devops self release`, `build-docker`, `build-graph`, `build-assets ...`), in the shape features.ts describes. `load` paths are relative to this folder.
// All six are parts of one view of the StackOps itself page (spaces/stackops/maintain.js): opening one goes to that view's address, at the
// part that stands in for the command. The module that does it is small, so a search hit does not fetch the whole view before the address changes.
const part = (path: string, ...where: string[]): Feature => ({ path, load: () => import("../spaces/stackops/maintain/arrival").then((arrival) => ({ open: (context, given) => arrival.arrive(path, where, context, given) })) });

export const STACKOPS_MAINTAIN_FEATURES: Feature[] = [
  part("devops self release", "release"),
  part("devops self build-docker", "images"),
  part("devops self build-graph", "files", "graph"),
  part("devops self build-assets cli-graph", "files", "cli-graph"),
  part("devops self build-assets charts", "files", "charts"),
  part("devops self build-assets skill-refs", "files", "skill-refs"),
];
