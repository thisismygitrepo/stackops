import type * as Wire from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { button, callout, field, pill, skeleton } from "../../../widgets";
import { card, cardHead, reason } from "../kit";
import { dropdown, placeBox } from "./hosts";
import { serviceWords } from "./routes_list";
import { DEFAULTS, PROGRAM_PLACES, SERVICE_NAMES, WAITS, type Tuning } from "./words";
import type { RouteView } from "./routes";

type PreviewPlan = { target: {name: string; path: string}; waitSeconds: number; busy: boolean };

const WORDS = { added: "New", replaced: "Replaced", same: "Same", kept: "" };
const several = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// What the copy would write, before anything is written: the other machine's routes as they would stand afterwards, in the file's order,
// with what happens to each. The Copy button only comes with a preview made for the picks as they stand now.
export function createPreview({ onPreview, onStart, onOptions }: {onPreview: () => void; onStart: () => void; onOptions: (next: Partial<Tuning>) => void}) {
  const body = h("div", { class: "network-upkeep-preview-body" });
  const wait = dropdown({ label: "How long the restarted service gets", value: DEFAULTS.wait, options: WAITS, onPick: (seconds) => onOptions({ wait: seconds }) });
  const program = placeBox({ label: "Where cloudflared is on the other machine", value: "", places: PROGRAM_PLACES, glyph: "terminal", onChange: (value) => onOptions({ cloudflared: value }) });
  const service = placeBox({ label: "The tunnel service's name on the other machine", value: "", places: SERVICE_NAMES, glyph: "power", onChange: (value) => onOptions({ service: value }) });
  // Built once and moved into each drawing, so what was typed into them stays.
  const options = h(
    "details",
    { class: "fold" },
    h("summary", {}, icon("chevron", 13), h("span", { text: "Options for the machine the routes go to" })),
    h(
      "div",
      { class: "network-upkeep-options" },
      field("Wait for the service", wait.element, "How long the restarted service gets to come back before the old file is put back."),
      field("Where cloudflared is", program.element, "It checks the new file before and after it is written."),
      field("Service name", service.element, "The service that is restarted."),
    ),
  );
  const element = card({ class: "network-upkeep-preview" }, cardHead("What would change"), body);

  function plan({ answer, target, waitSeconds, busy }: PreviewPlan & { answer: Wire.CopyPreview }) {
    const count = (change: Wire.RouteChange) => answer.routes.filter((route) => route.change === change).length;
    const [added, replaced, same] = [count("added"), count("replaced"), count("same")];
    const go = button({ label: `Copy ${several(added + replaced + same, "route")} to ${target.name}`, glyph: "play", tone: "primary", onclick: onStart });
    go.disabled = busy || added + replaced === 0;
    return [
      h("div", { class: "network-key-facts" }, added > 0 && pill(`${added} new`, "good"), replaced > 0 && pill(`${replaced} replaced`, "warn"), same > 0 && pill(`${same} already there`, ""), h("span", { class: "dim", text: `${target.path} on ${target.name}, as it would stand afterwards` })),
      h(
        "ul",
        { class: "network-upkeep-changes" },
        answer.routes.map((route) =>
          h(
            "li",
            { class: route.change },
            h("b", { text: WORDS[route.change] }),
            h("span", { class: "network-upkeep-address", text: route.hostname ? `${route.hostname}${route.path}` : "Everything else" }),
            icon("arrow", 13),
            h("code", { text: route.change !== "replaced" ? serviceWords(route.service) : route.was === route.service ? `${serviceWords(route.service)}, with other details than now` : `${serviceWords(route.service)}, in place of ${serviceWords(route.was)}` }),
          ),
        ),
      ),
      answer.source_tunnel && answer.target_tunnel && answer.source_tunnel !== answer.target_tunnel && reason(`The two files belong to different tunnels, ${answer.source_tunnel} and ${answer.target_tunnel}. A public address reaches the tunnel its DNS record points to, so a copied route only answers on ${target.name} once its address points to that machine's tunnel.`),
      added + replaced === 0
        ? h("p", { class: "dim", text: "Every route ticked is there already, word for word, so there is nothing to copy." })
        : h("p", { class: "network-upkeep-note", text: `Copying writes this list to ${target.path} on ${target.name}, has cloudflared check it, and restarts the tunnel service there. If the check fails, or the service is not running again within ${waitSeconds} seconds, the old file is put back.` }),
      options,
      h("div", { class: "network-card-actions" }, button({ label: "Read both files again", glyph: "refresh", onclick: onPreview }), go),
    ];
  }

  return {
    element,
    adopt({ cloudflared, service: name, wait: seconds }: Partial<Tuning>) {
      if (cloudflared !== undefined) program.setValue(cloudflared === DEFAULTS.cloudflared ? "" : cloudflared);
      if (name !== undefined) service.setValue(name === DEFAULTS.service ? "" : name);
      if (seconds !== undefined) wait.setValue(WAITS.find(([value]) => value === seconds)?.[1] ?? `${seconds} seconds`);
    },
    // `missing` is what is still to pick before a preview can be made, and `reaches` says which machines making one connects to.
    paint({ preview, current, missing, reaches, target, waitSeconds, busy }: PreviewPlan & { preview: RouteView["preview"]; current: boolean; missing: string; reaches: string }) {
      const look = button({ label: "Show what would change", glyph: "eye", tone: "primary", onclick: onPreview });
      look.disabled = missing !== "";
      const ask = [
        h("p", { text: "Nothing is written until you press Copy. First look at what the copy would do to the other machine's routes." }),
        h("p", { class: "network-upkeep-note", text: missing || reaches }),
        h("div", { class: "network-card-actions" }, look),
      ];
      if (preview.status === "reading") return body.replaceChildren(...skeleton(3, "row"));
      if (!current || preview.status === "idle") return body.replaceChildren(...ask);
      if (preview.status === "failed") return body.replaceChildren(callout({ tone: "bad", title: "The copy cannot go ahead as it stands", text: preview.problem }), h("div", { class: "network-card-actions" }, button({ label: "Try again", glyph: "refresh", onclick: onPreview })));
      body.replaceChildren(...plan({ answer: preview.answer, target, waitSeconds, busy  }).filter((node) => node instanceof HTMLElement));
    },
  };
}
