import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { query } from "../../data";
import { usePanel } from "../../live_panel";
import { avatar, button, notice } from "../../widgets";
import { plural } from "../../words";
import { type WorkbenchArea, areaHead, cardHead, installButton, panelTool, pathText, statusPill } from "./workbench_kit";

const PREVIEW_ALL = { all_workspaces: "on", dry_run: "on" };
const MOODS: Record<Wire.HerdrStatus, Parameters<typeof statusPill>> = {
  working: ["Working", "accent", "bolt"],
  idle: ["Idle", "", null],
  done: ["Finished", "good", "check"],
  blocked: ["Waiting on you", "warn", "alert"],
  unknown: ["Unknown", "", null],
};
export function LoopsArea({ context: { tools }, setStatus, failStatus }: WorkbenchArea) {
  const [closable, setClosable] = useState(0);
  const clearButton = (count: number) =>
    button({
      label: `Clear ${plural(count, "old record")}`,
      glyph: "trash",
      small: true,
      onclick: () => tools.open("agents iter clean", { preset: PREVIEW_ALL }),
    });

  function loopCard(loop: Wire.IterWorkspaceStatus) {
    const { workspace, plan } = loop;
    const mood = statusPill(...MOODS[workspace.agent_status]);
    const agent = loop.latest_agent;
    const closable = plan.closable_tabs.length;
    return (
      <article className="wb-card lit">
        {cardHead(
          avatar(workspace.label, 44),
          workspace.label,
          loop.latest_iteration === null ? "No round yet" : `Round ${loop.latest_iteration}`,
          mood,
        )}
        {agent && (
          <p className="wb-note">{`${agent.display_agent ?? agent.agent ?? "An agent"} has the current round${loop.latest_agent_tab ? `, in the tab “${loop.latest_agent_tab.label}”` : ""}.`}</p>
        )}
        <span className="stat-label">{`${plural(plan.tabs.length, "tab")} · ${closable} finished and safe to close · ${plan.retained_tabs.length + plan.protected_tabs.length} kept`}</span>
        <footer>
          {agent?.cwd ? pathText(agent.cwd) : <span />}
          {closable > 0 &&
            button({
              label: "Close finished tabs",
              glyph: "stop",
              small: true,
              onclick: () => tools.open("agents iter close", { preset: { workspace_id: workspace.workspace_id, dry_run: "on" } }),
            })}
        </footer>
      </article>
    );
  }

  const loops = usePanel({
    title: "Loops in progress",
    skeletonShape: "card",
    onFail: failStatus,
    // One loop has its own button on its card; this one is for closing the finished tabs of all of them. It shows the plan first.
    actions: closable > 0 && panelTool(tools, "agents iter close", { label: "Close all finished tabs", glyph: "stop", preset: PREVIEW_ALL }),
    load: async (fresh: boolean) => {
      const [status, leftovers] = await Promise.allSettled([
        query<Wire.IterWorkspaceStatus[]>(["agents", "iter", "status", "--all", "--json"], fresh),
        query<Wire.AgentOpsCacheCleanResult>(["agents", "iter", "clean", "--all", "--dry-run", "--json"], fresh),
      ]);
      if (status.status === "rejected") throw status.reason;
      return {
        loops: Array.isArray(status.value.json) ? status.value.json : [],
        leftovers: leftovers.status === "fulfilled" ? (leftovers.value.json?.removed_runs?.length ?? 0) : 0,
      };
    },
    explain: (error: Error) => {
      // Herdr is installed and is not running: no loop can be running, which is how things stand and not a failure of this view.
      if (/server_not_running/.test(error.message)) {
        setStatus("Nothing running", "");
        setClosable(0);
        return notice({
          glyph: "lanes",
          title: "No loops are running",
          body: "A loop is an agent working toward a goal in rounds, handing over to a fresh agent each time. It runs inside Herdr, which is not running on this machine.",
        });
      }
      if (!/herdr/i.test(error.message) || !/not found/i.test(error.message)) return null;
      setStatus("Loops need Herdr", "");
      return notice({
        glyph: "lanes",
        title: "Loops need Herdr",
        body: "A loop runs inside Herdr, a workspace that keeps each round of an agent's work in its own tab. Install it to use loops.",
        action: installButton(tools, "herdr", "Install Herdr"),
      });
    },
    render: (data, { setCount }) => {
      const closable = data.loops.reduce((total, loop) => total + loop.plan.closable_tabs.length, 0);
      setClosable(data.loops.length > 1 ? closable : 0);
      setCount(data.loops.length ? `${plural(data.loops.length, "loop")} · ${plural(closable, "tab")} ready to close` : "");
      setStatus(data.loops.length ? `${plural(data.loops.length, "loop")} running` : "Nothing running", data.loops.length ? "good" : "");
      if (data.loops.length === 0) {
        return notice({
          glyph: "lanes",
          title: "No loops are running",
          body: `A loop is an agent working toward a goal in rounds, handing over to a fresh agent each time. ${data.leftovers ? "Earlier loops left some records behind in this project." : "Running ones show up here."}`,
          action: data.leftovers > 0 && clearButton(data.leftovers),
        });
      }
      return (
        <div className="stack">
          <div className="card-grid wide">{data.loops.map(loopCard)}</div>
          {data.leftovers > 0 && (
            <div className="wb-line">
              <span className="dim">Earlier loops left records behind in this project.</span>
              {clearButton(data.leftovers)}
            </div>
          )}
        </div>
      );
    },
  });

  const element = (
    <div className="wb-area">
      {areaHead({ lede: "Agents working toward a goal in rounds, each round handing over to a fresh agent." })}
      {loops.view}
    </div>
  );
  return element;
}
