import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { emptyModel, switchedOn } from "./sync_api";
import { readPairs } from "./sync_pairs";

// What the view starts from: the sides a caller named, else the pair that was synced last, else the folder the app works in with no cloud
// folder chosen yet. `given` is the caller's source and target as the server read them (`{ source, target }`, each a side or null), and
// `preset` holds the caller's other values by the command's parameter names. A caller's switches are laid over whichever it starts from.
export function startingModel(preset: Preset, given: Wire.SidesView | null) {
  const model = emptyModel();
  const sides = given ? [given.source, given.target].filter((side) => side !== null) : [];
  const last = readPairs()[0];
  if (given && sides.length > 0) {
    const local = sides.find((side) => side.kind === "local");
    const cloud = sides.find((side) => side.kind === "cloud");
    // The side named as the source is where the files come from, and in a two-way sync the one whose record is kept first.
    const cloudLeads = given.source ? given.source.kind === "cloud" : given.target?.kind === "local";
    Object.assign(model, { local: local?.path ?? "", cloud: cloud?.cloud ?? "", folder: cloud?.path ?? null, way: cloudLeads ? "down" : "up", cloudFirst: cloudLeads });
  } else if (last) Object.assign(model, { local: last.local, cloud: last.cloud, folder: last.folder, way: last.way, exact: Boolean(last.exact), cloudFirst: Boolean(last.cloudFirst) });
  else model.local = state.settings.workingDirectory;
  if (switchedOn(preset.bisync)) model.way = "both";
  if (Object.hasOwn(preset, "delete")) model.exact = switchedOn(preset.delete);
  model.anew = model.way === "both" && switchedOn(preset.resync);
  model.extras = { transfers: preset.transfers, verbose: switchedOn(preset.verbose) };
  return model;
}
