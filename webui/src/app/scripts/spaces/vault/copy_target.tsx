import { Children, useCallback, useEffect, useState } from "react";
import { useLookup } from "../../use_read";
import { type CopySource, fromOf, capital, fileWords } from "./copy_words";
import { icon, tildify } from "../../../../scripts/dom";
import { HttpError, state } from "../../../../scripts/state";
import { PathField } from "../../path_picker/field";
import { formatBytes, plural, relativeTime } from "../../words";
import { readTarget } from "./copy_api";
import { mark } from "./tools_kit";
import { olderServer } from "../../server_restart";

const CHECK_DELAY_MILLISECONDS = 300;
const NEW_FILE = "~/vault-copy.json";
// What can be done with a vault file that is already at the place, each with what becomes of what it holds.
const WAYS = [
  ["append", "plus", "Add to it", "Keeps what it holds. The chosen logins go in after."],
  ["overwrite", "refresh", "Replace it", "Removes what it holds. Only the chosen logins remain."],
];
const BLOCKS = {
  folder: (blocker: string) => `You are not allowed to write in ${blocker}. Choose another place.`,
  file: (blocker: string) => `You are not allowed to change ${blocker}. Choose another place.`,
  "not-folder": (blocker: string) => `${blocker} is a file, not a folder, so nothing can be put inside it. Choose another place.`,
};
const short = (path: string) => tildify(path, state.boot.home);

// Where the copy goes: a path to type or pick, the places most copies go to as shortcuts, and under it what stands at that place now and
// what the copy does there. `read()` gives the path, what the server found there, how a file already there is treated, and whether the copy
// can be made. With no `path` handed over the copy starts as a new file in the home folder, under a name nothing has yet.
export function useDestination(source: CopySource | undefined, initial: string, conflict: string, others: CopySource[]) {
  const [path, setPath] = useState(initial || NEW_FILE);
  const [choice, choose] = useState(conflict);
  const [suggestion, setSuggestion] = useState(!initial);
  const read = useCallback((path: string, signal: AbortSignal) => readTarget(fromOf(source!), path, signal), [source]);
  const { data: target, error, refresh, loading } = useLookup(source ? path.trim() : "", read, CHECK_DELAY_MILLISECONDS);
  function go(text: string, way: string, fresh: boolean) {
    setPath(text);
    setSuggestion(fresh);
    choose(way);
  }
  const type = (value: string) => go(value, "", false);
  const trouble =
    error instanceof HttpError && error.status === 404 && !error.payload
      ? olderServer()
      : (error?.message ?? (source && !path.trim() ? "Say where the copy goes." : ""));
  const offer = (label: string, place: string) => (
    <button className="vault-copy-offer" type="button" onClick={() => type(short(place))}>
      {icon("arrow", 13)}
      <span>{label}</span>
    </button>
  );
  const free = suggestion && target?.free_name && !target.listed ? target.free_name : "";
  useEffect(() => {
    if (free) type(short(free));
  }, [free]);

  function standing() {
    const line = (tone: string, text: string, ...extra: React.ReactNode[]) => (
      <>
        {mark(tone)}
        <div>
          <p>{text}</p>
          {Children.toArray(extra)}
        </div>
      </>
    );
    if (!source) return line("idle", "What happens at this place is shown once there is a file to copy from.");
    if (trouble) return line("bad", trouble);
    if (!target) return line("busy", "Looking at that place");
    const shown = short(target.path);
    const beside = target.free_name && offer(`Write a new file beside it instead, ${target.free_name.split(/[\\/]/).at(-1)}`, target.free_name);
    if (target.state === "same") return line("bad", "That is the file the logins are taken from. Choose another place.");
    if (target.state === "folder")
      return line("note", `${shown} is a folder. The copy needs a file name inside it.`, offer(`Use ${short(target.inside)}`, target.inside));
    if (target.block) return line("bad", BLOCKS[target.block](short(target.blocker)), target.block === "file" && beside);
    if (target.state === "free")
      return line(
        "good",
        `${target.listed ? `${capital(fileWords(target.listed))} is not there yet. The copy starts it` : `A new file is written at ${shown}`}.${target.makes ? ` The folder ${short(target.makes)} is made for it.` : ""} Only you can read it.`,
      );
    if (target.state === "other")
      return line(
        "warn",
        `A file that is not a vault file is already at ${shown} (${formatBytes(target.size)}, changed ${relativeTime(target.modified!)}). The copy replaces it.`,
        beside,
      );
    const there = target.listed
      ? `${capital(fileWords(target.listed))} holds ${plural(target.holds.length, "login")}`
      : `A vault file with ${plural(target.holds.length, "login")} is already at ${shown}`;
    if (!target.same_version)
      return line("warn", `${there}. It was written for another version of the vault, so nothing can be added to it. The copy replaces it.`, beside);
    const ways = (
      <div className="vault-copy-ways" role="group" aria-label="What the copy does to the file that is there">
        {WAYS.map(([id, glyph, title, effect], index) => (
          <button key={index} className="vault-copy-way" type="button" data-way={id} aria-pressed={choice === id} onClick={() => choose(id)}>
            {icon(glyph, 16)}
            <span>
              <strong>{title}</strong>
              <span>{effect}</span>
            </span>
          </button>
        ))}
      </div>
    );
    return line(
      choice === "overwrite" ? "warn" : choice === "append" ? "good" : "note",
      `${there}.${choice ? "" : " Say what the copy does to it."}`,
      ways,
      !target.listed && beside,
    );
  }

  const field = (
    <div className="vault-copy-target">
      <PathField
        value={path}
        placeholder="A file name, such as ~/vault-copy.json"
        label="Where the copy goes"
        fresh
        purpose="vault-copy"
        start="~/"
        onInput={type}
        onPick={type}
      />
      <div className="vault-copy-shortcuts">
        {others.map(file => (
          <button
            key={file.name}
            className="chip-button"
            type="button"
            title={short(file.path)}
            onClick={() => go(short(file.path), "append", false)}
          >
            {file.exists ? "Add to" : "Start"} {fileWords(file.name)}
          </button>
        ))}
        <button className="chip-button" type="button" title={NEW_FILE} onClick={() => go(NEW_FILE, "", true)}>
          A new file in your home folder
        </button>
      </div>
      <div className="vault-copy-standing" role="status">
        {standing()}
      </div>
    </div>
  );
  const found = target && !loading && !free ? target : null;
  const taken = found?.state === "vault" || found?.state === "other";
  const way = !taken ? "throw-error" : found.state === "vault" && found.same_version ? choice : "overwrite";
  const ready = Boolean(found && !found.block && (found.state === "free" || (taken && way !== "")));
  const why =
    trouble ||
    (!source
      ? "Choose the vault file to copy from."
      : !found
        ? "Looking at where the copy goes."
        : taken && !found.block && !way
          ? "Say whether the copy is added to the file that is there, or replaces it."
          : !ready
            ? "Choose another place for the copy."
            : "");
  return {
    path: path.trim(),
    shown: found ? short(found.path) : "",
    found,
    conflict: way,
    replaces: taken && way === "overwrite",
    ready,
    why,
    field,
    refresh,
    go,
  };
}
