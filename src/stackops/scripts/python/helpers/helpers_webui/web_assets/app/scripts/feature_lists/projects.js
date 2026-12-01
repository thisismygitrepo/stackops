// The purpose-built views of the Projects page's version and guard tools (`devops repos version ...`, `devops repos guard`), in the shape features.js describes. `load` paths are relative to this folder.
// Five commands, two pages: the four version commands share the Versions page, each opening it on its own job, and guard has Encrypted copies.
export const PROJECTS_FEATURES = [
  { path: "devops repos version list", space: "projects", part: "versions", load: () => import("../spaces/projects/versions.js") },
  { path: "devops repos version declare", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_declare.js") },
  { path: "devops repos version status", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_status.js") },
  { path: "devops repos version checkout", space: "projects", part: "versions", load: () => import("../spaces/projects/versions_checkout.js") },
  { path: "devops repos guard", space: "projects", part: "guard", load: () => import("../spaces/projects/guard.js") },
];
