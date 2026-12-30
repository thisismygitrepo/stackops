import { useState } from "react";
import { CopyButton } from "./login_values";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { ValueActions } from "./rotate_values";
import { type RotationChange, whoCard } from "./rotate_form";
import { button, callout, copyText, keyValue, pathChip } from "../../widgets";
import { plural } from "../../words";
import { daysBetween, inDays, listWords, nameOf, niceDate, whereOf } from "./rotate_words";
import { mark } from "./tools_kit";

const was = (text: string) => <span className="dim">{` · ${text}`}</span>;

// What saving would do, said before it is done: each value and whether it changes, what the record becomes, the file that is written, and the
// one thing that cannot be taken back. `change` is what the form read; `trial` says nothing will be written.
export function reviewView({
  secret,
  change,
  path,
  today,
  trial,
  readPresent,
  onCopied,
}: Pick<ValueActions, "readPresent" | "onCopied"> & {
  secret: Wire.VaultRotateSecret;
  change: RotationChange;
  path: string;
  today: string;
  trial: boolean;
}) {
  const names = change.replaced.map(({ key }) => key);
  const copies = names.map(key => (
    <CopyButton
      key={key}
      name={key}
      label={`Copy the old ${key}`}
      read={signal => readPresent(key, signal).then(answer => answer.text)}
      onCopied={() => onCopied(key)}
    />
  ));
  return (
    <div className="vault-rotate-review">
      {whoCard(secret)}
      <section className="vault-rotate-changes">
        <h3>{trial ? "What saving would do" : "What saving does"}</h3>
        <ul>
          {change.replaced.map(({ key, size }, index) => (
            <li key={index} className="new">
              {icon("refresh", 15)}
              <code>{key}</code>
              <span>is replaced by what you entered</span>
              <span className="dim">{size}</span>
            </li>
          ))}
          {change.kept.map((key, index) => (
            <li key={index}>
              {icon("lock", 15)}
              <code>{key}</code>
              <span>stays as it is</span>
            </li>
          ))}
        </ul>
        {keyValue([
          [
            "Replaced on",
            <span>
              {niceDate(change.date)}
              {was(secret.last ? `was ${niceDate(secret.last)}` : "no date was recorded before")}
            </span>,
          ],
          [
            "Replace it every",
            <span>
              {change.every ? plural(change.every, "day") : "No interval"}
              {change.everyChanged && was(secret.every ? `was ${plural(secret.every, "day")}` : "none was set before")}
            </span>,
          ],
          ["Due again", change.due ? `${niceDate(change.due)}, ${inDays(daysBetween(today, change.due))}` : "Never listed as due"],
          ["Written to", <span className="vault-rotate-file">{pathChip(path)}</span>],
        ])}
      </section>
      {trial
        ? callout({
            tone: "",
            title: "This is a trial: nothing is written",
            text: "The new values are checked against the secret, and the vault file stays as it is.",
          })
        : callout({
            tone: "warn",
            title: `The old ${names.length === 1 ? "value is" : "values are"} gone once this is saved`,
            text: `Nothing keeps a copy of what ${listWords(names)} ${names.length === 1 ? "holds" : "hold"} now, and the vault has no history to bring it back from. If you may still need it, copy it first and put it somewhere safe.`,
            extra: <div className="vault-rotate-copies">{copies}</div>,
          })}
    </div>
  );
}

const todo = (number: number, title: string, text: string, action: React.ReactNode) => (
  <li key={number}>
    <b>{String(number)}</b>
    <div>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  </li>
);

// After the save: what was replaced and when it is due again, then what is still the person's to do. `copied` are the old values that were
// put on the clipboard in this view. A trial that wrote nothing says so instead.
export function Done({
  secret,
  result,
  today,
  copied,
  onLoad,
}: {
  secret: Wire.VaultRotateSecret;
  result: Wire.VaultRotated;
  today: string;
  copied: string[];
  onLoad(): void;
}) {
  const [cleared, setCleared] = useState(false);
  const one = result.replaced.length === 1;
  const same = result.same.length > 0 && (
    <p className="dim">{`${listWords(result.same)} already held what you entered, so ${result.same.length === 1 ? "it was" : "they were"} left as ${result.same.length === 1 ? "it was" : "they were"}.`}</p>
  );
  if (result.status === "validated") {
    return (
      <div className="vault-rotate-done">
        {mark("note", 26)}
        <h2>The trial passed</h2>
        <p>{`Nothing was written. Saving would replace ${listWords(result.replaced)} in ${nameOf(secret)} and record ${niceDate(result.last)} as the day.`}</p>
        {same}
      </div>
    );
  }
  const web = /^https?:\/\//i.test(secret.url);
  const clear = button({
    label: cleared ? "Cleared" : "Clear the clipboard",
    glyph: cleared ? "check" : "trash",
    small: true,
    disabled: cleared,
    onclick: async () => setCleared(await copyText("")),
  });
  const steps = [
    [
      "Revoke the old one at the provider",
      `Replacing it here does not switch it off there. Until you revoke it, the old ${one ? "value still works" : "values still work"} wherever ${secret.login} is managed.`,
      web && (
        <a className="btn small" href={secret.url} target="_blank" rel="noreferrer" title="Opens in a new tab">
          {icon("external", 14)}
          <span>{`Open ${secret.url.replace(/^https?:\/\//i, "").split("/")[0]}`}</span>
        </a>
      ),
    ],
    [
      "Load it again where it is used",
      "A terminal or program that loaded this secret earlier still holds the old value until it loads the secret again.",
      button({ label: "Load it into a terminal", glyph: "terminal", small: true, onclick: onLoad }),
    ],
    copied.length > 0 && [
      "Empty the clipboard when you are done with it",
      `You copied the old ${listWords(copied)} before saving. It stays on the clipboard until something else is copied.`,
      clear,
    ],
  ] satisfies ([string, string, React.ReactNode] | false)[];
  return (
    <div className="vault-rotate-done">
      {mark("good", 26)}
      <h2>{`Replaced ${one ? result.replaced[0] : plural(result.replaced.length, "value")}`}</h2>
      <p>{`${one ? "" : `${listWords(result.replaced)}, `}in ${nameOf(secret)}, in ${whereOf(secret)}.`}</p>
      <p className="vault-rotate-recorded">
        <span>
          {icon("clock", 14)}
          {`Recorded as replaced on ${niceDate(result.last)}`}
        </span>
        <span>
          {icon("refresh", 14)}
          {result.due
            ? `Due again on ${niceDate(result.due)}, ${inDays(daysBetween(today, result.due))}`
            : "No interval is set, so it is not listed as due again"}
        </span>
      </p>
      {same}
      <section className="vault-rotate-next">
        <h3>What is left to do</h3>
        <ol>{steps.filter(item => item !== false).map(([title, text, action], position) => todo(position + 1, title, text, action))}</ol>
      </section>
    </div>
  );
}
