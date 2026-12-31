import { useState } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { emojiTile, sectionHead } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { contentMarks, installerFacts, nextStep, sizeWords } from "./facts";
import { describeTarget } from "./words";

// The installers already in the folder the job on show writes to: archives that were built and folders that were downloaded, newest first.
// A row opens to the same facts a finished run shows, so an installer made last week reads like one made a minute ago.

function Row({ installer }: { installer: Wire.InstallerView }) {
  const [expanded, setExpanded] = useState(false);
  const made = describeTarget(installer.target);
  return (
    <div className="stackops-offline-shelf-item">
      <button className="stackops-offline-shelf-row" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {emojiTile(made.emoji, installer.target, 38)}
        <span className="stackops-offline-shelf-text">
          <strong>{`${made.label} · ${installer.kind === "archive" ? "archive" : "unpacked folder"}`}</strong>
          <span>{`${sizeWords(installer)} · written ${relativeTime(installer.written_at)}`}</span>
        </span>
        <span className="stackops-offline-shelf-marks">{contentMarks(installer)}</span>
        {icon("down", 15)}
      </button>
      {expanded && (
        <div className="stackops-offline-shelf-facts">
          {installerFacts(installer)}
          <p className="stackops-offline-next">
            {icon("arrow", 14)}
            <span>{nextStep(installer)}</span>
          </p>
        </div>
      )}
    </div>
  );
}

export function Shelf({ found }: { found: Wire.InstallersView | null }) {
  if (!found || found.kind === "other" || found.installers.length === 0) return null;
  const { installers } = found;
  return (
    <section className="stackops-offline-shelf">
      {sectionHead("Already in that folder", <span className="count">{plural(installers.length, "installer")}</span>)}
      <span className="stackops-offline-shelf-where">{tildify(found.folder, state.boot.home)}</span>
      <div className="stackops-offline-shelf-list">
        {installers.map(installer => (
          <Row key={installer.path} installer={installer} />
        ))}
      </div>
    </section>
  );
}
