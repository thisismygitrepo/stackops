import { useState } from "react";
import { icon } from "../../../../scripts/dom";
import { field } from "../../widgets";

type Choice = { cloudPath: string; link: string; whole: boolean; note: string | null };

// The rarely changed parts of a backup, folded away under the rest of the sheet: where in the cloud it is kept, its share link, how its path
// is written down, and its note. `startOpen` opens the fold for an entry that already uses one of them.
export function MoreFields({ choice, patch, startOpen }: { choice: Choice; patch(changes: Partial<Choice>): void; startOpen: boolean }) {
  const [expanded, toggle] = useState(startOpen);
  return (
    <div className="more">
      <button className="more-toggle" type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        {icon("sliders", 15)}
        <span>More options</span>
        {icon("down", 14)}
      </button>
      <div className={"more-body" + (expanded ? " open" : "")} inert={!expanded}>
        <div className="fields">
          {field(
            "Place in the cloud",
            <input
              className="text-input"
              value={choice.cloudPath}
              placeholder="Default: the same place as on this machine"
              aria-label="Place in the cloud"
              autoComplete="off"
              spellCheck={false}
              onChange={event => patch({ cloudPath: event.target.value })}
            />,
            "A folder path inside your cloud storage. Put a cloud's name and a colon in front to always use that cloud.",
          )}
          {field(
            "Share link",
            <input
              className="text-input"
              value={choice.link}
              placeholder="https://…"
              aria-label="Share link"
              autoComplete="off"
              spellCheck={false}
              onChange={event => patch({ link: event.target.value })}
            />,
            "A public link to the copy, so a machine that is not signed in to the cloud can still retrieve it.",
          )}
          <button className="field toggle-row" type="button" role="switch" aria-checked={choice.whole} onClick={() => patch({ whole: !choice.whole })}>
            <div>
              <span className="field-label">
                <span>Keep the full path</span>
              </span>
              <span className="field-hint">
                A path in your home folder is kept from the home folder on, so it fits every machine. Turn this on to keep it exactly as typed.
              </span>
            </div>
            <i className="switch" />
          </button>
          {field(
            "Note",
            <input
              className="text-input"
              value={choice.note ?? ""}
              aria-label="Note"
              placeholder="Nothing"
              onChange={event => patch({ note: event.target.value })}
            />,
            "A line of your own, shown under the backup on the list.",
          )}
        </div>
      </div>
    </div>
  );
}
