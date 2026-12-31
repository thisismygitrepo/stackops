import { useEffect, useRef, useState } from "react";
import type { SoftwareApp } from "../../../api/contracts";
import { api, on } from "../../../scripts/state";
import type { Activity } from "../activity";
import { Button } from "../controls";
import { software } from "../data";
import { plural } from "../words";
import { CatalogProblem, type Problem } from "./apps/catalog_problem";
import type { Picked } from "./apps/selection";
import { groupOf, UpdateRow, type Answer } from "./apps/update_row";

const GROUPS = [
  ["outdated", "Updates available"],
  ["unknown", "Could not compare"],
  ["current", "Up to date"],
] as const;
const CHECKS_AT_ONCE = 3;
type Props = {
  activity: Activity;
  refresh: number;
  picked: Picked;
  toggle: (app: SoftwareApp) => void;
  openApp: (name: string) => void;
  updateAll: (names: string[]) => void;
};
type Results = { apps: SoftwareApp[]; answers: Map<string, Answer> };
const cache = new WeakMap<SoftwareApp, Promise<Answer>>();

export default function Updates({ activity, refresh, picked, toggle, openApp, updateAll }: Props) {
  const [results, setResults] = useState<Results>();
  const [problem, setProblem] = useState<Problem>();
  const [attempt, retry] = useState(0);
  const seen = useRef(refresh);
  useEffect(() => {
    let revision = 0;
    let frame = 0;
    let paused: PromiseWithResolvers<void> | undefined;
    function resume() {
      paused?.resolve();
      paused = undefined;
    }
    function cancel() {
      revision++;
      cancelAnimationFrame(frame);
      frame = 0;
      resume();
    }
    async function check(fresh: boolean) {
      cancel();
      const mine = revision;
      while (document.hidden && mine === revision) await (paused ??= Promise.withResolvers<void>()).promise;
      if (mine !== revision) return;
      setProblem(undefined);
      setResults(undefined);
      let apps: SoftwareApp[];
      try {
        apps = (await software(fresh)).apps.filter(app => app.installed && app.repository);
      } catch (error) {
        if (mine !== revision) return;
        const message = error instanceof Error ? error.message : String(error);
        setProblem({ message, file: error instanceof Error && "status" in error && error.status === 422 });
        return;
      }
      if (mine !== revision) return;
      const answers = new Map<string, Answer>();
      setResults({ apps, answers: new Map() });
      const queue = apps.values();
      async function worker() {
        for (const app of queue) {
          while (document.hidden && mine === revision) await (paused ??= Promise.withResolvers<void>()).promise;
          if (mine !== revision) return;
          let pending = cache.get(app);
          if (!pending) {
            pending = api.softwareVersion(app.name, fresh).catch((error: Error) => ({ error: error.message }));
            cache.set(app, pending);
          }
          const answer = await pending;
          if (mine !== revision) return;
          answers.set(app.name, answer);
          if (!frame)
            frame = requestAnimationFrame(() => {
              frame = 0;
              setResults({ apps, answers: new Map(answers) });
            });
        }
      }
      await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, worker));
      if (mine !== revision) return;
      cancelAnimationFrame(frame);
      frame = 0;
      setResults({ apps, answers });
    }
    document.addEventListener("visibilitychange", resume);
    // Asked for by hand, GitHub is asked again; arriving on the page, an answer from the last few minutes will do.
    const asked = seen.current !== refresh || attempt > 0;
    seen.current = refresh;
    void check(asked);
    const stop = on("data-stale", () => {
      void check(false);
    });
    return () => {
      cancel();
      stop();
      document.removeEventListener("visibilitychange", resume);
    };
  }, [attempt, refresh]);

  const apps = results?.apps ?? [];
  const answers = results?.answers;
  const done = answers?.size ?? 0;
  const checking = !problem && (!results || done < apps.length);
  const groups: Record<(typeof GROUPS)[number][0], SoftwareApp[]> = { outdated: [], current: [], unknown: [] };
  for (const app of apps) {
    const answer = answers?.get(app.name);
    if (answer) groups[groupOf(answer)].push(app);
  }
  const { outdated } = groups;
  const failed = groups.unknown.filter(app => "error" in (answers?.get(app.name) ?? {})).length;
  const filled = GROUPS.filter(([id]) => groups[id].length > 0);
  const row = (app: SoftwareApp) => (
    <UpdateRow key={app.name} app={app} answer={answers?.get(app.name)} selected={picked.has(app.name)} toggle={toggle} openApp={openApp} />
  );
  const headline = checking
    ? "Checking for updates…"
    : outdated.length
      ? `${plural(outdated.length, "update")} available`
      : failed
        ? `${plural(failed, "check")} failed`
        : groups.unknown.length
          ? "No update found"
          : "Everything is up to date";
  if (problem) return <CatalogProblem activity={activity} problem={problem} retry={() => retry(attempt + 1)} />;
  if (results && !apps.length)
    return (
      <div className="notice">
        <h3>No installed app comes from GitHub yet</h3>
        <p>An app that is downloaded from a GitHub project shows here once it is installed, with the version you have and the latest one.</p>
        <a className="btn plain small" href="#/apps">
          Browse apps
        </a>
      </div>
    );
  return (
    <section className={`panel updates-panel${checking ? " loading" : ""}`}>
      <header className="panel-head">
        <h2>{headline}</h2>
        <span className="count">
          {!results ? "Reading the catalog" : checking ? `${done} of ${plural(apps.length, "app")}` : `${plural(apps.length, "app")} checked`}
        </span>
        <span className="spacer" />
        {!checking && outdated.length > 0 && (
          <Button glyph="download" small primary={!picked.size} onClick={() => updateAll(outdated.map(app => app.name))}>
            {outdated.length === 1 ? `Update ${outdated[0].name}` : `Update all ${outdated.length}`}
          </Button>
        )}
      </header>
      <div className="panel-body update-list">
        {!results ? (
          <div>
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="skeleton row" />
            ))}
          </div>
        ) : checking ? (
          <ul className="session-list">{apps.map(row)}</ul>
        ) : (
          filled.map(([id, title]) => (
            <section key={id} className="update-group">
              {filled.length > 1 && id !== "outdated" && (
                <h3>
                  {title}
                  <b>{groups[id].length}</b>
                </h3>
              )}
              <ul className="session-list">{groups[id].map(row)}</ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}
