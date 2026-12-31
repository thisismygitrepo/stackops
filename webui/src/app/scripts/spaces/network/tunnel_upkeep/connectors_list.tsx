import { Children, useState } from "react";
import { Search, Segments } from "../../../controls";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, highlight, iconButton, notice, pill, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead } from "../kit";
import { tick, versionPill } from "./kit";
import { standingOf } from "./words";
import type { ConnectorView } from "./connectors";

const SHOWN_AT_FIRST = 30;
const FILTERS: [string, string, (host: Wire.SshHost, view: ConnectorView) => boolean][] = [
  ["all", "All", () => true],
  ["picked", "Ticked", (host, view) => view.picked.includes(host.name)],
  ["due", "Update due", (host, view) => standingOf(view.checks.get(host.name)?.version, view.release.version) === "outdated"],
  ["silent", "Did not answer", (host, view) => Boolean(view.checks.get(host.name)?.problem)],
];

// A machine's name as SSH takes it: no blanks, and no leading dash that would read as an option.
const NAME = /^[^\s-]\S*$/;

// The machines to update, as a list to tick: this machine first, then the ones added by name, then every machine the SSH settings name.
// Which of them carry a tunnel is not written down anywhere, so the person ticks them, and the ticks are remembered. A machine that was
// asked shows what it runs.
export function MachineList({
  view,
  onToggle,
  onLocal,
  onRetry,
  onAdd,
  onForget,
}: {
  view: ConnectorView;
  onToggle: (name: string, on: boolean) => void;
  onLocal: (on: boolean) => void;
  onRetry: () => void;
  onAdd: (name: string) => void;
  onForget: (name: string) => void;
}) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState("settings");
  const [name, setName] = useState("");
  const { local, localBlock, withLocal, picked, hostsProblem, lead, typed } = view;
  const hosts = [...typed.map(name => ({ name, address: "" })), ...(view.hosts ?? [])];
  const term = query.trim().toLowerCase();
  const wanted = name.trim();
  function answerOf(name: string) {
    const check = view.checks.get(name);
    if (check === undefined) return [];
    if (check === null)
      return [
        <span className="network-upkeep-asking">
          <i className="ring" />
          <span>Asking it</span>
        </span>,
      ];
    if (!("service_active" in check) || check.problem) return [<span className="network-upkeep-problem">{check.problem}</span>];
    return [
      versionPill(check.version, view.release.version),
      pill(check.service_active ? "Service running" : "Service not running", check.service_active ? "good" : "warn"),
      !check.settings_valid && pill("Settings did not pass cloudflared's check", "warn"),
    ];
  }

  const tallies = FILTERS.map<[string, string, number]>(([id, label, accepts]) => [id, label, hosts.filter(host => accepts(host, view)).length]);
  const accepts = FILTERS.find(([id]) => id === filter)![2];
  // The machines ticked on arrival come first, so the few that matter are not lost in a long list. A tick made now moves nothing.
  const rank = (host: Wire.SshHost) => (lead.includes(host.name) ? 0 : 1);
  const found = hosts
    .filter(host => accepts(host, view) && `${host.name} ${host.address}`.toLowerCase().includes(term))
    .map((host, index) => ({ host, index }))
    .sort(
      (left, right) =>
        rank(left.host) - rank(right.host) || (sort === "name" ? left.host.name.localeCompare(right.host.name) : left.index - right.index),
    )
    .map(({ host }) => host);
  const shown = all ? found : found.slice(0, SHOWN_AT_FIRST);
  return (
    <section className="network-card network-upkeep-machines">
      {cardHead(
        "Machines that carry a tunnel",
        <span className="spacer" />,
        <span className="count">{`${picked.length} of ${plural(hosts.length, "machine")} ticked`}</span>,
      )}
      {/* A machine that cannot take part is not a row to tick: one line says why it is left out, and where it can be updated instead. */}
      {local && withLocal !== null && (
        <div className="network-upkeep-here">
          {localBlock ? (
            <p className="network-reason">
              {icon("info", 14)}
              <span>{localBlock}</span>
              <a className="btn small" href="#/apps/cloudflared">
                {icon("download", 14)}
                <span>{local.installed ? "Update it on the Apps page" : "Install it"}</span>
              </a>
            </p>
          ) : (
            <label className={`network-upkeep-row${withLocal ? " ticked" : ""}`}>
              {tick({ checked: withLocal, label: "Update this machine", onchange: onLocal })}
              <span className="network-upkeep-row-text">
                <strong>This machine</strong>
                <span>{state.boot.host}</span>
              </span>
              <span className="network-upkeep-row-state">
                {versionPill(local.version, view.release.version)}
                {pill(local.service_active ? "Service running" : "Service not running", local.service_active ? "good" : "")}
              </span>
            </label>
          )}
        </div>
      )}
      {hosts.length > 0 && (
        <div className="network-toolbar">
          <div className="chip-row">
            {tallies
              .filter(([id, , tally]) => tally || id === "all" || id === "picked" || id === filter)
              .map(([id, label, tally]) => (
                <button
                  className="chip-button"
                  type="button"
                  key={id}
                  aria-pressed={id === filter}
                  onClick={() => {
                    setFilter(id);
                    setAll(false);
                  }}
                >
                  <span>{label}</span>
                  <b>{tally}</b>
                </button>
              ))}
          </div>
          <span className="spacer" />
          <Segments
            options={[
              ["settings", "As in SSH settings"],
              ["name", "A to Z"],
            ]}
            chosen={sort}
            onPick={setSort}
          />
          <Search
            label="Filter by name or address"
            text={query}
            change={text => {
              setQuery(text);
              setAll(false);
            }}
          />
        </div>
      )}
      <div className="network-upkeep-rows">
        {hostsProblem
          ? notice({
              glyph: "alert",
              tone: "bad",
              title: "The machines in your SSH settings could not be read",
              body: hostsProblem,
              action: button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry }),
            })
          : !view.hosts
            ? skeleton(4, "row")
            : !hosts.length
              ? notice({
                  glyph: "server",
                  title: "Your SSH settings name no machine",
                  body: "The machines to tick are read from ~/.ssh/config. One that is not in that file can be added by name below.",
                })
              : !found.length
                ? notice({
                    glyph: "search",
                    title: "No machine matches",
                    body:
                      filter === "picked" && term === ""
                        ? "Nothing is ticked yet. Show all of them and tick the machines that carry a tunnel."
                        : "Try another word, or show all of them.",
                  })
                : shown.map(host => (
                    <label key={host.name} className={`network-upkeep-row${picked.includes(host.name) ? " ticked" : ""}`}>
                      {tick({
                        checked: picked.includes(host.name),
                        label: `Update ${host.name}`,
                        name: host.name,
                        onchange: on => onToggle(host.name, on),
                      })}
                      <span className="network-upkeep-row-text">
                        <strong>{highlight(host.name, term)}</strong>
                        {host.address && <span>{highlight(host.address, term)}</span>}
                      </span>
                      <span className="network-upkeep-row-state">
                        {Children.toArray(answerOf(host.name))}
                        {typed.includes(host.name) && pill("Added by name")}
                        {typed.includes(host.name) &&
                          iconButton("close", `Take ${host.name} off the list`, event => {
                            event.preventDefault();
                            onForget(host.name);
                          })}
                      </span>
                    </label>
                  ))}
        {found.length > shown.length &&
          button({ label: `Show all ${found.length} machines`, glyph: "down", small: true, onclick: () => setAll(true) })}
      </div>
      {view.hosts && (
        <form
          className="network-upkeep-add"
          onSubmit={event => {
            event.preventDefault();
            if (!NAME.test(wanted)) return;
            onAdd(wanted);
            setName("");
          }}
        >
          <label className="field">
            <span className="field-label">
              <span>A machine that is not in your SSH settings</span>
            </span>
            <input
              className="text-input"
              value={name}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              placeholder="user@host"
              onChange={event => setName(event.target.value)}
            />
          </label>
          <button className="btn" type="submit" disabled={!NAME.test(wanted)}>
            {icon("plus", 16)}
            <span>Add</span>
          </button>
        </form>
      )}
    </section>
  );
}
