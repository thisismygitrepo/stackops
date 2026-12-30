import { useRef, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { FileEntry } from "./file_page";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openPopover } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { button, iconButton } from "../../widgets";
import { CUSTOM, fileName, keyOfFile, verdictWords } from "./file_words";
import { mark } from "./tools_kit";
import { kindOf, placeLabel } from "./words";

const STEP_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 };

// The files the check is made on, each with how it stands, to pick one from: the person's own, the project's and its members', and any
// file added with the path picker. `onPick(file)` hears a pick, `onAdd(path)` a file to add and `onRemove(file)` one to take off the list.
function AddFile({ choose }: { choose(path: string): void }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const take = (path: string) => (path.trim() ? choose(path.trim()) : input.current?.focus());
  return (
    <div className="vault-file-add">
      <h3>Check another file</h3>
      <p>It is read where it is and checked the same way. Nothing is copied, and no value is read into the page.</p>
      <PathField
        ref={input}
        autoFocus
        value={text}
        onInput={setText}
        label="A vault file to check"
        kind="file"
        purpose="vault-check"
        placeholder="Type a path, or pick a file"
        places
        dropZone
        start={state.settings.workingDirectory}
        onPick={take}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.defaultPrevented) take(text);
        }}
      />
      <div className="dialog-actions">{button({ label: "Check it", glyph: "check", tone: "primary", small: true, onclick: () => take(text) })}</div>
    </div>
  );
}

export function Rail({
  files,
  entries,
  selected,
  onPick,
  onAdd,
  onRemove,
}: {
  files: Wire.VaultFileNamed[];
  entries: Map<string, FileEntry>;
  selected: string;
  onPick(file: Wire.VaultFileNamed): void;
  onAdd(path: string): void;
  onRemove(file: Wire.VaultFileNamed): void;
}) {
  function row(file: Wire.VaultFileNamed, entry: FileEntry, chosen: boolean) {
    const words = entry.failed
      ? { tone: "note", short: "Could not be checked" }
      : !entry.report
        ? { tone: "busy", short: "Checking" }
        : entry.busy
          ? { ...verdictWords(file, entry.report), tone: "busy" }
          : verdictWords(file, entry.report);
    const custom = file.name === CUSTOM;
    return (
      <div key={keyOfFile(file)} className={`vault-file-tab ${words.tone}`} data-key={keyOfFile(file)}>
        <button type="button" role="tab" aria-selected={chosen} tabIndex={chosen ? 0 : -1} title={file.path} onClick={() => onPick(file)}>
          {mark(words.tone)}
          <span className="vault-file-tab-text">
            <strong>{custom ? fileName(file) : placeLabel(file.name)}</strong>
            <span>{words.short}</span>
            {custom && <em>{`\u200e${tildify(file.path, state.boot.home)}`}</em>}
          </span>
          {!custom && icon(kindOf(file.name) === "user" ? "key" : "folder", 15)}
        </button>
        {custom && iconButton("close", `Take ${fileName(file)} off this list. The file itself is left alone.`, () => onRemove(file))}
      </div>
    );
  }

  return (
    <nav className="vault-file-rail" aria-label="Which file">
      <h2 className="overline">Files</h2>
      <div
        className="vault-file-rail-list"
        role="tablist"
        aria-label="Vault files"
        aria-orientation="vertical"
        onKeyDown={event => {
          const move = STEP_KEYS[event.key];
          if (!move) return;
          const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")];
          const at = tabs.findIndex(tab => tab === event.target);
          if (at < 0) return;
          event.preventDefault();
          const next = Math.max(0, Math.min(files.length - 1, at + move));
          onPick(files[next]);
          tabs[next].focus();
        }}
      >
        {files.map(file => row(file, entries.get(keyOfFile(file)) ?? {}, keyOfFile(file) === selected))}
      </div>
      {button({
        label: "Check another file",
        glyph: "plus",
        small: true,
        title: "Any vault file on this machine: a copy, a team's file, one you are about to bring in",
        onclick: event => {
          const popover = openPopover(
            event.currentTarget,
            <AddFile
              choose={path => {
                popover.close();
                onAdd(path);
              }}
            />,
            { align: "start" },
          );
        },
      })}
    </nav>
  );
}
