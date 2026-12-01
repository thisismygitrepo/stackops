import { debounce, h, icon } from "/assets/scripts/dom.js";
import { createCombo } from "../../../combo.js";
import { button, field } from "../../../widgets.js";
import { VAULT_ADD, VAULT_PAGE, checkSignIn } from "./words.js";

const REGISTRIES = { hub: "Docker Hub", entry: "the registry this entry names", environment: "the registry named in this machine's environment" };

// Which entry of the person's vault signs in to the registry: a choice of names, and what the build command's own lookup makes of the
// choice. Only names come from the server (stackops_maintain_signin.py); the token itself is read by the command when it publishes.
export function createSignIn({ tools, onChange }) {
  const choice = { name: "", account: "", secret: "", key: "" };
  let listing = null;
  let check = null;
  let ticket = 0;

  const entries = () => (listing?.entries ?? []).filter((entry, index, all) => all.findIndex((other) => other.name === entry.name && other.account === entry.account) === index);
  const chosen = () => (listing?.entries ?? []).filter((entry) => entry.name === (choice.name || listing.default_name) && (!choice.account || entry.account === choice.account));
  const matching = (options, term) => options.filter((option) => !term || option.value === "" || option.label.toLowerCase().includes(term.toLowerCase()));

  const entryBox = createCombo({
    label: "Vault entry with the sign-in", glyph: "key", emptyText: "No entry of that name",
    suggest: (term) => {
      const usual = entries().sort((left, right) => Number(right.usual) - Number(left.usual) || left.name.localeCompare(right.name));
      const hint = (entry) => [entry.account && `account ${entry.account}`, entry.usual ? "holds a registry token" : "no token under the usual names"].filter(Boolean).join(" · ");
      // Everything is offered when the box shows a picked name, so a second look lists the other entries too.
      const typed = usual.some((entry) => entry.name === term) ? "" : term;
      return matching([{ value: "", label: `Default: ${listing?.default_name ?? "docker"}` }, ...usual.map((entry) => ({ value: entry.name, account: entry.account, label: entry.name, hint: hint(entry) }))], typed);
    },
    onInput: (typed) => pick({ name: typed.trim(), account: "" }, true),
    onPick: (option) => pick({ name: option.value, account: option.account ?? "" }, false),
  });
  const secretBox = createCombo({
    label: "Secret of that entry", readOnly: true, placeholder: "Default: the one that holds a token", emptyText: "The entry has no secrets",
    suggest: () => [{ value: "", label: "Default: the one that holds a token" }, ...chosen().flatMap((entry) => entry.secrets).map((secret) => ({ value: secret.name, label: secret.name, hint: `values: ${secret.keys.join(", ")}` }))],
    onPick: (option) => set({ secret: option.value }),
  });
  const keyBox = createCombo({
    label: "Value that holds the token", readOnly: true, emptyText: "The entry has no values",
    suggest: () => [
      { value: "", label: "Default: the usual names", hint: (listing?.token_keys ?? []).join(", ") },
      ...[...new Set(chosen().flatMap((entry) => entry.secrets).filter((secret) => !choice.secret || secret.name === choice.secret).flatMap((secret) => secret.keys))].map((key) => ({ value: key, label: key })),
    ],
    onPick: (option) => set({ key: option.value }),
  });
  const secretField = field("Which of its secrets", secretBox.element, "Only its name and the names of its values are shown.");
  const keyField = field("Which value holds the token", keyBox.element, "The command looks for the usual names by itself. Pick one when the token is kept under another.");
  const result = h("div", { class: "stackops-maintain-signin-result" });
  const element = h("div", { class: "stackops-maintain-signin" }, field("Sign-in from your vault", entryBox.element, "The entry's username is the registry account. Its token stays in the vault until the command reads it."), secretField, keyField, result);

  const verifySoon = debounce(() => verify(), 350);
  // Another entry is another set of secrets and values, so what was picked for the last one is dropped.
  function pick(next, typing) {
    Object.assign(choice, next, { secret: "", key: "" });
    secretBox.setValue("");
    keyBox.setValue("");
    if (typing) verifySoon();
    else verify();
  }
  function set(next) {
    Object.assign(choice, next);
    verify();
  }

  async function verify() {
    const mine = (ticket += 1);
    const answer = await checkSignIn(choice).catch((error) => ({ standing: "failed", problem: error.message }));
    if (mine !== ticket) return;
    check = answer;
    paint();
    onChange();
  }

  const said = (tone, glyph, text, ...tail) => [h("div", { class: `stackops-maintain-signin-line ${tone}` }, icon(glyph, 16), h("span", { text })), ...tail];
  const addOne = () => button({ label: "Add a sign-in to the vault", glyph: "plus", small: true, onclick: () => tools.open(VAULT_ADD, { preset: { secrets_source: "user", login_name: choice.name || listing.default_name, keys: [listing.token_keys[0]] } }) });
  const openVault = (label) => h("a", { class: "btn small", href: VAULT_PAGE }, h("span", { text: label }));

  function paint() {
    if (!listing || !check) return result.replaceChildren(h("p", { class: "dim", text: "Reading the names in your vault." }));
    const name = check.entry;
    const several = chosen().flatMap((entry) => entry.secrets).length > 1;
    secretField.hidden = !(several || choice.secret || check.standing === "several");
    keyField.hidden = !(check.standing === "no_token" || choice.key);
    entryBox.input.placeholder = `Default: ${listing.default_name}`;
    keyBox.input.placeholder = `Default: ${listing.token_keys[0]} and the like`;
    const lines = {
      ready: () => said("good", "check", `Signs in to ${REGISTRIES[check.registry]} as ${check.account}, with the value ${check.token_key} of "${check.secret}" in the entry "${name}".`),
      no_file: () => said("warn", "alert", "You have no vault file yet, so there is no sign-in to publish with.", addOne()),
      unreadable: () => said("bad", "alert", "Your vault file does not read as one. The Vault page shows what is wrong with it.", openVault("Open the Vault")),
      no_entry: () => said("warn", "alert", `No entry called "${name}" is in your vault. Pick another one above, or add it: the registry account goes in as its username, and the access token as a value named ${listing.token_keys[0]}.`, addOne()),
      no_username: () => said("warn", "alert", `The entry "${name}" has no username, and the images are published under the username. Add it to the entry.`, openVault("Edit it in the Vault")),
      no_token: () => said("warn", "alert", `Nothing in "${name}" is named ${listing.token_keys.join(", ").replace(/, ([^,]*)$/, " or $1")}. Say which of its values holds the token.`),
      several: () => said("warn", "alert", `More than one secret in "${name}" could be the sign-in: ${check.candidates.join(", ")}. Pick one.`),
      failed: () => said("bad", "alert", `The vault could not be asked. ${check.problem}`),
    };
    result.replaceChildren(...lines[check.standing]());
  }

  return {
    element,
    choice: () => ({ ...choice }),
    check: () => check,
    verify,
    // The names in the vault as they are now, then the choice asked again against them.
    adopt(next) {
      listing = next;
      return verify();
    },
    // What whoever opened the build tool named: an entry, and how to tell its secret and its token apart.
    preset({ name, account, secret, key }) {
      Object.assign(choice, { name: name ?? "", account: account ?? "", secret: secret ?? "", key: key ?? "" });
      entryBox.setValue(choice.name);
      secretBox.setValue(choice.secret);
      keyBox.setValue(choice.key);
    },
  };
}
