import type * as W from "../../../../../api/contracts";
import { Children, type ReactNode } from "react";
import { state } from "../../../../../scripts/state";
import { copyChip, glyphTile, pathChip, sectionHead } from "../../../widgets";
import { SHELLS, shortPath } from "./words";

const item = (glyph: string, hue: number, title: string, text: string, ...chips: ReactNode[]) => (
  <li className="shellprof-does">
    {glyphTile(glyph, hue, 38)}
    <div>
      <strong>{title}</strong>
      <p>{text}</p>
      {Children.toArray(chips)}
    </div>
  </li>
);

// What a setup run does to this machine, in the order the person cares about: the profile, the two folders, and the terminals that are open.
// It is written for the shell the run acts on, with that shell's own files and line, and says where something is already in place.
export function explainSection(shell: W.ShellState, folders: W.CopiedFolder[]) {
  const { name } = SHELLS[shell.id];
  const [settings, scripts] = ["settings", "scripts"].map((folder: string) => folders.find(candidate => candidate.name === folder)!);
  const missing = shell.files.filter((file: W.ProfileFile) => !file.line_present);
  const profiles = shell.files.map((file: W.ProfileFile) => shortPath(file.path)).join(" and ");
  const several = shell.files.length > 1;
  return (
    <section className="block">
      {sectionHead(`What setting up ${name} does`)}
      <ul className="shellprof-does-list">
        {missing.length === 0
          ? item(
              "check",
              150,
              `Leaves ${profiles} alone`,
              several ? "Both files already have their line, so neither is touched." : "The line is already in it, so the file is not touched.",
              shell.files.map((file: W.ProfileFile) => copyChip(file.line)),
            )
          : shell.files.some((file: W.ProfileFile) => file.old_line_present)
            ? item(
                "pencil",
                252,
                `Swaps the old line in ${profiles}`,
                "The line that loaded the older setup file is replaced by this one, where it stands. A copy of the file as it was is kept beside it.",
                missing.map((file: W.ProfileFile) => copyChip(file.line)),
              )
            : item(
                "pencil",
                252,
                `Adds one line to ${missing.map((file: W.ProfileFile) => shortPath(file.path)).join(" and ")}`,
                `The line goes at the end of the file${missing.some((file: W.ProfileFile) => !file.exists) ? ", which is created first if it is not there" : ""}. Your own lines stay as they are.`,
                missing.map((file: W.ProfileFile) => copyChip(file.line)),
              )}
        {item(
          "sliders",
          200,
          settings.exists ? "Replaces StackOps' settings folder" : "Puts StackOps' settings in place",
          settings.exists
            ? "A fresh copy of the settings StackOps ships takes the place of the whole folder. Anything you changed inside it is lost."
            : "The settings StackOps ships are copied here. The setup file the line loads is one of them.",
          pathChip(settings.path),
        )}
        {item(
          "code",
          165,
          scripts.exists ? "Copies StackOps' scripts afresh" : "Puts StackOps' scripts in place",
          `The scripts the setup file calls are copied here${state.boot.platform === "Windows" ? "" : " and made runnable"}. A script of the same name is overwritten, and the rest of the folder stays.`,
          pathChip(scripts.path),
        )}
        {item(
          "refresh",
          30,
          "Leaves open terminals as they are",
          `A terminal reads its profile when it starts, so one that is already open carries on as before. Open a new one${shell.reload_command ? ", or run this in the open one." : "."}`,
          shell.reload_command && copyChip(shell.reload_command),
        )}
      </ul>
    </section>
  );
}
