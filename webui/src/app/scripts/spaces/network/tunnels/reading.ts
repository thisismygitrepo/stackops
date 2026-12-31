import { useEffect, useSyncExternalStore } from "react";
import { useStale } from "../../../hooks";
import type * as Wire from "../../../../../api/contracts";
import { on, request } from "../../../../../scripts/state";
import { query } from "../../../data";
import { API, PATHS } from "../words";
import { handleOf, type Tunnel, type Health } from "./model";
export type Reading = {
  local: Wire.TunnelsLocal | null;
  account: Wire.AccountTunnel[] | null;
  accountProblem: string;
  accountPending: boolean;
  problem: Error | null;
  health: Map<string, Health | null>;
  readAt: number;
};

const FRESH_MILLISECONDS = 30000;

// One reading of the tunnels, shared by the tunnels page and the upkeep views built on it (tunnel_upkeep/), so that going from one to the
// other asks neither this machine nor Cloudflare a second time. `local` is what this machine holds and `account` Cloudflare's list of the
// account's tunnels, which arrives after it; `problem` is the error of a reading that did not arrive. `health` holds each tunnel's health
// by its handle, once someone asked for it: null while it is on its way.
export const reading: Reading = {
  local: null,
  account: null,
  accountProblem: "",
  accountPending: false,
  problem: null,
  health: new Map(),
  readAt: 0,
};
const watchers = new Set<() => void>();
let ticket = 0;
let stale = true;
let pending = Promise.resolve();

// A run that ended may have changed any of it, so the next view to ask reads again.
on("data-stale", () => (stale = true));

let snapshot = { ...reading };
const tell = () => {
  snapshot = { ...reading, health: new Map(reading.health) };
  watchers.forEach(heard => heard());
};

// Hears each step of a reading as it arrives. Returns the way to stop listening, for a view that goes away.
export function watch(heard: () => void) {
  watchers.add(heard);
  return () => watchers.delete(heard);
}

// In steps: what this machine holds, at once; then Cloudflare's list, which needs the network. Never rejects: a failure is in `problem`.
export function refresh() {
  const mine = (ticket += 1);
  stale = false;
  pending = (async () => {
    try {
      const answer = await request<Wire.TunnelsLocal>("GET", `${API}/tunnels`);
      if (mine !== ticket) return;
      reading.local = answer;
      reading.problem = null;
      reading.readAt = Date.now();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      stale = true;
      reading.problem = error;
      tell();
      return;
    }
    reading.accountPending = reading.local.installed && reading.local.signed_in;
    tell();
    if (!reading.accountPending) return;
    try {
      const answer = await request<{ tunnels: Wire.AccountTunnel[] }>("GET", `${API}/tunnels/account`);
      if (mine !== ticket) return;
      Object.assign(reading, { account: answer.tunnels, accountProblem: "" });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      reading.accountProblem = error.message;
    }
    reading.accountPending = false;
    tell();
  })();
  return pending;
}

// Reads only when there is nothing recent to show: no reading yet, one that failed, one from before a run ended, or one older than half a minute.
export const ensure = () => (stale || reading.local === null || Date.now() - reading.readAt > FRESH_MILLISECONDS ? refresh() : pending);

// One tunnel's health through the CLI's own status command, asked for when someone presses for it: each asks Cloudflare and runs checks here.
export async function checkHealth(tunnel: Tunnel) {
  const { local, health } = reading;
  if (!local) return;
  const handle = handleOf(tunnel);
  health.set(handle, null);
  tell();
  const config = local.service_config.exists ? local.service_config : local.config;
  const hostnames = tunnel.routes.filter(route => route.hostname && !route.hostname.includes("*")).map(route => route.hostname);
  const check = [
    ...PATHS.tunnelStatus.split(" "),
    "--json",
    "--cloudflared",
    local.binary,
    ...(local.service_known && config.exists
      ? ["--config", config.path, ...hostnames.flatMap(hostname => ["--hostname", hostname])]
      : ["--no-local"]),
    "--",
    handle,
  ];
  try {
    health.set(handle, (await query<Health>(check, true)).json ?? { error: "No answer that could be read came back." });
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    health.set(handle, { error: error.message });
  }
  tell();
}

export function useTunnels() {
  const current = useSyncExternalStore(watch, () => snapshot);
  useEffect(() => {
    void ensure();
  }, []);
  useStale(ensure);
  return current;
}
