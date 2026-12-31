import type * as Wire from "../../../../api/contracts";
import { api, state } from "../../../../scripts/state";
import { readBundles } from "./search_api";

export type ListedLogin = Wire.VaultListedLogin & {
  source: string;
  path: string;
  version: string;
  bundles: Wire.VaultSearchBundle[];
};
export type LoginHit = { login: ListedLogin; hits: Wire.VaultSearchBundle[] };
export type VaultData = {
  sources: Wire.VaultSourceView[];
  files: Map<string, Wire.VaultSearchFile>;
  bundles: Wire.VaultSearchBundle[];
  logins: ListedLogin[];
};

// The vault as the list of logins holds it: the vault files (`sources` as the list reads them, `files` by name as the search does), every
// secret's labels (`bundles`), and the logins in the files' order, each with the labels of its own secrets in `bundles`.
export const emptyVault = (): VaultData => ({ sources: [], files: new Map(), bundles: [], logins: [] });

// The same vault with every value covered: what is drawn between asking for less to be shown and the answer.
export const covered = (vault: VaultData): VaultData => ({
  ...vault,
  logins: vault.logins.map(login => ({
    ...login,
    secrets: login.secrets.map(secret => ({ ...secret, values: secret.values.map(value => ({ ...value, text: null })) })),
  })),
});

// The logins, with as much of each value as `reveal` asks for, and the labels are two readings a moment apart. A file that changed in
// between is read once more.
export async function readVault(reveal: Wire.VaultReveal, signal: AbortSignal, again: boolean): Promise<VaultData> {
  const [view, labels] = await Promise.all([api.vault(state.settings.workingDirectory, reveal, signal), readBundles(signal)]);
  const files = new Map(labels.files.map(file => [file.name, file]));
  if (!view.sources.every(source => files.get(source.name)?.version === source.version)) {
    if (again) return readVault(reveal, signal, false);
    throw new Error("The vault files kept changing while they were read.");
  }
  const byId = new Map(labels.bundles.map(bundle => [bundle.id, bundle]));
  // A secret is the same one in both readings by its file, its login's place in the file and its own place in the login.
  const labelsOf = (source: Wire.VaultSourceView, login: Wire.VaultListedLogin) =>
    login.secrets.map((_, position) => byId.get(`${source.name}\n${login.index}\n${position}`)!);
  return {
    sources: view.sources,
    files,
    bundles: labels.bundles,
    logins: view.sources.flatMap(source =>
      source.logins.map(login => ({ ...login, source: source.name, path: source.path, version: source.version, bundles: labelsOf(source, login) })),
    ),
  };
}
