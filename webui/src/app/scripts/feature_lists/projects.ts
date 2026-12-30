import type { Feature } from "../context";

// The purpose-built views of the Projects page's version and guard tools (`devops repos version ...`, `devops repos guard`), in the shape features.ts describes. `load` paths are relative to this folder.
// Five commands, two pages: the four version commands share the Versions page, each opening it on its own job, and guard has Encrypted copies.
export const PROJECTS_FEATURES: Feature[] = [
  { path: "devops repos version list", space: "projects", part: "versions", load: () => import("../spaces/projects/versions") },
  { path: "devops repos version declare", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_declare") },
  { path: "devops repos version status", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_status") },
  { path: "devops repos version checkout", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_checkout") },
  { path: "devops repos guard", space: "projects", part: "guard", load: () => import("../spaces/projects/guard") },
];
