import { type DomChild, h, icon } from "../../../../../scripts/dom";
import type * as Wire from "../../../../../api/contracts";
import { button, pill, skeleton } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { card, cardHead, reason } from "../kit";
import { handleOf, isConnected, mergeTunnels, titleOf, type Tunnel } from "../tunnels/model";
import { versionPill } from "./kit";
import { standingOf } from "./words";
import type { ConnectorView } from "./connectors";
import type { Reading } from "../tunnels/reading";

const fact = (label: string, ...value: DomChild[]) => h("div", { class: "network-fact" }, h("span", { text: label }), h("strong", {}, ...value));

// What is known before any machine is asked: the newest release of cloudflared, the copy on this machine, and for each connected tunnel
// how many copies run and on which versions. Cloudflare knows the versions and not the machines' names, so this says whether an update
// is due somewhere, and the list beside it is where the machines are ticked.
export function createSeen({ onAsk }: { onAsk: () => void }) {
  const facts = h("div", { class: "network-facts" });
  const list = h("div", { class: "network-upkeep-tunnels" });
  const ask = button({ label: "Ask Cloudflare which versions run", glyph: "chart", small: true, title: "Asks Cloudflare about each connected tunnel", onclick: onAsk });
  const element = card({ class: "network-upkeep-seen" }, cardHead("What runs now", h("span", { class: "spacer" }), ask), facts, list);

  function tunnelRow(tunnel: Tunnel, health: Reading["health"], newest: string) {
    const found = health.get(handleOf(tunnel));
    const versions = found?.health?.versions ?? [];
    return h(
      "div",
      { class: "network-upkeep-tunnel" },
      h("strong", { text: titleOf(tunnel) }),
      h("span", { class: "dim", text: found?.health ? `${found.health.connector_count === 1 ? "1 copy" : `${found.health.connector_count} copies`}, ${plural(tunnel.connections?.length ?? 0, "connection")}` : plural(tunnel.connections?.length ?? 0, "connection") }),
      h(
        "span",
        { class: "network-upkeep-row-state" },
        found === null && h("span", { class: "network-upkeep-asking" }, h("i", { class: "ring" }), h("span", { text: "Asking Cloudflare" })),
        found?.error && h("span", { class: "network-upkeep-problem", text: found.error }),
        versions.map(([version, count]) => pill(`${version} × ${count}${standingOf(version, newest) === "outdated" ? ", update due" : ""}`, standingOf(version, newest) === "outdated" ? "warn" : standingOf(version, newest) === "current" ? "good" : "")),
        found === undefined && h("span", { class: "dim", text: "Versions not asked" }),
      ),
    );
  }

  return {
    element,
    paint({ local, account, accountPending, accountProblem, health, release }: Reading & { local: Wire.TunnelsLocal; release: ConnectorView["release"] }) {
      const newest = release.version;
      facts.replaceChildren(
        fact(
          "Newest release of cloudflared",
          release.status === "pending" ? h("span", { class: "dim", text: "Looking it up" }) : release.status === "failed" ? h("span", { class: "dim", title: release.problem, text: "Could not be looked up" }) : h("span", { text: newest }),
          release.status === "ready" && release.released_at && h("span", { class: "network-upkeep-aside", text: ` released ${relativeTime(release.released_at)}` }),
          release.status === "ready" && release.url && h("a", { class: "network-upkeep-link", href: release.url, target: "_blank", rel: "noopener noreferrer", title: "The release notes" }, icon("external", 13)),
        ),
        fact("On this machine", local.installed ? versionPill(local.version, newest) : h("span", { class: "dim", text: "Not installed" })),
      );
      const connected = local.installed ? mergeTunnels(local, account).filter(isConnected) : [];
      ask.hidden = connected.length === 0;
      ask.disabled = connected.every((tunnel) => health.has(handleOf(tunnel)));
      const none = !local.installed
        ? "cloudflared is not installed on this machine, so Cloudflare cannot be asked from here which copies run. The machines below can still be updated over SSH."
        : !local.signed_in
          ? "This machine is not signed in to Cloudflare, so it cannot ask which copies run. The machines below can still be updated."
          : accountProblem
            ? `Cloudflare's list of tunnels did not arrive: ${accountProblem}`
            : connected.length === 0 && !accountPending && "No tunnel on this account is connected right now.";
      list.replaceChildren(...(accountPending && local.installed ? skeleton(1, "row") : none ? [reason(none)] : connected.map((tunnel) => tunnelRow(tunnel, health, newest))));
    },
  };
}
