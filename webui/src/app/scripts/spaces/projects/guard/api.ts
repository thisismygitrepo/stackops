import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { request, state } from "../../../../../scripts/state";
import { API } from "../words";

// What the Encrypted copies page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = <T,>(route: "/repository" | "/copy", values: Preset, signal: AbortSignal) =>
  request<T>("GET", `${API}/guard${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`, undefined, signal);

export const readGuardState = (signal: AbortSignal) => request<W.GuardState>("GET", `${API}/guard`, undefined, signal);
export const readTarget = (path: string, signal: AbortSignal) => ask<W.GuardTarget>("/repository", { path, cloud: "" }, signal);
export const lookForCopy = (cloud: string, path: string, signal: AbortSignal) => ask<W.CopyLook>("/copy", { cloud, path }, signal);
