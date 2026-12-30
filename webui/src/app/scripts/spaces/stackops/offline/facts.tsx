import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { keyValue, pathChip, pill } from "../../../widgets";
import { formatBytes, plural, relativeTime } from "../../../words";
import { describeTarget } from "./words";

const NAMES_SHOWN = 12;
const few = (names: string[]) =>
  names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more` : names.join(", ");

export function sizeWords(installer: Wire.InstallerView) {
  if (installer.kind === "archive")
    return installer.readable
      ? `${formatBytes(installer.bytes)} packed, ${formatBytes(installer.unpacked_bytes)} once unpacked`
      : formatBytes(installer.bytes);
  return `${installer.capped ? "More than " : ""}${formatBytes(installer.bytes)} in ${installer.capped ? "more than " : ""}${plural(installer.files, "file")}`;
}

// The same words for the middle of a sentence.
export const sizePhrase = (installer: Wire.InstallerView) => sizeWords(installer).replace(/^More/, "more");

// What an installer holds, as short marks for a row.
export function contentMarks(installer: Wire.InstallerView) {
  if (!installer.readable) return pill("Cannot be read", "warn");
  return (
    <>
      {pill(plural(installer.programs.length, "program"), installer.programs.length ? "" : "warn")}
      {installer.settings_files > 0 && pill("Settings")}
      {installer.runtime && pill("StackOps and Python")}
      {!installer.script && pill("No install script", "warn")}
    </>
  );
}

// What to do with an installer on the machine it is for. One with nothing usable in it, which a run that did not finish leaves behind,
// says that instead.
export function nextStep(installer: Wire.InstallerView) {
  if (!installer.readable || (!installer.script && installer.programs.length === 0 && installer.settings_files === 0 && !installer.runtime))
    return "Nothing usable is in it. A download or a build into it did not finish.";
  const script = installer.script || (describeTarget(installer.target).windows ? "install.ps1" : "install.sh");
  const run = script.endsWith(".ps1") ? `run ${script} in PowerShell` : `run sh ${script}`;
  return installer.kind === "archive"
    ? `Copy the archive to the machine it is for, unpack it there and ${run} inside the folder.`
    : `Copy the folder to the machine it is for and ${run} inside it.`;
}

// The receipt of a download or a build: what is on the disk now, read from the installer itself and written out as facts.
export function installerFacts(installer: Wire.InstallerView) {
  const made = describeTarget(installer.target);
  const wanted = installer.programs.length + installer.missing.length;
  return keyValue([
    ["Made for", made.label],
    [installer.kind === "archive" ? "Archive" : "Folder", pathChip(installer.path)],
    ["Size", sizeWords(installer)],
    ["Written", relativeTime(installer.written_at)],
    [
      "Programs",
      installer.readable && (
        <div className="stackops-offline-fact">
          <span>{`${installer.programs.length} of ${wanted}`}</span>
          {installer.missing.length > 0 && <span className="dim">{`Not in it: ${few(installer.missing)}`}</span>}
        </div>
      ),
    ],
    ["Settings", installer.readable && (installer.settings_files > 0 ? `In it, ${plural(installer.settings_files, "file")}` : "Not in it")],
    [
      "StackOps and its Python",
      installer.readable && (installer.runtime ? "In it" : "Not in it. The other machine has to get StackOps another way."),
    ],
    ["Install script", installer.readable && (installer.script || "None")],
    [
      "Reading it",
      !installer.readable && (
        <span className="stackops-offline-fact">{icon("alert", 14)}This archive cannot be read. It is still being written, or it is damaged.</span>
      ),
    ],
  ]);
}
