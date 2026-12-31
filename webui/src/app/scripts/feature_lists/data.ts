import type { Feature } from "../context";

// The purpose-built views of the Data page, in the shape features.ts describes. `load` paths are relative to this folder.
// Each is a sheet. Encrypt and decrypt are the Security page's (feature_lists/security.ts); the cloud tools are in feature_lists/cloud.ts.
export const DATA_FEATURES: Feature[] = [
  { path: "devops data sync", load: () => import("../spaces/data/sync") },
  { path: "devops data register", load: () => import("../spaces/data/register") },
  { path: "devops data subset", load: () => import("../spaces/data/subset") },
];
