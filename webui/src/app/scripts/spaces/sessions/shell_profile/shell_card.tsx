import { Children, useState, useEffect } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, copyChip, copyText, glyphTile, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { SHELLS, STANDINGS, fileName, loginLabel, manualText, shortPath, standingOf, standingText } from "./words";

// A shell's badge: the sign its prompt ends in.
const shellTile = (shell: W.ShellState, size: number) => (
  <span className="tile shellprof-sign" style={{ "--hue": SHELLS[shell.id].hue, "--size": size + "px" } as React.CSSProperties}>
    {SHELLS[shell.id].sign}
  </span>
);

// How many parts of the setup have a program to run them. A part that needs no program always counts.
const readyExtras = (shell: W.ShellState) =>
  shell.extras.filter((extra: W.ShellExtra) => extra.programs.length === 0 || extra.programs.some(program => program.installed)).length;

const fact = (tone: string, glyph: string, text: string) => (
  <span className={`shellprof-fact ${tone}`}>
    {icon(glyph, 13)}
    <span>{text}</span>
  </span>
);

function fileFact(file: W.ProfileFile) {
  if (file.problem) return fact("bad", "alert", "Can't be read");
  if (file.line_present) return fact("good", "check", "Has StackOps' line");
  if (file.old_line_present) return fact("warn", "alert", "Has an old StackOps line");
  return file.exists ? fact("", "close", "No StackOps line") : fact("", "plus", "Not created yet");
}

function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1400);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return button({
    label: copied ? "Copied" : "Copy the line",
    glyph: "copy",
    onclick: async () => setCopied(await copyText(text, "Select the line under the card and copy it by hand.")),
  });
}

// A small drawing of the profile: the person's own lines, which are never read, and the one line StackOps adds at the end.
function sheet(shell: W.ShellState) {
  const lines = shell.files.filter((file: W.ProfileFile) => file.line_present).length;
  const kind = lines === shell.files.length ? "has-line" : shell.files.some((file: W.ProfileFile) => file.exists) ? "no-line" : "no-file";
  return (
    <span className={`shellprof-sheet ${kind}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i className="mine" />
    </span>
  );
}

function chain(shell: W.ShellState) {
  const linked = shell.files.every((file: W.ProfileFile) => file.line_present);
  const setupFact = !shell.setup_in_place
    ? fact(linked ? "bad" : "", linked ? "alert" : "plus", linked ? "Missing" : "Not copied yet")
    : shell.setup_current
      ? fact("good", "check", "In place")
      : fact("warn", "alert", "Not the shipped one");
  const ready = readyExtras(shell);
  const arrow = (label: string, on: boolean) => (
    <span className={`shellprof-arrow${on ? " on" : ""}`} aria-hidden="true">
      <em>{label}</em>
      {icon("arrow", 15)}
    </span>
  );
  return (
    <div className="shellprof-chain">
      <div className="shellprof-step">
        {sheet(shell)}
        <div className="shellprof-step-text">
          <span className="overline">{shell.files.length > 1 ? "Its profile files" : "Its profile"}</span>
          {Children.toArray(
            shell.files.flatMap((file: W.ProfileFile) => [
              pathChip(file.path),
              fileFact(file),
              file.link_target && (
                <span className="shellprof-link dim">
                  {"A link to "}
                  {pathChip(file.link_target)}
                </span>
              ),
            ]),
          )}
        </div>
      </div>
      {arrow("loads", linked)}
      <div className="shellprof-step">
        {glyphTile("report", 252, 40)}
        <div className="shellprof-step-text">
          <span className="overline">{shell.files.length > 1 ? "StackOps' setup files" : "StackOps' setup file"}</span>
          {Children.toArray(shell.files.map((file: W.ProfileFile) => pathChip(file.loads)))}
          {setupFact}
        </div>
      </div>
      {arrow("gives", linked && shell.setup_in_place)}
      <div className="shellprof-step">
        {glyphTile("terminal", 165, 40)}
        <div className="shellprof-step-text">
          <span className="overline">A terminal</span>
          <strong>{plural(shell.aliases.length, "short command")}</strong>
          {ready === shell.extras.length
            ? fact("good", "check", `All ${shell.extras.length} extras are ready`)
            : fact("warn", "alert", `${ready} of ${shell.extras.length} extras are ready`)}
        </div>
      </div>
    </div>
  );
}

// One shell that can be set up on this machine: where it stands, the chain from its profile to what a terminal gets, and what can be done.
// `actions` is `{ setUp(shell), copyFiles(shell), openFile(file), askAbout(file), busy }`; `loginName` is what the login shell is called, for a shell the
// command does not act on.
export function shellCard(
  shell: W.ShellState,
  {
    featured,
    loginName,
    actions,
  }: {
    featured: boolean;
    loginName: string;
    actions: Pick<ReturnType<typeof import("./actions").useActions>, "setUp" | "copyFiles" | "openFile" | "askAbout"> & { busy: boolean };
  },
) {
  const standing = standingOf(shell);
  const { label, tone, due } = STANDINGS[standing];
  const manual = shell.route === "manual";
  const setUp =
    !manual &&
    standing !== "unreadable" &&
    button({
      label: due ? "Set up" : "Set up again",
      glyph: due ? "play" : "refresh",
      tone: due ? "primary" : "plain",
      title: due ? undefined : "Puts a fresh copy of StackOps' settings and scripts in place",
      disabled: actions.busy,
      onclick: () => actions.setUp(shell),
    });
  // A shell the command does not act on gets its line by hand, so the line is one press away from the clipboard.
  const copyLine = manual && !shell.files[0].line_present && <CopyLine text={shell.files[0].line} />;
  const copyFiles =
    manual &&
    (!shell.setup_in_place || !shell.setup_current || standing === "old") &&
    button({
      label: "Copy StackOps' files",
      glyph: "download",
      title: "Puts a fresh copy of StackOps' settings and scripts in place, and adds no line to a profile",
      disabled: actions.busy,
      onclick: () => actions.copyFiles(shell),
    });
  const openers = shell.files.flatMap((file: W.ProfileFile) => [
    actions.askAbout(file),
    button({
      label: shell.files.length > 1 ? `Open ${fileName(file.path)}` : "Open in editor",
      glyph: "pencil",
      title: `Opens ${shortPath(file.path)} in a text editor inside the activity panel`,
      onclick: () => actions.openFile(file),
    }),
  ]);
  return (
    <article className={`shellprof-card ${tone}${featured ? " featured" : ""}`} data-shell={shell.id}>
      <header className="shellprof-head">
        {shellTile(shell, featured ? 56 : 44)}
        <div className="shellprof-title">
          <h2>
            <span>{SHELLS[shell.id].name}</span>
            {shell.login && pill(loginLabel(), "accent")}
            {pill(label, tone)}
          </h2>
          <p>{standingText(shell, standing)}</p>
        </div>
        <div className="shellprof-actions">
          {setUp}
          {copyLine}
          {copyFiles}
          {Children.toArray(openers)}
        </div>
      </header>
      {manual && (
        <p className="shellprof-manual">
          {icon("info", 15)}
          <span>{manualText(shell, loginName)}</span>
        </p>
      )}
      {chain(shell)}
      <footer className="shellprof-foot">
        <div>
          <span className="overline">{shell.files.length > 1 ? "The lines" : "The line"}</span>
          {Children.toArray(shell.files.map((file: W.ProfileFile) => copyChip(file.line)))}
        </div>
        {shell.reload_command && (
          <div>
            <span className="overline">To load it in a terminal that is already open</span>
            {copyChip(shell.reload_command)}
          </div>
        )}
      </footer>
    </article>
  );
}

// A shell that cannot be set up here, greyed out with the reason and, where the catalog has it, the way to get it.
export function blockedRow(shell: W.ShellState, { install }: { install: (app: string, name: string) => void }) {
  const standing = standingOf(shell);
  const { name, app } = SHELLS[shell.id];
  return (
    <div className="shellprof-row" data-shell={shell.id}>
      {shellTile(shell, 38)}
      <div className="shellprof-title">
        <h3>
          <span>{name}</span>
          {pill(STANDINGS[standing].label, "")}
        </h3>
        <p>{standingText(shell, standing)}</p>
      </div>
      {standing === "not_installed" && app && button({ label: `Install ${name}`, glyph: "download", small: true, onclick: () => install(app, name) })}
    </div>
  );
}
