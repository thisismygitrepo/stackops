import { useEffect, useRef, useState } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { PathField } from "../../../path_picker/field";
import { field } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { countRepositories, shownPath } from "../words";

const TYPING_PAUSE_MILLISECONDS = 450;

interface Props {
  initial: string;
  view?: W.VersionsView;
  surface: React.RefObject<HTMLElement | null>;
  onPick: (path: string) => void;
}

export function Workspace({ initial, view, surface, onPick }: Props) {
  const [typed, setTyped] = useState<string>();
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function pick(path: string) {
    clearTimeout(timer.current);
    setTyped(shownPath(path));
    onPick(path);
  }
  const box = (
    <PathField
      label="Workspace"
      kind="folder"
      purpose="projects-versions"
      placeholder="The folder that holds the repositories"
      places
      value={typed ?? shownPath(view?.workspace || initial)}
      dropSurface={surface}
      folder={view?.exists ? view.workspace : ""}
      onInput={value => {
        clearTimeout(timer.current);
        setTyped(value);
        if (value.trim()) timer.current = window.setTimeout(() => onPick(value.trim()), TYPING_PAUSE_MILLISECONDS);
      }}
      onPick={pick}
    />
  );
  return (
    <section className="projects-versions-card projects-versions-workspace">
      {field("Workspace", box, "Versions are kept in a file named versions.json inside this folder.")}
      {view && (
        <>
          <p className={`projects-versions-where${view.exists ? "" : " bad"}`}>
            {view.exists ? (
              <>
                <span>
                  {icon("branch", 13)}
                  {view.repositories_now > 0 ? `${countRepositories(view.repositories_now)} here now` : "No repository right inside this folder"}
                </span>
                <span title={view.file}>
                  {icon("report", 13)}
                  {view.has_file && view.file_modified !== null
                    ? `Its versions file last changed ${relativeTime(view.file_modified)}`
                    : "No version saved here yet"}
                </span>
              </>
            ) : (
              <span>
                {icon("alert", 13)}There is no folder at {shownPath(view.workspace)}.
              </span>
            )}
          </p>
          {!!view.candidates.length && (
            <div className="projects-versions-others">
              <span className="dim">Other folders with registered repositories</span>
              {view.candidates.map(item => (
                <button type="button" key={item.path} className="chip-button" title={item.path} onClick={() => pick(item.path)}>
                  {icon("folder", 13)}
                  {shownPath(item.path)}
                  <b title={item.versions > 0 ? plural(item.versions, "saved version") : "No version saved there yet"}>{item.versions}</b>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
