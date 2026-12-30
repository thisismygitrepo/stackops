import type { Feature, PageFeature } from "../context";

// The purpose-built views of the Vault page, in the shape features.ts describes. `load` paths are relative to this folder.
// One view can stand behind several commands. `aimed` tells the view which of them was opened: `path` is the command and `focus` the part of the
// view it is about.
const loadFile = () => import("../spaces/vault/file_page");
const loadBitwarden = () => import("../spaces/vault/bitwarden_page");
const aimed =
  (load: typeof loadFile | typeof loadBitwarden, path: string, focus: string): PageFeature["load"] =>
  async () => {
    const view = await load();
    return { Page: view.Page, open: (context, given) => view.open(context, { ...given, path, focus }) };
  };
const filePage = (path: string, focus: string): Feature => ({ path, space: "vault", part: "file", load: aimed(loadFile, path, focus) });
const bitwardenPage = (path: string, focus: string): Feature => ({
  path,
  space: "vault",
  part: "bitwarden",
  load: aimed(loadBitwarden, path, focus),
});

export const VAULT_FEATURES: Feature[] = [
  filePage("devops vault validate", "check"),
  { path: "devops vault stats", space: "vault", part: "holds", load: () => import("../spaces/vault/stats_tool") },
  { path: "devops vault init", load: () => import("../spaces/vault/init_tool") },
  { path: "devops vault subset", load: () => import("../spaces/vault/copy_sheet") },
  { path: "devops vault search", load: () => import("../spaces/vault/search_tool") },
  { path: "devops vault load", load: () => import("../spaces/vault/load_tool") },
  { path: "devops vault add", load: () => import("../spaces/vault/add_tool") },
  { path: "devops vault rotate", load: () => import("../spaces/vault/rotate_tool") },
  { path: "devops vault delete", load: () => import("../spaces/vault/delete_tool") },
  { path: "devops vault path", space: "vault", part: "where", load: () => import("../spaces/vault/path_tool") },
  bitwardenPage("devops vault bitwarden login-and-unlock", "unlock"),
  bitwardenPage("devops vault bitwarden search", "find"),
  bitwardenPage("devops vault bitwarden sync", "sync"),
  bitwardenPage("devops vault bitwarden clean-cache", "cache"),
];
