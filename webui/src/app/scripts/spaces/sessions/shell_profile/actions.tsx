import { useState } from "react";
import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import { icon, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { confirmAction } from "../../../overlays";
import { editFile } from "../../../space_kit";
import { button, copyChip, iconButton } from "../../../widgets";
import { COPY_TOOL, SHELLS, STANDINGS, TOOL_PATH, profileNames, shortPath, standingOf, standingText } from "./words";

type ProfileResult = { good: boolean; title: string; text: string; command?: string };
type ProfileRun = { id: string; title: string; text: string; phase: "running" | "done"; good?: boolean; command?: string };

const RELOAD_HINT = "Open a new terminal to see it. A terminal that is already open picks it up when you run this in it.";

export function useActions(activity: Activity, profile: W.ShellProfilesState | undefined, reload: () => Promise<W.ShellProfilesState | undefined>) {
  const [run, setRun] = useState<ProfileRun>();
  const [starting, setStarting] = useState(false);

  function linesText(shell: W.ShellState) {
    const names: string[] = profileNames(shell);
    const missing = names.filter((_, index: number) => !shell.files[index].line_present);
    if (missing.length === 0)
      return `${names.join(" and ")} already ${names.length > 1 ? "have their lines and stay as they are" : "has its line and stays as it is"}.`;
    if (shell.files.some((file: W.ProfileFile) => file.old_line_present))
      return `It also swaps the old StackOps line in ${missing.join(" and ")} for the current one.`;
    return `It also adds one line${missing.length > 1 ? " each" : ""} to ${missing.join(" and ")}.`;
  }

  async function launch(
    shell: W.ShellState,
    {
      title,
      doing,
      emoji,
      runArguments,
      ask,
      judge,
    }: {
      title: string;
      doing: string;
      emoji: string;
      runArguments: string[];
      ask: { title: string; confirm: string; tail: string };
      judge: (after: W.ShellState) => ProfileResult;
    },
  ) {
    if (!profile || starting || run?.phase === "running") return;
    const settings = profile.folders.find(folder => folder.name === "settings")!;
    if (settings.exists) {
      const body = `This replaces the folder ${shortPath(settings.path)} with a fresh copy of the settings StackOps ships, so anything you changed inside that folder is lost. StackOps' scripts are copied afresh too. ${ask.tail}`;
      if (!(await confirmAction({ title: ask.title, confirm: ask.confirm, body }))) return;
    }
    setStarting(true);
    let task;
    try {
      task = await activity.start({ title, emoji, arguments: runArguments, interactive: true, reveal: true });
    } catch (cause) {
      const error = asError(cause);
      setStarting(false);
      toast(error.message);
      return;
    }
    setStarting(false);
    setRun({ id: task.id, phase: "running", title: `${doing}…`, text: "It runs in the activity panel." });
    const outcome = await task.done;
    const current = await reload();
    if (!current) {
      setRun(previous => (previous?.id === task.id ? undefined : previous));
      return;
    }
    const after = current.shells.find(candidate => candidate.id === shell.id);
    const failed = {
      good: false,
      title: outcome.exit_code === 0 ? `${doing} ran, but it did not take` : outcome.stopped ? `${doing} was stopped` : `${doing} did not finish`,
      text: "The activity panel shows how far it got.",
    };
    const result = outcome.exit_code === 0 && after && !after.blocker ? judge(after) : failed;
    setRun(previous => (previous?.id === task.id ? { ...previous, phase: "done", ...result } : previous));
  }

  function setUp(shell: W.ShellState) {
    const { name } = SHELLS[shell.id];
    const again = !STANDINGS[standingOf(shell)].due;
    return launch(shell, {
      title: `Set up ${name}`,
      doing: `Setting up ${name}`,
      emoji: "🐚",
      runArguments: [...TOOL_PATH.split(" "), "--shell", shell.route],
      ask: { title: again ? `Set up ${name} again?` : `Set up ${name}?`, confirm: again ? "Set up again" : "Set up", tail: linesText(shell) },
      judge: after =>
        standingOf(after) === "ready"
          ? { good: true, title: `${name} is set up`, text: RELOAD_HINT, command: after.reload_command }
          : { good: false, title: `The run finished, but ${name} is not set up`, text: standingText(after, standingOf(after)) },
    });
  }

  function copyFiles(shell: W.ShellState) {
    const { name } = SHELLS[shell.id];
    const profile = profileNames(shell).join(" and ");
    return launch(shell, {
      title: "Copy StackOps' files",
      doing: "Copying StackOps' files",
      emoji: "📋",
      runArguments: COPY_TOOL,
      ask: {
        title: "Copy StackOps' files?",
        confirm: "Copy",
        tail: shell.files.some((file: W.ProfileFile) => file.old_line_present)
          ? `It also swaps the old StackOps line in ${profile} for the current one.`
          : `${profile} is not changed.`,
      },
      judge: after =>
        !after.setup_in_place || !after.setup_current
          ? { good: false, title: "The run finished, but the files are not in place", text: standingText(after, standingOf(after)) }
          : standingOf(after) === "ready"
            ? { good: true, title: `StackOps' files are in place for ${name}`, text: RELOAD_HINT, command: after.reload_command }
            : { good: true, title: "StackOps' files are in place", text: `${name} loads them once the line is in ${profile}.` },
    });
  }

  function banner() {
    if (!run) return null;
    const working = run.phase === "running";
    return (
      <section key={run.id + run.phase} className={`shellprof-banner ${working ? "working" : run.good ? "good" : "warn"} fresh`}>
        <span className={`task-mark${working ? "" : run.good ? " done" : " failed"}`}>
          {working ? <i className="ring" /> : icon(run.good ? "check" : "alert", 22)}
        </span>
        <div className="shellprof-banner-text">
          <h2>{run.title}</h2>
          <p>{run.text}</p>
          {!working && run.command && copyChip(run.command)}
        </div>
        {button({
          label: working ? "Show progress" : "Show what happened",
          glyph: "terminal",
          small: true,
          onclick: () => run && activity.reveal(run.id),
        })}
        {iconButton("close", "Dismiss", () => {
          setRun(undefined);
        })}
      </section>
    );
  }

  return {
    setUp,
    copyFiles,
    banner,
    busy: starting || run?.phase === "running",
    install: (app: string, name: string) =>
      activity
        .start({ title: `Install ${name}`, emoji: "📦", arguments: ["devops", "software", "install", app], interactive: true, reveal: true })
        .catch((error: Error) => toast(error.message)),
    openFile: (file: W.ProfileFile) => editFile(activity, { title: shortPath(file.path), kind: "file", path: file.path }),
    askAbout: (file: W.ProfileFile) =>
      agentButton(
        activity,
        {
          title: shortPath(file.path),
          commands: [TOOL_PATH],
          files: [{ label: "the shell profile", path: file.path }],
          about: "A shell reads its profile each time a terminal opens. One line in it loads StackOps' short commands, prompt and history search.",
          ideas: ["Explain what this profile loads, line by line", "Add this to my profile: …"],
        },
        { small: true },
      ),
  };
}
