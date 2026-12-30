import { useState, useMemo } from "react";
import type { PageProps } from "../../Panel";
import type * as Wire from "../../../../api/contracts";
import { LiveCommand } from "../../LiveCommand";
import { button, notice } from "../../widgets";
import { plural } from "../../words";
import { renderDetail } from "./health_detail";
import { prepare, type HealthView } from "./health_model";
import { renderOverview } from "./health_overview";

const options = { title: "Health check", path: "agents doctor", extra: ["--json"], locked: ["agent", "resource"] };
type Reports = Wire.DoctorReportPayload[];
function count(reports: Reports) {
  return reports.length ? plural(reports.length, "agent") + " · " + reports.filter(report => report.executable.installed).length + " installed" : "";
}

function Results({ reports, context, rest }: PageProps & { reports: Reports }) {
  const [view, setView] = useState<HealthView>({ filter: null, term: "", origins: new Set(), showEmpty: false });
  const agents = useMemo(() => prepare(reports), [reports]);

  const index = agents.findIndex(candidate => candidate.id === rest[0]);
  const agent = agents[index];
  const update = (patch: Partial<HealthView>) => setView(previous => ({ ...previous, ...patch }));
  return (
    <div className="health">
      {agent
        ? renderDetail({
            agent,
            kind: rest[1],
            view,
            update,
            activity: context.activity,
            tools: context.tools,
            previous: agents[index - 1],
            next: agents[index + 1],
          })
        : renderOverview({ agents, view, update })}
    </div>
  );
}
export function Page({ context, rest }: PageProps) {
  return (
    <div className="agents-section">
      <LiveCommand options={options} count={count}>
        {(reports, { reload }) =>
          reports.length ? (
            <Results context={context} rest={rest} reports={reports} />
          ) : (
            notice({
              glyph: "alert",
              tone: "bad",
              title: "The check came back empty",
              body: "No agent could be looked at from this folder.",
              action: button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }),
            })
          )
        }
      </LiveCommand>
    </div>
  );
}
