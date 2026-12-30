import { Children, useEffect, useState } from "react";
import { Search, Segments } from "../../../controls";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, notice, pill } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead, reason, signalBars } from "../kit";
type Network = { name: string; saved: string; remembered: boolean; nearby: Wire.NearbyNetwork | null; inUse: boolean };
export type WifiChoice = { kind: "new" | "saved" | "remembered"; name: string };

const FILTERS: [string, string, (network: Network) => boolean][] = [
  ["all", "All", () => true],
  ["near", "In range", network => network.nearby !== null],
  ["saved", "Saved in the vault", network => network.saved !== ""],
  ["remembered", "Known to this machine", network => network.remembered],
];
const SORTS: [string, string][] = [
  ["signal", "Strongest first"],
  ["name", "By name"],
];
const FILTER_FROM = 6;
// The CLI joins a network with a password, from the vault or typed, or one the system already knows. An open network that is neither
// has no way in from here.
const OPEN_REASON = "StackOps joins a network with its password. Join an open one from the system's own Wi-Fi menu first, and it will be known here.";
const isOpenStranger = (network: Network) => network.nearby !== null && network.nearby.security === "" && network.saved === "" && !network.remembered;

// One list from three places: networks whose password is in the vault, networks the system has joined before, and (where the system lists
// them without asking for anything) networks in range. A network is one row however many of the three know it.
function merge({ saved, remembered, current }: Wire.WifiOverview, nearby: Wire.NearbyNetwork[] | null) {
  const rows = new Map<string, Network>();
  const row = (name: string) =>
    rows.get(name) ??
    rows.set(name, { name, saved: "", remembered: false, nearby: null, inUse: current.connected && current.name === name }).get(name)!;
  for (const network of saved) row(network.ssid).saved = network.name;
  for (const name of remembered) row(name).remembered = true;
  for (const network of nearby ?? []) Object.assign(row(network.name), { nearby: network, inUse: network.in_use });
  return [...rows.values()];
}

export function NetworksCard({
  overview,
  nearby,
  onJoin,
  onLookAgain,
  busy,
  proposed,
}: {
  overview: Wire.WifiOverview;
  nearby: Wire.NearbyNetwork[] | null;
  busy: string;
  proposed: string;
  onJoin: (choice: WifiChoice) => void;
  onLookAgain: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("signal");
  const [query, setQuery] = useState(proposed);
  useEffect(() => {
    setQuery(proposed);
    setFilter("all");
  }, [proposed]);
  const term = query.trim().toLowerCase();
  const rows = merge(overview, nearby);
  const disabled = !!overview.connect_blocker || !!busy;
  const look = button({
    label: "Look again",
    glyph: "refresh",
    small: true,
    title: "Asks the adapter to look for networks afresh, which takes a few seconds",
    onclick: () => onLookAgain(),
  });

  const wayOf = (network: Network): WifiChoice =>
    network.saved
      ? { kind: "saved", name: network.saved }
      : network.remembered
        ? { kind: "remembered", name: network.name }
        : { kind: "new", name: network.name };

  const rowOf = (network: Network) => (
    <li key={network.name} className={`network-wifi-row${network.inUse ? " current" : ""}`}>
      {overview.nearby_blocker === "" && signalBars(network.nearby ? network.nearby.percent : null)}
      <div className="network-wifi-text">
        <strong>
          {network.name}
          {network.nearby?.security && (
            <span className="network-wifi-lock" title={`Secured with ${network.nearby.security}`}>
              {icon("lock", 13)}
            </span>
          )}
        </strong>
        <div className="network-key-facts">
          {network.inUse && pill("Connected", "good")}
          {network.nearby ? pill(`In range, ${network.nearby.percent}%`, "") : overview.nearby_blocker === "" && pill("Out of range", "")}
          {network.nearby && !network.nearby.security && pill("Open, no password", "warn")}
          {network.saved && pill("Password in the vault", "accent")}
          {network.remembered && pill("Known to this machine", "")}
        </div>
      </div>
      {!network.inUse && (
        <span
          className="network-wifi-join"
          data-open={String(isOpenStranger(network))}
          title={
            overview.connect_blocker ||
            (isOpenStranger(network) ? OPEN_REASON : wayOf(network).kind === "new" ? "Asks for the password first" : "Joins at once")
          }
        >
          <button
            type="button"
            disabled={disabled || isOpenStranger(network)}
            className={network.nearby && !isOpenStranger(network) ? "btn small primary" : "btn small plain"}
            onClick={() => onJoin(wayOf(network))}
          >
            {busy === wayOf(network).name ? "Joining…" : "Join"}
          </button>
        </span>
      )}
    </li>
  );

  const accepts = FILTERS.find(([id]) => id === filter)![2];
  const found = rows.filter(network => accepts(network) && network.name.toLowerCase().includes(term));
  const strength = (network: Network) => (network.inUse ? 200 : (network.nearby?.percent ?? -1));
  found.sort((left, right) => (sort === "signal" ? strength(right) - strength(left) : 0) || left.name.localeCompare(right.name));
  const notes = [overview.connect_blocker, overview.nearby_blocker !== overview.connect_blocker && overview.nearby_blocker, overview.saved_problem]
    .filter((note): note is string => Boolean(note))
    .map(reason);
  return (
    <section className="network-card network-wifi-networks">
      {cardHead(
        "Networks",
        <span className="count">{plural(rows.length, "network")}</span>,
        <span className="spacer" />,
        !overview.nearby_blocker && look,
        <button
          className="btn small plain"
          type="button"
          title={overview.connect_blocker}
          disabled={disabled}
          onClick={() => onJoin({ kind: "new", name: "" })}
        >
          {icon("plus", 14)}
          <span>Join another network</span>
        </button>,
      )}
      <div className="network-notes">{Children.toArray(notes)}</div>
      {(rows.length >= FILTER_FROM || !!term || filter !== "all") && (
        <div className="network-toolbar">
          <div className="chip-row">
            {FILTERS.filter(([id]) => id !== "near" || !overview.nearby_blocker).map(([id, label, accepts]) => (
              <button className="chip-button" type="button" key={id} aria-pressed={id === filter} onClick={() => setFilter(id)}>
                <span>{label}</span>
                <b>{rows.filter(accepts).length}</b>
              </button>
            ))}
          </div>
          <span className="spacer" />
          <Segments options={SORTS} chosen={sort} onPick={setSort} />
          <Search label="Filter networks" text={query} change={setQuery} />
        </div>
      )}
      <ul className="network-wifi-list">
        {!rows.length ? (
          <li>
            {notice({
              glyph: "globe",
              title: "No network to pick from yet",
              body: "A network saved in the Vault shows up here and joins at one click: a login tagged wifi, with the keys ssid and password.",
              action: (
                <a className="btn small" href="#/vault">
                  {icon("lock", 14)}
                  <span>Open the Vault</span>
                </a>
              ),
            })}
          </li>
        ) : found.length ? (
          found.map(rowOf)
        ) : (
          <li>{notice({ glyph: "search", title: "No network matches", body: "Try another word, or show all of them." })}</li>
        )}
      </ul>
    </section>
  );
}
