import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { request, state } from "../../../../../scripts/state";
import { API } from "../words";

// What the Versions page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = <T,>(route: "" | "/dates" | "/preview" | "/compare", values: Preset, signal: AbortSignal) =>
  request<T>("GET", `${API}/versions${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`, undefined, signal);

export const readVersions = (directory: string, signal: AbortSignal) => ask<W.VersionsView>("", { directory }, signal);
export const readDates = (directory: string, signal: AbortSignal) => ask<{ dates: Record<string, number | null> }>("/dates", { directory }, signal);
export const compareVersion = (directory: string, version: string, signal: AbortSignal) =>
  ask<W.ComparisonView>("/compare", { directory, version }, signal);
export const previewGoBack = (directory: string, version: string, signal: AbortSignal) =>
  ask<W.PreviewView>("/preview", { directory, version }, signal);
