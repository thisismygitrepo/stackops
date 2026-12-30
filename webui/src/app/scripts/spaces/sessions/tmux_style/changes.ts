import { type Job, COLOUR_OPTION, GROUP_TOKENS, JOBS, blockersOf, presetName, short } from "./words";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { type DomChild, h } from "../../../../../scripts/dom";
import { type Capture, capture } from "../../../data";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { pathChip } from "../../../widgets";

export type Receipt = { job: Job; tone: string; parts: DomChild[] };

// The line each command prints once it has done its job. These commands end without an error code even when they fail, so the line is
// what says a job went through.
const PROOF = { look: /^(Wrote|Already current:) /m, colours: /^Applied \S+ preset to /m, option: /^Set \S+ in /m, reload: /^Reloaded /m };
const WORKING = { look: "Putting the StackOps look in place.", colours: "Writing the colours.", option: "Writing the option.", reload: "Asking tmux to read its settings again." };

// What the first job is called and says once it worked, by what is there already. It is one command either way: it fetches the framework
// or brings it up to date, and links the file tmux reads to it.
export function installWords(found: W.TmuxStyleState) {
  if (!found.framework.exists) return { label: "Install Oh My Tmux", done: "Oh My Tmux is installed, and tmux is linked to it." };
  if (!found.settings.leads_to_framework) return { label: "Link tmux to Oh My Tmux", done: "tmux is linked to Oh My Tmux, and the framework is up to date." };
  return { label: "Update Oh My Tmux", done: "The update ran. The activity panel shows what it fetched." };
}

// What the page can do to the look, one job at a time. Installing runs as a task to watch, because it fetches the framework and can ask
// for a password. The other four take a moment and say how they went on their own card. Each is the command itself, run the way a terminal
// would run it. `read()` gives the machine as the page last read it and `reload()` reads it again, resolving once that is on the page;
// `wantsReload()` says whether tmux should read its settings again after a change, and `onChange` is called when a card has news.
export function createChanges({ activity, read, reload, wantsReload, onChange }: { activity: Activity; read: () => W.TmuxStyleState; reload: () => Promise<boolean>; wantsReload: () => boolean; onChange: () => void }) {
  let busy = "";
  let receipt: Receipt | null = null;

  function say(job: Job, tone: string, ...parts: (DomChild | DomChild[])[]) {
    receipt = { job, tone, parts: parts.flat(2).filter(Boolean) };
    onChange();
  }

  // What a command said went wrong, in the page's words: without the command's own "Error:" and with the home folder written short.
  const failureOf = (said: string) => new Error(short(said.replace(/^\s*error:\s*/i, "").replaceAll(`${app.boot.home}/`, "~/")));

  // Runs one of the commands, and throws what it said when it failed or did not print its line. An older StackOps ends these commands
  // with success whatever happened, so the line is what counts either way.
  async function command(job: Exclude<Job, "install">, runArguments: string[]) {
    const answer = await capture<{ applied: boolean; paths?: string[] }>([...GROUP_TOKENS, JOBS[job], ...runArguments, "--location", read().location]).catch((error: Error) => {
      throw failureOf(error.message);
    });
    if (PROOF[job].test(answer.text)) return answer;
    throw failureOf((answer.notes || answer.text).split("\n").filter((line) => line.trim() !== "").at(-1) ?? "The command ended without saying that it was done.");
  }

  // The words a receipt ends with: whether the tmux that is running has read the change.
  async function reloadNote() {
    const found: W.TmuxStyleState | null = read();
    const reason = blockersOf(found).reload;
    if (!wantsReload()) return { tone: "good", text: reason ? "" : " Reload tmux to see it." };
    if (reason) return { tone: "good", text: found.tmux.installed && found.tmux.sessions === 0 ? " tmux is not running, and reads it when it starts." : ` tmux was not reloaded. ${reason}` };
    try {
      await command("reload", []);
      return { tone: "good", text: " tmux has read it." };
    } catch (cause) {
      const error = asError(cause);
      return { tone: "warn", text: ` It is saved, but tmux did not take it. ${error.message}` };
    }
  }

  // `done(answer)` turns what the command printed into the receipt's words.
  async function run(job: Exclude<Job, "install">, runArguments: string[], done: (answer: Capture) => DomChild | DomChild[]) {
    if (busy) return;
    busy = job;
    say(job, "working", WORKING[job]);
    let answer;
    try {
      answer = await command(job, runArguments);
    } catch (cause) {
      const error = asError(cause);
      // The command may have changed the file before it stopped, so the page reads the machine again either way.
      await reload();
      busy = "";
      return say(job, "bad", `That did not work. ${error.message}`);
    }
    await reload();
    const after = job === "reload" ? { tone: "good", text: "" } : await reloadNote();
    busy = "";
    say(job, after.tone, done(answer), after.text);
  }

  async function install() {
    const found: W.TmuxStyleState | null = read();
    if (busy) return;
    const update = found.framework.exists;
    const doing = installWords(found);
    // The installer links the file tmux reads to the framework whatever is there. The command keeps a file of the person's own as a backup first.
    if (found.settings.exists && !found.settings.leads_to_framework) {
      const body = `${short(found.settings.path)} is not a link to Oh My Tmux. Installing puts such a link in its place. A file of your own there is kept beside it first, as a backup.`;
      if (!(await confirmAction({ title: "Replace the file tmux reads?", body, confirm: "Replace it and install", tone: "danger" }))) return;
    }
    if (busy) return;
    busy = "install";
    say("install", "working", `${doing.label}. It runs in the activity panel.`);
    let outcome;
    try {
      const task = await activity.start({ title: doing.label, emoji: "📦", arguments: [...GROUP_TOKENS, JOBS.install, ...(update ? ["--update"] : [])], interactive: true, reveal: true });
      outcome = await task.done;
    } catch (cause) {
      const error = asError(cause);
      busy = "";
      return say("install", "bad", error.message);
    }
    await reload();
    // The installer reports success even when a step failed, so how it went is read off the machine.
    const worked = read().framework.exists && read().settings.leads_to_framework;
    const after = worked ? await reloadNote() : { tone: "bad", text: "" };
    busy = "";
    const told = !worked
      ? outcome.stopped ? "The run was stopped before Oh My Tmux was in place." : "The run ended, but Oh My Tmux is not in place. The activity panel shows how far it got."
      : doing.done;
    say("install", after.tone, told, after.text);
  }

  async function useLook() {
    const found: W.TmuxStyleState | null = read();
    if (busy) return;
    if (found.look.exists) {
      const body = `This puts the look StackOps ships in ${short(found.look.path)}. The file that is there now is kept beside it, with .stackops-bak and the time added to its name.`;
      if (!(await confirmAction({ title: "Replace your look?", body, confirm: "Replace it" }))) return;
    }
    const kept = `Backed up ${found.look.path} to `;
    run("look", found.look.exists ? ["--overwrite"] : [], (answer: Capture) => {
      const backup = answer.text.split("\n").find((line) => line.startsWith(kept))?.slice(kept.length);
      return ["The StackOps look is in place.", ...(backup ? [" The file that was there is kept as ", pathChip(backup), "."] : [])];
    });
  }

  async function usePreset(preset: W.TmuxPreset) {
    const found: W.TmuxStyleState | null = read();
    if (busy) return;
    const name = presetName(preset.name);
    // Colours that equal a preset come back with one more press. Colours of the person's own do not.
    if (found.look.preset === "" && found.options.some((option) => option.name.startsWith(COLOUR_OPTION))) {
      const body = `The colours in your look match none of the presets, so they are your own. ${name} writes all ${preset.colours.length} of its colours over them, and nothing on this page brings yours back.`;
      if (!(await confirmAction({ title: `Use ${name}?`, body, confirm: "Use the preset", tone: "danger" }))) return;
    }
    run("colours", [preset.name], () => [`${name} is in your look.`]);
  }

  return {
    install, useLook, usePreset,
    setOption: ({ name, value, exact }: { name: string; value: string; exact: boolean }) => run("option", [name, value, ...(exact ? ["--raw"] : [])], () => [h("code", { text: name }), " is set."]),
    reloadNow: () => run("reload", [], () => ["tmux read its settings again."]),
    busy: () => busy,
    receipt: () => receipt,
    // A card's news belongs to the place it was made in, and to the visit it was made on.
    clear() {
      if (!busy) receipt = null;
    },
  };
}
