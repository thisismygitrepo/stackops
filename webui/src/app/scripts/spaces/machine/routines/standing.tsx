import { Children, useLayoutEffect, useRef } from "react";
import { rise } from "../../../motion";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon, toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { button, copyChip, pathChip } from "../../../widgets";
import { plural } from "../../../words";
import { COLLECT_ARGUMENTS, LINK_ARGUMENTS, SETUP_ARGUMENTS, START_COMMAND, STARTUP_HASH } from "./words";

// How routines stand on this machine, as four cards: the program that runs them, whether it is running, its workflow folder, and whether
// that folder is kept in the dotfiles. A card that has something to put right carries the button for it. The button starts the same command
// a person would type, in the activity panel, and the page reads again when it ends.
// One thing has no button on purpose: starting Dagu. StackOps does not start it or keep it running, so the card says how and leaves the
// choice of what starts it by itself to the person.
export function Standing({ activity, standing }: Pick<AppContext, "activity"> & { standing: Wire.RoutinesStanding }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    rise(host.current!);
  }, []);
  const run = (title: string, emoji: string, runArguments: string[]) =>
    activity
      .start({ title, emoji, arguments: runArguments, interactive: false, reveal: true })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)));
  const setUp = (label: string) =>
    button({ label, glyph: "wrench", tone: "primary", small: true, onclick: () => run("Set up routines", "🧰", SETUP_ARGUMENTS) });
  const line = (text: string) => <p>{text}</p>;

  function card({
    tone,
    glyph,
    label,
    title,
    body,
    action,
  }: {
    tone: string;
    glyph: string;
    label: string;
    title: string;
    body: React.ReactNode[];
    action?: React.ReactNode;
  }) {
    return (
      <article className={`routines-state lit ${tone}`}>
        <span className="routines-state-glyph">{icon(glyph, 18)}</span>
        <div className="routines-state-text">
          <span className="stat-label">{label}</span>
          <strong>{title}</strong>
          {Children.toArray(body)}
        </div>
        {action && <div className="routines-state-action">{action}</div>}
      </article>
    );
  }

  function programCard(standing: Wire.RoutinesStanding) {
    if (standing.dagu)
      return card({
        tone: "good",
        glyph: "check",
        label: "Dagu",
        title: `Version ${standing.dagu_version}`,
        body: [line("The program that runs your routines."), pathChip(standing.dagu)],
      });
    return card({
      tone: "bad",
      glyph: "alert",
      label: "Dagu",
      title: "Not installed",
      body: [line("Dagu is the program that runs routines. StackOps installs it from its software list.")],
      action: setUp("Install Dagu"),
    });
  }

  function schedulerCard(standing: Wire.RoutinesStanding) {
    if (standing.scheduler_pids.length > 0)
      return card({ tone: "good", glyph: "check", label: "Scheduler", title: "Running", body: [line("Routines run when their time comes.")] });
    return card({
      tone: "warn",
      glyph: "power",
      label: "Scheduler",
      title: "Not running",
      body: [
        line("No routine runs when its time comes. StackOps does not start Dagu or keep it running."),
        <p>
          {"Start it with "}
          {copyChip(START_COMMAND)}
        </p>,
        line("How it starts by itself is yours to choose: an entry in your startup list, a service of your operating system, or anything else."),
      ],
      action: (
        <a className="btn plain small" href={STARTUP_HASH}>
          {icon("power", 14)}
          <span>Startup programs</span>
        </a>
      ),
    });
  }

  async function link() {
    const sure = await confirmAction({
      title: "Link the workflow folder here?",
      body: "Your dotfiles hold Dagu's workflow folder. This puts a link to it on this machine, so the routines kept there are read here too.",
      confirm: "Link it here",
    });
    if (sure) run("Link the workflow folder", "🔗", LINK_ARGUMENTS);
  }

  async function collect() {
    const sure = await confirmAction({
      title: "Keep the workflow folder in your dotfiles?",
      body: "This moves Dagu's workflow folder into your dotfiles and leaves a link in its place. Dagu's own settings files are moved the same way if they exist. Your other machines can then link the folder too.",
      confirm: "Keep in dotfiles",
    });
    if (sure) run("Keep the workflow folder in dotfiles", "🧺", COLLECT_ARGUMENTS);
  }

  function folderCard(standing: Wire.RoutinesStanding) {
    if (standing.folder === "absent")
      return card({
        tone: "bad",
        glyph: "folder",
        label: "Workflow folder",
        title: "Not there yet",
        body: [line("Dagu reads its workflows from one folder."), pathChip(standing.workflow_folder)],
        action: setUp("Create it"),
      });
    if (standing.folder === "stored") {
      return card({
        tone: "warn",
        glyph: "folder",
        label: "Workflow folder",
        title: "Not on this machine yet",
        body: [line("Your dotfiles hold the folder. Linking it here brings its routines to this machine."), pathChip(standing.workflow_folder)],
        action: button({ label: "Link it here", glyph: "sync", tone: "primary", small: true, onclick: link }),
      });
    }
    return card({
      tone: "good",
      glyph: "folder",
      label: "Workflow folder",
      title: plural(standing.routines.length, "workflow"),
      body: [line("One file for each routine."), pathChip(standing.workflow_folder)],
    });
  }

  function dotfilesCard(standing: Wire.RoutinesStanding) {
    if (standing.folder === "linked")
      return card({
        tone: "good",
        glyph: "check",
        label: "Dotfiles",
        title: "Kept in your dotfiles",
        body: [line("Your other machines can link the same folder."), pathChip(standing.dotfiles_folder)],
      });
    if (standing.folder === "local") {
      return card({
        tone: "",
        glyph: "sync",
        label: "Dotfiles",
        title: "On this machine only",
        body: [line("Kept in your dotfiles, the folder and its routines reach your other machines too.")],
        action: button({ label: "Keep in dotfiles", glyph: "sync", small: true, onclick: collect }),
      });
    }
    if (standing.folder === "stored")
      return card({
        tone: "warn",
        glyph: "sync",
        label: "Dotfiles",
        title: "Held there, not linked here",
        body: [pathChip(standing.dotfiles_folder)],
      });
    return card({
      tone: "",
      glyph: "sync",
      label: "Dotfiles",
      title: "Nothing to keep yet",
      body: [line("Once the workflow folder is there it can be kept in your dotfiles.")],
    });
  }

  return (
    <div className="routines-standing" ref={host}>
      {programCard(standing)}
      {schedulerCard(standing)}
      {folderCard(standing)}
      {dotfilesCard(standing)}
    </div>
  );
}
