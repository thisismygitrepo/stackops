import { useCallback, useRef, useState } from "react";
import { HttpError, state as app } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import { agentButton } from "../../agent_ask";
import { recall, remember } from "../../memory";
import { openPopover } from "../../overlays";
import { backLink } from "../../space_kit";
import { button, notice, skeleton, stat } from "../../widgets";
import { titleOf } from "../../words";
import { readVersions } from "./versions/api";
import { VersionList } from "./versions/list";
import { SaveForm } from "./versions/save_form";
import { SORTS } from "./versions/words";
import { Workspace } from "./versions/workspace";
import { PATHS, PROJECTS_HASH, VERSIONS_HASH, shownPath } from "./words";
import { orRestart } from "../../server_restart";
import { toolArrival } from "../arrival";
import { usePageRead } from "../read";
import "../../../styles/projects_versions.css";

const MEMORY_ID = "projects versions";
const PLACE = {
  title: "Versions",
  commands: Object.values(PATHS).filter(path => path !== PATHS.guard),
  about:
    "Saved versions of a workspace: each one records the branch and commit every repository in a folder was on. A version can be compared with the repositories now, and the repositories can be put back where it had them.",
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
  const { activity, tools } = context;
  const surface = useRef<HTMLDivElement>(null);
  const [kept] = useState(() => recall(MEMORY_ID));
  const [directory, setDirectory] = useState(initial.directory ?? kept.get("directory") ?? "");
  const [sort, setSort] = useState(() => SORTS.find(([id]) => id === kept.get("sort"))?.[0] ?? "newest");
  const [selected, setSelected] = useState(initial);
  const read = useCallback(async (signal: AbortSignal) => ({ directory, view: await readVersions(directory, signal) }), [directory]);
  const { data, error, loading, load, refresh } = usePageRead(read);
  const view = data?.directory === directory ? data.view : undefined;
  const versions = view?.versions ?? [];
  const restorable = versions.filter(version => !version.dirty).length;
  function keep(path: string, order: string) {
    remember(MEMORY_ID, new Map([["sort", order], ...(path ? [["directory", path] as const] : [])]));
    setSort(order);
    if (path !== directory) {
      setDirectory(path);
      setSelected({});
    }
  }
  function options(anchor: HTMLButtonElement) {
    const forms = [PATHS.list, PATHS.declare, PATHS.status, PATHS.checkout].filter(path => app.nodes.has(path));
    const menu = openPopover(
      anchor,
      <div className="projects-versions-forms">
        {forms.map(path =>
          button({
            key: path,
            label: titleOf(app.nodes.get(path)!),
            tone: "ghost",
            small: true,
            onclick: () => {
              menu.close();
              void tools.open(path, { plain: true, preset: view ? { directory: view.workspace } : {} });
            },
          }),
        )}
      </div>,
    );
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
          {button({ label: "Read again", glyph: "refresh", title: "Reads the versions file and the folder once more", onclick: refresh })}
          {button({
            label: "All options",
            glyph: "sliders",
            title: "The plain forms of the commands behind this page, with every option they have",
            onclick: event => options(event.currentTarget),
          })}
        </div>
      </header>
      {error &&
        notice({
          glyph: "alert",
          tone: "bad",
          title: "The versions could not be read",
          body: error instanceof HttpError && error.status === 404 ? "The web UI that is running is older than this page" : error.message,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh })),
        })}
      <div className="projects-versions-top">
        <Workspace initial={directory} view={view} surface={surface} onPick={path => keep(path, sort)} />
        <SaveForm
          key={directory}
          activity={activity}
          view={view}
          preset={selected.intent === "declare" ? selected : undefined}
          onSaved={async name => (await load(false))?.view.versions.find(item => item.version === name)}
        />
      </div>
      <div className="stats projects-versions-tiles">
        {stat({
          glyph: "layers",
          hue: 252,
          label: "Saved versions",
          value: view && versions.length,
          note: view && (versions.length ? `Last saved: ${versions.at(-1)!.version}` : "None in this folder"),
        })}
        {stat({
          glyph: "branch",
          hue: 150,
          label: "Repositories here now",
          value: view?.repositories_now,
          note: view && (view.exists ? shownPath(view.workspace) : "No such folder"),
        })}
        {stat({
          glyph: "back",
          hue: 30,
          label: "Can go back to",
          value: view && restorable,
          note:
            view &&
            (versions.length > restorable
              ? `${versions.length - restorable} saved with uncommitted work`
              : versions.length
                ? "Every one of them"
                : "Nothing saved yet"),
        })}
      </div>
      {view ? (
        <VersionList
          key={view.workspace}
          context={context}
          view={view}
          sort={sort}
          onSort={value => keep(directory, value)}
          refresh={refresh}
          initial={selected}
        />
      ) : (
        !error && skeleton(3, "row")
      )}
    </div>
  );
}
