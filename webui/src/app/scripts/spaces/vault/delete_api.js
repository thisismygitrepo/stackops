import { request, state } from "../../../../scripts/state";

// The Remove a secret view's own calls to the server (vault_delete_routes.py). Files are named by their source, for the folder the page works
// in, and what is ticked travels as places in a file with the version of the file it was read in. Only names go either way.
const base = () => state.settings.workingDirectory;

// `preset` is what the view was opened with, by the command's parameter names: the server says which secrets it selects.
export const readTree = (preset) => request("GET", `/api/vault/delete/tree?${new URLSearchParams({ base: base(), preset: JSON.stringify(preset) })}`);
export const planRemoval = (files, signal) => request("POST", "/api/vault/delete/plan", { base: base(), files }, signal);
export const removeTicked = (files) => request("POST", "/api/vault/delete/remove", { base: base(), files });
