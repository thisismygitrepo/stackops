import { Fragment, type CSSProperties } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, copyChip, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { isConnected, placesOf, redundancyOf, titleOf, type Tunnel, type Health } from "./model";

const PER_COPY = 4;
const ROUTES_SHOWN = 6;

// A tunnel's connections as a picture: this side, the wire, and one dot per connection gathered under the data centre it reaches.
function picture(tunnel: Tunnel) {
  const places = placesOf(tunnel);
  const unknown = tunnel.connections === null;
  return (
    <div className={`network-tun-picture${isConnected(tunnel) ? " live" : ""}`}>
      <div className="network-tun-end">
        {icon("server", 18)}
        <span>{tunnel.running.length > 0 || tunnel.asService ? "Running here" : "Its machines"}</span>
      </div>
      <i className="network-tun-wire" />
      <div className="network-tun-places">
        {places.length > 0 ? (
          places.map(([place, count]) => (
            <div key={place} className="network-tun-place" title={`${plural(count, "connection")} to Cloudflare's ${place} data centre`}>
              <span className="network-tun-dots">
                {Array.from({ length: count }, (_, i) => (
                  <b key={i} />
                ))}
              </span>
              <code>{place}</code>
            </div>
          ))
        ) : (
          <div className="network-tun-place empty">
            <span className="network-tun-dots">
              {Array.from({ length: PER_COPY }, (_, i) => (
                <b key={i} />
              ))}
            </span>
            <code>{unknown ? "not asked" : "none"}</code>
          </div>
        )}
      </div>
      <i className="network-tun-wire" />
      <div className="network-tun-end">
        {icon("globe", 18)}
        <span>Cloudflare</span>
      </div>
    </div>
  );
}

function healthBlock(health: Health | null | undefined) {
  if (health === undefined) return null;
  if (health === null) return <p className="dim">Reading its health…</p>;
  if ("error" in health) return <p className="network-key-bad">{`Its health could not be read: ${health.error}`}</p>;
  const { health: totals, connectors } = health;
  const expected = totals.connector_count * PER_COPY;
  const verdict = redundancyOf(totals);
  return (
    <div className="network-tun-health">
      <p className={`network-tun-verdict ${verdict.tone}`}>{verdict.text}</p>
      {expected > 0 && (
        <div className="network-tun-sessions" title="Each running copy keeps four connections open">
          <span className="network-tun-bar">
            <i style={{ "--share": Math.min(totals.edge_session_count / expected, 1) } as CSSProperties} />
          </span>
          <span>{`${totals.edge_session_count} of ${expected} connections open`}</span>
        </div>
      )}
      {totals.versions.length > 0 && (
        <div className="network-key-facts">
          <span className="dim">Versions running:</span>
          {totals.versions.map(([version, count]) => (
            <Fragment key={version}>{pill(`${version} × ${count}`, totals.versions.length > 1 ? "warn" : "")}</Fragment>
          ))}
          {totals.versions.length > 1 && <span className="dim">The copies run different versions.</span>}
        </div>
      )}
      {connectors.map(connector => (
        <div key={connector.host} className="network-key-facts">
          <span className="dim">{connector.host === "local" ? "On this machine:" : `On ${connector.host}:`}</span>
          {pill(connector.service_active ? "Service running" : "Service not running", connector.service_active ? "good" : "warn")}
          {pill(`cloudflared ${connector.version}`, "")}
          {pill(connector.config_valid ? "Configuration valid" : "Configuration not valid", connector.config_valid ? "good" : "bad")}
          {connector.route_coverage
            .filter(([, covered]) => !covered)
            .map(([hostname]) => (
              <span key={hostname} className="pill bad">
                {hostname} has no route here
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}

function routesBlock(tunnel: Tunnel) {
  if (tunnel.routes.length === 0)
    return (
      <p className="dim">
        {tunnel.hasCredentials || tunnel.configured
          ? "This machine's configuration names no routes for it."
          : "What it publishes is set on the machines that run it, and this is not one of them."}
      </p>
    );
  const named = tunnel.routes.filter(route => route.hostname);
  const rest = tunnel.routes.find(route => !route.hostname);
  const row = (route: Wire.TunnelRoute) => (
    <li key={route.hostname + route.path}>
      {copyChip(`https://${route.hostname}${route.path}`, `${route.hostname}${route.path}`)}
      {icon("arrow", 14)}
      <code>{route.service}</code>
    </li>
  );
  return (
    <div className="network-tun-routes">
      <span className="overline">{`Publishes ${named.length} address${named.length === 1 ? "" : "es"} from this machine`}</span>
      <ul>{named.slice(0, ROUTES_SHOWN).map(row)}</ul>
      {named.length > ROUTES_SHOWN && (
        <details className="fold">
          <summary>
            {icon("chevron", 13)}
            <span>{`${named.length - ROUTES_SHOWN} more`}</span>
          </summary>
          <ul>{named.slice(ROUTES_SHOWN).map(row)}</ul>
        </details>
      )}
      {rest && <span className="dim">{`Anything else is answered with ${rest.service.replace("http_status:", "the status ")}.`}</span>}
    </div>
  );
}

// One tunnel: what it is called, whether it is connected and from where, how healthy it is, what it publishes, and the way to run it.
// `listKnown` is whether Cloudflare's list of the account's tunnels arrived, and `canAsk` whether this machine is signed in to ask about one.
export function TunnelCard({
  tunnel,
  health,
  listKnown,
  canAsk,
  onRun,
  onHealth,
}: {
  tunnel: Tunnel;
  health: Health | null | undefined;
  listKnown: boolean;
  canAsk: boolean;
  onRun: (tunnel: Tunnel) => void;
  onHealth: (tunnel: Tunnel) => void;
}) {
  const connected = isConnected(tunnel);
  const count = tunnel.connections?.length ?? 0;
  return (
    <article className="network-tun-card">
      <header>
        <div className="network-tun-title">
          <h3>{titleOf(tunnel)}</h3>
          {tunnel.id && copyChip(tunnel.id, `${tunnel.id.slice(0, 8)}…`)}
        </div>
        <div className="network-key-facts">
          {tunnel.connections === null
            ? pill(listKnown ? "Not on this account's list" : "Connections not known", "")
            : connected
              ? pill(`Connected, ${plural(count, "connection")}`, "good")
              : pill("Not connected", "")}
          {(tunnel.running.length > 0 || tunnel.asService) && pill(tunnel.asService ? "Runs here as a service" : "Runs here now", "accent")}
          {tunnel.hasCredentials ? pill("Can run here", "") : pill("No credentials here", "")}
          {tunnel.created_at && !tunnel.created_at.startsWith("0001") && (
            <span className="network-tun-age">{`made ${relativeTime(tunnel.created_at)}`}</span>
          )}
        </div>
      </header>
      {picture(tunnel)}
      {healthBlock(health)}
      {routesBlock(tunnel)}
      <footer>
        {health === undefined &&
          canAsk &&
          button({
            label: "Check its health",
            glyph: "chart",
            small: true,
            title: "Asks Cloudflare how many copies run, on which versions, and checks this machine's part",
            onclick: () => onHealth(tunnel),
          })}
        <span className="spacer" />
        {button({
          label: tunnel.running.length > 0 ? "Run another copy" : "Run it here",
          glyph: "play",
          small: true,
          tone: tunnel.hasCredentials && tunnel.running.length === 0 && !tunnel.asService ? "primary" : "plain",
          onclick: () => onRun(tunnel),
        })}
      </footer>
    </article>
  );
}
