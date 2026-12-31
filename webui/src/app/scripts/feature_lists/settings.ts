import type { Feature } from "../context";
import type { FILE_ACTIONS, STEPS } from "../spaces/settings/words";

const files = (action: keyof typeof FILE_ACTIONS): Feature["load"] => async () => {
  const { open } = await import("../spaces/settings/files");
  return { open: (_, { preset }) => open(preset?.which, action) };
};

const step = (id: typeof STEPS[number]["id"]): Feature["load"] => async () => {
  const { open } = await import("../spaces/settings/setup");
  return { open: (_, { preset }) => open(id, preset?.agent) };
};

export const SETTINGS_FEATURES = [
  { path: "devops config path", space: "home", part: "files", load: files("path") },
  { path: "devops config init", space: "home", part: "files", load: files("init") },
  { path: "devops config validate", space: "home", part: "files", load: files("validate") },
  { path: "devops config edit", space: "home", part: "files", load: files("edit") },
  { path: "devops config export-example", space: "home", part: "files", load: files("export-example") },
  { path: "devops config setup cloud", space: "home", part: "setup", load: step("cloud") },
  { path: "devops config setup agent", space: "home", part: "setup", load: step("agent") },
  { path: "devops config setup data", space: "home", part: "setup", load: step("data") },
  { path: "devops config setup dotfiles", space: "home", part: "setup", load: step("dotfiles") },
  { path: "devops config setup layouts", space: "home", part: "setup", load: step("layouts") },
  { path: "devops config setup secrets", space: "home", part: "setup", load: step("secrets") },
  { path: "devops config init-script", space: "home", part: "scripts", load: () => import("../spaces/settings/scripts") },
  { path: "devops config copy-assets", space: "home", part: "assets", load: () => import("../spaces/settings/assets") },
  { path: "devops config interactive", load: () => import("../spaces/settings/wizard") },
] satisfies Feature[];
