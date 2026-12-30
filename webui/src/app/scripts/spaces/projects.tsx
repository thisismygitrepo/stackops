import { memo, useEffect, useMemo, useState } from "react";
import type { RepositoryListing, VersionsView } from "../../../api/contracts";
import { Icon, tildify, toast } from "../../../scripts/dom";
import { on, request, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { pageLoaders } from "../features";
import { recall } from "../memory";
import { confirmAction } from "../overlays";
import { Parts, type PageProps } from "../Panel";
import { toneOf } from "../result_view";
import { linkCard, toolButton, viewHead } from "../space_kit";
import { pathChip } from "../widgets";
import { plural, relativeTime } from "../words";
import { Avatar } from "./apps/avatar";
import { ProjectFilters, savedOptions } from "./projects/list_options";
import { QueryPanel, usePanelQuery } from "./query_panel";

const loaders = pageLoaders("projects");
const CHANGE_WORDS: Record<string, string> = { m: "modified", n: "new", d: "deleted", r: "renamed", u: "conflicted" };
const GUARD_TOOL = "devops repos guard";
const VERSIONS_BLURB = "Save where your repositories stand, and go back.";
const GUARD_BLURB = "One encrypted file in your cloud, kept in sync.";
type Page = { context: AppContext };

function Action({ glyph, label, run }: { glyph: string; label: string; run: () => void }) {
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} onClick={run}>
      <Icon name={glyph} />
    </button>
  );
}

const Project = memo(function Project({ context, repo }: Page & { repo: RepositoryListing }) {
  const { name, destination, state, sync, branch, changes, committed_at } = repo;
  const { activity, tools } = context;
  const present = state === "Changed" || state === "Clean";
  const guard = sync.mode === "guard" ? sync : null;
  const path = useMemo(() => pathChip(destination), [destination]);
  const run = (verb: string, emoji: string, args: string[]) =>
    activity
      .start({
        title: `${verb} ${name}`,
        emoji,
        arguments: ["devops", "repos", ...args],
        interactive: true,
        reveal: true,
      })
      .catch(error => toast(error.message));

  async function push() {
    const target = guard ? `its encrypted copy in ${guard.cloud}` : "every remote of this repository";
    const sure = await confirmAction({
      title: `Push “${name}”?`,
      body: `What is committed${branch ? ` on ${branch}` : ""} is sent to ${target}.`,
      confirm: "Push",
    });
    if (sure) await run("Push", "📤", ["action", destination, "--push"]);
  }

  return (
    <article className="project-card lit">
      <header>
        <Avatar name={name} size={44} />
        <div>
          <div className="project-title">
            <h3>{name}</h3>
            {guard ? (
              <span className="pill accent" title={`Kept as an encrypted copy in ${guard.cloud}, not on Git remotes`}>
                <Icon name="lock" size={12} />
                Guarded
              </span>
            ) : (
              <span className="pill" title="Synced through its Git remotes">
                <Icon name="branch" size={12} />
                Git
              </span>
            )}
          </div>
          {path}
        </div>
      </header>
      <div className="project-facts">
        {branch && (
          <span className="fact">
            <Icon name="branch" size={13} />
            {branch}
          </span>
        )}
        <span className={`pill ${toneOf(state)}`}>{state}</span>
        {changes && (
          <span className="fact" title="Uncommitted changes">
            {changes
              .split("/")
              .map(part => `${part.slice(0, -1)} ${CHANGE_WORDS[part.slice(-1)]}`)
              .join(" · ")}
          </span>
        )}
        {guard && (
          <span className="fact" title={`Encrypted copy kept in ${guard.cloud}`}>
            <Icon name="sync" size={13} />
            {guard.cloud}
          </span>
        )}
        {committed_at && (
          <span className="fact" title="Last commit">
            <Icon name="clock" size={13} />
            {relativeTime(committed_at)}
          </span>
        )}
      </div>
      <footer>
        <div>
          {present && (
            <>
              <Action glyph="download" label="Pull" run={() => run("Pull", "📥", ["action", destination, "--pull"])} />
              <Action glyph="up" label="Push" run={push} />
            </>
          )}
          {state === "Changed" && (
            <Action
              glyph="check"
              label="Commit what is staged"
              run={() => tools.open("devops repos action", { preset: { directory: destination, commit: "on" } })}
            />
          )}
        </div>
        {guard ? (
          <div>
            <Action
              glyph="lock"
              label="Its encrypted copy: see whether it is in the cloud, choose which side wins, or use a password"
              run={() => tools.open(GUARD_TOOL, { preset: { repo: destination } })}
            />
            <Button glyph="sync" small onClick={() => run("Sync", "🔄", ["sync", "--which", destination])}>
              Sync
            </Button>
          </div>
        ) : (
          state === "Missing" && (
            <Button glyph="download" small onClick={() => run("Clone", "📥", ["sync", "--which", destination])}>
              Clone
            </Button>
          )
        )}
      </footer>
    </article>
  );
});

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
      request<VersionsView>("GET", `/api/projects/versions?${params}`, undefined, signal).then(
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
  const versions = useMemo(
    () => linkCard({ href: "#/projects/versions", emoji: "🔖", name: "devops repos version", title: "Versions", blurb }),
    [blurb],
  );
  const guard = useMemo(
    () =>
      linkCard({
        href: "#/projects/guard",
        emoji: "🔐",
        name: GUARD_TOOL,
        title: "Encrypted copies",
        blurb: copies ? `${copies} of your projects ${copies === 1 ? "has" : "have"} an encrypted copy.` : GUARD_BLURB,
      }),
    [copies],
  );
  return (
    <section className="block">
      <div className="section-head">
        <h2>Versions and encrypted copies</h2>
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
  const [header] = useState(() =>
    viewHead({
      title: "Projects",
      lede: "Every repository StackOps tracks on this machine, and where it stands.",
      actions: [
        agentButton(activity, PLACES.projects),
        toolButton(tools, "devops repos action", { label: "Pull working folder", glyph: "download", preset: { pull: "on" } }),
        toolButton(tools, "devops repos register", { label: "Register", glyph: "plus" }),
        toolButton(tools, "devops repos sync", { label: "Sync all", glyph: "sync", tone: "primary" }),
      ],
    }),
  );
  const [options, setOptions] = useState(savedOptions);
  const args = useMemo(
    () => ["devops", "repos", "list", "--json", ...(options.guarded ? ["--guarded"] : []), ...(options.path ? ["--specs-path", options.path] : [])],
    [options],
  );
  const result = usePanelQuery<RepositoryListing[]>(args);
  const repos = result.data;
  const copies = repos?.filter(repo => repo.sync.mode === "guard").length ?? 0;
  const changed = repos?.filter(repo => repo.state === "Changed").length ?? 0;
  const count = repos?.length
    ? `${plural(repos.length, "project")} · ${repos.length - copies} Git · ${copies} guarded · ${changed ? `${changed} with changes` : "no changes"}`
    : "";
  const empty = (
    <div className="notice">
      <span className="notice-glyph">
        <Icon name="branch" size={22} />
      </span>
      <h3>No projects yet</h3>
      <p>Register the repositories on this machine to track and sync them.</p>
      <Button primary onClick={() => tools.open("devops repos register")}>
        Register projects
      </Button>
    </div>
  );

  return (
    <div className="space-part">
      {header}
      <QueryPanel
        context={context}
        kind="projects"
        result={result}
        count={count}
        explain={error => (/Repository specification file not found/.test(error) ? empty : null)}
        controls={<ProjectFilters options={options} apply={setOptions} />}
      >
        {repos?.length ? (
          <div className="card-grid">
            {repos.map(repo => (
              <Project key={repo.destination} context={context} repo={repo} />
            ))}
          </div>
        ) : (
          empty
        )}
      </QueryPanel>
      <More copies={copies} />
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
