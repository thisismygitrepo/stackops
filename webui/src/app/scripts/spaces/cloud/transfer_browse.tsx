import { Fragment, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "../../controls";
import { useProbe } from "../load";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { showDialog } from "../../overlays";
import { button, notice, skeleton } from "../../widgets";
import { plural } from "../../words";
import { lookThere } from "./transfer_api";
import { USUAL_PLACES, fromHome, joinPath, lastName, parentOf } from "./transfer_words";
type Listing = Pick<Wire.RemoteLook, "reached" | "kind" | "said" | "entries" | "path" | "home" | "truncated">;

const ROW_LIMIT = 600;
const TITLES = { any: "Choose a file or a folder", folder: "Choose a folder" };
const PLACE_GLYPHS: Record<string, string> = { "~": "home", "~/Desktop": "monitor", "~/Documents": "report", "~/Downloads": "download" };

type Props = { machine: string; wants: "any" | "folder"; start: string };
type Request = { path: string; previous?: Pick<Listing, "path" | "home"> };

export function openRemoteExplorer(props: Props) {
  return showDialog<string>({ label: `${TITLES[props.wants]} on ${props.machine}`, size: "explorer" }, close => (
    <Explorer {...props} close={close} />
  ));
}

function Explorer({ machine, wants, start, close }: Props & { close: (picked?: string) => void }) {
  const [query, setQuery] = useState<Request>({ path: start || "~" });
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [hidden, setHidden] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  const crumbs = useRef<HTMLElement>(null);
  const markedRow = useRef<HTMLDivElement>(null);
  const result = useProbe(query, 0, async ({ path, previous }, signal) => {
    let listing: Listing = await lookThere(machine, path);
    signal.throwIfAborted();
    let marked = "";
    if (!previous && listing.kind === "file") {
      marked = lastName(listing.path);
      listing = await lookThere(machine, parentOf(listing.path));
    } else if (!previous && listing.kind === "missing" && path !== "~") listing = await lookThere(machine, "~");
    return { listing, marked };
  });
  const listing = result?.data?.listing;
  const path = listing?.kind === "folder" ? listing.path : (query.previous?.path ?? listing?.path ?? "");
  const home = listing?.home || query.previous?.home || "";
  const shown = (text: string) => fromHome(text, home);
  const parts = path.split("/").filter(Boolean);
  const parent = parentOf(path);
  const term = search.trim().toLowerCase();
  const found = useMemo(
    () =>
      (listing?.entries ?? [])
        .filter(entry => (hidden || !entry.name.startsWith(".")) && entry.name.toLowerCase().includes(term))
        .sort((first, second) =>
          first.kind === second.kind ? first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) : first.kind === "folder" ? -1 : 1,
        ),
    [listing, hidden, term],
  );
  const visible = found.slice(0, ROW_LIMIT);
  const marked = selected ?? result?.data?.marked ?? "";
  const entry = visible.find(entry => entry.name === marked);
  const picked = listing?.kind !== "folder" ? null : entry && (wants === "any" || entry.kind === "folder") ? joinPath(path, entry.name) : path;
  const finish = () => {
    if (picked !== null) close(shown(picked));
  };
  useLayoutEffect(() => {
    if (crumbs.current) crumbs.current.scrollLeft = crumbs.current.scrollWidth;
    if (listing && !query.previous) rows.current?.focus({ preventScroll: true });
  }, [listing, query]);
  useLayoutEffect(() => {
    markedRow.current?.scrollIntoView({ block: "nearest" });
  }, [marked]);

  function open(next: string) {
    setSelected("");
    setSearch("");
    setQuery({ path: next, previous: { path, home } });
    if (rows.current) rows.current.scrollTop = 0;
  }
  function keyDown(event: KeyboardEvent) {
    if (!listing || event.metaKey || event.ctrlKey) return;
    const at = visible.findIndex(item => item.name === marked);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const offset = event.key === "ArrowDown" ? 1 : -1;
      setSelected(visible[Math.max(0, Math.min(visible.length - 1, at + offset))]?.name ?? "");
    } else if (event.key === "Enter") {
      if (entry?.kind === "folder") open(joinPath(path, marked));
      else finish();
    } else if (event.key === "Backspace" && parent) open(parent);
    else return;
    event.preventDefault();
  }

  function contents() {
    if (result?.error)
      return notice({
        glyph: "alert",
        title: machine + " did not answer",
        body: result.error.message,
        action: button({ label: "Try again", glyph: "refresh", onclick: () => setQuery({ ...query }) }),
      });
    if (!listing) return skeleton(6, "row");
    if (listing.kind !== "folder") {
      const closed = listing.kind === "closed";
      const title = !listing.reached
        ? `${machine} did not answer`
        : closed
          ? "This folder is closed"
          : listing.kind === "missing"
            ? "Nothing is there"
            : "This is not a folder";
      const body = !listing.reached
        ? listing.said || "Close this and check the machine again."
        : closed
          ? `The account this machine signs in with on ${machine} may not open it.`
          : "Pick a place on the left to go on from.";
      return notice({ glyph: closed ? "lock" : "alert", title, body });
    }
    if (!found.length)
      return notice({
        glyph: term ? "search" : "folder",
        title: term ? "Nothing here by that name" : "This folder is empty",
        body: term
          ? "Try another word, or clear the filter."
          : !hidden && listing.entries.length > 0
            ? "It holds hidden files only. Switch Hidden on to see them."
            : "",
      });
    return (
      <>
        {visible.map(item => {
          const blocked = wants === "folder" && item.kind === "file";
          const chosen = item.name === marked;
          return (
            <div
              key={item.name}
              className={`pick-row${item.name.startsWith(".") ? " faint" : ""}${blocked ? " blocked" : ""}`}
              ref={chosen ? markedRow : undefined}
              role="option"
              data-name={item.name}
              aria-selected={chosen}
              aria-disabled={blocked}
              onClick={() => setSelected(item.name)}
              onDoubleClick={() => {
                const target = joinPath(path, item.name);
                if (item.kind === "folder") open(target);
                else if (!blocked) close(shown(target));
              }}
            >
              {icon(item.kind === "folder" ? "folder" : "report", 17)}
              <strong title={item.name}>
                <span>{item.name}</span>
              </strong>
            </div>
          );
        })}
        {(listing.truncated || found.length > ROW_LIMIT) && (
          <p className="pick-more">
            Showing the first {plural(visible.length, "name")} of this folder. Type the path in the box for anything further down.
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <header className="pick-head">
        <h2>{TITLES[wants]}</h2>
        <p>{`On ${machine}, read over SSH one folder at a time. Double-click a folder to open it.`}</p>
      </header>
      <div className="pick-bar">
        {button({ glyph: "up", small: true, disabled: !parent, title: "Up one folder", onclick: () => open(parent) })}
        <nav className="pick-crumbs" aria-label="Folder" ref={crumbs}>
          <button type="button" title="/" onClick={() => open("/")}>
            {icon("server", 14)}
          </button>
          {parts.map((name, index) => (
            <Fragment key={index}>
              {icon("chevron", 12)}
              <button type="button" onClick={() => open("/" + parts.slice(0, index + 1).join("/"))}>
                {name}
              </button>
            </Fragment>
          ))}
        </nav>
        <Search label="Filter this folder" text={search} change={setSearch} />
        <button className="mini-toggle" type="button" role="switch" aria-checked={hidden} onClick={() => setHidden(!hidden)}>
          <i className="switch" />
          <span>Hidden</span>
        </button>
      </div>
      <div className="pick-main">
        <aside className="pick-places">
          <h3>On {machine}</h3>
          {[...USUAL_PLACES, ["/", "The whole machine"]].map(([place, label]) => (
            <button key={place} type="button" data-path={place} aria-current={shown(path) === place} onClick={() => open(place)}>
              {icon(PLACE_GLYPHS[place] ?? "server", 15)}
              <span>{label}</span>
            </button>
          ))}
        </aside>
        <div className="pick-list">
          <div
            ref={rows}
            className="pick-rows cloud-transfer-rows"
            role="listbox"
            tabIndex={0}
            aria-label="What this folder holds"
            onKeyDown={keyDown}
          >
            {contents()}
          </div>
        </div>
      </div>
      <footer className="pick-foot">
        {icon(wants === "folder" ? "folder" : "report", 15)}
        <span className="pick-target">{picked && "\u200e" + shown(picked)}</span>
        {button({ label: "Cancel", onclick: () => close() })}
        {button({ label: picked && picked === path ? "Choose this folder" : "Choose", tone: "primary", disabled: picked === null, onclick: finish })}
      </footer>
    </>
  );
}
