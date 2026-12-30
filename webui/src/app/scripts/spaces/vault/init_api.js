import { request, state } from "../../../../scripts/state";

// The calls of "Create a vault file" to the server (vault_init_routes.py), for the folder the app works in.
const base = () => state.settings.workingDirectory;

export const readPlaces = () => request("GET", `/api/vault/init/places?${new URLSearchParams({ base: base() })}`);
export const lookAt = (path, signal) => request("GET", `/api/vault/init/place?${new URLSearchParams({ base: base(), path })}`, undefined, signal);
// `path` is only read for the place of the person's own choosing; `ignore` asks for the file to be kept out of Git where Git would commit it.
export const createAt = ({ place, path, ignore }) => request("POST", "/api/vault/init/create", { base: base(), place, path, ignore });
