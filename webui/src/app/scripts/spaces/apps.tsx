import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import type { SoftwareApp, SoftwareCategory } from "../../../api/contracts";
import { toast } from "../../../scripts/dom";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Button, Segments } from "../controls";
import { software } from "../data";
import { editFile } from "../space_kit";
import { plural } from "../words";
import { Avatar } from "./apps/avatar";
import { MY_CATALOG } from "./apps/activity_words";
import { Browse } from "./apps/browse";
import "../../styles/app_updates.css";

const ProjectActivity = lazy(() => import("./apps/activity"));
const Updates = lazy(() => import("./app_updates"));
const LEDES = {
  browse: "Find something, select it, install it. Pick as many as you like.",
  updates: "The apps on this machine that come from a GitHub repository: the version you have, and the latest one released.",
  activity: "When each app's project last had a commit on GitHub. One that nobody has touched for years may be finished, or abandoned.",
};
const SECTIONS = [
  ["browse", "Browse"],
  ["updates", "Updates"],
  ["activity", "Project activity"],
] as const;
const HASHES = { browse: "#/apps", updates: "#/apps/updates", activity: "#/apps/activity" };

type Selection = { picked: Set<string>; update: boolean };
const empty = (): Selection => ({ picked: new Set<string>(), update: false });
type Tool = "Install" | "Update";

export function Apps({ context, rest }: { context: AppContext; rest: string[] }) {
  const { activity } = context;
  const section = rest[0] === "updates" || rest[0] === "activity" ? rest[0] : "browse";
  const [{ picked, update }, setSelection] = useState(empty);
  const ask = useMemo(() => agentButton(activity, PLACES.apps), [activity]);

  const start = useCallback(
    (title: string, args: string[]) => {
      return activity.start({ title, emoji: "📦", arguments: ["devops", "software", "install", ...args], interactive: true, reveal: true });
    },
    [activity],
  );

  const install = useCallback(
    async (names: string[], withUpdate: boolean, tool: Tool) => {
      if (!names.length) return;
      try {
        await start(`${tool} ${names.length === 1 ? names[0] : plural(names.length, "app")}`, [names.join(","), ...(withUpdate ? ["--update"] : [])]);
        if (tool === "Install") setSelection(empty());
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
      }
    },
    [start],
  );

  const toggle = useCallback((name: string) => {
    setSelection(previous => {
      const names = new Set(previous.picked);
      if (!names.delete(name)) names.add(name);
      return { picked: names, update: names.size > 0 && previous.update };
    });
  }, []);

  const openDetail = useCallback(
    async (app: SoftwareApp, categories: SoftwareCategory[], selected: boolean) => {
      const address = location.hash;
      const { openAppDetail } = await import("./app_detail");
      if (location.hash !== address) return;
      openAppDetail({
        app,
        categories,
        picked: selected,
        activity,
        onToggle: () => toggle(app.name),
        onInstall: () => install([app.name], app.installed, "Install"),
      });
    },
    [activity, install, toggle],
  );

  const openApp = useCallback(
    async (name: string) => {
      const address = location.hash;
      const catalog = await software().catch(() => null);
      if (location.hash !== address) return;
      const app = catalog?.apps.find(candidate => candidate.name === name);
      if (app && catalog) await openDetail(app, catalog.categories, picked.has(name));
      else toast(catalog ? `${name} cannot be installed on this system.` : "The app catalog didn't load. Browse says why.");
    },
    [openDetail, picked],
  );

  const onUpdate = useCallback((names: string[]) => install(names, true, "Update"), [install]);
  const names = [...picked];
  return (
    <section className="view apps enter">
      <header className="store-hero">
        <div className="store-top">
          <h1>Apps</h1>
          <div className="view-actions">
            {ask}
            <Button glyph="terminal" onClick={() => editFile(activity, MY_CATALOG)}>
              Edit my catalog
            </Button>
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
      <Suspense fallback={<p className="boot-note">Loading apps…</p>}>
        {section === "activity" ? (
          <ProjectActivity context={context} rest={rest} openApp={openApp} />
        ) : section === "updates" ? (
          <Updates activity={activity} onUpdate={onUpdate} />
        ) : (
          <Browse
            activity={activity}
            rest={rest}
            picked={picked}
            toggle={toggle}
            start={start}
            openDetail={openDetail}
            selectAll={apps =>
              setSelection({
                picked: new Set([...picked, ...apps.map(app => app.name)]),
                update: update || apps.every(app => app.installed),
              })
            }
          />
        )}
      </Suspense>
      {names.length > 0 && section !== "updates" && (
        <div className="tray">
          <div className="tray-faces">
            {names.slice(0, 5).map(name => (
              <Avatar key={name} name={name} size={30} />
            ))}
            {names.length > 5 && <span className="tray-more">+{names.length - 5}</span>}
          </div>
          <strong>{plural(names.length, "app")} selected</strong>
          <button className="mini-toggle" type="button" role="switch" aria-checked={update} onClick={() => setSelection({ picked, update: !update })}>
            <i className="switch" />
            <span>Also update ones already installed</span>
          </button>
          <span className="spacer" />
          <Button className="ghost" onClick={() => setSelection(empty())}>
            Clear
          </Button>
          <Button glyph="download" primary onClick={() => install(names, update, "Install")}>
            Install {plural(names.length, "app")}
          </Button>
        </div>
      )}
    </section>
  );
}
