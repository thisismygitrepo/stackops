import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

const API = "/api/cloud/mount";

// What the page asks the server (`cloud_mount_routes.py`). The cloud accounts with where each is mounted now, and what a mount needs here.
export const readState = () => request<Wire.MountState>("GET", `${API}/state`);

// Where the named accounts would appear for a typed folder, and what sits there. Relative text is read from the working folder.
export const checkPlace = (path: string, names: string[], signal: AbortSignal) =>
  request<Wire.PlaceCheck>(
    "GET",
    `${API}/place?${new URLSearchParams({ path, names: names.join(","), base: state.settings.workingDirectory })}`,
    undefined,
    signal,
  );

// Mounts one account in the background and answers once its folder is there. `timeout` is left out for the command's own.
export const startMount = ({ remote, place, readOnly, timeout }: { remote: string; place: string; readOnly: boolean; timeout: number | null }) =>
  request<Wire.StartedMount>("POST", `${API}/start`, { remote, place, read_only: readOnly, ...(timeout ? { timeout } : {}) });

// Ends the mount at `place`. Without `force`, one that programs are using is left alone: the answer then has `ended` false and the `holders`.
export const endMount = (place: string, force: boolean) => request<Wire.EndedMount>("POST", `${API}/unmount`, { place, force });

export const openMount = (place: string) => request<Wire.OpenedMount>("POST", `${API}/open`, { place });
