import "../../styles/network.css";
import "../../styles/network_share.css";
import type { InterfaceIPv4Address, NetworkGlance, PublicIpInfo, ShareOverview, SSHDebugResult, WslOverview } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { request, state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { PLACES } from "../agent_places";
import { LinkCard, Tile } from "../cards";
import { pageLoaders } from "../features";
import { Parts, type PageProps } from "../Panel";
import { ReadPanel, useReading } from "../ReadPanel";
import { copyChip, problemDetails } from "../widgets";
import { hueOf } from "../words";
import { SHARES, hashOf } from "./network/shares";
import { ACCESS_CARDS, GLANCE_WORDS, LOOKUP_FAILED, PATHS, sshGlance, type Glance } from "./network/words";
import { usePanelQuery } from "./query_panel";

export type Addresses = {
  lan: InterfaceIPv4Address | null;
  public: PublicIpInfo | null;
  public_error: string | null;
  interfaces: InterfaceIPv4Address[];
};
const LOOPBACK = /^127\./;
const DEBUG_ARGUMENTS = [...PATHS.debug.split(" "), "--json"];
const loaders = pageLoaders("network");
const readGlance = (signal: AbortSignal) => request<NetworkGlance>("GET", "/api/network/glance", undefined, signal);
const readShares = (signal: AbortSignal) => request<ShareOverview>("GET", "/api/network/share", undefined, signal);
const readWsl = (signal: AbortSignal) => request<WslOverview>("GET", "/api/network/tools/wsl", undefined, signal);

// Where this machine is reached: on its own network, from the internet, and by the address of its network card. The other connections it
// has follow in one line; the loopback one is the same on every machine and is left out.
function Connections({ data }: { data: Addresses }) {
  const { lan, public: ip } = data;
  const others = data.interfaces.filter(item => item.interface !== lan?.interface && !LOOPBACK.test(item.ipv4_address));
  const address = (label: string, value: string | undefined, note: string, detail?: string | null) => (
    <article className="network-address">
      <span className="stat-label">{label}</span>
      {value ? copyChip(value) : <strong className="dim">Not known</strong>}
      <span className="dim">{note}</span>
      {detail && problemDetails(detail)}
    </article>
  );
  return (
    <div className="stack">
      <div className="network-addresses">
        {address("On your local network", lan?.ipv4_address, lan ? `through ${lan.interface}` : "This machine is not on a local network.")}
        {address(
          "On the internet",
          ip?.ip,
          ip ? [ip.city, ip.country_name, ip.org].filter(Boolean).join(" · ") || "what other networks see" : LOOKUP_FAILED,
          ip ? null : data.public_error,
        )}
        {address("Hardware address", lan?.mac_address ?? undefined, "of the network card, for a router's list of devices")}
      </div>
      {others.length > 0 && (
        <div className="interface-row">
          <span className="stat-label">Also connected</span>
          {others.map(item => (
            <span className="interface" key={item.interface + item.ipv4_address}>
              <span className="pill">{item.interface}</span>
              {copyChip(item.ipv4_address)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// One subject of this machine's connections as a line: what it is, what it is for, and how it stands right now.
function AccessRow({ href, emoji, name, title, blurb, glance }: { href: string; emoji: string; name: string; title: string; blurb: string; glance?: Glance }) {
  return (
    <a className="network-row lit" href={href}>
      <Tile emoji icon={emoji} hue={hueOf(name)} size={36} />
      <strong>{title}</strong>
      <span className="network-row-blurb" title={blurb}>
        {blurb}
      </span>
      {glance && <em className={"network-glance " + glance.tone}>{glance.text}</em>}
      <Icon name="arrow" size={14} />
    </a>
  );
}

function Wsl() {
  const data = useReading(readWsl);
  if (data ? data.side !== "windows" && data.side !== "wsl" : state.boot.platform !== "Windows") return null;
  return (
    <AccessRow
      href="#/network/wsl"
      emoji="🪟"
      name="devops network device bind-wsl-port"
      title="Windows and WSL"
      blurb="Reach WSL ports from Windows, and link the two home folders."
      glance={data && { text: data.side === "wsl" ? ["Inside WSL", data.distribution].filter(Boolean).join(", ") : "On the Windows side", tone: "" }}
    />
  );
}

function Access() {
  const data = useReading(readGlance);
  const checks = usePanelQuery<SSHDebugResult>(DEBUG_ARGUMENTS).data;
  return (
    <div className="network-rows">
      {ACCESS_CARDS.map(card => (
        <AccessRow key={card.id} {...card} glance={data && (card.id === "ssh" ? sshGlance(data, checks) : GLANCE_WORDS[card.id](data))} />
      ))}
      {state.boot.platform !== "macOS" && <Wsl />}
    </div>
  );
}

// The program a Share page installs or asks for before it can start, where there is one: its name in plain words, then the programs any
// one of which will do. Sending and receiving also work through Magic Wormhole, which needs none.
const tools: Partial<Record<keyof typeof SHARES, [string, string[]]>> = {
  folder: ["File Browser", ["filebrowser", "miniserve", "easy-sharing", "qrcp"]],
  terminal: ["ttyd", ["ttyd"]],
  workspace: ["VS Code", ["code"]],
};

function Share() {
  const data = useReading(readShares);
  return (
    <div className="network-share-grid">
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
              data && tool && !tool[1].some(name => data.tools[name]) && <em className="network-glance">{tool[0]} is not installed</em>
            )}
          </LinkCard>
        );
      })}
    </div>
  );
}

function NetworkOverview({ context }: Pick<PageProps, "context">) {
  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Network</h1>
          <p>Where this machine is on the network, and ways to share with other devices.</p>
        </div>
        <div className="view-actions">{agentButton(context.activity, PLACES.network)}</div>
      </header>
      <ReadPanel<Addresses> path={PATHS.address} title="This machine on the network" count={() => ""}>
        {data => <Connections data={data} />}
      </ReadPanel>
      <section className="block">
        <div className="section-head">
          <h2>Share</h2>
        </div>
        <Share />
      </section>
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
