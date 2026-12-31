import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import type { FrequentSuggestion, Suggestion } from "../../../api/contracts";
import { icon, tildify } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { Combo } from "../combo";
import { button } from "../widgets";
import { formatBytes, relativeTime } from "../words";
import { lookAt, noteRecentPath, readPlaces, recentPaths, suggestPaths } from "./api";
import { grabDropped, settleDrop, type DropCopy } from "./drop";
import { scoreMark } from "./places";

const QUICK_PLACES = ["working", "home", "desktop", "downloads"];
const RECENT_SHOWN = 3;
const FREQUENT_SHOWN = 3;
export const WANTED = { any: "a file or a folder", file: "a file", folder: "a folder" };
const DROP_WORDS = { any: "Drop a file or a folder here", file: "Drop a file here", folder: "Drop a folder here" };
const shown = (path: string) => tildify(path, state.boot.home);
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
const asFolder = (path: string) => `${path}${/[\\/]$/.test(path) ? "" : path.includes("\\") ? "\\" : "/"}`;

type PathPick = { by: "list" | "browse" | "place" | "recent" | "set" } | ({ by: "drop" } & DropCopy);
export interface PathOptions {
  ref?: React.Ref<HTMLInputElement>;
  folder?: string;
  dropSurface?: React.RefObject<HTMLElement | null>;
  autoFocus?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  children?: React.ReactNode;
  label: string;
  kind?: keyof typeof WANTED;
  value?: string;
  purpose?: string;
  placeholder?: string;
  glyph?: string;
  emptyText?: string;
  fresh?: boolean;
  places?: boolean;
  omitPlaces?: readonly string[];
  dropZone?: boolean;
  start?: string;
  base?: string;
  remembers?: boolean;
  opensOnArrival?: boolean;
  onInput?: (text: string) => void;
  onPick?: (path: string, how: PathPick) => void | Promise<void>;
}

// One line of the list under the box. A folder visited often comes with its score and says where it is, since it can be anywhere.
function rowOf(entry: Suggestion | FrequentSuggestion) {
  const often = "score" in entry;
  const facts = [entry.size !== null && formatBytes(entry.size), entry.modified !== null && relativeTime(entry.modified)].filter(Boolean).join(" · ");
  return {
    value: entry.value,
    label: entry.kind === "folder" && !entry.note ? `${entry.name}/` : entry.name,
    keepOpen: entry.kind === "folder",
    hint: entry.note || facts,
    lead: icon(often ? "bolt" : entry.kind === "folder" ? "folder" : "report", 16),
    trail: often && scoreMark(entry.score),
  };
}

export function PathField({
  ref,
  onKeyDown,
  dropSurface,
  autoFocus,
  children,
  folder: seen = "",
  label,
  kind = "any",
  value,
  purpose = "",
  placeholder,
  glyph,
  emptyText = "Nothing here by that name",
  fresh = false,
  places = false,
  omitPlaces = [],
  dropZone = false,
  start = "",
  base,
  remembers = true,
  opensOnArrival,
  onInput,
  onPick,
}: PathOptions) {
  const input = useRef<HTMLInputElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState({ tone: "", text: "" });
  const [quick, setQuick] = useState<Awaited<ReturnType<typeof readPlaces>>>();
  useEffect(() => {
    if (!places) return;
    let active = true;
    readPlaces().then(
      found => {
        if (active) setQuick(found);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [places]);
  const say = (tone: string, text: string) => setStatus({ tone, text });
  const recent = recentPaths(purpose).slice(0, RECENT_SHOWN);
  const current = value ?? text;
  const combo = (
    <Combo
      ref={input}
      autoFocus={autoFocus}
      opensOnArrival={opensOnArrival}
      showsEnd
      onKeyDown={onKeyDown}
      {...{
        value: current,
        label,
        placeholder: placeholder ?? `Type a path, or pick ${WANTED[kind]}`,
        glyph: glyph ?? (kind === "file" ? "report" : "folder"),
        emptyText,
        // An empty box offers where to start: the last picks, the working folder, the home folder, the disks and the folders visited most.
        suggest: async typed => [
          ...(typed.trim() === ""
            ? recent.map(path => ({ value: path, label: lastName(path), hint: `Picked before · ${shown(path)}`, lead: icon("clock", 16) }))
            : []),
          ...(await suggestPaths(typed, kind, base).catch(() => ({ entries: [] }))).entries.map(rowOf),
        ],
        onInput: typed => {
          say("", "");
          setText(typed);
          onInput?.(typed);
        },
        onPick: option => {
          say("", "");
          setText(option.value);
          if (onPick) onPick(option.value, { by: "list" });
          else onInput?.(option.value);
        },
      }}
    />
  );
  const browse = button({ label: "Browse", glyph: "search", title: `Walk through the folders of ${state.boot.host}`, onclick: () => explore() });

  function set(path: string, how: PathPick = { by: "set" }) {
    setText(path);
    if (remembers && purpose && (how.by === "browse" || how.by === "drop")) noteRecentPath(purpose, path);
    return onPick ? onPick(path, how) : onInput?.(path);
  }

  // A folder as the place for something new: the box then waits for the name to be typed after it.
  async function into(folder: string, by: "place" | "browse") {
    await set(asFolder(folder), { by });
    input.current?.focus();
  }

  async function explore(from = current.trim() || seen || start) {
    const { openExplorer } = await import("./explorer");
    const picked = await openExplorer({ kind, start: from, purpose });
    if (picked === null) return;
    say("", "");
    if (fresh && (await lookAt(picked).catch(() => ({ kind: "" }))).kind === "folder") await into(picked, "browse");
    else await set(picked, { by: "browse" });
  }

  // A place is a pick in itself where a folder is wanted. Where a file is, it is where the explorer opens.
  const usePlace = (path: string) => (fresh ? into(path, "place") : kind === "file" ? explore(path) : set(path, { by: "place" }));

  async function take(dropped: ReturnType<typeof grabDropped>) {
    setBusy(true);
    try {
      const settled = await settleDrop(dropped, {
        kind,
        hints: [seen, ...recentPaths(purpose)].filter(Boolean),
        say: (text: string) => say("busy", text),
      });
      say(
        settled.copied ? "info" : "",
        settled.copied ? `Copied to ${shown(settled.path)}, since the original was not found on ${state.boot.host}.` : "",
      );
      await set(settled.path, { by: "drop", ...settled });
    } catch (error) {
      say("bad", error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  }

  const accept = useEffectEvent(take);
  useEffect(() => {
    const surface = dropSurface?.current ?? holder.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let depth = 0;
    const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.some(type => type === "Files" || type === "text/uri-list");
    surface.addEventListener(
      "dragenter",
      event => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        depth++;
        setOver(true);
      },
      { signal },
    );
    surface.addEventListener(
      "dragover",
      event => {
        if (!event.dataTransfer || !holdsFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      },
      { signal },
    );
    surface.addEventListener(
      "dragleave",
      () => {
        if ((depth = Math.max(0, depth - 1)) === 0) setOver(false);
      },
      { signal },
    );
    surface.addEventListener(
      "drop",
      event => {
        if (!holdsFiles(event) || !event.dataTransfer) return;
        event.preventDefault();
        event.stopPropagation();
        depth = 0;
        setOver(false);
        void accept(grabDropped(event.dataTransfer));
      },
      { signal },
    );
    return () => controller.abort();
  }, [dropSurface]);
  const chip = (text: string, glyph: string, title: string, onclick: () => void) => (
    <button type="button" key={glyph + title} className="pick-chip" title={title} onClick={onclick}>
      {icon(glyph, 13)}
      <span>{text}</span>
    </button>
  );
  return (
    <div
      ref={holder}
      className={["pick", busy && "busy", over && "over"].filter(Boolean).join(" ")}
      data-kind={kind}
      onPaste={event => {
        if (!event.clipboardData.files.length) return;
        event.preventDefault();
        void take(grabDropped(event.clipboardData));
      }}
    >
      <div className="pick-line">
        {combo}
        {browse}
      </div>
      {places && quick && (
        <div className="pick-quick">
          {quick.places
            .filter(place => QUICK_PLACES.includes(place.id) && !omitPlaces.includes(place.id))
            .map(place => chip(place.label, "folder", place.path, () => usePlace(place.path)))}
          {recent.map(path => chip(lastName(path), "clock", "Picked before: " + path, () => set(path, { by: "recent" })))}
          {quick.frequent
            .filter(folder => !recent.includes(folder.path))
            .slice(0, FREQUENT_SHOWN)
            .map(folder => chip(folder.label, "bolt", "Visited often: " + folder.path, () => usePlace(folder.path)))}
        </div>
      )}
      {dropZone && (
        <div className="pick-drop">
          {icon("download", 16)}
          <span>{DROP_WORDS[kind]}, or paste one into the box</span>
        </div>
      )}
      {status.text && (
        <p className={"pick-status " + status.tone}>
          {status.tone === "busy" ? <i className="ring" /> : icon(status.tone === "bad" ? "alert" : "info", 14)}
          <span>{status.text}</span>
        </p>
      )}
      {children}
    </div>
  );
}
