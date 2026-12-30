import type { RotateWanted } from "./rotate_words";
import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// Replace a secret's own calls to the server (vault_rotate_routes.py). A secret is named by its file, its place in that file and the version
// of the file the view was shown. Only labels go into an address: a new value travels in the body of the save, and nowhere else.
const base = () => state.settings.workingDirectory;

// `wanted` is what the caller asked for, by the names the server takes (rotate_words.ts makes it from a preset).
export function readSecrets(wanted: Partial<RotateWanted>, signal: AbortSignal) {
  const query = new URLSearchParams({ base: base() });
  for (const [name, values] of Object.entries(wanted)) for (const value of values) query.append(name, value);
  return request<Wire.VaultRotateView>("GET", `/api/vault/rotate/secrets?${query}`, undefined, signal);
}
export const readValue = (secret: Wire.VaultRotateSecret, version: string, key: string, signal: AbortSignal) =>
  request<Wire.VaultRotatePresent>(
    "GET",
    `/api/vault/rotate/value?${new URLSearchParams({ base: base(), source: secret.source, version, index: String(secret.index), secret_index: String(secret.secret_index), key })}`,
    undefined,
    signal,
  );
export const saveRotation = (
  body: Pick<Wire.VaultRotateSecret, "source" | "index" | "secret_index"> & {
    version: string;
    date: string;
    every?: number | null;
    values: Wire.SecretValueMap;
    dry_run: boolean;
  },
) => request<Wire.VaultRotated>("POST", "/api/vault/rotate/save", { base: base(), ...body });
