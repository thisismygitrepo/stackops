import { Children } from "react";
import { Check } from "./pair_rows";
import { type LoadSecret, CUSTOM, placeOf, secretLabel } from "./load_words";
import { placeTag } from "./login_list";
import { avatar, button, highlight } from "../../widgets";
import { plural } from "../../words";
import { rotationNote } from "./words";

const NAMES_SHOWN = 4;

// The names a secret would define, the first few spelled out and the rest counted.
function namesOf(secret: LoadSecret) {
  const names = secret.values.map(value => value.name);
  return names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more` : names.join(", ");
}

// Why the command would refuse a secret, in a line, with the way to put it right where the Vault page can show the login.
function refusal(secret: LoadSecret, onFix: (secret: LoadSecret) => void) {
  const why =
    secret.values.length === 0
      ? "Holds no values, so there is nothing to load."
      : `Can't be loaded: ${new Intl.ListFormat("en", { type: "conjunction" }).format(secret.unfit)} ${secret.unfit.length === 1 ? "is not a name" : "are not names"} a terminal takes.`;
  return (
    <span className="vault-load-refusal">
      <span>{why}</span>
      {secret.source !== CUSTOM &&
        button({ label: "Fix in the Vault", small: true, tone: "ghost", onclick: event => (event.preventDefault(), onFix(secret)) })}
    </span>
  );
}

// A secret that is past its own replacement date says so.
const overdue = (secret: LoadSecret) =>
  rotationNote(secret.rotation ?? {})?.tone === "warn" && (
    <span className="pill warn" title="Past its replacement date">
      Overdue
    </span>
  );
// Which file a secret is in, marked the way the list of logins marks it.
const place = (source: string) => (source === CUSTOM ? <span className="dim">{placeOf(source)}</span> : placeTag(source));
const labels = (secret: LoadSecret, several: boolean) => [
  overdue(secret),
  ...[...new Set([...secret.login_tags, ...secret.tags])].slice(0, 2).map(name => (
    <span key={name} className="pill">
      {name}
    </span>
  )),
  several && place(secret.source),
];

// A tick box wired to one secret. Its row cannot be ticked when the command would refuse the secret.
type Tick = (secrets: LoadSecret[], next: boolean) => void;
function tickBox(secret: LoadSecret, chosen: Set<string>, onTick: Tick) {
  return (
    <Check
      className="vault-load-check"
      data-key={secret.key}
      aria-label={`Load ${secretLabel(secret)}`}
      checked={chosen.has(secret.key)}
      disabled={!secret.loadable}
      onChange={e => onTick([secret], e.target.checked)}
    />
  );
}
const title = (secret: LoadSecret, term: string) => (
  <strong>
    {highlight(secret.login, term)}
    {secret.account && <span className="dim">{` · ${secret.account}`}</span>}
  </strong>
);
const what = (secret: LoadSecret, onFix: (secret: LoadSecret) => void) =>
  secret.loadable ? <code className="vault-load-names">{namesOf(secret)}</code> : refusal(secret, onFix);

// One login of the list. A login with a single secret is a plain row whose tick is that secret. One with several is a head, whose tick takes
// them all, over a row for each.
export function loginGroup(
  group: LoadSecret[],
  { chosen, term, several, onTick, onFix }: { chosen: Set<string>; term: string; several: boolean; onTick: Tick; onFix(secret: LoadSecret): void },
) {
  const [first] = group;
  if (group.length === 1) {
    return (
      <label key={first.key} className={`vault-load-row${first.loadable ? "" : " off"}`}>
        {tickBox(first, chosen, onTick)}
        {avatar(first.login, 34)}
        <span className="vault-load-row-text">
          <span className="vault-load-row-title">
            {title(first, term)}
            <span className="vault-load-secret">{first.name}</span>
          </span>
          {what(first, onFix)}
        </span>
        <span className="vault-load-row-meta">{Children.toArray(labels(first, several))}</span>
      </label>
    );
  }
  const loadable = group.filter(secret => secret.loadable);
  const ticked = loadable.filter(secret => chosen.has(secret.key)).length;
  return (
    <div key={first.key} className="vault-load-group">
      <label className="vault-load-row head">
        <Check
          className="vault-load-check"
          aria-label={`Load every secret of ${first.login}`}
          checked={loadable.length > 0 && ticked === loadable.length}
          partial={ticked > 0 && ticked < loadable.length}
          disabled={loadable.length === 0}
          onChange={e => onTick(loadable, e.target.checked)}
        />
        {avatar(first.login, 34)}
        <span className="vault-load-row-text">
          {title(first, term)}
          <span className="vault-load-blurb">{first.description || plural(group.length, "secret")}</span>
        </span>
        <span className="vault-load-row-meta">
          {first.login_tags.slice(0, 2).map(name => (
            <span key={name} className="pill">
              {name}
            </span>
          ))}
          {several && place(first.source)}
        </span>
      </label>
      {group.map((secret, position) => (
        <label key={position} className={`vault-load-row child${secret.loadable ? "" : " off"}`}>
          {tickBox(secret, chosen, onTick)}
          <span className="vault-load-row-text">
            <strong>{secret.name}</strong>
            {what(secret, onFix)}
          </span>
          <span className="vault-load-row-meta">
            {overdue(secret)}
            {secret.tags.slice(0, 2).map(name => (
              <span key={name} className="pill">
                {name}
              </span>
            ))}
          </span>
        </label>
      ))}
    </div>
  );
}
