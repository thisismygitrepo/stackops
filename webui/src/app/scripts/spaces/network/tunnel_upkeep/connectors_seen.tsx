import { Children, type ReactNode } from "react";
import { icon } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { button, pill, skeleton } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { cardHead, reason } from "../kit";
import { handleOf, isConnected, mergeTunnels, titleOf, type Tunnel } from "../tunnels/model";
import { versionPill } from "./kit";
import { standingOf } from "./words";
import type { ConnectorView } from "./connectors";
import type { Reading } from "../tunnels/reading";

const fact = (label: string, ...value: ReactNode[]) => (
  <div className="network-fact">
    <span>{label}</span>
    <strong>{Children.toArray(value)}</strong>
  </div>
);

export function Seen({
  local,
  account,
  accountPending,
  accountProblem,
  health,
  release,
  onAsk,
}: Reading & {
  local: Wire.TunnelsLocal;
  release: ConnectorView["release"];
  onAsk: () => void;
}) {
  function tunnelRow(tunnel: Tunnel, health: Reading["health"], newest: string) {
    const found = health.get(handleOf(tunnel));
    const versions = found?.health?.versions ?? [];
    return (
      <div key={handleOf(tunnel)} className="network-upkeep-tunnel">
        <strong>{titleOf(tunnel)}</strong>
        <span className="dim">
          {found?.health
            ? `${found.health.connector_count === 1 ? "1 copy" : `${found.health.connector_count} copies`}, ${plural(tunnel.connections?.length ?? 0, "connection")}`
            : plural(tunnel.connections?.length ?? 0, "connection")}
        </span>
        <span className="network-upkeep-row-state">
          {found === null && (
            <span className="network-upkeep-asking">
              <i className="ring" />
              <span>Asking Cloudflare</span>
            </span>
          )}
          {found?.error && <span className="network-upkeep-problem">{found.error}</span>}
          {Children.toArray(
            versions.map(([version, count]) =>
              pill(
                `${version} × ${count}${standingOf(version, newest) === "outdated" ? ", update due" : ""}`,
                standingOf(version, newest) === "outdated" ? "warn" : standingOf(version, newest) === "current" ? "good" : "",
              ),
            ),
          )}
          {found === undefined && <span className="dim">Versions not asked</span>}
        </span>
      </div>
    );
  }

  const newest = release.version;
  const connected = local.installed ? mergeTunnels(local, account).filter(isConnected) : [];
  const none = !local.installed
    ? "cloudflared is not installed on this machine, so Cloudflare cannot be asked from here which copies run. The machines below can still be updated over SSH."
    : !local.signed_in
      ? "This machine is not signed in to Cloudflare, so it cannot ask which copies run. The machines below can still be updated."
      : accountProblem
        ? `Cloudflare's list of tunnels did not arrive: ${accountProblem}`
        : connected.length === 0 && !accountPending && "No tunnel on this account is connected right now.";
  const ask =
    connected.length > 0 &&
    button({
      label: "Ask Cloudflare which versions run",
      glyph: "chart",
      small: true,
      title: "Asks Cloudflare about each connected tunnel",
      onclick: onAsk,
      disabled: connected.every(tunnel => health.has(handleOf(tunnel))),
    });
  return (
    <section className="network-card network-upkeep-seen">
      {cardHead("What runs now", <span className="spacer" />, ask)}
      <div className="network-facts">
        {fact(
          "Newest release of cloudflared",
          release.status === "pending" ? (
            <span className="dim">Looking it up</span>
          ) : release.status === "failed" ? (
            <span className="dim" title={release.problem}>
              Could not be looked up
            </span>
          ) : (
            <span>{newest}</span>
          ),
          release.status === "ready" && release.released_at && (
            <span className="network-upkeep-aside">{` released ${relativeTime(release.released_at)}`}</span>
          ),
          release.status === "ready" && release.url && (
            <a className="network-upkeep-link" href={release.url} target="_blank" rel="noopener noreferrer" title="The release notes">
              {icon("external", 13)}
            </a>
          ),
        )}
        {fact("On this machine", local.installed ? versionPill(local.version, newest) : <span className="dim">Not installed</span>)}
      </div>
      <div className="network-upkeep-tunnels">
        {accountPending && local.installed ? skeleton(1, "row") : none ? reason(none) : connected.map(tunnel => tunnelRow(tunnel, health, newest))}
      </div>
    </section>
  );
}
