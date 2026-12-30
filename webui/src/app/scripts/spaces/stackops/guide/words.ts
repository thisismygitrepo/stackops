import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { api, machinePath, request } from "../../../../../scripts/state";
import { addressOf, go } from "../words";

export const README_PATH = "devops self readme";
export const DOCS_PATH = "devops self docs";
export const SOURCE_PATH = "devops self clone";
const API = "/api/stackops/guide";

export const readReadme = (signal: AbortSignal) => request<W.ReadmeView>("GET", `${API}/readme`, undefined, signal);
export const readDocs = (signal?: AbortSignal) => request<W.DocsState>("GET", `${API}/docs`, undefined, signal);
export const pictureAddress = (path: string) => machinePath(`${API}/readme/picture?${new URLSearchParams({ path })}`);

// The docs servers started from this web UI that have not ended, newest last. The server keeps its tasks, so one started in another tab or
// before a reload is found too.
export async function docsRuns(signal?: AbortSignal) {
  const { runs } = await api.runs(signal);
  return runs.filter(run => run.arguments.slice(0, 3).join(" ") === DOCS_PATH);
}

// What whoever opened one of the two tools asked for, kept until the view takes it: the part to bring into view and the switches to set.
let arrival: { part: "docs" | "readme"; preset: Preset } | null = null;
export const takeArrival = () => {
  const taken = arrival;
  arrival = null;
  return taken;
};

export function openPart(part: "docs" | "readme", preset: Preset) {
  arrival = { part, preset: preset ?? {} };
  go(addressOf("guide", part));
}
