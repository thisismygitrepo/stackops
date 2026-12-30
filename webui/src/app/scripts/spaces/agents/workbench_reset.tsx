import { useState } from "react";
import { Segments } from "../../controls";
import { More, barList, stateCard, statRow, tally } from "./workbench_kit";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { icon } from "../../../../scripts/dom";
import { query } from "../../data";
import { usePanel } from "../../live_panel";
import { dataTable } from "../../result_view";
import { button, notice } from "../../widgets";
import { plural } from "../../words";

const SCOPES = [
  ["all", "Everywhere"],
  ["workspace", "This project"],
  ["user", "Your account"],
] as const;
const KINDS: Record<string, string> = {
  skill: "Skills",
  instructions: "Instruction files",
  configuration: "Settings",
  plugin: "Plugins",
  mcp: "Tool servers",
  workspace: "Project scratch folders",
};
const HOMES: Record<Wire.DoctorOrigin, string> = {
  admin: "Administrator",
  global: "Your account",
  local: "This project",
  system: "Built into the agent",
};
const BAR_LIMIT = 7;

// Built only when opened: the full list can run to hundreds of rows.
function fold(title: string, size: number, build: () => React.ReactNode) {
  return (
    <More
      title={
        <>
          {icon("chevron", 13)}
          <span>{title}</span>
          <b>{size}</b>
        </>
      }
      build={build}
    />
  );
}

// The plan is read with the preview-only form of the command. Applying a reset is only ever reachable through the tool sheet.
export function useResetPanel({ tools }: { tools: AppContext["tools"] }) {
  const [scope, select] = useState<(typeof SCOPES)[number][0]>("all");
  const picker = (
    <Segments
      options={SCOPES}
      chosen={scope}
      onPick={value => {
        select(value);
        panel.refresh();
      }}
    />
  );

  const panel = usePanel({
    title: "If you reset your agents",
    actions: [picker],
    skeletonShape: "card",
    load: async (fresh: boolean) => (await query<Wire.ResetPayload>(["agents", "reset", "--scope", scope, "--json"], fresh)).json,
    render: (data, { setCount }) => {
      if (!data) throw new Error("No reset preview was returned.");
      const { entries, changes, blockers } = data.plan;
      const blocked = blockers.length > 0;
      setCount(blocked ? "a preview — blocked as it stands" : entries.length ? "a preview — nothing is changed" : "");
      if (entries.length === 0 && !blocked)
        return notice({
          glyph: "check",
          tone: "good",
          title: "Already a clean slate",
          body: "Nothing has been added to your agents here, so there is nothing a reset would remove.",
        });
      const agents = tally(entries, entry => entry.agent);
      const deleted = changes.filter(change => change.action === "remove").length;
      const tiles = [
        { glyph: "sparkle", hue: 262, label: "Additions found", value: entries.length, note: `across ${plural(agents.length, "agent")}` },
        {
          glyph: "trash",
          hue: 350,
          label: "Files a reset would touch",
          value: changes.length,
          note: `${deleted} deleted · ${changes.length - deleted} edited`,
        },
        {
          glyph: blocked ? "alert" : "shield",
          hue: blocked ? 32 : 160,
          label: "In the way",
          value: blockers.length,
          note: blocked ? "a reset stops while these are in scope" : "nothing stops a reset",
        },
      ];
      const rows = () =>
        entries.map(entry => ({
          agent: entry.agent,
          kind: KINDS[entry.event] ?? `Hook · ${entry.event}`,
          name: entry.name,
          where: HOMES[entry.origin],
          state: entry.state,
          file: entry.path,
        }));
      // The button acts on the scope this plan was read for, not on one picked since whose plan is still loading.
      const shown = scope;
      return (
        <div className="stack">
          {blocked &&
            stateCard({
              tone: "warn",
              glyph: "alert",
              title: "A reset of this scope would be refused",
              body: `${plural(blockers.length, "item")} in scope ${blockers.length === 1 ? "is" : "are"} read-only, managed elsewhere or unreadable, and a reset is all or nothing. Narrow it so they fall outside: pick another scope above, or one agent, kind or name in the Reset form. They are listed below.`,
            })}
          {statRow(tiles)}
          <div className="wb-split even">
            <div>
              <span className="stat-label">What they are</span>
              {barList(tally(entries, entry => KINDS[entry.event] ?? "Hooks").slice(0, BAR_LIMIT))}
            </div>
            <div>
              <span className="stat-label">Which agents have them</span>
              {barList(agents.slice(0, BAR_LIMIT))}
            </div>
          </div>
          {fold(blocked ? "Everything in scope" : "Everything a reset would remove", entries.length, () => dataTable(rows()))}
          {blocked &&
            fold("What is in the way", blockers.length, () => (
              <ul className="wb-skipped">
                {blockers.map((reason: string) => (
                  <li>{reason}</li>
                ))}
              </ul>
            ))}
          <div className="wb-line">
            <span className="dim">
              {blocked ? "As it stands, a reset would stop without changing anything." : "A reset is permanent and keeps no backup."}
            </span>
            <span className="wb-line-actions">
              {button({ label: "Reset…", glyph: "trash", small: true, onclick: () => tools.open("agents reset", { preset: { scope: shown } }) })}
            </span>
          </div>
        </div>
      );
    },
  });
  return panel;
}
