import "../../styles/network.css";
import "../../styles/network_share.css";
import type { InterfaceIPv4Address, NetworkGlance, PublicIpInfo, ShareOverview, SSHDebugResult, WslOverview } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { request, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { LinkCard, Tile } from "../cards";
import { Button } from "../controls";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { ReadPanel, useReading } from "../ReadPanel";
import { copyChip } from "../widgets";
import { plural } from "../words";
import { SHARES, hashOf } from "./network/shares";
import { openChecks, summaryText } from "./network/ssh/checks";
import { ACCESS_CARDS, GLANCE_WORDS, HASHES, PATHS } from "./network/words";

export type Addresses = {
  lan: InterfaceIPv4Address | null;
  public: PublicIpInfo | null;
  public_error: string | null;
  interfaces: InterfaceIPv4Address[];
};
const loaders = pageLoaders("network");
const readGlance = (signal: AbortSignal) => request<NetworkGlance>("GET", "/api/network/glance", undefined, signal);
const readShares = (signal: AbortSignal) => request<ShareOverview>("GET", "/api/network/share", undefined, signal);
const readWsl = (signal: AbortSignal) => request<WslOverview>("GET", "/api/network/tools/wsl", undefined, signal);

function Connections({ data }: { data: Addresses }) {
  const { lan, public: ip } = data;
  const interfaces = data.interfaces.filter(item => item.interface !== lan?.interface);
  const cards = [
    ["On your local network", 200, "globe", lan?.ipv4_address, lan ? "through " + lan.interface : "Not connected"],
    [
      "On the internet",
      252,
      "share",
      ip?.ip,
      ip ? [ip.city, ip.country_name, ip.org].filter(Boolean).join(" · ") || "what other networks see" : data.public_error,
    ],
    ["Hardware address", 150, "cpu", lan?.mac_address, "identifies this device locally"],
  ] as const;
  return (
    <div className="stack">
      <div className="address-grid">
        {cards.map(([label, hue, glyph, value, note]) => (
          <article className="address-card lit" key={label}>
            <Tile icon={glyph} hue={hue} size={42} />
            <span className="stat-label">{label}</span>
            {value ? copyChip(value) : <strong className="dim">Unavailable</strong>}
            <span className="dim">{note}</span>
          </article>
        ))}
      </div>
      {interfaces.length > 0 && (
        <div className="interface-row">
          {interfaces.map(item => (
            <span className="interface" key={item.interface + item.ipv4_address}>
              <span className="pill">{item.interface}</span>
              {copyChip(item.ipv4_address)}
              {item.mac_address && copyChip(item.mac_address)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Wsl() {
  const data = useReading(readWsl);
  if (data ? data.side !== "windows" && data.side !== "wsl" : state.boot.platform !== "Windows") return null;
  return (
    <LinkCard
      href="#/network/wsl"
      emoji="🪟"
      name="devops network device bind-wsl-port"
      title="Windows and WSL"
      blurb="Reach a WSL port from Windows, open the firewall for it, and link the two home folders."
    >
      <em className="network-glance">
        {data?.side === "wsl" ? ["Inside WSL", data.distribution].filter(Boolean).join(", ") : "On the Windows side"}
      </em>
    </LinkCard>
  );
}

function Access() {
  const data = useReading(readGlance);
  return (
    <div className="tool-grid">
      {ACCESS_CARDS.map(card => {
        const status = data && GLANCE_WORDS[card.id](data);
        return (
          <LinkCard key={card.id} {...card}>
            {status && <em className={"network-glance " + status.tone}>{status.text}</em>}
          </LinkCard>
        );
      })}
      {state.boot.platform !== "macOS" && <Wsl />}
    </div>
  );
}

const tools: Partial<Record<keyof typeof SHARES, string>> = { terminal: "ttyd", send: "croc", receive: "croc", workspace: "code" };

function Share() {
  const data = useReading(readShares);
  return (
    <div className="tool-grid">
      {(Object.keys(SHARES) as (keyof typeof SHARES)[]).map(id => {
        const share = SHARES[id];
        const tool = tools[id];
        const count = data?.running.filter(item => item.kind === id || (id === "workspace" && item.kind === "tunnel")).length;
        return (
          <LinkCard key={id} href={hashOf(share)} name={share.path} {...share}>
            {count ? (
              <em className="network-glance accent">
                {count} {id === "send" || id === "receive" ? "under way" : "shared right now"}
              </em>
            ) : (
              data && tool && !data.tools[tool] && <em className="network-glance">{tool} is not installed</em>
            )}
          </LinkCard>
        );
      })}
    </div>
  );
}

function NetworkOverview({ context }: Pick<PageProps, "context">) {
  const ask = agentButton(context.activity, PLACES.network);
  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Network</h1>
          <p>Where this machine lives on the network, and quick ways to share with others.</p>
        </div>
        <div className="view-actions">
          {ask}
          {state.nodes.has(SHARES.folder.path) && (
            <Button primary glyph="share" onClick={() => context.tools.open(SHARES.folder.path)}>
              Share a folder
            </Button>
          )}
        </div>
      </header>
      <ReadPanel<Addresses> path={PATHS.address} title="This machine on the network" count={data => plural(data.interfaces.length, "connection")}>
        {data => <Connections data={data} />}
      </ReadPanel>
      <section className="block">
        <div className="section-head">
          <h2>Share</h2>
        </div>
        <Share />
      </section>
      <ReadPanel<SSHDebugResult>
        title="Remote access"
        path={PATHS.debug}
        count={data => summaryText(data.summary)}
        actions={
          <a className="btn small ghost" href={HASHES.ssh}>
            <Icon name="key" size={14} />
            Keys and setup
          </a>
        }
      >
        {({ checks }) => {
          const open = openChecks(checks);
          return (
            <div className="stack">
              <div className="project-facts">
                {checks
                  .filter(item => item.status === "ok")
                  .map(item => (
                    <span key={item.identifier} className="pill good">
                      {item.label}
                    </span>
                  ))}
              </div>
              {open}
            </div>
          );
        }}
      </ReadPanel>
      <section className="block">
        <div className="section-head">
          <h2>Set up and connect</h2>
        </div>
        <Access />
      </section>
    </div>
  );
}

export function Network(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <NetworkOverview context={props.context} />
    </Parts>
  );
}
