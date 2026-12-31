import "../../../../styles/network_upkeep.css";
export type Tuning = { cloudflared: string; service: string; wait: number };

// The upkeep views' stylesheet comes with them, on their first use, the way their scripts do: the app's start does not grow with it.
// Whatever imports this waits for it, so nothing is drawn bare.

// The upkeep of Cloudflare tunnels: where its two pages live under the Network page, and what its routes are called on the server.
export const UPKEEP_API = "/api/network/upkeep";
export const UPKEEP_HASHES = { connectors: "#/network/tunnel-connectors", routes: "#/network/tunnel-routes" };
export const TUNNELS_HASH = "#/network/tunnels";
export const TUNNELS_TITLE = "Cloudflare tunnels";
// The machines ticked on the connectors page, kept in this browser: the same few carry the tunnels from one update to the next.
export const PICKED_KEY = "stackops-webui-tunnel-connectors";
// The machines added there by name, which the SSH settings do not hold. They are kept the same way.
export const TYPED_KEY = "stackops-webui-tunnel-connectors-typed";

// What the three commands use when nothing else is said (`cli_cloudflare_tunnel.py`).
export const DEFAULTS = { cloudflared: "~/.local/bin/cloudflared", service: "cloudflared", settings: "/etc/cloudflared/config.yml", wait: 60 };
// The places a value usually is, for the boxes that name something on another machine, where nothing can be browsed. The default comes first.
export const PROGRAM_PLACES = [[DEFAULTS.cloudflared, "The default. Where StackOps installs it."], ["/usr/local/bin/cloudflared", "Where Cloudflare's own installer puts it."], ["/usr/bin/cloudflared", "Where a system package puts it."]];
export const SERVICE_NAMES = [[DEFAULTS.service, "The default. The service cloudflared installs."], ["cloudflared-tunnel", "The background tunnel that Run a tunnel starts."]];
export const SETTINGS_PLACES = [[DEFAULTS.settings, "The default. The file the tunnel service reads."], ["~/.cloudflared/config.yml", "The file a tunnel started by hand reads."]];
export const WAITS: [number, string][] = [[30, "30 seconds"], [60, "Default: 60 seconds"], [120, "2 minutes"], [300, "5 minutes"]];

// How a version stands against the newest release: "current", "outdated", or "unknown" when either is missing or is not a dotted number.
export function standingOf(version: string | undefined, newest: string) {
  const numbers = (text: string | undefined) => /\d+(\.\d+)+/.exec(text ?? "")?.[0].split(".").map(Number);
  const [mine, theirs] = [numbers(version), numbers(newest)];
  if (!mine || !theirs) return "unknown";
  for (let index = 0; index < Math.max(mine.length, theirs.length); index += 1) {
    const gap = (mine[index] ?? 0) - (theirs[index] ?? 0);
    if (gap !== 0) return gap < 0 ? "outdated" : "current";
  }
  return "current";
}

// What a command is given beyond its defaults: an option is left out when it says what the command would use anyway.
export function tuning({ cloudflared, service, wait }: Tuning) {
  return [cloudflared && cloudflared !== DEFAULTS.cloudflared && `--cloudflared=${cloudflared}`, service && service !== DEFAULTS.service && `--service=${service}`, wait !== DEFAULTS.wait && `--timeout=${wait}`].filter((token): token is string => Boolean(token));
}

// A list of names as a sentence reads them: "alpha", "alpha and beta", "alpha, beta and gamma".
export const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
