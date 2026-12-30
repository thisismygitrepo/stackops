import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { h } from "../../../../scripts/dom";
import { createLivePanel } from "../../live_panel";
import { replay } from "../../motion";
import { button, notice } from "../../widgets";
import { plural } from "../../words";
import { renderDetail } from "./health_detail";
import { prepare, type HealthAgent, type HealthView } from "./health_model";
import { renderOverview } from "./health_overview";

// The address is #/agents/health for everyone, #/agents/health/<agent> for one, and #/agents/health/<agent>/<kind> for one kind of thing it uses.
export function createHealthSection({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const view: HealthView = { filter: null, term: "", origins: new Set(), showEmpty: false };
  const holder = h("div", { class: "health" });
  let agents: HealthAgent[] | null = null;
  let route: string[] = [];
  let shownKey: string | null = null;

  function paint() {
    if (!agents) return;
    const index = agents.findIndex((candidate) => candidate.id === route[0]);
    const agent = agents[index];
    const key = agent?.id ?? "";
    // A kind tab goes through the address, and that rebuilds the agent's view, so a tab pressed with the keyboard is given its focus back.
    // A design choice: the rest of the view (the rows shown, an open fold) starts over on a tab press and on a refresh, which keeps one way of painting.
    const onTab = holder.contains(document.activeElement) && document.activeElement?.closest(".health-kinds");
    holder.replaceChildren(agent ? renderDetail({ agent, kind: route[1], view, activity, tools, previous: agents[index - 1], next: agents[index + 1] }) : renderOverview({ agents, view }));
    if (onTab) holder.querySelector<HTMLElement>(`.health-kinds [aria-pressed="true"]`)?.focus({ preventScroll: true });
    if (key === shownKey) return;
    if (agent) replay(holder, "health-swap");
    // Running's paint ends the same way: keep the two alike. The stage is found from the panel, since the holder is off the page while a failed load is on show.
    const stage = panel.element.closest(".stage");
    if (shownKey !== null && stage && panel.element.getBoundingClientRect().top < stage.getBoundingClientRect().top) panel.element.scrollIntoView({ block: "start" });
    shownKey = key;
  }

  const panel = createLivePanel<Wire.DoctorReportPayload[]>({
    title: "Health check", path: "agents doctor", extra: ["--json"], locked: ["agent", "resource"],
    render: (data, { setCount, reload }) => {
      if (!Array.isArray(data) || data.length === 0) {
        agents = null;
        setCount("");
        return notice({ glyph: "alert", tone: "bad", title: "The check came back empty", body: "No agent could be looked at from this folder.", action: button({ label: "Try again", glyph: "refresh", small: true, onclick: reload }) });
      }
      agents = prepare(data);
      const installed = agents.filter((agent) => agent.installed).length;
      setCount(`${plural(agents.length, "agent")} · ${installed} installed`);
      paint();
      return holder;
    },
  });

  return {
    element: h("div", { class: "agents-section" }, panel.element),
    show(next: string[]) {
      route = next;
      panel.ensure();
      if (agents) paint();
    },
  };
}
