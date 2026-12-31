import { type ReactNode, useMemo, useState } from "react";
import { useProbe } from "../../load";
import { icon, tildify } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { asError, state } from "../../../../../scripts/state";
import { PathField } from "../../../path_picker/field";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { joinPath, readInstallers } from "./words";

type Place =
  | { ok: false; found: Wire.InstallersView | null }
  | {
      ok: true;
      found: Wire.InstallersView;
      folder: string;
      target: string;
      existing: Wire.InstallerView | null;
      beside: Wire.InstallerView | null;
    };

const TYPING_PAUSE_MILLISECONDS = 300;
const shown = (path: string) => tildify(path, state.boot.home);

type Props = {
  label: string;
  purpose: string;
  defaultFolder: string;
  name: string;
  alsoRemoved?: string;
  active: boolean;
  state: Wire.OfflineState;
  value: string;
  onInput: (value: string) => void;
};

export function usePlace({ label, purpose, defaultFolder, name, alsoRemoved, active, state, value, onInput }: Props) {
  const folder = value.trim() || defaultFolder;
  const query = useMemo(() => (active ? { folder } : null), [active, folder, state]);
  const reading = useProbe(query, value ? TYPING_PAUSE_MILLISECONDS : 0, (query, signal) => readInstallers(query.folder, signal));
  const [fresh, setFresh] = useState<{ query: typeof query; data?: Wire.InstallersView; error?: Error }>();
  const current = fresh?.query === query ? fresh : reading;
  const found = current?.data ?? null;

  function placeOf(found: Wire.InstallersView | null): Place {
    if (found === null || found.kind === "other") return { ok: false, found };
    const { installers } = found;
    const pick = (name: string) => (name ? (installers.find(installer => installer.name === name) ?? null) : null);
    return {
      ok: true,
      found,
      folder: found.folder,
      target: joinPath(found.folder, name),
      existing: pick(name),
      beside: alsoRemoved ? pick(alsoRemoved) : null,
    };
  }

  const place = placeOf(found);
  async function verify() {
    try {
      const data = await readInstallers(folder);
      setFresh({ query, data });
      return placeOf(data);
    } catch (error) {
      setFresh({ query, error: asError(error) });
      return placeOf(null);
    }
  }
  function line() {
    const say = (tone: string, ...content: ReactNode[]) => (
      <p className={`stackops-offline-place-line ${tone}`}>
        {icon(tone === "" ? "arrow" : "alert", 14)}
        <span>{content}</span>
      </p>
    );
    if (current?.error) return say("bad", current.error.message);
    if (!found) return say("", "Reading the folder");
    if (!place.ok) return say("bad", `${shown(found.folder)} is not a folder. Pick a folder to put the installer in.`);
    if (!name) return say("", "It goes into ", <code>{shown(place.folder)}</code>, ", in a folder named after the system you pick.");
    const replaced = [place.existing, place.beside].filter(item => item !== null);
    return say(
      replaced.length ? "warn" : "",
      "It is written to ",
      <code>{shown(place.target)}</code>,
      ".",
      found.kind === "missing" && " That folder does not exist yet and is made first.",
      ...replaced.map(
        installer =>
          ` ${installer.kind === "archive" ? "An archive" : "A folder"} of that name is there, ${sizePhrase(installer)}, written ${relativeTime(installer.written_at)}. It is ${installer.kind === "archive" ? "written over" : "deleted first"}.`,
      ),
    );
  }
  const field = (
    <div className="stackops-offline-place">
      <div className="field-label">
        <span>{label}</span>
      </div>
      <PathField
        label={label}
        kind="folder"
        purpose={purpose}
        places
        value={value}
        onInput={onInput}
        placeholder={`Default: ${shown(defaultFolder)}`}
        emptyText="Nothing here by that name. A new folder is made."
      />
      {line()}
    </div>
  );
  return { place, field, verify };
}
