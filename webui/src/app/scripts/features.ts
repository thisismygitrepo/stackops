import type { PanelLoader } from "./Panel";
import { CLOUD_FEATURES } from "./feature_lists/cloud";
import { APPS_FEATURES } from "./feature_lists/apps";
import { PROJECTS_FEATURES } from "./feature_lists/projects";
import { TERMINAL_LOOKS_FEATURES } from "./feature_lists/terminal_looks";
import { NETWORK_TOOLS_FEATURES } from "./feature_lists/network_tools";
import { TUNNELS_UPKEEP_FEATURES } from "./feature_lists/tunnels_upkeep";
import { STACKOPS_INSTALL_FEATURES } from "./feature_lists/stackops_install";
import { STACKOPS_EXPLORE_FEATURES } from "./feature_lists/stackops_explore";
import { STACKOPS_GUIDE_FEATURES } from "./feature_lists/stackops_guide";
import { STACKOPS_MAINTAIN_FEATURES } from "./feature_lists/stackops_maintain";
import { STACKOPS_CHECK_FEATURES } from "./feature_lists/stackops_check";
import { AGENTS_FLEET_FEATURES } from "./feature_lists/agents_fleet";
import { SETTINGS_FEATURES } from "./feature_lists/settings";
import { DOTFILES_FEATURES } from "./feature_lists/dotfiles";
import { NETWORK_FEATURES } from "./feature_lists/network";
import { SECURITY_FEATURES } from "./feature_lists/security";
import { VAULT_FEATURES } from "./feature_lists/vault";
import type { AppContext, Feature, Guides, SpaceId } from "./context";

// Tools that have a view built for them in place of the form made from their options, by command path. Wherever such a tool is opened (a card,
// search, the toolbox, another view), its feature opens. A feature's module is fetched the first time it is needed, so the app's start does not
// grow with them, and one that fails to load takes only itself down.
// A feature's module exports `open(context, { preset })`: `context` is what a page gets ({ activity, tools, openSearch }) and `preset`
// holds values by the command's parameter names, from whoever opened it. A feature that is a page of its own also exports `createPart(context)`,
// which returns `{ element, show(rest) }`; the page it belongs to shows it at `#/<space>/<part>`, and its `open` goes to that address.
// `tools.open(path, { plain: true })` still opens the tool's own form, for a feature that offers every option of the command.
const FEATURES: Feature[] = [
  { path: "devops config setup multiplexer", space: "sessions", part: "multiplexer", load: () => import("./spaces/sessions/multiplexer") },
  { path: "devops config terminal config-shell", space: "sessions", part: "shell-profile", load: () => import("./spaces/sessions/shell_profile") },
  { path: "devops config terminal starship-theme", load: () => import("./spaces/sessions/starship_theme") },
  { path: "devops config terminal wezterm-theme", load: () => import("./spaces/sessions/wezterm_theme") },
  { path: "devops config terminal ghostty-theme", load: () => import("./spaces/sessions/ghostty_theme") },
  { path: "utils machine kill-process", space: "machine", part: "processes", load: () => import("./spaces/machine/processes") },
  { path: "utils machine autostart", space: "machine", part: "autostart", load: () => import("./spaces/machine/autostart") },
  { path: "utils machine autostart-add", load: () => import("./spaces/machine/autostart_add") },
  { path: "utils machine list-devices", space: "machine", part: "devices", load: () => import("./spaces/machine/devices") },
  { path: "utils machine mount", space: "machine", part: "mount", load: () => import("./spaces/machine/mount") },
  { path: "utils machine window", space: "machine", part: "windows", load: () => import("./spaces/machine/windows") },
  { path: "devops self update", space: "machine", part: "update", load: () => import("./spaces/machine/update") },
  { path: "utils machine environment", space: "machine", part: "environment", load: () => import("./spaces/machine/environment") },
  { path: "devops routines status", space: "machine", part: "routines", load: () => import("./spaces/machine/routines") },
  { path: "devops routines setup", load: () => import("./spaces/machine/routines") },
  { path: "devops routines path", load: () => import("./spaces/machine/routines") },
  { path: "devops routines new", load: () => import("./spaces/machine/routines_new") },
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

export function createGuides(context: AppContext) {
  const guides: Guides = { seek: async () => { (await import("./find_sheet")).openFind({ activity: context.activity }); } };
  for (const feature of FEATURES) guides[feature.path] = async (given) => { await (await feature.load()).open(context, given); };
  return guides;
}


// The pages of their own that belong to one space, by the word in their address.
export const partLoaders = (space: SpaceId) => Object.fromEntries(FEATURES.filter((feature) => feature.space === space).map((feature) => [feature.part!, feature.load]));

export function pageLoaders(space: SpaceId): Record<string, PanelLoader> {
  return Object.fromEntries(Object.entries(partLoaders(space)).map(([name, load]) => [name, async () => {
    const { createPart } = await load();
    if (!createPart) throw new Error(`Missing page for ${space}/${name}`);
    return createPart;
  }]));
}
