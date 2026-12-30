import { Children } from "react";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { type ValueActions, type Replacement, ValueRow } from "./rotate_values";
import { avatar, button, copyChip, notice, pill } from "../../widgets";
import { addDays, daysBetween, inDays, niceDate, placeOf, standingOf, sizeWords } from "./rotate_words";
import { meter } from "./tools_kit";

export type Draft = { secret: Wire.VaultRotateSecret; rows: Replacement[]; date: string; every: string; badInput: boolean };
export type RotationChange = {
  values: Wire.SecretValueMap;
  replaced: { key: string; size: string }[];
  kept: string[];
  date: string;
  every: number;
  everyChanged: boolean;
  due: string;
};

const INTERVALS = [30, 90, 180, 365];

// The secret that was chosen, with where it stands against its own record.
export function whoCard(secret: Wire.VaultRotateSecret) {
  const standing = standingOf(secret);
  return (
    <header className="vault-rotate-who">
      {avatar(secret.login, 46)}
      <div className="vault-rotate-who-text">
        <span className="overline">{[placeOf(secret), secret.account].filter(Boolean).join(" · ")}</span>
        <h2>
          {secret.login}
          <span className="dim">{` / ${secret.secret}`}</span>
        </h2>
        {secret.description && <p>{secret.description}</p>}
      </div>
      <div className="vault-rotate-who-standing">
        {pill(standing.text, standing.tone)}
        {secret.every > 0 && secret.age !== null && meter(standing.share, standing.tone)}
        <span className="dim">{standing.detail}</span>
        {secret.owner && <span className="dim">{`Replaced by ${secret.owner}`}</span>}
      </div>
    </header>
  );
}

const stage = (number: number, title: string, ...content: React.ReactNode[]) => (
  <section className="vault-rotate-stage">
    <h3>
      <b>{String(number)}</b>
      <span>{title}</span>
    </h3>
    {Children.toArray(content)}
  </section>
);

// Where the new value comes from. A login that records a web address gets the way there; the address is opened in a tab of its own.
function providerStage(secret: Wire.VaultRotateSecret) {
  const wait = "Leave the old one working until the new one is saved here.";
  if (!secret.url)
    return stage(
      1,
      "Get the new value",
      <p>{`Have a new key or password issued by whoever provides ${secret.login}, then come back with it. ${wait}`}</p>,
      <p className="dim">This login records no web address. Give it one on the Vault page and the way there is offered here.</p>,
    );
  const web = /^https?:\/\//i.test(secret.url);
  const shown = secret.url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return stage(
    1,
    "Get the new value",
    <p>{`Have a new key or password issued where ${secret.login} is managed, then come back with it. ${wait}`}</p>,
    <div className="vault-rotate-provider">
      {web ? (
        <a className="btn" href={secret.url} target="_blank" rel="noreferrer" title="Opens in a new tab">
          {icon("external", 16)}
          <span>{`Open ${shown.split("/")[0]}`}</span>
        </a>
      ) : (
        <span className="dim">Its address</span>
      )}
      {copyChip(secret.url, shown)}
    </div>,
  );
}

// The form for one secret: where to get the new value, a box per value, and the date and interval to record. `marked` are the value names the
// caller asked about, which get the cursor first. `today` is the server's day, so the default and the latest date allowed are its own.
export function prepare({ secret, rows, date, every, badInput }: Draft, today: string): RotationChange | { error: string; id: string } {
  const changing = rows.filter(row => row.text);
  if (!changing.length) return { error: `Enter a new value for ${rows.length === 1 ? rows[0].key : "at least one of the values"}.`, id: "rotate-0" };
  const values: [string, unknown][] = [];
  for (const row of changing) {
    try {
      values.push([row.key, row.json ? JSON.parse(row.text) : row.text]);
    } catch {
      return {
        error: `${row.key} is kept as JSON, and what you typed is not valid JSON. Let go of JSON on its row to save it as text.`,
        id: "rotate-" + rows.indexOf(row),
      };
    }
  }
  if (!date) return { error: "Choose the day it was replaced.", id: "rotate-date" };
  if (date > today) return { error: "The day it was replaced cannot be in the future.", id: "rotate-date" };
  const days = Number(every);
  if (badInput || (every && !(Number.isInteger(days) && days >= 1))) {
    return { error: "How often it is replaced takes a whole number of days, 1 or more. Leave it empty for no interval.", id: "rotate-every" };
  }
  return {
    values: Object.fromEntries(values),
    replaced: changing.map(row => ({ key: row.key, size: sizeWords(row.text) })),
    kept: rows.filter(row => !row.text).map(row => row.key),
    date,
    every: days,
    everyChanged: days !== secret.every,
    due: days ? addDays(date, days) : "",
  };
}

export function Form({
  draft,
  today,
  marked,
  readPresent,
  onCopied,
  update,
  onShowLogin,
}: ValueActions & {
  draft: Draft;
  update(draft: Draft): void;
  today: string;
  marked: string[];
  onShowLogin(): void;
}) {
  const { secret, rows } = draft;
  if (!rows.length)
    return (
      <div className="vault-rotate-form">
        {whoCard(secret)}
        {notice({
          glyph: "key",
          title: "This secret holds no values",
          body: "There is nothing to replace yet. A value is added to a secret in its login, on the Vault page.",
          action: button({ label: "Show the login on the Vault page", small: true, onclick: onShowLogin }),
        })}
      </div>
    );
  const focus = rows.find(row => marked.includes(row.key) && !row.text) ?? rows.find(row => !row.text) ?? rows[0];
  const date = (
    <input
      id="rotate-date"
      className="text-input"
      type="date"
      value={draft.date}
      max={today}
      aria-label="The day it was replaced"
      onChange={event => update({ ...draft, date: event.target.value })}
    />
  );
  const every = (
    <input
      id="rotate-every"
      className="text-input"
      type="number"
      min="1"
      step="1"
      inputMode="numeric"
      placeholder="None"
      value={draft.every}
      aria-label="Days between replacements"
      onChange={event => update({ ...draft, every: event.target.value, badInput: event.target.validity.badInput })}
    />
  );
  const days = Number(draft.every);
  const chips = INTERVALS.map(n => (
    <button
      key={n}
      className="chip-button"
      type="button"
      title={`Every ${n} days`}
      aria-pressed={days === n}
      onClick={() => update({ ...draft, every: String(n), badInput: false })}
    >
      {n}
    </button>
  ));
  const due = (
    <p className="vault-rotate-due">
      {draft.date && Number.isInteger(days) && days >= 1
        ? `It is due again on ${niceDate(addDays(draft.date, days))}, ${inDays(daysBetween(today, addDays(draft.date, days)))}.`
        : !draft.every && !draft.badInput
          ? "With no interval it is never listed as due."
          : ""}
    </p>
  );
  return (
    <div className="vault-rotate-form">
      {whoCard(secret)}
      {providerStage(secret)}
      {stage(
        2,
        secret.values.length === 1 ? "Enter it here" : "Enter it here, for the values that change",
        <div className="vault-rotate-values">
          {rows.map((value, i) => (
            <ValueRow
              key={value.key}
              id={`rotate-${i}`}
              value={value}
              row={secret.values[i]}
              onCopied={onCopied}
              readPresent={readPresent}
              autoFocus={value === focus}
              update={item => update({ ...draft, rows: rows.with(i, item) })}
            />
          ))}
        </div>,
        <p className="vault-rotate-truth">
          {icon("info", 15)}
          <span>{`The old value is not kept. Saving writes the new one over it, and the vault has no history to bring it back from. If you may still need it, copy it from its row first${secret.values.length > 1 ? "; a box left empty leaves its value as it is" : ""}.`}</span>
        </p>,
      )}
      {stage(
        3,
        "Record the replacement",
        <div className="vault-rotate-record">
          <label className="field">
            <span className="field-label">
              <span>Replaced on</span>
            </span>
            {date}
          </label>
          <div className="field">
            <span className="field-label">
              <span>Replace it every</span>
            </span>
            <div className="vault-rotate-every">
              {every}
              <span className="dim">days</span>
              {chips}
            </div>
          </div>
        </div>,
        due,
        <p className="dim">
          <span>{"Only the record to put right, with no new value? That is done in the login itself. "}</span>
          <button className="link" type="button" onClick={onShowLogin}>
            Show it on the Vault page
          </button>
        </p>,
      )}
    </div>
  );
}
