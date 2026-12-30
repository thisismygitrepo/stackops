import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";
export type SyncModel = {
  local: string;
  cloud: string;
  folder: string | null;
  way: "up" | "down" | "both";
  exact: boolean;
  cloudFirst: boolean;
  anew: boolean;
  extras: { transfers?: string; verbose?: boolean };
};

export const PATH = "cloud sync";
const API = "/api/cloud/sync";
const TOKENS = PATH.split(" ");
// The command's own number of files moved at once. A caller's other number is passed on; this one is left unsaid.
const USUAL_TRANSFERS = "10";
const base = () => state.settings.workingDirectory;

// What the view asks the server (`cloud_sync_routes.py`). None of these changes anything. Relative paths are read from the working folder.
export const readClouds = () => request<Wire.CloudsState>("GET", `${API}/clouds`);
export const readFolder = (cloud: string, path: string, signal?: AbortSignal) => request<Wire.CloudListing>("GET", `${API}/folders?${new URLSearchParams({ cloud, path })}`, undefined, signal);
export const readSides = ({ source = "", target = "", root = "" }: {source?: string; target?: string; root?: string}) => request<Wire.SidesView>("GET", `${API}/sides?${new URLSearchParams({ source, target, base: base(), ...(root && { root }) })}`);
export const readPlan = (asked: ReturnType<typeof planRequest>, signal: AbortSignal) => request<Wire.Plan>("POST", `${API}/preview`, { ...asked, base: base() }, signal);

// A switch of the command as a caller hands it over: "on" from a form, or true.
export const switchedOn = (value: unknown) => value === true || value === "on";

// What is chosen in the view. `folder` is null until a cloud folder is chosen; "" is the top of the cloud. `way` is "up" (to the cloud),
// "down" (to this computer) or "both". `exact` also deletes, one way. `cloudFirst` names the cloud first in a two-way sync, which is the side
// whose copy is kept the first time, and `anew` asks for a two-way pair to be started over. `extras` are a caller's values the view shows no
// control for.
export const emptyModel = (): SyncModel => ({ local: "", cloud: "", folder: null, way: "up", exact: false, cloudFirst: false, anew: false, extras: {} });
export const cloudPlace = (model: SyncModel) => `${model.cloud}:${model.folder ?? ""}`;
export const isComplete = (model: SyncModel) => model.local !== "" && model.cloud !== "" && model.folder !== null;

// Which of the two is named first to the command. One way that is where the files come from.
const cloudLeads = (model: SyncModel) => (model.way === "both" ? model.cloudFirst : model.way === "down");
export const endsOf = (model: SyncModel) => (cloudLeads(model) ? { source: cloudPlace(model), target: model.local } : { source: model.local, target: cloudPlace(model) });
// The plan speaks of "source" and "target"; the view of "local" and "cloud".
export const placeOf = (model: SyncModel, side: Wire.SideName) => ((side === "source") === cloudLeads(model) ? "cloud" : "local");

// A plan read with the sides the other way round from how the view now names them: its two sides change names.
const OTHER_SIDE: Record<Wire.SideName, Wire.SideName> = { source: "target", target: "source" };
export const turnedPlan = (plan: Wire.Plan): Wire.Plan => ({ ...plan, swapped: false, changes: plan.changes.map((change) => ({ ...change, side: OTHER_SIDE[change.side] })), totals: { source: plan.totals.target, target: plan.totals.source } });

export const planRequest = (model: SyncModel) => ({ ...endsOf(model), bisync: model.way === "both", delete: model.way !== "both" && model.exact, resync: model.way === "both" && model.anew });

// What the task is started with. `first` says the pair has no two-way record yet, so this run starts one.
export function runArguments(model: SyncModel, first: boolean) {
  const { source, target } = endsOf(model);
  const transfers = model.extras.transfers && String(model.extras.transfers) !== USUAL_TRANSFERS ? ["--transfers", String(model.extras.transfers)] : [];
  const mode = model.way === "both" ? ["--bisync", ...(first ? ["--resync"] : [])] : model.exact ? ["--delete"] : [];
  return [...TOKENS, source, target, ...mode, ...transfers, ...(model.extras.verbose ? ["--verbose"] : [])];
}

// The same choices by the command's parameter names, for its own form to start from.
export function presetOf(model: SyncModel, first: boolean) {
  const { source, target } = endsOf(model);
  return {
    ...(model.local && model.cloud && model.folder !== null ? { source, target } : model.local ? { [cloudLeads(model) ? "target" : "source"]: model.local } : {}),
    ...(model.way === "both" ? { bisync: "on", ...(first && { resync: "on" }) } : model.exact ? { delete: "on" } : {}),
    ...(model.extras.transfers && { transfers: String(model.extras.transfers) }),
    ...(model.extras.verbose && { verbose: "on" }),
  };
}
