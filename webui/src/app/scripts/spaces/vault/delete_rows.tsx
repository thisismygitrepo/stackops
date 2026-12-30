import { Children } from "react";
import { Check } from "./pair_rows";
import type { Ticks } from "./delete_ticks";
import type { FilterLogin } from "./delete_tree";
import { icon } from "../../../../scripts/dom";
import { avatar, pill } from "../../widgets";
import { plural } from "../../words";
import { rotationPill } from "./delete_words";

type TreeSecret = FilterLogin["secrets"][number];
interface RowContext {
  ticks: Ticks;
  words: string[];
  shown: boolean;
  change(update: (ticks: Ticks) => void): void;
  onFold(): void;
}

const LABELS_SHOWN = 2;

// A name with the first search word found in it marked.
function marked(text: string, words: string[]) {
  const lower = text.toLowerCase();
  const word = words.find(candidate => lower.includes(candidate));
  if (!word) return [text];
  const start = lower.indexOf(word);
  return [text.slice(0, start), <mark key={start}>{text.slice(start, start + word.length)}</mark>, text.slice(start + word.length)];
}

// What a secret says about itself beside its name: its labels, how stale it is, and whether a tool of StackOps' own reads it.
function hintsOf(secret: TreeSecret) {
  const rotation = rotationPill(secret.rotation);
  return [
    ...secret.tags.slice(0, LABELS_SHOWN).map(tag => pill(tag)),
    ...secret.scopes.slice(0, LABELS_SHOWN).map((scope, index) => (
      <span key={index} className="fact" title="A scope this secret is meant for">
        {scope}
      </span>
    )),
    rotation && (
      <span className={`pill ${rotation.tone}`} title={rotation.title}>
        {rotation.tone === "bad" && icon("clock", 12)}
        <span>{rotation.text}</span>
      </span>
    ),
    secret.used_by && (
      <span className="pill accent" title={`${secret.used_by} reads this secret from your vault`}>
        {icon("plug", 12)}
        <span>{`Used by ${secret.used_by}`}</span>
      </span>
    ),
  ];
}

// What a login that opens says of its secrets while it is closed: that one is overdue, and that a tool reads one.
function closedHints(login: FilterLogin) {
  const reader = login.secrets.find(secret => secret.used_by)?.used_by;
  return [
    login.secrets.some(secret => secret.rotation?.state === "due") && (
      <span className="pill bad" title="A secret in this login is overdue for replacement">
        {icon("clock", 12)}
        <span>Overdue</span>
      </span>
    ),
    reader && (
      <span className="pill accent" title={`${reader} reads a secret of this login from your vault`}>
        {icon("plug", 12)}
        <span>{`Used by ${reader}`}</span>
      </span>
    ),
  ];
}

function valueRow(secret: TreeSecret, key: string, { ticks, words, change }: RowContext) {
  const checked = ticks.hasValue(secret, key);
  return (
    <label key={key} className="vault-delete-row value" data-ticked={checked ? "all" : "none"}>
      <Check
        className="vault-delete-check"
        aria-label={`Tick the value ${key}`}
        checked={checked}
        onChange={event => change(next => next.setValue(secret, key, event.target.checked))}
      />
      <code className="vault-delete-key">{marked(key, words)}</code>
    </label>
  );
}

function secretBlock(secret: TreeSecret, context: RowContext) {
  const { ticks, words, change } = context;
  const state = ticks.stateOfSecret(secret);
  const box = (
    <Check
      className="vault-delete-check"
      aria-label={`Tick the secret ${secret.name}`}
      checked={state === "all"}
      partial={state === "some"}
      onChange={event => change(next => next.setSecret(secret, event.target.checked))}
    />
  );
  const carried = (
    <span
      className="pill warn"
      hidden={!ticks.carriedSecret(secret)}
      title="Every value of this secret is ticked, so nothing is left in it and the secret is removed too"
    >
      {icon("alert", 12)}
      <span>The secret goes too</span>
    </span>
  );
  const row = (
    <div className="vault-delete-row secret" data-ticked={state}>
      <label className="vault-delete-pick">
        {box}
        <span className="vault-delete-text">
          <strong>
            {marked(secret.name, words)}
            {secret.values.length === 1 && (
              <>
                <span className="dim">{" › "}</span>
                <code className="vault-delete-key">{marked(secret.values[0], words)}</code>
              </>
            )}
            {secret.values.length === 0 && <span className="dim">{" · holds no value"}</span>}
          </strong>
          {secret.description && <span>{marked(secret.description, words)}</span>}
        </span>
      </label>
      <span className="vault-delete-meta">
        {Children.toArray(hintsOf(secret))}
        {carried}
        {secret.values.length > 1 && <span className="dim">{plural(secret.values.length, "value")}</span>}
      </span>
    </div>
  );
  return (
    <div key={secret.id} className="vault-delete-secret">
      {row}
      {secret.values.length > 1 && <div className="vault-delete-values">{secret.values.map(key => valueRow(secret, key, context))}</div>}
    </div>
  );
}

export function loginRow(login: FilterLogin, context: RowContext) {
  const { ticks, words, shown, change, onFold } = context;
  const [only] = login.secrets;
  const values = login.secrets.reduce((total, secret) => total + secret.values.length, 0);
  const state = ticks.stateOfLogin(login);
  const box = (
    <Check
      className="vault-delete-check"
      aria-label={`Tick the login ${login.name}`}
      checked={state === "all"}
      partial={state === "some"}
      onChange={event => change(next => next.setLogin(login, event.target.checked))}
    />
  );
  const id = `vault-delete-${login.source}-${login.index}`;
  const inside = !login.plain && shown && (
    <div className="vault-delete-inside" id={id}>
      {login.secrets.map(secret => secretBlock(secret, context))}
    </div>
  );
  const fold = !login.plain && (
    <button
      className="vault-delete-fold"
      type="button"
      aria-controls={id}
      aria-expanded={shown}
      title={shown ? `Close ${login.name}` : `Show the secrets and value names of ${login.name}`}
      onClick={onFold}
    >
      <span>{`${plural(login.secrets.length, "secret")} · ${plural(values, "value")}`}</span>
      {icon("down", 15)}
    </button>
  );
  const carried = !login.plain && (
    <span
      className="pill warn"
      hidden={!ticks.carried(login)}
      title="Everything in this login is ticked, so nothing is left of it and the login is removed too"
    >
      {icon("alert", 12)}
      <span>The login goes too</span>
    </span>
  );
  const blurb = login.plain ? (
    <span>
      {marked(only.name, words)}
      {only.values.length === 1 ? (
        <>
          {" "}
          › <code className="vault-delete-key">{marked(only.values[0], words)}</code>
        </>
      ) : (
        " · holds no value"
      )}
    </span>
  ) : (
    <span>{marked(login.description || login.secrets.map(secret => secret.name).join(", "), words)}</span>
  );
  return (
    <div key={login.id} className="vault-delete-login" data-ticked={state}>
      <div className="vault-delete-row login">
        <label className="vault-delete-pick" title={login.plain ? login.description : ""}>
          {box}
          {avatar(login.name, 34)}
          <span className="vault-delete-text">
            <strong title={login.account ? `${login.name} · ${login.account}` : login.name}>
              {marked(login.name, words)}
              {login.account && (
                <span className="dim">
                  {" · "}
                  {marked(login.account, words)}
                </span>
              )}
            </strong>
            {blurb}
          </span>
        </label>
        <span className="vault-delete-meta">
          {login.tags.slice(0, LABELS_SHOWN).map(tag => (
            <span key={tag} className="pill">
              {tag}
            </span>
          ))}
          {Children.toArray(login.plain ? hintsOf(only) : closedHints(login))}
          {carried}
        </span>
        {fold}
      </div>
      {inside}
    </div>
  );
}
