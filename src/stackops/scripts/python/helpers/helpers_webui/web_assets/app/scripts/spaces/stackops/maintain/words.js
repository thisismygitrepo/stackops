import { h } from "/assets/scripts/dom.js";
import { request } from "/assets/scripts/state.js";
import { relativeTime } from "../../../words.js";
import { addressOf } from "../words.js";

// Release and build, the view of the StackOps itself page for whoever maintains StackOps (../maintain.js). The six commands it stands in for.
export const RELEASE_TOOL = ["devops", "self", "release"];
export const DOCKER_TOOL = ["devops", "self", "build-docker"];
export const GRAPH_TOOL = ["devops", "self", "build-graph"];
const ASSET_TOOLS = ["cli-graph", "charts", "skill-refs"].map((name) => ["devops", "self", "build-assets", name]);
export const TOOL_PATHS = [RELEASE_TOOL, DOCKER_TOOL, GRAPH_TOOL, ...ASSET_TOOLS].map((tool) => tool.join(" "));

// The view's three parts by the word in their address, and the places on Machine › Update StackOps it sends people to.
export const PARTS = ["release", "files", "images"];
export const partAddress = (...more) => addressOf("maintain", ...more);
export const GET_SOURCE = "#/machine/update/source";
export const INSTALL_FROM = "#/machine/update/install";
export const UPDATE_PAGE = "#/machine/update";
export const VAULT_PAGE = "#/vault";
export const VAULT_ADD = "devops vault add";
export const DOCKER_APP = "#/apps/docker";

// What the view reads (stackops_maintain_routes.py). None of these changes anything; GRAPH_ADDRESS is a link that opens the built graph.
const API = "/api/stackops/maintain";
export const GRAPH_ADDRESS = `${API}/graph`;
export const readState = () => request("GET", `${API}/state`);
export const readLatest = (fresh) => request("GET", `${API}/latest${fresh ? "?fresh=1" : ""}`);
export const readRelease = () => request("GET", `${API}/release`);
export const readFiles = () => request("GET", `${API}/files`);
export const readDocker = () => request("GET", `${API}/docker`);
export const readSignIns = () => request("GET", `${API}/sign-ins`);
export const checkSignIn = (choice) => request("GET", `${API}/sign-in?${new URLSearchParams(choice)}`);

export const since = (moment) => h("span", { title: new Date(typeof moment === "number" ? moment * 1000 : moment).toLocaleString(), text: relativeTime(moment) });
export const small = (text) => h("small", { class: "dim", text });
export const lines = (...parts) => h("div", { class: "stackops-maintain-lines" }, ...parts);
export const sectionTitle = (title, lede, ...tail) => h("header", { class: "stackops-maintain-section-head" }, h("div", {}, h("h3", { text: title }), h("p", { text: lede })), ...tail);

// A StackOps version is the year, the month, and a count that starts with the month's second release: 26.12, then 26.12.1.
export function describeVersion(version) {
  const [year, month, count] = version.split(".").map(Number);
  if (!year || !month) return "";
  const name = new Date(2000 + year, month - 1).toLocaleString("en", { month: "long" });
  const place = (count ?? 0) + 1;
  const ending = place % 100 >= 11 && place % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${name}'s ${place === 1 ? "first" : `${place}${ending}`} release`;
}
