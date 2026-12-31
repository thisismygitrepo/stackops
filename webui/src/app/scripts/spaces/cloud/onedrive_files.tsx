import { Fragment, useState, useEffect, useRef, useMemo, useEffectEvent } from "react";
import { Search } from "../../controls";
import { useProbe } from "../load";
import { icon } from "../../../../scripts/dom";
import { button, highlight, iconButton, notice, skeleton } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { listFolder, searchDrive, searchWords, type DriveItem } from "./onedrive_api";
import { KINDS, addressOf, folderOf, isFolder, joinPath, kindOf, kindWord, safeLink } from "./onedrive_words";
import type { DriveTarget, UploadTarget } from "./onedrive_transfers";
import { details, plainReason } from "./family";

type Column = "kind" | "name" | "size" | "modified";
type FileActions = {
  onUpload: (target: UploadTarget) => void;
  onDownload: (target: DriveTarget) => void;
  onDelete: (target: DriveTarget) => void;
  onSignIn: (account: string) => void;
  onListed: (account: string) => void;
  onFailed: () => void;
};

const ROW_LIMIT = 300;
const FOCUS_PAUSE_MILLISECONDS = 350;
const COLUMNS: [Column, string][] = [
  ["name", "Name"],
  ["kind", "Kind"],
  ["size", "Size"],
  ["modified", "Changed"],
];
// A column starts in the order that is asked for most: names from A, sizes from the largest, changes from the newest.
const STARTS_DESCENDING = new Set(["size", "modified"]);
const SORT_VALUE: Record<Column, (item: DriveItem) => string | number> = {
  name: item => item.name.toLowerCase(),
  kind: item => kindWord(kindOf(item)),
  size: item => item.size ?? 0,
  modified: item => Date.parse(item.last_modified ?? "") || 0,
};
const fullDate = (value: string | null) => (!value || Number.isNaN(Date.parse(value)) ? "" : new Date(value).toLocaleString());

type Listing = { items: DriveItem[]; at: number };
type FileRequest = { query: string };
export function Files({
  account,
  folder,
  revision,
  request,
  onUpload,
  onDownload,
  onDelete,
  onSignIn,
  onListed,
  onFailed,
}: FileActions & {
  account: string;
  folder: string;
  revision: number;
  request?: FileRequest;
}) {
  const kept = useRef(new Map<string, Listing>()).current;
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState<{ key: Column; descending: boolean }>({ key: "name", descending: false });
  const [showAll, setShowAll] = useState(false);
  const [reading, refresh] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const term = filter.trim().toLowerCase();
  const key = account + "\n" + folder;
  const notify = useEffectEvent(() => onListed(account));
  const [origin, setOrigin] = useState(key);
  const searching = origin === key && !!searched;
  const search = (value: string) => {
    const words = searchWords(value);
    setQuery(words);
    setSearched(words);
    setOrigin(key);
    if (words) refresh(n => n + 1);
  };
  useEffect(() => {
    setFilter("");
    setKind("all");
    setShowAll(false);
    if (origin !== key) {
      setOrigin(key);
      setQuery("");
      setSearched("");
    }
  }, [key, searched]);
  useEffect(() => {
    if (!request) return;
    if (request.query) {
      search(request.query);
      return;
    }
    const timer = setTimeout(() => input.current?.focus(), FOCUS_PAUSE_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [request]);
  useEffect(() => {
    kept.clear();
  }, [revision, kept]);
  const lookup = useMemo(() => ({ account, folder, words: searching ? searched : "", key }), [key, searched, searching, reading, revision]);
  const result = useProbe(lookup, 0, async ({ account, folder, words, key }, signal) => {
    if (words) return { items: await searchDrive(account, words, signal), at: 0 };
    const cached = kept.get(key);
    if (cached) return cached;
    const items = await listFolder(account, folder, signal);
    signal.throwIfAborted();
    const entry = { items, at: Date.now() / 1000 };
    if (kept.size >= 12) kept.delete(kept.keys().next().value!);
    kept.set(key, entry);
    notify();
    return entry;
  });
  function reload() {
    kept.delete(key);
    refresh(n => n + 1);
  }
  const loading = !result;
  const problem = result?.error?.message;
  const failed = useEffectEvent(onFailed);
  useEffect(() => {
    if (problem) failed();
  }, [problem]);
  const listedAt = result?.data?.at;
  const all = result?.data?.items ?? [];
  const upload = () => onUpload({ account, folder, names: all.filter(item => !isFolder(item)).map(item => item.name) });
  const uploader = button({ label: "Upload", glyph: "up", tone: "primary", small: true, onclick: upload });
  const pathOf = (item: DriveItem) => {
    const where = searching ? folderOf(item) : folder;
    return where === null ? null : joinPath(where, item.name);
  };
  const steps = useMemo(() => {
    const names = folder.split("/").filter(Boolean);
    return [{ label: "OneDrive", where: "/" }, ...names.map((name, index) => ({ label: name, where: `/${names.slice(0, index + 1).join("/")}` }))];
  }, [folder]);
  const { folders, present, sized, total } = useMemo(() => {
    let folders = 0;
    const amounts = new Map(KINDS.map(({ id }) => [id, { count: 0, bytes: 0 }]));
    for (const item of all) {
      if (isFolder(item)) {
        folders++;
        continue;
      }
      const amount = amounts.get(kindOf(item))!;
      amount.count++;
      amount.bytes += item.size ?? 0;
    }
    const present = KINDS.map(entry => ({ ...entry, ...amounts.get(entry.id)! })).filter(entry => entry.count > 0);
    const sized = present.filter(entry => entry.bytes > 0);
    const total = sized.reduce((sum, entry) => sum + entry.bytes, 0);
    return { folders, present, sized, total };
  }, [all]);
  const chip = (id: string, label: string, total: number, slot?: string) => (
    <button
      className="chip-button"
      type="button"
      key={id}
      aria-pressed={kind === id}
      onClick={() => {
        setKind(kind === id ? "all" : id);
        setShowAll(false);
      }}
    >
      {slot && <i className="od-swatch" data-kind={slot} />}
      <span>{label}</span>
      <b>{total.toLocaleString()}</b>
    </button>
  );

  function rowOf(item: DriveItem) {
    const where = pathOf(item);
    const itemKind = kindOf(item);
    const link = safeLink(item.web_url);
    const parent = !searching ? null : folderOf(item);
    const name = highlight(item.name, term);
    return (
      <tr key={where ?? item.web_url ?? item.name} className="od-row">
        <td className="od-name">
          <span className="od-mark" data-kind={itemKind}>
            {icon(isFolder(item) ? "folder" : "report", 16)}
          </span>
          {isFolder(item) && where ? (
            <a href={addressOf(account, where)} title={`Open ${item.name}`}>
              {name}
            </a>
          ) : (
            <span title={item.name}>{name}</span>
          )}
        </td>
        <td className="dim">{kindWord(itemKind)}</td>
        <td className="num">{isFolder(item) && !item.size ? "—" : formatBytes(item.size ?? 0)}</td>
        <td className="dim" title={fullDate(item.last_modified)}>
          {(item.last_modified && relativeTime(item.last_modified)) || "—"}
        </td>
        {searching && (
          <td>
            {parent === null ? (
              <span className="dim">—</span>
            ) : (
              <a className="od-where" href={addressOf(account, parent)} title="Open the folder it is in">
                {parent === "/" ? "OneDrive" : parent}
              </a>
            )}
          </td>
        )}
        <td className="od-acts">
          {!isFolder(item) && where && iconButton("download", `Download ${item.name}`, () => onDownload({ account, path: where, item }))}
          {link && (
            <a
              className="icon-btn"
              href={link}
              target="_blank"
              rel="noopener"
              title="Open on OneDrive's site"
              aria-label={`Open ${item.name} on OneDrive's site`}
            >
              {icon("external", 16)}
            </a>
          )}
          {where && (
            <button
              className="icon-btn danger"
              type="button"
              title="Move to the recycle bin"
              aria-label={`Move ${item.name} to the recycle bin`}
              onClick={() => onDelete({ account, path: where, item })}
            >
              {icon("trash", 16)}
            </button>
          )}
        </td>
      </tr>
    );
  }

  function header() {
    const head = ([key, label]: [Column, string]) => (
      <th key={key} aria-sort={sort.key === key ? (sort.descending ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          title={`Sort by ${label.toLowerCase()}`}
          onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : STARTS_DESCENDING.has(key) })}
        >
          {label}
          {icon("down", 12)}
        </button>
      </th>
    );
    return (
      <thead>
        <tr>
          {COLUMNS.map(head)}
          {searching && <th>Folder</th>}
          <th className="od-acts" aria-label="Actions" />
        </tr>
      </thead>
    );
  }

  function sorted(rows: DriveItem[]) {
    const value = SORT_VALUE[sort.key];
    const order = (first: DriveItem, second: DriveItem) => {
      // By name, folders stay ahead of files. By size or date they mix, so the largest or newest thing is on top whatever it is.
      if (sort.key === "name" && isFolder(first) !== isFolder(second)) return isFolder(first) ? -1 : 1;
      const [a, b] = [value(first), value(second)];
      const way = a < b ? -1 : a > b ? 1 : first.name.localeCompare(second.name);
      return sort.descending ? -way : way;
    };
    return rows.sort(order);
  }

  const rows = useMemo(
    () => sorted(all.filter(item => (kind === "all" || kindOf(item) === kind) && (term === "" || item.name.toLowerCase().includes(term)))),
    [kind, term, all, sort],
  );
  const count = loading
    ? "Asking the drive…"
    : problem
      ? ""
      : `${rows.length === all.length ? plural(all.length, "item") : `${rows.length.toLocaleString()} of ${plural(all.length, "item")}`}${!searching && listedAt ? ` · listed ${relativeTime(listedAt)}` : ""}`;
  function list() {
    if (problem) {
      const reason = plainReason(problem);
      return notice({
        glyph: "alert",
        tone: "bad",
        title: !searching ? "This folder did not load" : "The search did not work",
        body: reason.words,
        action: (
          <div className="dialog-actions">
            {reason.detail && <div className="od-problem-detail">{details(reason.detail)}</div>}
            {!searching && folder !== "/" && (
              <a className="btn small ghost" href={addressOf(account, "/")}>
                <span>Go to the top folder</span>
              </a>
            )}
            {button({
              label: "Sign in again",
              glyph: "key",
              small: true,
              tone: "ghost",
              title: "For when the saved sign-in is no longer accepted",
              onclick: () => onSignIn(account),
            })}
            {button({ label: "Try again", glyph: "refresh", small: true, onclick: reload })}
          </div>
        ),
      });
    }
    if (loading) return skeleton(5, "row");
    if (all.length === 0)
      return !searching
        ? notice({
            glyph: "folder",
            title: "This folder is empty",
            body: "Upload a file to put something in it.",
            action: button({ label: "Upload a file", glyph: "up", small: true, onclick: upload }),
          })
        : notice({ glyph: "search", title: "Nothing in the drive matches", body: `No file or folder has “${searched}” in its name or contents.` });
    if (!rows.length) return notice({ glyph: "search", title: "Nothing here matches", body: "Clear the filter or pick another kind." });
    const shown = showAll ? rows : rows.slice(0, ROW_LIMIT);
    const table = (
      <div className="table-scroll">
        <table className="data-table od-table">
          {header()}
          <tbody>{shown.map(rowOf)}</tbody>
        </table>
      </div>
    );
    // A long list is cut short so the page stays quick; the button brings the rest.
    const more = (
      <div className="od-more">{button({ label: `Show all ${rows.length.toLocaleString()}`, small: true, onclick: () => setShowAll(true) })}</div>
    );
    return (
      <>
        {table}
        {shown.length < rows.length && more}
      </>
    );
  }

  return (
    <section className={"panel od-files" + (loading ? " loading" : "")}>
      <header className="panel-head">
        <h2>Files</h2>
        <span className="count">{count}</span>
        <span className="spacer" />
        <label className="search-input od-drive-search" title="Type a word and press Enter">
          {icon("search", 15)}
          <input
            type="search"
            aria-label="Search the whole drive"
            placeholder="Search the whole drive"
            value={query}
            ref={input}
            onChange={e => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setSearched("");
            }}
            onKeyDown={e => {
              if (e.key === "Enter") search(query);
            }}
          />
        </label>
        {!searching && uploader}
        {iconButton("refresh", "Ask the drive again", reload)}
      </header>
      <div className="panel-body">
        <nav className="od-path" aria-label="Folder">
          {searching ? (
            <>
              <a className="od-path-back" href={addressOf(account, folder)} onClick={() => search("")}>
                {icon("back", 15)}
                <span>{folder === "/" ? "Back to the top folder" : `Back to ${folder.slice(folder.lastIndexOf("/") + 1)}`}</span>
              </a>
              <span className="od-path-here">Everything in the drive that matches “{searched}”</span>
            </>
          ) : (
            steps.map((step, index) => (
              <Fragment key={step.where}>
                {index > 0 && icon("chevron", 12)}
                {index === steps.length - 1 ? (
                  <span className="od-path-here">{step.label}</span>
                ) : (
                  <a href={addressOf(account, step.where)}>{step.label}</a>
                )}
              </Fragment>
            ))
          )}
        </nav>
        <div className="od-tools">
          <Search
            label="Filter this list"
            text={filter}
            change={value => {
              setFilter(value);
              setShowAll(false);
            }}
          />
          <div className="chip-row od-kinds">
            {all.length > 0 && chip("all", "All", all.length)}
            {folders > 0 && chip("folder", "Folders", folders)}
            {present.map(entry => chip(entry.id, entry.label, entry.count, entry.id))}
          </div>
        </div>
        {total > 0 && (
          <div className="od-share">
            <span className="od-share-label">{`${formatBytes(total)} in ${plural(all.length - folders, "file")}`}</span>
            <div
              className="od-share-bar"
              role="img"
              aria-label={`Size by kind: ${sized.map(entry => `${entry.label} ${formatBytes(entry.bytes)}`).join(", ")}`}
            >
              {sized.map(entry => (
                <i
                  key={entry.id}
                  data-kind={entry.id}
                  style={{ flexGrow: entry.bytes }}
                  title={`${entry.label}: ${formatBytes(entry.bytes)}, ${entry.bytes / total < 0.01 ? "under 1" : Math.round((entry.bytes / total) * 100)}% of the files here`}
                />
              ))}
            </div>
          </div>
        )}
        <div className="od-list">{list()}</div>
      </div>
    </section>
  );
}
