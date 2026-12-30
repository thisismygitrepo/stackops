import { useEffect, useEffectEvent, useState } from "react";
import type { PathMeasure } from "../../../api/contracts";
import { icon, tildify, toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { button } from "../widgets";
import { formatBytes, plural, relativeTime } from "../words";
import { lookAt, removeDrop } from "./api";
import { WANTED, PathField, type PathOptions } from "./field";

const TYPING_PAUSE_MILLISECONDS = 250;
const shown = (path: string) => tildify(path, state.boot.home);

function measureWords(found: PathMeasure) {
  const changed = found.modified ? `changed ${relativeTime(found.modified)}` : "";
  if (found.kind === "file") return ["File", formatBytes(found.size), changed].filter(Boolean).join(" · ");
  const most = found.capped ? "more than " : "";
  return ["Folder", `${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, changed].filter(Boolean).join(" · ");
}

type PickerProps = Pick<PathOptions, "label" | "kind" | "value" | "purpose" | "placeholder" | "dropSurface"> & {
  onChange?: (value: PathMeasure | null) => void;
};
export function PathPicker({ kind = "any", value = "", onChange, ...props }: PickerProps) {
  const [entry, setEntry] = useState({ text: value, typed: false, batch: "" });
  const [found, setFound] = useState<PathMeasure | null>(null);
  const [folder, setFolder] = useState("");
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const notify = useEffectEvent((next: PathMeasure | null) => onChange?.(next));
  useEffect(() => {
    setEntry(old => (old.text === value ? old : { text: value, typed: false, batch: "" }));
  }, [value]);
  useEffect(() => {
    let active = true;
    const typed = entry.text.trim();
    setFound(null);
    notify(null);
    setProblem("");
    setLoading(!!typed);
    if (!typed) return;
    const settle = (next: PathMeasure | null, text: string) => {
      if (!active) return;
      setFound(next);
      notify(next);
      setProblem(text);
      setLoading(false);
    };
    const timer = setTimeout(
      async () => {
        try {
          const measure = await lookAt(typed);
          if (!active) return;
          if (measure.kind === "folder") setFolder(measure.path);
          if (measure.kind === "missing") settle(null, "Nothing is at " + shown(measure.path) + ".");
          else if (measure.kind === "other" || (kind !== "any" && measure.kind !== kind))
            settle(
              null,
              "This takes " +
                WANTED[kind] +
                ", and that is " +
                (measure.kind === "other" ? "neither a file nor a folder" : WANTED[measure.kind]) +
                ".",
            );
          else settle(measure, "");
        } catch (error) {
          settle(null, error instanceof Error ? error.message : String(error));
        }
      },
      entry.typed ? TYPING_PAUSE_MILLISECONDS : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [entry, kind]);
  const clear = () => setEntry({ text: "", typed: false, batch: "" });
  return (
    <PathField
      {...props}
      places
      dropZone
      remembers={false}
      value={entry.text}
      kind={kind}
      folder={folder}
      onInput={text => setEntry({ text, typed: true, batch: "" })}
      onPick={(text, how) => setEntry({ text, typed: false, batch: how.by === "drop" && how.copied ? how.batch : "" })}
    >
      {loading && (
        <p className="pick-status busy">
          <i className="ring" />
          Looking
        </p>
      )}
      {problem && (
        <p className="pick-status bad">
          {icon("alert", 14)}
          {problem}
        </p>
      )}
      {found && (
        <div className="pick-found">
          <span className="pick-found-glyph">{icon(found.kind === "folder" ? "folder" : "report", 20)}</span>
          <div className="pick-found-text">
            <strong>
              <span>{found.name || found.path}</span>
              {entry.batch && <em>A copy</em>}
            </strong>
            <span>{measureWords(found)}</span>
            <span className="dim" title={found.path}>
              {entry.batch ? "Copied to " + shown(found.path) + ", since the original was not found on " + state.boot.host : shown(found.path)}
            </span>
          </div>
          {entry.batch &&
            button({
              label: "Remove the copy",
              glyph: "trash",
              small: true,
              tone: "ghost",
              onclick: () => removeDrop(entry.batch).then(clear, (error: Error) => toast(error.message)),
            })}
          {button({ label: "Clear", small: true, tone: "ghost", onclick: clear })}
        </div>
      )}
    </PathField>
  );
}
