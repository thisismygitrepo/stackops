import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { request, state } from "../../../../../scripts/state";
import { API } from "../words";

// What the Encrypted copies page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = <T>(route: "/repository" | "/copy", values: Preset) => request<T>("GET", `${API}/guard${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`);

export const readGuardState = () => request<W.GuardState>("GET", `${API}/guard`);
export const readTarget = (path: string, cloud: string) => ask<W.GuardTarget>("/repository", { path, cloud });
export const lookForCopy = (cloud: string, path: string) => ask<W.CopyLook>("/copy", { cloud, path });
