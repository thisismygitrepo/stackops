import type { Feature } from "../context";

// The purpose-built views of the upkeep tools of the Cloudflare tunnels page: reinstalling the service, updating connectors and copying routes, in the shape features.ts describes. `load` paths are relative to this folder.
// The reinstall is a sheet over the tunnels page; the other two are pages of their own under the Network page.
export const TUNNELS_UPKEEP_FEATURES: Feature[] = [
  { path: "devops network cloudflare reinstall-tunnel-service", load: () => import("../spaces/network/tunnel_upkeep/service") },
  { path: "devops network cloudflare update-connectors", space: "network", part: "tunnel-connectors", load: () => import("../spaces/network/tunnel_upkeep/connectors") },
  { path: "devops network cloudflare sync-routes", space: "network", part: "tunnel-routes", load: () => import("../spaces/network/tunnel_upkeep/routes") },
];
