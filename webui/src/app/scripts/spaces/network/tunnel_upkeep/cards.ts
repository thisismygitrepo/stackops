import type { AppContext } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { toolCard } from "../../../space_kit";
import { plural } from "../../../words";
import { PATHS } from "../words";
import { PICKED_KEY, UPKEEP_API } from "./words";

// The upkeep cards at the foot of the tunnels page: the service that keeps a tunnel running here, the machines that carry one, and the
// routes they publish. Each opens its own view, and says in a few words how its subject stands, from the page's own reading (`local`)
// and one quick look at the service. A card whose tool cannot work on this system is greyed, and its view says why.
export function createUpkeepCards(tools: AppContext["tools"]) {
  const stands = new Map<string, HTMLElement>();
  const cards = [PATHS.reinstallService, PATHS.updateConnectors, PATHS.syncRoutes].filter((path) => state.nodes.has(path)).map((path) => {
    const element = toolCard(tools, state.nodes.get(path)!);
    stands.set(path, element.querySelector(".tool-card-text")!.appendChild(h("em", { class: "network-glance" })));
    return element;
  });

  function say(path: string, text: string, tone: string = "", off: boolean = false) {
    const stand = stands.get(path);
    if (!stand) return;
    stand.textContent = text;
    stand.className = `network-glance ${tone}`;
    stand.closest(".tool-card")!.classList.toggle("network-upkeep-card-off", off);
  }

  return {
    element: h("div", { class: "tool-grid network-upkeep-cards" }, cards),
    // How the service stands is read once per visit. A reading that fails leaves the card as a plain link, which it is without it.
    async load() {
      const service = await request<Wire.ServiceStanding>("GET", `${UPKEEP_API}/service`).catch(() => null);
      if (service === null) return say(PATHS.reinstallService, "");
      if (service.system !== "Linux") return say(PATHS.reinstallService, `Works on Linux, not on ${service.system}`, "", true);
      say(PATHS.reinstallService, service.running ? "Running" : service.installed ? "Installed, not running" : "Not installed", service.running ? "good" : service.installed ? "warn" : "");
    },
    paint(local: Wire.TunnelsLocal) {
      const picked = JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]").length;
      say(PATHS.updateConnectors, picked > 0 ? `${plural(picked, "machine")} ticked last time` : local.installed ? `cloudflared ${local.version} here`.replace("  ", " ") : "cloudflared is not installed here");
      const routes = (local.service_config.routes.length > 0 ? local.service_config : local.config).routes.filter((route) => route.hostname).length;
      say(PATHS.syncRoutes, routes === 0 ? "No routes on this machine" : `${routes} public address${routes === 1 ? "" : "es"} here`, routes > 0 ? "accent" : "");
    },
  };
}
