import { useMemo } from "react";
import { useProbe } from "../load";
import type * as Wire from "../../../../api/contracts";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { lookAt } from "../../path_picker/api";
import { PathField } from "../../path_picker/field";
import { formatBytes, plural, relativeTime } from "../../words";

export const PURPOSE = "cloud-sync";
const TYPING_PAUSE_MILLISECONDS = 250;
export const shown = (path: string) => tildify(path, state.boot.home);

export function useLocal(typed: string, revision: number) {
  const key = useMemo(() => (typed.trim() ? { typed: typed.trim() } : null), [typed, revision]);
  const result = useProbe(key, TYPING_PAUSE_MILLISECONDS, key => lookAt(key.typed));
  const measure = result?.data;
  const found = measure && (measure.kind === "folder" || measure.kind === "missing") ? measure : null;
  const trouble = result?.error?.message || (measure && !found ? "A sync takes a folder, and this is not one." : "");
  return { found, trouble, loading: key !== null && !result };
}

function details(found: Wire.PathMeasure) {
  const most = found.capped ? "more than " : "";
  const facts =
    found.kind === "missing"
      ? "Not there yet. A sync that brings files here makes it."
      : [`${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, found.modified && `changed ${relativeTime(found.modified)}`]
          .filter(Boolean)
          .join(" · ");
  return (
    <div className="cloud-sync-found">
      <span className={`cloud-sync-found-glyph${found.kind === "missing" ? " fresh" : ""}`}>
        {icon(found.kind === "missing" ? "plus" : "folder", 20)}
      </span>
      <div className="cloud-sync-found-text">
        <strong>{found.name || found.path}</strong>
        <span>{facts}</span>
        <span className="dim" title={found.path}>{`\u200e${shown(found.path)}`}</span>
      </div>
    </div>
  );
}

type LocalProps = ReturnType<typeof useLocal> & { role: [string, string]; value: string; onInput: (text: string) => void };
export function LocalSide({ value, onInput, role, found, loading, trouble }: LocalProps) {
  return (
    <article className={found ? "cloud-sync-side set" : "cloud-sync-side"} data-place="local">
      <header className="cloud-sync-side-head">
        <span className="cloud-sync-side-glyph">{icon("monitor", 18)}</span>
        <div>
          <span className="overline">This computer</span>
          <strong>{state.boot.host}</strong>
        </div>
        <span className={"cloud-sync-role " + role[0]}>{role[1]}</span>
      </header>
      <PathField
        label="Folder on this computer"
        kind="folder"
        value={value}
        purpose={PURPOSE}
        placeholder="Type a folder, or pick one"
        places
        start="~/"
        remembers={false}
        onInput={onInput}
        folder={found?.kind === "folder" ? found.path : undefined}
      >
        {(loading || trouble) && <span className={"cloud-sync-status " + (trouble ? "bad" : "busy")}>{trouble || "Looking"}</span>}
      </PathField>
      {found && details(found)}
    </article>
  );
}
