import { useRef, useState, Children } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { avatar, button, callout, highlight, notice, pill } from "../../widgets";
import { plural } from "../../words";
import { idOf, groupsOf, nameOf, placeOf, standingOf } from "./rotate_words";
import { kindOf } from "./words";

// The secrets to choose from, the ones whose replacement is overdue or close first, each with its record. Only names and dates are here.
// `onPick` gets the secret that was chosen.
export function List({
  onPick,
  secrets,
  several,
  soonDays,
  remarks,
}: {
  secrets: Wire.VaultRotateSecret[];
  several: boolean;
  soonDays: number;
  remarks: Parameters<typeof callout>[0][];
  onPick(secret: Wire.VaultRotateSecret): void;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (secret: Wire.VaultRotateSecret) => words.every(word => secret.search.includes(word) || placeOf(secret).toLowerCase().includes(word));

  function row(secret: Wire.VaultRotateSecret) {
    const standing = standingOf(secret);
    return (
      <li key={idOf(secret)}>
        <button className="vault-rotate-row" type="button" title={`Replace ${nameOf(secret)}`} onClick={() => onPick(secret)}>
          {avatar(secret.login, 36)}
          <span className="vault-rotate-row-text">
            <strong>
              {highlight(secret.login, words[0])}
              {secret.account && (
                <span className="dim">
                  {" · "}
                  {highlight(secret.account, words[0])}
                </span>
              )}
            </strong>
            <span>
              <span>{highlight(secret.secret, words[0])}</span>
              {secret.values.length > 0 && <code>{secret.values.map(value => value.key).join(", ")}</code>}
              {several && kindOf(secret.source) !== "user" && <em>{placeOf(secret)}</em>}
            </span>
          </span>
          <span className="vault-rotate-row-standing">
            {secret.values.length === 0 ? pill("Holds no values") : pill(standing.text, standing.tone)}
            <span className="dim">{[standing.detail, secret.owner].filter(Boolean).join(" · ")}</span>
          </span>
          {icon("chevron", 15)}
        </button>
      </li>
    );
  }

  const shown = secrets.filter(fits);
  const placeholder = "Search by login, account, secret or value name";
  return (
    <div
      className="vault-rotate-list"
      onKeyDown={event => {
        if (event.key === "Enter" && event.target === input.current && shown.length === 1) {
          event.preventDefault();
          onPick(shown[0]);
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(".vault-rotate-row")];
        const at = rows.findIndex(row => row === event.target);
        const next = event.key === "ArrowDown" ? rows[at + 1] : at <= 0 ? input.current : rows[at - 1];
        if (!next) return;
        event.preventDefault();
        next.focus();
      }}
    >
      <div className="vault-rotate-tools">
        <label className="search-input">
          {icon("search", 15)}
          <input
            type="search"
            autoFocus
            ref={input}
            value={text}
            spellCheck={false}
            autoComplete="off"
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={e => setText(e.target.value)}
          />
        </label>
        <span className="count">{shown.length === secrets.length ? plural(secrets.length, "secret") : `${shown.length} of ${secrets.length}`}</span>
      </div>
      <div className="vault-rotate-notes">{Children.toArray(remarks.map(remark => callout(remark)))}</div>
      <div className="vault-rotate-groups">
        {!shown.length
          ? notice({
              glyph: "search",
              title: "No secret matches",
              body: "Try another word: a login, an account, a secret or the name of one of its values.",
              action: button({
                label: "Show every secret here",
                small: true,
                onclick: () => {
                  setText("");
                  input.current?.focus();
                },
              }),
            })
          : groupsOf(soonDays).map(group => {
              const members = shown.filter(secret => group.states.includes(secret.state)).sort(group.order);
              return (
                members.length > 0 && (
                  <section key={group.title} className={`vault-rotate-group ${group.tone}`}>
                    <h3>
                      <i />
                      <span>{group.title}</span>
                      <b>{members.length}</b>
                      {group.hint && <small>{group.hint}</small>}
                    </h3>
                    <ul>{members.map(row)}</ul>
                  </section>
                )
              );
            })}
      </div>
    </div>
  );
}
