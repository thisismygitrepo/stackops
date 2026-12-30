import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import type { PageProps } from "../../Panel";
import { Search } from "../../controls";
import { route } from "../load";
import type { AppContext, Preset } from "../../context";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { button, copyChip, notice, pill, sectionHead, skeleton } from "../../widgets";
import { plural } from "../../words";
import { failNotice, partHead, reason } from "./kit";
import { TunnelCard } from "./tunnels/card";
import { handleOf, isConnected, isHere, mergeTunnels, titleOf, type Tunnel } from "./tunnels/model";
import { UpkeepCards } from "./tunnel_upkeep/cards";
import { checkHealth, useTunnels, refresh } from "./tunnels/reading";
import { askHowToRun } from "./tunnels/run";
import { HASHES, PATHS } from "./words";

const SETTLE_MILLISECONDS = 4000;
const FILTERS: [string, string, (tunnel: Tunnel) => boolean][] = [
  ["all", "All", () => true],
  ["connected", "Connected", isConnected],
  ["idle", "Not connected", tunnel => !isConnected(tunnel)],
  ["here", "On this machine", isHere],
];
const FILTER_FROM = 4;
// Upkeep that reaches past this page's own buttons: the service that keeps a tunnel running, and the other machines that carry one.
// Each has a view of its own (tunnel_upkeep/), behind a card at the foot of this page.
const UPKEEP_TOOLS = [PATHS.reinstallService, PATHS.updateConnectors, PATHS.syncRoutes];
const page = route(HASHES.tunnels);

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  page.visit(preset);
}

export function Page({ context: { activity, tools } }: PageProps) {
  const preset = page.usePreset();
  const [query, setQuery] = useState(preset.tunnel_name ?? "");
  const [filter, setFilter] = useState("all");
  const timer = useRef<number>(undefined);
  const { local, account, accountPending, health, problem, accountProblem } = useTunnels();
  useEffect(() => {
    setQuery(preset.tunnel_name ?? "");
    setFilter("all");
  }, [preset]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const term = query.trim().toLowerCase();
  const tunnels = local ? mergeTunnels(local, account) : [];
  const fact = (label: string, value: ReactNode) => (
    <div className="network-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );

  const accepts = FILTERS.find(([id]) => id === filter)![2];
  const found = tunnels.filter(
    tunnel =>
      accepts(tunnel) &&
      `${tunnel.name} ${tunnel.id} ${tunnel.routes.map(route => `${route.hostname} ${route.service}`).join(" ")}`.toLowerCase().includes(term),
  );
  const count = found.length === tunnels.length ? plural(tunnels.length, "tunnel") : `${found.length} of ${plural(tunnels.length, "tunnel")}`;

  async function run(tunnel: Tunnel) {
    if (!local) return;
    const ask = agentButton(
      activity,
      {
        title: `Run ${titleOf(tunnel)}`,
        commands: [PATHS.runTunnel],
        notes: [`The tunnel about to be run is “${titleOf(tunnel)}”.`],
        ideas: ["What does running this tunnel put on the internet?"],
      },
      { small: true },
    );
    const way = await askHowToRun({ tunnel, local: local, ask });
    if (!way) return;
    try {
      // `--yes` because the question was just asked here. Interactive, so a background start can ask for the password in the console.
      await activity.start({
        title: `Run tunnel ${titleOf(tunnel)}`,
        emoji: "🚀",
        arguments: [...PATHS.runTunnel.split(" "), "--yes", "--tunnel-name", handleOf(tunnel), ...(way === "background" ? ["--background"] : [])],
        interactive: true,
        reveal: true,
      });
      // The tunnel needs a moment to reach Cloudflare before the list shows its connections.
      clearTimeout(timer.current);
      timer.current = window.setTimeout(refresh, SETTLE_MILLISECONDS);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  return (
    <div className={"network-part network-tun" + (accountPending ? " loading" : "")}>
      {partHead({
        title: "Cloudflare tunnels",
        lede: "A tunnel publishes something that runs on this machine under a public address, without opening a port. Here is which tunnels exist, where each is connected, what it publishes, and a way to run one.",
        actions: [
          agentButton(activity, { title: "Cloudflare tunnels", commands: [PATHS.tunnelStatus, PATHS.runTunnel, ...UPKEEP_TOOLS] }),
          button({ label: "Refresh", glyph: "refresh", onclick: refresh }),
          button({
            label: "Status options",
            glyph: "sliders",
            title: "The status command's own form, which can also check other machines over SSH",
            onclick: () => tools.open(PATHS.tunnelStatus, { plain: true }),
          }),
          button({
            label: "Run options",
            glyph: "sliders",
            title: "The run command's own form",
            onclick: () => tools.open(PATHS.runTunnel, { plain: true }),
          }),
        ],
      })}
      {problem && failNotice(problem, refresh)}
      {!local ? (
        !problem && skeleton(2, "card")
      ) : !local.installed ? (
        notice({
          glyph: "share",
          title: "cloudflared is not installed",
          body: "Cloudflare tunnels are run by a small program called cloudflared. Install it and this page shows the tunnels on your account, where each one is connected, and a way to run one here.",
          action: (
            <a className="btn primary" href="#/apps/cloudflared">
              {icon("download", 16)}
              <span>Install cloudflared</span>
            </a>
          ),
        })
      ) : (
        <div className="network-stack">
          <div className="network-facts network-tun-facts">
            {fact("cloudflared", local.version || "installed")}
            {fact("Cloudflare account", local.signed_in ? pill("Signed in", "good") : pill("Not signed in", "warn"))}
            {local.service_known && fact("Installed service", local.service_active ? pill("Running", "good") : pill("Not running", ""))}
            {local.background_active && fact("Background tunnel", pill("Running", "accent"))}
            {fact("Running here now", local.running.length === 0 ? "None" : local.running.length === 1 ? "1 copy" : `${local.running.length} copies`)}
          </div>
          <div className="network-notes">
            {Children.toArray([
              !local.signed_in && (
                <p className="network-reason">
                  {icon("info", 14)}
                  <span>The list of tunnels on your account needs this machine to be signed in to Cloudflare. In a terminal:</span>
                  {copyChip("cloudflared tunnel login")}
                </p>
              ),
              accountProblem && local.signed_in && reason(`Cloudflare's list of tunnels did not arrive: ${accountProblem}`),
              local.background_active && (
                <p className="network-reason">
                  {icon("info", 14)}
                  <span>A background tunnel is running as a system service. To stop it, in a terminal:</span>
                  {copyChip("sudo systemctl stop cloudflared-tunnel")}
                </p>
              ),
              ...[local.config, local.service_config].filter(config => config.problem).map(config => reason(`${config.path}: ${config.problem}`)),
            ])}
          </div>
          {(tunnels.length >= FILTER_FROM || !!term || filter !== "all") && (
            <div className="network-toolbar">
              <div className="chip-row">
                {FILTERS.map(([id, label, accepts]) => (
                  <button className="chip-button" key={id} type="button" aria-pressed={id === filter} onClick={() => setFilter(id)}>
                    <span>{label}</span>
                    <b>{tunnels.filter(accepts).length}</b>
                  </button>
                ))}
              </div>
              <span className="spacer" />
              <span className="count">{count}</span>
              <Search label="Filter by name or address" text={query} change={setQuery} />
            </div>
          )}
          <div className="network-tun-grid">
            {!tunnels.length ? (
              accountPending ? (
                <div className="network-tun-wide">{skeleton(2, "card")}</div>
              ) : (
                notice({
                  glyph: "share",
                  title: "No tunnel yet",
                  body: local.signed_in
                    ? "The Cloudflare account this machine is signed in to has no tunnel, and no configuration here names one."
                    : "This machine holds no tunnel configuration or credentials, and it is not signed in to Cloudflare, so the tunnels on the account cannot be listed.",
                })
              )
            ) : !found.length ? (
              notice({ glyph: "search", title: "No tunnel matches", body: "Try another word, or show all of them." })
            ) : (
              found.map(tunnel => (
                <TunnelCard
                  key={handleOf(tunnel)}
                  tunnel={tunnel}
                  health={health.get(handleOf(tunnel))}
                  listKnown={account !== null}
                  canAsk={local.signed_in}
                  onRun={run}
                  onHealth={checkHealth}
                />
              ))
            )}
          </div>
        </div>
      )}
      <section className="block">
        {sectionHead("Look after the tunnels")}
        <UpkeepCards tools={tools} local={local} />
      </section>
    </div>
  );
}
