import { useEffect, useRef, useState } from "react";
import { asError } from "../../../../../scripts/state";
import type * as W from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import type { Preset } from "../../../context";
import { button, field, textBox } from "../../../widgets";
import { outcomeCard, RunCard, useWatched } from "../../security/tools_run";
import { PATHS, countRepositories, reasonIn, shownPath } from "../words";

interface Props {
  activity: Activity;
  view?: W.VersionsView;
  preset?: Preset;
  onSaved: (name: string) => Promise<W.VersionView | undefined>;
}
type Result = { tone: string; title: string; body: string; show?: () => void };

export function SaveForm({ activity, view, preset, onSaved }: Props) {
  const [name, setName] = useState(preset?.version || "");
  const [note, setNote] = useState(preset?.message || "");
  const [deep, setDeep] = useState(preset?.recursive === "on");
  const [outcome, setOutcome] = useState<Result>();
  const [updating, setUpdating] = useState(false);
  const run = useWatched(activity);
  const busy = run.busy || updating;
  const form = useRef<HTMLElement>(null);
  const typed = name.trim();
  const message = note.trim();
  const problem = [
    (!view || !view.exists) && "Choose a workspace first.",
    view?.problem && "The versions file of this workspace cannot be read, so nothing can be added to it.",
    !typed && "Name the version.",
    typed.startsWith("-") && "A name cannot start with a dash.",
    view?.versions.some(version => version.version === typed) && `A version named “${typed}” is saved here already.`,
    !message && "Leave a note that says what this state is.",
    view?.repositories_now === 0 && !deep && "No repository sits right inside this folder. Turn the switch on if they sit deeper.",
  ].find(Boolean);
  const covers = view?.exists
    ? `It records where ${view.repositories_now > 1 ? `the ${countRepositories(view.repositories_now)} in ${shownPath(view.workspace)} stand` : view.repositories_now === 1 ? `the repository in ${shownPath(view.workspace)} stands` : "each repository stands"} right now: the branch, the commit and, for one on a Git host, what the host has. Nothing in the repositories changes.`
    : "";
  useEffect(() => {
    if (preset) form.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [preset]);

  async function save() {
    if (!view || busy || problem) return;
    setOutcome(undefined);
    try {
      const end = await run.start({
        title: `Save version ${typed}`,
        emoji: "📌",
        arguments: [...PATHS.declare.split(" "), typed, `--message=${message}`, "--directory", view.workspace, ...(deep ? ["--recursive"] : [])],
      });
      if (!run.isOpen()) return;
      if (!end.ok) {
        setOutcome({
          tone: "bad",
          title: end.stopped ? "Saving was stopped" : `“${typed}” was not saved`,
          body: end.stopped ? "Nothing was written." : reasonIn(end.text) || "The command gave no reason.",
          show: end.show,
        });
        return;
      }
      setUpdating(true);
      const saved = await onSaved(typed);
      setName("");
      setNote("");
      setOutcome({
        tone: "good",
        title: `“${typed}” is saved`,
        body: saved
          ? `It records ${countRepositories(saved.repositories.length)}.${saved.dirty ? ` ${saved.dirty} of them held uncommitted work, which a version does not keep, so this one is a record only.` : ""}`
          : "",
      });
    } catch (cause) {
      setOutcome({ tone: "bad", title: `“${typed}” was not saved`, body: asError(cause).message });
    } finally {
      setUpdating(false);
    }
  }

  return (
    <section ref={form} className="projects-versions-card projects-versions-save">
      <header>
        <h2>Save where things stand now</h2>
      </header>
      <div
        className="projects-versions-save-fields"
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) void save();
        }}
      >
        {field(
          "Name",
          textBox(name, {
            autoFocus: !!preset,
            disabled: busy,
            placeholder: "A short name, such as before-upgrade",
            "aria-label": "Name of the version",
            onChange: event => setName(event.target.value),
          }),
        )}
        {field(
          "Note",
          textBox(note, {
            disabled: busy,
            placeholder: "What this state is, for whoever reads it later",
            "aria-label": "Note on the version",
            onChange: event => setNote(event.target.value),
          }),
        )}
      </div>
      <p className="field-hint">{covers}</p>
      <button type="button" role="switch" className="toggle-row" aria-checked={deep} disabled={busy} onClick={() => setDeep(!deep)}>
        <span className="projects-versions-switch">
          <strong>Look inside subfolders too</strong>
          <span className="field-hint">Default: off, so only the repositories right inside the workspace are recorded.</span>
        </span>
        <i className="switch" />
      </button>
      <div className="projects-versions-save-go">
        <span className="tool-problem">{!busy && (typed || message) && problem}</span>
        {button({ label: "Save version", glyph: "check", tone: "primary", disabled: busy || !!problem, onclick: save })}
      </div>
      <div className="projects-versions-outcome">
        {run.busy && (
          <RunCard
            title={`Saving “${typed}”`}
            onShow={() => run.running?.show()}
            onStop={run.stop}
            note="Reading every repository, and asking each Git host which branches it has"
          />
        )}
        {outcome &&
          outcomeCard({
            ...outcome,
            actions: [
              outcome.show && button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: outcome.show }),
              button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => setOutcome(undefined) }),
            ],
          })}
      </div>
    </section>
  );
}
