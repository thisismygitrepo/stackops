import { useState, type ReactNode } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { showDialog } from "../../../overlays";
import { button, copyChip } from "../../../widgets";
import { choiceCards, reason } from "../kit";
import { titleOf, type Tunnel } from "./model";

const WAYS = [
  [
    "task",
    "In a task here (the default)",
    "The tunnel runs in the Activity panel, where you can watch what it says. It is up for as long as that task runs: stopping the task or closing StackOps takes it down.",
  ],
  [
    "background",
    "As a background service",
    "The system takes the tunnel over, keeps it running after StackOps is closed and starts it again if it fails. It asks for your password, and a restart of the machine ends it.",
  ],
];

type Props = { tunnel: Tunnel; local: Wire.TunnelsLocal; ask: ReactNode };
export function askHowToRun(props: Props) {
  return showDialog<string>({ label: "Run " + titleOf(props.tunnel) }, close => <How {...props} close={close} />);
}

function How({ tunnel, local, ask, close }: Props & { close: (choice?: string) => void }) {
  const [way, setWay] = useState("task");
  const named = tunnel.routes.filter(route => route.hostname);
  return (
    <div className="network-tun-run">
      <h2>{`Run ${titleOf(tunnel)} on this machine`}</h2>
      {named.length > 0 ? (
        <div className="network-tun-routes">
          <p>{`While it runs, anyone on the internet who opens ${named.length === 1 ? "this address reaches the service" : "one of these addresses reaches a service"} on this machine:`}</p>
          <ul>
            {named.map(route => (
              <li key={route.hostname + route.path}>
                {copyChip(`https://${route.hostname}${route.path}`, `${route.hostname}${route.path}`)}
                {icon("arrow", 14)}
                <code>{route.service}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p>This machine's configuration names no addresses for this tunnel, so what it publishes is whatever its configuration on Cloudflare says.</p>
      )}
      {!tunnel.hasCredentials &&
        reason(
          "No credentials file for this tunnel was found in ~/.cloudflared. Unless the configuration points to one somewhere else, it will not start.",
        )}
      {(tunnel.running.length > 0 || tunnel.asService) &&
        reason("A copy of this tunnel already runs on this machine. A second one works, and adds four more connections from the same place.")}
      {choiceCards(WAYS, { value: way, blocked: { background: local.background_blocker }, onPick: setWay })}
      <div className="dialog-actions">
        {ask}
        {button({ label: "Cancel", onclick: () => close() })}
        {button({ label: "Run the tunnel", glyph: "play", tone: "primary", onclick: () => close(way) })}
      </div>
    </div>
  );
}
