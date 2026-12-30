import type * as Wire from "../../../../../api/contracts";
import { tildify } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { pill } from "../../../widgets";
import { formatBytes, plural } from "../../../words";

const NAMES_SHOWN = 10;
const PARTS = [
  { id: "programs", title: "Command-line programs" },
  { id: "settings", title: "Your settings" },
  { id: "runtime", title: "StackOps and its Python" },
] as const;
const RUNTIME_GAPS = {
  system: "Not on Windows. The command leaves this part out there.",
  not_installed: "StackOps is not installed on this machine the usual way, as a uv tool, so there is nothing to copy.",
  no_python: "The Python that StackOps runs on was not found, so this part cannot be copied.",
};
const shown = (path: string) => tildify(path, app.boot.home);
const few = (names: string[]) =>
  names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more` : names.join(", ");

// Whether each part can go into a build at all on this machine. A part that cannot is greyed, with the reason in its own line.
export const partPossible = (state: Wire.OfflineState) => ({ programs: true, settings: state.settings.found, runtime: state.runtime.gap === "" });

function hintOf(id: keyof Wire.OfflineSizes, state: Wire.OfflineState, on: boolean) {
  if (id === "programs") {
    const { found, missing, wanted, folder } = state.programs;
    if (found.length === 0) return `None of the ${wanted} programs it looks for is in ${shown(folder)}, so the installer comes without them.`;
    return `${found.length} of ${wanted} are installed here, in ${shown(folder)}.${missing.length ? ` Not here, so left out: ${few(missing)}.` : ""}`;
  }
  if (id === "settings") {
    if (!state.settings.found) return `This machine has no settings folder at ${shown(state.settings.folder)}.`;
    return on
      ? `Everything in ${shown(state.settings.folder)}, copied as it is. Look through it before you hand the installer on.`
      : "Left out. The other machine starts with no StackOps settings.";
  }
  if (state.runtime.gap) return RUNTIME_GAPS[state.runtime.gap];
  return on
    ? "The installed StackOps with the Python it runs on, so the other machine needs neither."
    : "Left out. The other machine then has to get StackOps another way.";
}

type Props = {
  state: Wire.OfflineState;
  options: { settings: boolean; runtime: boolean };
  onToggle: (id: "settings" | "runtime") => void;
  sizes?: Wire.OfflineSizes;
  last: Wire.InstallerView | null;
};
export function Parts({ state, options, sizes, last, onToggle }: Props) {
  const possible = partPossible(state);
  const inIt = { programs: true, settings: possible.settings && options.settings, runtime: possible.runtime && options.runtime };
  const counted = sizes ? PARTS.map(({ id }) => ({ id, ...sizes[id] })).filter(part => inIt[part.id] && part.bytes > 0) : [];
  const bytes = counted.reduce((sum, part) => sum + part.bytes, 0);
  const atLeast = counted.some(part => part.capped);
  const total = !sizes
    ? "Adding up what goes in"
    : bytes === 0
      ? "Nothing to copy but the install script"
      : `${atLeast ? "At least" : "About"} ${formatBytes(bytes)} before it is packed`;
  return (
    <div className="stackops-offline-parts">
      {PARTS.map(({ id, title }) => {
        const measure = sizes?.[id];
        const weight = !possible[id]
          ? ""
          : measure
            ? `${measure.capped ? "more than " : ""}${formatBytes(measure.bytes)}${id === "programs" ? "" : ` in ${plural(measure.files, "file")}`}`
            : "adding up";
        const text = (
          <div>
            <div className="field-label">
              <i className={`stackops-offline-swatch ${id}`} />
              <span>{title}</span>
              <span className={"stackops-offline-part-weight" + (inIt[id] ? "" : " out")}>{weight}</span>
            </div>
            <p className="field-hint">{hintOf(id, state, inIt[id])}</p>
          </div>
        );
        const className = "field toggle-row stackops-offline-part" + (possible[id] ? "" : " stackops-offline-off");
        return id === "programs" ? (
          <div key={id} className={className}>
            {text}
            {pill("Always in")}
          </div>
        ) : (
          <button
            key={id}
            className={className}
            type="button"
            role="switch"
            aria-checked={inIt[id]}
            disabled={!possible[id]}
            onClick={() => onToggle(id)}
          >
            {text}
            <i className="switch" />
          </button>
        );
      })}
      <div className="stackops-offline-sum">
        {!!counted.length && (
          <div className="stackops-offline-bar" role="img" aria-label={total}>
            {counted.map(part => (
              <i key={part.id} className={part.id} style={{ "--share": part.bytes / bytes } as React.CSSProperties} />
            ))}
          </div>
        )}
        <p>
          <strong>{total}</strong>
          <span className="dim">{last?.readable ? ` · the archive built here last time came to ${formatBytes(last.bytes)}` : ""}</span>
        </p>
      </div>
    </div>
  );
}
