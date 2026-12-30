import type { Feature } from "../context";

// The purpose-built views of how StackOps itself is installed, on Machine › Update StackOps (`devops self install`, `devops self clone`), in the shape features.ts describes. `load` paths are relative to this folder.
// Neither is a page of its own: both are parts of Update StackOps, the card that says where StackOps comes from (#/machine/update/install) and the sheet that gets its source (#/machine/update/source).
export const STACKOPS_INSTALL_FEATURES: Feature[] = [
  { path: "devops self install", load: () => import("../spaces/machine/install/tool_install") },
  { path: "devops self clone", load: () => import("../spaces/machine/install/tool_clone") },
];
