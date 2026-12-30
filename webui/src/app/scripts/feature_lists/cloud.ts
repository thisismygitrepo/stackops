import type { Feature } from "../context";

// The purpose-built views of the Toolbox's Cloud storage collection, in the shape features.ts describes. `load` paths are relative to this folder.
// OneDrive is one page that stands in for the whole collection: the Toolbox shows it in place of the collection's tool cards (toolbox.tsx),
// and each of its commands, opened from anywhere, leads to that page. `command` tells the page which of them it was.
const onedrive = () => import("../spaces/cloud/onedrive");
const ONEDRIVE_COMMANDS = ["auth", "status", "accounts", "list", "search", "download", "upload", "delete", "config-path", "add-account"];

export const CLOUD_FEATURES: Feature[] = [
  { path: "cloud sync", load: () => import("../spaces/cloud/sync_tool") },
  { path: "cloud copy", load: () => import("../spaces/cloud/copy_tool") },
  { path: "cloud mount", space: "machine", part: "cloud-mount", load: () => import("../spaces/cloud/mount_tool") },
  { path: "cloud transfer", load: () => import("../spaces/cloud/transfer_tool") },
  ...ONEDRIVE_COMMANDS.map((command): Feature => ({
    path: `cloud onedrive ${command}`,
    load: () => onedrive().then((page) => ({ open: (context, given) => page.open(context, { ...given, command }) })),
  })),
];

