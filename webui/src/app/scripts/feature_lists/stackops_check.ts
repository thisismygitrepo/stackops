import type { Feature } from "../context";

// The view of the web UI check (`devops self check-webui`), in the shape features.ts describes. `load` paths are relative to this folder.
// It is a view of the StackOps itself page (spaces/stackops/page.js): opening the command goes to that view's address. The module that does
// it is small, so a search hit does not fetch the whole view before the address changes.
export const STACKOPS_CHECK_FEATURES: Feature[] = [{ path: "devops self check-webui", load: () => import("../spaces/stackops/check/tool") }];
