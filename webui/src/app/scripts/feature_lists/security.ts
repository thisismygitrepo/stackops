import type { Feature } from "../context";

// The purpose-built views of the Security page, in the shape features.ts describes. `load` paths are relative to this folder.
// Each is a sheet. Encrypt and decrypt open the same one, each on its own half.
export const SECURITY_FEATURES: Feature[] = [
  { path: "devops security install", load: () => import("../spaces/security/install") },
  { path: "devops security export", load: () => import("../spaces/security/export") },
  { path: "devops security upload", load: () => import("../spaces/security/upload") },
  { path: "devops security download", load: () => import("../spaces/security/download") },
  { path: "devops data encrypt", load: () => import("../spaces/security/encrypt") },
  { path: "devops data decrypt", load: () => import("../spaces/security/decrypt") },
];
