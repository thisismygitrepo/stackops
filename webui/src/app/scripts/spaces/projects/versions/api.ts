import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { request, state } from "../../../../../scripts/state";
import { API } from "../words";

// What the Versions page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = <T>(route: "" | "/dates" | "/preview" | "/compare", values: Preset) => request<T>("GET", `${API}/versions${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`);

export const readVersions = (directory: string) => ask<W.VersionsView>("", { directory });
export const readDates = (directory: string) => ask<{ dates: Record<string, number | null> }>("/dates", { directory });
export const compareVersion = (directory: string, version: string) => ask<W.ComparisonView>("/compare", { directory, version });
export const previewGoBack = (directory: string, version: string) => ask<W.PreviewView>("/preview", { directory, version });
