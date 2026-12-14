import { CLOUD_COLLECTIONS, CLOUD_FEATURES } from "./feature_lists/cloud.js";
import { APPS_FEATURES } from "./feature_lists/apps.js";
import { PROJECTS_FEATURES } from "./feature_lists/projects.js";
import { TERMINAL_LOOKS_FEATURES } from "./feature_lists/terminal_looks.js";
import { NETWORK_TOOLS_FEATURES } from "./feature_lists/network_tools.js";
import { TUNNELS_UPKEEP_FEATURES } from "./feature_lists/tunnels_upkeep.js";
import { STACKOPS_INSTALL_FEATURES } from "./feature_lists/stackops_install.js";
import { STACKOPS_EXPLORE_FEATURES } from "./feature_lists/stackops_explore.js";
import { STACKOPS_GUIDE_FEATURES } from "./feature_lists/stackops_guide.js";
import { STACKOPS_MAINTAIN_FEATURES } from "./feature_lists/stackops_maintain.js";
import { STACKOPS_CHECK_FEATURES } from "./feature_lists/stackops_check.js";
import { AGENTS_FLEET_FEATURES } from "./feature_lists/agents_fleet.js";
import { SETTINGS_FEATURES } from "./feature_lists/settings.js";
import { DOTFILES_FEATURES } from "./feature_lists/dotfiles.js";
import { NETWORK_FEATURES } from "./feature_lists/network.js";
import { SECURITY_FEATURES } from "./feature_lists/security.js";
import { VAULT_FEATURES } from "./feature_lists/vault.js";
import { openFind } from "./find_sheet.js";

// Tools that have a view built for them in place of the form made from their options, by command path. Wherever such a tool is opened (a card,
// search, the toolbox, another view), its feature opens. A feature's module is fetched the first time it is needed, so the app's start does not
// grow with them, and one that fails to load takes only itself down.
// A feature's module exports `open(context, { preset })`: `context` is what a page gets ({ activity, tools, openSearch }) and `preset`
// holds values by the command's parameter names, from whoever opened it. A feature that is a page of its own also exports `createPart(context)`,
// which returns `{ element, show(rest) }`; the page it belongs to shows it at `#/<space>/<part>`, and its `open` goes to that address.
// `tools.open(path, { plain: true })` still opens the tool's own form, for a feature that offers every option of the command.
const FEATURES = [
  { path: "devops config setup multiplexer", space: "sessions", part: "multiplexer", load: () => import("./spaces/sessions/multiplexer.js") },
  { path: "devops config terminal config-shell", space: "sessions", part: "shell-profile", load: () => import("./spaces/sessions/shell_profile.js") },
  { path: "devops config terminal starship-theme", load: () => import("./spaces/sessions/starship_theme.js") },
  { path: "devops config terminal wezterm-theme", load: () => import("./spaces/sessions/wezterm_theme.js") },
  { path: "devops config terminal ghostty-theme", load: () => import("./spaces/sessions/ghostty_theme.js") },
  { path: "utils machine kill-process", space: "machine", part: "processes", load: () => import("./spaces/machine/processes.js") },
  { path: "utils machine autostart", space: "machine", part: "autostart", load: () => import("./spaces/machine/autostart.js") },
  { path: "utils machine autostart-add", load: () => import("./spaces/machine/autostart_add.js") },
  { path: "utils machine list-devices", space: "machine", part: "devices", load: () => import("./spaces/machine/devices.js") },
  { path: "utils machine mount", space: "machine", part: "mount", load: () => import("./spaces/machine/mount.js") },
  { path: "utils machine window", space: "machine", part: "windows", load: () => import("./spaces/machine/windows.js") },
  { path: "devops self update", space: "machine", part: "update", load: () => import("./spaces/machine/update.js") },
  { path: "utils machine environment", space: "machine", part: "environment", load: () => import("./spaces/machine/environment.js") },
  { path: "devops routines status", space: "machine", part: "routines", load: () => import("./spaces/machine/routines.js") },
  { path: "devops routines setup", load: () => import("./spaces/machine/routines.js") },
  { path: "devops routines path", load: () => import("./spaces/machine/routines.js") },
  { path: "devops routines new", load: () => import("./spaces/machine/routines_new.js") },
  // One list per page, each kept by itself in feature_lists/.
  ...SETTINGS_FEATURES,
  ...DOTFILES_FEATURES,
  ...NETWORK_FEATURES,
  ...SECURITY_FEATURES,
  ...VAULT_FEATURES,
  ...CLOUD_FEATURES,
  ...APPS_FEATURES,
  ...PROJECTS_FEATURES,
  ...TERMINAL_LOOKS_FEATURES,
  ...NETWORK_TOOLS_FEATURES,
  ...TUNNELS_UPKEEP_FEATURES,
  ...STACKOPS_INSTALL_FEATURES,
  ...STACKOPS_EXPLORE_FEATURES,
  ...STACKOPS_GUIDE_FEATURES,
  ...STACKOPS_MAINTAIN_FEATURES,
  ...STACKOPS_CHECK_FEATURES,
  ...AGENTS_FLEET_FEATURES,
];

export function createGuides(context) {
  const guides = { seek: () => openFind({ activity: context.activity }) };
  for (const feature of FEATURES) guides[feature.path] = async (given) => (await feature.load()).open(context, given);
  return guides;
}

// A Toolbox collection that has a page of its own in place of its tool cards: what fetches that page, or nothing for a collection without one.
// The page's module exports `createPart(context)`, which returns `{ element, show(rest) }`: `rest` is the part of the address past the collection's own.
const COLLECTIONS = { ...CLOUD_COLLECTIONS, "devops self": () => import("./spaces/stackops/page.js") };
export const collectionLoader = (path) => COLLECTIONS[path];

// The pages of their own that belong to one space, by the word in their address.
export const partLoaders = (space) => Object.fromEntries(FEATURES.filter((feature) => feature.space === space).map((feature) => [feature.part, feature.load]));
