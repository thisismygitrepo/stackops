import { request, state } from "../../../../scripts/state";

// What "Copy part of the vault" asks the server (vault_subset_routes.py). `from` names the file logins are copied from, as `fromOf` words it.
const base = () => state.settings.workingDirectory;
const query = (fields) => new URLSearchParams({ base: base(), ...fields });

export const readSource = (path, signal) => request("GET", `/api/vault/subset/source?${query({ path })}`, undefined, signal);
export const readTarget = (from, path, signal) => request("GET", `/api/vault/subset/target?${query({ ...from, path })}`, undefined, signal);
export const copySubset = (body) => request("POST", "/api/vault/subset/copy", { base: base(), ...body });
