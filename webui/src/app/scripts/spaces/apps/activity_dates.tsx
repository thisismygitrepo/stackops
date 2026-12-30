import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { CatalogId, CatalogView, RunSummary } from "../../../../api/contracts";
import { Icon, tildify, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { replay } from "../../motion";
import { confirmAction } from "../../overlays";
import { editFile } from "../../space_kit";
import { pathChip } from "../../widgets";
import { relativeTime } from "../../words";
import { readingOf, type Model } from "./activity_model";
import { CATALOGS, MY_CATALOG, MY_CATALOG_HASH, REFRESH_PATH, UPDATE_HASH, appCount, catalogOf, dayText, type Scope } from "./activity_words";

const REFRESH_TOKENS = REFRESH_PATH.split(" ");
const RUN_TITLES = { library: "Refresh the dates of the built-in catalog", user: "Refresh the dates of my catalog" };

// Which of the two catalogs a run refreshes, read off its own arguments, so a refresh started from the command's form counts too. Nothing
// for any other run, and for a refresh that was pointed at another file.
function refreshedCatalog(runArguments: string[]) {
  if (
    !REFRESH_TOKENS.every((token, index) => runArguments[index] === token) ||
    runArguments.some(token => token === "--custom-path" || token === "-p")
  )
    return undefined;
  const at = runArguments.findIndex(token => token === "--source" || token === "-s");
  return at < 0 ? "library" : catalogOf(runArguments[at + 1]);
}

// What a refresh is about to do, in the words of the question asked before it. Asked only where the file loses something or git notices.
function question(catalog: CatalogView, reportPath: string) {
  const home = state.boot.home;
  const asks = `StackOps asks GitHub when each of the ${catalog.repositories.toLocaleString()} projects last changed. No sign-in is needed.`;
  const table = `It also saves the dates as a table in ${tildify(reportPath, home)}.`;
  if (catalog.id === "library") {
    return {
      title: "Refresh the dates of the built-in catalog?",
      confirm: "Refresh",
      body: `${asks} It then writes the dates into ${tildify(catalog.path, home)}. That file belongs to your StackOps source folder, so git will show it as changed. ${table}`,
    };
  }
  return {
    title: "Refresh the dates of my catalog?",
    confirm: "Refresh",
    body: `${asks} It then writes ${tildify(catalog.path, home)} again in its own layout. Comments, blank lines and your own layout in that file are lost. Every app and its settings stay. ${table}`,
  };
}

function Blocked({ catalog, activity }: { catalog: CatalogView; activity: AppContext["activity"] }) {
  switch (catalog.blocker) {
    case "packaged":
      return (
        <>
          <span>These dates come with StackOps, and each release brings newer ones.</span>
          <a className="link" href={UPDATE_HASH}>
            Update StackOps
          </a>
        </>
      );
    case "missing":
      return (
        <>
          <span>You have no catalog of your own yet. Apps you add to one are listed here with the built-in ones.</span>
          <a className="link" href={MY_CATALOG_HASH}>
            Set one up
          </a>
        </>
      );
    case "nothing":
      return (
        <span>
          {catalog.entries === 0
            ? "Add an app whose project is on GitHub, and its date is read from here."
            : "Only an app whose project is on GitHub has a date to read."}
        </span>
      );
    case "unreadable":
      return (
        <>
          <span>Its dates cannot be refreshed until this is fixed. {catalog.problem}</span>
          {catalog.id === "user" && (
            <>
              <Button small glyph="terminal" onClick={() => editFile(activity, MY_CATALOG)}>
                Edit my catalog
              </Button>
              {agentButton(
                activity,
                filePlace(MY_CATALOG, {
                  notes: [`The web UI could not read the app catalog: ${catalog.problem}`],
                  ideas: ["Fix what is wrong with this file"],
                }),
                { small: true },
              )}
            </>
          )}
        </>
      );
    case "":
      return null;
  }
}

function Outcome({ run, waits }: { run?: RunSummary; waits: boolean }) {
  if (run?.exit_code === null)
    return (
      <>
        <i className="ring" />
        <span>Asking GitHub now. The list updates when it ends.</span>
      </>
    );
  if (waits) return <span className="dim">Waits until the other refresh ends.</span>;
  if (!run || run.finished_at === null) return null;
  const when = relativeTime(run.finished_at);
  if (run.stopped) return <span className="pill warn">Stopped {when}</span>;
  if (run.exit_code === 0) return <span className="pill good">Refreshed {when}</span>;
  return (
    <>
      <span className="pill bad">The refresh {when} had a problem</span>
      <span className="dim">Dates that GitHub did not give stayed as they were.</span>
    </>
  );
}

type Props = {
  context: AppContext;
  model: Model;
  reload: () => Promise<Model | null>;
  point: { catalog: Scope } | null;
};

export const Dates = memo(function Dates({ context: { activity, tools }, model, reload, point }: Props) {
  const [starting, setStarting] = useState(false);
  const section = useRef<HTMLElement>(null);
  const { visible } = useSyncExternalStore(activity.subscribe, activity.getSnapshot);
  const runs: Partial<Record<CatalogId, RunSummary>> = {};
  for (const { summary } of visible) {
    const id = refreshedCatalog(summary.arguments);
    if (id === "library" || id === "user") runs[id] = summary;
  }
  const busy = Object.values(runs).some(run => run.exit_code === null);

  useLayoutEffect(() => {
    if (!point || !section.current) return;
    const selector = point.catalog === "both" ? "[data-catalog]" : `[data-catalog="${point.catalog}"]`;
    const button = section.current.querySelector<HTMLButtonElement>(`${selector} button:enabled`);
    const row = button?.closest<HTMLElement>("[data-catalog]") ?? section.current.querySelector<HTMLElement>(selector);
    section.current.scrollIntoView({ block: "center", behavior: "smooth" });
    if (row) replay(row, "apps-activity-flash");
    button?.focus({ preventScroll: true });
  }, [point]);

  async function refresh(id: CatalogId) {
    if (starting) return;
    setStarting(true);
    try {
      const current = await reload();
      const catalog = current?.catalogs.get(id);
      if (!catalog || !current || catalog.blocker) return;
      if ((catalog.tracked || catalog.reformats) && !(await confirmAction(question(catalog, current.reportPath)))) return;
      await activity.start({ title: RUN_TITLES[id], emoji: "🔄", arguments: [...REFRESH_TOKENS, "--source", id], interactive: false, reveal: true });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setStarting(false);
    }
  }

  return (
    <section ref={section} className="apps-activity-dates">
      <div className="section-head">
        <h2>Saved dates</h2>
        <span className="dim">StackOps saves each date when it asks GitHub, and shows the saved one until you refresh.</span>
        <span className="spacer" />
        <Button
          glyph="sliders"
          small
          title="The refresh command's own form: another catalog file, or another place for the table of dates"
          onClick={() => tools.open(REFRESH_PATH, { plain: true, preset: { source: "user" } })}
        >
          All options
        </Button>
      </div>
      <div className="apps-activity-catalogs">
        {[...model.catalogs.values()].map(catalog => {
          const words = CATALOGS[catalog.id];
          const reading = readingOf(model.projects, catalog.id);
          const run = runs[catalog.id];
          const running = run?.exit_code === null;
          const facts = !catalog.exists
            ? "Not set up"
            : catalog.entries === 0
              ? catalog.blocker === "unreadable"
                ? "Could not be read"
                : "No apps in it yet"
              : `${catalog.apps === 0 ? "None" : catalog.apps.toLocaleString()} of its ${appCount(catalog.entries)} ${catalog.apps <= 1 ? "is" : "are"} on GitHub`;
          return (
            <article key={catalog.id} className={`apps-activity-catalog${catalog.blocker ? " blocked" : ""}`} data-catalog={catalog.id}>
              <span className="tile" style={{ "--hue": words.hue, "--size": "38px" } as CSSProperties}>
                <Icon name={words.glyph} size={17} />
              </span>
              <div className="apps-activity-catalog-text">
                <strong>{words.title}</strong>
                <div>
                  <span className="dim">{facts}</span>
                  {!catalog.blocker && pathChip(catalog.path)}
                </div>
              </div>
              {catalog.apps > 0 && (
                <div className="apps-activity-reading">
                  <strong>
                    {reading.usual ? `${reading.mixed ? "Most dates" : "Dates"} read ${relativeTime(reading.usual)}` : "Dates never read"}
                  </strong>
                  <span className="dim">
                    {[reading.usual && dayText(reading.usual), reading.unread > 0 && `${appCount(reading.unread)} with no date yet`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              )}
              <div className="apps-activity-act">
                <Button
                  small
                  glyph="sync"
                  primary={!catalog.blocker}
                  disabled={Boolean(catalog.blocker) || busy || starting}
                  onClick={() => refresh(catalog.id)}
                >
                  {running ? "Refreshing…" : "Refresh dates"}
                </Button>
                {run && (
                  <button className="link" type="button" onClick={() => activity.reveal(run.id)}>
                    Show the run
                  </button>
                )}
              </div>
              <div className="apps-activity-note">
                <Blocked catalog={catalog} activity={activity} />
                <Outcome run={run} waits={busy && !running && !catalog.blocker} />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
});
