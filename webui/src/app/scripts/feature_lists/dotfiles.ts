import type { Feature } from "../context";

// The purpose-built views of the Dotfiles page, in the shape features.ts describes. `load` paths are relative to this folder.
export const DOTFILES_FEATURES: Feature[] = [
  { path: "devops config dotfiles export", space: "dotfiles", part: "export", load: () => import("../spaces/dotfiles/export") },
  { path: "devops config dotfiles import", space: "dotfiles", part: "import", load: () => import("../spaces/dotfiles/import") },
  { path: "devops config dotfiles register", load: () => import("../spaces/dotfiles/register") },
  { path: "devops config dotfiles sync", load: () => import("../spaces/dotfiles/sync") },
  { path: "devops config dotfiles collect", load: () => import("../spaces/dotfiles/collect") },
];
