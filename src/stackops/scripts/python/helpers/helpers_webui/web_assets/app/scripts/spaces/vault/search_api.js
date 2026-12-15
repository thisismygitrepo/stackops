import { request, state } from "/assets/scripts/state.js";
import { termsOf } from "./search_words.js";

// What the list of logins asks the server for its search (vault_search_routes.py), for the folder the page works in.
const base = () => state.settings.workingDirectory;

// Every secret of every vault file, as labels: `{ files, bundles }`.
export const readBundles = () => request("GET", `/api/vault/search/bundles?${new URLSearchParams({ base: base() })}`);

// The ids of the bundles the command's own matching selects, in every file: the page narrows them to one place itself, so it can say how
// many there are in each. Sent in the request's body, so that what was typed is in no address.
export const readMatches = (query, signal) =>
  request(
    "POST", "/api/vault/search/matches",
    {
      base: base(), terms: termsOf(query.text), login_name: query.login_name || null, secret_name: query.secret_name || null,
      tags: query.tags, login_tags: query.login_tags, secret_tags: query.secret_tags, scopes: query.scopes, keys: query.keys,
    },
    signal,
  );

// One value, as text, because the person asked to see or copy it. `version` is the version of the bundle's file the page was shown.
export const readValue = (bundle, key, version) =>
  request("POST", "/api/vault/search/value", { base: base(), source: bundle.source, version, index: bundle.index, secret: bundle.secret, key }).then((answer) => answer.text);
