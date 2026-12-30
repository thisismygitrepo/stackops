import { api, machinePath, request } from "../../../../../scripts/state";
import { addressOf, go } from "../words";

export const README_PATH = "devops self readme";
export const DOCS_PATH = "devops self docs";
export const SOURCE_PATH = "devops self clone";
const API = "/api/stackops/guide";

export const readReadme = () => request("GET", `${API}/readme`);
export const readDocs = () => request("GET", `${API}/docs`);
export const pictureAddress = (path) => machinePath(`${API}/readme/picture?${new URLSearchParams({ path })}`);

// The docs servers started from this web UI that have not ended, newest last. The server keeps its tasks, so one started in another tab or
// before a reload is found too.
export async function docsRuns() {
  const { runs } = await api.runs();
  return runs.filter((run) => run.arguments.slice(0, 3).join(" ") === DOCS_PATH);
}

// What whoever opened one of the two tools asked for, kept until the view takes it: the part to bring into view and the switches to set.
let arrival = null;
export const takeArrival = () => {
  const taken = arrival;
  arrival = null;
  return taken;
};

export function openPart(part, preset) {
  arrival = { part, preset: preset ?? {} };
  go(addressOf("guide", part));
}
