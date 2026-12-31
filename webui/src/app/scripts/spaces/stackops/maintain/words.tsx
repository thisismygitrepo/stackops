import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { Children, type ReactNode } from "react";
import { request } from "../../../../../scripts/state";
import { relativeTime } from "../../../words";
import { addressOf } from "../words";

// Release and build, the view of the StackOps itself page for whoever maintains StackOps (../maintain.ts). The six commands it stands in for.
export const RELEASE_TOOL = ["devops", "self", "release"];
export const DOCKER_TOOL = ["devops", "self", "build-docker"];
export const GRAPH_TOOL = ["devops", "self", "build-graph"];
const ASSET_TOOLS = ["cli-graph", "charts", "skill-refs"].map((name: string) => ["devops", "self", "build-assets", name]);
export const TOOL_PATHS = [RELEASE_TOOL, DOCKER_TOOL, GRAPH_TOOL, ...ASSET_TOOLS].map(tool => tool.join(" "));

// The view's three jobs by the word in their address, one on show at a time, and the places on Machine › Update StackOps it sends people to.
export const PARTS = [
  ["release", "Release"],
  ["files", "Generated files"],
  ["images", "Docker images"],
] as const;
export type Part = (typeof PARTS)[number][0];
export const partAddress = (...more: string[]) => addressOf("maintain", ...more);
export const GET_SOURCE = "#/machine/update/source";
export const INSTALL_FROM = "#/machine/update/install";
export const VAULT_PAGE = "#/vault";
export const VAULT_ADD = "devops vault add";
export const DOCKER_APP = "#/apps/docker";

// What the view reads (stackops_maintain_routes.py). None of these changes anything; GRAPH_ADDRESS is a link that opens the built graph.
const API = "/api/stackops/maintain";
export const GRAPH_ADDRESS = `${API}/graph`;
export const readState = (signal?: AbortSignal) => request<W.BenchState>("GET", `${API}/state`, undefined, signal);
export const readLatest = (fresh: boolean, signal: AbortSignal) =>
  request<Pick<W.LatestView, "version" | "standing" | "trouble" | "released_at">>(
    "GET",
    `${API}/latest${fresh ? "?fresh=1" : ""}`,
    undefined,
    signal,
  );
export const readRelease = (signal?: AbortSignal) => request<W.ReleasePlan>("GET", `${API}/release`, undefined, signal);
export const readFiles = (signal?: AbortSignal) => request<{ tools: W.BuildTool[] }>("GET", `${API}/files`, undefined, signal);
export const readDocker = (signal?: AbortSignal) => request<W.DockerView>("GET", `${API}/docker`, undefined, signal);
export const readSignIns = (signal?: AbortSignal) => request<W.SignInList>("GET", `${API}/sign-ins`, undefined, signal);
export const checkSignIn = (choice: Preset, signal: AbortSignal) =>
  request<W.SignInCheck>("GET", `${API}/sign-in?${new URLSearchParams(choice)}`, undefined, signal);

export const since = (moment: number | string) => (
  <span title={new Date(typeof moment === "number" ? moment * 1000 : moment).toLocaleString()}>{relativeTime(moment)}</span>
);
export const small = (text: string) => <small className="dim">{text}</small>;
export const lines = (...parts: ReactNode[]) => <div className="stackops-maintain-lines">{Children.toArray(parts)}</div>;
// What a job is for, in a line over its content, with what belongs beside it.
export const partLede = (lede: string, ...tail: ReactNode[]) => (
  <header className="stackops-maintain-part-head">
    <p>{lede}</p>
    {Children.toArray(tail)}
  </header>
);

export function describeVersion(version: string) {
  const [year, month, count] = version.split(".").map(Number);
  if (!year || !month) return "";
  const name = new Date(2000 + year, month - 1).toLocaleString("en", { month: "long" });
  const place = (count ?? 0) + 1;
  const ending = place % 100 >= 11 && place % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${name}'s ${place === 1 ? "first" : `${place}${ending}`} release`;
}
