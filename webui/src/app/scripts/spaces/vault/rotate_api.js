import { request, state } from "../../../../scripts/state";

// Replace a secret's own calls to the server (vault_rotate_routes.py). A secret is named by its file, its place in that file and the version
// of the file the view was shown. Only labels go into an address: a new value travels in the body of the save, and nowhere else.
const base = () => state.settings.workingDirectory;

// `wanted` is what the caller asked for, by the names the server takes (rotate_words.js makes it from a preset).
export function readSecrets(wanted) {
  const query = new URLSearchParams({ base: base() });
  for (const [name, values] of Object.entries(wanted)) for (const value of values) query.append(name, value);
  return request("GET", `/api/vault/rotate/secrets?${query}`);
}
export const readValue = (secret, version, key) => request("GET", `/api/vault/rotate/value?${new URLSearchParams({ base: base(), source: secret.source, version, index: secret.index, secret_index: secret.secret_index, key })}`);
export const saveRotation = (body) => request("POST", "/api/vault/rotate/save", { base: base(), ...body });
