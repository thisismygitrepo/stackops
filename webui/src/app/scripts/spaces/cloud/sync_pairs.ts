import { h, icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { recall, remember } from "../../memory";
import { relativeTime } from "../../words";
import { drawn } from "./sync_words";
import type { SyncModel } from "./sync_api";

type Places = Pick<SyncModel, "cloud" | "folder" | "local">;
export type Pair = Places & Pick<SyncModel, "way" | "exact" | "cloudFirst"> & { at: number; folder: string };

// A pair is only kept once its sync ran through.
const KEPT_AS = "cloud sync pairs";
const LIMIT = 6;
const WAY_WORDS = { up: "sent to the cloud", down: "brought to this computer", both: "synced both ways" };
const GLYPHS = { up: () => icon("arrow", 13), down: () => icon("back", 13), both: () => drawn("both", 13) };
const samePlaces = (one: Places, other: Places) => one.local === other.local && one.cloud === other.cloud && one.folder === other.folder;
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
const isPair = (pair: unknown): pair is Pair => typeof pair === "object" && pair !== null && "at" in pair && typeof pair.at === "number" && "local" in pair && "cloud" in pair && "folder" in pair
  && "way" in pair && typeof pair.way === "string" && typeof pair.local === "string" && typeof pair.cloud === "string" && typeof pair.folder === "string"
  && "cloudFirst" in pair && typeof pair.cloudFirst === "boolean" && "exact" in pair && typeof pair.exact === "boolean" && Object.hasOwn(WAY_WORDS, pair.way);

export function readPairs(): Pair[] {
  const kept = recall<unknown>(KEPT_AS).get("pairs");
  return Array.isArray(kept) ? kept.filter(isPair) : [];
}

const save = (pairs: Pair[]) => remember(KEPT_AS, new Map(pairs.length > 0 ? [["pairs", pairs]] : []));

export function notePair(model: SyncModel) {
  if (model.folder === null) return;
  const pair = { local: model.local, cloud: model.cloud, folder: model.folder, way: model.way, exact: model.way !== "both" && model.exact, cloudFirst: model.cloudFirst, at: Date.now() };
  save([pair, ...readPairs().filter((other) => !samePlaces(other, pair))].slice(0, LIMIT));
}

// The pairs synced before, newest first, each one click away from being set up again. `onPick(pair)` hears a click; `paint(model)` marks the
// pair that is set up now.
export function createPairs({ onPick }: { onPick: (pair: Pair) => void }) {
  const list = h("div", { class: "cloud-sync-pairs-list" });
  const element = h("section", { class: "cloud-sync-pairs", hidden: true }, h("h2", { text: "Synced before" }), list);

  function paint(model: SyncModel) {
    const pairs = readPairs();
    element.hidden = pairs.length === 0;
    list.replaceChildren(
      ...pairs.map((pair) => {
        const place = `${pair.cloud}:${pair.folder}`;
        const said = `${tildify(pair.local, state.boot.home)} and ${place}, ${WAY_WORDS[pair.way]}${pair.exact ? " as an exact copy" : ""} ${relativeTime(pair.at / 1000)}`;
        return h(
          "div",
          { class: "cloud-sync-pair", "aria-current": String(samePlaces(pair, model) && pair.way === model.way) },
          h("button", { class: "cloud-sync-pair-pick", type: "button", title: said, onclick: () => onPick(pair) }, icon("folder", 14), h("span", { text: lastName(pair.local) }), GLYPHS[pair.way](), h("span", { text: pair.folder === "" ? pair.cloud : place }), h("em", { text: relativeTime(pair.at / 1000) })),
          h("button", { class: "cloud-sync-pair-forget", type: "button", title: "Forget this pair", "aria-label": `Forget ${lastName(pair.local)} and ${place}`, onclick: () => (save(readPairs().filter((other) => !samePlaces(other, pair))), paint(model)) }, icon("close", 11)),
        );
      }),
    );
  }

  return { element, paint };
}
