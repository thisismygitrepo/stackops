import { useState, useEffect } from "react";
import { icon, tildify } from "../../../../../scripts/dom";
import { asError, state } from "../../../../../scripts/state";
import { lookAt, noteRecentPath } from "../../../path_picker/api";
import { PathField } from "../../../path_picker/field";

const TYPING_PAUSE_MILLISECONDS = 250;
const short = (path: string) => tildify(path, state.boot.home);
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

// The folder a path lies in. A file straight under a root keeps the root's own separator.
function folderOf(path: string) {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const folder = path.slice(0, cut);
  return folder === "" || /^[A-Za-z]:$/.test(folder) ? path.slice(0, cut + 1) : folder;
}

type Location = { path: string; state: "new" | "nofolder"; folder: string } | { path: string; state: "file" | "folder" | "other" } | null;
export function useSaveTarget(purpose: string, suggested: string, value: string | undefined) {
  const [custom, setCustom] = useState<string | undefined>(value || undefined);
  const input = custom ?? suggested;
  const typed = input.trim();
  function set(path: string) {
    setCustom(path === suggested ? undefined : path);
  }
  const [result, setResult] = useState<{ typed: string; found: Location; trouble: string }>();
  const [revision, refresh] = useState(0);
  const found = result?.typed === typed ? result.found : null;
  const trouble = result?.typed === typed ? result.trouble : "";
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const at = await lookAt(typed);
        if (!current) return;
        if (at.kind === "missing") {
          const parent = await lookAt(folderOf(at.path));
          if (!current) return;
          setResult({ typed, found: { path: at.path, state: parent.kind === "folder" ? "new" : "nofolder", folder: parent.path }, trouble: "" });
        } else setResult({ typed, found: { path: at.path, state: at.kind === "file" || at.kind === "folder" ? at.kind : "other" }, trouble: "" });
      } catch (cause) {
        const error = asError(cause);
        if (!current) return;
        setResult({ typed, found: null, trouble: error.message });
      }
    }, TYPING_PAUSE_MILLISECONDS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed, revision]);
  function status() {
    const say = (tone: string, message: string, extra?: React.ReactNode) => (
      <p className={"stackops-explore-standing " + tone} role="status">
        {tone === "busy" ? <i className="ring" /> : icon(tone === "good" ? "check" : tone === "" ? "info" : "alert", 14)}
        <span>{message}</span>
        {extra}
      </p>
    );
    if (trouble) return say("bad", "That place could not be looked at. Type it again, or pick it with Browse.");
    if (typed === "") return say("", "Type where the file goes, or pick a folder and add a name.");
    if (!found) return say("busy", "Looking at that place");
    if (found.state === "new") return say("good", `A new file, ${short(found.path)}.`);
    if (found.state === "file") return say("warn", `${short(found.path)} is there already. Writing replaces it.`);
    if (found.state === "nofolder") return say("bad", `The folder ${short(found.folder)} is not there. Pick one that is.`);
    if (found.state === "other") return say("bad", "That is neither a file nor a folder.");
    const inside = `${found.path}${/[\\/]$/.test(found.path) ? "" : found.path.includes("\\") ? "\\" : "/"}${lastName(suggested)}`;
    return say(
      "warn",
      `${short(found.path)} is a folder. The file needs a name inside it.`,
      <button className="link" type="button" onClick={() => set(short(inside))}>{`Use ${short(inside)}`}</button>,
    );
  }

  const field = (
    <div className="field">
      <span className="field-label">
        <span>Where to save it</span>
      </span>
      <div className="stackops-explore-target">
        <PathField
          label="Where to save it"
          kind="file"
          fresh
          purpose={purpose}
          start="~/"
          value={input}
          placeholder={"A file name, such as " + suggested}
          emptyText="Nothing to suggest"
          onInput={set}
          onPick={set}
        />
        {status()}
      </div>
    </div>
  );
  return {
    field,
    target: found && (found.state === "file" || found.state === "new") ? { path: found.path, replaces: found.state === "file" } : null,
    written(path: string) {
      noteRecentPath(purpose, path);
      setResult(undefined);
      refresh(v => v + 1);
    },
  };
}
