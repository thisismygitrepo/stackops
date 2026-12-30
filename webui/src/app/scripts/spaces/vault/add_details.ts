import type { AddWho } from "./add_login";
import { type DomChild, h } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { field, textBox } from "../../widgets";
import { detailRow, rowList } from "./pair_rows";
import { detailProblem, folded } from "./secret_form";
import { listOf } from "./words";

const KNOWN_LIMIT = 8;
const LOGIN_FIELDS = ["accountName", "username", "email", "url", "description"] as const;

// The labels the vault already uses most, to press instead of typing them again.
function mostUsed(labels: string[]) {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].sort((one, other) => other[1] - one[1] || one[0].localeCompare(other[0])).slice(0, KNOWN_LIMIT).map(([label]) => label);
}

// A box for labels separated by commas, with the known ones under it as chips that put themselves in or take themselves out.
function labelField(label: string, known: string[], placeholder: string) {
  const box = textBox("", { placeholder });
  const chips = known.map((name) =>
    h("button", {
      class: "chip-button", type: "button", text: name, "aria-pressed": "false",
      onclick: () => {
        const have = listOf(box.value);
        box.value = (have.includes(name) ? have.filter((other) => other !== name) : [...have, name]).join(", ");
        box.dispatchEvent(new Event("input", { bubbles: true }));
      },
    }),
  );
  const sync = () => chips.forEach((chip) => chip.setAttribute("aria-pressed", String(listOf(box.value).includes(chip.textContent))));
  box.addEventListener("input", sync);
  return { element: h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: label })), box, chips.length > 0 && h("div", { class: "vault-add-labels" }, chips)), box, sync, read: () => listOf(box.value) };
}

// Everything a secret and its login can carry beyond a name and values, folded away until it is wanted: the labels the vault's search and
// its other tools go by. The secret's name is here too, since a starting point gives it one. The login's own details are only asked for a
// login this save writes: one it adds a secret to keeps its own.
export function createDetails({ sources, onChange }: { sources: Wire.VaultAddPlace[]; onChange(): void }) {
  const secrets = sources.flatMap((source) => source.logins.flatMap((login) => login.secrets));
  const secretName = textBox("", { placeholder: "Such as api-key or credentials" });
  const about = textBox("");
  const owner = textBox("", { placeholder: "A person or a team" });
  const tags = labelField("Tags", mostUsed(secrets.flatMap((secret) => secret.tags)), "Separated by commas");
  const scopes = labelField("Scopes", mostUsed(secrets.flatMap((secret) => secret.scopes)), "Such as production, read-only");
  const extras = rowList({ addLabel: "Add a detail", make: detailRow });

  const boxes = { accountName: textBox("", { placeholder: "Tells two logins for one service apart" }), username: textBox(""), email: textBox(""), url: textBox("", { placeholder: "https://" }), description: textBox("") };
  const loginTags = labelField("Tags", mostUsed(sources.flatMap((source) => source.logins.flatMap((login) => login.tags ?? []))), "Separated by commas");
  const loginExtras = rowList({ addLabel: "Add a detail", make: detailRow });
  const grid = (...fields: DomChild[]) => h("div", { class: "vault-form-grid" }, fields);
  const loginPart = h(
    "div",
    { class: "vault-add-part" },
    h("h3", { text: "The login" }),
    grid(field("Account", boxes.accountName), field("Username", boxes.username)),
    grid(field("Email", boxes.email), field("Web address", boxes.url)),
    grid(loginTags.element, field("What it is for", boxes.description)),
    h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Other details" })), loginExtras.element),
  );
  const kept = h("p", { class: "vault-add-kept", hidden: true });
  const drawer = folded(
    "More details", 0,
    h(
      "div",
      { class: "vault-add-part" },
      h("h3", { text: "This secret" }),
      grid(field("Its name", secretName, "What the secret is called inside its login."), field("What it is for", about)),
      grid(tags.element, scopes.element),
      grid(field("Who replaces it", owner), h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Other details" })), extras.element)),
    ),
    loginPart,
    kept,
  );
  drawer.classList.add("vault-add-more");
  const toggle = drawer.querySelector<HTMLElement>(".more-toggle")!;
  // What is folded away is out of the keyboard's way too: Tab goes past it until it is opened.
  const folds = drawer.querySelector<HTMLElement>(".more-body")!;
  folds.inert = true;
  toggle.addEventListener("click", () => (folds.inert = toggle.getAttribute("aria-expanded") !== "true"));

  // Whether the person named the secret, or wrote something about the login, themselves: what they wrote is not overwritten by a suggestion.
  let named = false;
  let described = false;
  let shownFor = "";
  secretName.addEventListener("input", (event) => (named ||= event.isTrusted));
  loginPart.addEventListener("input", (event) => (described ||= event.isTrusted));
  drawer.addEventListener("input", onChange);

  function fillLogin(login: Partial<Wire.VaultListedLogin>) {
    for (const key of LOGIN_FIELDS) boxes[key].value = login[key] ?? "";
    loginTags.box.value = (login.tags ?? []).join(", ");
    loginTags.sync();
    for (const row of [...loginExtras.rows]) row.element.querySelector("button")!.click();
    for (const pair of Object.entries(login.metadata ?? {})) loginExtras.add(pair);
  }

  return {
    element: drawer,
    account: boxes.accountName,
    // The name a starting point gives the secret, unless the person has named it.
    suggest(name: string) {
      if (!named) secretName.value = name;
    },
    name(value: string) {
      secretName.value = value;
      named = true;
    },
    // Opens the fold on the box that needs attention.
    reveal(box: HTMLElement) {
      if (toggle.getAttribute("aria-expanded") !== "true") toggle.click();
      box.focus();
    },
    holds: (box: HTMLElement) => drawer.contains(box),
    // What the login part shows follows what the save does: a login being replaced starts from the details it has, so they carry over unless
    // they are changed; one that gets a secret added keeps its own, and they are not asked for.
    show({ how, match }: AddWho, placeName: string) {
      const key = how === "replace" ? `${placeName}\n${match.index}` : "";
      if (key !== shownFor && !described) fillLogin(how === "replace" ? match : {});
      shownFor = key;
      loginPart.hidden = how === "join";
      kept.hidden = how !== "join";
      kept.textContent = how === "join" ? `${match.name} keeps its own account, tags and other details. They are changed on the Vault page.` : "";
    },
    // The secret's and the login's labels as the vault keeps them, and the first thing wrong as [what to say, the box to go to].
    read({ how, match, name }: AddWho) {
      const called = secretName.value.trim();
      const problem: [string, HTMLInputElement] | null =
        called === "" ? ["Give the secret a name.", secretName]
        : how === "join" && match.secrets.some((secret) => secret.name === called) ? [`${name} already has a secret called ${called}. Give this one another name.`, secretName]
        : (detailProblem(extras) ?? (how === "join" ? null : detailProblem(loginExtras)));
      const secret = {
        name: called, tags: tags.read(), scopes: scopes.read(),
        ...(about.value.trim() && { description: about.value.trim() }),
        ...(extras.rows.length > 0 && { metadata: Object.fromEntries(extras.rows.map((row) => row.read())) }),
      };
      const login = {
        ...Object.fromEntries(LOGIN_FIELDS.map((key) => [key, boxes[key].value.trim()] as const).filter(([, value]) => value)),
        ...(loginTags.read().length > 0 && { tags: loginTags.read() }),
        ...(loginExtras.rows.length > 0 && { metadata: Object.fromEntries(loginExtras.rows.map((row) => row.read())) }),
      };
      return { secret, owner: owner.value.trim(), login: how === "join" ? {} : login, problem };
    },
  };
}
