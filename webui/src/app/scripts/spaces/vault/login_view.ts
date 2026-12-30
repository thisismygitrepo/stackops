import { HttpError, api, state } from "../../../../scripts/state";
import type { ListedLogin } from "./logins_read";
import { type SearchContext, marked } from "./search_words";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, icon, shellQuote } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { markStale } from "../../data";
import { editButton } from "../../space_kit";
import { avatar, button, copyChip, keyValue, pathChip, pill } from "../../widgets";
import { rotationWords } from "./file_words";
import { valueRow } from "./login_values";
import { meter } from "./tools_kit";
import { kindOf, placeLabel, valueText } from "./words";

interface LoginActions {
  back(): void;
  edit(login: ListedLogin): void;
  remove(login: ListedLogin): void;
  load(bundle: Wire.VaultSearchBundle): void;
  replace(bundle: Wire.VaultSearchBundle): void;
}

const PRESSING: Partial<Record<Wire.VaultRotationState, string>> = { due: "bad", soon: "warn" };

// Text with the search's words marked in it, as it is and inside a chip that copies it.
const markedText = (text: string, terms: string[]) => h("span", {}, marked(text, terms));
function markedChip(text: string, terms: string[]) {
  const chip = copyChip(text);
  chip.firstElementChild?.replaceChildren(...marked(text, terms));
  return chip;
}
// The details the person added under names of their own.
const details = (metadata: Wire.SecretStringMap | undefined, terms: string[]) => Object.entries(metadata ?? {}).map(([label, value]) => [label, typeof value === "string" ? markedText(value, terms) : value] as const);
// A tag, standing out when the search was narrowed to it.
const tagPill = (tag: string, { terms, query }: SearchContext) => h("span", { class: `pill${[...query.tags, ...query.login_tags, ...query.secret_tags].includes(tag) ? " accent" : ""}` }, marked(tag, terms));

// Where the secret stands against its own replacement interval, with the way to replace one that is due.
function rotationLine(bundle: Wire.VaultSearchBundle, replace: LoginActions["replace"]) {
  if (!bundle.rotation) return null;
  const words = rotationWords(bundle.rotation);
  return h(
    "div",
    { class: "vault-rotation" },
    meter(words.share, words.tone),
    pill(words.text, words.tone),
    h("span", { class: "dim", text: [words.detail, bundle.rotation.owner && `replaced by ${bundle.rotation.owner}`].filter(Boolean).join(" · ") }),
    PRESSING[bundle.rotation.state] && button({ label: "Replace it", glyph: "refresh", small: true, title: "Opens the tool that takes the new values and records today's date", onclick: () => replace(bundle) }),
  );
}

// One secret of the login: its labels, its values, where it stands on being replaced, and the ways to load it. `found` says a search picked
// it out among the login's secrets; `whole` reads the login with its values as they are.
function secretBlock(login: ListedLogin, secret: Wire.VaultListedSecret, position: number, { reveal, whole, search, found, actions }: {
  reveal: Wire.VaultReveal; whole(): Promise<Wire.Login>; search: SearchContext; found: boolean; actions: LoginActions;
}) {
  const { terms, query } = search;
  const bundle = login.bundles[position];
  // With everything shown the page already holds each value, so nothing is fetched to show or copy one.
  const reader = (row: Wire.VaultValueView) => (reveal === "full" ? () => Promise.resolve(row.text!) : () => whole().then((clear) => valueText(clear.secrets[position].keyValues[row.key])));
  const command = ["devops", "vault", "load", "--source", kindOf(login.source), "--name", login.name, "--secret-name", secret.name].map(shellQuote).join(" ");
  return h(
    "section",
    { class: `vault-secret${found ? " found" : ""}` },
    h(
      "header",
      {},
      h("h3", {}, marked(secret.name, terms)),
      secret.tags.map((tag) => tagPill(tag, search)),
      secret.scopes.map((scope) => h("span", { class: `fact${query.scopes.includes(scope) ? " vault-asked" : ""}`, title: "A scope this secret is meant for" }, marked(scope, terms))),
      h("span", { class: "spacer" }),
      found && pill("Matches the search", "accent"),
    ),
    secret.description && h("p", { class: "vault-note" }, marked(secret.description, terms)),
    secret.values.length > 0
      ? h("ul", { class: "vault-values" }, secret.values.map((row) => valueRow(row, reader(row), { covered: reveal !== "full", terms, asked: query.keys.includes(row.key) })))
      : h("p", { class: "vault-note", text: "This secret holds no values yet." }),
    bundle.rotation && rotationLine(bundle, actions.replace),
    keyValue(details(secret.metadata, terms)),
    h(
      "footer",
      { class: "vault-use" },
      button({ label: "Load into a terminal", glyph: "terminal", small: true, title: "Opens the tool that makes this secret's values available to a terminal or a program", onclick: () => actions.load(bundle) }),
      h("span", { title: "Defines these values as environment variables in the terminal the command is run in", text: "or run" }),
      copyChip(command),
    ),
  );
}

// The login picked in the list, in full: what it is, and each of its secrets with their values. `actions` are the page's: edit, remove and
// back for the login, load and replace for one secret.
export function createLoginView({ activity, actions }: { activity: AppContext["activity"]; actions: LoginActions }) {
  const head = h("header", { class: "prompt-head" });
  const scroll = h("div", { class: "prompt-scroll vault-scroll", tabindex: "0" });
  const element = h("article", { class: "prompt-reader" }, head, scroll);
  let stamp = "";

  // Showing the same login again changes nothing, so a refresh in the background neither hides a value that was opened nor moves the page.
  // `search` is what is being looked for (`query`) and its words (`terms`), marked wherever they are found. `hits` are the ids of the
  // login's secrets a search picked out, or null while nothing is asked for.
  function show(login: ListedLogin, { reveal, search, hits }: { reveal: Wire.VaultReveal; search: SearchContext; hits: string[] | null }) {
    const fresh = JSON.stringify([login, reveal, search, hits]);
    if (fresh === stamp) return;
    stamp = fresh;
    const { terms } = search;
    let clear: Promise<Wire.Login> | null = null;
    // The login with its values as they are, asked for once and shared by every row. A file that has changed since the list was read is
    // answered with a refusal, and the list is read again.
    const whole = () => {
      if (!clear) {
        const pending = api.vaultLogin(state.settings.workingDirectory, login).then((answer) => answer.login);
        clear = pending;
        pending.catch((error: unknown) => {
          if (clear === pending) clear = null;
          if (error instanceof HttpError && (error.status === 409 || error.status === 404)) markStale();
        });
      }
      return clear;
    };
    const remove = button({ label: "Delete", glyph: "trash", title: "Remove this login and its secrets from the vault. You are asked first.", onclick: () => actions.remove(login) });
    remove.classList.add("caution");
    head.replaceChildren(
      h("button", { class: "icon-btn prompt-back", type: "button", title: "Back to all logins", "aria-label": "Back to all logins", onclick: actions.back }, icon("back", 16)),
      avatar(login.name, 46),
      h("div", { class: "prompt-title" }, h("span", { class: "overline", text: [placeLabel(login.source), login.accountName].filter(Boolean).join(" · ") }), h("h2", {}, marked(login.name, terms))),
      h("div", { class: "prompt-actions" }, button({ label: "Edit", glyph: "pencil", title: "Change this login, its secrets or their values", onclick: () => actions.edit(login) }), remove),
    );
    const address = login.url && (/^https?:\/\//i.test(login.url) ? h("a", { class: "link", href: login.url, target: "_blank", rel: "noreferrer" }, marked(login.url, terms)) : markedChip(login.url, terms));
    // Only some of the secrets matching is worth saying; a search that picked out all of them, or asked for nothing, marks none.
    const some = hits !== null && hits.length < login.secrets.length;
    scroll.replaceChildren(
      ...[
        login.description && h("p", { class: "vault-blurb" }, marked(login.description, terms)),
        keyValue([
          ["Account", login.accountName && markedText(login.accountName, terms)], ["Username", login.username && markedChip(login.username, terms)], ["Email", login.email && markedChip(login.email, terms)],
          ["Address", address], ["Tags", (login.tags ?? []).length > 0 && h("span", { class: "app-detail-pills" }, login.tags?.map((tag) => tagPill(tag, search)))],
          ...details(login.metadata, terms),
        ]),
        ...login.secrets.map((secret, position) => secretBlock(login, secret, position, { reveal, whole, search, found: some && hits.includes(login.bundles[position].id), actions })),
        h("footer", { class: "prompt-origin" }, h("span", { text: "Kept in" }), pathChip(login.path), agentButton(activity, filePlace({ title: "the vault file", kind: "secrets", path: login.path }), { small: true }), editButton(activity, { title: "the vault file", kind: "secrets", path: login.path }, { label: "Open the file", small: true })),
      ].filter((node) => node !== undefined),
    );
    scroll.scrollTop = 0;
  }

  return { element, scroll, show };
}
