import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { button, highlight, notice, pill, searchInput, skeleton } from "../../../widgets";
import { card, cardHead, reason } from "../kit";
import { keepFocus, tick } from "./kit";
import type { RouteView } from "./routes";

type ListView = Pick<RouteView, "found" | "ticked"> & { source: { ready: boolean; remote: boolean; name: string; path: string }; marks: Map<string, Wire.RouteChange> };

const SEARCH_FROM = 7;
const MARKS = { added: ["New there", "good"], replaced: ["Replaces the one there", "warn"], same: ["Already there", ""] };
const SERVICE_STATUS = /^http_status:(\d+)$/;

// What a route sends its requests to, in words where the settings use a code for it.
export const serviceWords = (service: string) => (SERVICE_STATUS.test(service) ? `status ${SERVICE_STATUS.exec(service)![1]}` : service);

// The public hostnames the source publishes, as a list to tick. Once a preview has been made for the ticks as they stand, each ticked
// route says what the copy would do with it.
export function createRouteList({ onTick, onAll, onRead }: {onTick: (name: string, on: boolean) => void; onAll: (on: boolean) => void; onRead: () => void}) {
  let view: ListView;
  let term = "";
  const count = h("span", { class: "count" });
  const search = searchInput({
    placeholder: "Filter by address or service",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      keepFocus(rows, paintRows);
    },
  });
  const all = button({ label: "Tick all", small: true, onclick: () => onAll(true) });
  const none = button({ label: "Untick all", small: true, tone: "ghost", onclick: () => onAll(false) });
  const toolbar = h("div", { class: "network-toolbar" }, all, none, h("span", { class: "spacer" }), search.element);
  const rows = h("div", { class: "network-upkeep-rows" });
  const foot = h("p", { class: "dim" });
  const element = card({ class: "network-upkeep-routes" }, cardHead("Routes to copy", h("span", { class: "spacer" }), count), toolbar, rows, foot);

  function paintRows() {
    const { found, ticked, marks, source } = view;
    const routes = found.status === "ready" ? found.routes : [];
    toolbar.hidden = routes.length === 0;
    search.element.hidden = routes.length < SEARCH_FROM && term === "";
    count.textContent = routes.length > 0 ? `${ticked.size} of ${routes.length} ticked` : "";
    foot.textContent = found.status === "ready" && found.catch_all ? `The last rule of the file, which answers everything else with ${serviceWords(found.catch_all)}, is not copied. The other machine keeps its own.` : "";
    all.disabled = routes.length === ticked.size;
    none.disabled = ticked.size === 0;
    // A file on this machine is read by itself a moment after it is picked.
    if (found.status === "reading" || (found.status === "idle" && source.ready && !source.remote)) return rows.replaceChildren(...skeleton(3, "row"));
    if (found.status === "failed") return rows.replaceChildren(reason(found.problem), button({ label: "Read it again", glyph: "refresh", small: true, onclick: onRead }));
    if (found.status === "idle") {
      return rows.replaceChildren(
        source.ready
          ? notice({
              glyph: "server", title: `The routes of ${source.name} have not been read yet`,
              body: `Reading them connects to ${source.name} over SSH and reads ${source.path}. It changes nothing there.`,
              action: button({ label: `Read the routes of ${source.name}`, glyph: "eye", tone: "primary", onclick: onRead }),
            })
          : notice({ glyph: "share", title: "Pick where the routes come from", body: "Choose a machine under Copy from. The public addresses it publishes show up here as a list to tick." }),
      );
    }
    if (routes.length === 0) return rows.replaceChildren(notice({ glyph: "share", title: "This file publishes no address", body: `${source.path} on ${source.name} names no public hostname, so there is nothing to copy from it.` }));
    const shown = routes.filter((route) => `${route.hostname}${route.path} ${route.service}`.toLowerCase().includes(term));
    if (shown.length === 0) return rows.replaceChildren(notice({ glyph: "search", title: "No route matches", body: "Try another word." }));
    rows.replaceChildren(
      ...shown.map((route) => {
        const on = ticked.has(route.hostname);
        const change = marks.get(route.hostname);
          const mark = on && change && change !== "kept" && MARKS[change];
        return h(
          "label",
          { class: `network-upkeep-row${on ? " ticked" : ""}` },
          tick({ checked: on, label: `Copy ${route.hostname}`, name: route.hostname, onchange: (now) => onTick(route.hostname, now) }),
          h("span", { class: "network-upkeep-route" }, h("strong", {}, highlight(`${route.hostname}${route.path}`, term)), icon("arrow", 13), h("code", {}, highlight(serviceWords(route.service), term))),
          h("span", { class: "network-upkeep-row-state" }, mark && pill(mark[0], mark[1])),
        );
      }),
    );
  }

  return {
    element,
    paint(next: ListView) {
      view = next;
      keepFocus(rows, paintRows);
    },
  };
}
