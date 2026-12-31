import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { Search } from "../../controls";
import { useProbe } from "../load";
import { icon } from "../../../../scripts/dom";
import { showDialog } from "../../overlays";
import { button, notice, skeleton, textBox } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { readFolder } from "./sync_api";
import { kindWord } from "./sync_words";
import { details, plainReason } from "./family";

const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const parentOf = (folder: string) => folder.slice(0, Math.max(folder.lastIndexOf("/"), 0));
const cleanName = (text: string) =>
  text
    .trim()
    .split("/")
    .map(part => part.trim())
    .filter(Boolean)
    .join("/");

// The folders of one cloud, to walk through and pick from. Looking changes nothing there. A folder that is not there yet can be named: the
// sync makes it. `start` is the folder it opens at. Resolves to the picked folder's path ("" is the top of the cloud), or null.

type Location = { cloud: string; kind: string; start: string };
export function openCloudBrowser(location: Location) {
  return showDialog<string>({ label: `Choose a folder in ${location.cloud}`, size: "cloud-sync-browser" }, close => (
    <Browser {...location} close={close} />
  ));
}

function Browser({ cloud, kind, start, close }: Location & { close: (path?: string) => void }) {
  const [query, setQuery] = useState({ folder: start });
  const { folder } = query;
  const [search, setSearch] = useState("");
  const [fresh, setFresh] = useState("");
  const crumbs = useRef<HTMLElement>(null);
  const result = useProbe(query, 0, ({ folder }, signal) => readFolder(cloud, folder, signal));
  const listing = result?.data;
  const term = search.trim().toLowerCase();
  const named = cleanName(fresh);
  const choice = named ? join(folder, named) : folder;
  const finish = () => {
    if (listing || named) close(choice);
  };
  const parts = folder.split("/").filter(Boolean);
  useLayoutEffect(() => {
    if (crumbs.current) crumbs.current.scrollLeft = crumbs.current.scrollWidth;
  }, [folder]);

  function open(folder: string) {
    setSearch("");
    setFresh("");
    setQuery({ folder });
  }

  function rows() {
    if (result?.error) {
      const reason = plainReason(result.error.message);
      return notice({
        glyph: "alert",
        tone: "bad",
        title: `${cloud} did not show this folder`,
        body: reason.words,
        action: (
          <div className="cloud-way-out">
            {details(reason.detail)}
            {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => open(folder) })}
          </div>
        ),
      });
    }
    if (!listing) return skeleton(5, "row");
    if (listing.missing)
      return notice({
        glyph: "plus",
        title: "This folder is not there yet",
        body: `Nothing is at ${cloud}:${folder}. Choose it all the same and the sync makes it, or go up and pick one that is there.`,
      });
    const shown = listing.entries.filter(entry => entry.name.toLowerCase().includes(term));
    return (
      <>
        {!shown.length &&
          notice({
            glyph: term ? "search" : "folder",
            title: term ? "Nothing here by that name" : "This folder is empty",
            body: term ? "Try another word, or clear the filter." : "It can still be chosen.",
          })}
        {shown.map(entry =>
          entry.folder ? (
            <button
              key={entry.name}
              className="cloud-sync-row"
              type="button"
              title={`Open ${entry.name}`}
              onClick={() => open(join(folder, entry.name))}
            >
              {icon("folder", 17)}
              <strong>{entry.name}</strong>
              <span className="dim">{entry.modified ? relativeTime(entry.modified) : ""}</span>
              {icon("chevron", 13)}
            </button>
          ) : (
            <div key={entry.name} className="cloud-sync-row file">
              {icon("report", 17)}
              <strong>{entry.name}</strong>
              <span className="dim num">{entry.size === null ? "" : formatBytes(entry.size)}</span>
            </div>
          ),
        )}
        {listing.cut && <p className="cloud-sync-more">{`Showing the first ${plural(listing.entries.length, "name")}. Filter to find the rest.`}</p>}
      </>
    );
  }

  return (
    <>
      <header className="cloud-sync-browser-head">
        <h2>{`Choose a folder in ${cloud}`}</h2>
        <p>{`${kindWord(kind)}. Looking through it changes nothing.`}</p>
      </header>
      <div className="cloud-sync-browser-bar">
        {button({ glyph: "up", disabled: !folder, small: true, title: "Up one folder", onclick: () => open(parentOf(folder)) })}
        <nav className="cloud-sync-crumbs" aria-label="Folder" ref={crumbs}>
          <button type="button" title={`The top of ${cloud}`} onClick={() => open("")}>
            {icon("globe", 14)}
            <span>{cloud}</span>
          </button>
          {parts.map((name, index) => (
            <Fragment key={index}>
              {icon("chevron", 12)}
              <button type="button" onClick={() => open(parts.slice(0, index + 1).join("/"))}>
                {name}
              </button>
            </Fragment>
          ))}
        </nav>
        <Search label="Filter this folder" text={search} change={setSearch} />
      </div>
      <div key={folder} className="cloud-sync-rows">
        {rows()}
      </div>
      <footer className="cloud-sync-browser-foot">
        <span className="cloud-sync-target-line">
          {icon("folder", 15)}
          <span className="cloud-sync-target" title={`${cloud}:${choice}`}>
            {choice ? `\u200e${cloud}:${choice}` : `The whole of ${cloud}`}
          </span>
        </span>
        <div className="cloud-sync-browser-choose">
          {textBox(fresh, {
            placeholder: "Or name a new folder here",
            "aria-label": "A new folder in the folder that is open",
            onChange: event => setFresh(event.target.value),
            onKeyDown: event => {
              if (event.key === "Enter") finish();
            },
          })}
          {button({ label: "Cancel", onclick: () => close() })}
          {button({ label: named ? "Choose the new folder" : "Choose this folder", tone: "primary", disabled: !listing && !named, onclick: finish })}
        </div>
      </footer>
    </>
  );
}
