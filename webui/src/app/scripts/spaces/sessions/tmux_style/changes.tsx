import { type Job, COLOUR_OPTION, GROUP_TOKENS, JOBS, blockersOf, presetName, short } from "./words";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { Children, useState, type ReactNode } from "react";
import { type Capture, capture } from "../../../data";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { pathChip } from "../../../widgets";

export type Receipt = { job: Job; tone: string; parts: ReactNode[] };

// The line each command prints once it has done its job. These commands end without an error code even when they fail, so the line is
// what says a job went through.
const PROOF = { look: /^(Wrote|Already current:) /m, colours: /^Applied \S+ preset to /m, option: /^Set \S+ in /m, reload: /^Reloaded /m };
const WORKING = {
  look: "Putting the StackOps look in place.",
  colours: "Writing the colours.",
  option: "Writing the option.",
  reload: "Asking tmux to read its settings again.",
};

// What the first job is called and says once it worked, by what is there already. It is one command either way: it fetches the framework
// or brings it up to date, and links the file tmux reads to it.
export function installWords(found: W.TmuxStyleState) {
  if (!found.framework.exists) return { label: "Install Oh My Tmux", about: undefined, done: "Oh My Tmux is installed, and tmux is linked to it." };
  if (!found.settings.leads_to_framework)
    return {
      label: "Link tmux to Oh My Tmux",
      about: "The framework is here, but tmux does not read it yet. This points tmux at it and brings it up to date.",
      done: "tmux is linked to Oh My Tmux, and the framework is up to date.",
    };
  return { label: "Update Oh My Tmux", about: "Fetch the newest version of the framework.", done: "The update ran. The activity panel shows what it fetched." };
}

export function useChanges(activity: Activity, found: W.TmuxStyleState, reload: () => Promise<W.TmuxStyleState | undefined>, reloadAfter: boolean) {
  const [receipt, setReceipt] = useState<Receipt>();
  const busy = receipt?.tone === "working";
  function say(job: Job, tone: string, ...parts: ReactNode[]) {
    setReceipt({ job, tone, parts: Children.toArray(parts) });
  }
  const failureOf = (said: string) => new Error(short(said.replace(/^\s*error:\s*/i, "").replaceAll(`${app.boot.home}/`, "~/")));

  // Runs one of the commands, and throws what it said when it failed or did not print its line. An older StackOps ends these commands
  // with success whatever happened, so the line is what counts either way.
  async function command(job: Exclude<Job, "install">, runArguments: string[]) {
    const answer = await capture<{ applied: boolean; paths?: string[] }>([
      ...GROUP_TOKENS,
      JOBS[job],
      ...runArguments,
      "--location",
      found.location,
    ]).catch((error: Error) => {
      throw failureOf(error.message);
    });
    if (PROOF[job].test(answer.text)) return answer;
    throw failureOf(
      (answer.notes || answer.text)
        .split("\n")
        .filter(line => line.trim() !== "")
        .at(-1) ?? "The command ended without saying that it was done.",
    );
  }

  // The words a receipt ends with: whether the tmux that is running has read the change.
  async function reloadNote(found: W.TmuxStyleState) {
    const reason = blockersOf(found).reload;
    if (!reloadAfter) return { tone: "good", text: reason ? "" : " Reload tmux to see it." };
    if (reason)
      return {
        tone: "good",
        text:
          found.tmux.installed && found.tmux.sessions === 0
            ? " tmux is not running, and reads it when it starts."
            : ` tmux was not reloaded. ${reason}`,
      };
    try {
      await command("reload", []);
      return { tone: "good", text: " tmux has read it." };
    } catch (cause) {
      const error = asError(cause);
      return { tone: "warn", text: ` It is saved, but tmux did not take it. ${error.message}` };
    }
  }

  // `done(answer)` turns what the command printed into the receipt's words.
  async function run(job: Exclude<Job, "install">, runArguments: string[], done: (answer: Capture) => ReactNode | ReactNode[]) {
    if (busy) return;
    say(job, "working", WORKING[job]);
    let answer;
    try {
      answer = await command(job, runArguments);
    } catch (cause) {
      const error = asError(cause);
      await reload();
      return say(job, "bad", `That did not work. ${error.message}`);
    }
    const current = await reload();
    const after = !current || job === "reload" ? { tone: "good", text: "" } : await reloadNote(current);
    say(job, after.tone, done(answer), after.text);
  }

  async function install() {
    if (busy) return;
    const update = found.framework.exists;
    const doing = installWords(found);
    if (found.settings.exists && !found.settings.leads_to_framework) {
      const body = `${short(found.settings.path)} is not a link to Oh My Tmux. Installing puts such a link in its place. A file of your own there is kept beside it first, as a backup.`;
      if (!(await confirmAction({ title: "Replace the file tmux reads?", body, confirm: "Replace it and install", tone: "danger" }))) return;
    }
    say("install", "working", `${doing.label}. It runs in the activity panel.`);
    let outcome;
    try {
      const task = await activity.start({
        title: doing.label,
        emoji: "📦",
        arguments: [...GROUP_TOKENS, JOBS.install, ...(update ? ["--update"] : [])],
        interactive: true,
        reveal: true,
      });
      outcome = await task.done;
    } catch (cause) {
      const error = asError(cause);
      return say("install", "bad", error.message);
    }
    const current = await reload();
    const worked = current?.framework.exists && current.settings.leads_to_framework;
    const after = worked ? await reloadNote(current) : { tone: "bad", text: "" };
    const told = !worked
      ? outcome.stopped
        ? "The run was stopped before Oh My Tmux was in place."
        : "The run ended, but Oh My Tmux is not in place. The activity panel shows how far it got."
      : doing.done;
    say("install", after.tone, told, after.text);
  }

  async function applyLook() {
    if (busy) return;
    if (found.look.exists) {
      const body = `This puts the look StackOps ships in ${short(found.look.path)}. The file that is there now is kept beside it, with .stackops-bak and the time added to its name.`;
      if (!(await confirmAction({ title: "Replace your look?", body, confirm: "Replace it" }))) return;
    }
    const kept = `Backed up ${found.look.path} to `;
    run("look", found.look.exists ? ["--overwrite"] : [], (answer: Capture) => {
      const backup = answer.text
        .split("\n")
        .find(line => line.startsWith(kept))
        ?.slice(kept.length);
      return ["The StackOps look is in place.", ...(backup ? [" The file that was there is kept as ", pathChip(backup), "."] : [])];
    });
  }

  async function applyPreset(preset: W.TmuxPreset) {
    if (busy) return;
    const name = presetName(preset.name);
    if (found.look.preset === "" && found.options.some(option => option.name.startsWith(COLOUR_OPTION))) {
      const body = `The colours in your look match none of the presets, so they are your own. ${name} writes all ${preset.colours.length} of its colours over them, and nothing on this page brings yours back.`;
      if (!(await confirmAction({ title: `Use ${name}?`, body, confirm: "Use the preset", tone: "danger" }))) return;
    }
    run("colours", [preset.name], () => [`${name} is in your look.`]);
  }

  return {
    install,
    applyLook,
    applyPreset,
    setOption: ({ name, value, exact }: { name: string; value: string; exact: boolean }) =>
      run("option", [name, value, ...(exact ? ["--raw"] : [])], () => (
        <>
          <code>{name}</code> is set.
        </>
      )),
    reloadNow: () => run("reload", [], () => ["tmux read its settings again."]),
    busy,
    receipt,
  };
}
