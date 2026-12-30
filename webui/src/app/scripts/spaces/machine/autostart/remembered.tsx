import { useState } from "react";
import { Button } from "../../../controls";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import type { Outcome } from "./actions";
import { HttpError, state } from "../../../../../scripts/state";
import { tildify, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { confirmAction } from "../../../overlays";
import { callout } from "../../../widgets";
import { ADD_COMMAND, APPLY_COMMAND, REMOVE_COMMAND } from "./add_entry";
import { applyRemembered, readRemembered } from "./api";

type Remembered = Wire.RememberedView & { problem?: string };
const NOTHING: Remembered = { file: "", missing: [], unlisted: [], problem: "" };
const named = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);
// A script is called by its file, a layout by the word and its name, and a command by the word and its command line.
const called = (entry: Wire.UnlistedView) =>
  entry.kind === "layout" ? `the layout ${entry.name}` : entry.kind === "command" ? `the command ${entry.name}` : entry.name;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// The startup list in the dotfiles, where what StackOps starts is kept for the person's other machines, set against this machine:
// what the list names for this system and is not started here, and what starts here out of the dotfiles without being on it. Each
// side has its way to be settled, which is what `utils machine autostart-apply` does. Nothing is shown when the two agree.
// `reload` reads the page again once something was changed.
export const readList = (signal: AbortSignal): Promise<Remembered> =>
  readRemembered(signal).catch((error: unknown) =>
    error instanceof HttpError && error.status === 404 ? NOTHING : { ...NOTHING, problem: error instanceof Error ? error.message : String(error) },
  );

export function StartupList({
  activity,
  show,
  reload,
  kept,
}: Pick<AppContext, "activity"> & { show(result: Outcome): void; reload(): Promise<void>; kept: Remembered }) {
  const [applying, setApplying] = useState(false);

  // With `prune` what starts here without being on the list is stopped as well, which is asked first.
  async function match(prune: boolean) {
    const { missing, unlisted } = kept;
    if (applying) return;
    if (prune) {
      const one = unlisted.length === 1;
      const sure = await confirmAction({
        title: `Stop starting ${named(unlisted.map(called))} here?`,
        confirm: "Stop starting here",
        tone: "danger",
        body: `Your startup list does not name ${one ? "it" : "them"} for this system, so ${one ? "it" : "they"} will no longer start on ${one ? "its" : "their"} own on this machine. ${one ? "It is" : "They are"} not deleted.${missing.length > 0 ? ` What the list does name is started here as well: ${named(missing.map(called))}.` : ""}`,
      });
      if (!sure) return;
    }
    setApplying(true);
    try {
      const done = await applyRemembered(prune);
      const said = [
        done.added.length > 0 && `${capital(named(done.added))} ${done.added.length === 1 ? "starts" : "start"} here from now on.`,
        done.removed.length > 0 && `${capital(named(done.removed))} no longer ${done.removed.length === 1 ? "starts" : "start"} here.`,
      ].filter(Boolean);
      if (said.length > 0) show({ said: said.join(" ") });
      for (const failure of done.failures) toast(failure);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setApplying(false);
    await reload();
  }

  const { file, missing, unlisted, problem } = kept;
  if (problem) return callout({ tone: "warn", title: "Your startup list could not be read", text: problem });
  if (missing.length === 0 && unlisted.length === 0) return null;
  const lines = [
    missing.length > 0 &&
      `${capital(named(missing.map(entry => (entry.when === "boot" ? `${called(entry)} (with the computer)` : called(entry)))))} ${missing.length === 1 ? "is" : "are"} on the list for this system and ${missing.length === 1 ? "does" : "do"} not start here yet.`,
    unlisted.length > 0 && `${capital(named(unlisted.map(called)))} ${unlisted.length === 1 ? "starts" : "start"} here without being on the list.`,
  ].filter(Boolean);
  const start = (
    <Button glyph="power" primary small disabled={applying} onClick={() => match(false)}>
      {missing.length === 1 ? "Start it here" : "Start them here"}
    </Button>
  );
  const stop = (
    <Button small disabled={applying} onClick={() => match(true)}>
      {unlisted.length === 1 ? "Stop it here" : "Stop them here"}
    </Button>
  );
  const ask = agentButton(
    activity,
    {
      title: "The startup list",
      commands: [APPLY_COMMAND, ADD_COMMAND, REMOVE_COMMAND],
      about: `The list of scripts, terminal layouts, and commands that start on their own on the person's machines, kept in ${tildify(file, state.boot.home)} in their dotfiles, and how this machine differs from it.`,
    },
    { small: true },
  );
  return (
    <div className="autostart-notes">
      {callout({
        tone: "",
        title: "This machine and your startup list differ",
        text: lines.join(" "),
        where: file,
        extra: (
          <div className="view-actions">
            {missing.length > 0 && start}
            {unlisted.length > 0 && stop}
            {ask}
          </div>
        ),
      })}
    </div>
  );
}
