import { Icon } from "../../../../scripts/dom";
import { Button } from "../../controls";
import { plural } from "../../words";

// The apps picked for the next run, each with whether it is on this machine already. One that is gets updated, the rest get installed.
export type Picked = ReadonlyMap<string, boolean>;
export const NOTHING_PICKED: Picked = new Map();

// What pressing the one button does with the picked apps, in the button's own words.
export function actionOf(picked: Picked) {
  const names = [...picked.keys()];
  const updates = [...picked.values()].filter(Boolean).length;
  const installs = names.length - updates;
  const some = names.length === 1 ? names[0] : plural(names.length, "app");
  const label = !updates ? `Install ${some}` : !installs ? `Update ${some}` : `Install ${installs}, update ${updates}`;
  const title = installs && updates ? `Install ${plural(installs, "app")} and update ${updates}` : label;
  return { names, updates, label, title };
}

export function PickButton({ name, installed, picked, toggle }: { name: string; installed: boolean; picked: boolean; toggle: () => void }) {
  return (
    <button
      className="app-add"
      type="button"
      title={picked ? "Selected. Press to leave it out" : installed ? "Select to update" : "Select to install"}
      aria-label={`Select ${name}`}
      aria-pressed={picked}
      onClick={event => {
        event.stopPropagation();
        toggle();
      }}
    >
      <Icon name="plus" size={15} />
      <Icon name="check" size={15} />
    </button>
  );
}

type TrayProps = { picked: Picked; busy: boolean; clear: () => void; run: () => void };

export function Tray({ picked, busy, clear, run }: TrayProps) {
  const { names, label } = actionOf(picked);
  const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
  return (
    <div className="tray" role="region" aria-label="Selected apps">
      <strong>
        {names.length}
        <span> selected</span>
      </strong>
      <span className="tray-names" title={names.join(", ")}>
        {shown}
      </span>
      <Button className="ghost" onClick={clear}>
        Clear
      </Button>
      <Button glyph="download" primary disabled={busy} onClick={run}>
        {label}
      </Button>
    </div>
  );
}
