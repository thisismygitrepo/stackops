import type { AddPlan } from "./add_form";
import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// Add a secret's own calls to the server (vault_add_routes.py). The vault files are the ones of the folder the page works in. What is typed
// goes in the body of the save and nowhere else.
const base = () => state.settings.workingDirectory;

export const readState = (signal: AbortSignal) =>
  request<Wire.VaultAddView>("GET", `/api/vault/add/state?${new URLSearchParams({ base: base() })}`, undefined, signal);
export const saveSecret = (body: AddPlan["body"]) => request<Wire.VaultAdded>("POST", "/api/vault/add/save", { base: base(), ...body });
