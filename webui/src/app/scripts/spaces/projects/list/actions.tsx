import { useState } from "react";
import type * as W from "../../../../../api/contracts";
import { toast } from "../../../../../scripts/dom";
import type { Activity } from "../../../activity";
import { confirmAction, questionAsk, showDialog, type Close } from "../../../overlays";
import { button, field, textBox } from "../../../widgets";
import { plural } from "../../../words";

// Every action on a project is its command as a task in the Activity panel, where it can ask for a sign-in. The list reads itself again
// when a task ends.
export function runRepos(activity: Activity, title: string, emoji: string, runArguments: string[]) {
  return activity
    .start({ title, emoji, arguments: ["devops", "repos", ...runArguments], interactive: true, reveal: true })
    .catch(error => toast(error.message));
}

export const pull = (activity: Activity, project: W.ProjectView) =>
  runRepos(activity, `Pull ${project.name}`, "📥", ["action", project.path, "--pull"]);
// Clones a project that is missing, or syncs one with its encrypted copy, which also brings a missing one back.
export const sync = (activity: Activity, project: W.ProjectView, verb: string) =>
  runRepos(activity, `${verb} ${project.name}`, project.state === "Missing" ? "📥" : "🔄", ["sync", "--which", project.path]);

export async function push(activity: Activity, project: W.ProjectView) {
  const { name, branch, ahead, upstream } = project;
  const what =
    ahead && upstream
      ? `The ${plural(ahead, "commit")} on ${branch} that ${upstream} does not have ${ahead === 1 ? "is" : "are"}`
      : `What is committed${branch ? ` on ${branch}` : ""} is`;
  const sure = await confirmAction({ title: `Push “${name}”?`, body: `${what} sent to every Git host this repository knows.`, confirm: "Push" });
  if (sure) await runRepos(activity, `Push ${name}`, "📤", ["action", project.path, "--push"]);
}

// A commit takes what is staged and needs a note. The note is asked for here; the files were staged in a terminal or an editor.
export function commit(activity: Activity, project: W.ProjectView) {
  return showDialog({ label: `Commit in ${project.name}`, size: "small" }, close => (
    <CommitForm activity={activity} project={project} close={close} />
  ));
}

function CommitForm({ activity, project, close }: { activity: Activity; project: W.ProjectView; close: Close }) {
  const [note, setNote] = useState("");
  const message = note.trim();
  const title = `Commit ${plural(project.staged, "staged file")} in “${project.name}”?`;
  const body = `${project.staged === 1 ? "It is" : "They are"} committed${project.branch ? ` on ${project.branch}` : ""} under the note below. Changes that are not staged stay as they are.`;
  function run() {
    if (!message) return;
    close();
    void runRepos(activity, `Commit in ${project.name}`, "💾", ["action", project.path, "--commit", `--message=${message}`]);
  }
  return (
    <>
      <h2>{title}</h2>
      <p>{body}</p>
      {field(
        "Note",
        textBox(note, {
          autoFocus: true,
          placeholder: "What this commit does",
          "aria-label": "Note on the commit",
          onChange: event => setNote(event.target.value),
          onKeyDown: event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) run();
          },
        }),
      )}
      <div className="dialog-actions">
        {questionAsk({ title, body })}
        {button({ label: "Cancel", onclick: () => close() })}
        {button({ label: "Commit", glyph: "check", tone: "primary", disabled: !message, onclick: run })}
      </div>
    </>
  );
}
