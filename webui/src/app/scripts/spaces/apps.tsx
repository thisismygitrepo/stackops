import { lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SoftwareApp, SoftwareCategory } from "../../../api/contracts";
import { toast } from "../../../scripts/dom";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Segments } from "../controls";
import { software } from "../data";
import { confirmAction } from "../overlays";
import { editButton, refreshButton } from "../space_kit";
import { plural } from "../words";
import { MY_CATALOG } from "./apps/activity_words";
import { Browse } from "./apps/browse";
import { actionOf, NOTHING_PICKED, Tray, type Picked } from "./apps/selection";
import "../../styles/app_updates.css";

const ProjectActivity = lazy(() => import("./apps/activity"));
const Updates = lazy(() => import("./app_updates"));
const LEDES = {
  browse: "Find an app, select it, install it. Pick as many as you like.",
  updates: "The version you have and the latest release, for the installed apps that come from GitHub.",
  activity: "When each app's project last had a commit on GitHub. One that nobody has touched for years may be finished, or abandoned.",
};
const SECTIONS = [
  ["browse", "Browse"],
  ["updates", "Updates"],
  ["activity", "Project activity"],
] as const;
const HASHES = { browse: "#/apps", updates: "#/apps/updates", activity: "#/apps/activity" };

export function Apps({ context, rest }: { context: AppContext; rest: string[] }) {
  const { activity } = context;
  const section = rest[0] === "updates" || rest[0] === "activity" ? rest[0] : "browse";
  const [picked, setPicked] = useState(NOTHING_PICKED);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const ask = useMemo(() => agentButton(activity, PLACES.apps), [activity]);
  const latest = useRef(picked);
  useLayoutEffect(() => {
    latest.current = picked;
  }, [picked]);

  const start = useCallback(
    (title: string, args: string[]) => {
      return activity.start({ title, emoji: "📦", arguments: ["devops", "software", "install", ...args], interactive: true, reveal: true });
    },
    [activity],
  );

  // One run for all of them: it installs what is not here and updates what is. Resolves to whether the run started.
  const run = useCallback(
    async (apps: Picked) => {
      const { names, updates, title } = actionOf(apps);
      if (!names.length) return false;
      setBusy(true);
      try {
        await start(title, [names.join(","), ...(updates ? ["--update"] : [])]);
        return true;
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [start],
  );

  const toggle = useCallback(({ name, installed }: Pick<SoftwareApp, "name" | "installed">) => {
    setPicked(previous => {
      const next = new Map(previous);
      if (!next.delete(name)) next.set(name, installed);
      return next;
    });
  }, []);

  const openDetail = useCallback(
    async (app: SoftwareApp, categories: SoftwareCategory[]) => {
      const address = location.hash;
      const { openAppDetail } = await import("./app_detail");
      if (location.hash !== address) return;
      openAppDetail({
        app,
        categories,
        picked: latest.current.has(app.name),
        activity,
        onToggle: () => toggle(app),
        onInstall: () => void run(new Map([[app.name, app.installed]])),
      });
    },
    [activity, run, toggle],
  );

  const openApp = useCallback(
    async (name: string) => {
      const address = location.hash;
      const catalog = await software().catch(() => null);
      if (location.hash !== address) return;
      const app = catalog?.apps.find(candidate => candidate.name === name);
      if (app && catalog) await openDetail(app, catalog.categories);
      else toast(catalog ? `${name} cannot be installed on this system.` : "The app catalog didn't load. Browse says why.");
    },
    [openDetail],
  );

  const updateAll = useCallback(
    async (names: string[]) => {
      const sure =
        names.length === 1 ||
        (await confirmAction({
        title: `Update ${plural(names.length, "app")}?`,
        body: "Each one is replaced by its latest release. The update shows in Activity, where you can watch it or stop it.",
        confirm: `Update ${plural(names.length, "app")}`,
        }));
      if (sure) void run(new Map(names.map(name => [name, true])));
    },
    [run],
  );

  return (
    <section className="view apps enter">
      <header className="store-hero">
        <div className="store-top">
          <h1>Apps</h1>
          <div className="view-actions">
            {ask}
            {refreshButton(() => setRefresh(count => count + 1))}
            {editButton(activity, MY_CATALOG, { label: "Edit my catalog" })}
          </div>
        </div>
        <p>{LEDES[section]}</p>
        <div className="section-bar">
          <Segments
            options={SECTIONS}
            chosen={section}
            onPick={id => {
              location.hash = HASHES[id];
            }}
          />
        </div>
      </header>
      <Suspense fallback={<div className="skeleton apps-section-wait" />}>
        {section === "activity" ? (
          <ProjectActivity context={context} rest={rest} refresh={refresh} openApp={openApp} />
        ) : section === "updates" ? (
          <Updates activity={activity} refresh={refresh} picked={picked} toggle={toggle} openApp={openApp} updateAll={updateAll} />
        ) : (
          <Browse
            activity={activity}
            rest={rest}
            refresh={refresh}
            picked={picked}
            toggle={toggle}
            start={start}
            openDetail={openDetail}
            selectAll={apps => setPicked(new Map([...picked, ...apps.map(app => [app.name, app.installed] as const)]))}
          />
        )}
      </Suspense>
      {picked.size > 0 && (
        <Tray
          picked={picked}
          busy={busy}
          clear={() => setPicked(NOTHING_PICKED)}
          run={async () => {
            if (await run(picked)) setPicked(NOTHING_PICKED);
          }}
        />
      )}
    </section>
  );
}
