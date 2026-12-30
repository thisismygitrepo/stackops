import type { Feature, PageFeature } from "../context";

// The purpose-built views of the Network page's smaller tools that came from the Toolbox: the SSH port, addresses kept out of WARP, another public address, and the WSL tools, in the shape features.ts describes. `load` paths are relative to this folder.
// Each tool is a part of a page that other commands share, so opening it goes to that page and brings its part into view. The three WSL
// tools share one page of their own, at #/network/wsl.
const ssh = () => import("../spaces/network/ssh");
const warp = () => import("../spaces/network/warp");
const wsl = () => import("../spaces/network/wsl");
const partOf =
  (load: typeof ssh | typeof warp | typeof wsl, section: string): PageFeature["load"] =>
  () =>
    load().then(module => ({ Page: module.Page, open: (context, given) => module.open(context, given, section) }));

export const NETWORK_TOOLS_FEATURES: Feature[] = [
  { path: "devops network ssh change-port", load: partOf(ssh, "port") },
  { path: "devops network cloudflare switch-public-ip", load: partOf(warp, "switch") },
  { path: "devops network cloudflare add-ip-exclusion-to-warp", load: partOf(warp, "exclude") },
  { path: "devops network device bind-wsl-port", space: "network", part: "wsl", load: partOf(wsl, "bind") },
  { path: "devops network device open-wsl-port", space: "network", part: "wsl", load: partOf(wsl, "open") },
  { path: "devops network device link-wsl-windows", space: "network", part: "wsl", load: partOf(wsl, "link") },
];
