import type { AppContext, Preset } from "../../context";
import { type DomChild, h, icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { button, copyChip, notice, pill, searchInput, sectionHead, skeleton } from "../../widgets";
import { plural } from "../../words";
import { failNotice, fill, partHead, reason } from "./kit";
import { tunnelCard } from "./tunnels/card";
import { handleOf, isConnected, isHere, mergeTunnels, titleOf, type Tunnel } from "./tunnels/model";
import { createUpkeepCards } from "./tunnel_upkeep/cards";
import { checkHealth, ensure, reading, refresh, watch } from "./tunnels/reading";
import { askHowToRun } from "./tunnels/run";
import { HASHES, PATHS, go } from "./words";

const SETTLE_MILLISECONDS = 4000;
const FILTERS: [string, string, (tunnel: Tunnel) => boolean][] = [["all", "All", () => true], ["connected", "Connected", isConnected], ["idle", "Not connected", (tunnel) => !isConnected(tunnel)], ["here", "On this machine", isHere]];
const FILTER_FROM = 4;
// Upkeep that reaches past this page's own buttons: the service that keeps a tunnel running, and the other machines that carry one.
// Each has a view of its own (tunnel_upkeep/), behind a card at the foot of this page.
const UPKEEP_TOOLS = [PATHS.reinstallService, PATHS.updateConnectors, PATHS.syncRoutes];
let page: ReturnType<typeof createTunnelsPage> | null = null;
let arrival: Preset = {};

// Cloudflare tunnels are one page for two commands, `tunnel-status` and `run-tunnel`: running a tunnel is a pick from the tunnels the
// status shows, and the status is where a tunnel that was just started turns up. A tunnel named by whoever opened it is brought into view.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  go(HASHES.tunnels);
}

export function createPart(context: AppContext) {
  page ??= createTunnelsPage(context, arrival);
  return page;
}

function createTunnelsPage({ activity, tools }: AppContext, preset: Preset) {
  let filter = "all";
  let term = (preset.tunnel_name ?? "").toLowerCase();
  let loads = 0;
  const upkeep = createUpkeepCards(tools);
  const failure = h("div");
  const facts = h("div", { class: "network-facts network-tun-facts" });
  const notes = h("div", { class: "network-notes" });
  const count = h("span", { class: "count" });
  const chips = h("div", { class: "chip-row" });
  const search = searchInput({
    placeholder: "Filter by name or address",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paintCards();
    },
  });
  search.input.value = preset.tunnel_name ?? "";
  const toolbar = h("div", { class: "network-toolbar", hidden: true }, chips, h("span", { class: "spacer" }), count, search.element);
  const grid = h("div", { class: "network-tun-grid" }, skeleton(2, "card"));
  const body = h("div", { class: "network-stack" }, facts, notes, toolbar, grid);
  let tunnels: Tunnel[] = [];

  const fact = (label: string, value: DomChild) => h("div", { class: "network-fact" }, h("span", { text: label }), h("strong", {}, value));

  function paintCards() {
    const { local, account, accountPending, health } = reading;
    if (!local) return;
    const accepts = FILTERS.find(([id]) => id === filter)![2];
    const found = tunnels.filter((tunnel) => accepts(tunnel) && `${tunnel.name} ${tunnel.id} ${tunnel.routes.map((route) => `${route.hostname} ${route.service}`).join(" ")}`.toLowerCase().includes(term));
    count.textContent = found.length === tunnels.length ? plural(tunnels.length, "tunnel") : `${found.length} of ${plural(tunnels.length, "tunnel")}`;
    if (tunnels.length === 0) {
      grid.replaceChildren(
        accountPending
          ? h("div", { class: "network-tun-wide" }, skeleton(2, "card"))
          : notice({
              glyph: "share", title: "No tunnel yet",
              body: local.signed_in ? "The Cloudflare account this machine is signed in to has no tunnel, and no configuration here names one." : "This machine holds no tunnel configuration or credentials, and it is not signed in to Cloudflare, so the tunnels on the account cannot be listed.",
            }),
      );
      return;
    }
    grid.replaceChildren(...(found.length ? found.map((tunnel) => tunnelCard({ tunnel, health: health.get(handleOf(tunnel)), listKnown: account !== null, canAsk: local.signed_in, onRun: run, onHealth: checkHealth })) : [notice({ glyph: "search", title: "No tunnel matches", body: "Try another word, or show all of them." })]));
  }

  // What the page shows comes from the reading it shares with the upkeep views (tunnels/reading.ts), and is drawn again at each step of it.
  function paint() {
    const { local, account, accountProblem, problem } = reading;
    if (problem) {
      keeper.spoil();
      body.hidden = local === null;
      failure.replaceChildren(failNotice(problem, () => load(true)));
      return;
    }
    if (local === null) return;
    failure.replaceChildren();
    upkeep.paint(local);
    body.hidden = !local.installed;
    if (!local.installed) {
      failure.replaceChildren(
        notice({
          glyph: "share", title: "cloudflared is not installed",
          body: "Cloudflare tunnels are run by a small program called cloudflared. Install it and this page shows the tunnels on your account, where each one is connected, and a way to run one here.",
          action: h("a", { class: "btn primary", href: "#/apps/cloudflared" }, icon("download", 16), h("span", { text: "Install cloudflared" })),
        }),
      );
      return;
    }
    tunnels = mergeTunnels(local, account);
    fill(
      facts,
      fact("cloudflared", local.version || "installed"),
      fact("Cloudflare account", local.signed_in ? pill("Signed in", "good") : pill("Not signed in", "warn")),
      local.service_known && fact("Installed service", local.service_active ? pill("Running", "good") : pill("Not running", "")),
      local.background_active && fact("Background tunnel", pill("Running", "accent")),
      fact("Running here now", local.running.length === 0 ? "None" : local.running.length === 1 ? "1 copy" : `${local.running.length} copies`),
    );
    notes.replaceChildren(
      ...[
        !local.signed_in && h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: "The list of tunnels on your account needs this machine to be signed in to Cloudflare. In a terminal:" }), copyChip("cloudflared tunnel login")),
        accountProblem && local.signed_in && reason(`Cloudflare's list of tunnels did not arrive: ${accountProblem}`),
        local.background_active && h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: "A background tunnel is running as a system service. To stop it, in a terminal:" }), copyChip("sudo systemctl stop cloudflared-tunnel")),
        ...[local.config, local.service_config].filter((config) => config.problem).map((config) => reason(`${config.path}: ${config.problem}`)),
      ].filter((node) => node !== "" && node !== false),
    );
    toolbar.hidden = tunnels.length < FILTER_FROM && term === "";
    chips.replaceChildren(
      ...FILTERS.map(([id, label, accepts]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(id === filter),
            onclick: () => {
              filter = id;
              paint();
            },
          },
          h("span", { text: label }),
          h("b", { text: String(tunnels.filter(accepts).length) }),
        ),
      ),
    );
    paintCards();
  }

  // A visit shows the reading there is when it is recent, and reads again otherwise. `fresh` always reads again.
  async function load(fresh = false) {
    const mine = (loads += 1);
    element.classList.add("loading");
    upkeep.load();
    await (fresh ? refresh() : ensure());
    if (mine === loads) element.classList.remove("loading");
  }

  async function run(tunnel: Tunnel) {
    if (!reading.local) return;
    const ask = agentButton(activity, { title: `Run ${titleOf(tunnel)}`, commands: [PATHS.runTunnel], notes: [`The tunnel about to be run is “${titleOf(tunnel)}”.`], ideas: ["What does running this tunnel put on the internet?"] }, { small: true });
    const way = await askHowToRun({ tunnel, local: reading.local, ask });
    if (way === null) return;
    try {
      // `--yes` because the question was just asked here. Interactive, so a background start can ask for the password in the console.
      await activity.start({ title: `Run tunnel ${titleOf(tunnel)}`, emoji: "🚀", arguments: [...PATHS.runTunnel.split(" "), "--yes", "--tunnel-name", handleOf(tunnel), ...(way === "background" ? ["--background"] : [])], interactive: true, reveal: true });
      // The tunnel needs a moment to reach Cloudflare before the list shows its connections.
      setTimeout(() => load(true), SETTLE_MILLISECONDS);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  const element = h(
    "div",
    { class: "network-part network-tun", hidden: true },
    partHead({
      title: "Cloudflare tunnels", lede: "A tunnel publishes something that runs on this machine under a public address, without opening a port. Here is which tunnels exist, where each is connected, what it publishes, and a way to run one.",
      actions: [
        agentButton(activity, { title: "Cloudflare tunnels", commands: [PATHS.tunnelStatus, PATHS.runTunnel, ...UPKEEP_TOOLS] }),
        button({ label: "Refresh", glyph: "refresh", onclick: () => load(true) }),
        button({ label: "Status options", glyph: "sliders", title: "The status command's own form, which can also check other machines over SSH", onclick: () => tools.open(PATHS.tunnelStatus, { plain: true }) }),
        button({ label: "Run options", glyph: "sliders", title: "The run command's own form", onclick: () => tools.open(PATHS.runTunnel, { plain: true }) }),
      ],
    }),
    failure,
    body,
    h("section", { class: "block" }, sectionHead("Look after the tunnels"), upkeep.element),
  );
  const keeper = staleKeeper(element, () => load());
  watch(paint);
  return {
    element,
    show: () => keeper.load(),
    adopt(given: Preset) {
      term = (given.tunnel_name ?? "").toLowerCase();
      search.input.value = given.tunnel_name ?? "";
      if (reading.local !== null) paint();
    },
  };
}
