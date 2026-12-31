import type { ListedLogin } from "./logins_read";
import { type SearchContext, marked } from "./search_words";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon, shellQuote } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { editButton } from "../../space_kit";
import { avatar, button, keyValue, pathChip, pill } from "../../widgets";
import { rotationWords } from "./file_words";
import { placeTag } from "./login_list";
import { CopyButton, ValueRow } from "./login_values";
import { meter } from "./tools_kit";
import { kindOf } from "./words";

interface LoginActions {
  read(bundle: Wire.VaultSearchBundle, key: string, signal: AbortSignal): Promise<string>;
  back(): void;
  edit(login: ListedLogin): void;
  remove(login: ListedLogin): void;
  load(bundle: Wire.VaultSearchBundle): void;
  replace(bundle: Wire.VaultSearchBundle): void;
}

const PRESSING: Partial<Record<Wire.VaultRotationState, string>> = { due: "bad", soon: "warn" };

// Text with the search's words marked in it, as it is and inside a chip that copies it.
const markedText = (text: string, terms: string[]) => <span>{marked(text, terms)}</span>;
function markedChip(text: string, terms: string[]) {
  return <CopyButton name={text}>{marked(text, terms)}</CopyButton>;
}
// The details the person added under names of their own.
const details = (metadata: Wire.SecretStringMap | undefined, terms: string[]) =>
  Object.entries(metadata ?? {}).map(([label, value]) => [label, typeof value === "string" ? markedText(value, terms) : value] as const);
// A tag, standing out when the search was narrowed to it.
const tagPill = (tag: string, { terms, query }: SearchContext) => (
  <span key={tag} className={`pill${[...query.tags, ...query.login_tags, ...query.secret_tags].includes(tag) ? " accent" : ""}`}>
    {marked(tag, terms)}
  </span>
);

// Where the secret stands against its own replacement interval, with the way to replace one that is due.
function rotationLine(bundle: Wire.VaultSearchBundle, replace: LoginActions["replace"]) {
  if (!bundle.rotation) return null;
  const words = rotationWords(bundle.rotation);
  return (
    <div className="vault-rotation">
      {meter(words.share, words.tone)}
      {pill(words.text, words.tone)}
      <span className="dim">{[words.detail, bundle.rotation.owner && `replaced by ${bundle.rotation.owner}`].filter(Boolean).join(" · ")}</span>
      {PRESSING[bundle.rotation.state] &&
        button({
          label: "Replace it",
          glyph: "refresh",
          small: true,
          title: "Opens the tool that takes the new values and records today's date",
          onclick: () => replace(bundle),
        })}
    </div>
  );
}

// One secret of the login: its labels, its values, where it stands on being replaced, and the ways to load it. `found` says a search picked
// it out among the login's secrets.
function secretBlock(
  login: ListedLogin,
  secret: Wire.VaultListedSecret,
  position: number,
  {
    reveal,
    search,
    found,
    actions,
  }: {
    reveal: Wire.VaultReveal;
    search: SearchContext;
    found: boolean;
    actions: LoginActions;
  },
) {
  const { terms, query } = search;
  const bundle = login.bundles[position];
  // With everything shown the page already holds each value, so nothing is fetched to show or copy one.
  const reader = (row: Wire.VaultValueView) => (signal: AbortSignal) =>
    reveal === "full" ? Promise.resolve(row.text!) : actions.read(bundle, row.key, signal);
  const command = ["devops", "vault", "load", "--source", kindOf(login.source), "--name", login.name, "--secret-name", secret.name]
    .map(shellQuote)
    .join(" ");
  return (
    <section key={bundle.id} className={`vault-secret${found ? " found" : ""}`}>
      <header>
        <h3>{marked(secret.name, terms)}</h3>
        {secret.tags.map(tag => tagPill(tag, search))}
        {secret.scopes.map((scope, index) => (
          <span key={index} className={`fact${query.scopes.includes(scope) ? " vault-asked" : ""}`} title="A scope this secret is meant for">
            {marked(scope, terms)}
          </span>
        ))}
        <span className="spacer" />
        {found && pill("Matches the search", "accent")}
      </header>
      {secret.description && <p className="vault-note">{marked(secret.description, terms)}</p>}
      {secret.values.length > 0 ? (
        <ul className="vault-values">
          {secret.values.map(row => (
            <ValueRow
              key={`${reveal} ${row.key}`}
              row={row}
              read={reader(row)}
              covered={reveal !== "full"}
              terms={terms}
              asked={query.keys.includes(row.key)}
            />
          ))}
        </ul>
      ) : (
        <p className="vault-note">This secret holds no values yet.</p>
      )}
      {bundle.rotation && rotationLine(bundle, actions.replace)}
      {keyValue(details(secret.metadata, terms))}
      <footer className="vault-use">
        {button({
          label: "Load into a terminal",
          glyph: "terminal",
          small: true,
          title: "Opens the tool that makes this secret's values available to a terminal or a program",
          onclick: () => actions.load(bundle),
        })}
        <CopyButton name={command} label="Copy the command" hint="Copy the command that loads this secret in a terminal of your own" />
      </footer>
    </section>
  );
}

// The login picked in the list, in full: what it is, and each of its secrets with their values. `actions` are the page's: edit, remove and
// back for the login, load and replace for one secret.
export function LoginView({
  activity,
  actions,
  login,
  reveal,
  search,
  hits,
}: {
  activity: AppContext["activity"];
  actions: LoginActions;
  login: ListedLogin;
  reveal: Wire.VaultReveal;
  search: SearchContext;
  hits: string[] | null;
}) {
  const { terms } = search;
  const address =
    login.url &&
    (/^https?:\/\//i.test(login.url) ? (
      <a className="link" href={login.url} target="_blank" rel="noreferrer">
        {marked(login.url, terms)}
      </a>
    ) : (
      markedChip(login.url, terms)
    ));
  const some = hits !== null && hits.length < login.secrets.length;
  const place = { title: "the vault file", kind: "secrets", path: login.path };
  return (
    <article className="prompt-reader">
      <header className="prompt-head">
        <button className="icon-btn prompt-back" type="button" title="Back to all logins" aria-label="Back to all logins" onClick={actions.back}>
          {icon("back", 16)}
        </button>
        {avatar(login.name, 46)}
        <div className="prompt-title">
          <span className="overline">{placeTag(login.source)}</span>
          <h2>
            {marked(login.name, terms)}
            {login.accountName && (
              <span className="dim" title="The account this login is for">
                {" · "}
                {marked(login.accountName, terms)}
              </span>
            )}
          </h2>
        </div>
        <div className="prompt-actions">
          {button({ label: "Edit", glyph: "pencil", title: "Change this login, its secrets or their values", onclick: () => actions.edit(login) })}
          {button({
            label: "Delete",
            glyph: "trash",
            tone: "plain caution",
            title: "Remove this login and its secrets from the vault. You are asked first.",
            onclick: () => actions.remove(login),
          })}
        </div>
      </header>
      <div className="prompt-scroll vault-scroll" tabIndex={0}>
        {login.description && <p className="vault-blurb">{marked(login.description, terms)}</p>}
        {keyValue([
          ["Username", login.username && markedChip(login.username, terms)],
          ["Email", login.email && markedChip(login.email, terms)],
          ["Address", address],
          ["Tags", (login.tags ?? []).length > 0 && <span className="app-detail-pills">{login.tags?.map(tag => tagPill(tag, search))}</span>],
          ...details(login.metadata, terms),
        ])}
        {login.secrets.map((secret, position) =>
          secretBlock(login, secret, position, { reveal, search, found: some && hits.includes(login.bundles[position].id), actions }),
        )}
        <footer className="prompt-origin">
          <span>Kept in</span>
          {pathChip(login.path)}
          {agentButton(activity, filePlace(place), { small: true })}
          {editButton(activity, place, { label: "Open the file", small: true })}
        </footer>
      </div>
    </article>
  );
}
