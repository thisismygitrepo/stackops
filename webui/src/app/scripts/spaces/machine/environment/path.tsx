import { CopyValue } from "./copy";
import type { EnvironmentData } from "./model";
import { icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { pill } from "../../../widgets";
import { plural } from "../../../words";
import { PROGRAM_LIMIT, UNUSABLE } from "./words";

// The Program search path tab: the folders in lookup order. A folder opens to list its programs, and a search for a program shows the folders
// that hold a match with the matches under them, so it answers where a command comes from.
export function pathTab({ entries, winner }: EnvironmentData, opened: Set<string>, toggleOpen: (id: string) => void) {
  const unusable = entries.filter(entry => entry.state !== "directory").length;
  const duplicates = entries.filter(entry => entry.duplicateOf !== null).length;
  const shadowing = entries.filter(entry => entry.duplicateOf === null && entry.shadowed.size > 0);
  const shadowedTotal = shadowing.reduce((sum, entry) => sum + entry.shadowed.size, 0);
  const positionOf = (index: number) => index + 1;

  function programPill(entry: EnvironmentData["entries"][number], command: string) {
    if (!entry.shadowed.has(command))
      return (
        <span key={command} className="env-program" title="This folder is where the name is found">
          {command}
        </span>
      );
    const first = entries[winner.get(command)!];
    return (
      <span
        key={command}
        className="env-program shadowed"
        title={`Not reached. Folder ${positionOf(first.index)} comes first and holds the same name: ${first.path}`}
      >
        <span>{command}</span>
        <b>{`→ ${positionOf(first.index)}`}</b>
      </span>
    );
  }

  function entryRow(entry: EnvironmentData["entries"][number], terms: string[]) {
    const matching = terms.length > 0 ? entry.commands.filter(command => terms.every(term => command.toLowerCase().includes(term))) : [];
    const open = opened.has(String(entry.index));
    const shown = matching.length > 0 ? matching : open ? entry.commands : [];
    const shadowedCount = entry.duplicateOf === null ? entry.shadowed.size : 0;
    const standing =
      entry.duplicateOf !== null
        ? pill(`Same as ${positionOf(entry.duplicateOf)}`, "warn")
        : entry.state !== "directory"
          ? pill(UNUSABLE[entry.state], "warn")
          : null;
    const copy = <CopyValue text={entry.path} label="Copy the folder's path" />;
    const toggle = (
      <button
        className="env-entry-toggle"
        type="button"
        aria-expanded={open}
        disabled={entry.commands.length === 0}
        title={entry.commands.length === 0 ? "There are no programs to list here" : open ? "Hide its programs" : "List its programs"}
        onClick={() => toggleOpen(String(entry.index))}
      >
        <span className="env-order">{String(positionOf(entry.index))}</span>
        <code title={entry.path}>{tildify(entry.path, state.boot.home)}</code>
        {standing}
        <span className="spacer" />
        <span className="env-entry-count">
          {[plural(entry.commands.length, "program"), shadowedCount > 0 && `${shadowedCount.toLocaleString()} shadowed`].filter(Boolean).join(" · ")}
        </span>
        {icon("chevron", 13)}
      </button>
    );
    return (
      <li
        key={entry.index}
        className={`env-entry${open ? " open" : ""}${entry.duplicateOf !== null || entry.state !== "directory" ? " unusable" : ""}`}
      >
        <div className="env-entry-head">
          {toggle}
          {copy}
        </div>
        {shown.length > 0 && (
          <div className="env-programs">
            {shown.slice(0, PROGRAM_LIMIT).map(command => programPill(entry, command))}
            {shown.length > PROGRAM_LIMIT && (
              <span className="dim">{`and ${(shown.length - PROGRAM_LIMIT).toLocaleString()} more. Search to narrow them.`}</span>
            )}
          </div>
        )}
      </li>
    );
  }

  return {
    unit: "folder",
    total: entries.length,
    placeholder: "Find a program or a folder",
    emptyText: "No folder or program matches",
    tiles: [
      { glyph: "folder", hue: 252, label: "Folders", value: entries.length, note: "searched from the top" },
      { glyph: "terminal", hue: 165, label: "Programs", value: winner.size, note: "names that can be run" },
      {
        glyph: "eye",
        hue: 290,
        label: "Shadowed",
        value: shadowedTotal,
        note: shadowedTotal > 0 ? "an earlier folder has the name" : "no name is hidden",
      },
      {
        glyph: "alert",
        hue: 20,
        label: "Not usable",
        value: unusable + duplicates,
        note: unusable + duplicates > 0 ? `${unusable} cannot be searched · ${duplicates} listed twice` : "every folder counts",
      },
    ],
    chips: [
      { key: ":unusable", label: "Cannot be searched", count: unusable },
      { key: ":duplicate", label: "Listed twice", count: duplicates },
      { key: ":shadowing", label: "Has shadowed programs", count: shadowing.length },
    ].filter(chip => chip.count > 0),
    note: (
      <span>
        Folders are searched from the top, and the first one that holds a program wins. Open a folder to list its programs, or search for a program to
        see which folder it comes from.
      </span>
    ),
    rows(terms: string[], active: Set<string>) {
      return entries
        .filter(
          entry =>
            (!active.has(":unusable") || entry.state !== "directory") &&
            (!active.has(":duplicate") || entry.duplicateOf !== null) &&
            (!active.has(":shadowing") || (entry.duplicateOf === null && entry.shadowed.size > 0)) &&
            (terms.every(term => entry.pathText.includes(term)) ||
              entry.commands.some(command => terms.every(term => command.toLowerCase().includes(term)))),
        )
        .map(entry => entryRow(entry, terms));
    },
  };
}
