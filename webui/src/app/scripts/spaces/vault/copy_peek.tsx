import type * as Wire from "../../../../api/contracts";
import { highlight, pill } from "../../widgets";
import { rotationNote } from "./words";

const FACTS = [
  ["User name", "username"],
  ["Email", "email"],
  ["Web address", "url"],
] as const;

function secretOf(secret: Wire.VaultListedSecret, term: string) {
  const note = rotationNote(secret.rotation);
  return (
    <div key={secret.name} className="vault-copy-secret">
      <header>
        <strong>{highlight(secret.name, term)}</strong>
        {secret.tags.map(tag => (
          <span key={tag} className="pill">
            {tag}
          </span>
        ))}
        {secret.scopes.map((scope, index) => (
          <span key={index} className="vault-copy-scope" title="A scope this secret is meant for">
            {scope}
          </span>
        ))}
        {note && pill(note.text, note.tone)}
      </header>
      {secret.description && <p>{secret.description}</p>}
      {secret.values.length > 0 ? (
        <ul className="vault-copy-keys" aria-label={`The values of ${secret.name}, by name`}>
          {secret.values.map((row, index) => (
            <li key={index}>
              <code>{highlight(row.key, term)}</code>
              {row.json && <em>JSON</em>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="dim">This secret holds no values.</p>
      )}
    </div>
  );
}

// What a login holds, to look at before ticking it: its own details, then each secret with the names of its values. Names only: the page
// holds no value, so none can be shown here. `term` is the search word, marked where it is found, and `named` asks for the login's name in
// full, for a row that had to cut it short.
export function peekOf(login: Wire.VaultListedLogin, term: string, named: boolean) {
  const facts = [...FACTS.map(([label, field]) => [label, login[field]]), ...Object.entries(login.metadata ?? {})].filter(([, text]) => text);
  return (
    <div className="vault-copy-peek">
      {named && <p className="vault-copy-peek-name">{login.accountName ? `${login.name} · ${login.accountName}` : login.name}</p>}
      {login.description && <p className="vault-copy-peek-note">{login.description}</p>}
      {facts.length > 0 && (
        <dl className="vault-copy-peek-facts">
          {facts.flatMap(([label, text], i) => [<dt key={`term-${i}`}>{label}</dt>, <dd key={`def-${i}`}>{highlight(text!, term)}</dd>])}
        </dl>
      )}
      {(login.tags ?? []).length > 0 && (
        <div className="vault-copy-peek-tags">
          {login.tags?.map(tag => (
            <span key={tag} className="pill">
              {tag}
            </span>
          ))}
        </div>
      )}
      {login.secrets.map(secret => secretOf(secret, term))}
      <p className="vault-copy-peek-foot">A login is copied whole, with every value named here as it is now.</p>
    </div>
  );
}

// Why a login is in the search's results when the word is in none of the things its row shows: the first hidden label that holds it.
export function matchOf(login: Wire.VaultListedLogin, term: string) {
  const has = (text: string | undefined) => typeof text === "string" && text.toLowerCase().includes(term);
  if (!term || [login.name, login.accountName, login.description].some(has)) return null;
  for (const secret of login.secrets) {
    const row = secret.values.find(candidate => has(candidate.key));
    if (row) return ["Value", row.key];
    if (has(secret.name)) return ["Secret", secret.name];
  }
  const tag = (login.tags ?? []).find(has) ?? login.secrets.flatMap(secret => secret.tags).find(has);
  if (tag) return ["Tag", tag];
  const scope = login.secrets.flatMap(secret => secret.scopes).find(has);
  if (scope) return ["Scope", scope];
  return FACTS.map(([label, field]) => [label, login[field]]).find(([, text]) => has(text)) ?? null;
}
