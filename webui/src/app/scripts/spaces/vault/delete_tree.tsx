import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "./pair_rows";
import type { Ticks, DeleteFiles } from "./delete_ticks";
import { icon } from "../../../../scripts/dom";
import { button, notice, pathChip } from "../../widgets";
import { plural } from "../../words";
import { loginRow } from "./delete_rows";
import { fileWords } from "./delete_words";

export type FilterLogin = DeleteFiles[number]["logins"][number] & { inner: string; haystack: string; plain: boolean };
type FilterFile = Omit<DeleteFiles[number], "logins"> & { logins: FilterLogin[] };

const TAGS_SHOWN = 5;

// The vault as a tree to tick: per vault file its logins, and in each login its secrets with the names of their values. A search and a row
// of hints narrow it to what is likely stale. Only names are here. `ticks` holds what is ticked and `onChange` hears of every tick;
// `onCheck` leads to the check of a file that cannot be read.
export function Tree({
  ticks,
  change,
  onCheck,
  given,
  asked,
  narrow,
}: {
  ticks: Ticks;
  change(update: (result: Ticks) => void): void;
  onCheck(): void;
  given: DeleteFiles;
  asked: Set<string>;
  narrow: boolean;
}) {
  const files = useMemo(
    () =>
      given.map(file => ({
        ...file,
        logins: file.logins.map(login => {
          const own = [login.name, login.account, login.description, ...login.tags, fileWords(file.name).place].join(" ").toLowerCase();
          const inner = login.secrets
            .flatMap(secret => [secret.name, secret.description, ...secret.tags, ...secret.scopes, ...secret.values, secret.used_by])
            .join(" ")
            .toLowerCase();
          return { ...login, inner, haystack: `${own} ${inner}`, plain: login.secrets.length === 1 && login.secrets[0].values.length <= 1 };
        }),
      })),
    [given],
  );
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    host.current?.querySelector('.vault-delete-login:not([data-ticked="none"])')?.scrollIntoView({ block: "nearest" });
  }, []);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState(narrow ? "asked" : "");
  const [folds, setFolds] = useState(new Map<string, boolean>());
  const [opened] = useState(
    () => new Set(files.flatMap(file => file.logins.filter(login => login.secrets.some(secret => asked.has(secret.id))).map(login => login.id))),
  );
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const logins = () => files.flatMap(file => file.logins);
  function hints() {
    const count = (test: (login: FilterLogin) => boolean) => logins().filter(test).length;
    const tags = new Map<string, number>();
    for (const login of logins())
      for (const tag of new Set([...login.tags, ...login.secrets.flatMap(secret => secret.tags)])) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    const top = [...tags].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, TAGS_SHOWN);
    return [
      {
        id: "asked",
        label: "What was asked for",
        what: "that fit what was asked for",
        tone: "",
        test: (login: FilterLogin) => login.secrets.some(secret => asked.has(secret.id)),
        inside: () => true,
      },
      {
        id: "due",
        label: "Overdue",
        what: "with a secret overdue for replacement",
        tone: "bad",
        test: (login: FilterLogin) => login.secrets.some(secret => secret.rotation?.state === "due"),
        inside: () => true,
      },
      {
        id: "empty",
        label: "No values",
        what: "with a secret that holds no value",
        tone: "",
        test: (login: FilterLogin) => login.secrets.some(secret => secret.values.length === 0),
        inside: () => true,
      },
      ...top.map(([tag]) => ({
        id: `tag ${tag}`,
        label: tag,
        what: `tagged ${tag}`,
        tone: "",
        test: (login: FilterLogin) => login.tags.includes(tag) || login.secrets.some(secret => secret.tags.includes(tag)),
        inside: (login: FilterLogin) => !login.tags.includes(tag),
      })),
    ]
      .map(hint => ({ ...hint, count: count(hint.test) }))
      .filter(hint => hint.count > 0);
  }

  const offered = hints();
  const hint = offered.find(candidate => candidate.id === filter);
  const shown = (login: FilterLogin) => (!hint || hint.test(login)) && words.every(word => login.haystack.includes(word));
  const showing = (login: FilterLogin) =>
    folds.get(login.id) ?? (opened.has(login.id) || words.some(word => login.inner.includes(word)) || Boolean(hint?.inside(login)));
  const foldable = logins().filter(login => !login.plain);
  const everyOpen = foldable.every(showing);
  const any = logins().some(shown);
  function fileSection(file: FilterFile) {
    const { place } = fileWords(file.name);
    if (file.problem) {
      return (
        <section key={file.name} className="vault-delete-file">
          <header className="vault-delete-file-head unread">
            <h2>{place}</h2>
            {pathChip(file.path)}
          </header>
          <div className="vault-delete-unread">
            {icon("alert", 17)}
            <div>
              <strong>This vault file cannot be read, so nothing can be removed from it here.</strong>
              <p>{file.problem}</p>
            </div>
            {button({ label: "Check the vault file", small: true, onclick: onCheck })}
          </div>
        </section>
      );
    }
    if (!any) return null;
    const matches = file.logins.filter(shown);
    const state = ticks.stateOfLogins(matches);
    return (
      <section key={file.name} className="vault-delete-file">
        <header className="vault-delete-file-head">
          <Check
            className="vault-delete-check"
            aria-label={`Tick every login shown in ${place}`}
            title="Tick every login shown here, with everything in it"
            checked={state === "all"}
            partial={state === "some"}
            disabled={!matches.length}
            onChange={e => change(next => matches.forEach(login => next.setLogin(login, e.target.checked)))}
          />
          <h2>{place}</h2>
          {pathChip(file.path)}
          <span className="spacer" />
          {ticks.stateOfLogins(file.logins) === "all" && (
            <span className="pill warn" title="Every login in this file is ticked. A vault file cannot be empty, so the file itself is removed">
              {icon("alert", 12)}
              <span>The file goes too</span>
            </span>
          )}
          <span className="dim">
            {matches.length === file.logins.length
              ? plural(matches.length, "login")
              : `${matches.length} of ${plural(file.logins.length, "login")} shown`}
          </span>
        </header>
        {matches.length > 0 ? (
          <div className="vault-delete-rows" role="group" aria-label={`Logins in ${place}`}>
            {matches.map(login =>
              loginRow(login, { ticks, words, shown: showing(login), change, onFold: () => setFolds(new Map(folds).set(login.id, !showing(login))) }),
            )}
          </div>
        ) : (
          <p className="vault-delete-none dim">Nothing here fits.</p>
        )}
      </section>
    );
  }

  const placeholder = "Search logins, secrets, tags and value names";
  return (
    <div className="vault-delete-tree" ref={host}>
      <div className="vault-delete-tools">
        <label className="search-input">
          {icon("search", 15)}
          <input
            type="search"
            autoFocus
            value={text}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            aria-label={placeholder}
            onChange={e => {
              setText(e.target.value);
              setFolds(new Map());
            }}
          />
        </label>
        {foldable.length > 0 &&
          button({
            label: everyOpen ? "Close all" : "Open all",
            small: true,
            tone: "ghost",
            onclick: () => setFolds(new Map(foldable.map(login => [login.id, !everyOpen]))),
          })}
      </div>
      <div className="vault-delete-chips">
        {offered.map(item => (
          <button
            key={item.id}
            className={`chip-button ${item.tone}`}
            type="button"
            aria-pressed={filter === item.id}
            title={`Show only the logins ${item.what}`}
            onClick={() => {
              setFilter(filter === item.id ? "" : item.id);
              setFolds(new Map());
            }}
          >
            <span>{item.label}</span>
            <b>{item.count}</b>
          </button>
        ))}
      </div>
      <div className="vault-delete-files">
        {files.map(fileSection)}
        {!any &&
          notice({
            glyph: "search",
            title: "Nothing matches",
            body: "Try another word, or take the hint off.",
            action: button({
              label: "Show everything",
              small: true,
              onclick: () => {
                setText("");
                setFilter("");
              },
            }),
          })}
      </div>
    </div>
  );
}
