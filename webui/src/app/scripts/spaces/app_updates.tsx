import { memo, useEffect, useState, type CSSProperties } from "react";
import type { SoftwareApp, SoftwareVersion } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { api, on } from "../../../scripts/state";
import type { Activity } from "../activity";
import { Button } from "../controls";
import { software } from "../data";
import { relativeTime } from "../words";
import { removeApp } from "./app_remove";
import { Avatar } from "./apps/avatar";

const GROUPS = [
  ["outdated", "Updates available"],
  ["unknown", "Could not compare"],
  ["current", "Up to date"],
] as const;
const CHECKS_AT_ONCE = 3;
type Props = { activity: Activity; onUpdate: (names: string[]) => void };
type Answer = SoftwareVersion | { error: string };
type Results = { apps: SoftwareApp[]; answers: Map<string, Answer> };
const cache = new WeakMap<SoftwareApp, Promise<Answer>>();

function groupOf(answer: Answer) {
  if ("error" in answer || answer.standing === "unknown") return "unknown";
  return answer.standing === "outdated" ? "outdated" : "current";
}

function Versions({ answer }: { answer?: Answer }) {
  if (!answer) return <span className="skeleton version-wait" />;
  if ("error" in answer)
    return (
      <>
        <span className="pill bad">Check failed</span>
        <span className="dim update-problem" title={answer.error}>
          {answer.error}
        </span>
      </>
    );
  const { installed_version: installed, latest_version: latest, standing } = answer;
  const mine = installed && <span className="version">{installed}</span>;
  const released = <span className="version">{latest}</span>;
  if (!latest)
    return (
      <>
        {mine}
        <span className="pill">No release published</span>
      </>
    );
  if (standing === "outdated")
    return (
      <>
        {mine}
        <Icon name="arrow" size={13} />
        <span className="version new">{latest}</span>
      </>
    );
  if (standing === "current")
    return (
      <>
        {mine}
        <span className="pill good">Up to date</span>
      </>
    );
  if (standing === "ahead")
    return (
      <>
        {mine}
        <span className="pill">Ahead of {latest}</span>
      </>
    );
  return installed ? (
    <>
      {mine}
      {released}
      <span className="pill warn">Different numbering</span>
    </>
  ) : (
    <>
      <span className="pill warn">Installed version unreadable</span>
      <Icon name="arrow" size={13} />
      {released}
    </>
  );
}

const UpdateRow = memo(function UpdateRow({ app, answer, activity, onUpdate }: Props & { app: SoftwareApp; answer?: Answer }) {
  const version = answer && !("error" in answer) ? answer : null;
  const date = version?.released_at;
  return (
    <li className="session-row update-row">
      <Avatar name={app.name} size={40} />
      <div className="session-text">
        <strong>{app.name}</strong>
        <a className="link update-repo" href={`https://github.com/${app.repository}`} target="_blank" rel="noopener noreferrer">
          {app.repository}
        </a>
      </div>
      <div className="update-versions">
        <Versions answer={answer} />
      </div>
      <span className="dim update-when" title={date && new Date(date).toLocaleString()}>
        {date && `Released ${relativeTime(date)}`}
      </span>
      <div className="update-actions">
        {version && (
          <>
            <a className="btn plain small" href={version.release_url} target="_blank" rel="noopener noreferrer" title="Opens the release on GitHub">
              <Icon name="external" size={14} />
              <span>{version.latest_version ? "Release notes" : "Releases"}</span>
            </a>
            {groupOf(version) !== "current" && version.latest_version && (
              <Button glyph="download" small primary onClick={() => onUpdate([app.name])}>
                Update
              </Button>
            )}
          </>
        )}
        <button
          className="icon-btn danger"
          type="button"
          title={`Delete ${app.name}`}
          aria-label={`Delete ${app.name}`}
          onClick={() => removeApp(app, activity)}
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
    </li>
  );
});

export default function Updates({ activity, onUpdate }: Props) {
  const [results, setResults] = useState<Results>();
  const [failure, setFailure] = useState("");
  const [refresh, setRefresh] = useState(0);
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
      setFailure("");
      setResults(undefined);
      let apps: SoftwareApp[];
      try {
        apps = (await software(fresh)).apps.filter(app => app.installed && app.repository);
      } catch (error) {
        if (mine === revision) setFailure(error instanceof Error ? error.message : String(error));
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
    void check(refresh > 0);
    const stop = on("data-stale", () => {
      void check(false);
    });
    return () => {
      cancel();
      stop();
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);

  const apps = results?.apps ?? [];
  const answers = results?.answers;
  const done = answers?.size ?? 0;
  const checking = !failure && (!results || done < apps.length);
  const groups: Record<(typeof GROUPS)[number][0], SoftwareApp[]> = { outdated: [], current: [], unknown: [] };
  for (const app of apps) {
    const answer = answers?.get(app.name);
    if (answer) groups[groupOf(answer)].push(app);
  }
  const none = (settled: string) => (checking ? "none so far" : apps.length ? settled : "");
  const { outdated, current, unknown } = groups;
  const tiles = [
    { glyph: "cube", hue: 252, label: "From GitHub", count: apps.length, hint: "installed on this machine" },
    {
      glyph: "download",
      hue: 30,
      label: "Updates available",
      count: outdated.length,
      hint: outdated.length ? "a newer release is out" : none("nothing to do"),
    },
    { glyph: "check", hue: 155, label: "Up to date", count: current.length, hint: current.length ? "on the latest release" : none("none of them") },
    {
      glyph: "info",
      hue: 200,
      label: "Could not compare",
      count: unknown.length,
      hint: unknown.length ? "version unreadable, or no release" : none("every version was readable"),
    },
  ];
  const row = (app: SoftwareApp) => <UpdateRow key={app.name} app={app} answer={answers?.get(app.name)} activity={activity} onUpdate={onUpdate} />;
  const requestRefresh = () => setRefresh(revision => revision + 1);
  return (
    <section className={`panel updates-panel${checking ? " loading" : ""}`}>
      <header className="panel-head">
        <h2>Installed from GitHub</h2>
        <span className="count">{checking && (results ? `Checking ${done} of ${apps.length}…` : "Reading the catalog…")}</span>
        <span className="spacer" />
        {!checking && outdated.length > 1 && (
          <Button glyph="download" small primary onClick={() => onUpdate(outdated.map(app => app.name))}>
            Update all {outdated.length}
          </Button>
        )}
        <button className="icon-btn" type="button" title="Ask GitHub again" aria-label="Ask GitHub again" onClick={requestRefresh}>
          <Icon name="refresh" size={16} />
        </button>
      </header>
      <div className="panel-body stack">
        <div className="stats">
          {tiles.map(({ glyph, hue, label, count, hint }) => (
            <div key={glyph} className={`stat lit${results || failure ? " ready" : ""}`}>
              <span className="tile" style={{ "--hue": hue, "--size": "38px" } as CSSProperties}>
                <Icon name={glyph} size={17} />
              </span>
              <div className="stat-text">
                <span className="stat-label">{label}</span>
                <strong>{count}</strong>
                <span className="stat-hint">{hint}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="update-list">
          {failure ? (
            <div className="notice bad">
              <h3>The app catalog didn't load</h3>
              <p>{failure}</p>
              <Button small glyph="refresh" onClick={requestRefresh}>
                Try again
              </Button>
            </div>
          ) : checking ? (
            <ul className="session-list">{apps.map(row)}</ul>
          ) : !apps.length ? (
            <div className="notice">
              <h3>Nothing here comes from GitHub yet</h3>
              <p>Apps downloaded from a GitHub repository are listed here once installed, with the version you have and the latest one.</p>
            </div>
          ) : (
            GROUPS.map(
              ([id, title]) =>
                groups[id].length > 0 && (
                  <section key={id} className="update-group">
                    <h3>
                      {title}
                      <b>{groups[id].length}</b>
                    </h3>
                    <ul className="session-list">{groups[id].map(row)}</ul>
                  </section>
                ),
            )
          )}
        </div>
      </div>
    </section>
  );
}
