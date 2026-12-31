import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import { button, callout } from "../../widgets";
import { openResourceFile } from "./health_file";
import type { HealthAgent, Issue } from "./health_model";

// One problem the check found: what is wrong, what to do about it, and the button that does it. `lead` names the agent where the line
// stands among those of other agents. What the check itself reported is kept behind "Details".
export function issueLine({ activity, agent, issue, lead }: { activity: Activity; agent: HealthAgent; issue: Issue; lead?: string }) {
  const item = agent.items.find(candidate => candidate.path === issue.where);
  const where = issue.where;
  const act =
    issue.kind === "silent" ? (
      <a className="btn small" href={`#/apps/${encodeURIComponent(agent.program)}`}>
        {icon("download", 14)}
        <span>Open it in Apps</span>
      </a>
    ) : (
      where &&
      button({
        label: "Open the file",
        glyph: "eye",
        small: true,
        onclick: () =>
          openResourceFile({
            activity,
            agent: agent.id,
            kind: item?.kind ?? "configuration",
            origin: item?.origin ?? "global",
            path: where,
            status: item?.state ?? null,
            remove: null,
          }),
      })
    );
  return callout({
    tone: issue.tone,
    title: issue.title,
    text: issue.text,
    lead,
    extra: (
      <div className="health-fix">
        {act}
        <details>
          <summary>Details</summary>
          <code>{issue.detail}</code>
        </details>
      </div>
    ),
  });
}
