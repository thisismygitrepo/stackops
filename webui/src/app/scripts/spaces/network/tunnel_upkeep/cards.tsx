import { ToolCard } from "../../../cards";
import { useProbe } from "../../load";
import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { request, state } from "../../../../../scripts/state";
import { blurbOf, plural, titleOf } from "../../../words";
import { PATHS } from "../words";
import { PICKED_KEY, UPKEEP_API } from "./words";

export function UpkeepCards({ tools, local }: { tools: AppContext["tools"]; local: Wire.TunnelsLocal | null }) {
  const service = useProbe(local, 0, (_, signal) => request<Wire.ServiceStanding>("GET", `${UPKEEP_API}/service`, undefined, signal))?.data;
  function card(path: string, text: string, tone = "") {
    const node = state.nodes.get(path);
    return (
      node && (
        <ToolCard tools={tools} node={node} title={`${titleOf(node)}. ${blurbOf(node)}`}>
          {text && <em className={"network-glance " + tone}>{text}</em>}
        </ToolCard>
      )
    );
  }
  const picked = JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]").length;
  const routes =
    local && (local.service_config.routes.length > 0 ? local.service_config : local.config).routes.filter(route => route.hostname).length;
  return (
    <div className="tool-grid network-upkeep-cards">
      {/* The reinstall is a script for Linux and macOS, so on Windows its card is left out. */}
      {!service
        ? card(PATHS.reinstallService, "")
        : service.system !== "Windows" &&
          card(
            PATHS.reinstallService,
            service.running ? "Running" : service.installed ? "Installed, not running" : "No service installed",
            service.running ? "good" : service.installed ? "warn" : "",
          )}
      {local
        ? card(
            PATHS.updateConnectors,
            picked > 0
              ? `${plural(picked, "machine")} ticked last time`
              : local.installed
                ? `cloudflared ${local.version} here`.replace("  ", " ")
                : "cloudflared is not installed here",
          )
        : card(PATHS.updateConnectors, "")}
      {routes !== null
        ? card(
            PATHS.syncRoutes,
            routes === 0 ? "No routes on this machine" : `${routes} public address${routes === 1 ? "" : "es"} here`,
            routes > 0 ? "accent" : "",
          )
        : card(PATHS.syncRoutes, "")}
    </div>
  );
}
