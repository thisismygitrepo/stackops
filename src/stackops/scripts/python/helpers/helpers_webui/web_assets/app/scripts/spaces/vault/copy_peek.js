import { h } from "/assets/scripts/dom.js";
import { highlight, pill } from "../../widgets.js";
import { rotationNote } from "./words.js";

const FACTS = [["User name", "username"], ["Email", "email"], ["Web address", "url"]];

function secretOf(secret, term) {
  const note = rotationNote(secret.rotation);
  return h(
    "div",
    { class: "vault-copy-secret" },
    h("header", {}, h("strong", {}, highlight(secret.name, term)), secret.tags.map((tag) => pill(tag)), secret.scopes.map((scope) => h("span", { class: "vault-copy-scope", title: "A scope this secret is meant for", text: scope })), note && pill(note.text, note.tone)),
    secret.description && h("p", { text: secret.description }),
    secret.values.length > 0
      ? h("ul", { class: "vault-copy-keys", "aria-label": `The values of ${secret.name}, by name` }, secret.values.map((row) => h("li", {}, h("code", {}, highlight(row.key, term)), row.json && h("em", { text: "JSON" }))))
      : h("p", { class: "dim", text: "This secret holds no values." }),
  );
}

// What a login holds, to look at before ticking it: its own details, then each secret with the names of its values. Names only: the page
// holds no value, so none can be shown here. `term` is the search word, marked where it is found, and `named` asks for the login's name in
// full, for a row that had to cut it short.
export function peekOf(login, term, named) {
  const facts = [...FACTS.map(([label, field]) => [label, login[field]]), ...Object.entries(login.metadata ?? {})].filter(([, text]) => text);
  return h(
    "div",
    { class: "vault-copy-peek" },
    named && h("p", { class: "vault-copy-peek-name", text: login.accountName ? `${login.name} · ${login.accountName}` : login.name }),
    login.description && h("p", { class: "vault-copy-peek-note", text: login.description }),
    facts.length > 0 && h("dl", { class: "vault-copy-peek-facts" }, facts.flatMap(([label, text]) => [h("dt", { text: label }), h("dd", {}, highlight(text, term))])),
    (login.tags ?? []).length > 0 && h("div", { class: "vault-copy-peek-tags" }, login.tags.map((tag) => pill(tag))),
    login.secrets.map((secret) => secretOf(secret, term)),
    h("p", { class: "vault-copy-peek-foot", text: "A login is copied whole, with every value named here as it is now." }),
  );
}

// Why a login is in the search's results when the word is in none of the things its row shows: the first hidden label that holds it.
export function matchOf(login, term) {
  const has = (text) => typeof text === "string" && text.toLowerCase().includes(term);
  if (!term || [login.name, login.accountName, login.description].some(has)) return null;
  for (const secret of login.secrets) {
    const row = secret.values.find((candidate) => has(candidate.key));
    if (row) return ["Value", row.key];
    if (has(secret.name)) return ["Secret", secret.name];
  }
  const tag = (login.tags ?? []).find(has) ?? login.secrets.flatMap((secret) => secret.tags).find(has);
  if (tag) return ["Tag", tag];
  const scope = login.secrets.flatMap((secret) => secret.scopes).find(has);
  if (scope) return ["Scope", scope];
  return FACTS.map(([label, field]) => [label, login[field]]).find(([, text]) => has(text)) ?? null;
}
