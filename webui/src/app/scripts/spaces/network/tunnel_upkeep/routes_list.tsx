import { useState } from "react";
import { Search } from "../../../controls";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, highlight, notice, pill, skeleton } from "../../../widgets";
import { cardHead, reason } from "../kit";
import { tick } from "./kit";
import type { RouteView } from "./routes";

type ListView = Pick<RouteView, "found" | "ticked"> & {
  source: { ready: boolean; remote: boolean; name: string; path: string };
  marks: Map<string, Wire.RouteChange>;
};

const SEARCH_FROM = 7;
const MARKS = { added: ["New there", "good"], replaced: ["Replaces the one there", "warn"], same: ["Already there", ""] };
const SERVICE_STATUS = /^http_status:(\d+)$/;

// What a route sends its requests to, in words where the settings use a code for it.
export const serviceWords = (service: string) => (SERVICE_STATUS.test(service) ? `status ${SERVICE_STATUS.exec(service)![1]}` : service);

export function RouteList({
  found,
  ticked,
  marks,
  source,
  onAll,
  onRead,
  onTick,
}: ListView & {
  onAll: (on: boolean) => void;
  onRead: () => void;
  onTick: (hostname: string, on: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const routes = found.status === "ready" ? found.routes : [];
  function rows() {
    if (found.status === "reading" || (found.status === "idle" && source.ready && !source.remote)) return skeleton(3, "row");
    if (found.status === "failed")
      return (
        <>
          {reason(found.problem)}
          {button({ label: "Read it again", glyph: "refresh", small: true, onclick: onRead })}
        </>
      );
    if (found.status === "idle") {
      return source.ready
        ? notice({
            glyph: "server",
            title: `The routes of ${source.name} have not been read yet`,
            body: `Reading them connects to ${source.name} over SSH and reads ${source.path}. It changes nothing there.`,
            action: button({ label: `Read the routes of ${source.name}`, glyph: "eye", tone: "primary", onclick: onRead }),
          })
        : notice({
            glyph: "share",
            title: "Pick where the routes come from",
            body: "Choose a machine under Copy from. The public addresses it publishes show up here as a list to tick.",
          });
    }
    if (routes.length === 0)
      return notice({
        glyph: "share",
        title: "This file publishes no address",
        body: `${source.path} on ${source.name} names no public hostname, so there is nothing to copy from it.`,
      });
    const shown = routes.filter(route => `${route.hostname}${route.path} ${route.service}`.toLowerCase().includes(term));
    if (shown.length === 0) return notice({ glyph: "search", title: "No route matches", body: "Try another word." });
    return shown.map(route => {
      const on = ticked.has(route.hostname);
      const change = marks.get(route.hostname);
      const mark = on && change && change !== "kept" && MARKS[change];
      return (
        <label key={route.hostname + route.path} className={`network-upkeep-row${on ? " ticked" : ""}`}>
          {tick({ checked: on, label: `Copy ${route.hostname}`, name: route.hostname, onchange: now => onTick(route.hostname, now) })}
          <span className="network-upkeep-route">
            <strong>{highlight(`${route.hostname}${route.path}`, term)}</strong>
            {icon("arrow", 13)}
            <code>{highlight(serviceWords(route.service), term)}</code>
          </span>
          <span className="network-upkeep-row-state">{mark && pill(mark[0], mark[1])}</span>
        </label>
      );
    });
  }
  return (
    <section className="network-card network-upkeep-routes">
      {cardHead(
        "Routes to copy",
        <span className="spacer" />,
        <span className="count">{routes.length > 0 ? `${ticked.size} of ${routes.length} ticked` : ""}</span>,
      )}
      {!!routes.length && (
        <div className="network-toolbar">
          {button({ label: "Tick all", small: true, disabled: routes.length === ticked.size, onclick: () => onAll(true) })}
          {button({ label: "Clear all", small: true, tone: "ghost", disabled: !ticked.size, onclick: () => onAll(false) })}
          <span className="spacer" />
          {(routes.length >= SEARCH_FROM || !!term) && <Search label="Filter routes" text={query} change={setQuery} />}
        </div>
      )}
      <div className="network-upkeep-rows">{rows()}</div>
      <p className="dim">
        {found.status === "ready" && found.catch_all
          ? `The last rule of the file, which answers everything else with ${serviceWords(found.catch_all)}, is not copied. The other machine keeps its own.`
          : ""}
      </p>
    </section>
  );
}
