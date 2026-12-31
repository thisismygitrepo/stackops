import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { editFile } from "../../../space_kit";
import { button, copyChip, notice, pill, sectionHead } from "../../../widgets";
import { plural } from "../../../words";
import { KINDS, reachable, scheduleWords } from "./words";

// The registered routines: one row for each workflow file in Dagu's folder, with when it runs, what it runs and on which machine, read from
// the file as it is written. What ran, how long it took and what it printed is Dagu's to show, on its own page, so each row and the
// section under the list lead there and nothing of it is copied here.
export function Registered({ activity, onNew, standing }: { activity: AppContext["activity"]; onNew(): void; standing: Wire.RoutinesStanding }) {
  function where(routine: Wire.RoutineSummary) {
    if (routine.reach === "this_machine") return pill("This machine", "good");
    if (routine.reach === "another_machine") return pill(`Only on ${routine.machine}`, "warn");
    if (routine.reach === "every_machine") return pill("Every machine");
    return pill("Its own conditions");
  }

  function row(routine: Wire.RoutineSummary, page: string | null) {
    const edit = button({
      label: "Edit",
      glyph: "pencil",
      small: true,
      title: "Opens the workflow file in a text editor inside the activity panel.",
      onclick: () => editFile(activity, { title: routine.name, kind: "file", path: routine.path }),
    });
    if (routine.problem) {
      return (
        <li key={routine.path} className="routine-row broken">
          <div className="routine-main">
            <div className="routine-name">
              <strong>{routine.name}</strong>
              {pill("Could not be read", "bad")}
            </div>
            <p className="routine-blurb">{routine.problem}</p>
          </div>
          <div className="routine-actions">{edit}</div>
        </li>
      );
    }
    const kind = routine.kind && KINDS[routine.kind];
    const more = routine.steps > 1 ? ` · first of ${routine.steps} steps` : "";
    return (
      <li key={routine.path} className={`routine-row${routine.reach === "another_machine" ? " elsewhere" : ""}`}>
        <div className="routine-main">
          <div className="routine-name">
            <strong>{routine.name}</strong>
            {kind && pill(kind.pill, "accent")}
          </div>
          {routine.description && <p className="routine-blurb">{routine.description}</p>}
          {routine.command ? (
            <div className="routine-command">
              {copyChip(routine.command)}
              {more && <span className="dim">{more}</span>}
            </div>
          ) : (
            <p className="routine-blurb dim">Its first step runs no command of its own.</p>
          )}
        </div>
        <div className="routine-facts">
          <span className="routine-when" title={routine.schedule && `Its schedule, as its file has it: ${routine.schedule}`}>
            {icon("clock", 14)}
            <span>{routine.schedule ? scheduleWords(routine.schedule) : "Only by hand"}</span>
          </span>
          {where(routine)}
        </div>
        <div className="routine-actions">
          {edit}
          {page && (
            <a
              className="btn plain small"
              href={`${page}/dags/${encodeURIComponent(routine.name)}`}
              target="_blank"
              rel="noreferrer"
              title="This routine on Dagu's own page: its runs, their output and Run now."
            >
              {icon("external", 14)}
              <span>Runs</span>
            </a>
          )}
        </div>
      </li>
    );
  }

  const ready = standing.dagu !== null && ["linked", "local"].includes(standing.folder);
  const page = standing.web_pids.length > 0 ? reachable(standing.web_address) : null;
  const here = standing.routines.filter(routine => routine.reach !== "another_machine").length;
  const count =
    standing.routines.length === 0
      ? ""
      : here === standing.routines.length
        ? plural(here, "routine")
        : `${plural(standing.routines.length, "routine")} · ${here} for this machine`;
  const list = standing.routines.length ? (
    <ul className="routines-list">{standing.routines.map(routine => row(routine, page))}</ul>
  ) : (
    notice({
      glyph: "clock",
      title: "No routine yet",
      body: "A routine runs one of your saved prompts, scripts or layouts at the times you choose.",
      action: button({ label: "New routine", glyph: "plus", small: true, onclick: onNew }),
    })
  );

  const about = <p>Dagu keeps what ran, how long it took and what it printed, and shows it on its own page, with Run now and Stop.</p>;
  const runs = page ? (
    <a className="btn plain" href={page} target="_blank" rel="noreferrer">
      {icon("external", 16)}
      <span>Open Dagu</span>
    </a>
  ) : standing.web_pids.length > 0 ? (
    <p className="dim">
      {"This browser cannot reach it: Dagu serves it on the machine itself, at "}
      {copyChip(standing.web_address)}
    </p>
  ) : (
    <p className="dim">
      {"Once Dagu is running, its page is at "}
      {copyChip(standing.web_address)}
    </p>
  );
  // Until Dagu and its folder are there, the cards above are the whole page: an empty list and a page that does not exist yet say nothing.
  if (!ready && standing.routines.length === 0) return null;
  return (
    <div>
      <section className="block">
        {sectionHead("Registered routines", <span className="count">{count}</span>)}
        <div className="routines-list-holder">{list}</div>
      </section>
      {standing.dagu !== null && (
        <section className="block">
          {sectionHead("Runs and history")}
          <div className="routines-runs">
            {about}
            {runs}
          </div>
        </section>
      )}
    </div>
  );
}
