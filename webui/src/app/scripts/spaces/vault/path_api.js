import { request, state } from "../../../../scripts/state";

// This view's own calls to the server (vault_path_routes.py). A place is named the way the command names it, for the folder the page works in;
// `custom` is the path of a file of the person's own choosing, which the place called `custom-file` stands for.
const base = () => state.settings.workingDirectory;

export const readPlaces = (custom) => request("GET", `/api/vault/path/places?${new URLSearchParams({ base: base(), custom })}`);
export const protectPlace = (name, custom) => request("POST", "/api/vault/path/protect", { base: base(), name, custom });
export const ignorePlace = (name, custom) => request("POST", "/api/vault/path/ignore", { base: base(), name, custom });
