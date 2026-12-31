import { useState, useMemo } from "react";
import type { PageProps } from "../../Panel";
import type * as Wire from "../../../../api/contracts";
import { LiveCommand } from "../../LiveCommand";
import { button, notice } from "../../widgets";
import { AddToAgents } from "./health_add";
import { renderDetail } from "./health_detail";
import { prepare, type HealthView } from "./health_model";
import { renderOverview } from "./health_overview";

// The check looks from the folder in the top bar, at every agent and every kind of thing, so there is nothing to adjust here.
const options = { title: "Health check", path: "agents doctor", extra: ["--json"], tunable: false };
type Reports = Wire.DoctorReportPayload[];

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
        : renderOverview({ agents, view, update, activity: context.activity })}
    </div>
  );
}
export function Page({ context, rest }: PageProps) {
  return (
    <div className="agents-section">
      <LiveCommand options={options} count={(_: Reports) => ""}>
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
      {!rest[0] && <AddToAgents tools={context.tools} />}
    </div>
  );
}
