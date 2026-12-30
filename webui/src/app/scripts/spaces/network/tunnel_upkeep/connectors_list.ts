import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, highlight, notice, pill, searchInput, segmented, skeleton } from "../../../widgets";
import { plural } from "../../../words";
import { card, cardHead } from "../kit";
import { keepFocus, tick, versionPill } from "./kit";
import { standingOf } from "./words";
import type { ConnectorView } from "./connectors";

const SHOWN_AT_FIRST = 30;
const FILTERS: [string, string, (host: Wire.SshHost, view: ConnectorView) => boolean][] = [
  ["all", "All", () => true],
  ["picked", "Ticked", (host, view) => view.picked.includes(host.name)],
  ["due", "Update due", (host, view) => standingOf(view.checks.get(host.name)?.version, view.release.version) === "outdated"],
  ["silent", "Did not answer", (host, view) => Boolean(view.checks.get(host.name)?.problem)],
];

// The machines to update, as a list to tick: this machine first, then every machine the SSH settings name. Which of them carry a tunnel
// is not written down anywhere, so the person ticks them, and the ticks are remembered. A machine that was asked shows what it runs.
export function createMachineList({ onToggle, onLocal, onRetry }: { onToggle: (name: string, on: boolean) => void; onLocal: (on: boolean) => void; onRetry: () => void }) {
  let view: ConnectorView;
  let filter = "all";
  let term = "";
  let sort: "settings" | "name" = "settings";
  let all = false;
  const count = h("span", { class: "count" });
  const here = h("div", { class: "network-upkeep-here" });
  const chips = h("div", { class: "chip-row" });
  const rows = h("div", { class: "network-upkeep-rows" }, skeleton(4, "row"));
  const order = segmented([["settings", "As in SSH settings"], ["name", "A to Z"]], (value) => {
    sort = value;
    paintRows();
  });
  const search = searchInput({
    placeholder: "Filter by name or address",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      all = false;
      paintRows();
    },
  });
  const toolbar = h("div", { class: "network-toolbar" }, chips, h("span", { class: "spacer" }), order.element, search.element);
  const element = card({ class: "network-upkeep-machines" }, cardHead("Machines that carry a tunnel", h("span", { class: "spacer" }), count), here, toolbar, rows);

  function answerOf(name: string) {
    const check = view.checks.get(name);
    if (check === undefined) return [];
    if (check === null) return [h("span", { class: "network-upkeep-asking" }, h("i", { class: "ring" }), h("span", { text: "Asking it" }))];
    if (!("service_active" in check) || check.problem) return [h("span", { class: "network-upkeep-problem", text: check.problem })];
    return [versionPill(check.version, view.release.version), pill(check.service_active ? "Service running" : "Service not running", check.service_active ? "good" : "warn"), !check.settings_valid && pill("Settings did not pass cloudflared's check", "warn")];
  }

  function paintHere() {
    const { local, localBlock, withLocal } = view;
    if (!local || withLocal === null) return;
    here.replaceChildren(
      h(
        "label",
        { class: `network-upkeep-row${withLocal ? " ticked" : ""}${localBlock ? " off" : ""}` },
        tick({ checked: withLocal, disabled: Boolean(localBlock), label: "Update this machine", onchange: onLocal }),
        h("span", { class: "network-upkeep-row-text" }, h("strong", { text: "This machine" }), h("span", { text: state.boot.host })),
        h("span", { class: "network-upkeep-row-state" }, local.installed && versionPill(local.version, view.release.version), local.service_known && pill(local.service_active ? "Service running" : "Service not running", local.service_active ? "good" : "")),
      ),
      ...(localBlock ? [h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: localBlock }), h("a", { class: "btn small", href: "#/apps/cloudflared" }, icon("download", 14), h("span", { text: local.installed ? "Update it on the Apps page" : "Install it" })))] : []),
    );
  }

  function paintRows() {
    order.set(sort);
    const { hosts, hostsProblem, picked, lead } = view;
    toolbar.hidden = !hosts || hosts.length === 0;
    if (hostsProblem) return rows.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The machines in your SSH settings could not be read", body: hostsProblem, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry }) }));
    if (hosts === null) return rows.replaceChildren(...skeleton(4, "row"));
    count.textContent = `${picked.length} of ${plural(hosts.length, "machine")} ticked`;
    if (hosts.length === 0) return rows.replaceChildren(notice({ glyph: "server", title: "Your SSH settings name no machine", body: "The machines to tick are read from ~/.ssh/config. Add the ones that carry a tunnel there and they show up here. A name that is not in that file can still be given in the command's own form, under All options." }));
    const tallies = FILTERS.map<[string, string, number]>(([id, label, accepts]) => [id, label, hosts.filter((host) => accepts(host, view)).length]);
    chips.replaceChildren(
      ...tallies.filter(([id, , tally]) => tally > 0 || id === "all" || id === "picked" || id === filter).map(([id, label, tally]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(id === filter),
            onclick: () => {
              filter = id;
              all = false;
              paintRows();
            },
          },
          h("span", { text: label }),
          h("b", { text: String(tally) }),
        ),
      ),
    );
    const accepts = FILTERS.find(([id]) => id === filter)![2];
    // The machines ticked on arrival come first, so the few that matter are not lost in a long list. A tick made now moves nothing.
    const rank = (host: Wire.SshHost) => (lead.includes(host.name) ? 0 : 1);
    const found = hosts
      .filter((host) => accepts(host, view) && `${host.name} ${host.address}`.toLowerCase().includes(term))
      .map((host, index) => ({ host, index }))
      .sort((left, right) => rank(left.host) - rank(right.host) || (sort === "name" ? left.host.name.localeCompare(right.host.name) : left.index - right.index))
      .map(({ host }) => host);
    if (found.length === 0) return rows.replaceChildren(notice({ glyph: "search", title: "No machine matches", body: filter === "picked" && term === "" ? "Nothing is ticked yet. Show all of them and tick the machines that carry a tunnel." : "Try another word, or show all of them." }));
    const shown = all ? found : found.slice(0, SHOWN_AT_FIRST);
    rows.replaceChildren(
      ...shown.map((host) =>
        h(
          "label",
          { class: `network-upkeep-row${picked.includes(host.name) ? " ticked" : ""}` },
          tick({ checked: picked.includes(host.name), label: `Update ${host.name}`, name: host.name, onchange: (on) => onToggle(host.name, on) }),
          h("span", { class: "network-upkeep-row-text" }, h("strong", {}, highlight(host.name, term)), host.address && h("span", {}, highlight(host.address, term))),
          h("span", { class: "network-upkeep-row-state" }, answerOf(host.name)),
        ),
      ),
      ...(found.length > shown.length
        ? [
            button({
              label: `Show all ${found.length} machines`, glyph: "down", small: true,
              onclick: () => {
                all = true;
                paintRows();
              },
            }),
          ]
        : []),
    );
  }

  return {
    element,
    paint(next: ConnectorView) {
      view = next;
      if (view.local) keepFocus(here, paintHere);
      keepFocus(rows, paintRows);
    },
  };
}
