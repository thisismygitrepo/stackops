import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// This view's own calls to the server (vault_path_routes.py). A place is named the way the command names it, for the folder the page works in;
// `custom` is the path of a file of the person's own choosing, which the place called `custom-file` stands for.
const base = () => state.settings.workingDirectory;

export const readPlaces = (custom: string, signal: AbortSignal) =>
  request<Wire.VaultPathView>("GET", `/api/vault/path/places?${new URLSearchParams({ base: base(), custom })}`, undefined, signal);
export const protectPlace = (name: string, custom: string) =>
  request<Wire.VaultPathChanged>("POST", "/api/vault/path/protect", { base: base(), name, custom });
export const ignorePlace = (name: string, custom: string) =>
  request<Wire.VaultPathChanged>("POST", "/api/vault/path/ignore", { base: base(), name, custom });
