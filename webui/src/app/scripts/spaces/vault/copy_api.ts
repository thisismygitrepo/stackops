import type { CopyTarget } from "./copy_words";
import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// What "Copy part of the vault" asks the server (vault_subset_routes.py). `from` names the file logins are copied from, as `fromOf` words it.
const base = () => state.settings.workingDirectory;
const query = (fields: Record<string, string>) => new URLSearchParams({ base: base(), ...fields });

export const readSource = (path: string, signal: AbortSignal) => request<Wire.VaultSubsetSource>("GET", `/api/vault/subset/source?${query({ path })}`, undefined, signal);
export const readTarget = (from: CopyTarget, path: string, signal?: AbortSignal) => request<Wire.VaultSubsetTarget>("GET", `/api/vault/subset/target?${query({ ...from, path })}`, undefined, signal);
export const copySubset = (body: CopyTarget & { version: string; indices: number[]; path: string; conflict: string }) => request<Wire.VaultSubsetCopied>("POST", "/api/vault/subset/copy", { base: base(), ...body });
