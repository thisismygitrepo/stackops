import type { Ticks } from "./delete_ticks";
import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// The Remove a secret view's own calls to the server (vault_delete_routes.py). Files are named by their source, for the folder the page works
// in, and what is ticked travels as places in a file with the version of the file it was read in. Only names go either way.
const base = () => state.settings.workingDirectory;

// `preset` is what the view was opened with, by the command's parameter names: the server says which secrets it selects.
export const readTree = (preset: Preset, signal: AbortSignal) =>
  request<Wire.VaultDeleteTree>(
    "GET",
    `/api/vault/delete/tree?${new URLSearchParams({ base: base(), preset: JSON.stringify(preset) })}`,
    undefined,
    signal,
  );
export const planRemoval = (files: ReturnType<Ticks["request"]>, signal: AbortSignal) =>
  request<Wire.VaultRemovalReceipt>("POST", "/api/vault/delete/plan", { base: base(), files }, signal);
export const removeTicked = (files: ReturnType<Ticks["request"]>) =>
  request<Wire.VaultRemovalReceipt>("POST", "/api/vault/delete/remove", { base: base(), files });
