import { useMemo, useRef, useState } from "react";
import { Check } from "./pair_rows";
import { type CopySelection, labelOf, sizeOf } from "./copy_words";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { avatar, button, highlight, notice, pill } from "../../widgets";
import { matchOf, peekOf } from "./copy_peek";
import { haystackOf } from "./words";

type SearchLogin = Wire.VaultListedLogin & { haystack: string };

const TAGS_SHOWN = 8;

// The logins of one vault file to choose from: a search over their labels, their tags to narrow by, a tick box on each, and a way to look at
// what one holds before ticking it. Only labels are here. `chosen` is the set of the ticked logins' places in the file, kept by the caller;
// `onChange` hears of every tick made here.
export function PickList({
  logins: entries,
  source,
  chosen,
  tick,
  marks,
}: {
  logins: Wire.VaultListedLogin[];
  source: string;
  chosen: Set<number>;
  tick(indices: number[], next: boolean): void;
  marks: CopySelection;
}) {
  const logins = useMemo(() => entries.map(login => ({ ...login, haystack: haystackOf(login, source) })), [entries, source]);
  const [text, setText] = useState("");
  const [tag, setTag] = useState("");
  const [everyTag, setEveryTag] = useState(false);
  const [opened, setOpened] = useState(new Set<number>());
  const rows = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const term = text.trim().toLowerCase();
  const visible = logins.filter(login => (!term || login.haystack.includes(term)) && (!tag || login.tags?.includes(tag)));
  const ticked = visible.filter(login => chosen.has(login.index)).length;
  const counts = new Map<string, number>();
  for (const name of logins.flatMap(login => login.tags ?? [])) counts.set(name, (counts.get(name) ?? 0) + 1);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = everyTag ? sorted : sorted.filter(([name], position) => position < TAGS_SHOWN || name === tag);
  function row(login: SearchLogin) {
    const index = login.index;
    const name = labelOf(login);
    const wide = opened.has(index);
    const box = (
      <Check className="vault-copy-check" aria-label={`Copy ${name}`} checked={chosen.has(index)} onChange={e => tick([index], e.target.checked)} />
    );
    const found = matchOf(login, term);
    const slot = (
      <span className="vault-copy-there">
        {marks.twins.has(index) ? pill("Already there", "warn") : marks.namesakes.has(index) && pill("Same name there")}
      </span>
    );
    const holder = wide && <div className="vault-copy-peek-holder">{peekOf(login, term, true)}</div>;
    const toggle = (
      <button
        className="icon-btn vault-copy-peek-toggle"
        type="button"
        aria-expanded={wide}
        aria-label={`What ${name} holds`}
        title="What it holds: its secrets and the names of their values"
        onClick={() => {
          const next = new Set(opened);
          if (!next.delete(index)) next.add(index);
          setOpened(next);
        }}
      >
        {icon("down", 16)}
      </button>
    );
    const title = (
      <strong>
        {highlight(login.name, term)}
        {login.accountName && <span className="dim"> · {highlight(login.accountName, term)}</span>}
      </strong>
    );
    return (
      <div key={index} className="vault-copy-item">
        <div className="vault-copy-line">
          <label className="vault-copy-row">
            {box}
            {avatar(login.name, 34)}
            <span className="vault-copy-row-text">
              {title}
              {found ? (
                <span className="vault-copy-why">
                  {`${found[0]} `}
                  <code>{highlight(found[1]!, term)}</code>
                </span>
              ) : (
                <span>{highlight(login.description ?? login.secrets.map(secret => secret.name).join(", "), term)}</span>
              )}
            </span>
            <span className="vault-copy-row-meta">
              <span className="dim">{sizeOf(login)}</span>
              {slot}
              {(login.tags ?? [])
                .slice(0, 2)
                .reverse()
                .map(label => (
                  <span key={label} className="pill">
                    {label}
                  </span>
                ))}
            </span>
          </label>
          {toggle}
        </div>
        {holder}
      </div>
    );
  }

  const placeholder = "Search by name, account, tag or value name";
  return (
    <div className="vault-copy-list">
      <div className="vault-copy-tools">
        <label className="search-input">
          {icon("search", 15)}
          <input
            ref={input}
            autoFocus
            type="search"
            placeholder={placeholder}
            aria-label={placeholder}
            spellCheck={false}
            autoComplete="off"
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key !== "ArrowDown") return;
              e.preventDefault();
              rows.current?.querySelector<HTMLInputElement>(".vault-copy-check")?.focus();
            }}
          />
        </label>
        <label className="vault-copy-all">
          <Check
            className="vault-copy-check"
            aria-label="Tick every login shown"
            title="Tick every login shown"
            checked={visible.length > 0 && ticked === visible.length}
            partial={ticked > 0 && ticked < visible.length}
            disabled={!visible.length}
            onChange={e =>
              tick(
                visible.map(login => login.index),
                e.target.checked,
              )
            }
          />
          <span className="dim">{visible.length === logins.length ? `All ${logins.length}` : `All ${visible.length} shown`}</span>
        </label>
      </div>
      <div className="vault-copy-tags">
        {top.map(([name, count]) => (
          <button key={name} className="chip-button" type="button" aria-pressed={tag === name} onClick={() => setTag(tag === name ? "" : name)}>
            <span>{name}</span>
            <b>{count}</b>
          </button>
        ))}
        {sorted.length > TAGS_SHOWN && (
          <button className="chip-button vault-copy-more" type="button" onClick={() => setEveryTag(!everyTag)}>
            {everyTag ? "Show fewer" : `Show all ${sorted.length} tags`}
          </button>
        )}
      </div>
      <div
        className="vault-copy-rows"
        ref={rows}
        role="group"
        aria-label="Logins to copy"
        onKeyDown={event => {
          if (!(event.target instanceof HTMLInputElement) || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          const boxes = [...event.currentTarget.querySelectorAll<HTMLInputElement>(".vault-copy-check")];
          (
            boxes[boxes.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1)] ?? (event.key === "ArrowUp" ? input.current : event.target)
          )?.focus();
        }}
      >
        {visible.length
          ? visible.map(row)
          : notice({
              glyph: "search",
              title: "No login matches",
              body: "Try another word, or take the tag off.",
              action: button({
                label: "Show every login",
                small: true,
                onclick: () => {
                  setText("");
                  setTag("");
                },
              }),
            })}
      </div>
    </div>
  );
}
