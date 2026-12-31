import { Children, useLayoutEffect, useRef } from "react";
import { rise } from "../../../motion";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon, toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { button, copyChip, pathChip } from "../../../widgets";
import { AUTOSTART_COMMAND, COLLECT_ARGUMENTS, LINK_ARGUMENTS, SETUP_ARGUMENTS, START_COMMAND, STARTUP_HASH } from "./words";

// How routines stand on this machine. What is in order is said in one quiet line, so the list of routines stays the main thing; what
// needs something done gets a card with the button for it. The button starts the same command a person would type, in the activity
// panel, and the page reads again when it ends.
// One thing has no button on purpose: starting Dagu. StackOps does not start it or keep it running, so the card says how.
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

  function card({ tone, glyph, title, body, action }: { tone: string; glyph: string; title: string; body: React.ReactNode[]; action?: React.ReactNode }) {
    return (
      <article key={title} className={`routines-state lit ${tone}`}>
        <span className="routines-state-glyph">{icon(glyph, 18)}</span>
        <div className="routines-state-text">
          <strong>{title}</strong>
          {Children.toArray(body)}
        </div>
        {action && <div className="routines-state-action">{action}</div>}
      </article>
    );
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

  const { dagu, folder } = standing;
  const running = standing.scheduler_pids.length > 0;
  const cards = [
    !dagu
      ? card({
          tone: "bad",
          glyph: "alert",
          title: "Dagu is not installed",
          body: [line(`Dagu is the program that runs routines. Setting up installs it${folder === "absent" ? " and makes the folder it keeps them in" : ""}.`)],
          action: setUp("Set up routines"),
        })
      : folder === "absent" &&
        card({
          tone: "bad",
          glyph: "folder",
          title: "The folder for routines is not there yet",
          body: [line("Dagu keeps one file for each routine in a folder of its own."), pathChip(standing.workflow_folder)],
          action: setUp("Create it"),
        }),
    folder === "stored" &&
      card({
        tone: "warn",
        glyph: "folder",
        title: "Your routines are not on this machine yet",
        body: [line("Your dotfiles hold the folder with your routines. Linking it brings them to this machine."), pathChip(standing.dotfiles_folder)],
        action: button({ label: "Link it here", glyph: "sync", tone: dagu ? "primary" : "plain", small: true, onclick: link }),
      }),
    dagu &&
      !running &&
      card({
        tone: "warn",
        glyph: "power",
        title: "Dagu is not running",
        body: [
          <p>
            {"Nothing runs on schedule until it is. Start it in a terminal with "}
            {copyChip(START_COMMAND)}
          </p>,
          <p>
            {"To have it start every time you sign in, run this once: "}
            {copyChip(AUTOSTART_COMMAND)}
          </p>,
          line("It is then listed with your startup programs, where it can be turned off."),
        ],
        action: (
          <a className="btn plain small" href={STARTUP_HASH}>
            {icon("power", 14)}
            <span>Startup programs</span>
          </a>
        ),
      }),
    folder === "local" &&
      card({
        tone: "",
        glyph: "sync",
        title: "Your routines are on this machine only",
        body: [line("Kept in your dotfiles, they reach your other machines too.")],
        action: button({ label: "Keep in dotfiles", glyph: "sync", small: true, onclick: collect }),
      }),
  ].filter(Boolean);
  // What is in order, in the fewest words that still say where things are.
  const fine = [
    dagu && <span>{`Dagu ${standing.dagu_version ?? ""} is ${running ? "running" : "installed"}`}</span>,
    (folder === "linked" || folder === "local") && (
      <span>
        {"Routines are kept in "}
        {pathChip(standing.workflow_folder)}
      </span>
    ),
    folder === "linked" && <span>Shared through your dotfiles</span>,
  ].filter(Boolean);
  return (
    <div className="routines-standing" ref={host}>
      {cards.length > 0 && <div className="routines-cards">{cards}</div>}
      {fine.length > 0 && (
        <p className="routines-fine">
          {icon("check", 15)}
          {Children.toArray(fine)}
        </p>
      )}
    </div>
  );
}
