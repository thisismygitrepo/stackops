import { useCallback, useRef, useState } from "react";
import { HttpError } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import { agentButton } from "../../agent_ask";
import { recall, remember } from "../../memory";
import { backLink, refreshButton } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { readVersions } from "./versions/api";
import { VersionList } from "./versions/list";
import { SaveForm } from "./versions/save_form";
import { Workspace } from "./versions/workspace";
import { PATHS, PROJECTS_HASH, VERSIONS_HASH } from "./words";
import { orRestart } from "../../server_restart";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";
import "../../../styles/projects_versions.css";

const MEMORY_ID = "projects versions";
const PLACE = {
  title: "Versions",
  commands: Object.values(PATHS).filter(path => path !== PATHS.guard),
  about:
    "Saved versions of a folder of repositories: each one records the branch and commit every repository in the folder was on. A version can be compared with the repositories now, and the repositories can be put back where it had them.",
  ideas: ["Which repositories moved since my last version, and why?"],
};

const route = toolArrival(VERSIONS_HASH);
type Intent = "declare" | "checkout" | "status" | "list";
export function open(_context: AppContext, { preset }: { preset: Preset }, intent?: Intent) {
  route.openAt(VERSIONS_HASH, { ...preset, intent: intent ?? "list" });
}

export function Page({ context }: PageProps) {
  const arrival = route.useArrival();
  return <Versions key={arrival?.index} context={context} initial={arrival?.preset ?? {}} />;
}

function Versions({ context, initial }: { context: AppContext; initial: Preset }) {
  const { activity } = context;
  const surface = useRef<HTMLDivElement>(null);
  const [directory, setDirectory] = useState(() => initial.directory ?? recall(MEMORY_ID).get("directory") ?? "");
  const [selected, setSelected] = useState(initial);
  const read = useCallback(async (signal: AbortSignal) => ({ directory, view: await readVersions(directory, signal) }), [directory]);
  const { data, error, loading, load, refresh } = usePageRead(read);
  const view = data?.directory === directory ? data.view : undefined;
  function keep(path: string) {
    remember(MEMORY_ID, new Map(path ? [["directory", path]] : []));
    if (path !== directory) {
      setDirectory(path);
      setSelected({});
    }
  }

  return (
    <div ref={surface} className={loading ? "projects-versions loading" : "projects-versions"}>
      <header className="view-head">
        <div className="view-title">
          {backLink(PROJECTS_HASH, "Projects")}
          <h1>Versions</h1>
          <p>
            A version records where every repository in a folder stood: its branch and its commit. Save one before a risky change, see what moved
            since, and go back to it.
          </p>
        </div>
        <div className="view-actions">
          {agentButton(activity, PLACE)}
          {refreshButton(refresh)}
        </div>
      </header>
      {error &&
        notice({
          glyph: "alert",
          tone: "bad",
          title: "The versions could not be read",
          body: error instanceof HttpError && error.status === 404 ? "The web UI that is running is older than this page." : error.message,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })),
        })}
      <div className="projects-versions-top">
        <Workspace initial={directory} view={view} surface={surface} onPick={keep} />
        <SaveForm
          key={directory}
          activity={activity}
          view={view}
          preset={selected.intent === "declare" ? selected : undefined}
          onSaved={async name => (await load(false))?.view.versions.find(item => item.version === name)}
        />
      </div>
      {view ? <VersionList key={view.workspace} context={context} view={view} refresh={refresh} initial={selected} /> : !error && skeleton(3, "row")}
    </div>
  );
}
