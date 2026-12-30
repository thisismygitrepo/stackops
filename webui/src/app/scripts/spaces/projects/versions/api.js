import { request, state } from "../../../../../scripts/state";
import { API } from "../words";

// What the Versions page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = (route, values) => request("GET", `${API}/versions${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`);

export const readVersions = (directory) => ask("", { directory });
export const readDates = (directory) => ask("/dates", { directory });
export const compareVersion = (directory, version) => ask("/compare", { directory, version });
export const previewGoBack = (directory, version) => ask("/preview", { directory, version });
