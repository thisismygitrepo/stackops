import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { FolderListing, PickerEntry } from "../../../api/contracts";
import { Icon, tildify, toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import type { Close } from "../overlays";
import { notice, skeleton } from "../widgets";
import { formatBytes, plural, relativeTime } from "../words";
import { joinPath, keepPreviewWanted, listFolder, previewWanted } from "./api";
import { Crumbs, Places } from "./places";
import { Preview, openLargePreview, type Target } from "./preview";

const ROW_LIMIT = 1500;
const TYPE_AHEAD_MILLISECONDS = 800;
const COLUMNS = [
  ["name", "Name"],
  ["size", "Size"],
  ["modified", "Changed"],
] as const;
const hashOf = (path: string) => `#/data/explorer/${encodeURIComponent(path)}`;
let lastPagePath = "";
type Order = { key: (typeof COLUMNS)[number][0]; down: boolean };
export type ExplorerOptions = { kind: "any" | "folder" | "file"; start: string; purpose: string };
type Props = ExplorerOptions & { dialog?: { close: Close<string> } };
type RowProps = { item: PickerEntry; selected: boolean; blocked: boolean; mark: (name: string) => void; choose: (item: PickerEntry) => void };

const Row = memo(function Row({ item, selected, blocked, mark, choose }: RowProps) {
  return (
    <div
      className={`pick-row${item.hidden ? " faint" : ""}${blocked ? " blocked" : ""}`}
      role="option"
      data-name={item.name}
      aria-selected={selected}
      onClick={() => mark(item.name)}
      onDoubleClick={() => !blocked && choose(item)}
    >
      <Icon name={item.kind === "folder" ? "folder" : "report"} size={17} />
      <strong title={item.name}>
        <span>{item.name}</span>
        {item.link && <em>link</em>}
      </strong>
      <span className="num">{item.size === null ? "" : formatBytes(item.size)}</span>
      <span>{item.modified === null ? "" : relativeTime(item.modified)}</span>
    </div>
  );
});

export function ExplorerPane({ kind, purpose, start, dialog }: Props) {
  const [listing, setListing] = useState<FolderListing>();
  const [address, setAddress] = useState(() => ({ path: start || (dialog ? "" : lastPagePath) }));
  const [loading, setLoading] = useState(true);
  const [marked, mark] = useState("");
  const [term, setTerm] = useState("");
  const [hidden, setHidden] = useState(false);
  const [previewing, setPreview] = useState(previewWanted);
  const [sort, setSort] = useState<Order>({ key: "name", down: false });
  const rows = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const path = listing?.path ?? "";
  useEffect(() => {
    const next = start || (dialog ? "" : lastPagePath);
    setAddress(current => (current.path === next ? current : { path: next }));
  }, [dialog, start]);
  const go = useCallback(
    (next: string) => {
      if (!dialog && location.hash !== hashOf(next)) location.hash = hashOf(next);
      setAddress({ path: next });
    },
    [dialog],
  );

  useEffect(() => {
    const controller = new AbortController();
    const requested = address.path;
    setLoading(true);
    listFolder(requested || ".", controller.signal).then(
      found => {
        if (controller.signal.aborted) return;
        setListing(found);
        mark(found.chosen);
        setTerm("");
        setLoading(false);
        if (found.missing) toast(`Nothing is at ${found.missing}. This is the nearest folder above it.`, "info");
      },
      (error: Error) => {
        if (controller.signal.aborted) return;
        setLoading(false);
        toast(error.message);
      },
    );
    return () => controller.abort();
  }, [address]);

  const target = useMemo<Target | null>(() => {
    const item = listing?.entries.find(entry => entry.name === marked);
    return item ? { ...item, hidden, path: joinPath(path, item.name) } : null;
  }, [listing, marked, path, hidden]);
  const choice = target && (kind === "any" || kind === target.kind) ? target.path : kind === "file" ? null : listing?.path;
  const choose = useCallback(
    (item: PickerEntry) => {
      const next = joinPath(path, item.name);
      if (item.kind === "folder") go(next);
      else if (item.kind === "file" && dialog && kind !== "folder") dialog.close(next);
      else if (item.kind === "file" && !dialog) openLargePreview({ ...item, path: next, hidden }, go);
    },
    [dialog, go, hidden, kind, path],
  );

  useLayoutEffect(() => {
    rows.current?.closest(".dialog")?.classList.toggle("previewing", previewing);
    keepPreviewWanted(previewing);
  }, [dialog, previewing]);
  useLayoutEffect(() => {
    if (listing && rows.current) {
      rows.current.scrollTop = 0;
      rows.current.focus({ preventScroll: true });
    }
  }, [listing]);
  useLayoutEffect(() => {
    rows.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    if (!dialog && listing && location.hash.startsWith("#/data/explorer")) {
      lastPagePath = target?.kind === "file" ? target.path : listing.path;
      const hash = hashOf(lastPagePath);
      if (location.hash !== hash) history.replaceState(null, "", hash);
    }
  }, [dialog, listing, target]);

  const found = useMemo(() => {
    const search = term.trim().toLowerCase();
    const kept = listing?.entries.filter(item => (hidden || !item.hidden) && item.name.toLowerCase().includes(search)) ?? [];
    const direction = sort.down ? -1 : 1;
    const value = (item: PickerEntry) => (sort.key === "name" ? item.name.toLowerCase() : (item[sort.key] ?? -1));
    return kept.sort((a, b) => {
      if ((a.kind === "folder") !== (b.kind === "folder")) return a.kind === "folder" ? -1 : 1;
      return value(a) < value(b) ? -direction : value(a) > value(b) ? direction : 0;
    });
  }, [listing, term, hidden, sort]);
  const visible = found.slice(0, ROW_LIMIT);

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (!listing || event.metaKey || event.ctrlKey) return;
    const { key } = event;
    if (key === "Backspace" || (event.altKey && key === "ArrowUp")) {
      if (listing.parent) go(listing.parent);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      const at = visible.findIndex(item => item.name === marked);
      mark(visible[Math.max(0, Math.min(visible.length - 1, at + (key === "ArrowDown" ? 1 : -1)))]?.name ?? "");
    } else if (key === "Enter") {
      if (target?.kind === "folder") go(target.path);
      else if (dialog && choice) dialog.close(choice);
      else if (!dialog && target?.kind === "file") openLargePreview(target, go);
    } else if (key === " ") {
      if (target?.kind === "file") openLargePreview(target, go);
    } else if (key.length === 1) {
      const now = Date.now();
      const text = (now - typed.current.at < TYPE_AHEAD_MILLISECONDS ? typed.current.text : "") + key.toLowerCase();
      typed.current = { text, at: now };
      const match = visible.find(item => item.name.toLowerCase().startsWith(text));
      if (match) mark(match.name);
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <div className="pick-bar">
        <button
          className="btn plain small"
          type="button"
          title="Up one folder"
          disabled={!listing?.parent}
          onClick={() => listing?.parent && go(listing.parent)}
        >
          <Icon name="up" size={14} />
        </button>
        <Crumbs path={path} go={go} />
        <label className="search-input">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={term}
            placeholder="Filter this folder"
            aria-label="Filter this folder"
            autoComplete="off"
            spellCheck={false}
            onChange={event => setTerm(event.currentTarget.value)}
          />
        </label>
        <button type="button" className="mini-toggle" role="switch" aria-checked={hidden} onClick={() => setHidden(!hidden)}>
          <i className="switch" />
          <span>Hidden</span>
        </button>
        <button type="button" className="mini-toggle" role="switch" aria-checked={previewing} onClick={() => setPreview(!previewing)}>
          <i className="switch" />
          <span>Preview</span>
        </button>
      </div>
      <div className={`pick-main${previewing ? " previewing" : ""}${loading ? " loading" : ""}`}>
        <Places path={path} purpose={purpose} go={go} />
        <div className="pick-list">
          <div className="pick-columns">
            {COLUMNS.map(([key, label]) => (
              <button
                type="button"
                key={key}
                data-key={key}
                aria-sort={key !== sort.key ? "none" : sort.down ? "descending" : "ascending"}
                onClick={() => setSort({ key, down: sort.key === key && !sort.down })}
              >
                <span>{label}</span>
                <Icon name="down" size={12} />
              </button>
            ))}
          </div>
          <div className="pick-rows" role="listbox" tabIndex={0} aria-label="What this folder holds" ref={rows} onKeyDown={keyboard}>
            {!listing && loading && skeleton(6, "row").map((item, index) => <Fragment key={index}>{item}</Fragment>)}
            {listing?.problem ? (
              notice({ glyph: "lock", title: "This folder is closed", body: listing.problem })
            ) : (
              <>
                {listing &&
                  !found.length &&
                  notice({
                    glyph: term ? "search" : "folder",
                    title: term ? "Nothing here by that name" : "This folder is empty",
                    body: term
                      ? "Try another word, or clear the filter."
                      : !hidden && listing.entries.length
                        ? "It holds hidden files only. Switch Hidden on to see them."
                        : "",
                  })}
                {visible.map(item => (
                  <Row
                    key={item.name}
                    item={item}
                    selected={item.name === marked}
                    mark={mark}
                    choose={choose}
                    blocked={item.kind === "other" || (kind === "folder" && item.kind === "file")}
                  />
                ))}
                {(found.length > ROW_LIMIT || listing?.truncated) && (
                  <p className="pick-more">Showing the first {plural(visible.length, "name")}. Filter to find the rest.</p>
                )}
              </>
            )}
          </div>
        </div>
        {previewing && <Preview target={target} onOpen={go} />}
      </div>
      {dialog && (
        <footer className="pick-foot">
          <Icon name={kind === "file" ? "report" : "folder"} size={15} />
          <span className="pick-target" title={choice ?? ""}>
            {choice ? `‎${tildify(choice, state.boot.home)}` : "Pick a file from the list"}
          </span>
          <button className="btn plain" type="button" onClick={() => dialog.close()}>
            Cancel
          </button>
          <button className="btn primary" type="button" disabled={!choice} onClick={() => choice && dialog.close(choice)}>
            {choice && choice === path ? "Choose this folder" : "Choose"}
          </button>
        </footer>
      )}
    </>
  );
}
