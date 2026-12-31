import { memo, useCallback, useEffect, useMemo, useState } from "react";
import type * as W from "../../../api/contracts";
import { tildify } from "../../../scripts/dom";
import { HttpError, on, request, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Search, Segments } from "../controls";
import { pageLoaders } from "../features";
import { recall } from "../memory";
import { Parts, type PageProps } from "../Panel";
import { orRestart } from "../server_restart";
import { editButton, linkCard, refreshButton, viewHead } from "../space_kit";
import { button, notice, skeleton } from "../widgets";
import { forgetCopies, readProjects, useCopies } from "./projects/list/api";
import { ProjectCard } from "./projects/list/card";
import { FILTERS, fits, standingOf, type Filter } from "./projects/list/standing";
import { GUARD_HASH, PATHS, VERSIONS_HASH } from "./projects/words";
import { usePageRead } from "./read";
import "../../styles/projects_list.css";

const loaders = pageLoaders("projects");
const REGISTER = "devops repos register";
const SYNC = "devops repos sync";
const LIST_FILE = { title: "the project list", kind: "repos" };
const VERSIONS_BLURB = "Save where your repositories stand, and go back.";
const GUARD_BLURB = "One encrypted file in your cloud, kept in sync.";
type Page = { context: AppContext };
// What a failure said in its own words, for whoever wants it, under the sentence that says what to do.
const details = (said: string) => (
  <details className="projects-details">
    <summary>Details</summary>
    <code>{said}</code>
  </details>
);

const More = memo(function More({ copies }: { copies: number }) {
  const [blurb, setBlurb] = useState(VERSIONS_BLURB);
  useEffect(() => {
    let controller: AbortController | undefined;
    const refresh = () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const directory = recall("projects versions").get("directory") ?? "";
      const params = new URLSearchParams({ directory, base: state.settings.workingDirectory });
      request<W.VersionsView>("GET", `/api/projects/versions?${params}`, undefined, signal).then(
        ({ versions, workspace }) => {
          if (signal.aborted) return;
          const last = versions.at(-1);
          setBlurb(last ? `${versions.length} saved in ${tildify(workspace, state.boot.home)}. Last: “${last.version}”.` : VERSIONS_BLURB);
        },
        () => {
          if (!signal.aborted) setBlurb(VERSIONS_BLURB);
        },
      );
    };
    refresh();
    const unsubscribe = on("workingDirectory", refresh);
    return () => {
      controller?.abort();
      unsubscribe();
    };
  }, []);
  const versions = useMemo(() => linkCard({ href: VERSIONS_HASH, emoji: "🔖", name: "devops repos version", title: "Versions", blurb }), [blurb]);
  const guard = useMemo(
    () =>
      linkCard({
        href: GUARD_HASH,
        emoji: "🔐",
        name: PATHS.guard,
        title: "Encrypted copies",
        blurb: copies ? `${copies} of your projects ${copies === 1 ? "has" : "have"} an encrypted copy.` : GUARD_BLURB,
      }),
    [copies],
  );
  return (
    <section className="block">
      <div className="section-head">
        <h2>Keep them safe</h2>
      </div>
      <div className="tool-grid">
        {versions}
        {guard}
      </div>
    </section>
  );
});

function Overview({ context }: Page) {
  const { activity, tools } = context;
  const { data, error, loading, load } = usePageRead(readProjects);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const projects = data?.projects;
  const copies = useCopies(projects);
  // Reading again asks the clouds again too. A run that ended goes through here as well: it may have uploaded a copy.
  const refresh = useCallback(() => {
    forgetCopies();
    void load(false);
  }, [load]);
  useEffect(() => on("data-stale", forgetCopies), []);

  const rows = useMemo(
    () =>
      (projects ?? [])
        .map(project => ({ project, standing: standingOf(project, copies.get(project.path)) }))
        .sort(
          (left, right) =>
            left.standing.rank - right.standing.rank || left.project.name.localeCompare(right.project.name, undefined, { sensitivity: "base" }),
        ),
    [projects, copies],
  );
  const counts = Object.fromEntries(FILTERS.map(([id]) => [id, rows.filter(row => fits(row.standing, id)).length])) as Record<Filter, number>;
  const offered = FILTERS.filter(([id]) => id === "all" || counts[id] > 0);
  const chosen = offered.some(([id]) => id === filter) ? filter : "all";
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter(
    ({ project, standing }) =>
      fits(standing, chosen) &&
      words.every(word =>
        `${project.name}\n${project.path}\n${project.branch ?? ""}\n${project.cloud}\n${project.guarded ? "encrypted copy" : "git"}`
          .toLowerCase()
          .includes(word),
      ),
  );
  const guarded = rows.filter(row => row.project.guarded).length;
  const add = (label: string, primary: boolean) =>
    button({
      label,
      glyph: "plus",
      small: !primary,
      tone: primary ? "primary" : "plain",
      title: "Pick a folder and put the repositories in it in your list",
      onclick: () => tools.open(REGISTER),
    });

  const header = viewHead({
    title: "Projects",
    lede: "Your repositories on this machine: what is not committed, what is not pushed, and what is behind.",
    actions: [
      agentButton(activity, PLACES.projects),
      refreshButton(refresh),
      rows.length > 0 &&
        button({
          label: "Sync all",
          glyph: "sync",
          tone: "primary",
          title: "Clones the projects that are not here and syncs the ones kept as encrypted copies. It says what it will do first.",
          onclick: () => tools.open(SYNC),
        }),
    ],
  });
  const body = error ? (
    notice({
      glyph: "alert",
      tone: "bad",
      title: "Your projects could not be read",
      body:
        error instanceof HttpError && error.status === 404 ? (
          "The web UI that is running is older than this page."
        ) : error instanceof HttpError ? (
          <>
            The server ran into a problem while reading them.
            {details(error.message)}
          </>
        ) : (
          error.message
        ),
      action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })),
    })
  ) : !data ? (
    <div className="card-grid">{skeleton(4, "card")}</div>
  ) : data.problem ? (
    notice({
      glyph: "alert",
      tone: "bad",
      title: "The project list cannot be read",
      body: (
        <>
          The file that holds your projects has a mistake in it. Open it and put it right; it is checked when you close the editor.
          {details(data.problem)}
        </>
      ),
      action: editButton(activity, LIST_FILE, { label: "Edit list", small: true }),
    })
  ) : !rows.length ? (
    notice({
      glyph: "branch",
      title: "No projects yet",
      body: "Add the folder your repositories are in. Each one then shows here with what is not committed, what is not pushed and what is behind.",
      action: add("Add projects", true),
    })
  ) : (
    <>
      <div className="table-bar projects-bar">
        <Search label="Search projects" text={term} change={setTerm} />
        {offered.length > 1 ? (
          <Segments options={offered.map(([id, label]) => [id, `${label} ${counts[id]}`] as const)} chosen={chosen} onPick={setFilter} />
        ) : (
          <span className="pill good" title="Nothing to commit, nothing to push, nothing to pull, as far as this machine knows">
            Everything is committed and pushed
          </span>
        )}
        <span className="spacer" />
        <div className="projects-bar-tools">
          {add("Add projects", false)}
          {editButton(activity, LIST_FILE, { label: "Edit list", small: true })}
        </div>
      </div>
      {shown.length ? (
        <div className={loading ? "card-grid projects-grid loading" : "card-grid projects-grid"}>
          {shown.map(({ project, standing }) => (
            <ProjectCard key={project.path} context={context} project={project} standing={standing} term={words[0] ?? ""} />
          ))}
        </div>
      ) : (
        notice({
          glyph: "search",
          title: "Nothing matches",
          body: "No project fits what is typed and the filter that is on.",
          action: button({
            label: "Show everything",
            small: true,
            onclick: () => {
              setTerm("");
              setFilter("all");
            },
          }),
        })
      )}
    </>
  );

  return (
    <div className="space-part projects">
      {header}
      {body}
      <More copies={guarded} />
    </div>
  );
}

export function Projects(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <Overview context={props.context} />
    </Parts>
  );
}
