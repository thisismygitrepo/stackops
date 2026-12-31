import { Fragment, useRef, useState } from "react";
import { Search } from "../../controls";
import { useProbe } from "../load";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, glyphTile, iconButton, notice, skeleton, textBox } from "../../widgets";
import { plural } from "../../words";
import { listFolder } from "./copy_api";
import { rowOf, type RowOptions } from "./copy_rows";
import { joinRemote, kindWords, type CopyOptions, type CopyWay } from "./copy_words";
import { details, plainReason } from "./family";

const ROW_LIMIT = 200;
const FILTER_FROM = 9;

const CACHE_LIMIT = 12;
type Query = { remote: string; base: string; names: string[]; fresh?: boolean };

export function useRemote({ start, cloud, active }: CopyOptions) {
  const kept = useRef(new Map<string, Wire.RemoteListing>());
  const [query, setQuery] = useState<Query>({ remote: start.remote, base: start.folder, names: [] });
  const { remote } = query;
  const result = useProbe(active ? query : null, 0, async ({ remote, base, names, fresh }, signal) => {
    // Walk through the existing prefix of a typed path before proposing any new folders.
    for (;;) {
      const key = remote + "\n" + base;
      const cached = !fresh && kept.current.get(key);
      const listing = cached || (await listFolder(remote, base, signal));
      signal.throwIfAborted();
      if (!cached) {
        if (kept.current.size >= CACHE_LIMIT) kept.current.delete(kept.current.keys().next().value!);
        kept.current.set(key, listing);
      }
      if (!names.length || !listing.entries.some(entry => entry.kind === "folder" && entry.name === names[0])) {
        return { base, added: names, listing };
      }
      base = joinRemote(base, names[0]);
      names = names.slice(1);
    }
  });
  const base = result?.data?.base ?? query.base;
  const added = result?.data?.added ?? [];
  const folder = [base, ...added].filter(Boolean).join("/");
  const place = {
    remote,
    folder,
    kind: cloud.remotes.find(item => item.name === remote)?.kind ?? "",
    entries: added.length ? [] : (result?.data?.listing.entries ?? null),
    fresh: added.length > 0,
    problem: result?.error,
  };
  const open = (remote: string, base: string, fresh?: boolean) => setQuery({ remote, base, names: [], fresh });
  return { query, open, add: (names: string[]) => setQuery({ remote, base, names }), base, added, place, capped: result?.data?.listing.capped };
}

type Props = {
  way: CopyWay;
  browser: ReturnType<typeof useRemote>;
  cloud: Wire.CopyState;
  marked?: string;
  picked?: Wire.CloudCopyListingRemoteEntry | null;
  onPick?: (item: Wire.CloudCopyListingRemoteEntry | null) => void;
};
export function RemoteBrowser({ way, cloud, browser, marked = "", picked = null, onPick }: Props) {
  const {
    place: { remote, entries, problem },
    open,
    base,
    added,
    capped,
    add,
  } = browser;
  const { remotes } = cloud;
  const [search, setSearch] = useState("");
  const [namer, setNamer] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const term = search.trim().toLowerCase();
  const all = entries ?? [];
  const folders = all.filter(entry => entry.kind === "folder").length;
  const loading = entries === null && !problem;
  const count = loading
    ? "Asking the cloud…"
    : problem || added.length > 0 || all.length === 0
      ? ""
      : [folders > 0 && plural(folders, "folder"), all.length > folders && plural(all.length - folders, "file"), capped && "and more"]
          .filter(Boolean)
          .join(" · ");

  function addFolder() {
    const names = (namer ?? "")
      .split("/")
      .map(name => name.trim())
      .filter(name => name && name !== "." && name !== "..");
    setNamer(null);
    if (names.length) add([...added, ...names]);
  }
  function accounts() {
    const text = (item: Wire.RemoteView) => (
      <span className="cloud-copy-account-text">
        <strong>
          <span>{item.name}</span>
          {item.name === cloud.chosen && remotes.length > 1 && <em title="The cloud StackOps uses when none is named">Usual</em>}
        </strong>
        <span>{kindWords(item.kind)}</span>
      </span>
    );
    if (remotes.length === 1)
      return (
        <div className="cloud-copy-account only">
          {glyphTile("globe", 200, 34)}
          {text(remotes[0])}
        </div>
      );
    return remotes.map(item => (
      <button
        key={item.name}
        className="cloud-copy-account"
        type="button"
        title={item.name}
        aria-pressed={item.name === remote}
        onClick={() => item.name !== remote && open(item.name, "")}
      >
        <i className="cloud-copy-dot" />
        {text(item)}
      </button>
    ));
  }
  function path() {
    const parts = base.split("/").filter(Boolean);
    const steps = [
      { label: remote, go: () => open(remote, "") },
      ...parts.map((name, index) => ({ label: name, go: () => open(remote, parts.slice(0, index + 1).join("/")) })),
      ...added.map((name, index) => ({ label: name, fresh: true, go: () => add(added.slice(0, index + 1)) })),
    ];
    const crumb = (step: { label: string; fresh?: boolean; go: () => void }, last: boolean) =>
      last ? (
        <span className={`cloud-copy-crumb here${step.fresh ? " fresh" : ""}`} aria-current="location">
          {step.label}
        </span>
      ) : (
        <button className={`cloud-copy-crumb${step.fresh ? " fresh" : ""}`} type="button" onClick={step.go}>
          {step.label}
        </button>
      );
    return (
      <nav className="cloud-copy-crumbs" aria-label="Folder in the cloud">
        {icon("globe", 14)}
        {steps.map((step, index) => (
          <Fragment key={index}>
            {index > 0 && icon("chevron", 12)}
            {crumb(step, index === steps.length - 1)}
          </Fragment>
        ))}
      </nav>
    );
  }

  function list() {
    if (problem) {
      const top = base !== "" && button({ label: "Go to the top folder", small: true, tone: "ghost", onclick: () => open(remote, "") });
      const reason = plainReason(problem.message);
      return notice({
        glyph: "alert",
        tone: "bad",
        title: "This folder did not load",
        body: reason.words,
        action: (
          <div className="dialog-actions">
            {reason.detail && <div className="cloud-copy-problem-detail">{details(reason.detail)}</div>}
            {top}
            {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => open(remote, base, true) })}
          </div>
        ),
      });
    }
    if (added.length > 0)
      return (
        <p className="cloud-copy-list-note fresh">
          {icon("plus", 15)}
          <span>{`${added.length > 1 ? "These folders are" : "This folder is"} not in ${remote} yet. The upload makes ${added.length > 1 ? "them" : "it"}.`}</span>
        </p>
      );
    if (entries === null) return skeleton(3, "row");
    if (all.length === 0)
      return (
        <p className="cloud-copy-list-note">
          {icon("folder", 15)}
          <span>
            {way === "upload"
              ? "This folder is empty. What you send is the first thing in it."
              : "This folder is empty, so there is nothing here to download."}
          </span>
        </p>
      );
    const rows = all.filter(entry => term === "" || entry.name.toLowerCase().includes(term));
    if (rows.length === 0)
      return (
        <p className="cloud-copy-list-note">
          {icon("search", 15)}
          <span>Nothing in this folder has that in its name.</span>
        </p>
      );
    const shown = showAll ? rows : rows.slice(0, ROW_LIMIT);

    const context: RowOptions = {
      way,
      term,
      marked,
      picked,
      onEnter: entry => open(remote, joinRemote(base, entry.name)),
      onPick: entry => onPick?.(picked?.name === entry.name ? null : entry),
    };
    const more = shown.length < rows.length && (
      <li className="cloud-copy-more">
        {button({ label: `Show all ${rows.length.toLocaleString()}`, small: true, onclick: () => setShowAll(true) })}
      </li>
    );
    return (
      <ul className="cloud-copy-rows">
        {shown.map(entry => rowOf(entry, context))}
        {more}
      </ul>
    );
  }

  return (
    <div className={loading ? "cloud-copy-remote loading" : "cloud-copy-remote"}>
      <div className="cloud-copy-accounts" role="group" aria-label="Cloud account">
        {accounts()}
      </div>
      <div className="cloud-copy-box">
        <div className="cloud-copy-box-head">
          {path()}
          <span className="cloud-copy-count">{count}</span>
          {namer === null && (
            <div className="cloud-copy-box-actions">
              {way === "upload" &&
                button({
                  label: "New folder",
                  glyph: "plus",
                  small: true,
                  tone: "ghost",
                  disabled: !entries,
                  title: "Name a folder that is not there yet. The upload makes it.",
                  onclick: () => setNamer(""),
                })}
              {iconButton("refresh", "Ask the cloud again", () => open(remote, base, true))}
            </div>
          )}
        </div>
        {namer !== null && (
          <div className="cloud-copy-naming">
            {textBox(namer, {
              placeholder: "Name of the new folder",
              "aria-label": "Name of the new folder",
              autoFocus: true,
              onChange: event => setNamer(event.target.value),
              onKeyDown: event => {
                if (event.key !== "Enter" && event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                if (event.key === "Enter") addFolder();
                else setNamer(null);
              },
            })}
            {button({ label: "Add", small: true, tone: "primary", onclick: addFolder })}
            {button({ label: "Cancel", small: true, tone: "ghost", onclick: () => setNamer(null) })}
          </div>
        )}
        <div className="cloud-copy-box-tools">
          {all.length >= FILTER_FROM && (
            <Search
              label="Filter this folder"
              text={search}
              change={term => {
                setSearch(term);
                setShowAll(false);
              }}
            />
          )}
        </div>
        <div className="cloud-copy-list">{list()}</div>
        {way === "download" && (
          <p className="cloud-copy-box-foot">Press a folder to open it, or its circle to take the whole folder.</p>
        )}
      </div>
    </div>
  );
}
