import { api, state } from "/assets/scripts/state.js";
import { readBundles } from "./search_api.js";

// The vault as the list of logins holds it: the vault files (`sources` as the list reads them, `files` by name as the search does), every
// secret's labels (`bundles`), and the logins in the files' order, each with the labels of its own secrets in `bundles`.
export const emptyVault = () => ({ sources: [], files: new Map(), bundles: [], logins: [] });

// The logins, with as much of each value as `reveal` asks for, and the labels are two readings a moment apart. A file that changed in
// between is read once more.
export async function readVault(reveal, again = true) {
  const [view, labels] = await Promise.all([api.vault(state.settings.workingDirectory, reveal), readBundles()]);
  const versions = new Map(labels.files.map((file) => [file.name, file.version]));
  if (!view.sources.every((source) => versions.get(source.name) === source.version)) {
    if (again) return readVault(reveal, false);
    throw new Error("The vault files kept changing while they were read.");
  }
  const byId = new Map(labels.bundles.map((bundle) => [bundle.id, bundle]));
  // A secret is the same one in both readings by its file, its login's place in the file and its own place in the login.
  const labelsOf = (source, login) => login.secrets.map((_, position) => byId.get(`${source.name}\n${login.index}\n${position}`));
  return {
    sources: view.sources, files: new Map(labels.files.map((file) => [file.name, file])), bundles: labels.bundles,
    logins: view.sources.flatMap((source) => source.logins.map((login) => ({ ...login, source: source.name, path: source.path, version: source.version, bundles: labelsOf(source, login) }))),
  };
}
