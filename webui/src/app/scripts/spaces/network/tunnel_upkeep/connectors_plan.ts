import { h, icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, field, iconButton } from "../../../widgets";
import { plural } from "../../../words";
import { card, cardHead } from "../kit";
import { dropdown, placeBox } from "./hosts";
import { DEFAULTS, PROGRAM_PLACES, SERVICE_NAMES, WAITS, listed, type Tuning } from "./words";
import type { ConnectorView } from "./connectors";

// The order the ticked machines are updated in, what happens on each, the options that hold for all of them, and the two buttons: one
// that asks the machines what they run, and one that starts the update.
export function createPlan({ onMove, onDrop, onOptions, onCheck, onStart }: { onMove: (name: string, by: number) => void; onDrop: (name: string) => void; onOptions: (options: Partial<Tuning>) => void; onCheck: () => void; onStart: () => void }) {
  const order = h("ol", { class: "network-steps network-upkeep-order" });
  const empty = h("p", { class: "dim", text: "Nothing is ticked yet. Tick the machines that carry a tunnel, and they line up here in the order they will be updated." });
  const note = h("p", { class: "network-upkeep-note" });
  const reaches = h("p", { class: "network-upkeep-note" });
  const wait = dropdown({ label: "How long a restarted service gets", value: DEFAULTS.wait, options: WAITS, onPick: (seconds) => onOptions({ wait: seconds }) });
  const program = placeBox({ label: "Where cloudflared is on each machine", value: "", places: PROGRAM_PLACES, glyph: "terminal", onChange: (value) => onOptions({ cloudflared: value }) });
  const service = placeBox({ label: "The tunnel service's name on each machine", value: "", places: SERVICE_NAMES, glyph: "power", onChange: (value) => onOptions({ service: value }) });
  const check = button({ label: "Read what they run", glyph: "eye", onclick: onCheck });
  const start = button({ label: "Update", glyph: "play", tone: "primary", onclick: onStart });
  const element = card(
    { class: "network-upkeep-plan" },
    cardHead("The order"),
    empty,
    order,
    note,
    h(
      "details",
      { class: "fold" },
      h("summary", {}, icon("chevron", 13), h("span", { text: "Options for every machine" })),
      h(
        "div",
        { class: "network-upkeep-options" },
        field("Wait for each service", wait.element, "How long a restarted service gets to come back before the run stops."),
        field("Where cloudflared is", program.element, "The same place on every machine."),
        field("Service name", service.element, "The same name on every machine."),
      ),
    ),
    reaches,
    h("div", { class: "network-card-actions" }, check, start),
  );

  return {
    element,
    // Options given by whoever opened the page, by the command's parameter names.
    adopt({ cloudflared, service: name, wait: seconds }: Partial<Tuning>) {
      if (cloudflared !== undefined) program.setValue(cloudflared === DEFAULTS.cloudflared ? "" : cloudflared);
      if (name !== undefined) service.setValue(name === DEFAULTS.service ? "" : name);
      if (seconds !== undefined) wait.setValue(WAITS.find(([value]) => value === seconds)?.[1] ?? `${seconds} seconds`);
    },
    paint({ picked, withLocal, checks, busy }: Pick<ConnectorView, "picked" | "checks"> & {withLocal: boolean; busy: boolean}) {
      const names = [...(withLocal ? [null] : []), ...picked];
      empty.hidden = names.length > 0;
      order.hidden = names.length === 0;
      order.replaceChildren(
        ...names.map((name, index) =>
          h(
            "li",
            {},
            h("b", { text: String(index + 1) }),
            h("div", {}, h("strong", { text: name ?? "This machine" }), h("span", { text: name === null ? `${state.boot.host}, always first` : (checks.get(name)?.version && `cloudflared ${checks.get(name)!.version} now`) || "" })),
            name !== null &&
              h(
                "span",
                { class: "network-upkeep-moves" },
                picked.indexOf(name) > 0 && iconButton("up", `Update ${name} earlier`, () => onMove(name, -1)),
                picked.indexOf(name) < picked.length - 1 && iconButton("down", `Update ${name} later`, () => onMove(name, 1)),
                iconButton("close", `Leave ${name} out`, () => onDrop(name)),
              ),
          ),
        ),
      );
      note.textContent =
        names.length === 0
          ? ""
          : `${names.length === 1 ? "On this one machine" : "One machine at a time"}, cloudflared updates itself and the tunnel service restarts${names.length === 1 ? "" : ", and the next machine waits until it runs again"}. A machine's tunnel connections drop for the few seconds of its restart.${names.length > 1 ? " If one machine fails, the run stops there and the ones after it are not touched." : ""}`;
      reaches.textContent = picked.length === 0 ? "" : `Reading what they run connects to ${listed(picked)} over SSH. It changes nothing there.`;
      check.disabled = picked.length === 0 || picked.some((name) => checks.get(name) === null);
      start.disabled = busy || names.length === 0;
      start.lastElementChild!.textContent = names.length === 0 ? "Update" : `Update ${plural(names.length, "machine")}`;
    },
  };
}
