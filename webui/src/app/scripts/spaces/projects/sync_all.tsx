import { useEffect, useState, type ReactNode } from "react";
import type * as W from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { asError } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { questionAsk, showDialog, type Close } from "../../overlays";
import { button, skeleton } from "../../widgets";
import { plural } from "../../words";
import { runRepos } from "./list/actions";
import { lastProjects, readProjects } from "./list/api";
import "../../../styles/projects_list.css";

// `devops repos sync` over the whole list, said as what it will do to each kind of project before it runs: one synced through Git is
// cloned when it is missing and otherwise left alone; one kept as an encrypted copy is merged with the copy, or brought back from it.
export function open(context: AppContext) {
  return showDialog({ label: "Sync all projects" }, close => <SyncAll context={context} close={close} />);
}

const names = (projects: W.ProjectView[]) => projects.map(project => project.name).join(", ");

function SyncAll({ context, close }: { context: AppContext; close: Close }) {
  const [list, setList] = useState(lastProjects);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    readProjects(controller.signal).then(setList, cause => {
      if (!controller.signal.aborted) setError(asError(cause).message);
    });
    return () => controller.abort();
  }, []);
  const projects = list?.projects ?? [];
  const here = (project: W.ProjectView) => project.state !== "Missing";
  const clone = projects.filter(project => !project.guarded && !here(project));
  const merge = projects.filter(project => project.guarded && here(project));
  const restore = projects.filter(project => project.guarded && !here(project));
  const alone = projects.filter(project => !project.guarded && here(project));
  const count = clone.length + merge.length + restore.length;
  const steps: [string, string, ReactNode][] = [];
  if (clone.length)
    steps.push(["download", `Clone ${plural(clone.length, "project")} that ${clone.length === 1 ? "is" : "are"} not on this machine`, names(clone)]);
  if (merge.length)
    steps.push([
      "sync",
      `Sync ${plural(merge.length, "project")} with ${merge.length === 1 ? "its encrypted copy" : "their encrypted copies"}`,
      `${names(merge)}. Work that is not committed is committed first, both sides are merged, and the result is uploaded. Where both changed the same lines, that project is left as it is.`,
    ]);
  if (restore.length)
    steps.push([
      "download",
      `Bring back ${plural(restore.length, "project")} from ${restore.length === 1 ? "its encrypted copy" : "their encrypted copies"}`,
      names(restore),
    ]);
  const title = !list ? "Sync all projects" : count ? `Sync ${plural(count, "project")}?` : "Nothing to sync";
  const rest = alone.length
    ? `${plural(alone.length, "project")} synced through Git ${alone.length === 1 ? "is" : "are"} on this machine already and ${alone.length === 1 ? "is" : "are"} left alone. Pull and Push work on one project at a time.`
    : "";
  const body = error
    ? `The project list could not be read. ${error}`
    : list?.problem
      ? `The project list cannot be read. ${list.problem}`
      : !projects.length
        ? "There are no projects in your list yet. Add some first."
        : count
          ? rest
          : `Every project synced through Git is on this machine already, and none is kept as an encrypted copy. Pull and Push work on one project at a time.`;

  function run() {
    close();
    void runRepos(context.activity, "Sync all projects", "🔄", ["sync"]);
  }
  return (
    <div className="projects-plan">
      <h2>{title}</h2>
      {!list && !error ? (
        skeleton(2, "row")
      ) : (
        <>
          {steps.length > 0 && (
            <ul>
              {steps.map(([glyph, what, detail]) => (
                <li key={what}>
                  {icon(glyph, 16)}
                  <div>
                    <strong>{what}</strong>
                    <span>{detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {body && <p>{body}</p>}
        </>
      )}
      <div className="dialog-actions">
        {questionAsk({ title, body: [...steps.map(([, what, detail]) => `${what}: ${detail}`), body].join(" ") })}
        {button({ label: count ? "Cancel" : "Close", onclick: () => close() })}
        {count > 0 && button({ label: `Sync ${plural(count, "project")}`, glyph: "sync", tone: "primary", autoFocus: true, onclick: run })}
      </div>
    </div>
  );
}
