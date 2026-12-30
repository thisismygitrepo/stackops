import type { Feature } from "../context";

// The purpose-built views of the readme, the documentation and the offline installer of StackOps itself (`devops self readme`, `docs`, `build-installer`, `download-installer`), in the shape features.ts describes. `load` paths are relative to this folder.
// Each is a view of the StackOps itself page (spaces/stackops/page.js): its `open` goes to that view's address.
// Two tools share each view, so each has a module of its own that says which part of the view it lands on.
export const STACKOPS_GUIDE_FEATURES: Feature[] = [
  { path: "devops self readme", load: () => import("../spaces/stackops/guide/tool_readme") },
  { path: "devops self docs", load: () => import("../spaces/stackops/guide/tool_docs") },
  { path: "devops self build-installer", load: () => import("../spaces/stackops/offline/tool_build") },
  { path: "devops self download-installer", load: () => import("../spaces/stackops/offline/tool_download") },
];
