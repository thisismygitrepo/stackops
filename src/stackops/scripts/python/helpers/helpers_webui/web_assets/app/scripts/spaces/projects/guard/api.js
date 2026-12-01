import { request, state } from "/assets/scripts/state.js";
import { API } from "../words.js";

// What the Encrypted copies page reads (`projects_routes.py`). Relative paths are read from the working folder, as everywhere in the app.
const ask = (route, values) => request("GET", `${API}/guard${route}?${new URLSearchParams({ base: state.settings.workingDirectory, ...values })}`);

export const readGuardState = () => request("GET", `${API}/guard`);
export const readTarget = (path, cloud) => ask("/repository", { path, cloud });
export const lookForCopy = (cloud, path) => ask("/copy", { cloud, path });
